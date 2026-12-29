import { parse, variables, propagate, round, readings, resolution, tex, fmt, symbol } from './uncertainty-core.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const math = t => window.katex ? `<div class="math">${katex.renderToString(t, { displayMode: true, throwOnError: false })}</div>` : `<pre class="math">${esc(t)}</pre>`;
const inline = t => window.katex ? katex.renderToString(t, { throwOnError: false }) : esc(t);
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const KEY = 'uncertainty.formulas', PREF = 'uncertainty.prefs';
const prefs = { method: 'quad', sf: '1', ...get(PREF, {}) };

const CASES = [
  { id: 'readings', name: 'The same thing measured several times' },
  { id: 'resolution', name: 'One reading from an instrument' },
  { id: 'add', name: 'Addition: y = a + b', expr: 'a + b', ex: { a: [12.4, 0.1], b: [3.6, 0.2] } },
  { id: 'sub', name: 'Subtraction: y = a − b', expr: 'a - b', ex: { a: [12.4, 0.1], b: [3.6, 0.2] } },
  { id: 'mul', name: 'Multiplication: y = a × b', expr: 'a * b', ex: { a: [12.4, 0.1], b: [3.6, 0.2] } },
  { id: 'div', name: 'Division: y = a ÷ b', expr: 'a / b', ex: { a: [12.4, 0.1], b: [3.6, 0.2] } },
  { id: 'pow', name: 'Power: y = A xⁿ', expr: 'A * x^n', ex: { A: [2, 0], x: [3, 0.1], n: [2, 0] } },
  { id: 'custom', name: 'My own formula' },
];
let current = 'readings', editing = null, showWork = false;
/* What has been typed, kept per case so switching does not lose it. */
const typed = {};
const state = id => typed[id] ??= id === 'readings' ? { list: '4.62, 4.58, 4.65, 4.60, 4.61', step: '0.01', shape: 'rectangular' }
  : id === 'resolution' ? { value: '4.62', step: '0.01', kind: 'digital', shape: 'triangular' }
  : { expr: CASES.find(c => c.id === id).expr ?? '', name: '', v: Object.fromEntries(Object.entries(CASES.find(c => c.id === id).ex || {}).map(([k, [v, u]]) => [k, { v: String(v), u: String(u) }])) };

const number = s => { const t = String(s ?? '').trim().replace(/−/g, '-'); return t === '' ? NaN : Number(t); };

/* ---------------------------------------------------------------- inputs */
const field = (id, label, value, extra = '') => `<div class="field"><label for="f-${id}">${label}</label><input class="input" id="f-${id}" data-k="${id}" value="${esc(value)}" autocomplete="off" spellcheck="false" ${extra}></div>`;
const choice = (id, label, value, options) => `<div class="field"><label for="f-${id}">${label}</label><select class="input" id="f-${id}" data-k="${id}">${options.map(([v, t]) => `<option value="${v}"${v === value ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`;
const SHAPES = [['rectangular', 'Any value in the range is equally likely (÷√3)'], ['triangular', 'Values near the middle are more likely (÷√6)']];

function drawInputs() {
  const s = state(current), box = $('#inputs');
  $('#method-box').hidden = current === 'readings' || current === 'resolution';
  if (current === 'readings') {
    box.innerHTML = `<div class="field"><label for="f-list">Your readings, separated by commas, spaces or new lines</label><textarea class="input" id="f-list" data-k="list" rows="4" spellcheck="false">${esc(s.list)}</textarea></div>`
      + field('step', 'Smallest digit or division on the instrument (optional)', s.step, 'inputmode="decimal"')
      + `<div id="shape-box"${s.step.trim() ? '' : ' hidden'}>${choice('shape', 'Where is the true value likely to be, between steps?', s.shape, SHAPES)}<p class="hint">÷√3 is the usual choice for a digital display.</p></div>`;
  } else if (current === 'resolution') {
    box.innerHTML = field('value', 'Reading', s.value, 'inputmode="decimal"')
      + choice('kind', 'Instrument', s.kind, [['digital', 'Digital'], ['analogue', 'Analogue (scale or dial)']])
      + field('step', s.kind === 'digital' ? 'Smallest digit on the display, e.g. 0.01' : 'Smallest division on the scale, e.g. 1', s.step, 'inputmode="decimal"')
      + (s.kind === 'analogue' ? choice('shape', 'Where is the true value likely to be, between marks?', s.shape, SHAPES) + '<p class="hint">Choose ÷√6 if you can judge the position between marks. Otherwise choose ÷√3.</p>' : '');
  } else {
    const fixed = current !== 'custom';
    box.innerHTML = (fixed ? '' : field('name', 'Name (only needed to save)', s.name, 'maxlength="80" placeholder="e.g. Density of a cylinder"'))
      + field('expr', fixed ? 'Formula' : 'Formula for y', s.expr, `maxlength="300" placeholder="e.g. m / (pi * r^2 * h)" ${fixed ? 'readonly' : ''}`)
      + (fixed ? '' : '<p class="hint">You can use + − * / ^, brackets, sqrt, exp, ln, log10, sin, cos, tan, asin, acos, atan and abs. <code>pi</code> and <code>e</code> are constants. Angles are in radians.</p>')
      + '<div class="field" id="var-box"></div>'
      + (fixed ? '' : `<div class="acts"><button type="button" class="btn btn-primary" id="save">${editing ? 'Update saved formula' : 'Save formula'}</button><button type="button" class="btn btn-secondary" id="fresh">New</button></div><p class="hint" id="save-msg"></p>`);
    drawVars();
    if (!fixed) {
      $('#save').onclick = save;
      $('#fresh').onclick = () => { delete typed.custom; editing = null; drawInputs(); compute(); };
    }
  }
}
function drawVars() {
  const s = state(current), box = $('#var-box');
  let names = [];
  try { names = variables(parse(s.expr)); } catch { /* reported under Result */ }
  box.innerHTML = names.length ? `<span class="label">Values and their uncertainties (leave ± blank if exact)</span><div class="vars">${names.map(n => {
    const x = s.v[n] ?? { v: '', u: '' };
    return `<span class="name">${inline(symbol(n))}</span><input class="input" data-var="${esc(n)}" data-p="v" value="${esc(x.v)}" aria-label="Value of ${esc(n)}" inputmode="decimal" placeholder="value"><span>±</span><input class="input" data-var="${esc(n)}" data-p="u" value="${esc(x.u)}" aria-label="Uncertainty of ${esc(n)}" inputmode="decimal" placeholder="0">`;
  }).join('')}</div>` : '';
}
$('#inputs').addEventListener('input', e => {
  const s = state(current), t = e.target;
  if (t.dataset.var) (s.v[t.dataset.var] ??= { v: '', u: '' })[t.dataset.p] = t.value;
  else if (t.dataset.k) { s[t.dataset.k] = t.value; if (t.dataset.k === 'expr') drawVars(); }
  if (t.dataset.k === 'kind') { drawInputs(); drawDerivations(); }
  if (t.dataset.k === 'step' && $('#shape-box')) $('#shape-box').hidden = !t.value.trim();
  compute();
});

/* ---------------------------------------------------------------- result and working */
const unitTex = () => { const u = $('#unit').value.trim(); return u ? `\\ \\text{${u.replace(/[\\{}$&#_%^~]/g, '')}}` : ''; };
function answer(y, u) {
  const r = round(y, u, +prefs.sf), body = `${r.y} \\pm ${r.u}`;
  return (r.exp ? `\\left(${body}\\right) \\times 10^{${r.exp}}` : body) + unitTex();
}
const step = (title, body) => `<h3>${title}</h3>${body}`;
const why = t => `<div class="prose"><p>${t}</p></div>`;

function workReadings(s) {
  const xs = s.list.split(/[\s,;]+/).filter(Boolean).map(number);
  if (xs.length < 2 || xs.some(x => !Number.isFinite(x))) throw new Error('Enter at least two readings, using numbers only. The spread cannot be found from one.');
  const d = s.step.trim() ? number(s.step) : 0;
  if (!(d >= 0)) throw new Error('The smallest step must be a positive number.');
  const r = readings(xs), b = resolution(d, s.shape), u = Math.hypot(r.uA, b.u), root = s.shape === 'triangular' ? 6 : 3;
  const sum = xs.reduce((a, x) => a + x, 0);
  let h = step('1. Mean', math(`\\bar{x} = \\frac{\\sum x_i}{n} = \\frac{${fmt(sum)}}{${r.n}} = ${fmt(r.mean)}`))
    + step('2. Sample standard deviation', why('The standard deviation measures the spread of the readings. The divisor is n − 1 because the mean was estimated from the same readings.') + math(`s = \\sqrt{\\frac{\\sum (x_i - \\bar{x})^2}{n-1}} = \\sqrt{\\frac{${fmt(r.ss)}}{${r.n - 1}}} = ${fmt(r.s)}`))
    + step('3. Uncertainty of the mean', math(`u_A = \\frac{s}{\\sqrt{n}} = \\frac{${fmt(r.s)}}{\\sqrt{${r.n}}} = ${fmt(r.uA)}`));
  if (d) h += step('4. Instrument', math(`u_B = \\frac{\\text{step}/2}{\\sqrt{${root}}} = \\frac{${fmt(b.a)}}{\\sqrt{${root}}} = ${fmt(b.u)}`))
    + step('5. Combine', why('The spread and the instrument are independent, so their uncertainties add in quadrature.') + math(`u = \\sqrt{u_A^2 + u_B^2} = \\sqrt{(${fmt(r.uA)})^2 + (${fmt(b.u)})^2} = ${fmt(u)}`));
  return { y: r.mean, u, name: '\\bar{x}', html: h };
}
function workResolution(s) {
  const v = number(s.value), d = number(s.step);
  if (!Number.isFinite(v)) throw new Error('Enter the reading.');
  if (!(d > 0)) throw new Error('Enter the smallest step, as a positive number.');
  const shape = s.kind === 'digital' ? 'rectangular' : s.shape, r = resolution(d, shape), root = shape === 'triangular' ? 6 : 3;
  return { y: v, u: r.u, name: 'x', html: step('1. Half the range', why(s.kind === 'digital' ? 'The display rounds, so the true value is within half of the last digit.' : 'The nearest mark can be identified, so the true value is within half a division of the reading.') + math(`a = \\frac{${fmt(d)}}{2} = ${fmt(r.a)}`))
    + step('2. Standard uncertainty', why(shape === 'rectangular' ? 'Every value in the range is equally likely (rectangular distribution).' : 'Values near the middle are more likely (triangular distribution).') + math(`u = \\frac{a}{\\sqrt{${root}}} = \\frac{${fmt(r.a)}}{\\sqrt{${root}}} = ${fmt(r.u)}`)) };
}
function workFormula(s) {
  const tree = parse(s.expr), names = variables(tree), values = {}, errors = {};
  if (!names.length) throw new Error('The formula needs at least one variable.');
  for (const n of names) {
    const x = s.v[n] ?? {}, v = number(x.v), u = String(x.u ?? '').trim() ? number(x.u) : 0;
    if (!Number.isFinite(v)) throw new Error(`Enter a value for ${n}.`);
    if (!(u >= 0) || !Number.isFinite(u)) throw new Error(`The uncertainty of ${n} must be zero or a positive number.`);
    values[n] = v; errors[n] = u;
  }
  const r = propagate(tree, values, errors, prefs.method), quad = prefs.method === 'quad';
  if (!Number.isFinite(r.y) || !Number.isFinite(r.u)) throw new Error('The formula or its slope is undefined at these values (for example, dividing by zero).');
  const used = r.terms.filter(t => t.u), d = n => `\\dfrac{\\partial y}{\\partial ${symbol(n)}}`, us = n => `u_{${symbol(n)}}`;
  let h = step('1. Value', math(`y = ${tex(tree)}`) + math(`y = ${tex(tree, values)} = ${fmt(r.y)}`));
  if (!used.length) return { y: r.y, u: 0, name: 'y', html: h + why('No input has an uncertainty, so the result is exact.') };
  h += step('2. Method', why(quad ? 'Quadrature is used for independent random uncertainties, because the errors are unlikely to all act in the same direction.' : 'Worst case adds the size of every effect, assuming all inputs are wrong in the direction that increases the error.')
      + math(quad ? `u_y = \\sqrt{\\sum \\left(\\frac{\\partial y}{\\partial x_i}\\, u_i\\right)^2}` : `u_y = \\sum \\left\\lvert\\frac{\\partial y}{\\partial x_i}\\right\\rvert u_i`))
    + step('3. Partial derivatives', why('Each derivative gives how fast y changes when one input changes. Inputs with no uncertainty are left out.') + used.map(t => math(`${d(t.name)} = ${tex(t.partial)} = ${fmt(t.slope)}`)).join(''))
    + step('4. Effect of each input', used.map(t => math(`\\left\\lvert ${d(t.name)} \\right\\rvert ${us(t.name)} = ${fmt(Math.abs(t.slope))} \\times ${fmt(t.u)} = ${fmt(t.term)}`)).join(''))
    + step('5. Combine', math(quad ? `u_y = \\sqrt{${used.map(t => `(${fmt(t.term)})^2`).join(' + ')}} = ${fmt(r.u)}` : `u_y = ${used.map(t => fmt(t.term)).join(' + ')} = ${fmt(r.u)}`))
    + step('Contribution of each input', `<table class="share"><thead><tr><th>Input</th><th>Share of ${quad ? 'the variance' : 'the total'}</th></tr></thead><tbody>${[...used].sort((a, b) => b.share - a.share).map(t => `<tr><td>${inline(symbol(t.name))}</td><td>${(100 * t.share).toFixed(1)}%</td></tr>`).join('')}</tbody></table>`);
  return { y: r.y, u: r.u, name: 'y', html: h };
}

function compute() {
  const s = state(current), out = $('#result'), work = $('#working');
  try {
    const w = current === 'readings' ? workReadings(s) : current === 'resolution' ? workResolution(s) : workFormula(s);
    out.innerHTML = `<div class="answer">${math(`${w.name} = ${answer(w.y, w.u)}`)}</div><p class="hint">Unrounded: ${inline(`${fmt(w.y)} \\pm ${fmt(w.u)}`)}${w.y && w.u ? `, which is ${Number((100 * w.u / Math.abs(w.y)).toPrecision(3))}% of the value` : ''}.</p>`;
    work.innerHTML = w.html + step('Final answer', why(+prefs.sf ? `The uncertainty is rounded to ${prefs.sf} significant figure${prefs.sf === '1' ? '' : 's'}, then the value to the same decimal place. Rounding happens only at this last step.` : 'Shown to six figures, without rounding to the uncertainty.') + math(`${w.name} = ${answer(w.y, w.u)}`));
  } catch (e) {
    out.innerHTML = `<p class="msg">${esc(current === 'custom' && !s.expr.trim() ? 'Type a formula to start.' : e.message)}</p>`;
    work.innerHTML = '';
  }
}

/* ---------------------------------------------------------------- derivations */
const DERIVE = [
  ['General rule', 'For small, independent uncertainties, a formula behaves like a straight line near the measured values (first-order Taylor expansion):', 'y - \\bar{y} \\approx \\sum_i \\frac{\\partial f}{\\partial x_i}\\,(x_i - \\bar{x}_i)', 'Square both sides and average. The cross terms average to zero because the inputs are independent, leaving', 'u_y^2 = \\sum_i \\left(\\frac{\\partial f}{\\partial x_i}\\right)^2 u_i^2', ['add', 'sub', 'mul', 'div', 'pow', 'custom']],
  ['Addition and subtraction', 'For y = a ± b the slopes are 1 and ±1. Squaring removes the sign, so both cases give the same result:', 'u_y = \\sqrt{u_a^2 + u_b^2}', 'The absolute uncertainties combine.', '', ['add', 'sub']],
  ['Multiplication and division', 'For y = ab the slopes are b and a:', 'u_y^2 = (b\\,u_a)^2 + (a\\,u_b)^2', 'Divide by y² = (ab)². Division, y = a/b, gives the same line.', '\\frac{u_y}{\\lvert y\\rvert} = \\sqrt{\\left(\\frac{u_a}{a}\\right)^2 + \\left(\\frac{u_b}{b}\\right)^2}', ['mul', 'div']],
  ['Powers', 'For y = Axⁿ with A and n exact:', '\\frac{dy}{dx} = nAx^{n-1} = \\frac{ny}{x}', 'so the relative uncertainty is multiplied by the size of the power:', '\\frac{u_y}{\\lvert y\\rvert} = \\lvert n\\rvert\\, \\frac{u_x}{\\lvert x\\rvert}', ['pow']],
  ['Digital instrument: why ÷√3', 'A display with smallest digit Δ rounds, so the error lies between −a and a, where a = Δ/2, with every value equally likely. The probability density is 1/(2a):', 'u^2 = \\int_{-a}^{a} x^2\\,\\frac{1}{2a}\\,dx = \\frac{1}{2a}\\left[\\frac{x^3}{3}\\right]_{-a}^{a} = \\frac{a^2}{3}', 'Therefore', 'u = \\frac{a}{\\sqrt{3}} = \\frac{\\Delta}{\\sqrt{12}}', ['resolution', 'readings']],
  ['Analogue instrument: why ÷√6', 'On a scale you can judge where the pointer sits, so errors near zero are more likely than errors at the edges. A triangle over −a to a, with total area 1, has density (a − |x|)/a²:', 'u^2 = 2\\int_{0}^{a} x^2\\,\\frac{a - x}{a^2}\\,dx = \\frac{2}{a^2}\\left(\\frac{a^4}{3} - \\frac{a^4}{4}\\right) = \\frac{a^2}{6}', 'Therefore u = a/√6. If you cannot judge between marks, use the rectangular a/√3 instead. Check which your unit expects.', 'u = \\frac{a}{\\sqrt{6}}', ['resolution', 'readings']],
  ['Repeated readings: why ÷√n', 'Each reading has variance s². For the average of n independent readings:', '\\operatorname{Var}(\\bar{x}) = \\operatorname{Var}\\!\\left(\\frac{1}{n}\\sum x_i\\right) = \\frac{1}{n^2}\\,(n s^2) = \\frac{s^2}{n}', 'Taking the square root:', 'u_A = \\frac{s}{\\sqrt{n}}', ['readings']],
];
function drawDerivations() {
  const first = { readings: 'Repeated', resolution: state('resolution').kind === 'analogue' ? 'Analogue' : 'Digital', add: 'Addition', sub: 'Addition', mul: 'Multiplication', div: 'Multiplication', pow: 'Powers', custom: 'General' }[current];
  const mine = DERIVE.filter(d => d[5].includes(current)).sort((a, b) => b[0].startsWith(first) - a[0].startsWith(first)), rest = DERIVE.filter(d => !d[5].includes(current));
  const one = ([title, a, m1, b, m2]) => `<details><summary>${title}</summary><div class="prose"><p>${a}</p></div>${math(m1)}<div class="prose"><p>${b}</p></div>${m2 ? math(m2) : ''}</details>`;
  $('#derivations').innerHTML = [...mine, ...rest].map(one).join('');
}

/* ---------------------------------------------------------------- saved formulas
   Signed out: this browser. Signed in (live site): the person's rows in Supabase,
   in the table made by supabase/formulas.sql. */
let supa = null, user = null, list = [], cloud = false, note = '';
const local = () => (Array.isArray(get(KEY, [])) ? get(KEY, []) : []).filter(f => f && f.id && f.expr);

async function connect() {
  const cfg = window.SITE_CONFIG || {};
  if (cfg.supabaseUrl && cfg.supabaseKey) {
    try {
      if (!window.supabase) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'; s.onload = res; s.onerror = rej; document.head.append(s); });
      supa = window.supabase.createClient(new URL(cfg.supabaseUrl).origin, cfg.supabaseKey, { auth: { flowType: 'pkce' } });
      user = (await supa.auth.getSession()).data.session?.user ?? null;
    } catch { note = 'The account service did not load, so formulas are saved in this browser.'; }
  }
  if (user) {
    const { data, error } = await supa.from('formulas').select('id,name,expr').order('name');
    if (error) note = 'Your account could not store formulas, so they are saved in this browser.';
    else { cloud = true; list = data; }
  }
  if (!cloud) list = local();
  drawSaved();
}
function drawSaved() {
  $('#where').textContent = note || (cloud ? `Saved to your account (${user.email}).` : supa ? 'Saved in this browser. Sign in on the Studybox home page to save them to your account.' : 'Saved in this browser only.');
  $('#saved').innerHTML = list.length ? list.map((f, i) => `<li><button type="button" class="open" data-open="${i}"><strong>${esc(f.name)}</strong><br><code>y = ${esc(f.expr)}</code></button><button type="button" class="btn btn-ghost" data-del="${i}">Delete</button></li>`).join('') : '<li class="hint">None yet. Choose “My own formula”, then Save.</li>';
  const waiting = cloud ? local().length : 0;
  $('#upload-box').hidden = !waiting;
  $('#upload').textContent = `Copy ${waiting} from this browser to my account`;
}
async function store(f) {
  if (cloud) {
    const { error } = await supa.from('formulas').upsert({ ...f, user_id: user.id });
    if (error) return false;
  } else {
    const all = local(), at = all.findIndex(x => x.id === f.id);
    if (at >= 0) all[at] = f; else all.push(f);
    if (!set(KEY, all)) return false;
  }
  const at = list.findIndex(x => x.id === f.id);
  if (at >= 0) list[at] = f; else list.push(f);
  list.sort((a, b) => a.name.localeCompare(b.name));
  drawSaved();
  return true;
}
async function save() {
  const s = state('custom'), say = t => { $('#save-msg').textContent = t; };
  if (!s.name.trim()) return say('Give the formula a name first.');
  try { parse(s.expr); } catch (e) { return say(e.message); }
  const id = editing || 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  if (!await store({ id, name: s.name.trim().slice(0, 80), expr: s.expr.trim() })) return say('It did not save.');
  editing = id; drawInputs(); $('#save-msg').textContent = 'Saved.';
}
$('#saved').addEventListener('click', async e => {
  const open = e.target.closest('[data-open]'), del = e.target.closest('[data-del]');
  if (open) {
    const f = list[open.dataset.open];
    typed.custom = { expr: f.expr, name: f.name, v: {} };
    editing = f.id; choose('custom');
  } else if (del) {
    // Two presses, because this cannot be undone.
    if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Really delete?'; return; }
    const f = list[del.dataset.del];
    if (cloud) { const { error } = await supa.from('formulas').delete().match({ user_id: user.id, id: f.id }); if (error) { del.textContent = 'Did not delete'; return; } }
    else set(KEY, local().filter(x => x.id !== f.id));
    list = list.filter(x => x.id !== f.id);
    if (editing === f.id) { editing = null; drawInputs(); }
    drawSaved();
  }
});
$('#upload').onclick = async () => {
  for (const f of local()) if (await store(f)) set(KEY, local().filter(x => x.id !== f.id));
  drawSaved();
};

/* ---------------------------------------------------------------- controls */
function choose(id) {
  current = id; $('#case').value = id;
  drawInputs(); drawDerivations(); compute();
}
const methodButtons = () => document.querySelectorAll('#method button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === prefs.method));
$('#case').innerHTML = CASES.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
$('#case').onchange = e => choose(e.target.value);
$('#method').onclick = e => { const b = e.target.closest('button'); if (!b) return; prefs.method = b.dataset.v; set(PREF, prefs); methodButtons(); compute(); };
$('#sf').value = prefs.sf;
$('#sf').onchange = e => { prefs.sf = e.target.value; set(PREF, prefs); compute(); };
$('#unit').oninput = compute;
$('#toggle-work').onclick = e => {
  showWork = !showWork;
  $('#working').hidden = !showWork;
  e.target.textContent = showWork ? 'Hide working' : 'Show working';
  e.target.setAttribute('aria-expanded', showWork);
};
methodButtons();
choose(current);
connect();
