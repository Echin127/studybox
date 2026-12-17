/* Python runs here, and SQL through Python's built-in SQLite, off the page's main thread, so long code cannot freeze the
   site, can be stopped, and cannot reach the page or the sign-in details. */
const BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
let ready;
const progress = text => postMessage({ progress: text });

const boot = () => ready ??= (async () => {
  importScripts(BASE + 'pyodide.js');
  progress('Starting Python…');
  const py = await loadPyodide({ indexURL: BASE });
  progress('Loading numpy and pandas…');
  await py.loadPackage(['numpy', 'pandas']);
  py.runPython(`
import os, warnings
os.environ['MPLBACKEND'] = 'AGG'
warnings.filterwarnings('ignore', message='FigureCanvasAgg is non-interactive')
def _grab_figs():
    import sys
    if 'matplotlib.pyplot' not in sys.modules: return []
    import io, base64
    plt = sys.modules['matplotlib.pyplot']
    imgs = []
    for n in plt.get_fignums():
        buf = io.BytesIO()
        plt.figure(n).savefig(buf, format='png', dpi=110, bbox_inches='tight')
        imgs.append(base64.b64encode(buf.getvalue()).decode())
    plt.close('all')
    return imgs
`);
  py.FS.mkdirTree('/data');
  return py;
})();

/* ---- SQL: every run gets a new in-memory database, so nothing carries over. ---- */
let sqlReady;
const bootSql = () => sqlReady ??= (async () => {
  importScripts(BASE + 'pyodide.js');
  const py = await loadPyodide({ indexURL: BASE });
  await py.loadPackage('sqlite3');
  py.runPython(String.raw`
import json, sqlite3

def _statements(text):
    start = 0
    for i, ch in enumerate(text):
        if ch == ';' and sqlite3.complete_statement(text[start:i + 1]):
            yield text[start:i + 1]
            start = i + 1
    if text[start:].strip():
        yield text[start:]

def _cell(v):
    if v is None: return 'NULL'
    if isinstance(v, bytes): return f'<{len(v)} bytes>'
    return str(v).replace('\n', ' ')

def _table(cols, rows, more):
    body = [[_cell(v) for v in r] for r in rows]
    num = [any(r[i] is not None for r in rows) and all(r[i] is None or isinstance(r[i], (int, float)) for r in rows) for i in range(len(cols))]
    wide = [max([len(c)] + [len(r[i]) for r in body]) for i, c in enumerate(cols)]
    line = lambda r: '  '.join(v.rjust(w) if n else v.ljust(w) for v, w, n in zip(r, wide, num)).rstrip()
    foot = f'(first {len(rows)} rows shown)' if more else f'({len(rows)} {"row" if len(rows) == 1 else "rows"})'
    return '\n'.join([line(cols), '  '.join('-' * w for w in wide)] + [line(r) for r in body] + [foot])

def _sql(tables, setup, code):
    db = sqlite3.connect(':memory:', isolation_level=None)
    out, stage = [], 'tables'
    try:
        db.executescript(tables)
        db.execute('PRAGMA foreign_keys = ON')
        stage = 'setup'
        for s in _statements(setup): db.execute(s).fetchall()
        stage = 'code'
        for s in _statements(code):
            cur = db.execute(s)
            if cur.description:
                rows = cur.fetchmany(500)
                out.append(_table([c[0] for c in cur.description], rows, cur.fetchone() is not None))
            elif cur.rowcount >= 0:
                out.append(f'{cur.rowcount} {"row" if cur.rowcount == 1 else "rows"} changed')
        return json.dumps([out, None])
    except (sqlite3.Error, sqlite3.Warning) as e:
        return json.dumps([out, ('Setup did not finish: ' if stage == 'setup' else 'Error: ') + str(e)])
    finally:
        db.close()
`);
  progress('');
  return py;
})();
async function runSql(tables, setup, code) {
  const py = await bootSql(), fn = py.globals.get('_sql');
  let out, error;
  try { [out, error] = JSON.parse(fn(tables, setup, code)); } finally { fn.destroy(); }
  const blocks = out.length ? [{ type: 'stdout', text: out.join('\n\n') }] : [];
  if (error) blocks.push({ type: 'stderr', text: error });
  return { blocks, images: [], failed: !!error };
}

/* Python's traceback, without the frames that belong to Pyodide rather than the user's code. */
function tidyTraceback(text) {
  const out = [];
  let skip = false;
  for (const line of text.split('\n')) {
    if (/^\s+File "\/lib\//.test(line)) { skip = true; continue; }
    if (/^\s+File /.test(line)) skip = false;
    else if (skip && /^\s{4}/.test(line)) continue;
    else skip = false;
    out.push(line.replace('File "<exec>"', 'Your code'));
  }
  return out.join('\n');
}

async function run(code) {
  const py = await boot();
  try { await py.loadPackagesFromImports(code, { messageCallback: progress }); } catch { /* Python reports the real ImportError */ }
  progress('');
  const blocks = [];
  const push = type => s => {
    const last = blocks.at(-1);
    if (last?.type === type) last.text += '\n' + s; else blocks.push({ type, text: s });
  };
  py.setStdout({ batched: push('stdout') });
  py.setStderr({ batched: push('stderr') });
  let failed = false, images = [];
  try {
    const r = await py.runPythonAsync(code);
    if (r !== undefined && r !== null) { push('stdout')(r.toString()); r.destroy?.(); }
  } catch (e) {
    failed = true;
    push('stderr')(tidyTraceback(String(e.message || e).trimEnd()).split('\n').slice(-12).join('\n'));
  }
  try {
    const f = py.runPython('_grab_figs()');
    images = f.toJs(); f.destroy();
  } catch { /* no figures */ }
  return { blocks, images, failed };
}

onmessage = async ({ data: { id, cmd, code, files, tables, setup } }) => {
  try {
    let result = null;
    if (cmd === 'files') {
      const py = await boot();
      for (const f of files) py.FS.writeFile('/data/' + f.name, new Uint8Array(f.buf));
    } else result = cmd === 'sql' ? await runSql(tables, setup, code) : await run(code);
    postMessage({ id, result });
  } catch (e) { progress(''); postMessage({ id, error: String(e.message || e) }); }
};
