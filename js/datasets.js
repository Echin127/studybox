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
  return { cols: all[0] || [], rows: all.slice(1), sep };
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

/* ---------------------------------------------------------------- the user's own files */
export const FILE_LIMITS = { each: 5 * 1024 * 1024, total: 20 * 1024 * 1024 };
const decode = buf => {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  const enc = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(buf);
};
/* Excel's Unicode text files are UTF-16, which Python and R do not expect. */
export const toUtf8 = buf => {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  return b[0] + b[1] === 0x1fd && b[0] >= 0xfe ? new TextEncoder().encode(decode(buf)).buffer : buf;
};
/* A .txt file is a table only when its first lines split evenly; otherwise it is shown line by line. */
function ownTable(f) {
  const text = decode(f.buf);
  if (/\.txt$/i.test(f.name)) {
    const top = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 20);
    const even = [',', '\t', ';'].some(c => top.length > 1 && top[0].includes(c) && new Set(top.map(l => l.split(c).length)).size === 1);
    if (!even) return { cols: ['line'], rows: text.replace(/\r?\n$/, '').split(/\r?\n/).map(l => [l]), plain: true, sep: '' };
  }
  return parse(text);
}
export const tableName = file => file.replace(/\.[^.]*$/, '').replace(/\W+/g, '_').replace(/^(?=\d)/, 't_') || 'data';
const RESERVED = /^(order|group|table|index|select|from|where|join|left|right|full|values|set|union|case|when|then|else|end|limit|all|and|or|not|null|create|update|delete|insert|into|default|check|references|unique|primary|foreign|to|as|on|in|is|by|having|distinct|exists|between|transaction|commit|using|add|alter|column|constraint|drop)$/i;
const ident = n => RESERVED.test(n) || !/^\w+$/.test(n) ? `"${n.replace(/"/g, '""')}"` : n;
/* Why a file cannot be added, or '' when it can. */
export function fileProblem(language, f, others) {
  if (!/\.(csv|txt)$/i.test(f.name)) return `${f.name} is not a .csv or .txt file`;
  if (!f.buf.byteLength) return `${f.name} is empty`;
  if (f.buf.byteLength > FILE_LIMITS.each) return `${f.name} is over 5 MB`;
  if (decode(f.buf.slice(0, 4000)).includes('\u0000')) return `${f.name} is not plain text`;
  if (others.reduce((t, o) => t + o.buf.byteLength, f.buf.byteLength) > FILE_LIMITS.total) return `${f.name} would take you over 20 MB in total. Remove a file first`;
  if (language !== 'SQL') return '';
  const name = tableName(f.name).toLowerCase();
  if (DATASETS.SQL.some(d => d.name === name)) return `There is already a practice table called ${name}. Rename your file`;
  const clash = others.find(o => tableName(o.name).toLowerCase() === name);
  if (clash) return `${f.name} would make the same table as ${clash.name}. Rename one of them`;
  return ownTable(f).cols.length > 200 ? `${f.name} has more than 200 columns` : '';
}
/* Each of the user's files as a table, for the SQL examples. Blank cells become NULL. */
export function ownTables(files) {
  return files.map(f => {
    const t = ownTable(f), used = new Set(), id = '"' + tableName(f.name) + '"';
    const cols = t.cols.map((c, i) => {
      let n = c.replace(/^\ufeff/, '').trim() || `column_${i + 1}`;
      while (used.has(n.toLowerCase())) n += '_2';
      used.add(n.toLowerCase());
      return '"' + n.replace(/"/g, '""') + '"';
    });
    const num = cols.map((_, i) => typeOf(t.rows, i) !== 'text' && !t.rows.some(r => /^-?0\d/.test(r[i] ?? '')));
    const kind = cols.map((_, i) => !num[i] ? 'TEXT' : typeOf(t.rows, i) === 'int' ? 'INTEGER' : 'REAL');
    const cell = (v, i) => v === undefined || v === '' ? 'NULL' : num[i] ? v : `'${v.replace(/'/g, "''")}'`;
    let out = `CREATE TABLE ${id} (${cols.map((c, i) => `${c} ${kind[i]}`).join(', ')});\n`;
    for (let k = 0; k < t.rows.length; k += 400)
      out += `INSERT INTO ${id} VALUES ${t.rows.slice(k, k + 400).map(r => `(${cols.map((_, i) => cell(r[i], i)).join(',')})`).join(',')};\n`;
    return out;
  }).join('');
}
/* Code that loads one of the user's files. */
export function loadCode(language, f, t = ownTable(f)) {
  if (language === 'SQL') return `SELECT *\nFROM ${ident(tableName(f.name))}\nLIMIT 5;`;
  const v = tableName(f.name), path = JSON.stringify('/data/' + f.name);
  if (language === 'R') return t.plain ? `${v} <- readLines(${path})` : `${v} <- read.csv(${path}${t.sep === ',' ? '' : `, sep = ${JSON.stringify(t.sep)}`})`;
  return t.plain ? `with open(${path}) as f:\n    ${v} = f.read()` : `import pandas as pd\n${v} = pd.read_csv(${path}${t.sep === ',' ? '' : `, sep=${JSON.stringify(t.sep)}`})`;
}

/* ---------------------------------------------------------------- the window */
const MAX = 200;
export function showData(language, own = []) {
  const replaced = new Set(language === 'Python' ? own.map(f => f.name) : []);
  const sets = [
    ...DATASETS[language].filter(d => !replaced.has(d.file)),
    ...own.map(f => ({
      name: language === 'SQL' ? tableName(f.name) : f.name, own: f,
      about: language === 'SQL' ? `Added by you, from ${f.name}.` : 'Added by you.',
      code: t => loadCode(language, f, t),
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
          if (d.own) text = decode(d.own.buf);
          else { const r = await fetch(DIR + d.file, { cache: 'no-cache' }); if (!r.ok) throw new Error(); text = await r.text(); }
        } catch { if (mine === turn) wrap.textContent = 'This dataset did not load. Check your connection and try again.'; return; }
        if (mine !== turn) return;
        if (text.slice(0, 2000).includes('\u0000') || text.startsWith('PK')) { wrap.textContent = 'This file cannot be shown as a table, but your code can still read it.'; return; }
        const t = d.own ? ownTable(d.own) : parse(text.replace(/^﻿/, '')), num = t.cols.map((_, i) => typeOf(t.rows, i) !== 'text');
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
