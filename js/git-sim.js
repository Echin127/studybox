/* A practice Git for the Git guide. It imitates the everyday commands on files
   held in memory, so nothing is downloaded and nothing real is touched.
   Every run starts again from the practice project built in world(). */

/* ------------------------------------------------------------------ hashing */
const sha1 = text => sha1Bytes([enc(text)]);
function sha1Bytes(parts) {
  const len = parts.reduce((n, p) => n + p.length, 0), buf = new Uint8Array(((len + 8 >> 6) + 1) * 64);
  let at = 0;
  parts.forEach(p => { buf.set(p, at); at += p.length; });
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(buf.length - 4, len * 8);
  return digest(dv, buf.length);
}
function digest(dv, size) {
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], w = new Int32Array(80);
  const rot = (x, n) => x << n | x >>> 32 - n;
  for (let o = 0; o < size; o += 64) {
    for (let i = 0; i < 80; i++) w[i] = i < 16 ? dv.getInt32(o + i * 4) : rot(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [b & c | ~b & d, 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1]
        : i < 60 ? [b & c | b & d | c & d, 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
      const t = rot(a, 5) + f + e + k + w[i] | 0;
      e = d; d = c; c = rot(b, 30); b = a; a = t;
    }
    [a, b, c, d, e].forEach((v, i) => { h[i] = h[i] + v | 0; });
  }
  return h.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
const enc = s => new TextEncoder().encode(s);
const blobHash = text => sha1(`blob ${enc(text).length}\0${text}`);
function treeHash(files) {
  const here = new Map();
  for (const [p, text] of files) {
    const cut = p.indexOf('/');
    if (cut < 0) here.set(p, text);
    else { const d = p.slice(0, cut); if (!(here.get(d) instanceof Map)) here.set(d, new Map()); here.get(d).set(p.slice(cut + 1), text); }
  }
  const key = ([n, v]) => v instanceof Map ? n + '/' : n;
  const parts = [...here].sort((a, b) => key(a) < key(b) ? -1 : 1).flatMap(([n, v]) => {
    const dir = v instanceof Map, hex = dir ? treeHash(v) : blobHash(v);
    return [enc(`${dir ? '40000' : '100644'} ${n}\0`), Uint8Array.from(hex.match(/../g), x => parseInt(x, 16))];
  });
  return sha1Bytes([enc(`tree ${parts.reduce((n, p) => n + p.length, 0)}\0`), ...parts]);
}

/* ------------------------------------------------------------ lines and diffs */
const linesOf = t => t === '' ? [] : t.replace(/\n$/, '').split('\n');
/* Steps that turn a into b: [' ', line], ['-', line] or ['+', line]. */
function diffLines(a, b) {
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) s++;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const x = a.slice(s, ea), y = b.slice(s, eb);
  const t = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) {
    t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  }
  const out = a.slice(0, s).map(l => [' ', l]);
  let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { out.push([' ', x[i]]); i++; j++; }
    else if (i < x.length && (j >= y.length || t[i + 1][j] >= t[i][j + 1])) out.push(['-', x[i++]]);
    else out.push(['+', y[j++]]);
  }
  return out.concat(a.slice(ea).map(l => [' ', l]));
}
const byPath = (a, b) => a.path < b.path ? -1 : 1;
/* What changed between two sets of files. A file moved without edits is a rename. */
function changes(a, b) {
  const out = [];
  for (const p of new Set([...a.keys(), ...b.keys()])) {
    if (!a.has(p)) out.push({ st: 'A', path: p, was: '', now: b.get(p) });
    else if (!b.has(p)) out.push({ st: 'D', path: p, was: a.get(p), now: '' });
    else if (a.get(p) !== b.get(p)) out.push({ st: 'M', path: p, was: a.get(p), now: b.get(p) });
  }
  for (const add of out.filter(c => c.st === 'A' && c.now)) {
    const del = out.find(c => c.st === 'D' && c.was === add.now);
    if (del) { out.splice(out.indexOf(del), 1); Object.assign(add, { st: 'R', from: del.path, was: del.was }); }
  }
  return out.sort(byPath);
}
function patch(list) {
  const out = [];
  for (const c of list) {
    const from = c.from || c.path;
    out.push(`diff --git a/${from} b/${c.path}`);
    if (c.st === 'R') { out.push('similarity index 100%', `rename from ${from}`, `rename to ${c.path}`); continue; }
    if (c.st === 'A') out.push('new file mode 100644');
    if (c.st === 'D') out.push('deleted file mode 100644');
    const id = (gone, t) => gone ? '0000000' : blobHash(t).slice(0, 7);
    out.push(`index ${id(c.st === 'A', c.was)}..${id(c.st === 'D', c.now)}${c.st === 'M' ? ' 100644' : ''}`);
    const steps = diffLines(linesOf(c.was), linesOf(c.now));
    if (!steps.length) continue;
    out.push(c.st === 'A' ? '--- /dev/null' : `--- a/${c.path}`, c.st === 'D' ? '+++ /dev/null' : `+++ b/${c.path}`);
    const hot = steps.flatMap(([k], i) => k === ' ' ? [] : [i]);
    for (let h = 0; h < hot.length;) {
      let end = h;
      while (end + 1 < hot.length && hot[end + 1] - hot[end] <= 7) end++;
      const lo = Math.max(0, hot[h] - 3), hi = Math.min(steps.length, hot[end] + 4), part = steps.slice(lo, hi);
      const before = steps.slice(0, lo), n = (l, skip) => l.filter(([k]) => k !== skip).length;
      const range = skip => { const count = n(part, skip), at = n(before, skip) + (count ? 1 : 0); return count === 1 ? at : `${at},${count}`; };
      const title = before.filter(([k, l]) => k !== '+' && /^[A-Za-z_$]/.test(l)).at(-1)?.[1];
      out.push(`@@ -${range('+')} +${range('-')} @@${title ? ' ' + title.slice(0, 80).trimEnd() : ''}`, ...part.map(([k, l]) => k + l));
      h = end + 1;
    }
  }
  return out;
}
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function counts(list) {
  return list.map(c => {
    const d = c.st === 'R' ? [] : diffLines(linesOf(c.was), linesOf(c.now));
    return { ...c, add: d.filter(x => x[0] === '+').length, del: d.filter(x => x[0] === '-').length };
  });
}
function totals(list) {
  const cs = counts(list), add = cs.reduce((n, c) => n + c.add, 0), del = cs.reduce((n, c) => n + c.del, 0);
  let s = ` ${many(list.length, 'file')} changed`;
  if (add || !del) s += `, ${many(add, 'insertion')}(+)`;
  if (del || !add) s += `, ${many(del, 'deletion')}(-)`;
  return s;
}
function stat(list) {
  const cs = counts(list), name = c => c.from ? `${c.from} => ${c.path}` : c.path;
  const wide = Math.max(...cs.map(c => name(c).length)), big = Math.max(...cs.map(c => c.add + c.del)), num = String(big).length;
  const fit = n => big <= 40 ? n : n && Math.max(1, Math.round(n * 40 / big));
  return cs.map(c => ` ${name(c).padEnd(wide)} | ${String(c.add + c.del).padStart(num)} ${'+'.repeat(fit(c.add))}${'-'.repeat(fit(c.del))}`.trimEnd()).concat(totals(list));
}
const modes = list => list.flatMap(c => c.st === 'A' ? [` create mode 100644 ${c.path}`] : c.st === 'D' ? [` delete mode 100644 ${c.path}`]
  : c.st === 'R' ? [` rename ${c.from} => ${c.path} (100%)`] : []);

/* Joins two edits of the same text. Overlapping edits get conflict markers. */
function merge3(base, ours, theirs, label) {
  const o = linesOf(base), a = linesOf(ours), b = linesOf(theirs);
  const match = side => { const m = new Map(); let i = 0, j = 0; for (const [k] of diffLines(o, side)) { if (k === ' ') m.set(i++, j++); else if (k === '-') i++; else j++; } return m; };
  const ma = match(a), mb = match(b), out = [];
  let i = 0, x = 0, y = 0, clash = false;
  while (i <= o.length) {
    let k = i;
    while (k < o.length && !(ma.has(k) && mb.has(k))) k++;
    const ex = k < o.length ? ma.get(k) : a.length, ey = k < o.length ? mb.get(k) : b.length;
    let l = a.slice(x, ex), r = b.slice(y, ey);
    const was = o.slice(i, k).join('\n'), same = (p, q) => p.length === q.length && p.join('\n') === q.join('\n');
    const orig = o.slice(i, k);
    if (same(l, r) || same(r, orig)) out.push(...l);
    else if (same(l, orig)) out.push(...r);
    else {
      const head = [], tail = [];
      while (l.length && r.length && l[0] === r[0]) { head.push(l[0]); l = l.slice(1); r = r.slice(1); }
      while (l.length && r.length && l.at(-1) === r.at(-1)) { tail.unshift(l.at(-1)); l = l.slice(0, -1); r = r.slice(0, -1); }
      out.push(...head, '<<<<<<< ' + label[0], ...l, '=======', ...r, '>>>>>>> ' + label[1], ...tail);
      clash = true;
    }
    if (k < o.length) out.push(o[k]);
    i = k + 1; x = ex + 1; y = ey + 1;
  }
  return { text: out.length ? out.join('\n') + '\n' : '', clash };
}

/* ---------------------------------------------------------------- the shell */
class Stop extends Error { constructor(text, code = 1) { super(text); this.code = code; } }
const die = text => { throw new Stop('fatal: ' + text, 128); };
const err = text => { throw new Stop('error: ' + text); };
const todo = what => { throw new Stop(`This practice Git does not support ${what}. Copy the command into your own terminal to try it.`); };

/* Splits a script into commands, keeping quoted text together. */
export function parseScript(code) {
  const cmds = [];
  let words = [], word = null, start = 0, link = '', bad = '';
  const endWord = () => { if (word) { words.push(word); word = null; } };
  const end = (at, next) => {
    endWord();
    if (words.length || bad) cmds.push({ words, raw: code.slice(start, at).trim(), link, bad });
    words = []; bad = ''; link = next;
  };
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (!words.length && !word && /\s/.test(c)) { i++; start = i; continue; }
    if (c === '"' || c === "'") {
      word ??= { text: '', quoted: false }; word.quoted = true;
      let j = i + 1;
      while (j < code.length && code[j] !== c) { if (c === '"' && code[j] === '\\' && /["\\$`]/.test(code[j + 1] || '')) j++; word.text += code[j++]; }
      if (j >= code.length) bad = 'A quote is opened but never closed.';
      i = j + 1;
    } else if (c === '\\' && i + 1 < code.length) {
      if (code[i + 1] === '\n') { i += 2; continue; }
      word ??= { text: '', quoted: true }; word.text += code[i + 1]; i += 2;
    } else if (c === '#' && !word) {
      const at = i;
      while (i < code.length && code[i] !== '\n') i++;
      if (words.length) { end(at, ''); }
      start = i;
    } else if (c === '\n' || c === ';') { end(i, ''); i++; start = i; }
    else if (c === '&' && code[i + 1] === '&') { end(i, '&&'); i += 2; start = i; }
    else if (c === '|' || c === '&' || c === '<') { bad = `This practice terminal does not support ${c === '<' ? 'placeholders or redirects like <…>' : `"${c}"`}.`; endWord(); i++; }
    else if (c === '>') { endWord(); const two = code[i + 1] === '>'; words.push({ text: two ? '>>' : '>', op: true }); i += two ? 2 : 1; }
    else if (/\s/.test(c)) { endWord(); i++; }
    else { word ??= { text: '', quoted: false }; word.text += c; i++; }
  }
  end(code.length, '');
  return cmds;
}

const HOME = '/home/you';
const MINE = 'https://github.com/you/project.git';

/* The base repo every entry starts from unless it has a layout of its own.
   FIRST and SECOND are its two commits, CHANGES is the work not yet committed. */
const FIRST = [['.gitignore', '*.log\n'], ['README.md', '# Practice project\n'], ['docs/guide.txt', 'How to use this project\n'],
  ['notes.txt', 'Milk\nBread\n'], ['src/main.py', 'print("Hello")\n'], ['src/utils/helpers.py', 'def double(x):\n    return x * 2\n']];
const SECOND = [['docs/images/readme.txt', 'Pictures go here\n'], ['plan.txt', 'Meet on Tuesday\n']];
const CHANGES = [
  { path: 'notes.txt', state: 'modified', now: 'Milk\nBread\nEggs\n' },
  { path: 'docs/guide.txt', state: 'modified', now: 'How to use this project\nStart with src/main.py\n' },
  { path: 'todo.txt', state: 'untracked', text: 'Buy stamps\n' },
  { path: 'data/guide.txt', state: 'untracked', text: 'What each data file holds\n' },
  { path: 'debug.log', state: 'untracked', text: 'Started the program\n' },
];

/* The base repo in the layout editor's form, so a new layout can start from it. */
export function baseLayout() {
  const files = new Map([...FIRST, ...SECOND].map(([path, text]) => [path, { path, state: 'committed', text }]));
  CHANGES.forEach(c => files.set(c.path, { ...files.get(c.path), ...c }));
  return { files: [...files.values()].sort((a, b) => a.path < b.path ? -1 : 1), folders: [] };
}

export function runScript(code, opts = {}) {
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const tz = opts.tz ?? -new Date().getTimezoneOffset();
  const files = new Map(), dirs = new Set(['/', '/home', HOME]), repos = new Map(), servers = new Map(), objects = new Map();
  const globals = new Map([['user.name', 'Student'], ['user.email', 'student@example.com']]);
  let cwd = HOME, pushed = false, visited = false, out = [];
  const say = (...l) => { out.push(...l.flat()); };

  /* ---- paths ---- */
  const resolve = p => {
    const parts = [];
    for (const s of (p === '~' || p.startsWith('~/') ? HOME + p.slice(1) : p.startsWith('/') ? p : cwd + '/' + p).split('/')) {
      if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s);
    }
    return '/' + parts.join('/');
  };
  const parent = p => p.slice(0, p.lastIndexOf('/')) || '/';
  const addDirs = p => { for (let d = p; d !== '/'; d = parent(d)) dirs.add(d); };
  const inside = (p, d) => p === d || p.startsWith(d === '/' ? d : d + '/');

  /* ---- repository helpers ---- */
  const root = () => { for (let d = cwd; ; d = parent(d)) { if (repos.has(d)) return d; if (d === '/') die('not a git repository (or any of the parent directories): .git'); } };
  const newRepo = () => ({ refs: new Map(), remoteRefs: new Map(), head: { branch: 'main' }, index: new Map(), config: new Map(), remotes: new Map(), upstream: new Map(), stash: [], merging: null, conflicts: new Set(), last: null });
  let R, top;                                  // the repository in use, and its folder
  const headCommit = () => R.head.branch ? R.refs.get(R.head.branch) : R.head.commit;
  const setHead = c => { if (R.head.branch) R.refs.set(R.head.branch, c); else R.head.commit = c; };
  const headTree = () => headCommit()?.tree || new Map();
  const nested = p => [...repos.keys()].some(d => d !== top && inside(d, top) && inside(p, d));
  const work = () => new Map([...files].filter(([p]) => inside(p, top) && !nested(p)).map(([p, t]) => [p.slice(top.length + 1), t]).sort((a, b) => a[0] < b[0] ? -1 : 1));
  const write = (p, t) => { const f = top + '/' + p; addDirs(parent(f)); files.set(f, t); };
  const tidy = d => { while (d !== top && d !== cwd && inside(d, top) && ![...files.keys(), ...dirs].some(x => x !== d && inside(x, d))) { dirs.delete(d); d = parent(d); } };
  const erase = p => { const f = top + '/' + p; files.delete(f); tidy(parent(f)); };
  const put = (p, t) => { if (t === undefined) erase(p); else write(p, t); };
  const stage = (p, t) => { if (t === undefined) R.index.delete(p); else R.index.set(p, t); };
  const short = c => c.hash.slice(0, 7);
  const subject = c => c.msg.split('\n')[0];
  const when = (t = now) => {
    const d = new Date((t + tz * 60) * 1000).toUTCString().match(/^(\w+), 0?(\d+) (\w+) (\d+) ([\d:]+)/);
    return `${d[1]} ${d[3]} ${d[2]} ${d[5]} ${d[4]} ${zone()}`;
  };
  const zone = () => (tz < 0 ? '-' : '+') + String(Math.floor(Math.abs(tz) / 60)).padStart(2, '0') + String(Math.abs(tz) % 60).padStart(2, '0');
  const conf = k => R?.config.get(k) ?? globals.get(k);
  function commitOf(tree, parents, msg, time = now, who, wrote = time) {
    who ??= [conf('user.name'), conf('user.email')];
    if (!who[0] || !who[1]) die('unable to auto-detect email address. Set user.name and user.email with git config first.');
    msg = msg.trim() + '\n';
    const stamp = t => `${who[0]} <${who[1]}> ${t} ${zone()}`;
    const body = `tree ${treeHash(tree)}\n${parents.map(p => `parent ${p.hash}\n`).join('')}author ${stamp(wrote)}\ncommitter ${stamp(time)}\n\n${msg}`;
    const c = { hash: sha1(`commit ${enc(body).length}\0${body}`), tree: new Map(tree), parents, msg: msg.trimEnd(), time, wrote, who };
    objects.set(c.hash, c);
    return c;
  }
  const ancestors = c => { const seen = new Set(), q = c ? [c] : []; while (q.length) { const x = q.pop(); if (!seen.has(x)) { seen.add(x); q.push(...x.parents); } } return seen; };
  const contains = (c, x) => ancestors(c).has(x);
  function mergeBase(a, b) {
    const both = [...ancestors(a)].filter(x => ancestors(b).has(x));
    return both.find(x => !both.some(y => y !== x && contains(y, x)));
  }
  function rev(name) {
    const m = /^(.*?)((?:~\d*|\^)*)$/.exec(name), base = m[1] === '@' ? 'HEAD' : m[1];
    let c = base === 'HEAD' ? headCommit() : R.refs.get(base) || R.remoteRefs.get(base);
    if (!c && /^stash@\{\d+\}$|^stash$/.test(base)) c = R.stash[+(base.match(/\d+/)?.[0] ?? 0)];
    if (!c && /^[0-9a-f]{4,40}$/.test(base)) c = [...objects.values()].find(x => x.hash.startsWith(base));
    for (const s of m[2].match(/~\d*|\^/g) || []) for (let n = s === '^' || s === '~' ? 1 : +s.slice(1); n > 0 && c; n--) c = c.parents[0];
    return c || null;
  }
  const needRev = name => rev(name) || die(`ambiguous argument '${name}': unknown revision or path not in the working tree.`);
  const rel = p => {
    const here = cwd === top ? [] : cwd.slice(top.length + 1).split('/'), to = p.split('/');
    let i = 0; while (i < here.length && here[i] === to[i]) i++;
    return '../'.repeat(here.length - i) + to.slice(i).join('/') || './';
  };
  function ignored(p) {
    const text = files.get(top + '/.gitignore');
    if (!text) return false;
    let hit = false;
    for (let line of linesOf(text)) {
      line = line.trim();
      if (!line || line[0] === '#') continue;
      const not = line[0] === '!'; if (not) line = line.slice(1);
      const dirOnly = line.endsWith('/'); if (dirOnly) line = line.slice(0, -1);
      const fixed = line.includes('/'); line = line.replace(/^\//, '');
      const rx = new RegExp('^' + glob(line) + '$'), parts = p.split('/');
      if (parts.some((s, i) => !(dirOnly && i === parts.length - 1) && rx.test(fixed ? parts.slice(0, i + 1).join('/') : s))) hit = !not;
    }
    return hit;
  }
  const glob = s => s.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0001').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0001/g, '.*');
  /* Files a command-line path refers to: a file, a folder, or a quoted pattern. */
  function pick(arg, pool) {
    const full = resolve(arg);
    if (!inside(full, top)) die(`${arg}: '${arg}' is outside repository at '${top}'`);
    const p = full.slice(top.length + 1);
    if (!p) return [...pool];
    const rx = /[*?]/.test(arg) ? new RegExp('^' + glob(p).replaceAll('[^/]*', '.*') + '$') : null;
    return [...pool].filter(x => rx ? rx.test(x) : inside(x, p));
  }
  const untracked = () => [...work().keys()].filter(p => !R.index.has(p) && !R.conflicts.has(p) && !ignored(p));
  /* Untracked files, with a wholly untracked folder shown once. */
  const untrackedShown = () => [...new Set(untracked().map(p => {
    const parts = p.split('/');
    for (let i = 1; i < parts.length; i++) { const d = parts.slice(0, i).join('/') + '/'; if (![...R.index.keys()].some(x => x.startsWith(d))) return d; }
    return p;
  }))];
  const staged = () => changes(headTree(), R.index).filter(c => !R.conflicts.has(c.path));
  const tracked = () => { const w = work(); return new Map([...R.index.keys()].filter(p => w.has(p)).map(p => [p, w.get(p)])); };
  const unstaged = () => {
    const w = tracked();
    return [...R.index].filter(([p, t]) => !R.conflicts.has(p) && w.get(p) !== t)
      .map(([p, t]) => w.has(p) ? { st: 'M', path: p, was: t, now: w.get(p) } : { st: 'D', path: p, was: t, now: '' }).sort(byPath);
  };
  const dirty = p => R.index.get(p) !== headTree().get(p) || work().get(p) !== headTree().get(p);

  function tracking() {
    const up = R.head.branch && R.upstream.get(R.head.branch), mine = headCommit();
    if (!up || !mine) return [];
    const theirs = R.remoteRefs.get(up);
    if (!theirs) return [`Your branch is based on '${up}', but the upstream is gone.`, '  (use "git branch --unset-upstream" to fixup)'];
    const a = ancestors(mine), b = ancestors(theirs), ahead = [...a].filter(x => !b.has(x)).length, behind = [...b].filter(x => !a.has(x)).length;
    if (ahead && behind) return [`Your branch and '${up}' have diverged,`, `and have ${ahead} and ${behind} different commits each, respectively.`, '  (use "git pull" if you want to integrate the remote branch with yours)'];
    if (ahead) return [`Your branch is ahead of '${up}' by ${many(ahead, 'commit')}.`, '  (use "git push" to publish your local commits)'];
    if (behind) return [`Your branch is behind '${up}' by ${many(behind, 'commit')}, and can be fast-forwarded.`, '  (use "git pull" to update your local branch)'];
    return [`Your branch is up to date with '${up}'.`];
  }
  function status(forCommit) {
    const o = [], first = !headCommit(), s = staged(), u = unstaged(), n = untrackedShown(), c = [...R.conflicts].sort();
    const word = { A: 'new file:   ', M: 'modified:   ', D: 'deleted:    ', R: 'renamed:    ' };
    o.push(R.head.branch ? `On branch ${R.head.branch}` : `HEAD detached at ${short(R.head.commit)}`);
    const t = tracking(); if (t.length) o.push(...t, '');
    if (first) o.push('', forCommit ? 'Initial commit' : 'No commits yet', '');
    if (R.merging) o.push(...c.length ? ['You have unmerged paths.', '  (fix conflicts and run "git commit")', '  (use "git merge --abort" to abort the merge)', '']
      : ['All conflicts fixed but you are still merging.', '  (use "git commit" to conclude merge)', '']);
    if (s.length) o.push('Changes to be committed:', ...R.merging ? [] : [first ? '  (use "git rm --cached <file>..." to unstage)' : '  (use "git restore --staged <file>..." to unstage)'],
      ...s.map(x => `\t${word[x.st]}${x.from ? rel(x.from) + ' -> ' : ''}${rel(x.path)}`), '');
    if (c.length) o.push('Unmerged paths:', '  (use "git add <file>..." to mark resolution)', ...c.map(p => `\tboth modified:   ${rel(p)}`), '');
    if (u.length) o.push('Changes not staged for commit:', `  (use "git add${u.some(x => x.st === 'D') ? '/rm' : ''} <file>..." to update what will be committed)`,
      '  (use "git restore <file>..." to discard changes in working directory)', ...u.map(x => `\t${word[x.st]}${rel(x.path)}`), '');
    if (n.length) o.push('Untracked files:', '  (use "git add <file>..." to include in what will be committed)', ...n.map(p => '\t' + rel(p)), '');
    if (!s.length && !(R.merging && !c.length)) {
      if (u.length || c.length) o.push('no changes added to commit (use "git add" and/or "git commit -a")');
      else if (n.length) o.push('nothing added to commit but untracked files present (use "git add" to track)');
      else o.push(first ? 'nothing to commit (create/copy files and use "git add" to track)' : 'nothing to commit, working tree clean');
    }
    while (o.at(-1) === '') o.pop();
    return o;
  }
  const short2 = () => {
    const x = new Map(), at = p => { if (!x.has(p)) x.set(p, [' ', ' ']); return x.get(p); }, names = new Map();
    staged().forEach(c => { at(c.path)[0] = c.st; if (c.from) names.set(c.path, `${rel(c.from)} -> ${rel(c.path)}`); });
    unstaged().forEach(c => { at(c.path)[1] = c.st; });
    R.conflicts.forEach(p => x.set(p, ['U', 'U']));
    return [...x].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([p, s]) => `${s.join('')} ${names.get(p) || rel(p)}`).concat(untrackedShown().map(p => `?? ${rel(p)}`));
  };

  /* Moves the files from the current commit to another, keeping edits that are not in the way. */
  function moveTo(target, verb) {
    const from = headTree(), w = work(), lost = [], stray = [];
    const moves = changes(from, target).flatMap(c => c.from ? [c.path, c.from] : [c.path]);
    for (const p of moves) {
      if (!from.has(p) && !R.index.has(p)) { if (w.has(p) && w.get(p) !== target.get(p)) stray.push(p); }
      else if (dirty(p) && !(R.index.get(p) === target.get(p) && w.get(p) === target.get(p))) lost.push(p);
    }
    const tail = verb === 'merge' ? ['Please commit your changes or stash them before you merge.', 'Aborting'] : ['Please commit your changes or stash them before you switch branches.', 'Aborting'];
    if (lost.length) throw new Stop([`error: Your local changes to the following files would be overwritten by ${verb}:`, ...lost.sort().map(p => '\t' + p), ...tail].join('\n'));
    if (stray.length) throw new Stop([`error: The following untracked working tree files would be overwritten by ${verb}:`, ...stray.sort().map(p => '\t' + p), `Please move or remove them before you ${verb === 'merge' ? 'merge' : 'switch branches'}.`, 'Aborting'].join('\n'));
    for (const p of moves) { put(p, target.get(p)); stage(p, target.get(p)); }
  }
  /* Three-way join of whole folders. Returns the files and the ones that clash. */
  function mergeTrees(base, ours, theirs, label) {
    const tree = new Map(ours), clash = [], notes = [];
    for (const p of [...new Set([...base.keys(), ...ours.keys(), ...theirs.keys()])].sort()) {
      const o = base.get(p), a = ours.get(p), b = theirs.get(p);
      if (a === b || b === o) continue;
      if (a === o) { if (b === undefined) tree.delete(p); else tree.set(p, b); continue; }
      if (a === undefined || b === undefined) {
        const gone = a === undefined ? label[0] : label[1], kept = a === undefined ? label[1] : label[0];
        notes.push(`CONFLICT (modify/delete): ${p} deleted in ${gone} and modified in ${kept}.  Version ${kept} of ${p} left in tree.`);
        tree.set(p, a ?? b); clash.push(p); continue;
      }
      const m = merge3(o ?? '', a, b, label);
      notes.push(`Auto-merging ${p}`);
      tree.set(p, m.text);
      if (m.clash) { clash.push(p); notes.push(`CONFLICT (${o === undefined ? 'add/add' : 'content'}): Merge conflict in ${p}`); }
    }
    return { tree, clash, notes };
  }
  function merge(c, label, msg, opt = {}) {
    const h = headCommit();
    if (!h) { moveTo(c.tree, 'merge'); setHead(c); return; }
    if (contains(h, c)) { say('Already up to date.'); return; }
    if (contains(c, h) && !opt.noFf) {
      say(`Updating ${short(h)}..${short(c)}`);
      const list = changes(h.tree, c.tree);
      moveTo(c.tree, 'merge'); setHead(c);
      say('Fast-forward', list.length ? stat(list) : [], modes(list));
      return;
    }
    if (opt.ffOnly) die('Not possible to fast-forward, aborting.');
    if (staged().length) throw new Stop(['error: Your local changes to the following files would be overwritten by merge:', ...staged().map(x => '  ' + x.path)].join('\n'));
    const base = mergeBase(h, c);
    if (!base) die('refusing to merge unrelated histories');
    const m = mergeTrees(base.tree, h.tree, c.tree, ['HEAD', label]);
    moveTo(m.tree, 'merge');
    say(m.notes);
    if (m.clash.length) {
      R.merging = { commit: c, msg }; R.conflicts = new Set(m.clash);
      m.clash.forEach(p => stage(p, h.tree.get(p)));
      throw new Stop('Automatic merge failed; fix conflicts and then commit the result.');
    }
    const n = commitOf(m.tree, [h, c], msg), list = changes(h.tree, m.tree);
    setHead(n);
    say("Merge made by the 'ort' strategy.", list.length ? stat(list) : [], modes(list));
  }
  const noConflicts = verb => { if (R.conflicts.size) throw new Stop([`error: ${verb} is not possible because you have unmerged files.`, 'hint: Fix them up in the work tree, and then use \'git add/rm <file>\'', 'hint: as appropriate to mark resolution and make a commit.', 'fatal: Exiting because of an unresolved conflict.'].join('\n'), 128); };

  /* ---- remotes ---- */
  function server(name) {
    const url = R.remotes.get(name);
    if (!url) throw new Stop([`fatal: '${name}' does not appear to be a git repository`, 'fatal: Could not read from remote repository.', '', 'Please make sure you have the correct access rights', 'and the repository exists.'].join('\n'), 128);
    if (!servers.has(url)) servers.set(url, new Map());
    return { url, branches: servers.get(url) };
  }
  /* A pretend classmate pushes one commit, so the first fetch or pull has something to bring down. */
  function classmate(branches) {
    if (visited || pushed || !branches.has('main')) return;
    visited = true;
    const tip = branches.get('main');
    branches.set('main', commitOf(new Map(tip.tree).set('reading.txt', 'Read chapter 3\n'), [tip], 'Add reading list', now, ['Classmate', 'classmate@example.com']));
  }
  function fetch(name) {
    const { url, branches } = server(name), news = [];
    classmate(branches);
    for (const [b, c] of branches) {
      const ref = `${name}/${b}`, had = R.remoteRefs.get(ref);
      if (had === c) continue;
      news.push([had ? `  ${short(had)}..${short(c)}  ` : ' * [new branch]      ', b, ref]);
      R.remoteRefs.set(ref, c);
      if (b === 'main' && R.remoteRefs.has(`${name}/HEAD`)) R.remoteRefs.set(`${name}/HEAD`, c);
    }
    const w = Math.max(10, ...news.map(n => n[1].length));
    if (news.length) say(`From ${url.replace(/\.git$/, '')}`, news.map(([a, b, r]) => ` ${a.trimStart().startsWith('*') ? a.slice(1) : a}${b.padEnd(w)} -> ${r}`));
  }

  /* ------------------------------------------------------------- git commands */
  /* Splits arguments into flags, values and paths. An unknown flag is reported rather than ignored. */
  function opts_(name, args, flags, valued = []) {
    const o = { _: [], paths: null };
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (o.paths) { o.paths.push(a); continue; }
      if (a === '--') { o.paths = []; continue; }
      if (a[0] !== '-' || a === '-') { o._.push(a); continue; }
      const [k, v] = a.startsWith('--') && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a];
      const takes = valued.includes(k), known = takes || flags.includes(k);
      if (known) { if (takes) { o[k] = v ?? args[++i]; if (o[k] === undefined) err(`switch \`${k.replace(/^-+/, '')}' requires a value`); } else o[k] = true; continue; }
      if (/^-[a-zA-Z]{2,}$/.test(a)) {          // joined short flags, such as -am
        const all = [...a.slice(1)].map(c => '-' + c);
        if (all.every((f, n) => flags.includes(f) || valued.includes(f) && n === all.length - 1)) {
          all.forEach(f => { if (valued.includes(f)) { o[f] = args[++i]; if (o[f] === undefined) err(`switch \`${f[1]}' requires a value`); } else o[f] = true; });
          continue;
        }
      }
      todo(`"git ${name} ${a}"`);
    }
    return o;
  }
  const allPaths = o => [...o._, ...o.paths || []];
  const noMatch = p => err(`pathspec '${p}' did not match any file(s) known to git`);

  function switchTo(name, { create, detach, checkout } = {}) {
    if (R.conflicts.size) throw new Stop(checkout ? 'error: you need to resolve your current index first' : `fatal: cannot switch branch while merging\nConsider "git merge --quit" or "git worktree add".`, 128);
    if (name === '-') name = R.last || die('invalid reference: @{-1}');
    let start = headCommit(), line;
    if (create) {
      if (R.refs.has(name)) die(`a branch named '${name}' already exists`);
      if (!/^[\w][\w./-]*$/.test(name) || /\.\.|\/$|\.lock$/.test(name)) die(`'${name}' is not a valid branch name`);
      if (create !== true) start = rev(create) || die(`invalid reference: ${create}`);
      line = `Switched to a new branch '${name}'`;
    } else if (detach) {
      start = rev(name) || die(`invalid reference: ${name}`);
    } else if (R.head.branch === name) { say(edits(), `Already on '${name}'`, tracking()); return; }
    else if (R.refs.has(name)) { start = R.refs.get(name); line = `Switched to branch '${name}'`; }
    else {
      const from = [...R.remotes.keys()].map(r => `${r}/${name}`).find(r => R.remoteRefs.has(r));
      if (from) { start = R.remoteRefs.get(from); say(`branch '${name}' set up to track '${from}'.`); line = `Switched to a new branch '${name}'`; }
      else if (rev(name)) {
        if (!checkout) throw new Stop(`fatal: a branch is expected, got ${R.remoteRefs.has(name) ? 'remote branch' : 'commit'} '${name}'\nhint: If you want to detach HEAD at the commit, try again with the --detach option.`, 128);
        detach = true; start = rev(name);
      } else if (checkout) noMatch(name); else die(`invalid reference: ${name}`);
      if (from) { if (start) moveTo(start.tree, 'checkout'); R.upstream.set(name, from); }
    }
    if (start && start !== headCommit()) moveTo(start.tree, 'checkout');
    const was = R.head.branch; if (was) R.last = was;
    R.head = detach ? { commit: start } : { branch: name };
    if (!detach && start) R.refs.set(name, start);
    if (!create) say(edits());
    if (detach) say(...checkout ? [`Note: switching to '${name}'.`, '', "You are in 'detached HEAD' state. To keep commits you make here,", 'create a branch with git switch -c <new-branch-name>.', ''] : [], `HEAD is now at ${short(start)} ${subject(start)}`);
    else say(line, create ? [] : tracking());
  }
  const edits = () => { const t = headTree(), w = tracked(); return changes(t, w).flatMap(c => c.from ? [`D\t${c.from}`, `A\t${c.path}`] : [`${c.st}\t${c.path}`]).sort((a, b) => a.slice(2) < b.slice(2) ? -1 : 1); };

  function restore(paths, { toStage, toWork, source }) {
    if (!paths.length) die('you must specify path(s) to restore');
    const tree = source ? needRev(source).tree : toStage ? headTree() : R.index;
    const work1 = toWork || !toStage;
    for (const a of paths) {
      const pool = new Set([...tree.keys(), ...(toStage || source ? R.index.keys() : [])]), hit = pick(a, pool);
      if (!hit.length) noMatch(a);
      if (hit.some(p => R.conflicts.has(p)) && work1 && !source) err(`path '${hit.find(p => R.conflicts.has(p))}' is unmerged`);
      hit.forEach(p => { if (toStage) stage(p, tree.get(p)); if (work1) put(p, tree.get(p)); });
    }
  }
  function describe(c, list, first, extra = []) {
    say(`[${R.head.branch || 'detached HEAD'}${first ? ' (root-commit)' : ''} ${short(c)}] ${subject(c)}`, extra, list.length ? totals(list) : [], modes(list));
  }
  function refNames(c) {
    const out = [];
    if (headCommit() === c) out.push(R.head.branch ? `HEAD -> ${R.head.branch}` : 'HEAD');
    [...R.remoteRefs].filter(([, x]) => x === c).map(([n]) => n).sort().reverse().forEach(n => out.push(n));
    [...R.refs].filter(([n, x]) => x === c && n !== R.head.branch).map(([n]) => n).sort().forEach(n => out.push(n));
    return out.length ? ` (${out.join(', ')})` : '';
  }
  const full = c => [`commit ${c.hash}${refNames(c)}`, ...c.parents.length > 1 ? ['Merge: ' + c.parents.map(short).join(' ')] : [], `Author: ${c.who[0]} <${c.who[1]}>`, `Date:   ${when(c.wrote)}`, '', ...c.msg.split('\n').map(l => l ? '    ' + l : l)];

  const git = {
    init(args) {
      const o = opts_('init', args, ['-q'], ['-b', '--initial-branch']), d = o._[0] ? resolve(o._[0]) : cwd;
      addDirs(d);
      if (repos.has(d)) { say(`Reinitialized existing Git repository in ${d}/.git/`); return; }
      const r = newRepo(); r.head.branch = o['-b'] || o['--initial-branch'] || globals.get('init.defaultBranch') || 'main';
      repos.set(d, r);
      say(`Initialized empty Git repository in ${d}/.git/`);
    },
    clone(args) {
      const o = opts_('clone', args, []), url = o._[0];
      if (!url) die('You must specify a repository to clone.');
      const name = o._[1] || url.replace(/\/+$/, '').split(/[/:]/).pop().replace(/\.git$/, ''), d = resolve(name);
      if (dirs.has(d) && [...files.keys()].some(f => inside(f, d))) die(`destination path '${name}' already exists and is not an empty directory.`);
      if (!servers.has(url)) servers.set(url, new Map(servers.get(MINE)));
      addDirs(d);
      R = newRepo(); top = d; repos.set(d, R);
      R.remotes.set('origin', url);
      for (const [b, c] of servers.get(url)) R.remoteRefs.set('origin/' + b, c);
      const c = R.remoteRefs.get('origin/main');
      R.refs.set('main', c); R.upstream.set('main', 'origin/main'); R.remoteRefs.set('origin/HEAD', c);
      c.tree.forEach((t, p) => { write(p, t); stage(p, t); });
      say(`Cloning into '${name}'...`);
    },
    config(args) {
      const o = opts_('config', args, ['--global', '--local', '--list', '-l', '--unset', '--get']);
      let inRepo = true; try { root(); } catch { inRepo = false; }
      const repo = inRepo ? repos.get(root()) : null;
      if (['list', 'set', 'get', 'unset'].includes(o._[0]) && !o._[0].includes('.')) o['--' + o._.shift()] = true;
      if (o['--list'] || o['-l']) {
        if (!o['--local']) globals.forEach((v, k) => say(`${k.toLowerCase()}=${v}`));
        if (repo && !o['--global']) {
          repo.config.forEach((v, k) => say(`${k.toLowerCase()}=${v}`));
          repo.remotes.forEach((u, n) => say(`remote.${n}.url=${u}`, `remote.${n}.fetch=+refs/heads/*:refs/remotes/${n}/*`));
          repo.upstream.forEach((u, b) => say(`branch.${b}.remote=${u.split('/')[0]}`, `branch.${b}.merge=refs/heads/${u.slice(u.indexOf('/') + 1)}`));
        }
        return;
      }
      const [k, v] = o._;
      if (!k) todo('"git config" without a setting name');
      if (!k.includes('.')) err(`key does not contain a section: ${k}`);
      if (o['--unset']) { (o['--global'] || !repo ? globals : repo.config).delete(k); return; }
      if (v === undefined) { const got = (o['--global'] ? null : repo?.config.get(k)) ?? globals.get(k); if (got === undefined) throw new Stop(''); say(got); return; }
      if (!o['--global'] && !repo) die('not in a git directory');
      (o['--global'] ? globals : repo.config).set(k, v);
    },
    status(args) { const o = opts_('status', args, ['-s', '--short']); say(o['-s'] || o['--short'] ? short2() : status()); },
    add(args) {
      const o = opts_('add', args, ['-A', '--all', '-u', '-f', '--force', '-v']), list = allPaths(o), w = work();
      const all = o['-A'] || o['--all'];
      if (!list.length && !all && !o['-u']) { say('Nothing specified, nothing added.', "hint: Maybe you wanted to say 'git add .'?"); return; }
      const pool = new Set([...w.keys(), ...R.index.keys(), ...R.conflicts]), force = o['-f'] || o['--force'], todoList = new Set();
      for (const a of list.length ? list : [top]) {
        const hit = pick(a, pool);
        if (!hit.length && !dirs.has(resolve(a))) die(`pathspec '${a}' did not match any files`);
        const ok = hit.filter(p => R.index.has(p) || R.conflicts.has(p) || force || !ignored(p));
        if (hit.length && !ok.length && a !== '.' && list.length) throw new Stop(['The following paths are ignored by one of your .gitignore files:', a, 'hint: Use -f if you really want to add them.'].join('\n'));
        ok.forEach(p => todoList.add(p));
      }
      for (const p of [...todoList].sort()) {
        if (o['-u'] && !R.index.has(p)) continue;
        if (o['-v'] && R.index.get(p) !== w.get(p)) say(`${w.has(p) ? 'add' : 'remove'} '${p}'`);
        stage(p, w.get(p)); R.conflicts.delete(p);
      }
    },
    commit(args) {
      const o = { m: [] }, rest = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (/^-a?m$/.test(a) || a === '--message') { if (args[i + 1] === undefined) err("switch `m' requires a value"); o.m.push(args[++i]); if (a === '-am') rest.push('-a'); }
        else if (/^-m./.test(a)) o.m.push(a.slice(2));
        else if (a.startsWith('--message=')) o.m.push(a.slice(10));
        else rest.push(a);
      }
      Object.assign(o, opts_('commit', rest, ['-a', '--all', '--amend', '--no-edit', '--allow-empty', '-q']));
      if (o._.length) { if (R.merging) die('cannot do a partial commit during a merge.'); todo('naming files in "git commit". Use "git add" first'); }
      if (o['-a'] || o['--all']) { const w = work(); [...R.index.keys(), ...R.conflicts].forEach(p => stage(p, w.get(p))); R.conflicts.clear(); }
      if (R.conflicts.size) throw new Stop(['error: Committing is not possible because you have unmerged files.', "hint: Fix them up in the work tree, and then use 'git add/rm <file>'", 'hint: as appropriate to mark resolution and make a commit.', 'fatal: Exiting because of an unresolved conflict.', ...[...R.conflicts].map(p => 'U\t' + p)].join('\n'), 128);
      const h = headCommit(), amend = o['--amend'];
      if (amend && !h) die('You have nothing yet to amend.');
      const parents = amend ? h.parents : [h, R.merging?.commit].filter(Boolean);
      const was = amend ? h.parents[0]?.tree || new Map() : headTree(), list = changes(was, R.index);
      if (!list.length && !R.merging && !amend && !o['--allow-empty']) { say(status(true)); throw new Stop(''); }
      let msg = o.m.join('\n\n');
      if (!msg && !o.m.length) {
        msg = R.merging?.msg || (amend ? h.msg : '');
        if (!msg) throw new Stop('Real Git would open a text editor here for the message. This practice terminal has no editor, so add one with -m "message".');
      }
      if (!msg.trim()) throw new Stop('Aborting commit due to empty commit message.');
      const merging = R.merging, c = commitOf(R.index, parents, msg, now, amend ? h.who : undefined, amend ? h.wrote : now);
      setHead(c); R.merging = null;
      if (merging) say(`[${R.head.branch || 'detached HEAD'} ${short(c)}] ${subject(c)}`); else describe(c, list, !parents.length, amend ? [` Date: ${when(h.wrote)}`] : []);
    },
    diff(args) {
      const o = opts_('diff', args, ['--staged', '--cached', '--stat', '--name-only']), revs = [];
      let paths = o.paths || [];
      for (const a of o._) {
        const range = /^(.+?)\.\.\.?(.+)$/.exec(a);
        if (range) revs.push(needRev(range[1]), needRev(range[2]));
        else if (!paths.length && rev(a)) revs.push(rev(a)); else if (pick(a, [...work().keys(), ...R.index.keys()]).length) paths.push(a); else needRev(a);
      }
      let list = revs.length === 2 ? changes(revs[0].tree, revs[1].tree) : o['--staged'] || o['--cached'] ? changes(revs[0]?.tree || headTree(), R.index).filter(c => !R.conflicts.has(c.path))
        : revs.length ? changes(revs[0].tree, tracked()) : unstaged();
      if (paths.length) list = list.filter(c => paths.some(a => pick(a, [c.path]).length));
      if (!revs.length) R.conflicts.forEach(p => say(`* Unmerged path ${p}`));
      if (list.length) say(o['--stat'] ? stat(list) : o['--name-only'] ? list.map(c => c.path) : patch(list));
    },
    log(args) {
      let max = Infinity;
      args = args.filter(a => { const m = /^-(?:n)?(\d+)$/.exec(a); if (m) max = +m[1]; return !m; });
      const o = opts_('log', args, ['--oneline', '--all', '--stat', '-p', '--patch', '--decorate', '--reverse', '--no-merges'], ['-n', '--max-count']);
      max = +(o['-n'] ?? o['--max-count'] ?? max);
      const range = /^(.+?)\.\.(.+)$/.exec(o._[0] || ''), hide = range ? ancestors(needRev(range[1])) : new Set();
      if (o.paths?.length || o._.length > 1) todo('"git log" for single files');
      if (!o._.length && !headCommit()) die(`your current branch '${R.head.branch}' does not have any commits yet`);
      const starts = range ? [needRev(range[2])] : o['--all'] ? [headCommit(), ...R.refs.values(), ...R.remoteRefs.values()] : [o._[0] ? needRev(o._[0]) : headCommit()];
      const seen = new Set(), q = []; let list = [];
      const push = c => { if (seen.has(c) || hide.has(c)) return; seen.add(c); let i = q.length; while (i && q[i - 1].time < c.time) i--; q.splice(i, 0, c); };
      starts.forEach(push);
      while (q.length) { const c = q.shift(); if (!(o['--no-merges'] && c.parents.length > 1)) list.push(c); c.parents.forEach(push); }
      list = list.slice(0, max); if (o['--reverse']) list.reverse();
      list.forEach((c, i) => {
        if (o['--oneline']) say(`${short(c)}${refNames(c)} ${subject(c)}`); else say(i ? [''] : [], full(c));
        const d = c.parents.length > 1 ? [] : changes(c.parents[0]?.tree || new Map(), c.tree);
        if (d.length && o['--stat']) say(o['--oneline'] ? [] : [''], stat(d)); else if (d.length && (o['-p'] || o['--patch'])) say(o['--oneline'] ? [] : [''], patch(d));
      });
    },
    show(args) {
      const o = opts_('show', args, ['--stat', '--oneline']), c = needRev(o._[0] || 'HEAD');
      const d = c.parents.length > 1 ? [] : changes(c.parents[0]?.tree || new Map(), c.tree);
      say(o['--oneline'] ? `${short(c)}${refNames(c)} ${subject(c)}` : full(c));
      if (d.length) say(o['--oneline'] ? [] : [''], o['--stat'] ? stat(d) : patch(d));
    },
    switch(args) {
      const o = opts_('switch', args, ['-d', '--detach'], ['-c', '--create']), c = o['-c'] || o['--create'];
      if (c) return switchTo(c, { create: o._[0] || true });
      if (!o._.length) die('missing branch or commit argument');
      switchTo(o._[0], { detach: o['-d'] || o['--detach'] });
    },
    checkout(args) {
      const o = opts_('checkout', args, [], ['-b']);
      if (o['-b']) return switchTo(o['-b'], { create: o._[0] || true });
      if (o.paths) return restore(o.paths, { source: o._[0], toStage: !!o._[0], toWork: true });
      if (!o._.length) return say(edits(), tracking());
      const a = o._[0];
      if (o._.length === 1 && !R.refs.has(a) && !rev(a) && pick(a, R.index.keys()).length) {
        const hit = pick(a, R.index.keys()), n = hit.filter(p => work().get(p) !== R.index.get(p)).length;
        restore([a], {}); return say(`Updated ${n} path${n === 1 ? '' : 's'} from the index`);
      }
      switchTo(a, { checkout: true });
    },
    branch(args) {
      const o = opts_('branch', args, ['-d', '-D', '--delete', '-m', '-M', '-a', '--all', '-r', '-v', '--show-current', '--list']);
      if (o['--show-current']) return say(R.head.branch || []);
      if (o['-d'] || o['-D'] || o['--delete']) {
        if (!o._.length) die('branch name required');
        for (const b of o._) {
          if (!R.refs.has(b)) err(`branch '${b}' not found.`);
          if (R.head.branch === b) err(`Cannot delete branch '${b}' checked out at '${top}'`);
          const c = R.refs.get(b), into = R.remoteRefs.get(R.upstream.get(b)) || headCommit();
          if (!o['-D'] && !contains(into, c)) throw new Stop(`error: the branch '${b}' is not fully merged.\nIf you are sure you want to delete it, run 'git branch -D ${b}'`);
          R.refs.delete(b); R.upstream.delete(b); say(`Deleted branch ${b} (was ${short(c)}).`);
        }
        return;
      }
      if (o['-m'] || o['-M']) {
        const [from, to] = o._.length > 1 ? o._ : [R.head.branch, o._[0]];
        if (!to) die('branch name required');
        if (R.refs.has(to) && !o['-M'] && to !== from) die(`a branch named '${to}' already exists`);
        const c = R.refs.get(from);
        if (!c && from !== R.head.branch) die(`no branch named '${from}'`);
        if (from === to) return;
        if (c) { R.refs.delete(from); R.refs.set(to, c); }
        if (R.upstream.has(from)) { R.upstream.set(to, R.upstream.get(from)); R.upstream.delete(from); }
        if (R.head.branch === from) R.head.branch = to;
        return;
      }
      if (o._.length && !o['--list']) {
        const [b, at] = o._;
        if (R.refs.has(b)) die(`a branch named '${b}' already exists`);
        const c = rev(at || 'HEAD') || die(`not a valid object name: '${at || R.head.branch}'`);
        R.refs.set(b, c); return;
      }
      const rows = [];
      if (!o['-r']) {
        if (!R.head.branch) rows.push(['* ', `(HEAD detached at ${short(R.head.commit)})`, R.head.commit]);
        [...R.refs].sort((a, b) => a[0] < b[0] ? -1 : 1).forEach(([n, c]) => rows.push([n === R.head.branch ? '* ' : '  ', n, c]));
      }
      if (o['-a'] || o['--all'] || o['-r']) [...R.remoteRefs].sort((a, b) => a[0] < b[0] ? -1 : 1).forEach(([n, c]) => rows.push(['  ', (o['-r'] ? '' : 'remotes/') + n + (n.endsWith('/HEAD') ? ' -> origin/main' : ''), c]));
      const w = Math.max(0, ...rows.map(r => r[1].length));
      say(rows.map(([m, n, c]) => m + (o['-v'] ? `${n.padEnd(w)} ${short(c)} ${subject(c)}` : n)));
    },
    merge(args) {
      const o = opts_('merge', args, ['--abort', '--no-ff', '--ff-only', '--no-edit', '--ff'], ['-m']);
      if (o['--abort']) {
        if (!R.merging) die('There is no merge to abort (MERGE_HEAD missing).');
        const t = headTree();
        changes(t, R.index).concat([...R.conflicts].map(path => ({ path })), changes(t, R.merging.commit.tree)).forEach(c => { [c.path, c.from].filter(Boolean).forEach(p => { if (t.has(p) || R.merging.commit.tree.has(p)) { put(p, t.get(p)); stage(p, t.get(p)); } }); });
        R.merging = null; R.conflicts.clear(); return;
      }
      noConflicts('Merging');
      if (R.merging) die('You have not concluded your merge (MERGE_HEAD exists).');
      if (o._.length > 1) todo('merging several branches at once');
      const b = o._[0] || R.upstream.get(R.head.branch) || die('No remote for the current branch.'), c = rev(b);
      if (!c) throw new Stop(`merge: ${b} - not something we can merge`);
      const kind = R.refs.has(b) ? 'branch' : R.remoteRefs.has(b) ? 'remote-tracking branch' : 'commit';
      merge(c, b, o['-m'] || `Merge ${kind} '${b}'${R.head.branch === 'main' || !R.head.branch ? '' : ` into ${R.head.branch}`}`, { noFf: o['--no-ff'], ffOnly: o['--ff-only'] });
    },
    remote(args) {
      const o = opts_('remote', args, ['-v', '--verbose']), [cmd, n, u] = o._;
      if (!cmd) return [...R.remotes].sort().forEach(([k, v]) => say(o['-v'] || o['--verbose'] ? [`${k}\t${v} (fetch)`, `${k}\t${v} (push)`] : k));
      const missing = () => { throw new Stop(`error: No such remote '${n}'`, 2); };
      if (cmd === 'add') { if (!u) throw new Stop('usage: git remote add <name> <url>', 129); if (R.remotes.has(n)) err(`remote ${n} already exists.`); R.remotes.set(n, u); }
      else if (cmd === 'remove' || cmd === 'rm') { if (!R.remotes.delete(n)) missing(); for (const k of [...R.remoteRefs.keys()]) if (k.startsWith(n + '/')) R.remoteRefs.delete(k); for (const [b, k] of [...R.upstream]) if (k.startsWith(n + '/')) R.upstream.delete(b); }
      else if (cmd === 'set-url') { if (!R.remotes.has(n)) missing(); R.remotes.set(n, u); }
      else if (cmd === 'get-url') { if (!R.remotes.has(n)) missing(); say(R.remotes.get(n)); }
      else todo(`"git remote ${cmd}"`);
    },
    fetch(args) { const o = opts_('fetch', args, ['--all', '--prune', '-p']); if (!R.remotes.size && !o._[0]) return; fetch(o._[0] || 'origin'); },
    pull(args) {
      const o = opts_('pull', args, ['--no-rebase', '--ff-only', '--no-edit']), b = R.head.branch;
      noConflicts('Pulling');
      if (R.merging) die('You have not concluded your merge (MERGE_HEAD exists).');
      const up = R.upstream.get(b);
      if (!o._.length && !up) throw new Stop(['There is no tracking information for the current branch.', 'Please specify which branch you want to merge with.', '', `    git pull <remote> <branch>`, '', 'If you wish to set tracking information for this branch you can do so with:', '', `    git branch --set-upstream-to=origin/<branch> ${b}`].join('\n'));
      const name = o._[0] || up.split('/')[0], from = o._[1] || (up ? up.slice(up.indexOf('/') + 1) : b);
      fetch(name);
      const { url, branches } = server(name), c = branches.get(from);
      if (!c) die(`couldn't find remote ref ${from}`);
      const h = headCommit();
      if (h && !contains(h, c) && !contains(c, h) && !o['--no-rebase'] && conf('pull.rebase') !== 'false') {
        throw new Stop(['hint: You have divergent branches and need to specify how to reconcile them.', 'hint: To merge them, run: git pull --no-rebase', 'fatal: Need to specify how to reconcile divergent branches.'].join('\n'), 128);
      }
      merge(c, c.hash, `Merge branch '${from}' of ${url.replace(/\.git$/, '')}`, { ffOnly: o['--ff-only'] });
    },
    push(args) {
      const o = opts_('push', args, ['-u', '--set-upstream', '--force', '-f', '--force-with-lease', '--delete', '-d']), b = R.head.branch, up = R.upstream.get(b);
      if (!o._.length && !R.remotes.size) throw new Stop(['fatal: No configured push destination.', 'Either specify the URL from the command-line or configure a remote repository using', '', '    git remote add <name> <url>', '', 'and then push using the remote name', '', '    git push <name>'].join('\n'), 128);
      if (!o._[1] && !b) die('You are not currently on a branch.');
      if (!o._[1] && !up) throw new Stop([`fatal: The current branch ${b} has no upstream branch.`, 'To push the current branch and set the remote as upstream, use', '', `    git push --set-upstream ${o._[0] || 'origin'} ${b}`].join('\n'), 128);
      const name = o._[0] || up.split('/')[0], ref = o._[1] || b, { url, branches } = server(name);
      if (ref.includes(':')) todo('"git push" with a colon');
      if (o['--delete'] || o['-d']) {
        if (!branches.delete(ref)) throw new Stop(`error: unable to delete '${ref}': remote ref does not exist\nerror: failed to push some refs to '${url}'`);
        R.remoteRefs.delete(`${name}/${ref}`); return say(`To ${url}`, ` - [deleted]         ${ref}`);
      }
      const src = ref === 'HEAD' ? b : ref, c = R.refs.get(src);
      if (!c) throw new Stop(`error: src refspec ${ref} does not match any\nerror: failed to push some refs to '${url}'`);
      const had = branches.get(src), force = o['--force'] || o['-f'] || o['--force-with-lease'], track = `${name}/${src}`;
      if (had === c) say('Everything up-to-date');
      else {
        if (had && !contains(c, had) && !force) throw new Stop([`To ${url}`, ` ! [rejected]        ${src} -> ${src} (${objects.has(had.hash) && ancestors(R.remoteRefs.get(track)).has(had) ? 'non-fast-forward' : 'fetch first'})`, `error: failed to push some refs to '${url}'`, 'hint: The remote has commits that you do not have.', "hint: Use 'git pull' before pushing again."].join('\n'));
        branches.set(src, c); pushed = true;
        say(`To ${url}`, !had ? ` * [new branch]      ${src} -> ${src}` : contains(c, had) ? `   ${short(had)}..${short(c)}  ${src} -> ${src}` : ` + ${short(had)}...${short(c)} ${src} -> ${src} (forced update)`);
      }
      R.remoteRefs.set(track, c);
      if (src === 'main' && R.remoteRefs.has(`${name}/HEAD`)) R.remoteRefs.set(`${name}/HEAD`, c);
      if (o['-u'] || o['--set-upstream']) { R.upstream.set(src, track); say(`branch '${src}' set up to track '${track}'.`); }
    },
    restore(args) {
      const o = opts_('restore', args, ['--staged', '-S', '--worktree', '-W'], ['--source', '-s']);
      const s = o['--staged'] || o['-S'];
      if (s && !headCommit()) die('could not resolve HEAD');
      restore(allPaths(o), { toStage: s, toWork: o['--worktree'] || o['-W'], source: o['--source'] || o['-s'] });
    },
    revert(args) {
      const o = opts_('revert', args, ['--no-edit']), c = needRev(o._[0] || die('no commit given to revert')), h = headCommit();
      if (o._.length > 1) todo('reverting several commits at once');
      if (c.parents.length > 1) throw new Stop(`error: commit ${c.hash} is a merge but no -m option was given.\nfatal: revert failed`, 128);
      if (staged().length) throw new Stop('error: your local changes would be overwritten by revert.\nhint: commit your changes or stash them to proceed.\nfatal: revert failed', 128);
      const m = mergeTrees(c.tree, h.tree, c.parents[0]?.tree || new Map(), ['HEAD', `parent of ${short(c)} (${subject(c)})`]);
      if (m.clash.length) throw new Stop([...m.notes, `error: could not revert ${short(c)}... ${subject(c)}`, 'This practice Git stops here without changing your files. Real Git would ask you to fix the conflict.'].join('\n'));
      const list = changes(h.tree, m.tree);
      moveTo(m.tree, 'merge');
      say(m.notes);
      const n = commitOf(m.tree, [h], `Revert "${subject(c)}"\n\nThis reverts commit ${c.hash}.`);
      setHead(n); describe(n, list, false, [` Date: ${when()}`]);
    },
    reset(args) {
      const o = opts_('reset', args, ['--soft', '--mixed', '--hard']), h = headCommit();
      let at = 'HEAD', paths = o.paths || [];
      o._.forEach((a, i) => { if (!i && rev(a)) at = a; else paths.push(a); });
      if (paths.length) {
        if (o['--hard'] || o['--soft']) die(`Cannot do ${o['--hard'] ? 'hard' : 'soft'} reset with paths.`);
        const t = needRev(at).tree;
        paths.forEach(a => { const hit = pick(a, new Set([...t.keys(), ...R.index.keys()])); if (!hit.length) needRev(a); hit.forEach(p => stage(p, t.get(p))); });
      } else {
        if (!h) { R.index.clear(); return; }
        const c = needRev(at);
        if (o['--soft']) { if (R.merging) die('Cannot do a soft reset in the middle of a merge.'); return setHead(c); }
        if (o['--hard']) for (const p of new Set([...R.index.keys(), ...c.tree.keys(), ...R.conflicts])) put(p, c.tree.get(p));
        R.index = new Map(c.tree); R.merging = null; R.conflicts.clear(); setHead(c);
        if (o['--hard']) return say(`HEAD is now at ${short(c)} ${subject(c)}`);
      }
      const left = unstaged();
      if (left.length) say('Unstaged changes after reset:', left.map(c => `${c.st}\t${c.path}`));
    },
    stash(args) {
      const cmd = args[0] && args[0][0] !== '-' ? args[0] : 'push', o = opts_('stash', args[0] === cmd ? args.slice(1) : args, ['-u', '--include-untracked'], ['-m', '--message']);
      const nth = () => { const n = +(String(o._[0] ?? 0).match(/\d+/)?.[0] ?? 0); if (!R.stash.length) throw new Stop('No stash entries found.'); return R.stash[n] ? n : err(`stash@{${n}} is not a valid reference`); };
      const drop = n => { const [s] = R.stash.splice(n, 1); return s; };
      if (cmd === 'push') {
        const h = headCommit(); if (!h) throw new Stop('You do not have the initial commit yet');
        noConflicts('Stashing');
        const extra = o['-u'] || o['--include-untracked'] ? untracked() : [], w = work();
        if (!staged().length && !unstaged().length && !extra.length) return say('No local changes to save');
        const at = `${R.head.branch || '(no branch)'}: `, m = o['-m'] || o['--message'], msg = m ? `On ${at}${m}` : `WIP on ${at}${short(h)} ${subject(h)}`;
        const idx = commitOf(R.index, [h], `index on ${at}${short(h)} ${subject(h)}`), more = new Map(extra.map(p => [p, w.get(p)]));
        const c = commitOf(tracked(), [h, idx, ...extra.length ? [commitOf(more, [], `untracked files on ${at}${short(h)} ${subject(h)}`)] : []], msg);
        R.stash.unshift(c);
        for (const p of new Set([...R.index.keys(), ...h.tree.keys(), ...extra])) put(p, h.tree.get(p));
        R.index = new Map(h.tree);
        return say(`Saved working directory and index state ${msg}`);
      }
      if (cmd === 'list') return say(R.stash.map((s, i) => `stash@{${i}}: ${subject(s)}`));
      if (cmd === 'clear') { R.stash = []; return; }
      if (cmd === 'show') { const s = R.stash[nth()]; return say(stat(changes(s.parents[0].tree, s.tree))); }
      if (cmd === 'drop') { const n = nth(), s = drop(n); return say(`Dropped refs/stash@{${n}} (${s.hash})`); }
      if (cmd !== 'pop' && cmd !== 'apply') todo(`"git stash ${cmd}"`);
      const n = nth(), s = R.stash[n], base = s.parents[0].tree, t = headTree(), w = work(), extra = s.parents[2]?.tree || new Map();
      const m = mergeTrees(base, t, s.tree, ['Updated upstream', 'Stashed changes']), kept = cmd === 'pop' ? ['The stash entry is kept in case you need it again.'] : [];
      const list = changes(t, m.tree).flatMap(c => c.from ? [c.path, c.from] : [c.path]);
      const block = list.filter(p => R.index.has(p) ? dirty(p) : w.has(p));
      if (block.length) throw new Stop(['error: Your local changes to the following files would be overwritten by merge:', ...block.map(p => '\t' + p), 'Please commit your changes or stash them before you merge.', 'Aborting', ...kept].join('\n'));
      const stray = [...extra.keys()].filter(p => w.has(p));
      if (stray.length) throw new Stop([...stray.map(p => `${p} already exists, no checkout`), 'error: could not restore untracked files from stash', ...kept].join('\n'));
      list.forEach(p => { put(p, m.tree.get(p)); if (!t.has(p)) stage(p, m.tree.get(p)); });
      extra.forEach((x, p) => write(p, x));
      if (m.clash.length) { R.conflicts = new Set(m.clash); say(m.notes); throw new Stop([...status(), ...kept].join('\n')); }
      say(m.notes, status());
      if (cmd === 'pop') { drop(n); say(`Dropped refs/stash@{${n}} (${s.hash})`); }
    },
    rm(args) {
      const o = opts_('rm', args, ['--cached', '-r', '-f', '--force']), list = allPaths(o);
      if (!list.length) die('No pathspec was given. Which files should I remove?');
      for (const a of list) {
        const hit = pick(a, R.index.keys());
        if (!hit.length) die(`pathspec '${a}' did not match any files`);
        if (!o['-r'] && dirs.has(resolve(a))) die(`not removing '${a}' recursively without -r`);
        for (const p of hit) {
          const w = work().get(p);
          if (!o['--cached'] && !o['-f'] && !o['--force'] && w !== undefined && dirty(p)) throw new Stop(R.index.get(p) !== headTree().get(p)
            ? `error: the following file has changes staged in the index:\n    ${p}\n(use --cached to keep the file, or -f to force removal)` : `error: the following file has local modifications:\n    ${p}\n(use --cached to keep the file, or -f to force removal)`);
          stage(p); R.conflicts.delete(p); if (!o['--cached'] && w !== undefined) erase(p); say(`rm '${p}'`);
        }
      }
    },
    mv(args) {
      const o = opts_('mv', args, []), [a, b] = o._;
      if (!b) throw new Stop('usage: git mv <source> <destination>', 129);
      const from = resolve(a).slice(top.length + 1), to = (dirs.has(resolve(b)) ? resolve(b) + '/' + a.split('/').pop() : resolve(b)).slice(top.length + 1);
      if (!R.index.has(from)) die(`${files.has(resolve(a)) ? 'not under version control' : 'bad source'}, source=${a}, destination=${b}`);
      if (work().has(to)) die(`destination exists, source=${a}, destination=${b}`);
      const t = work().get(from); stage(to, R.index.get(from)); stage(from); write(to, t); erase(from);
    },
    version() { say('git version 2 (Studybox practice Git)'); },
  };

  /* ----------------------------------------------------------- shell commands */
  const kids = d => { const pre = d === '/' ? '/' : d + '/', s = new Set(); [...files.keys(), ...dirs, ...[...repos.keys()].map(r => r + '/.git')].forEach(p => { if (p.startsWith(pre) && p !== pre) s.add(p.slice(pre.length).split('/')[0]); }); return [...s].sort(); };
  const noFile = (c, p) => { throw new Stop(`${c}: ${p}: No such file or directory`); };
  const shell = {
    echo(a) { say(a.join(' ').split('\n')); },
    pwd() { say(cwd); },
    cat(a) { if (!a.length) todo('"cat" without a file name'); a.forEach(p => { const t = files.get(resolve(p)); if (t === undefined) { if (dirs.has(resolve(p))) throw new Stop(`cat: ${p}: Is a directory`); noFile('cat', p); } say(linesOf(t)); }); },
    ls(a) {
      const all = a.some(x => /^-\w*[aA]/.test(x)), where = a.filter(x => x[0] !== '-');
      for (const p of where.length ? where : ['.']) {
        const f = resolve(p);
        if (files.has(f)) { say(p); continue; }
        if (!dirs.has(f)) noFile('ls', p);
        say(kids(f).filter(n => all || n[0] !== '.'));
      }
    },
    mkdir(a) { a.filter(x => x[0] !== '-').forEach(p => { const f = resolve(p); if (dirs.has(f) || files.has(f)) { if (a.includes('-p')) return; throw new Stop(`mkdir: ${p}: File exists`); } if (!a.includes('-p') && !dirs.has(parent(f))) noFile('mkdir', p); addDirs(f); }); },
    cd(a) { const f = resolve(a[0] || '~'); if (!dirs.has(f)) { if (files.has(f)) throw new Stop(`cd: ${a[0]}: Not a directory`); noFile('cd', a[0]); } cwd = f; },
    touch(a) { a.forEach(p => { const f = resolve(p); if (!dirs.has(parent(f))) noFile('touch', p); if (!files.has(f)) files.set(f, ''); }); },
    rm(a) {
      const f = a.filter(x => x[0] === '-').join(''), deep = /[rR]/.test(f);
      a.filter(x => x[0] !== '-').forEach(p => {
        const at = resolve(p);
        if (files.delete(at)) return;
        if (p.replace(/\/$/, '').endsWith('.git') && repos.has(parent(at)) && deep) { repos.delete(parent(at)); return; }
        if (!dirs.has(at)) { if (/f/.test(f)) return; noFile('rm', p); }
        if (!deep) throw new Stop(`rm: ${p}: is a directory`);
        if (inside(cwd, at)) throw new Stop(`rm: ${p}: you are inside this folder`);
        [...files.keys()].forEach(x => inside(x, at) && files.delete(x)); [...dirs].forEach(x => inside(x, at) && dirs.delete(x)); [...repos.keys()].forEach(x => inside(x, at) && repos.delete(x));
      });
    },
    mv(a) { const [x, y] = a.map(resolve); if (!y) throw new Stop('usage: mv source target'); if (!files.has(x)) dirs.has(x) ? todo('moving folders') : noFile('mv', a[0]); const to = dirs.has(y) ? y + '/' + x.split('/').pop() : y; if (!dirs.has(parent(to))) noFile('mv', a[1]); const t = files.get(x); files.delete(x); files.set(to, t); },
    cp(a) { const [x, y] = a.map(resolve); if (!y) throw new Stop('usage: cp source target'); if (!files.has(x)) dirs.has(x) ? todo('copying folders') : noFile('cp', a[0]); const to = dirs.has(y) ? y + '/' + x.split('/').pop() : y; if (!dirs.has(parent(to))) noFile('cp', a[1]); files.set(to, files.get(x)); },
    clear() {},
  };
  function runGit(args) {
    const [cmd, ...rest] = args;
    if (!cmd) throw new Stop('usage: git <command> [<args>]');
    if (cmd === '--version') return git.version();
    if (!Object.hasOwn(git, cmd)) {
      if (['rebase', 'cherry-pick', 'tag', 'blame', 'bisect', 'reflog', 'worktree', 'submodule', 'clean', 'help', 'gc', 'grep', 'show-ref', 'rev-parse', 'ls-files', 'shortlog', 'describe', 'archive', 'apply', 'am', 'format-patch'].includes(cmd)) todo(`"git ${cmd}"`);
      throw new Stop(`git: '${cmd}' is not a git command. See 'git --help'.`);
    }
    R = null;
    if (!['init', 'clone', 'config', 'version'].includes(cmd)) { top = root(); R = repos.get(top); }
    git[cmd](rest);
  }

  /* ----------------------------------------------------- the practice project */
  function world() {
    const day = 86400, who = ['Student', 'student@example.com'], own = opts.repo;
    let tree, tip, extra;
    if (own) {
      tree = new Map(own.files.filter(f => ['committed', 'modified', 'staged'].includes(f.state)).map(f => [f.path, f.text]));
      tip = commitOf(tree, [], 'Start the project', now - day, who);
    } else {
      tree = new Map([...FIRST, ...SECOND]);
      tip = commitOf(tree, [commitOf(new Map(FIRST), [], 'Add notes file', now - 3 * day, who)], 'Add meeting plan', now - 2 * day, who);
      extra = commitOf(new Map(tree).set('recipe.txt', 'Pancakes\n'), [tip], 'Add recipe', now - day, who);
    }
    servers.set(MINE, new Map([['main', tip]]));
    // A script that makes or copies its own repository starts in an empty folder instead.
    if (/^\s*git\s+(init|clone)\b/m.test(code)) return;
    top = cwd = HOME + '/project'; addDirs(top);
    R = newRepo(); repos.set(top, R);
    R.refs.set('main', tip);
    if (extra) R.refs.set('new-feature', extra);
    R.remotes.set('origin', MINE); R.remoteRefs.set('origin/main', tip); R.upstream.set('main', 'origin/main');
    R.index = new Map(tree); tree.forEach((t, p) => write(p, t));
    for (const f of own ? own.files : CHANGES) {
      if (f.state === 'modified') write(f.path, f.now);
      if (f.state === 'staged') { write(f.path, f.now); R.index.set(f.path, f.now); }
      if (f.state === 'added') { write(f.path, f.text); R.index.set(f.path, f.text); }
      if (f.state === 'untracked') write(f.path, f.text);
    }
    own?.folders.forEach(d => addDirs(top + '/' + d));
  }

  /* The folders, files, branches and commits as they stand, for the Git Directory popup. */
  const history = refs => [...refs].map(([name, c]) => {
    const all = [...ancestors(c)].sort((a, b) => b.time - a.time);
    return { name, commits: all.slice(0, 5).map(x => ({ hash: short(x), msg: subject(x) })), more: Math.max(0, all.length - 5) };
  });
  function snap() {
    const rel = p => p === HOME ? '~' : p.startsWith(HOME + '/') ? '~/' + p.slice(HOME.length + 1) : p;
    const tags = new Map(), gone = [], kept = [R, top];
    const repoList = [...repos].map(([d, r]) => {
      R = r; top = d;
      const at = p => d + '/' + p, tag = (p, t) => tags.set(at(p), t);
      untracked().forEach(p => tag(p, 'untracked'));
      staged().forEach(c => tag(c.path, c.st === 'D' ? 'deletion staged' : 'staged'));
      unstaged().forEach(c => { tag(c.path, tags.get(at(c.path)) === 'staged' ? 'staged + modified' : c.st === 'D' ? 'deleted' : 'modified'); });
      R.conflicts.forEach(p => tag(p, 'conflict'));
      [...work().keys()].filter(p => ignored(p) && !R.index.has(p)).forEach(p => tag(p, 'ignored'));
      tags.forEach((t, p) => { if (inside(p, d) && !files.has(p)) gone.push(p); });
      return { folder: rel(d), head: R.head.branch, branches: history(R.refs), merging: !!R.merging, stash: R.stash.length };
    });
    [R, top] = kept;
    const paths = [...[...dirs].map(p => [p, true]), ...[...repos.keys()].map(d => [d + '/.git', true]), ...[...files.keys(), ...gone].map(p => [p, false])];
    const items = paths.filter(([p]) => p.startsWith(HOME + '/'))
      .map(([p, dir]) => ({ path: p.slice(HOME.length + 1), dir, tag: tags.get(p) || '' }))
      .sort((a, b) => a.path < b.path ? -1 : 1);
    return { here: rel(cwd), items, repos: repoList, remotes: [...servers].filter(([url]) => [...repos.values()].some(r => [...r.remotes.values()].includes(url))).map(([url, b]) => ({ url, branches: history(b) })) };
  }

  world();
  const before = snap();
  const steps = [];
  let ok = true;
  for (const cmd of parseScript(code)) {
    if (cmd.link === '&&' && !ok) continue;
    out = [];
    const step = { cmd: cmd.raw, out, error: '' };
    steps.push(step);
    try {
      if (cmd.bad) throw new Stop(cmd.bad);
      let words = cmd.words, to = null, more = false;
      const at = words.findIndex(w => w.op);
      if (at >= 0) {
        if (words.length !== at + 2 || words[at + 1].op) throw new Stop('Put one file name after > or >>.');
        more = words[at].text === '>>'; to = words[at + 1].text; words = words.slice(0, at);
      }
      if (words[0]?.text === '$') words = words.slice(1);       // pasted with its prompt
      const args = words.flatMap(w => {
        if (w.quoted || !/[*?]/.test(w.text) || w.text.includes('/')) return [w.text];
        const rx = new RegExp('^' + glob(w.text) + '$'), hit = kids(cwd).filter(n => (n[0] !== '.' || w.text[0] === '.') && rx.test(n));
        return hit.length ? hit : [w.text];
      });
      const name = args.shift();
      if (to !== null) { const f = resolve(to); if (dirs.has(f)) throw new Stop(`${to}: Is a directory`); if (!dirs.has(parent(f))) throw new Stop(`${to}: No such file or directory`); }
      if (name === 'git') runGit(args);
      else if (name && Object.hasOwn(shell, name)) shell[name](args);
      else if (name) throw new Stop(`${name}: command not found. This practice terminal knows git, ${Object.keys(shell).join(', ')}.`);
      if (to !== null) {
        const f = resolve(to), text = out.length ? out.join('\n') + '\n' : '';
        files.set(f, more ? (files.get(f) || '') + text : text);
        step.out = [];
      }
      ok = true;
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      ok = false; step.error = e.message;
    }
  }
  return Object.assign(steps, { before, after: snap() });
}

/* The same shape as the other languages' engines in runtimes.js. */
export const gitEngine = {
  fresh: true,
  async start() {}, samples: async () => [], async writeFiles() {}, stop() {},
  async run(code, setup, files, opts) {
    const blocks = [];
    for (const s of runScript(code, opts)) {
      blocks.push({ type: 'cmd', text: s.cmd.split('\n').map((l, i) => (i ? '> ' : '$ ') + l).join('\n') });
      if (s.out.length) blocks.push({ type: 'stdout', text: s.out.join('\n') });
      if (s.error) blocks.push({ type: 'stderr', text: s.error });
    }
    return { blocks, images: [], failed: blocks.some(b => b.type === 'stderr') };
  },
};
