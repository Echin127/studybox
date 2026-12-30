/* The "Git Directory" popup: the practice folder before and after an example's commands. */
import { runScript } from './git-sim.js';
import { openDialog } from './ui.js';
import { esc, $, $$ } from './util.js';

const style = document.createElement('style');
style.textContent = `.gd-pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 16px; }
.gd-pane { border: 1px solid var(--color-divider); padding: 12px; min-width: 0; overflow-wrap: anywhere; }
.gd-pane h3, .gd-pane h4 { margin: 0 0 8px; }
.gd-pane h4 { margin-top: 14px; }
.gd-tree, .gd-tree ul { list-style: none; margin: 0; padding: 0; font-family: var(--font-mono, monospace); }
.gd-tree ul { margin-left: 6px; padding-left: 14px; border-left: 1px solid var(--color-divider); }
.gd-tag { margin-left: 8px; font-size: 12px; border: 1px solid currentColor; padding: 0 5px; white-space: nowrap; }
.gd-new { background: rgb(230 180 0 / .25); }
.gd-log { list-style: none; margin: 4px 0 8px 6px; padding: 0 0 0 14px; border-left: 2px solid currentColor; font-size: 14px; }
.gd-log li::before { content: "●"; margin: 0 6px 0 -20px; }
.gd-pick { display: flex; flex-wrap: wrap; gap: 8px; }
.gd-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; position: sticky; top: calc(-1 * var(--space-6)); margin-top: calc(-1 * var(--space-6)); padding: var(--space-4) 0; background: var(--color-bg); z-index: 1; }`;
document.head.append(style);

/* Turns a list of paths into nested lists. `seen` marks what was already there before. */
function tree(items, seen) {
  const root = new Map();
  for (const it of items) {
    let at = root;
    const parts = it.path.split('/');
    parts.forEach((name, i) => {
      if (!at.has(name)) at.set(name, { kids: new Map(), dir: i < parts.length - 1 });
      const node = at.get(name);
      if (i === parts.length - 1) Object.assign(node, { it, dir: it.dir });
      at = node.kids;
    });
  }
  const draw = map => [...map].map(([name, n]) => {
    const changed = seen && n.it && seen.get(n.it.path) !== (n.it.tag || '');
    return `<li><span class="${changed ? 'gd-new' : ''}">${esc(name)}${n.dir ? '/' : ''}</span>${n.it?.tag ? `<span class="gd-tag">${n.it.tag}</span>` : ''}${n.kids.size ? `<ul>${draw(n.kids)}</ul>` : ''}</li>`;
  }).join('');
  return root.size ? `<ul class="gd-tree">${draw(root)}</ul>` : '<p class="hint">Empty.</p>';
}

const log = (branches, current) => branches.map(b => `<div><strong>${esc(b.name)}</strong>${b.name === current ? '<span class="gd-tag">HEAD (you are here)</span>' : ''}
  <ul class="gd-log">${b.commits.map(c => `<li><code>${c.hash}</code> ${esc(c.msg)}</li>`).join('')}${b.more ? `<li>${b.more} older</li>` : ''}</ul></div>`).join('');

function pane(title, s, seen) {
  return `<div class="gd-pane"><h3>${title}</h3>
    <p class="hint">Current folder: <code>${esc(s.here)}</code></p>
    ${tree(s.items, seen)}
    ${s.repos.map(r => `<h4>Commits${s.repos.length > 1 || r.folder !== s.here ? ` in ${esc(r.folder)}` : ''}</h4>
      ${log(r.branches, r.head) || '<p class="hint">No commits yet.</p>'}
      ${r.merging ? '<p><strong>Merge in progress.</strong></p>' : ''}
      ${r.stash ? `<p>Stashed changes: ${r.stash}</p>` : ''}`).join('')}
    ${s.remotes.map(r => `<h4>Pretend GitHub</h4><p class="hint">${esc(r.url)}</p>${log(r.branches) || '<p class="hint">Empty.</p>'}`).join('')}
  </div>`;
}

/* The base repo on its own, from the button at the top of a Git guide. */
export function showBaseRepo() {
  openDialog({
    title: 'Base Repo', wide: true,
    html: `<p>Every entry starts from this repo unless you give it its own with Set Up Repo.</p>${pane('Starting state', runScript('').before)}`,
    onOpen: headClose,
  });
}

/* Close sits beside the title, so it can be reached without scrolling. */
function headClose(dlg) {
  const head = document.createElement('div');
  head.className = 'gd-head';
  head.append($('.dialog-title', dlg), $('[data-close]', dlg));
  $('form', dlg).prepend(head);
  $('.dialog-actions', dlg).remove();
}

export function showGitDirectory(codes, repo) {
  const view = code => {
    const run = runScript(code, { repo }), seen = new Map(run.before.items.map(i => [i.path, i.tag || '']));
    const failed = run.some(s => s.error);
    return `<div class="gd-pair">${pane('Before', run.before)}${pane('After', run.after, seen)}</div>
      <p class="hint">Highlighted items are new or have a new status.${failed ? ' Some commands in this example failed. Press Run to see why.' : ''}</p>`;
  };
  openDialog({
    title: 'Git Directory', wide: true,
    html: `${codes.length > 1 ? `<div class="gd-pick">${codes.map((c, i) => `<button type="button" class="btn btn-secondary" data-ex="${i}" aria-pressed="${!i}">Example ${i + 1}</button>`).join('')}</div>` : ''}<div data-view></div>`,
    onOpen(dlg) {
      headClose(dlg);
      const show = i => {
        $('[data-view]', dlg).innerHTML = view(codes[i] ?? '');
        $$('[data-ex]', dlg).forEach(b => { const on = +b.dataset.ex === i; b.setAttribute('aria-pressed', on); b.className = 'btn ' + (on ? 'btn-primary' : 'btn-secondary'); });
      };
      $$('[data-ex]', dlg).forEach(b => { b.onclick = () => show(+b.dataset.ex); });
      show(0);
    },
  });
}
