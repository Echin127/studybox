/* C: Clang compiles each example to WebAssembly, which then runs here, off the page's
   main thread. Every run is a new program with its own memory. */
const CLANG = 'https://cdn.jsdelivr.net/npm/@yowasp/clang@22.0.0-git20695-13/gen/bundle.js';
const MAX_OUT = 200000;
const FLAGS = ['-std=c17', '-O0', '-Wall', '-Wno-unused', '-fno-color-diagnostics'];
const progress = text => postMessage({ progress: text });
let ready;

/* A few statements on their own are placed inside main, keeping their line numbers. */
function wrap(code) {
  if (/\bmain\s*\(/.test(code)) return code;
  const top = [], body = code.split('\n').map((l, i) => /^\s*#/.test(l) ? (top.push(`#line ${i + 1}`, l), '') : l);
  const std = ['stdio', 'stdlib', 'string', 'math', 'ctype', 'stdbool'].map(h => `#include <${h}.h>`);
  return [...std, ...top, 'int main(void) {', '#line 1', ...body, 'return 0;', '}'].join('\n');
}

async function compile(source) {
  const { runClang } = await import(CLANG);
  const dec = new TextDecoder();
  let log = '';
  const options = {
    stdout: null,
    stderr: b => { if (b) log += dec.decode(b, { stream: true }); },
    fetchProgress: ({ totalLength: t, doneLength: d }) => { if (!ready && t) progress(`Downloading the C compiler (about 20 MB)… ${Math.min(99, Math.round(100 * d / t))}%`); },
  };
  try {
    const out = await runClang(['clang', ...FLAGS, 'main.c', '-o', 'main.wasm'], { 'main.c': source }, options);
    return { wasm: out['main.wasm'], log };
  } catch (e) {
    if (e?.code === undefined) throw e;
    return { wasm: null, log: log || 'The code did not compile.' };
  }
}

class Done extends Error { constructor(code) { super('exit'); this.code = code; } }

async function execute(wasm) {
  const blocks = [], decoders = { 1: new TextDecoder(), 2: new TextDecoder() };
  let mem, size = 0;
  const view = () => new DataView(mem.buffer);
  const write = (fd, bytes) => {
    const text = decoders[fd].decode(bytes, { stream: true }), type = fd === 2 ? 'stderr' : 'stdout';
    if (blocks.at(-1)?.type === type) blocks.at(-1).text += text; else blocks.push({ type, text });
    if ((size += text.length) > MAX_OUT) throw new Done('output');
  };
  const BAD = 8, NONE = 52;
  const calls = {
    fd_write(fd, iovs, n, out) {
      if (fd !== 1 && fd !== 2) return BAD;
      let total = 0;
      for (let i = 0; i < n; i++) {
        const p = view().getUint32(iovs + 8 * i, true), len = view().getUint32(iovs + 8 * i + 4, true);
        write(fd, new Uint8Array(mem.buffer, p, len));
        total += len;
      }
      view().setUint32(out, total, true);
      return 0;
    },
    fd_read(fd, iovs, n, out) { if (fd) return BAD; view().setUint32(out, 0, true); return 0; },
    fd_fdstat_get(fd, p) {
      if (fd > 2) return BAD;
      new Uint8Array(mem.buffer, p, 24).fill(0);
      view().setUint8(p, 2);
      view().setBigUint64(p + 8, fd ? 64n : 2n, true);
      return 0;
    },
    fd_prestat_get: () => BAD,
    fd_close: () => 0,
    fd_seek: () => 70,
    args_sizes_get(c, b) { view().setUint32(c, 1, true); view().setUint32(b, 5, true); return 0; },
    args_get(v, b) { view().setUint32(v, b, true); new Uint8Array(mem.buffer, b, 5).set([109, 97, 105, 110, 0]); return 0; },
    environ_sizes_get(c, b) { view().setUint32(c, 0, true); view().setUint32(b, 0, true); return 0; },
    environ_get: () => 0,
    clock_res_get(id, p) { view().setBigUint64(p, 1000000n, true); return 0; },
    clock_time_get(id, precision, p) {
      view().setBigUint64(p, BigInt(Math.round((id ? performance.now() : Date.now()) * 1e6)), true);
      return 0;
    },
    random_get(p, n) {
      for (let i = 0; i < n; i += 65536) crypto.getRandomValues(new Uint8Array(mem.buffer, p + i, Math.min(65536, n - i)));
      return 0;
    },
    sched_yield: () => 0,
    proc_exit(code) { throw new Done(code); },
  };
  const module = await WebAssembly.compile(wasm), imports = {};
  for (const i of WebAssembly.Module.imports(module)) (imports[i.module] ??= {})[i.name] = calls[i.name] || (() => NONE);
  const inst = await WebAssembly.instantiate(module, imports);
  mem = inst.exports.memory;
  let note = '';
  try { inst.exports._start(); }
  catch (e) {
    if (e instanceof Done) {
      if (e.code === 'output') note = 'Stopped: the program printed too much.';
      else if (e.code) note = `The program ended with exit code ${e.code}.`;
    } else if (e instanceof RangeError || /call stack/i.test(e.message)) note = 'The program crashed: too many nested function calls.';
    else if (/out of bounds/.test(e.message)) note = 'The program crashed: it used memory it does not own. Check array positions and pointers, and that any function calling itself can stop.';
    else if (/divide by zero/.test(e.message)) note = 'The program crashed: it divided a whole number by zero.';
    else note = `The program crashed: ${e.message}.`;
  }
  if (note) blocks.push({ type: 'stderr', text: note });
  return { blocks, failed: !!note };
}

async function run(code) {
  const { wasm, log } = await compile(wrap(code));
  progress('');
  ready = true;
  const notes = log.trim() ? [{ type: 'stderr', text: log.trim() }] : [];
  if (!wasm) return { blocks: notes, images: [], failed: true };
  const out = await execute(wasm);
  out.blocks.forEach(b => { b.text = b.text.replace(/\n$/, ''); });
  return { blocks: [...notes, ...out.blocks], images: [], failed: out.failed };
}

onmessage = async ({ data: { id, code } }) => {
  try { postMessage({ id, result: await run(code) }); }
  catch (e) { progress(''); postMessage({ id, error: String(e?.message || e) }); }
};
