import { blend, contrastRatio, parseColor } from './contrast.js';

const COLOR_TOKEN = /color-mix\((?:[^()]|\([^()]*\))*\)|#[\da-f]{3,8}\b|(?:rgba?|hsla?|hwb|(?:ok)?(?:lch|lab))\(\s*from\s(?:[^()]|\([^()]*\))*\)|rgba?\([^)]*\)|hsla?\([^)]*\)|hwb\([^)]*\)|(?:ok)?(?:lch|lab)\([^)]*\)|color\([^)]*\)|\b[a-z]+\b/gi;

// Finds rules that set both a text color and a background color, and
// returns { selector, line, text, background } for each one. `shared` is CSS
// whose variables (design tokens kept in another file) count as defined first.
export function findColorPairs(css, shared = '') {
  // A rule right after /* x-contrast-ignore */ is skipped.
  const marked = css.replace(/\/\*\s*x-contrast-ignore\s*\*\/\s*/g, (c) => c.replace(/[^\n]/g, ' ') + '\u0000');
  // Every rule between /* x-contrast-ignore-start */ and /* x-contrast-ignore-end */
  // (or the end of the file) is skipped, e.g. a vendored or brand-colored section.
  const ignored = [];
  for (const m of marked.matchAll(/\/\*\s*x-contrast-ignore-start\s*\*\//g)) {
    const end = marked.slice(m.index).search(/\/\*\s*x-contrast-ignore-end\s*\*\//);
    ignored.push([m.index, end < 0 ? marked.length : m.index + end]);
  }
  const skip = (at) => ignored.some(([from, to]) => at >= from && at < to);
  let clean = marked.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const sharedClean = shared.replace(/\/\*[\s\S]*?\*\//g, '') + '\n';
  const defs = sharedClean + clean;
  // Variables redefined for a dark theme (@media (prefers-color-scheme: dark), .dark,
  // [data-theme="dark"]) are kept apart, so each theme is checked with its own values.
  const dark = darkRanges(defs);
  const inDark = (at) => dark.some(([from, to]) => at > from && at <= to);
  const vars = new Map();
  const darkOnly = new Map();
  for (const m of defs.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) (inDark(m.index) ? darkOnly : vars).set(m[1], m[2].trim());
  const darkVars = new Map([...vars, ...darkOnly]);
  // SCSS ($brand: #1d4ed8;) and Less (@brand: #1d4ed8;) variables, each with the last value set in the file.
  const scss = new Map();
  for (const m of defs.matchAll(/([$@][\w-]+)\s*:\s*([^;{}]+)/g)) scss.set(m[1], m[2].replace(/!default/i, '').trim());
  // Blank the declarations so they don't read as part of the next selector.
  clean = clean.replace(/[$@][\w-]+\s*:[^;{}]*;/g, (d) => d.replace(/[^\n]/g, ' '));
  const pairs = [];
  // Walk the blocks with a stack so a rule's own declarations count even when it
  // holds nested rules (SCSS, Less, CSS nesting) or sits inside @media.
  const stack = [];
  let last = 0;
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === '{') {
      const seg = clean.slice(last, i);
      const cut = seg.lastIndexOf(';') + 1;
      if (stack.length) stack.at(-1).body += seg.slice(0, cut);
      stack.push({ head: seg.slice(cut), at: last + cut, body: '' });
      last = i + 1;
    } else if (clean[i] === '}') {
      const block = stack.pop();
      if (block) {
        block.body += clean.slice(last, i);
        block.end = i;
        if (skip(block.at + block.head.length - block.head.trimStart().length)) {
          last = i + 1;
          continue;
        }
        if (inDark(sharedClean.length + i)) {
          const pair = readRule(block, clean, darkVars, scss, 'dark');
          if (pair) pairs.push(pair);
          last = i + 1;
          continue;
        }
        const pair = readRule(block, clean, vars, scss, 'light');
        if (pair) pairs.push(pair);
        // light-dark(a, b) and dark-theme variables give the dark scheme its own colors, so check it too.
        const night = pair && (pair.schemes || darkOnly.size) && readRule(block, clean, darkVars, scss, 'dark');
        if (night && (pair.schemes || night.text !== pair.text || night.background !== pair.background)) {
          pairs.push({ ...night, selector: `${night.selector} (dark)` });
        }
      }
      last = i + 1;
    }
  }
  // Inner rules close first; report in file order.
  return pairs.sort((a, b) => a.line - b.line);
}

function readRule({ head, at, body, end }, css, vars, scss, scheme) {
  let schemes = false;
  let text = null;
  let background = null;
  let size = null;
  let bold = false;
  let fill = null;
  let clipText = false;
  let bgCurrent = null;
  for (const decl of body.split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    let value = resolveVars(decl.slice(i + 1).replace(/!important/i, '').trim(), vars, scss);
    if (/light-dark\(/i.test(value) && /^(color|background(-color)?)$/.test(prop)) {
      schemes = true;
      value = pickScheme(value, scheme);
    }
    if (prop === 'color') text = firstColor(value);
    // Painted text color in WebKit and Blink (and Firefox), winning over color.
    else if (prop === '-webkit-text-fill-color') fill = /^currentcolor$/i.test(value) ? null : firstColor(value);
    // With background-clip: text the background paints the letters, it is not behind them.
    else if (/^(-webkit-)?background-clip$/.test(prop)) clipText = /\btext\b/i.test(value);
    // currentColor is the rule's color, which may be set after the background, so read it at the end.
    else if (/^background(-color)?$/.test(prop) && /\bcurrentcolor\b/i.test(value)) bgCurrent = { prop, value };
    else if (prop === 'background-color') { background = firstColor(value) ?? background; bgCurrent = null; }
    else if (prop === 'background') { background = backgroundColors(value) ?? background; bgCurrent = null; }
    else if (prop === 'font-size') size = toPx(value);
    else if (prop === 'font-weight') bold = isBold(value);
    else if (prop === 'font') {
      // font: [style] [weight] size[/line-height] family; the shorthand resets the weight.
      const words = value.split(/\s+/);
      const at = words.findIndex((w) => toPx(w.split('/')[0]) !== null);
      if (at >= 0) {
        size = toPx(words[at].split('/')[0]);
        bold = words.slice(0, at).some(isBold);
      }
    }
  }
  if (clipText) return null;
  // Like color-mix(in srgb, currentColor 10%, white), a tint of the text color.
  if (bgCurrent && text) {
    const value = bgCurrent.value.replace(/\bcurrentcolor\b/gi, text);
    background = (bgCurrent.prop === 'background' ? backgroundColors(value) : firstColor(value)) ?? background;
  }
  if (fill) text = fill;
  // Text over a gradient has to read on every stop, so check the stop it contrasts least with.
  if (text && Array.isArray(background)) background = worstStop(text, background);
  if (!text || !background || head.trimStart().startsWith('\u0000')) return null;
  const pair = {
    selector: head.replace('\u0000', '').trim().replace(/\s+/g, ' '),
    line: css.slice(0, at + head.length - head.trimStart().length).split('\n').length,
    text,
    background,
    large: size !== null && (size >= 24 || (size >= 18.66 && bold)),
  };
  if (schemes) Object.defineProperty(pair, 'schemes', { value: true });
  // The rule's last line, so a change anywhere in its block can be told apart.
  Object.defineProperty(pair, 'endLine', { value: css.slice(0, end).split('\n').length });
  return pair;
}

const DARK = /prefers-color-scheme\s*:\s*dark|\.dark\b|\[data-(?:theme|mode|color-scheme)\s*=\s*["']?dark\b/i;

// [open, close] offsets of the blocks whose selector or @media query is a dark theme.
function darkRanges(css) {
  const ranges = [];
  const open = [];
  let last = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') {
      open.push({ at: i, dark: DARK.test(css.slice(last, i).split(/[;}]/).pop()) });
      last = i + 1;
    } else if (css[i] === '}') {
      const block = open.pop();
      if (block?.dark) ranges.push([block.at, i]);
      last = i + 1;
    } else if (css[i] === ';') last = i + 1;
  }
  return ranges;
}

// Replaces each light-dark(a, b) with a (light) or b (dark).
function pickScheme(value, scheme) {
  for (let at; (at = value.search(/light-dark\(/i)) >= 0; ) {
    const open = at + 'light-dark('.length;
    let depth = 0;
    let comma = -1;
    let end = -1;
    for (let i = open; i < value.length && end < 0; i++) {
      if (value[i] === '(') depth++;
      else if (value[i] === ')') depth ? depth-- : (end = i);
      else if (value[i] === ',' && !depth && comma < 0) comma = i;
    }
    if (end < 0 || comma < 0) return value.slice(0, at);
    const chosen = scheme === 'dark' ? value.slice(comma + 1, end) : value.slice(open, comma);
    value = value.slice(0, at) + chosen.trim() + value.slice(end + 1);
  }
  return value;
}

// Replaces var(--name), var(--name, fallback), SCSS $name and Less @name with their values (a few levels deep).
function resolveVars(value, vars, scss) {
  for (let depth = 0; depth < 5 && /var\(|[$@]/.test(value); depth++) {
    value = value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (all, name, fallback) => vars.get(name) ?? fallback?.trim() ?? all);
    value = value.replace(/[$@][\w-]+/g, (name) => scss.get(name) ?? name);
  }
  return value;
}

const isBold = (value) => value === 'bold' || value === 'bolder' || Number(value) >= 700;

// Absolute-size keywords at the browsers' default 16px.
const KEYWORDS = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32, 'xxx-large': 48 };

// px, pt, rem/em and % (assuming 16px) font sizes, keywords, clamp() at its minimum
// (the smallest the text gets), and max()/min() of sizes; anything else is unknown.
function toPx(value) {
  value = value.toLowerCase().trim();
  if (value in KEYWORDS) return KEYWORDS[value];
  // calc() of absolute lengths, like calc(1rem + 8px) or calc(1.5 * 1rem); a
  // viewport or other unknown unit makes the size unknown.
  if (/^calc\(/.test(value)) return calcPx(value.slice(4));
  const clamp = value.match(/^clamp\(([^,]+),/);
  if (clamp) return toPx(clamp[1].trim());
  const fn = value.match(/^(max|min)\((.*)\)$/);
  if (fn) {
    // Flat argument lists only; a nested function like calc() is unknown.
    if (/[()]/.test(fn[2])) return null;
    const sizes = fn[2].split(',').map(toPx);
    const known = sizes.filter((n) => n !== null);
    // max() is never smaller than its largest known size (like max(24px, 5vw));
    // min() can only be read when every size is known.
    if (fn[1] === 'max') return known.length ? Math.max(...known) : null;
    return known.length === sizes.length ? Math.min(...known) : null;
  }
  const m = value.match(/^([\d.]+)(px|pt|r?em|%)$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (m[2] === '%') return (n * 16) / 100;
  return m[2] === 'px' ? n : m[2] === 'pt' ? (n * 4) / 3 : n * 16;
}

// Evaluates a calc() expression of lengths (px, pt, rem, em, %) and plain
// numbers with + - * / and parentheses. Returns px, or null when it can't.
function calcPx(expr) {
  const tokens = expr.match(/[\d.]+[a-z%]*|[-+*/()]/g);
  if (!tokens || tokens.join('') !== expr.replace(/\s+/g, '')) return null;
  let i = 0;
  // Each value is { n, len }: len says whether it is a length (in px) or a plain number.
  const atom = () => {
    const t = tokens[i++];
    if (t === '(') {
      const v = sum();
      return tokens[i++] === ')' ? v : null;
    }
    if (t === '-') {
      const v = atom();
      return v && { n: -v.n, len: v.len };
    }
    if (t === undefined || !/^[\d.]/.test(t)) return null;
    const m = t.match(/^([\d.]+)([a-z%]*)$/);
    if (!m[2]) return { n: Number(m[1]), len: false };
    const px = toPx(t);
    return px === null ? null : { n: px, len: true };
  };
  const product = () => {
    let v = atom();
    while (v && (tokens[i] === '*' || tokens[i] === '/')) {
      const op = tokens[i++];
      const w = atom();
      if (!w || (op === '*' && v.len && w.len) || (op === '/' && (w.len || w.n === 0))) return null;
      v = op === '*' ? { n: v.n * w.n, len: v.len || w.len } : { n: v.n / w.n, len: v.len };
    }
    return v;
  };
  const sum = () => {
    let v = product();
    while (v && (tokens[i] === '+' || tokens[i] === '-')) {
      const op = tokens[i++];
      const w = product();
      if (!w || w.len !== v.len) return null;
      v = { n: op === '+' ? v.n + w.n : v.n - w.n, len: v.len };
    }
    return v;
  };
  const v = sum();
  return v && v.len && i === tokens.length && Number.isFinite(v.n) ? v.n : null;
}

function colors(value) {
  const found = (value.replace(/url\([^)]*\)/gi, '').match(COLOR_TOKEN) ?? []).filter((t) => parseColor(t));
  return found.length ? found : null;
}

const firstColor = (value) => colors(value)?.[0] ?? null;
const backgroundColors = (value) => (/gradient\(/i.test(value) ? colors(value) : firstColor(value));

function worstStop(text, stops) {
  const WHITE = [255, 255, 255];
  const ratio = (stop) => {
    const bg = blend(parseColor(stop), WHITE);
    return contrastRatio(blend(parseColor(text), bg), bg);
  };
  return stops.reduce((worst, stop) => (ratio(stop) < ratio(worst) ? stop : worst));
}
