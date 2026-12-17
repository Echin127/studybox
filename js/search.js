/* Search by name and by intent ("average" finds mean). */
import { PY_SYNONYMS, PY_FAMILIES, R_SYNONYMS, R_FAMILIES } from './vocab.js';

const SYN = { Python: PY_SYNONYMS, R: R_SYNONYMS };
const FAM = { Python: PY_FAMILIES, R: R_FAMILIES };
const tokens = s => String(s || '').toLowerCase().split(/[^a-z0-9_.]+/).filter(Boolean);

/* Every callable an entry's name covers: "np.mean()" -> mean, "dnorm() / pnorm()" -> both.
   Dots separate modules in Python but are part of the name in R (t.test). */
export function callables(name, language) {
  return String(name || '').toLowerCase().split(/\s*\/\s*|\s+and\s+/)
    .map(p => p.replace(/[([].*$/, '').trim())
    .map(p => language === 'R' ? p : p.split('.').filter(Boolean).pop() || '')
    .filter(Boolean);
}

function score(e, q, language, inDesc) {
  const query = q.toLowerCase().trim();
  const expanded = new Set(tokens(query));
  const syn = SYN[language] || {};
  [...expanded].forEach(t => Object.hasOwn(syn, t) && syn[t].forEach(s => expanded.add(s.toLowerCase())));
  const name = e.name.toLowerCase(), segs = callables(e.name, language);
  const kw = e.keywords.join(' ').toLowerCase(), cat = e.category.toLowerCase();
  let n = 0;
  if (name.includes(query)) n += 10;
  if (segs.some(s => s.startsWith(query))) n += 6;
  if (kw.includes(query)) n += 5;
  if (cat.includes(query)) n += 2;
  const desc = inDesc ? e.desc.toLowerCase() : '';
  if (desc && query.length > 2 && desc.includes(query)) n += 3;
  for (const t of expanded) {
    if (segs.includes(t)) n += 8;
    else if (t.length < 2) continue;
    else if (name.includes(t)) n += 4;
    else if (kw.includes(t)) n += 4;
    else if (cat.includes(t)) n += 1;
    else if (desc && t.length > 2 && desc.includes(t)) n += 1;
  }
  return n;
}
export function search(entries, q, language, inDesc = false) {
  return entries.map(e => [e, score(e, q, language, inDesc)]).filter(x => x[1] > 0)
    .sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name)).map(x => x[0]);
}

/* Functions usually learnt alongside this one that have no entry yet. */
export function relatedGaps(entry, entries, language) {
  const mine = callables(entry.name, language);
  const have = new Set(entries.flatMap(e => callables(e.name, language)));
  const gaps = new Set();
  for (const fam of FAM[language] || []) {
    if (!fam.some(x => mine.includes(x.toLowerCase()))) continue;
    fam.forEach(x => have.has(x.toLowerCase()) || gaps.add(x));
  }
  return [...gaps].slice(0, 6);
}
