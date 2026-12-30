/* "Set Up Repo": gives one Git entry its own practice repo, by hand or with AI. */
import { baseLayout, runScript } from './git-sim.js';
import { openDialog } from './ui.js';
import { state, supa, saveEntries, getDict } from './store.js';
import { esc, $, $$, toast, cleanRepo, repoPath } from './util.js';

const style = document.createElement('style');
style.textContent = `.gl-row { border: 1px solid var(--color-divider); padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.gl-line { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.gl-line .input { flex: 1 1 180px; min-width: 0; }
.gl-line select.input { flex: 0 1 230px; }
.gl-row label { font-size: 14px; color: var(--muted); }
.gl-result { white-space: pre-wrap; margin: 0; }`;
document.head.append(style);

const LABELS = {
  committed: 'Committed, unchanged', modified: 'Committed, then modified', staged: 'Modified and staged',
  added: 'New file, staged', untracked: 'New file, untracked',
};
const two = s => s === 'modified' || s === 'staged';

export function editRepo(dict, entry, codes) {
  let files = [], folders = [];
  const load = r => { files = (r?.files || []).map(f => ({ ...f })); folders = [...(r?.folders || [])]; };
  load(entry.repo);
  const others = dict.entries.filter(x => x.id !== entry.id && x.repo).sort((a, b) => a.name.localeCompare(b.name));
  const ai = supa && state.user;

  openDialog({
    title: 'Set Up Repo', wide: true, submit: 'Save',
    html: `<p>This repo is used only by <strong>${esc(entry.name)}</strong>. With nothing listed, it uses the base repo.</p>
      <div class="gl-line">
        <button type="button" class="btn btn-secondary" data-base>Start from base repo files</button>
        ${others.length ? `<select class="input" data-copy aria-label="Copy from another entry"><option value="">Copy from another entry…</option>${others.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select>` : ''}
        <button type="button" class="btn btn-ghost" data-clear>Use base repo</button></div>
      <section class="stack"><h3 class="setup-h">Generate with AI</h3>
        ${ai ? `<textarea class="input" data-want rows="2" maxlength="500" aria-label="What you want in the repo" placeholder="Optional: what the repo is for, e.g. a lab report with data and scripts"></textarea>
          <div class="gl-line"><button type="button" class="btn btn-primary" data-ai>Generate</button>
          <span class="hint">Sends this entry's examples and your text to OpenRouter and Google. Replaces the files below.</span></div>`
    : '<p class="hint">Sign in on the Studybox website to use AI. You can still add files by hand.</p>'}</section>
      <section class="stack"><h3 class="setup-h">Files</h3><div class="stack" data-files></div>
        <div class="gl-line"><button type="button" class="btn btn-secondary" data-add>Add file</button>
        <button type="button" class="btn btn-secondary" data-folder>Add empty folder</button>
        <button type="button" class="btn btn-secondary" data-check>Check examples</button></div>
        <p class="gl-result hint" data-result role="status"></p></section>`,
    onOpen(el) {
      const wrap = $('[data-files]', el), result = $('[data-result]', el);
      const draw = () => {
        wrap.innerHTML = files.map((f, i) => `<div class="gl-row"><div class="gl-line">
              <input class="input code" data-i="${i}" data-k="path" value="${esc(f.path)}" maxlength="200" spellcheck="false" autocomplete="off" aria-label="File path" placeholder="folder/file.txt">
              <select class="input" data-i="${i}" data-k="state" aria-label="File status">${Object.entries(LABELS).map(([v, l]) => `<option value="${v}"${v === f.state ? ' selected' : ''}>${l}</option>`).join('')}</select>
              <button type="button" class="btn btn-ghost danger" data-rm="${i}">Remove</button></div>
            ${two(f.state) ? '<label>Text in the last commit</label>' : ''}
            <textarea class="input code" data-i="${i}" data-k="text" rows="2" maxlength="2000" spellcheck="false" aria-label="File text">${esc(f.text || '')}</textarea>
            ${two(f.state) ? `<label>Text now</label><textarea class="input code" data-i="${i}" data-k="now" rows="2" maxlength="2000" spellcheck="false" aria-label="Changed file text">${esc(f.now || '')}</textarea>` : ''}</div>`).join('')
          + folders.map((d, i) => `<div class="gl-row"><div class="gl-line"><input class="input code" data-dir="${i}" value="${esc(d)}" aria-label="Empty folder name" placeholder="folder name" autocomplete="off" spellcheck="false">
              <button type="button" class="btn btn-ghost danger" data-rmdir="${i}">Remove</button></div></div>`).join('')
          || '<p class="hint">No files listed: this entry uses the base repo.</p>';
        $$('[data-k]', wrap).forEach(c => { c.oninput = () => {
          const f = files[c.dataset.i];
          f[c.dataset.k] = c.value;
          if (c.dataset.k === 'state') { if (two(f.state)) f.now ??= f.text; draw(); }
        }; });
        $$('[data-dir]', wrap).forEach(c => { c.oninput = () => { folders[c.dataset.dir] = c.value; }; });
        $$('[data-rm]', wrap).forEach(b => { b.onclick = () => { files.splice(+b.dataset.rm, 1); draw(); }; });
        $$('[data-rmdir]', wrap).forEach(b => { b.onclick = () => { folders.splice(+b.dataset.rmdir, 1); draw(); }; });
      };
      // Runs each example in the layout on screen and lists what fails.
      const check = () => {
        const repo = cleanRepo({ files, folders });
        result.textContent = codes.map((code, i) => {
          const bad = runScript(code, { repo }).filter(s => s.error);
          return `Example ${i + 1}: ` + (bad.length ? bad.map(s => `${s.cmd}: ${s.error.split('\n')[0]}`).join('; ') : 'runs without errors');
        }).join('\n') || 'This entry has no examples yet.';
      };
      $('[data-base]', el).onclick = () => { load(baseLayout()); draw(); };
      $('[data-clear]', el).onclick = () => { load(null); draw(); };
      $('[data-add]', el).onclick = () => { files.push({ path: '', state: 'untracked', text: '' }); draw(); };
      $('[data-folder]', el).onclick = () => { folders.push(''); draw(); };
      $('[data-check]', el).onclick = check;
      const copy = $('[data-copy]', el);
      if (copy) copy.onchange = () => { const o = others.find(x => x.id === copy.value); if (o) { load(o.repo); draw(); } copy.value = ''; };
      const gen = $('[data-ai]', el);
      if (gen) gen.onclick = async () => {
        gen.disabled = true; gen.textContent = 'Generating…'; result.textContent = '';
        try {
          const repo = cleanRepo(await ask({ name: entry.name, description: entry.desc, examples: codes, want: $('[data-want]', el).value }));
          if (!repo) throw new Error('The AI did not return any usable files. Press Generate to try again.');
          load(repo); draw(); check();
        } catch (e) { result.textContent = e.message; }
        gen.disabled = false; gen.textContent = 'Generate';
      };
      draw();
    },
    onSubmit() {
      const bad = [...files.map(f => f.path), ...folders].find(p => !repoPath(p));
      if (bad !== undefined) return bad.trim() ? `"${bad}" is not a usable path.` : 'Give every file and folder a name, or remove it.';
      const repo = cleanRepo({ files, folders });
      if ((repo?.files.length || 0) < files.length) return 'Two files share a path, or a name is used as both a file and a folder.';
      const live = getDict(dict.id)?.entries.find(x => x.id === entry.id);
      if (!live) return 'This entry no longer exists.';
      live.repo = repo; live.updatedAt = Date.now();
      saveEntries(dict.id, [live]);
      toast(repo ? 'Repo saved for this entry' : 'This entry uses the base repo');
    },
  });
}

/* Calls the repo-layout Edge Function, which holds the OpenRouter key. */
async function ask(body) {
  const { data, error } = await supa.functions.invoke('repo-layout', { body });
  if (!error) return data;
  let message = '';
  try { message = (await error.context.json()).error; } catch { /* no readable reply */ }
  throw new Error(message || 'Could not reach the AI. Try again.');
}
