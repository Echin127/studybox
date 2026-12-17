/* The datasets every dictionary comes with, and the window that shows them.
   Python's are copied into /data/. R's are the ones built into R. SQL's are
   tables that exist in every run. Java and C
   programs start empty each run, so theirs come with code to paste in. */
import { $, $$, esc, toast } from './util.js';
import { openDialog } from './ui.js';

const DIR = 'starter/files/';
const csv = (name, file, about) => ({ name, file, about, code: () => `import pandas as pd\n${name} = pd.read_csv('/data/${file}')\n${name}.head()` });
const builtIn = (name, file, about) => ({ name, file, about, code: () => `head(${name})\nstr(${name})` });
const table = (name, about) => ({ name, file: name + '.csv', about, code: () => `SELECT *\nFROM ${name}\nLIMIT 5;`, create: sqlCode });
const paste = (name, about, code) => ({ name, file: name + '.csv', about, code });

const CARS = '32 cars from 1974 with fuel economy (mpg), cylinders, horsepower and weight.';
const IRIS = '150 flowers from three species, with four measurements each.';
const STUDENTS = '12 students with their course, year and mark.';
const PRODUCTS = '10 shop items with category, price and stock.';

export const DATASETS = {
  Python: [
    csv('iris', 'Iris.csv', IRIS),
    csv('mtcars', 'mtcars.csv', CARS),
    csv('sample', 'sample_data.csv', 'A few people with city, category, age, score and income.'),
    csv('reg_data', 'reg_Data.csv', 'Three predictors (x1, x2, x3) and a result (y), for regression practice.'),
  ],
  R: [
    builtIn('iris', 'iris-r.csv', IRIS + ' Built into R.'),
    builtIn('mtcars', 'mtcars.csv', CARS + ' Built into R, where the model names are the row names.'),
  ],
  SQL: [
    table('customers', 'One row per customer. customer_id links to the orders table.'),
    table('orders', 'One row per order. customer_id says which customer placed it. Two customers have no orders, which is useful for practising joins.'),
  ],
  Java: [paste('students', STUDENTS, javaCode), paste('products', PRODUCTS, javaCode)],
  C: [paste('students', STUDENTS, cCode), paste('products', PRODUCTS, cCode)],
};

/* ---------------------------------------------------------------- reading tables */
function parse(text) {
  const head = text.slice(0, text.search(/\r?\n|$/));
  const sep = [',', '\t', ';'].map(c => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  const all = rows.filter(r => r.length > 1 || r[0] !== '');
  return { cols: all[0] || [], rows: all.slice(1) };
}
function typeOf(rows, i) {
  const v = rows.map(r => r[i] ?? '').filter(x => x !== '');
  if (v.length && v.every(x => /^-?\d+$/.test(x))) return 'int';
  return v.length && v.every(x => /^-?\d*\.?\d+(e[+-]?\d+)?$/i.test(x)) ? 'real' : 'text';
}

/* ---------------------------------------------------------------- code to paste */
function sqlCode(t, name) {
  const types = t.cols.map((_, i) => typeOf(t.rows, i));
  const def = (c, i) => `  ${c} ${/_date$|^joined$/.test(c) ? 'DATE' : { int: 'INTEGER', real: 'DECIMAL(8,2)', text: 'VARCHAR(50)' }[types[i]]}${i ? '' : ' PRIMARY KEY'}`;
  const lines = t.cols.map(def);
  if (name === 'orders') lines.push('  FOREIGN KEY (customer_id) REFERENCES customers (customer_id)');
  const val = (v, i) => types[i] === 'text' ? `'${v.replace(/'/g, "''")}'` : v;
  return `CREATE TABLE ${name} (\n${lines.join(',\n')}\n);\n\nINSERT INTO ${name} (${t.cols.join(', ')}) VALUES\n`
    + t.rows.map(r => `  (${r.map(val).join(', ')})`).join(',\n') + ';';
}
export async function sqlTables() {
  const all = await Promise.all(DATASETS.SQL.map(async d => {
    const r = await fetch(DIR + d.file, { cache: 'no-cache' });
    if (!r.ok) throw new Error('the practice tables did not load');
    return sqlCode(parse(await r.text()), d.name);
  }));
  return all.join('\n');
}
const list = (t, i, type) => t.rows.map(r => type === 'text' ? JSON.stringify(r[i]) : r[i]).join(', ');
function javaCode(t) {
  return t.cols.map((c, i) => {
    const type = typeOf(t.rows, i);
    return `${{ int: 'int', real: 'double', text: 'String' }[type]}[] ${c} = {${list(t, i, type)}};`;
  }).join('\n') + `\n\nfor (int i = 0; i < ${t.cols[0]}.length; i++) {\n    System.out.println(${t.cols[0]}[i] + " " + ${t.cols[1]}[i]);\n}`;
}
function cCode(t) {
  return `#define ROWS ${t.rows.length}\n\n` + t.cols.map((c, i) => {
    const type = typeOf(t.rows, i);
    return `${{ int: 'int ', real: 'double ', text: 'const char *' }[type]}${c}[ROWS] = {${list(t, i, type)}};`;
  }).join('\n') + `\n\nfor (int i = 0; i < ROWS; i++) {\n    printf("%d %s\\n", ${t.cols[0]}[i], ${t.cols[1]}[i]);\n}`;
}

/* ---------------------------------------------------------------- the window */
const MAX = 200;
export function showData(language, own = []) {
  const replaced = new Set(language === 'Python' ? own.map(f => f.name) : []);
  const sets = [
    ...DATASETS[language].filter(d => !replaced.has(d.file)),
    ...own.map(f => ({
      name: f.name, buf: f.buf, about: 'Added by you.',
      code: () => language === 'R' ? `read.csv("/data/${f.name}")` : `import pandas as pd\npd.read_csv('/data/${f.name}')`,
    })),
  ];
  openDialog({
    title: 'Datasets', wide: true,
    html: `<div class="field"><label for="ds-pick">Dataset</label><select class="input" id="ds-pick">${sets.map((d, i) => `<option value="${i}">${esc(d.name)}</option>`).join('')}</select></div>
      <p data-about></p><div class="table-wrap" tabindex="0" role="region" aria-label="Rows"></div><p class="hint" data-count></p>
      <div data-use><div class="use-head"><span class="label">Use it in your code</span><button type="button" class="btn btn-secondary" data-copy>Copy</button></div><pre class="syntax"></pre></div>
      <div data-make hidden><div class="use-head"><span class="label">Create it in your own database</span><button type="button" class="btn btn-secondary" data-copy>Copy</button></div><pre class="syntax"></pre></div>`,
    onOpen(el) {
      const pick = $('#ds-pick', el), wrap = $('.table-wrap', el), count = $('[data-count]', el), use = $('[data-use]', el), pre = $('pre', use), make = $('[data-make]', el);
      let turn = 0;
      const draw = async () => {
        const mine = ++turn, d = sets[pick.value];
        $('[data-about]', el).textContent = d.about;
        wrap.textContent = 'Loading…'; count.textContent = ''; use.hidden = make.hidden = true;
        let text;
        try {
          if (d.buf) text = new TextDecoder().decode(d.buf);
          else { const r = await fetch(DIR + d.file, { cache: 'no-cache' }); if (!r.ok) throw new Error(); text = await r.text(); }
        } catch { if (mine === turn) wrap.textContent = 'This dataset did not load. Check your connection and try again.'; return; }
        if (mine !== turn) return;
        if (text.slice(0, 2000).includes('\u0000') || text.startsWith('PK')) { wrap.textContent = 'This file cannot be shown as a table, but your code can still read it.'; return; }
        const t = parse(text.replace(/^﻿/, '')), num = t.cols.map((_, i) => typeOf(t.rows, i) !== 'text');
        wrap.innerHTML = `<table class="table"><thead><tr>${t.cols.map((c, i) => `<th scope="col"${num[i] ? ' class="num"' : ''}>${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${t.rows.slice(0, MAX).map(r => `<tr>${t.cols.map((_, i) => `<td${num[i] ? ' class="num"' : ''}>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        wrap.scrollTop = wrap.scrollLeft = 0;
        count.textContent = `${t.rows.length} rows, ${t.cols.length} columns.${t.rows.length > MAX ? ` Showing the first ${MAX} rows.` : ''}`;
        pre.textContent = d.code(t, d.name); use.hidden = false;
        if (d.create) { $('pre', make).textContent = d.create(t, d.name); make.hidden = false; }
      };
      pick.onchange = draw;
      $$('[data-copy]', el).forEach(b => {
        b.onclick = () => navigator.clipboard.writeText($('pre', b.closest('[data-use], [data-make]')).textContent)
          .then(() => toast('Copied'), () => toast('This browser blocked copying'));
      });
      draw();
    },
  });
}
