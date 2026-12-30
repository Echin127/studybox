/* The Studybox hub, the Programming Guides grid, the side rail of quick links,
   and the Tutorial, Samples, About and Privacy pages. */
import { $, $$, esc, uid, plural, toast, cleanDict, LANGUAGES, PALETTE } from './util.js';
import { state, accountsOn, supa, getDict, saveDict, deleteDict, addDict, loadSample } from './store.js';
import { icon, openDialog, openMenu, confirmDialog } from './ui.js';
import { signIn, accountMenu } from './account.js';
import { exportDict } from './dictionary.js';
import { openSettings } from './settings.js';

/* ---------------------------------------------------------------- side rail
   Quick links down the left of every page except a dictionary. The toggle at its foot
   switches between full and condensed (icons only); narrow screens are always condensed. Programming Guides, like Curve Workshop, is a full page of its own. */
const RAIL_KEY = 'guides.rail';
const KOFI = 'https://ko-fi.com/echin127';
const APPS = [
  { href: '#/guides', ico: 'book', name: 'Programming Guides' },
  { href: 'curve-workshop.html', ico: 'curve', name: 'Curve Workshop' },
  { href: 'eda-tool.html', ico: 'chart', name: 'EDA Tool' },
  { href: 'sql-joins.html', ico: 'join', name: 'SQL Joins' },
  { href: 'citations.html', ico: 'quote', name: 'Citation Builder' },
  { href: 'uncertainty.html', ico: 'error', name: 'Uncertainty Calculator' },
];
const HELP = [
  { href: '#/about', ico: 'info', name: 'About' },
  { href: '#/privacy', ico: 'lock', name: 'Privacy' },
];
const toggleName = small => small ? 'Show the full side bar' : 'Condense the side bar';
const railLink = ({ href, ico, name }) => {
  const here = href.startsWith('#') && (location.hash || '#/') === href;
  return `<a class="rail-link${here ? ' here' : ''}" href="${href}"${here ? ' aria-current="page"' : ''} title="${name}">${icon(ico)}<span class="rail-lbl">${name}</span></a>`;
};
function rail() {
  const who = !accountsOn ? '' : state.user
    ? `<button type="button" class="rail-link" data-rail="account" aria-haspopup="true" title="${esc(state.user.email)}">${icon('user')}<span class="rail-lbl">${esc(state.user.email)}</span></button>`
    : `<button type="button" class="rail-link" data-rail="in" title="Sign in">${icon('user')}<span class="rail-lbl">Sign in</span></button>`;
  const small = localStorage.getItem(RAIL_KEY) === 'compact';
  return `<nav class="rail${small ? ' compact' : ''}" aria-label="Quick links"><div class="rail-in">
    <a class="rail-link rail-brand${(location.hash || '#/') === '#/' ? ' here' : ''}" href="#/" title="Studybox home" aria-label="Studybox home">${icon('home')}<span class="rail-lbl"><span class="logo">studybox<i aria-hidden="true"></i></span></span></a>
    <p class="rail-group">Apps</p>${APPS.map(railLink).join('')}
    <p class="rail-group">Help</p>${HELP.map(railLink).join('')}
    <div class="rail-foot"><a class="rail-link" href="${KOFI}" target="_blank" rel="noopener" title="Support on Ko-fi">${icon('cup')}<span class="rail-lbl">Support on Ko-fi</span></a>${who}
      <button type="button" class="rail-link" data-rail="settings" title="Settings">${icon('gear')}<span class="rail-lbl">Settings</span></button>
      <button type="button" class="rail-link rail-toggle" data-rail="toggle" aria-pressed="${small}" title="${toggleName(small)}" aria-label="${toggleName(small)}">${icon('back')}</button></div>
  </div></nav>`;
}
const shell = inner => `<div class="shell">${rail()}<div class="shell-main">${inner}</div></div>`;
function mountShell(view) {
  const r = $('.rail', view);
  const toggle = e => {
    const small = !r.classList.contains('compact'), b = e.currentTarget;
    localStorage.setItem(RAIL_KEY, small ? 'compact' : 'full');
    r.classList.toggle('compact', small);
    b.setAttribute('aria-pressed', small); b.title = toggleName(small); b.setAttribute('aria-label', b.title);
    b.blur();
  };
  const act = { in: () => signIn('in'), account: e => accountMenu(e.currentTarget), settings: openSettings, toggle };
  $$('[data-rail]', r).forEach(b => { b.onclick = act[b.dataset.rail]; });
}

/* ---------------------------------------------------------------- hub */
function curvePreview() {
  const W = 320, H = 190, x0 = -4, x1 = 4, base = H - 24, X = x => (x - x0) / (x1 - x0) * W;
  const pdf = (x, s) => Math.exp(-x * x / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));
  const Y = y => base - y * 255;
  const line = s => Array.from({ length: 81 }, (_, i) => { const x = x0 + i * (x1 - x0) / 80; return `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(pdf(x, s)).toFixed(1)}`; }).join('');
  const area = Array.from({ length: 61 }, (_, i) => { const x = x0 + i * (1.96 - x0) / 60; return `L${X(x).toFixed(1)} ${Y(pdf(x, 1)).toFixed(1)}`; }).join('');
  const grid = [-3, -2, -1, 0, 1, 2, 3].map(t => `<line x1="${X(t)}" x2="${X(t)}" y1="8" y2="${base}"/><text x="${X(t)}" y="${base + 16}">${t}</text>`).join('');
  return `<svg class="curve-art" viewBox="0 0 ${W} ${H}" role="img" aria-label="Three normal curves, with the area below 1.96 shaded">
    <g class="ca-grid">${grid}<line x1="0" x2="${W}" y1="${base}" y2="${base}"/></g>
    <path class="ca-area" d="M${X(x0)} ${base}${area}L${X(1.96)} ${base}Z"/>
    <path class="ca-l ca-3" d="${line(1.6)}"/><path class="ca-l ca-2" d="${line(.7)}"/><path class="ca-l ca-1" d="${line(1)}"/>
    <text class="ca-note" x="10" y="22">P(Z ≤ 1.96) = 0.975</text>
  </svg>`;
}

function joinPreview() {
  return `<svg class="curve-art" viewBox="0 0 320 190" role="img" aria-label="Two overlapping circles, customers and orders, with only the overlap shaded for an inner join">
    <defs><clipPath id="jp-c"><circle cx="135" cy="88" r="62"/></clipPath></defs>
    <circle cx="185" cy="88" r="62" clip-path="url(#jp-c)" class="jp-on"/>
    <circle cx="135" cy="88" r="62" class="jp-c"/><circle cx="185" cy="88" r="62" class="jp-c"/>
    <text x="100" y="178" class="ca-note">customers</text><text x="190" y="178" class="ca-note">orders</text>
    <text x="160" y="92" text-anchor="middle" class="ca-note">INNER</text>
  </svg>`;
}

function edaPreview() {
  const counts = [2, 5, 9, 14, 11, 8, 4, 2, 0, 0, 0, 1], W = 320, H = 190, base = 150, bw = 22, x0 = 26;
  const bars = counts.map((c, i) => `<rect class="${i === 11 ? 'ea-out' : 'ea-bar'}" x="${x0 + i * bw}" y="${base - c * 9}" width="${bw - 2}" height="${c * 9}"/>`).join('');
  return `<svg class="curve-art" viewBox="0 0 ${W} ${H}" role="img" aria-label="A histogram of study hours, with one outlier far to the right">
    <g class="ca-grid"><line x1="${x0 - 4}" x2="${W - 10}" y1="${base}" y2="${base}"/>${[0, 20, 40, 60, 80].map((t, i) => `<text x="${x0 + i * 3 * bw}" y="${base + 16}">${t}</text>`).join('')}</g>
    ${bars}
    <text class="ca-note" x="${x0}" y="22">study_hours · 48 rows · 1 missing</text>
    <text class="ca-note ea-flag" x="${x0 + 11 * bw + 10}" y="${base - 22}" text-anchor="end">outlier?</text>
  </svg>`;
}

function guidesPreview() {
  const demo = [['Python Guide', 'Python', 43, 0], ['R Guide', 'R', 19, 3], ['Java Guide', 'Java', 12, 5], ['C Guide', 'C', 12, 7], ['Machine Learning Python', 'Python', 8, 6]];
  return `<div class="mock" aria-hidden="true">
    <div class="mock-head"><span class="mock-h1">Programming Guides</span><span class="mock-user">alex.student@example.com</span></div>
    <div class="mock-grid">
      ${demo.map(([t, l, n, c]) => `<div class="mock-tile" style="--tile:${PALETTE[c].value}"><b>${t}</b><span class="mock-lang">${l}</span><span>${n} entries</span></div>`).join('')}
      <div class="mock-tile mock-add">${icon('plus')}</div>
    </div>
  </div>`;
}

let hubFor;     // whose hub is drawn, so data saves do not redraw it and lose the scroll position
export function renderHub(view, force) {
  const who = state.user?.id || '';
  if (!force && hubFor === who && $('.hub', view)) return;
  hubFor = who;
  const signedOut = accountsOn && !state.user;
  const join = signedOut ? `<button class="btn btn-primary" data-act="up">Create account</button><button class="btn btn-secondary" data-act="in">Sign in</button>` : '';
  view.innerHTML = shell(`<main class="hub">
    <header class="hub-hero">
      <h1 aria-label="Studybox"><span class="logo">studybox<i aria-hidden="true"></i></span></h1>
      <p class="hub-lead">Free study tools for university students: your own programming reference, and tools for statistics, data, SQL, referencing and lab uncertainty.</p>
      <p class="hub-why">Use Studybox to practise what you need to know without AI in closed-book exams, lab tests and technical interviews.</p>
      ${signedOut ? `<div class="hub-actions">${join}<span class="hint">Every tool works without an account. An account keeps your guides on any device.</span></div>`
        : state.user ? `<p class="hint">Signed in as ${esc(state.user.email)}.</p>` : ''}
    </header>

    <section class="hub-apps" aria-labelledby="apps-h">
      <h2 id="apps-h">Apps</h2>
      <div class="app-list">
        <article class="app-card blueprint" style="--tile:${PALETTE[0].value}">
          <span class="app-ico">${icon('book')}</span>
          <h3><a href="#/guides">Programming Guides</a></h3>
          <p>Your own searchable dictionary of functions and syntax, with examples you can run.</p>
          <div class="app-foot"><span class="app-tag">Account optional</span><button type="button" class="app-more" data-go="guides">How it works ↓</button></div>
        </article>
        <article class="app-card blueprint" style="--tile:${PALETTE[3].value}">
          <span class="app-ico">${icon('curve')}</span>
          <h3><a href="curve-workshop.html">Curve Workshop</a></h3>
          <p>Plot probability distributions, find chances and cut-offs, and explore correlation.</p>
          <div class="app-foot"><span class="app-tag">No account needed</span><button type="button" class="app-more" data-go="curves">How it works ↓</button></div>
        </article>
        <article class="app-card blueprint" style="--tile:${PALETTE[2].value}">
          <span class="app-ico">${icon('chart')}</span>
          <h3><a href="eda-tool.html">EDA Tool</a></h3>
          <p>Load a CSV and check it before you analyse it: types, missing values, duplicates, outliers and plots.</p>
          <div class="app-foot"><span class="app-tag">No account needed</span><button type="button" class="app-more" data-go="eda">How it works ↓</button></div>
        </article>
        <article class="app-card blueprint" style="--tile:${PALETTE[5].value}">
          <span class="app-ico">${icon('join')}</span>
          <h3><a href="sql-joins.html">SQL Join Visualiser</a></h3>
          <p>See which rows INNER, LEFT, RIGHT and FULL joins keep, and why.</p>
          <div class="app-foot"><span class="app-tag">No account needed</span><button type="button" class="app-more" data-go="joins">How it works ↓</button></div>
        </article>
        <article class="app-card blueprint" style="--tile:${PALETTE[4].value}">
          <span class="app-ico">${icon('quote')}</span>
          <h3><a href="citations.html">Citation Builder</a></h3>
          <p>Create IEEE and APA 7 references.</p>
          <div class="app-foot"><span class="app-tag">No account needed</span><button type="button" class="app-more" data-go="cite">How it works ↓</button></div>
        </article>
        <article class="app-card blueprint" style="--tile:${PALETTE[7].value}">
          <span class="app-ico">${icon('error')}</span>
          <h3><a href="uncertainty.html">Uncertainty Calculator</a></h3>
          <p>Calculate the uncertainty of a lab result, with working.</p>
          <div class="app-foot"><span class="app-tag">No account needed</span><button type="button" class="app-more" data-go="error">How it works ↓</button></div>
        </article>
        <div class="app-card app-soon"><h3>More on the way</h3><p>Send ideas for new tools from the About page.</p></div>
      </div>
    </section>

    <section class="app-desc" id="app-guides" aria-labelledby="guides-h">
      <div class="app-desc-text">
        <p class="app-kicker">App</p>
        <h2 id="guides-h">Programming Guides</h2>
        <p class="app-lead">Write down what you learn about programming in your own words, then search it later.</p>
        <ul class="app-points">
          <li><strong>Entries.</strong> Each one has the syntax, a description and examples.</li>
          <li><strong>Search.</strong> Search by name, or by what you want to do (for example, “append”).</li>
          <li><strong>Run examples.</strong> Try Python, R, SQL, Java, C and Git examples in your browser.</li>
        </ul>
        <div class="hub-actions"><a class="btn btn-primary" href="#/guides">Open Programming Guides</a></div>
        ${signedOut ? '<p class="hint">Without an account, your dictionaries are saved only in this browser.</p>' : ''}
      </div>
      <figure class="app-desc-art" aria-label="Preview of the Programming Guides page">${guidesPreview()}</figure>
    </section>

    <section class="app-desc" id="app-curves" aria-labelledby="curves-h">
      <div class="app-desc-text">
        <p class="app-kicker">App</p>
        <h2 id="curves-h">Curve Workshop</h2>
        <p class="app-lead">Plot probability distributions and check answers to statistics questions.</p>
        <ul class="app-points">
          <li><strong>Plot.</strong> Normal, binomial, Poisson, t, chi-squared and more, with a slider for every parameter.</li>
          <li><strong>Find a probability.</strong> Questions like P(X ≤ 1.96) or P(3 ≤ X ≤ 7), worked out and shaded on the graph.</li>
          <li><strong>Find a cut-off.</strong> The value with 95% below it, or the middle 95%, for any of the distributions.</li>
          <li><strong>Correlation.</strong> Paint points, or paste your own data, to see r and the line of best fit.</li>
        </ul>
        <div class="hub-actions"><a class="btn btn-primary" href="curve-workshop.html">Open Curve Workshop</a></div>
        <p class="hint">Nothing is saved, so no account is needed.</p>
      </div>
      <figure class="app-desc-art">${curvePreview()}</figure>
    </section>

    <section class="app-desc" id="app-eda" aria-labelledby="eda-h">
      <div class="app-desc-text">
        <p class="app-kicker">App</p>
        <h2 id="eda-h">EDA Tool</h2>
        <p class="app-lead">Exploratory data analysis (EDA): the checks to run on a dataset before you rely on results from it.</p>
        <ul class="app-points">
          <li><strong>Columns.</strong> See which are numbers, categories or text, and convert any read incorrectly.</li>
          <li><strong>Cleaning.</strong> Find missing values and duplicate rows, and choose how to deal with them.</li>
          <li><strong>Plots.</strong> Histograms, boxplots, bar charts, scatter plots and a correlation heatmap.</li>
          <li><strong>R code.</strong> Every step shows the matching R code, which you can edit and run in the page.</li>
        </ul>
        <div class="hub-actions"><a class="btn btn-primary" href="eda-tool.html">Open EDA Tool</a></div>
        <p class="hint">Your file stays in your browser and is never uploaded. A sample dataset is included to practise on.</p>
      </div>
      <figure class="app-desc-art">${edaPreview()}</figure>
    </section>

    <section class="app-desc" id="app-joins" aria-labelledby="joins-h">
      <div class="app-desc-text">
        <p class="app-kicker">App</p>
        <h2 id="joins-h">SQL Join Visualiser</h2>
        <p class="app-lead">See which rows each SQL join keeps.</p>
        <ul class="app-points">
          <li><strong>Pick a join.</strong> INNER, LEFT, RIGHT or FULL, with the matching Venn diagram and SQL.</li>
          <li><strong>Reasons.</strong> Every result row says which rows matched, or why it is padded with NULL.</li>
          <li><strong>Your own data.</strong> Edit any cell, or paste in two tables of your own.</li>
          <li><strong>SQL.</strong> Run your own queries on the tables.</li>
        </ul>
        <div class="hub-actions"><a class="btn btn-primary" href="sql-joins.html">Open SQL Join Visualiser</a></div>
      </div>
      <figure class="app-desc-art">${joinPreview()}</figure>
    </section>

    <section class="app-desc" id="app-cite" aria-labelledby="cite-h">
      <div class="app-desc-text">
        <p class="app-kicker">App</p>
        <h2 id="cite-h">Citation Builder</h2>
        <p class="app-lead">Create IEEE and APA 7 references. Paste a DOI or fill in the details, then copy your list.</p>
        <div class="hub-actions"><a class="btn btn-primary" href="citations.html">Open Citation Builder</a></div>
      </div>
      <figure class="app-desc-art"><div class="cite-art">[1] A. B. Author and C. Author, “Title of the article,” <i>Abbrev. Title of Journal</i>, vol. 3, no. 2, pp. 45–67, Mar. 2024, doi: 10.xxxx/xxxxx.</div></figure>
    </section>

    <section class="app-desc" id="app-error" aria-labelledby="error-h">
      <div class="app-desc-text">
        <p class="app-kicker">App</p>
        <h2 id="error-h">Uncertainty Calculator</h2>
        <p class="app-lead">Calculate the uncertainty of a lab result and see which measurement contributes most.</p>
        <ul class="app-points">
          <li><strong>Common cases.</strong> Several readings, one instrument reading, sums, products and powers.</li>
          <li><strong>Your own formula.</strong> Enter it and save it for later.</li>
          <li><strong>Working.</strong> Each step, with derivations.</li>
        </ul>
        <div class="hub-actions"><a class="btn btn-primary" href="uncertainty.html">Open Uncertainty Calculator</a></div>
      </div>
      <figure class="app-desc-art"><div class="cite-art">ρ = m / (π r² h) = (2.70 ± 0.04) × 10³ kg/m³</div></figure>
    </section>
  </main>`);
  mountShell(view);
  const act = { in: () => signIn('in'), up: () => signIn('up') };
  $$('[data-act]', view).forEach(b => { b.onclick = act[b.dataset.act]; });
  $$('[data-go]', view).forEach(b => { b.onclick = () => $('#app-' + b.dataset.go, view).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
}

/* ---------------------------------------------------------------- Programming Guides grid */
export function renderHome(view) {
  hubFor = undefined;
  const acct = !accountsOn ? '' : state.user
    ? `<button class="btn btn-ghost" data-act="account" aria-haspopup="true">${esc(state.user.email)}</button>`
    : `<span class="hint">Saved only in this browser.</span><button class="btn btn-ghost" data-act="in">Sign in</button><button class="btn btn-primary" data-act="up">Create account</button>`;
  view.innerHTML = `<main class="home">
    <a class="app-back" href="#/">← Studybox</a>
    <header class="home-head"><h1>Programming Guides</h1><div class="account">
      <button type="button" class="btn btn-ghost" data-help="guides">Help</button><a class="btn btn-ghost" href="#/tutorial">Tutorial</a><a class="btn btn-ghost" href="#/samples">Samples</a>${acct}
      <button class="btn btn-ghost icon-btn" data-act="settings" aria-label="Settings" title="Settings">${icon('gear')}</button></div></header>
    <div class="grid">
      ${state.dicts.length ? '' : `<div class="first-hint"><h2>Make your first dictionary</h2>
        <p>Press <strong>+</strong> to start one for a language or a course. Or add a ready-made sample to see how entries, search and running code work.</p>
        <a class="btn btn-secondary" href="#/samples">Browse samples</a></div>`}
      ${state.dicts.map(d => `<article class="tile blueprint" style="--tile:${d.color}">
        <button type="button" class="tile-menu" data-menu="${d.id}" aria-haspopup="true" aria-label="Options for ${esc(d.title)}">${icon('more')}</button>
        <a class="tile-title" href="#/d/${d.id}">${esc(d.title)}</a>
        <div class="tile-sub tile-lang">${esc(d.language)}</div>
        <div class="tile-sub">${plural(d.entries.length, 'entry', 'entries')}</div>
      </article>`).join('')}
      <button type="button" class="tile-add blueprint" data-act="add" aria-label="New dictionary">${icon('plus')}</button>
    </div>
  </main>`;
  const act = { add: () => editDict(), in: () => signIn('in'), up: () => signIn('up'), account: e => accountMenu(e.currentTarget), settings: openSettings };
  $$('[data-act]', view).forEach(b => { b.onclick = act[b.dataset.act]; });
  $$('[data-menu]', view).forEach(b => {
    const d = getDict(b.dataset.menu);
    b.onclick = () => openMenu(b, [
      ['Edit', () => editDict(d)],
      ['Export Guide', () => exportDict(d)],
      ['Delete', () => confirmDialog(`Delete ${d.title}?`,
        `This deletes the dictionary and its ${plural(d.entries.length, 'entry', 'entries')}. It cannot be undone.`, 'Delete', () => deleteDict(d.id)), true],
    ]);
  });
}

function editDict(d) {
  const color = d?.color || PALETTE[state.dicts.length % PALETTE.length].value;
  openDialog({
    title: d ? 'Edit dictionary' : 'New dictionary', submit: 'Save',
    html: `<div class="field"><label for="d-title">Title</label>
        <input class="input" id="d-title" name="title" maxlength="80" autocomplete="off" placeholder="e.g. Java Notebook" value="${esc(d?.title || '')}"></div>
      <div class="field"><label for="d-lang">Language</label>
        <select class="input" id="d-lang" name="language">${LANGUAGES.map(l => `<option${l === (d?.language || 'Python') ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <p class="hint">Examples can be run in the page.</p>
      <div class="field" role="radiogroup" aria-label="Colour"><span class="label">Colour</span><div class="swatches">
        ${PALETTE.map(p => `<label title="${p.name}"><input type="radio" name="color" value="${p.value}" aria-label="${p.name}"${p.value === color ? ' checked' : ''}><span style="background:${p.value}"></span></label>`).join('')}
      </div></div>`,
    onOpen(dlg) {
    },
    onSubmit(form) {
      const f = form.elements, title = f.title.value.trim();
      if (!title) return 'A title is required.';
      const next = { title, language: f.language.value, color: f.color.value };
      if (d) saveDict(Object.assign(getDict(d.id), next));
      else saveDict(cleanDict({ id: uid('d'), createdAt: Date.now(), updatedAt: Date.now(), entries: [], ...next }));
    },
  });
}

const page = (title, body) => shell(`<main class="page"><h1>${title}</h1>${body}</main>`);
const guidesPage = (title, body) => `<div class="shell-main"><main class="page"><a class="app-back" href="#/guides">← Programming Guides</a><h1>${title}</h1>${body}</main></div>`;

export function renderTutorial(view) {
  view.innerHTML = guidesPage('Tutorial', `
    <h2>Make a dictionary</h2>
    <p>Press the plus tile on the Programming Guides page, then choose a title, language and colour. Use one per language, or one per course.</p>
    <h2>Add entries</h2>
    <p>Open a dictionary and press <strong>New entry</strong>. An entry has a name, a category, its syntax, a description, keywords and examples. Keywords are what you would search for when you cannot remember the name, such as “average” for <code>mean</code>.</p>
    <p>Descriptions accept <code>**bold**</code>, <code>*italic*</code>, <code>\`code\`</code>, lists starting with a dash, links, and maths between dollar signs.</p>
    <h2>Search</h2>
    <p>Press <code>/</code> to jump to the search box and <code>Enter</code> to open the best match. Search covers names, keywords, categories and common synonyms. To search descriptions as well, turn it on in <strong>Settings</strong> (the gear button).</p>
    <h2>Run examples</h2>
    <p>Examples run inside your browser. The first run downloads the language, which can take a minute. Press <code>Ctrl</code> + <code>Enter</code> to run and <strong>Stop</strong> to end code that is taking too long.</p>
    <p>Each Java or C example runs as its own program. You can write a whole program with <code>main</code>, or just a few statements. Programs cannot read typed input or open files.</p>
    <p>Git examples run in a practice terminal that imitates Git, so nothing on your computer or GitHub is changed. Every run starts from the base repo, unless the entry has its own. The base repo has two commits, a <code>new-feature</code> branch, modified, untracked and ignored files, and a pretend GitHub copy. Press <strong>Base Repo</strong> at the top of a Git guide to see it, or <strong>Set Up Repo</strong> on an entry to make a different one. Before the first <code>git pull</code> or <code>git fetch</code>, a pretend classmate pushes a commit. Examples that use <code>git init</code> or <code>git clone</code> start in an empty folder. Less common commands, such as <code>rebase</code>, are not included.</p>
    <p>SQL runs on SQLite, with <code>customers</code> and <code>orders</code> tables ready to query. Every run starts with a fresh copy of them, so you can try <code>UPDATE</code> or <code>DELETE</code>. Add your own tables in <strong>Setup</strong>.</p>
    <h2>Use your own data</h2>
    <p>Every dictionary comes with practice datasets. Press <strong>View data</strong> to see them, with code to load each one. To add your own, open <strong>Setup</strong> and press <strong>Add data</strong>. It takes .csv and .txt files, up to 5 MB each and 20 MB in total. In SQL each file becomes a table. In Python and R you read it from <code>/data/</code>, for example <code>pd.read_csv("/data/myfile.csv")</code>, and <strong>Insert</strong> writes that code for you. Setup also holds imports, and runs before your examples.</p>
    <h2>Move entries in and out</h2>
    <p><strong>Export Guide</strong>, at the top of a dictionary, saves it as a JSON file. <strong>Import Existing</strong> loads one back in. Use it to keep a backup, move a dictionary to another browser, or share it with a classmate.</p>`);
}

export function renderSamples(view) {
  const about = { Git: 'Commits, branches, remotes and undoing changes. Runs in a practice terminal.', Python: 'numpy, pandas and scikit-learn entries, with small practice datasets.', R: 'Vectors, data frames, distributions, hypothesis tests, plots and linear models.', Java: 'Loops, strings, collections, methods and classes, using a small table of students.', C: 'Arrays, strings, structs, pointers and memory, using the same table of students.', SQL: 'Filtering, sorting, grouping, joins and subqueries, using the customers and orders tables.' };
  view.innerHTML = guidesPage('Samples', `<p>Each sample is added as a new, separate dictionary in Programming Guides. Your existing dictionaries are not changed.</p>
    ${Object.keys(about).map(l => `<section class="sample"><div><h2>${l}</h2><p>${about[l]}</p></div>
      <button class="btn btn-primary" data-sample="${l}">Add a copy</button></section>`).join('')}`);
  $$('[data-sample]', view).forEach(b => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        const d = await loadSample(b.dataset.sample);
        addDict(d);
        toast(`Added ${d.title} with ${d.entries.length} entries`);
        location.hash = '#/d/' + d.id;
      } catch { toast('The sample did not load. Check your connection.'); b.disabled = false; }
    };
  });
}

export function renderPrivacy(view) {
  queueMicrotask(() => mountShell(view));
  view.innerHTML = page('Privacy', `
    <p>What Studybox stores about you, and why.</p>
    <h2>Without an account</h2>
    <p>Your dictionaries, settings and any files you add are stored only in this browser. Nothing is sent to the site. Clearing the browser's data for this site deletes them.</p>
    <h2>With an account</h2>
    <p>The site stores your email address, your password (scrambled, so it cannot be read back), your dictionaries and any formulas you save in the Uncertainty Calculator in an online database run by <a href="https://supabase.com" target="_blank" rel="noopener">Supabase</a>. The database only lets you read or change your own. Files you add are never uploaded.</p>
    <p>Your email is used to confirm your account and to send password reset links. It is not used for marketing or shared with anyone.</p>
    <h2>Code you run</h2>
    <p>Examples run inside your browser. The language tools are downloaded from public services such as jsDelivr when you first run code, but your code and data are not sent to them.</p>
    <h2>Cookies and tracking</h2>
    <p>The site uses your browser's storage to keep you signed in and to remember your settings. It has no advertising or tracking.</p>
    <h2>Deleting your data</h2>
    <p>Signed in, open the menu under your email address at the top of Programming Guides and choose <strong>Delete account</strong>. This permanently removes your account and every dictionary in it.</p>`);
}

export function renderAbout(view) {
  queueMicrotask(() => mountShell(view));
  view.innerHTML = page('About', `
    <p>Computer science students still need to write code themselves, for assessments and to understand what they are building.</p>
    <p>Studybox keeps what you learn in one searchable place, so you rely less on language documentation and scattered notes.</p>
    <p>You write each entry in your own words and search it later by name or by what it does.</p>
    <h2>Where your work is kept</h2>
    <p>${accountsOn
    ? 'Without an account, your dictionaries are stored only in this browser, and clearing its data removes them. With an account, they are stored in an online database under your email address, and other users cannot see them.'
    : 'Your dictionaries are stored only in this browser. Clearing its data removes them, so export a copy of anything you want to keep.'}</p>
    <p>Files you add stay on your device and are never uploaded.</p>
    ${accountsOn ? '<p>You can delete your account and everything in it from the menu under your email address at the top of Programming Guides.</p>' : ''}
    <p>Read the <a href="#/privacy">privacy page</a> for the details.</p>
    <h2>How code runs</h2>
    <p>Python and SQL run through <a href="https://pyodide.org" target="_blank" rel="noopener">Pyodide</a>, R through <a href="https://docs.r-wasm.org/webr/latest/" target="_blank" rel="noopener">webR</a>, Java through <a href="https://teavm.org" target="_blank" rel="noopener">TeaVM</a> and C through <a href="https://yowasp.org" target="_blank" rel="noopener">YoWASP Clang</a>, all inside your browser. Your code is not sent to a server to run.</p>
    <h2>Who made it</h2>
    <div class="maker"><p>Created by Ethan Chin.</p>
      <a class="btn btn-secondary" href="https://www.linkedin.com/in/ethan-chin-4a8456398/" target="_blank" rel="noopener"><svg class="brand-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>LinkedIn</a>
      <a class="btn btn-secondary" href="${KOFI}" target="_blank" rel="noopener">${icon('cup')}Support on Ko-fi</a></div>
    <p>Studybox is free. Support on Ko-fi is optional and unlocks nothing.</p>
    ${accountsOn ? `<h2 id="feedback">Send feedback</h2>
    <p>Report a mistake or suggest an idea. No account is needed.</p>
    <form class="feedback stack" novalidate>
      <div class="field"><label for="fb-msg">Your message</label>
        <textarea class="input" id="fb-msg" name="message" rows="5" maxlength="2000" required></textarea></div>
      <div class="field"><label for="fb-contact">Email, if you would like a reply (optional)</label>
        <input class="input" id="fb-contact" name="contact" type="email" maxlength="200" autocomplete="email"></div>
      <div class="feedback-bar"><button class="btn btn-primary" type="submit">Send feedback</button><span class="hint" role="status"></span></div>
    </form>` : ''}`);
  const form = $('.feedback', view);
  if (!form) return;
  const status = $('[role=status]', form), btn = $('[type=submit]', form);
  form.onsubmit = async e => {
    e.preventDefault();
    const message = form.elements.message.value.trim(), contact = form.elements.contact.value.trim();
    if (!message) { status.textContent = 'Write a message first.'; return; }
    btn.disabled = true; status.textContent = 'Sending…';
    const { error } = await supa.from('feedback').insert({ message, contact, page: 'about' });
    btn.disabled = false;
    if (error) { status.textContent = /Too much/.test(error.message) ? error.message : 'It did not send. Check your connection and try again.'; return; }
    form.reset();
    status.textContent = 'Thank you, your feedback was sent.';
  };
}
