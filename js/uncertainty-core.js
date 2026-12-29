/* Parsing, differentiating and propagating. No page code here, and no eval. */
export const FUNCS = ['sqrt', 'exp', 'ln', 'log10', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'abs'];
export const CONSTS = { pi: Math.PI, e: Math.E };

const num = v => ({ t: 'num', v });
const bin = (t, a, b) => ({ t, a, b });
const fn = (f, a) => ({ t: 'fn', f, a });

export function parse(text) {
  const s = String(text).replace(/\*\*/g, '^').replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi');
  const tok = s.match(/\s*(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|[\p{L}_][\p{L}\p{N}_]*|\S)/giu)?.map(x => x.trim()) || [];
  let i = 0;
  const bad = m => { throw new Error(m); };
  const peek = () => tok[i];
  const sum = () => { let a = product(); while (peek() === '+' || peek() === '-') { const o = tok[i++]; a = bin(o, a, product()); } return a; };
  /* Writing two things side by side, as in 2x or 3(a+b), multiplies them. */
  const product = () => {
    let a = signed();
    for (;;) {
      if (peek() === '*' || peek() === '/') { const o = tok[i++]; a = bin(o, a, signed()); }
      else if (peek() !== undefined && /^[\p{L}\p{N}_.(]/u.test(peek())) a = bin('*', a, power());
      else return a;
    }
  };
  const signed = () => peek() === '-' ? (i++, { t: 'neg', a: signed() }) : peek() === '+' ? (i++, signed()) : power();
  const power = () => { const a = atom(); return peek() === '^' ? (i++, bin('^', a, signed())) : a; };
  const atom = () => {
    const x = tok[i++];
    if (x === undefined) bad('The formula ends too soon.');
    if (x === '(') { const a = sum(); if (tok[i++] !== ')') bad('A bracket is not closed.'); return a; }
    if (/^(\d|\.\d)/.test(x)) return num(Number(x));
    if (/^[\p{L}_]/u.test(x)) {
      if (FUNCS.includes(x)) { if (peek() !== '(') bad(`Put brackets after ${x}.`); return fn(x, atom()); }
      return { t: 'var', n: x };
    }
    return bad(`I cannot read "${x}".`);
  };
  if (!tok.length) bad('Type a formula.');
  const tree = sum();
  if (i < tok.length) bad(`I cannot read "${tok[i]}" there.`);
  return tree;
}

export function variables(node, out = []) {
  if (node.t === 'var') { if (!(node.n in CONSTS) && !out.includes(node.n)) out.push(node.n); }
  else { if (node.a) variables(node.a, out); if (node.b) variables(node.b, out); }
  return out;
}

export function evaluate(n, at) {
  switch (n.t) {
    case 'num': return n.v;
    case 'var': return n.n in CONSTS ? CONSTS[n.n] : at[n.n];
    case 'neg': return -evaluate(n.a, at);
    case '+': return evaluate(n.a, at) + evaluate(n.b, at);
    case '-': return evaluate(n.a, at) - evaluate(n.b, at);
    case '*': return evaluate(n.a, at) * evaluate(n.b, at);
    case '/': return evaluate(n.a, at) / evaluate(n.b, at);
    case '^': return evaluate(n.a, at) ** evaluate(n.b, at);
    default: {
      const x = evaluate(n.a, at);
      return n.f === 'ln' ? Math.log(x) : Math[n.f](x);
    }
  }
}

/* ---- tidy building blocks, so derivatives stay readable ---- */
const is = (n, v) => n.t === 'num' && n.v === v;
const neg = a => is(a, 0) ? a : a.t === 'neg' ? a.a : a.t === 'num' ? num(-a.v) : { t: 'neg', a };
const add = (a, b) => is(a, 0) ? b : is(b, 0) ? a : b.t === 'neg' ? bin('-', a, b.a) : bin('+', a, b);
const sub = (a, b) => is(b, 0) ? a : is(a, 0) ? neg(b) : bin('-', a, b);
const mul = (a, b) => {
  if (is(a, 0) || is(b, 0)) return num(0);
  if (is(a, 1)) return b;
  if (is(b, 1)) return a;
  if (a.t === 'neg') return neg(mul(a.a, b));
  if (b.t === 'neg') return neg(mul(a, b.a));
  if (b.t === 'num' && a.t !== 'num') return mul(b, a);
  if (a.t === '/') return div(mul(a.a, b), a.b);
  if (b.t === '/') return div(mul(a, b.a), b.b);
  if (a.t === 'num' && b.t === 'num') return num(a.v * b.v);
  return bin('*', a, b);
};
const div = (a, b) => is(a, 0) ? a : is(b, 1) ? a : a.t === 'neg' ? neg(div(a.a, b)) : a.t === '/' ? div(a.a, mul(a.b, b)) : bin('/', a, b);
const pow = (a, b) => is(b, 0) ? num(1) : is(b, 1) ? a : bin('^', a, b);
const has = (n, v) => variables(n).includes(v);

/* A formula made only of products, quotients and whole powers (such as m / (pi r^2 h))
   has a much neater derivative than the general rules give. Returns null otherwise. */
function factors(n, p = 1, out = { k: 1, of: new Map() }) {
  if (n.t === 'num') { out.k *= n.v ** p; return out; }
  if (n.t === 'var') { out.of.set(n.n, (out.of.get(n.n) || 0) + p); return out; }
  if (n.t === 'neg') { if (!Number.isInteger(p)) return null; out.k *= (-1) ** p; return factors(n.a, p, out); }
  if (n.t === '*' || n.t === '/') return factors(n.a, p, out) && factors(n.b, n.t === '*' ? p : -p, out);
  if (n.t === '^' && n.b.t === 'num' && Number.isInteger(n.b.v)) return factors(n.a, p * n.b.v, out);
  return null;
}
function monomial(n, v) {
  const f = factors(n);
  if (!f || !f.of.get(v)) return null;
  const k = f.k * f.of.get(v);
  f.of.set(v, f.of.get(v) - 1);
  const side = sign => [...f.of].filter(([, p]) => p * sign > 0).sort(([a], [b]) => (b in CONSTS) - (a in CONSTS))
    .reduce((acc, [name, p]) => mul(acc, pow({ t: 'var', n: name }, num(p * sign))), num(1));
  const top = mul(num(Math.abs(k)), side(1)), out = div(top, side(-1));
  return k < 0 ? neg(out) : out;
}

/* The partial derivative of the tree with respect to v. */
export function derive(n, v) {
  return monomial(n, v) || rules(n, v);
}
function rules(n, v) {
  if (!has(n, v)) return num(0);
  const { a, b } = n, d = x => derive(x, v);
  switch (n.t) {
    case 'var': return num(1);
    case 'neg': return neg(d(a));
    case '+': return add(d(a), d(b));
    case '-': return sub(d(a), d(b));
    case '*': return add(mul(d(a), b), mul(a, d(b)));
    case '/':
      if (!has(b, v)) return div(d(a), b);
      if (!has(a, v)) return b.t === '^' && !has(b.b, v)
        ? neg(div(mul(mul(a, b.b), d(b.a)), pow(b.a, add1(b.b))))
        : neg(div(mul(a, d(b)), pow(b, num(2))));
      return div(sub(mul(d(a), b), mul(a, d(b))), pow(b, num(2)));
    case '^':
      if (!has(b, v)) return mul(mul(b, pow(a, b.t === 'num' ? num(b.v - 1) : sub(b, num(1)))), d(a));
      if (!has(a, v)) return mul(mul(n, a.t === 'var' && a.n === 'e' ? num(1) : fn('ln', a)), d(b));
      return mul(n, add(mul(d(b), fn('ln', a)), div(mul(b, d(a)), a)));
    default: {
      const inner = d(a), two = num(2);
      switch (n.f) {
        case 'sqrt': return div(inner, mul(two, n));
        case 'exp': return mul(n, inner);
        case 'ln': return div(inner, a);
        case 'log10': return div(inner, mul(a, fn('ln', num(10))));
        case 'sin': return mul(fn('cos', a), inner);
        case 'cos': return neg(mul(fn('sin', a), inner));
        case 'tan': return div(inner, pow(fn('cos', a), two));
        case 'asin': return div(inner, fn('sqrt', sub(num(1), pow(a, two))));
        case 'acos': return neg(div(inner, fn('sqrt', sub(num(1), pow(a, two)))));
        case 'atan': return div(inner, add(num(1), pow(a, two)));
        default: return mul(div(a, n), inner);        // abs
      }
    }
  }
}
function add1(n) { return n.t === 'num' ? num(n.v + 1) : add(n, num(1)); }

/* ---- LaTeX ---- */
const LEVEL = { '+': 1, '-': 1, neg: 2, '*': 3, '/': 4, '^': 5 };
const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'theta', 'lambda', 'mu', 'rho', 'sigma', 'tau', 'phi', 'omega'];
export function symbol(name) {
  const [head, ...rest] = name.split('_');
  const one = s => GREEK.includes(s) ? '\\' + s : s === 'pi' ? '\\pi' : s.length > 1 ? `\\mathrm{${s}}` : s;
  return one(head) + (rest.length ? `_{\\mathrm{${rest.join('\\,')}}}` : '');
}
export function tex(n, at = null) {
  const wrap = (x, min) => (LEVEL[x.t] ?? 9) < min || (at && x.t === 'var' && at[x.n] < 0) ? `\\left(${tex(x, at)}\\right)` : tex(x, at);
  switch (n.t) {
    case 'num': return fmt(n.v);
    case 'var': return n.n === 'pi' ? '\\pi' : n.n === 'e' ? 'e' : at ? fmt(at[n.n]) : symbol(n.n);
    case 'neg': return '-' + wrap(n.a, 3);
    case '+': return `${tex(n.a, at)} + ${wrap(n.b, 2)}`;
    case '-': return `${tex(n.a, at)} - ${wrap(n.b, 2)}`;
    case '*': {
      const l = wrap(n.a, 3), r = wrap(n.b, 3), digits = at ? true : /^[\d.]/.test(r);
      return `${l}${digits ? ' \\times ' : ' \\, '}${r}`;
    }
    case '/': return `\\dfrac{${tex(n.a, at)}}{${tex(n.b, at)}}`;
    case '^': return `{${wrap(n.a, 6)}}^{${tex(n.b, at)}}`;
    default:
      if (n.f === 'sqrt') return `\\sqrt{${tex(n.a, at)}}`;
      if (n.f === 'abs') return `\\left\\lvert ${tex(n.a, at)}\\right\\rvert`;
      if (n.f === 'exp') return `e^{${tex(n.a, at)}}`;
      return `${{ ln: '\\ln', log10: '\\log_{10}', sin: '\\sin', cos: '\\cos', tan: '\\tan', asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan' }[n.f]}\\left(${tex(n.a, at)}\\right)`;
  }
}
/* A number to six significant figures, for showing in working. */
export function fmt(v) {
  if (!Number.isFinite(v)) return '\\text{undefined}';
  if (v === 0) return '0';
  const s = Number(v.toPrecision(6)), a = Math.abs(s);
  if (a >= 1e-4 && a < 1e7) return String(s);
  const [m, x] = s.toExponential().split('e');
  return `${m} \\times 10^{${Number(x)}}`;
}

/* ---- the calculation ---- */
export function propagate(tree, values, errors, method = 'quad') {
  const y = evaluate(tree, values);
  const terms = variables(tree).map(name => {
    const partial = derive(tree, name), slope = evaluate(partial, values), u = errors[name] || 0;
    return { name, partial, slope, u, term: u ? Math.abs(slope * u) : 0 };
  });
  const total = method === 'quad' ? Math.sqrt(terms.reduce((s, t) => s + t.term ** 2, 0)) : terms.reduce((s, t) => s + t.term, 0);
  for (const t of terms) t.share = total ? (method === 'quad' ? (t.term / total) ** 2 : t.term / total) : 0;
  return { y, u: total, terms };
}

/* Uncertainty to `sf` significant figures, value to the same decimal place. sf = 0 keeps six figures. */
export function round(y, u, sf) {
  const plain = v => Number.isFinite(v) ? String(Number(v.toPrecision(6))) : 'undefined';
  if (!sf || !u || !Number.isFinite(u) || !Number.isFinite(y)) return { y: plain(y), u: plain(u), exp: 0 };
  const lead = x => Number(x.toExponential(sf - 1).split('e')[1]);     // power of ten after rounding
  const size = y ? Math.floor(Math.log10(Math.abs(y))) : 0;
  const exp = Math.max(size, lead(u)), sci = exp >= 5 || exp <= -4 ? exp : 0;
  const scale = 10 ** sci, places = sf - 1 - lead(u / scale);
  const put = v => places >= 0 ? v.toFixed(Math.min(places, 20)) : String(Math.round(v / 10 ** -places) * 10 ** -places);
  return { y: put(y / scale), u: put(u / scale), exp: sci };
}

export function readings(list) {
  const n = list.length, mean = list.reduce((a, b) => a + b, 0) / n;
  const ss = list.reduce((a, b) => a + (b - mean) ** 2, 0), s = n > 1 ? Math.sqrt(ss / (n - 1)) : 0;
  return { n, mean, ss, s, uA: n > 1 ? s / Math.sqrt(n) : 0 };
}
/* step: the smallest digit (digital) or division (analogue). Either way the value lies within half a step. */
export function resolution(step, shape) {
  const a = step / 2;
  return { a, u: a / Math.sqrt(shape === 'triangular' ? 6 : 3) };
}
