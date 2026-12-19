/* Personal settings, kept in this browser: colour theme and whether search reads descriptions. */
import { $ } from './util.js';
import { openDialog } from './ui.js';

const KEY = 'guides.settings';
const DEFAULTS = { theme: 'light', searchDesc: false };
const dark = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();

function read() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export const settings = read();

export function applyTheme() {
  const t = settings.theme === 'system' ? (dark.matches ? 'dark' : 'light') : settings.theme;
  document.documentElement.dataset.theme = t;
}
dark.addEventListener('change', applyTheme);
applyTheme();

export const onSettings = fn => listeners.add(fn);
function save(change) {
  Object.assign(settings, change);
  localStorage.setItem(KEY, JSON.stringify(settings));
  applyTheme();
  listeners.forEach(fn => fn(settings));
}

export function openSettings() {
  // Search only exists in Programming Guides, so its setting only shows there.
  const guides = /^#\/(guides|d)(\/|$)/.test(location.hash);
  const themes = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Match my computer']];
  openDialog({
    title: 'Settings', size: 'roomy',
    html: `<fieldset class="field setting"><legend class="label">Colour theme</legend>
        <div class="seg" role="radiogroup">${themes.map(([v, l]) => `<label class="seg-opt"><input type="radio" name="theme" value="${v}"${settings.theme === v ? ' checked' : ''}>${l}</label>`).join('')}</div></fieldset>
      ${guides ? `<label class="check"><input type="checkbox" name="searchDesc"${settings.searchDesc ? ' checked' : ''}>
        <span>Search descriptions too<span class="hint">Off: search looks at names, keywords and categories only.</span></span></label>` : ''}
      <p class="hint">Settings are saved in this browser.</p>`,
    onOpen(d) {
      d.querySelectorAll('[name=theme]').forEach(r => { r.onchange = () => save({ theme: r.value }); });
      if (guides) $('[name=searchDesc]', d).onchange = e => save({ searchDesc: e.target.checked });
    },
  });
}
