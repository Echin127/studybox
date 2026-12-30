/* One shared session per language. Globals persist between runs, so a
   dictionary's Setup and earlier examples stay available. */
import { idbGet, idbSet } from './util.js';
import { gitEngine } from './git-sim.js';
import { sqlTables, ownTables, fileProblem, toUtf8 } from './datasets.js';

const WEBR = 'https://webr.r-wasm.org/v0.6.1/';
const SAMPLES = ['Iris.csv', 'mtcars.csv', 'sample_data.csv', 'reg_Data.csv'];
let onBanner = () => {};
export const setBanner = fn => { onBanner = fn; };

const fail = text => ({ blocks: [{ type: 'stderr', text }], images: [], failed: true });

/* Python and SQL each live in a py-worker.js of their own, and C in c-worker.js. */
const workerEngine = (label, extra) => ({
  file: './py-worker.js', worker: null, calls: new Map(), n: 0,
  start() {
    const w = this.worker = new Worker(new URL(this.file, import.meta.url));
    w.onmessage = ({ data }) => {
      if (w !== this.worker) return;
      if ('progress' in data) { onBanner(data.progress); return; }
      const c = this.calls.get(data.id);
      this.calls.delete(data.id);
      if (data.error) c?.rej(new Error(data.error)); else c?.res(data.result);
    };
    w.onerror = () => this.stop('it did not start. Check your internet connection and try again.');
    onBanner(`Downloading ${label}. This happens once, then it is cached…`);
  },
  call(msg) {
    return new Promise((res, rej) => {
      if (!this.worker) { rej(new Error('the session has closed')); return; }
      const id = ++this.n;
      this.calls.set(id, { res, rej });
      this.worker.postMessage({ id, ...msg });
    });
  },
  samples: async () => [],
  writeFiles: async () => {},
  stop(why) {
    this.worker?.terminate(); this.worker = null;
    this.calls.forEach(c => c.rej(new Error(why))); this.calls.clear();
  },
  ...extra,
});

const python = workerEngine('Python', {
  async samples() {
    const got = await Promise.all(SAMPLES.map(async name => {
      try { const r = await fetch('starter/files/' + name, { cache: 'no-cache' }); return r.ok ? { name, buf: await r.arrayBuffer() } : null; }
      catch { return null; }
    }));
    return got.filter(Boolean);
  },
  writeFiles(files) { return this.call({ cmd: 'files', files }); },
  run(code) { return this.call({ cmd: 'run', code }); },
});

/* SQLite. Each run starts from the default tables and the user's files, then the dictionary's Setup. */
const sql = workerEngine('the SQL engine', {
  fresh: true, tables: null, own: '', ownKey: '',
  async run(code, setup, files = []) {
    this.tables ??= await sqlTables();
    const key = files.map(f => `${f.name}:${f.at}`).join('|');
    if (key !== this.ownKey) { this.own = ownTables(files); this.ownKey = key; }
    return this.call({ cmd: 'sql', code, setup, tables: this.tables + '\n' + this.own });
  },
});

/* Each C run is a whole new program, so there is nothing to keep between runs. */
const c = workerEngine('the C compiler (about 20 MB)', {
  file: './c-worker.js', fresh: true,
  run(code) { return this.call({ code }); },
});

/* Java: the OpenJDK compiler and TeaVM, built to run in a worker. */
const JAVA = 'https://cdn.jsdelivr.net/npm/@live-codes/java-wasm@0.1.0/dist/';
/* A few statements on their own are placed inside a class, keeping their line numbers. */
function wrapJava(code) {
  if (/\b(class|interface|enum|record)\s+\w+/.test(code)) {
    // The compiler sees a file called Main.java, so a public class with another name has to lose its "public".
    return code.replace(/^public\s+(?=((final|abstract|sealed)\s+)*(class|interface|enum|record)\s+(?!Main\b))/gm, '');
  }
  const imports = ['import java.util.*;'];
  const body = code.replace(/^[ \t]*import\s[^;\n]+;/gm, m => { imports.push(m.trim()); return ''; });
  return `${imports.join(' ')} public class Main { public static void main(String[] args) throws Exception { ${body}\n}}`;
}
/* The name of the top-level class that holds main, or '' when there is none. */
function mainClassOf(code) {
  const plain = code.replace(/\/\*[^]*?\*\/|\/\/[^\n]*|"""[^]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, ' ');
  const pack = plain.match(/^\s*package\s+([\w.]+)\s*;/)?.[1];
  let depth = 0, name = '';
  for (const m of plain.matchAll(/[{}]|\b(?:class|interface|enum|record)\s+(\w+)|\bvoid\s+main\s*\(/g)) {
    if (m[0] === '{') depth++;
    else if (m[0] === '}') depth--;
    else if (m[1]) { if (!depth) name = m[1]; }
    else if (depth === 1 && name) return (pack ? pack + '.' : '') + name;
  }
  return '';
}
const java = {
  fresh: true, worker: null, waiting: null,
  send(msg) {
    return new Promise((res, rej) => {
      if (!this.worker) { rej(new Error('the session has closed')); return; }
      this.waiting = { res, rej };
      this.worker.postMessage(msg);
    });
  },
  async start() {
    onBanner('Downloading the Java compiler (about 8 MB). This happens once, then it is cached…');
    const got = await fetch(JAVA + 'worker-java.js');
    if (!got.ok) throw new Error('the Java compiler did not download');
    const url = URL.createObjectURL(new Blob([await got.text()], { type: 'text/javascript' }));
    const w = this.worker = new Worker(url);
    URL.revokeObjectURL(url);
    w.onmessage = ({ data }) => {
      if (w !== this.worker || data.type === 'progress') return;
      if (data.type === 'init-error') this.waiting?.rej(new Error(data.error)); else this.waiting?.res(data);
      this.waiting = null;
    };
    w.onerror = () => this.stop('it did not start. Check your internet connection and try again.');
    await this.send({ cmd: 'init', baseUrl: JAVA + 'teavm/', persistFiles: false });
  },
  samples: async () => [],
  writeFiles: async () => {},
  async run(code) {
    const source = wrapJava(code), mainClass = mainClassOf(source);
    if (!mainClass) return fail('Nothing to run: add a class with public static void main(String[] args).');
    const o = await this.send({ cmd: 'run', source, mainClass, input: '', platform: 'posix' });
    const blocks = [['stdout', o.stdout], ['stderr', o.stderr || o.error]]
      .filter(([, t]) => t?.trim()).map(([type, t]) => ({ type, text: t.trimEnd() }));
    return { blocks, images: [], failed: !o.ok };
  },
  stop(why) {
    this.worker?.terminate(); this.worker = null;
    this.waiting?.rej(new Error(why)); this.waiting = null;
  },
};

const r = {
  webR: null, shelter: null,
  async start() {
    onBanner('Downloading R (about 30 MB). This happens once, then it is cached…');
    const mod = await import(WEBR + 'webr.mjs');
    const opts = { baseUrl: WEBR, interactive: false };
    if (!self.crossOriginIsolated) opts.channelType = mod.ChannelType.PostMessage;
    this.webR = new mod.WebR(opts);
    await this.webR.init();
    this.shelter = await new this.webR.Shelter();
    try { await this.webR.FS.mkdir('/data'); } catch { /* exists */ }
  },
  samples: async () => [],
  async writeFiles(files) { for (const f of files) await this.webR.FS.writeFile('/data/' + f.name, new Uint8Array(f.buf)); },
  async run(code) {
    const blocks = [], shelter = this.shelter;
    let images = [], failed = false;
    try {
      const cap = await shelter.captureR(code, {
        withAutoprint: true, captureStreams: true, captureConditions: false,
        captureGraphics: { width: 760, height: 460, bg: 'white' },
      });
      for (const o of cap.output || []) {
        const type = o.type === 'stderr' ? 'stderr' : 'stdout', last = blocks.at(-1);
        if (last?.type === type) last.text += '\n' + o.data; else blocks.push({ type, text: String(o.data) });
      }
      images = cap.images || [];
      failed = blocks.some(b => b.type === 'stderr' && /^Error/m.test(b.text));
    } catch (e) {
      failed = true;
      blocks.push({ type: 'stderr', text: String(e?.message || e).trim() });
    } finally { try { shelter.purge(); } catch { /* closed */ } }
    return { blocks, images, failed };
  },
  stop() { try { this.webR?.close(); } catch { /* already gone */ } this.webR = this.shelter = null; },
};

/* Wraps a language with: start once, load files, run Setup first, one run at a time, stop. */
function session(engine, language) {
  let booting = null, queue = Promise.resolve(), setupFor = null, gen = 0;
  const cancels = new Set();
  const key = 'files:' + language;
  const files = async () => { try { return await idbGet(key) || []; } catch { return []; } };
  const boot = () => booting ??= (async () => {
    await engine.start();
    const mine = await files(), names = new Set(mine.map(f => f.name));
    await engine.writeFiles([...(await engine.samples()).filter(f => !names.has(f.name)), ...mine]);
    onBanner('');
  })();
  const reset = why => { gen++; engine.stop(why); booting = null; setupFor = null; queue = Promise.resolve(); onBanner(''); };

  async function job(code, setup, isSetup, opts) {
    try { await boot(); }
    catch (e) { reset(e.message); throw e; }
    if (engine.fresh) return engine.run(code, isSetup ? '' : setup, await files(), opts);
    const before = [];
    if (isSetup) setupFor = code;
    else if (setup.trim() && setupFor !== setup) {
      setupFor = setup;
      const s = await engine.run(setup);
      if (s.failed) before.push({ type: 'stderr', text: 'Setup did not finish:\n' + s.blocks.map(b => b.text).join('\n') + '\n' });
    }
    const out = await engine.run(code);
    out.blocks.unshift(...before);
    return out;
  }
  return {
    run(code, setup = '', isSetup = false, opts) {
      const mine = gen;
      let cancel;
      const stopped = new Promise(res => { cancel = res; });
      cancels.add(cancel);
      const work = queue
        .then(() => mine === gen ? job(code, setup, isSetup, opts) : fail('Stopped.'))
        .catch(e => fail(`${language} could not run this: ${e.message}`));
      queue = work;
      return Promise.race([work, stopped]).finally(() => cancels.delete(cancel));
    },
    stop() {
      reset('Stopped');
      cancels.forEach(c => c(fail('Stopped. The next run starts a fresh session.')));
    },
    files,
    /* Adds what it can and returns { added, problems }. */
    async addFiles(list) {
      const all = await files(), problems = [], added = [];
      for (const f of list) {
        const rec = { name: f.name.replace(/[\\/]/g, '_'), buf: f.size > 50 * 1024 * 1024 ? new ArrayBuffer(0) : toUtf8(await f.arrayBuffer()), at: Date.now() };
        const at = all.findIndex(x => x.name === rec.name);
        const why = f.size > 50 * 1024 * 1024 ? `${rec.name} is over 5 MB` : fileProblem(language, rec, all.filter((_, i) => i !== at));
        if (why) { problems.push(why); continue; }
        if (at >= 0) all[at] = rec; else all.push(rec);
        added.push(rec.name);
      }
      if (!added.length) return { added, problems };
      await idbSet(key, all);
      if (booting) { await booting; await engine.writeFiles(all); setupFor = null; }
      return { added, problems };
    },
    async removeFile(name) { await idbSet(key, (await files()).filter(f => f.name !== name)); },
  };
}
export const sessions = { Python: session(python, 'Python'), R: session(r, 'R'), SQL: session(sql, 'SQL'), Java: session(java, 'Java'), C: session(c, 'C'), Git: session(gitEngine, 'Git') };
