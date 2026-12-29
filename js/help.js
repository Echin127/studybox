/* The Help popup. Any button with data-help="<tool>" opens that tool's own help. */
(() => {
  const HELP = {
    guides: ['Programming Guides', [['Make a guide', 'Press the plus tile, then choose a title, language and colour.'], ['Add entries', 'Press New entry. Each entry has a name, category, syntax, description, keywords and examples.'], ['Search', 'Search by name or by what you want to do, for example “append”.'], ['Run code', 'Python, R, SQL, Java and C run in your browser. Git runs in a practice terminal that changes nothing on your computer.']], 'Without an account, guides are saved only in this browser. Export Guide saves a backup file.'],
    curves: ['Curve Workshop', [['Plot', 'Choose a distribution, such as normal, binomial or Poisson, and move the sliders.'], ['Find a probability', 'Enter a question such as P(X ≤ 1.96). The area is calculated and shaded.'], ['Find a cut-off', 'Find the value with 95% below it, or the middle 95%.'], ['Correlation', 'Paint points or paste data to see r and the line of best fit.']], 'Nothing is saved.'],
    eda: ['EDA Tool', [['Load data', 'Upload a CSV file or try the sample.'], ['Check columns', 'See which are numbers, categories or text, and convert any read incorrectly.'], ['Clean', 'Find missing values, duplicate rows and outliers, and choose what to do with them.'], ['Plot', 'Histograms, boxplots, bar charts, scatter plots and a correlation heatmap.'], ['R code', 'Each step shows the matching R code, which you can edit and run.']], 'Your file stays in your browser and is not uploaded.'],
    joins: ['SQL Join Visualiser', [['Pick a join', 'INNER, LEFT, RIGHT or FULL.'], ['Read the result', 'Each row shows which rows matched, or why it contains NULL.'], ['Use your data', 'Edit any cell or paste two tables of your own.'], ['Write SQL', 'Run your own queries on the tables. Ctrl+Enter runs them.']], ''],
    cite: ['Citation Builder', [['Choose a style and type', 'IEEE or APA 7, then the kind of source.'], ['Fill in the details', 'Type them, or look them up from a DOI (the permanent identifier of a publication).'], ['Copy', 'Add references to your list, then copy it with italics kept.']], 'Check looked-up details against the source.'],
    uncertainty: ['Uncertainty Calculator', [['Choose a case', 'Several readings, one instrument reading, a sum, difference, product, quotient, power, or your own formula.'], ['Enter values', 'Give each value and its uncertainty. Leave the uncertainty blank if the value is exact.'], ['Read the result', 'Show working lists each step. Derivations explain where the rules come from.'], ['Save formulas', 'Name your own formula and press Save formula.']], 'Formulas are saved in this browser. Sign in on the home page to save them to your account.'],
  };
  const style = document.createElement('style');
  style.textContent = `.help-btn { font: inherit; padding: 6px 14px; background: transparent; color: inherit; border: 1px solid currentColor; cursor: pointer; }
.help-pop { width: min(560px, 92vw); max-height: 85vh; padding: 0; border: 1px solid var(--color-divider, #999); background: var(--color-bg, #fff); color: var(--color-text, #111); font: 15.5px/1.55 "Open Sans", system-ui, sans-serif; }
.help-pop::backdrop { background: rgb(0 0 0 / .45); }
.help-pop div { padding: 18px 22px 22px; }
.help-pop h2 { margin: 0 0 6px; font: 600 24px/1.2 system-ui, sans-serif; }
.help-pop dt { font-weight: 600; margin-top: 10px; }
.help-pop dd { margin: 0; }
.help-pop button { margin-top: 16px; }`;
  document.head.append(style);
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-help]');
    if (!b || !HELP[b.dataset.help]) return;
    const [title, points, note] = HELP[b.dataset.help];
    const d = document.createElement('dialog');
    d.className = 'help-pop';
    d.setAttribute('aria-label', title + ' help');
    d.innerHTML = `<div><h2>${title}</h2><dl>${points.map(([t, x]) => `<dt>${t}</dt><dd>${x}</dd>`).join('')}</dl>${note ? `<p>${note}</p>` : ''}<button type="button" class="help-btn" autofocus>Close</button></div>`;
    document.body.append(d);
    d.addEventListener('close', () => { d.remove(); b.focus(); });
    d.addEventListener('click', ev => { if (ev.target === d || ev.target.closest('button')) d.close(); });
    d.showModal();
  });
})();
