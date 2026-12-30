import { showGitDirectory, showBaseRepo } from './git-tree.js';
import { editRepo } from './git-layout.js';
/* One dictionary: the category list, search, entries and running examples. */
import { $, $$, esc, uid, plural, toast, cleanEntry, HAS_SETUP } from './util.js';
import { state, getDict, saveDict, saveEntries, deleteEntry, flush } from './store.js';
import { search, relatedGaps } from './search.js';
import { renderMarkdown, typesetMath } from './markdown.js';
import { sessions } from './runtimes.js';
import { showData, loadCode, tableName } from './datasets.js';
import { settings, onSettings, openSettings } from './settings.js';
import { icon, openDialog, openMenu, confirmDialog, codeKeys, autosize, download, pickFiles } from './ui.js';

onSettings(() => { if (dict && query) drawSide(); });
const collapsed = {};         // dictionary id -> Set of closed categories
let dict = null, entryId = null, query = '', shown = '';

export function renderDictionary(view, id, wanted) {
  const changed = dict?.id !== id || !$('.split', view);
  dict = getDict(id);
  if (changed) { query = ''; shown = ''; drawFrame(view); }
  const small = matchMedia('(max-width: 760px)').matches;
  entryId = dict.entries.some(e => e.id === wanted) ? wanted : null;
  $('.split', view).classList.toggle('show-entry', !!entryId);
  if (!entryId && !small) entryId = byCategory()[0]?.[1][0].id || null;
  $('.bar h1', view).textContent = dict.title;
  view.style.setProperty('--dict-color', dict.color);
  drawSide();
  drawEntry();
}
export function leaveDictionary() { dict = null; }

function byCategory() {
  const map = new Map();
  dict.entries.forEach(e => { if (!map.has(e.category)) map.set(e.category, []); map.get(e.category).push(e); });
  return [...map].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([c, list]) => [c, list.sort((a, b) => a.name.localeCompare(b.name))]);
}

function drawFrame(view) {
  view.innerHTML = `<header class="bar">
      <div class="bar-title"><a class="back" href="#/guides" aria-label="Back to Programming Guides">${icon('back')}</a><h1></h1></div>
      <input class="input search" type="search" placeholder="Search by name or by what it does" aria-label="Search entries" autocomplete="off" spellcheck="false">
      <button class="btn btn-primary" data-b="new">New entry</button>
      <span class="spacer"></span>
      <span class="save" role="status"></span>
      ${HAS_SETUP.has(dict.language) ? '<button class="btn btn-secondary extra" data-b="setup">Setup</button>' : ''}
      ${dict.language === 'Git' ? '<button class="btn btn-secondary extra" data-b="base">Base Repo</button>' : ''}
      <button class="btn btn-secondary extra" data-b="import">Import Existing</button><button class="btn btn-secondary extra" data-b="export">Export Guide</button>
      ${dict.language !== 'Git' ? '<button class="btn btn-secondary extra" data-b="view">View data</button>' : ''}
      <button class="btn btn-secondary only-small" data-b="more" aria-haspopup="true" aria-label="More actions">${icon('more')}More</button>
      <button class="btn btn-ghost icon-btn" data-b="settings" aria-label="Settings" title="Settings">${icon('gear')}</button>
    </header>
    <div class="split"><nav class="side" aria-label="Entries"></nav><main class="main"></main></div>`;
  const on = (b, fn) => { const el = $(`[data-b=${b}]`, view); if (el) el.onclick = () => fn(el); };
  on('new', () => editEntry());
  on('setup', editSetup);
  on('settings', openSettings);
  on('view', async () => { const d = dict, s = sessions[d.language]; showData(d.language, s ? await s.files() : []); });
  on('base', showBaseRepo);
  on('import', importEntries);
  on('export', () => exportDict(dict));
  // On phones the buttons above are hidden and offered from one menu instead.
  on('more', el => openMenu(el, $$('.bar .extra', view).map(b => [b.textContent, () => b.click()])));
  const s = $('.search', view);
  s.oninput = () => { query = s.value.trim(); drawSide(); if (query) $('.split').classList.remove('show-entry'); };
  s.onkeydown = e => {
    if (e.key === 'Enter') { const first = $('.side .item'); if (query && first) location.hash = first.getAttribute('href'); }
    if (e.key === 'Escape') { s.value = ''; query = ''; drawSide(); }
  };
  $('.side', view).onclick = e => {
    const tog = e.target.closest('[data-cat]'), ren = e.target.closest('[data-rename]'), all = e.target.closest('[data-all]');
    const shut = collapsed[dict.id] ??= new Set();
    if (tog) { const c = tog.dataset.cat; if (!shut.delete(c)) shut.add(c); drawSide(); $$('.side [data-cat]').find(b => b.dataset.cat === c)?.focus(); }
    if (ren) renameCategory(ren.dataset.rename);
    if (all) { const cats = byCategory().map(x => x[0]); if (shut.size) shut.clear(); else cats.forEach(c => shut.add(c)); drawSide(); $('.side [data-all]')?.focus(); }
  };
  drawSave();
}

export function drawSave() {
  const el = $('.save');
  if (!el) return;
  el.classList.toggle('error', state.save === 'error');
  if (state.save === 'error') {
    el.textContent = state.user ? `Not saved: ${state.saveError} ` : state.saveError;
    if (state.user) {
      const b = document.createElement('button');
      b.className = 'btn btn-secondary'; b.textContent = 'Retry'; b.onclick = () => flush();
      el.append(b);
    }
  } else el.textContent = state.save === 'saving' ? 'Saving…' : state.user ? 'Saved' : 'Saved in this browser';
}

function drawSide() {
  const side = $('.side');
  if (!dict.entries.length) { side.innerHTML = '<div class="side-empty">No entries yet.</div>'; return; }
  const link = (e, sub = '') => `<a class="item" href="#/d/${dict.id}/${e.id}" title="${esc(e.name)}"${e.id === entryId ? ' aria-current="true"' : ''}>${esc(e.name)}${sub}</a>`;
  if (query) {
    const found = search(dict.entries, query, dict.language, settings.searchDesc);
    side.innerHTML = found.length ? `<div class="results">${found.map(e => link(e, `<small>${esc(e.category)}</small>`)).join('')}</div>`
      : `<div class="side-empty">Nothing matches “${esc(query)}”.</div>`;
    return;
  }
  const shut = collapsed[dict.id] || new Set();
  side.innerHTML = `<div class="side-head"><button class="btn btn-ghost" data-all>${shut.size ? 'Expand all' : 'Collapse all'}</button><span class="total">${plural(dict.entries.length, 'entry', 'entries')}</span></div>`
    + byCategory().map(([c, list]) => `<div class="cat">
      <button class="cat-toggle" data-cat="${esc(c)}" aria-expanded="${!shut.has(c)}">${icon('down')}<span>${esc(c)}</span><span class="n">${list.length}</span></button>
      <button class="cat-rename" data-rename="${esc(c)}" aria-label="Rename ${esc(c)}">${icon('pen')}</button></div>
      ${shut.has(c) ? '' : list.map(e => link(e)).join('')}`).join('');
}

function drawEntry() {
  const main = $('.main'), e = dict.entries.find(x => x.id === entryId);
  // Saving something else must not wipe code being edited or output on screen.
  const stamp = e ? JSON.stringify([dict.id, dict.language, e, relatedGaps(e, dict.entries, dict.language)]) : 'none' + dict.id + dict.entries.length;
  if (stamp === shown) return;
  shown = stamp;
  if (!e) {
    main.innerHTML = dict.entries.length ? '' : `<div class="message"><h2>No entries yet</h2>
      <p>Add the first one yourself, or press Import Existing to load a JSON file.</p>
      <button class="btn btn-primary">New entry</button></div>`;
    const b = $('button', main); if (b) b.onclick = () => editEntry();
    return;
  }
  const gaps = relatedGaps(e, dict.entries, dict.language);
  main.innerHTML = `<article class="entry">
    <div class="entry-head"><div>
        <a class="btn btn-ghost only-small" href="#/d/${dict.id}">${icon('back')}All entries</a>
        <h2 class="entry-name">${esc(e.name)}</h2>
        <div class="tags"><span class="tag tag-cat">${esc(e.category)}</span>${e.keywords.map(k => `<span class="tag">${esc(k)}</span>`).join('')}</div></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">${dict.language === 'Git' ? `<button class="btn btn-secondary" data-repo>Set Up Repo${e.repo ? ' (custom)' : ''}</button><button class="btn btn-secondary" data-gitdir>Git Directory</button>` : ''}<button class="btn btn-secondary" data-edit>Edit</button></div></div>
    ${e.syntax ? `<section><h3>Syntax</h3><pre class="syntax">${esc(e.syntax)}</pre></section>` : ''}
    ${e.desc ? `<section><h3>Description</h3><div class="desc">${renderMarkdown(e.desc)}</div></section>` : ''}
    <section><h3>Examples</h3>${e.examples.map((x, i) => `<div class="example">
        ${x.note ? `<div class="note">${esc(x.note)}</div>` : ''}
        <textarea spellcheck="false" aria-label="Example ${i + 1} code">${esc(x.code)}</textarea>
        <div class="example-bar">${sessions[dict.language] ? '<button class="btn btn-primary" data-run>Run</button>' : ''}
          <button class="btn btn-secondary" data-copy>Copy</button>
          <button class="btn btn-secondary" data-keep hidden>Save changes</button>
          ${sessions[dict.language] ? '<span class="hint">Ctrl+Enter to run</span>' : ''}</div>
        <div class="output" aria-live="polite" hidden><pre></pre><div class="plots"></div></div>
      </div>`).join('') || '<p class="hint">No examples yet. Press Edit to add one.</p>'}</section>
    ${gaps.length ? `<section><h3>Related functions you have not added</h3><div class="tags">${gaps.map(g => `<button class="tag" data-gap="${esc(g)}">${esc(g)}</button>`).join('')}</div></section>` : ''}
  </article>`;
  main.scrollTop = 0;
  typesetMath(main);
  $('[data-edit]', main).onclick = () => editEntry(e);
  const gitDir = $('[data-gitdir]', main);
  if (gitDir) gitDir.onclick = () => showGitDirectory($$('.example textarea', main).map(t => t.value), e.repo);
  const repoBtn = $('[data-repo]', main);
  if (repoBtn) repoBtn.onclick = () => editRepo(dict, e, $$('.example textarea', main).map(t => t.value));
  $$('[data-gap]', main).forEach(b => { b.onclick = () => editEntry(null, b.dataset.gap); });
  $$('.example', main).forEach((box, i) => wireExample(box, e, i));
}

function wireExample(box, e, i) {
  const ta = $('textarea', box), keep = $('[data-keep]', box), btn = $('[data-run]', box);
  const run = () => btn && runInto(btn, $('.output', box), ta.value, false);
  autosize(ta);
  ta.oninput = () => { autosize(ta); keep.hidden = ta.value === e.examples[i].code; };
  codeKeys(ta, run);
  if (btn) btn.onclick = run;
  $('[data-copy]', box).onclick = () => navigator.clipboard.writeText(ta.value).then(() => toast('Copied'), () => toast('This browser blocked copying'));
  keep.onclick = () => {
    e.examples[i].code = ta.value; e.updatedAt = Date.now();
    keep.hidden = true;
    shown = JSON.stringify([dict.id, dict.language, e, relatedGaps(e, dict.entries, dict.language)]);
    saveEntries(dict.id, [e]);
    toast('Example saved');
  };
}

/* Runs code and paints the result. While it runs, the button becomes Stop. */
async function runInto(btn, out, code, isSetup) {
  const s = sessions[dict.language];
  if (btn.dataset.busy) { s.stop(); return; }
  const label = btn.textContent, pre = $('pre', out), plots = $('.plots', out);
  btn.dataset.busy = '1'; btn.textContent = 'Stop';
  out.hidden = false; pre.className = 'wrap'; pre.textContent = 'Running…'; plots.replaceChildren();
  const res = await s.run(code, dict.setup, isSetup, { repo: dict.entries.find(x => x.id === entryId)?.repo });
  delete btn.dataset.busy; btn.textContent = label;
  pre.className = res.failed ? 'wrap' : '';
  pre.replaceChildren(...res.blocks.flatMap((b, i) => {
    const el = document.createElement('span');
    el.className = b.type; el.textContent = b.text;
    return i ? ['\n', el] : [el];
  }));
  if (!res.blocks.length && !res.images.length) { pre.className = 'wrap'; pre.textContent = 'Finished with nothing to print.'; }
  plots.replaceChildren(...res.images.map(img => {
    if (typeof img === 'string') { const el = new Image(); el.alt = 'Plot'; el.src = 'data:image/png;base64,' + img; return el; }
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Plot');
    c.getContext('2d').drawImage(img, 0, 0); img.close?.();
    return c;
  }));
}

/* ---------------------------------------------------------------- dialogs */
function editEntry(e, name = '') {
  let examples = (e?.examples.length ? e.examples : [{ code: '', note: '' }]).map(x => ({ ...x }));
  const d = dict, NONE = 'Uncategorised', cats = byCategory().map(([c]) => c);
  const field = (id, label, control) => `<div class="field"><label for="${id}">${label}</label>${control}</div>`;
  const dlg = openDialog({
    title: e ? 'Edit entry' : 'New entry', wide: true, submit: 'Save',
    footer: e ? '<button type="button" class="btn btn-secondary danger" data-del>Delete</button>' : '',
    html: field('e-name', 'Name, as you would type it', `<input class="input" id="e-name" name="name" maxlength="200" autocomplete="off" spellcheck="false" value="${esc(e?.name || name)}">`)
      + field('e-cat', 'Category', `<select class="input" id="e-cat" name="category">
          ${cats.includes(NONE) ? '' : `<option>${NONE}</option>`}${cats.map(c => `<option${c === e?.category ? ' selected' : ''}>${esc(c)}</option>`).join('')}
          <option value="">New category…</option></select>
          <input class="input" name="newCategory" maxlength="100" autocomplete="off" placeholder="Name the new category" aria-label="New category name" hidden>`)
      + field('e-syn', 'Syntax', `<textarea class="input code" id="e-syn" name="syntax" rows="2" maxlength="5000" spellcheck="false">${esc(e?.syntax || '')}</textarea>`)
      + field('e-desc', 'Description', `<textarea class="input" id="e-desc" name="desc" rows="4" maxlength="20000">${esc(e?.desc || '')}</textarea>`)
      + field('e-kw', 'Keywords, separated by commas', `<input class="input" id="e-kw" name="keywords" autocomplete="off" placeholder="e.g. average, central tendency" value="${esc((e?.keywords || []).join(', '))}">`)
      + '<div class="field"><span class="label">Examples</span><div data-exs></div><button type="button" class="btn btn-secondary" data-add>Add example</button></div>',
    onSubmit(form) {
      const f = form.elements, nm = f.name.value.trim();
      if (!nm) { f.name.focus(); return 'A name is required.'; }
      if (!f.category.value && !f.newCategory.value.trim()) { f.newCategory.focus(); return 'Name the new category, or pick one from the list.'; }
      if (!getDict(d.id)) return 'This dictionary no longer exists.';
      const now = Date.now();
      const next = cleanEntry({
        id: e?.id || uid(), createdAt: e?.createdAt || now, updatedAt: now, name: nm,
        category: f.category.value || f.newCategory.value.trim(), syntax: f.syntax.value.trimEnd(), desc: f.desc.value.trim(),
        keywords: f.keywords.value.split(',').map(s => s.trim()).filter(Boolean),
        examples: examples.map(x => ({ code: x.code.trimEnd(), note: x.note.trim() })).filter(x => x.code || x.note),
        repo: e?.repo,
      });
      saveEntries(d.id, [next]);
      location.hash = `#/d/${d.id}/${next.id}`;
    },
    onOpen(el, close) {
      const wrap = $('[data-exs]', el);
      const draw = () => {
        wrap.innerHTML = examples.map((x, i) => `<div class="ex-edit"><div class="ex-edit-head"><span>Example ${i + 1}</span>
            ${examples.length > 1 ? `<button type="button" class="btn btn-ghost danger" data-rm="${i}">Remove</button>` : ''}</div>
          <input class="input" data-k="note" data-i="${i}" maxlength="2000" aria-label="Note for example ${i + 1}" placeholder="Note (optional)" value="${esc(x.note)}">
          <textarea class="input code" data-k="code" data-i="${i}" rows="4" maxlength="20000" aria-label="Code for example ${i + 1}" spellcheck="false">${esc(x.code)}</textarea></div>`).join('');
        $$('[data-k]', wrap).forEach(c => { c.oninput = () => { examples[c.dataset.i][c.dataset.k] = c.value; }; if (c.dataset.k === 'code') codeKeys(c); });
        $$('[data-rm]', wrap).forEach(b => { b.onclick = () => { examples.splice(+b.dataset.rm, 1); draw(); }; });
      };
      draw();
      $('[data-add]', el).onclick = () => { examples.push({ code: '', note: '' }); draw(); };
      const del = $('[data-del]', el);
      if (del) del.onclick = () => confirmDialog(`Delete ${e.name}?`, 'This cannot be undone.', 'Delete', () => {
        close(); deleteEntry(d.id, e.id); location.hash = '#/d/' + d.id;
      });
      const cat = $('#e-cat', el), fresh = $('[name=newCategory]', el);
      if (!e && cats.includes(NONE)) cat.value = NONE;
      cat.onchange = () => { fresh.hidden = !!cat.value; if (!fresh.hidden) fresh.focus(); };
      if (name) cat.focus();
    },
  });
  // Esc or Cancel with unsaved typing asks first, rather than discarding it.
  const form = $('form', dlg), snap = () => JSON.stringify([[...new FormData(form)], examples]);
  const before = snap();
  const guard = ev => { if (snap() !== before && !confirm('Discard your changes?')) { ev.preventDefault(); ev.stopImmediatePropagation(); } };
  dlg.addEventListener('cancel', guard);
  $('[data-close]', dlg).addEventListener('click', guard, true);
}

function renameCategory(old) {
  openDialog({
    title: 'Rename category', submit: 'Rename',
    html: `<div class="field"><label for="c-name">Name</label><input class="input" id="c-name" name="name" maxlength="100" value="${esc(old)}" autocomplete="off"></div>`,
    onSubmit(form) {
      const next = form.elements.name.value.trim();
      if (!next) return 'A name is required.';
      if (next === old) return;
      const hit = dict.entries.filter(e => e.category === old);
      hit.forEach(e => { e.category = next; e.updatedAt = Date.now(); });
      if (collapsed[dict.id]?.delete(old)) collapsed[dict.id].add(next);
      saveEntries(dict.id, hit);
    },
  });
}

/* Setup holds what a dictionary's examples need first: code such as imports, and the user's own data. */
function editSetup() {
  const d = dict, lang = d.language, s = sessions[lang], sql = lang === 'SQL';
  const size = n => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
  openDialog({
    title: 'Setup', wide: true, submit: 'Save',
    html: `<section><h3 class="setup-h">Code to run first</h3>
        <p>${sql ? 'Runs before every example. Use it to create your own tables. The customers and orders tables are already there.' : 'Runs once before your first example. Use it to import packages and load data.'}</p>
        <textarea class="input code" name="setup" rows="7" maxlength="20000" spellcheck="false" aria-label="Setup code">${esc(d.setup)}</textarea>
        <div class="setup-run"><button type="button" class="btn btn-secondary" data-run>Run now</button></div>
        <div class="example"><div class="output" aria-live="polite" hidden><pre></pre><div class="plots"></div></div></div></section>
      <section><h3 class="setup-h">Your own data</h3>
        <p>${sql ? 'Each file becomes a table you can query.' : `Insert adds the code that loads a file.`} You can see your files in <strong>View data</strong>.</p>
        <ul class="files"></ul>
        <div class="setup-run"><button type="button" class="btn btn-secondary" data-add>Add data</button><span class="hint">.csv or .txt, up to 5 MB each and 20 MB in total.</span></div>
        <p class="form-error" data-file-error role="alert"></p>
        <p class="hint">Files are saved as soon as you add them, in this browser only, and work in all your ${esc(lang)} dictionaries.</p></section>`,
    onOpen(el) {
      const ta = $('textarea', el), btn = $('[data-run]', el), go = () => runInto(btn, $('.output', el), ta.value, true);
      btn.onclick = go; codeKeys(ta, go);
      const problem = $('[data-file-error]', el);
      const draw = async () => {
        const mine = await s.files();
        $('.files', el).innerHTML = mine.map((f, i) => `<li><span><code>${esc(sql ? tableName(f.name) : f.name)}</code> <span class="hint">${size(f.buf.byteLength)}</span></span>
            <span>${sql ? '' : `<button type="button" class="btn btn-ghost" data-load="${i}" aria-label="Insert code to load ${esc(f.name)}">Insert</button>`}
            <button type="button" class="btn btn-ghost danger" data-rm="${i}" aria-label="Remove ${esc(f.name)}">Remove</button></span></li>`).join('')
          || '<li class="hint">No files yet.</li>';
        $$('[data-rm]', el).forEach(b => { b.onclick = async () => { await s.removeFile(mine[b.dataset.rm].name); draw(); }; });
        $$('[data-load]', el).forEach(b => { b.onclick = () => {
          let code = loadCode(lang, mine[b.dataset.load]);
          if (/^import pandas as pd$/m.test(ta.value)) code = code.replace('import pandas as pd\n', '');
          ta.value = ta.value.trimEnd() + (ta.value.trim() ? '\n' : '') + code + '\n';
          ta.focus(); ta.scrollTop = ta.scrollHeight;
        }; });
      };
      draw();
      $('[data-add]', el).onclick = async () => {
        const list = await pickFiles({ accept: '.csv,.txt,text/csv,text/plain', multiple: true });
        if (!list.length) return;
        problem.textContent = '';
        try {
          const { added, problems } = await s.addFiles(list);
          if (added.length) toast(`Added ${plural(added.length, 'file')}`);
          if (problems.length) problem.textContent = `Not added: ${problems.join('. ')}.`;
        } catch { problem.textContent = 'Not added: this browser is out of storage space, or blocks it.'; }
        draw();
      };
    },
    onSubmit(form) { d.setup = form.elements.setup.value; saveDict(d); },
  });
}

/* ---------------------------------------------------------------- files */
/* Same shape as the original apps' library files, plus the title and colour. */
export function exportDict(d) {
  const slug = d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dictionary';
  download(slug + '.json', { language: d.language.toLowerCase(), version: 1, title: d.title, color: d.color, functions: d.entries, setup: d.setup });
}
async function importEntries() {
  const d = dict, [file] = await pickFiles({ accept: '.json,application/json' });
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { /* reported below */ }
  if (!Array.isArray(data?.functions)) { toast('That is not a dictionary file'); return; }
  const list = data.functions.filter(f => f && typeof f === 'object').map(cleanEntry);
  const have = new Set(d.entries.map(e => e.id)), over = list.filter(e => have.has(e.id)).length;
  const other = data.language && String(data.language).toLowerCase() !== d.language.toLowerCase();
  openDialog({
    title: 'Import Existing', submit: 'Import',
    html: `<p>${esc(file.name)} has ${plural(list.length, 'entry', 'entries')}.${over ? ` ${over} of them will replace the version you have here.` : ''}</p>
      ${other ? `<p>This file says it is for ${esc(data.language)}, but this dictionary is for ${esc(d.language)}.</p>` : ''}
      ${data.setup ? `<label><input type="checkbox" name="setup"${d.setup.trim() ? '' : ' checked'}> Replace this dictionary's Setup code with the file's</label>` : ''}`,
    onSubmit(form) {
      if (form.elements.setup?.checked) { d.setup = String(data.setup).slice(0, 20000); saveDict(d); }
      saveEntries(d.id, list);
      toast(`Imported ${plural(list.length, 'entry', 'entries')}`);
    },
  });
}
