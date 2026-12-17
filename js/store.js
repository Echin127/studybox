/* =====================================================================
   Where dictionaries live.
   Signed out: this browser's localStorage.
   Signed in:  the person's own rows in Supabase (see supabase/schema.sql).
   The rest of the site only calls the functions exported here.
   ===================================================================== */
import { cleanDict, cleanEntry, uid, PALETTE } from './util.js';

const GUEST_KEY = 'guides.guest.v1';
const cfg = window.SITE_CONFIG || {};
export const accountsOn = !!(cfg.supabaseUrl && cfg.supabaseKey);
export const supa = accountsOn
  ? window.supabase.createClient(new URL(cfg.supabaseUrl).origin, cfg.supabaseKey, { auth: { flowType: 'pkce' } })
  : null;

export const state = {
  dicts: [],
  user: null,
  loading: true,
  loadError: '',
  save: 'saved',          // saved | saving | error
  saveError: '',
  guestOffer: 0,          // guest dictionaries that could be added to the account
};
const listeners = new Set();
export const subscribe = fn => listeners.add(fn);
const emit = what => listeners.forEach(fn => fn(what));
export const getDict = id => state.dicts.find(d => d.id === id);
function setSave(s, err = '') { state.save = s; state.saveError = err; emit('save'); }

/* ---------------------------------------------------------------- guest */
let guestTouched = false;
function readGuest() {
  try {
    const g = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null');
    if (g && Array.isArray(g.dictionaries)) return { touched: !!g.touched, dictionaries: g.dictionaries.map(cleanDict) };
  } catch { /* unreadable: treat as a first visit */ }
  return null;
}
function writeGuest() {
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify({ touched: guestTouched, dictionaries: state.dicts }));
    setSave('saved');
  } catch {
    setSave('error', 'This browser is out of storage. Export your dictionaries to keep them.');
  }
}
function touchGuest() { guestTouched = true; writeGuest(); }

export async function loadSample(language) {
  const r = await fetch(`starter/${language.toLowerCase()}.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error('The sample did not load');
  const j = await r.json(), now = Date.now();
  return cleanDict({
    id: uid('d'), title: language, language, setup: j.setup,
    color: PALETTE[{ R: 3, SQL: 1, Java: 5, C: 7 }[language] ?? 0].value,
    createdAt: now, updatedAt: now, entries: j.functions,
  });
}
/* New users start with an empty home page. Samples can be added from the Samples page. */
const firstDicts = async () => [];

/* ---------------------------------------------------------------- cloud */
const pending = new Map();        // key -> { kind, dictId, id?, row? }
let flushing = null, flushTimer = 0, retryTimer = 0, epoch = 0;

const dictRow = (d, u) => ({
  user_id: u, id: d.id, title: d.title, language: d.language, color: d.color, setup: d.setup,
  created_at: new Date(d.createdAt).toISOString(), updated_at: new Date(d.updatedAt).toISOString(),
});
const entryRow = (dictId, e, u) => ({
  user_id: u, dict_id: dictId, id: e.id, name: e.name, category: e.category, syntax: e.syntax,
  description: e.desc, keywords: e.keywords, examples: e.examples,
  created_at: new Date(e.createdAt).toISOString(), updated_at: new Date(e.updatedAt).toISOString(),
});

function queue(key, op) {
  pending.set(key, op);
  setSave('saving');
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, 500);
}

/* Sends everything waiting. Resolves true once nothing is left unsaved. */
export function flush() {
  clearTimeout(flushTimer); clearTimeout(retryTimer);
  if (flushing) return flushing;
  const job = doFlush().finally(() => { if (flushing === job) flushing = null; });
  return flushing = job;
}
async function doFlush() {
  if (!state.user) return true;
  const mine = epoch, u = state.user.id;
  try {
    while (pending.size) {
      const batch = [...pending];
      const of = kind => batch.filter(([, op]) => op.kind === kind);
      // An op replaced by a newer edit while it was being sent stays queued.
      const send = async (ops, request) => {
        const { error } = await request;
        if (mine !== epoch) throw new Error('Signed out');
        if (error) throw error;
        ops.forEach(([k, op]) => { if (pending.get(k) === op) pending.delete(k); });
      };
      const dp = of('dictPut'), ep = of('entryPut');
      if (dp.length) await send(dp, supa.from('dictionaries').upsert(dp.map(([, o]) => o.row)));
      for (let i = 0; i < ep.length; i += 200) {
        const part = ep.slice(i, i + 200);
        await send(part, supa.from('entries').upsert(part.map(([, o]) => o.row)));
      }
      for (const op of of('entryDel')) {
        await send([op], supa.from('entries').delete().match({ user_id: u, dict_id: op[1].dictId, id: op[1].id }));
      }
      for (const op of of('dictDel')) {
        await send([op], supa.from('dictionaries').delete().match({ user_id: u, id: op[1].dictId }));
      }
    }
    setSave('saved');
    return true;
  } catch (e) {
    if (mine !== epoch) return false;
    setSave('error', e.message || 'Could not reach the server');
    retryTimer = setTimeout(flush, 15000);
    return false;
  }
}
export const unsaved = () => pending.size > 0;

async function selectAll(table) {
  const rows = [], page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supa.from(table).select('*').order('created_at').order('id').range(from, from + page - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < page) return rows;
  }
}
async function loadCloud() {
  const [ds, es] = await Promise.all([selectAll('dictionaries'), selectAll('entries')]);
  const dicts = ds.map(d => cleanDict({ ...d, createdAt: d.created_at, updatedAt: d.updated_at, entries: [] }));
  const by = new Map(dicts.map(d => [d.id, d]));
  es.forEach(e => by.get(e.dict_id)?.entries.push(
    cleanEntry({ ...e, desc: e.description, createdAt: e.created_at, updatedAt: e.updated_at })));
  return dicts;
}

/* --------------------------------------------------------------- changes */
export function saveDict(d) {
  d.updatedAt = Date.now();
  if (!getDict(d.id)) state.dicts.push(d);
  if (state.user) queue('d:' + d.id, { kind: 'dictPut', dictId: d.id, row: dictRow(d, state.user.id) });
  else touchGuest();
  emit('data');
}
export function deleteDict(id) {
  state.dicts = state.dicts.filter(d => d.id !== id);
  if (state.user) {
    for (const [k, op] of pending) if (op.dictId === id) pending.delete(k);
    queue('d:' + id, { kind: 'dictDel', dictId: id });
  } else touchGuest();
  emit('data');
}
export function saveEntries(dictId, entries) {
  const d = getDict(dictId);
  for (const e of entries) {
    const at = d.entries.findIndex(x => x.id === e.id);
    if (at >= 0) d.entries[at] = e; else d.entries.push(e);
    if (state.user) queue(`e:${dictId}:${e.id}`, { kind: 'entryPut', dictId, id: e.id, row: entryRow(dictId, e, state.user.id) });
  }
  if (!state.user) touchGuest();
  emit('data');
}
export function deleteEntry(dictId, id) {
  const d = getDict(dictId);
  d.entries = d.entries.filter(e => e.id !== id);
  if (state.user) queue(`e:${dictId}:${id}`, { kind: 'entryDel', dictId, id });
  else touchGuest();
  emit('data');
}
/* A whole dictionary with its entries (samples, guest copies). */
export function addDict(d) {
  const entries = d.entries;
  d.entries = [];
  saveDict(d);
  saveEntries(d.id, entries);
}

/* --------------------------------------------------------------- sessions */
async function enterGuest() {
  const mine = epoch, g = readGuest();
  if (g) { state.dicts = g.dictionaries; guestTouched = g.touched; return; }
  const dicts = await firstDicts();
  if (mine !== epoch) return;
  state.dicts = dicts; guestTouched = false; writeGuest();
}
async function copyIn(dicts) {
  dicts.forEach(d => { if (getDict(d.id)) d.id = uid('d'); addDict(d); });
  state.guestOffer = 0;
  // Only forget the browser's copy once the account really has it.
  if (!await flush()) return false;
  localStorage.removeItem(GUEST_KEY);
  emit('data');
  return true;
}
export const acceptGuestOffer = () => copyIn(readGuest()?.dictionaries || []);
export function declineGuestOffer() { state.guestOffer = 0; emit('data'); }

async function enterCloud(user) {
  const mine = epoch, dicts = await loadCloud();
  if (mine !== epoch) return;
  state.dicts = dicts;
  const guest = readGuest();
  if (!user.user_metadata?.started && !dicts.length) {
    const first = guest ? guest.dictionaries : await firstDicts();
    if (mine !== epoch) return;
    if (await copyIn(first)) supa.auth.updateUser({ data: { started: true } });
  } else if (guest?.touched) state.guestOffer = guest.dictionaries.length;
}

export async function switchTo(user) {
  epoch++;
  pending.clear(); clearTimeout(flushTimer); clearTimeout(retryTimer);
  // A send for the previous account may still be in the air; it must not block this one.
  flushing = null;
  Object.assign(state, { user, dicts: [], loading: true, loadError: '', save: 'saved', saveError: '', guestOffer: 0 });
  emit('session');
  const mine = epoch;
  try { await (user ? enterCloud(user) : enterGuest()); }
  catch (e) { if (mine === epoch) state.loadError = e.message || 'Could not load your dictionaries'; }
  if (mine !== epoch) return;
  state.loading = false;
  emit('session');
}

export function start(onRecovery) {
  window.addEventListener('beforeunload', e => { if (unsaved()) e.preventDefault(); });
  window.addEventListener('online', () => { if (unsaved()) flush(); });
  // Another tab edited the guest dictionaries: pick its version up instead of overwriting it.
  window.addEventListener('storage', e => {
    if (e.key !== GUEST_KEY || state.user || !e.newValue) return;
    const g = readGuest();
    if (g) { state.dicts = g.dictionaries; guestTouched = g.touched; emit('data'); }
  });
  if (!accountsOn) { switchTo(null); return; }
  let current;
  supa.auth.onAuthStateChange((event, session) => {
    // Supabase asks that its own methods are not called inside this callback.
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') onRecovery();
      const id = session?.user?.id || null;
      if (id !== current) { current = id; switchTo(session?.user || null); }
    });
  });
}
