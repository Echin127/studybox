/* Light markdown for descriptions, plus $…$ maths through KaTeX, which is only
   downloaded when a description contains maths. Input is escaped before any
   formatting, so nothing typed or imported can become HTML. */
import { esc } from './util.js';

const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/';
let katexLoading = null;
function ensureKatex() {
  return katexLoading ??= new Promise((res, rej) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = KATEX + 'katex.min.css';
    const js = document.createElement('script');
    js.src = KATEX + 'katex.min.js';
    js.onload = () => res(window.katex);
    js.onerror = () => { katexLoading = null; rej(new Error('KaTeX did not load')); };
    document.head.append(css, js);
  });
}

export function renderMarkdown(src) {
  if (!src) return '';
  const parts = [], math = [];
  const keep = html => '\u0000' + (parts.push(html) - 1) + '\u0000';
  let s = String(src).replace(/[\u0000\u0001]/g, '');
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => '\u0001' + (math.push({ tex, display: true }) - 1) + '\u0001');
  s = s.replace(/\$([^$\n]+?)\$/g, (_, tex) => '\u0001' + (math.push({ tex, display: false }) - 1) + '\u0001');
  s = esc(s);
  s = s.replace(/`([^`\n]+)`/g, (_, c) => keep('<code>' + c + '</code>'));
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g,
    (_, t, u) => keep(`<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`));
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])([*_])([^*_\n]+)\2(?=$|[\s.,;:!?)])/gm, '$1<em>$3</em>');

  const out = [];
  let list = null;
  for (const raw of s.split('\n')) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/), number = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const want = bullet ? 'ul' : number ? 'ol' : null;
    if (want !== list) {
      if (list) out.push(`</${list}>`);
      if (want) out.push(`<${want}>`);
      list = want;
    }
    if (want) out.push(`<li>${(bullet || number)[1]}</li>`);
    else if (!line.trim()) out.push('<div class="md-gap"></div>');
    else out.push(line + '<br>');
  }
  if (list) out.push(`</${list}>`);
  // Link text can itself hold a stashed code span, so unpack twice.
  s = out.join('');
  for (let i = 0; i < 2; i++) s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => parts[+n]);
  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => {
    const m = math[+i], w = m.display ? '$$' : '$';
    return `<span class="math" data-tex="${esc(m.tex)}" data-display="${m.display ? 1 : 0}">${esc(w + m.tex + w)}</span>`;
  });
}

export function typesetMath(root) {
  const nodes = root.querySelectorAll('.math[data-tex]');
  if (!nodes.length) return;
  ensureKatex().then(katex => nodes.forEach(n => {
    try { katex.render(n.dataset.tex, n, { displayMode: n.dataset.display === '1', throwOnError: false }); } catch { /* keep raw text */ }
  })).catch(() => {});
}
