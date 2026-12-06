import { parseColor } from './contrast.js';

const COLOR_TOKEN = /#[\da-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|hwb\([^)]*\)|(?:ok)?(?:lch|lab)\([^)]*\)|\b[a-z]+\b/gi;

// Finds rules that set both a text color and a background color, and
// returns { selector, line, text, background } for each one.
export function findColorPairs(css) {
  // A rule right after /* x-contrast-ignore */ is skipped.
  const marked = css.replace(/\/\*\s*x-contrast-ignore\s*\*\/\s*/g, (c) => c.replace(/[^\n]/g, ' ') + '\u0000');
  let clean = marked.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const vars = new Map();
  for (const m of clean.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) vars.set(m[1], m[2].trim());
  // SCSS ($brand: #1d4ed8;) and Less (@brand: #1d4ed8;) variables, each with the last value set in the file.
  const scss = new Map();
  for (const m of clean.matchAll(/([$@][\w-]+)\s*:\s*([^;{}]+)/g)) scss.set(m[1], m[2].replace(/!default/i, '').trim());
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
        const pair = readRule(block, clean, vars, scss);
        if (pair) pairs.push(pair);
      }
      last = i + 1;
    }
  }
  // Inner rules close first; report in file order.
  return pairs.sort((a, b) => a.line - b.line);
}

function readRule({ head, at, body }, css, vars, scss) {
  let text = null;
  let background = null;
  let size = null;
  let bold = false;
  for (const decl of body.split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const value = resolveVars(decl.slice(i + 1).replace(/!important/i, '').trim(), vars, scss);
    if (prop === 'color') text = firstColor(value);
    else if (prop === 'background-color' || prop === 'background') background = firstColor(value) ?? background;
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
  if (!text || !background || head.trimStart().startsWith('\u0000')) return null;
  return {
    selector: head.replace('\u0000', '').trim().replace(/\s+/g, ' '),
    line: css.slice(0, at + head.length - head.trimStart().length).split('\n').length,
    text,
    background,
    large: size !== null && (size >= 24 || (size >= 18.66 && bold)),
  };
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

// px, pt and rem/em (assuming 16px) font sizes; anything else is unknown.
function toPx(value) {
  const m = value.match(/^([\d.]+)(px|pt|r?em)$/);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === 'px' ? n : m[2] === 'pt' ? (n * 4) / 3 : n * 16;
}

function firstColor(value) {
  for (const token of value.replace(/url\([^)]*\)/gi, '').match(COLOR_TOKEN) ?? []) {
    if (parseColor(token)) return token;
  }
  return null;
}
