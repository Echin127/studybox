import { $, esc } from './util.js';

/* Lucide icons, drawn at the design system's 1.5 stroke. */
const PATHS = {
  more: '<circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  gear: '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  curve: '<path d="M2 20h20"/><path d="M2 18c4 0 6-12 10-12s6 12 10 12"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7"/><path d="M12 17h.01"/>',
  tiles: '<rect x="3.5" y="3.5" width="7" height="7"/><rect x="13.5" y="3.5" width="7" height="7"/><rect x="3.5" y="13.5" width="7" height="7"/><rect x="13.5" y="13.5" width="7" height="7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  chart: '<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="7" width="3" height="11"/><rect x="17" y="10" width="3" height="8"/>',
  join: '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>',
  quote: '<path d="M4 6h16M4 11h16M4 16h10"/><path d="M17 15v4l3-2Z"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>',
  pen: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

/* Opens a modal. `html` is the inside of its form; onSubmit returns an error
   message to keep it open, or nothing to close it. */
export function openDialog({ title, html, wide, size = '', submit, danger, onSubmit, onOpen, footer = '' }) {
  const d = document.createElement('dialog');
  d.className = 'dialog' + (wide ? ' wide' : '') + (size ? ' ' + size : '');
  d.setAttribute('aria-labelledby', 'dlg-title');
  d.innerHTML = `<form novalidate>
    <h2 class="dialog-title" id="dlg-title">${esc(title)}</h2>
    <div class="dialog-body stack">${html}</div>
    <div class="form-error" role="alert"></div>
    <div class="dialog-actions">${footer}<span class="spacer"></span>
      <button type="button" class="btn btn-secondary" data-close>${submit ? 'Cancel' : 'Close'}</button>
      ${submit ? `<button type="submit" class="btn ${danger ? 'btn-secondary danger' : 'btn-primary'}">${esc(submit)}</button>` : ''}
    </div></form>`;
  $('#dialogs').append(d);
  const form = $('form', d), err = $('.form-error', d);
  const close = () => { d.close(); d.remove(); };
  d.addEventListener('close', () => d.remove());
  $('[data-close]', d).onclick = close;
  form.onsubmit = async e => {
    e.preventDefault();
    if (!onSubmit) return;
    const btn = $('[type=submit]', form);
    err.textContent = ''; btn.disabled = true;
    try {
      const msg = await onSubmit(form);
      if (msg) err.textContent = msg; else close();
    } catch (x) { err.textContent = x.message || 'Something went wrong. Try again.'; }
    btn.disabled = false;
  };
  d.showModal();
  onOpen?.(d, close);
  return d;
}
export const confirmDialog = (title, text, submit, fn) =>
  openDialog({ title, html: `<p>${esc(text)}</p>`, submit, danger: true, onSubmit: fn });

/* A small menu under a button. items: [label, fn, danger?] */
export function openMenu(anchor, items) {
  const open = $('.menu');
  if (open) { const same = open.anchor === anchor; open.shut(); if (same) return; }
  const m = document.createElement('div');
  m.className = 'menu'; m.anchor = anchor;
  items.forEach(([label, fn, danger]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-ghost' + (danger ? ' danger' : ''); b.textContent = label;
    b.onclick = () => { m.shut(); fn(); };
    m.append(b);
  });
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = (r.bottom + 4 + m.offsetHeight > innerHeight ? Math.max(8, r.top - m.offsetHeight - 4) : r.bottom + 4) + 'px';
  const away = e => { if (!m.contains(e.target) && !anchor.contains(e.target)) m.shut(); };
  const key = e => { if (e.key === 'Escape') { m.shut(); anchor.focus(); } };
  m.shut = () => { m.remove(); anchor.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  document.addEventListener('pointerdown', away);
  document.addEventListener('keydown', key);
  anchor.setAttribute('aria-expanded', 'true');
  $('button', m).focus();
}

/* Tab indents inside code boxes. Escape first lets keyboard users Tab away. */
export function codeKeys(ta, onRun) {
  let leave = false;
  ta.addEventListener('blur', () => { leave = false; });
  ta.addEventListener('keydown', e => {
    if (e.key === 'Escape') { leave = true; return; }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onRun) { e.preventDefault(); onRun(); }
    if (e.key === 'Tab' && !e.shiftKey && !leave) { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
  });
}
export function autosize(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 620) + 'px'; }

export function download(name, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function pickFiles({ accept = '', multiple = false } = {}) {
  return new Promise(res => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.onchange = () => res([...i.files]);
    i.oncancel = () => res([]);
    i.click();
  });
}
