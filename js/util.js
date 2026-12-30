export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
export const uid = (p = 'f') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export const LANGUAGES = ['Python', 'R', 'SQL', 'Java', 'C', 'Git'];
/* Java and C examples are whole programs, so there is no shared Setup to run first.
   Git examples each start from a fresh practice project (js/git-sim.js). */
export const HAS_SETUP = new Set(['Python', 'R', 'SQL']);
export const PALETTE = [
  { name: 'Sky', value: '#cfe3f2' },
  { name: 'Sage', value: '#d9e6d5' },
  { name: 'Sand', value: '#efe2c8' },
  { name: 'Blush', value: '#f0d9d9' },
  { name: 'Lilac', value: '#ddd6ea' },
  { name: 'Peach', value: '#f7d3b8' },
  { name: 'Lemon', value: '#f3edae' },
  { name: 'Aqua', value: '#c2e6e2' },
];

let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---- Cleaning anything that comes from a file or the database ---- */
const str = (v, max) => String(v ?? '').slice(0, max);
const ms = v => { const n = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(n) ? n : Date.now(); };
const safeId = (v, p) => /^[\w-]{1,64}$/.test(v || '') ? v : uid(p);

/* A Git entry's own practice repo. Returns null (use the base repo) if nothing usable. */
export const REPO_STATES = ['committed', 'modified', 'staged', 'added', 'untracked'];
export const repoPath = p => {
  const parts = String(p ?? '').trim().replace(/^\.\//, '').replace(/\/+$/, '').split('/');
  const ok = parts.length <= 6 && parts.every(s => /^[\w. -]{1,40}$/.test(s) && !['.', '..', '.git'].includes(s));
  return ok ? parts.join('/') : '';
};
export function cleanRepo(r) {
  if (!r || typeof r !== 'object') return null;
  const files = [], taken = new Set(), folders = new Set();
  const above = p => p.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'));
  for (const f of (Array.isArray(r.files) ? r.files : []).slice(0, 40)) {
    const path = repoPath(f?.path);
    // A name cannot be both a file and a folder.
    if (!path || taken.has(path) || folders.has(path) || above(path).some(d => taken.has(d))) continue;
    taken.add(path); above(path).forEach(d => folders.add(d));
    const state = REPO_STATES.includes(f.state) ? f.state : 'committed';
    const out = { path, state, text: str(f.text, 2000) };
    if (state === 'modified' || state === 'staged') out.now = str(f.now, 2000);
    files.push(out);
  }
  const empty = (Array.isArray(r.folders) ? r.folders : []).slice(0, 20).map(repoPath)
    .filter(d => d && !taken.has(d) && !above(d).some(x => taken.has(x)));
  return files.length || empty.length ? { files, folders: [...new Set(empty)] } : null;
}
export function cleanEntry(e) {
  return {
    id: safeId(e.id, 'f'),
    name: str(e.name, 200) || 'Untitled',
    category: str(e.category, 100).trim() || 'Uncategorised',
    syntax: str(e.syntax, 5000),
    desc: str(e.desc, 20000),
    keywords: (Array.isArray(e.keywords) ? e.keywords : []).slice(0, 50).map(k => str(k, 100)).filter(Boolean),
    examples: (Array.isArray(e.examples) ? e.examples : []).slice(0, 30)
      .map(x => ({ code: str(x?.code, 20000), note: str(x?.note, 2000) })),
    repo: cleanRepo(e.repo),
    createdAt: ms(e.createdAt),
    updatedAt: ms(e.updatedAt),
  };
}
export function cleanDict(d) {
  return {
    id: safeId(d.id, 'd'),
    title: str(d.title, 80).trim() || 'Untitled',
    language: LANGUAGES.includes(d.language) ? d.language : 'Python',
    color: PALETTE.some(p => p.value === d.color) ? d.color : PALETTE[0].value,
    setup: str(d.setup, 20000),
    createdAt: ms(d.createdAt),
    updatedAt: ms(d.updatedAt),
    entries: (Array.isArray(d.entries) ? d.entries : []).map(cleanEntry),
  };
}

/* ---- Small key/value store for data files ---- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('guides', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbDo(mode, fn) {
  const db = await idb();
  try {
    return await new Promise((res, rej) => {
      const tx = db.transaction('kv', mode), rq = fn(tx.objectStore('kv'));
      tx.oncomplete = () => res(rq.result);
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  } finally { db.close(); }
}
export const idbGet = k => idbDo('readonly', s => s.get(k));
export const idbSet = (k, v) => idbDo('readwrite', s => s.put(v, k));
