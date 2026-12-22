import { blend, contrastRatio, parseColor, THRESHOLDS } from './contrast.js';

const WHITE = [255, 255, 255];

export function checkPairs(pairs, level = 'AA') {
  return pairs.map((p) => {
    // A see-through background is assumed to sit on white; see-through text is
    // painted over the background before measuring.
    const bg = blend(parseColor(p.background), WHITE);
    const ratio = contrastRatio(blend(parseColor(p.text), bg), bg);
    const min = THRESHOLDS[level][p.large ? 'large' : 'normal'];
    const pass = ratio >= min;
    return { ...p, ratio, pass, suggestion: pass ? null : suggest(blend(parseColor(p.text), bg), bg, min) };
  });
}

const toHex = (rgb) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');

// Closest text color (same hue, scaled towards black or white) that reaches min.
export function suggest(text, bg, min) {
  let best = null;
  for (const toward of [0, 255]) {
    for (let step = 1; step <= 100; step++) {
      const candidate = text.map((c) => Math.round(c + (toward - c) * (step / 100)));
      if (contrastRatio(candidate, bg) >= min) {
        if (!best || step < best.step) best = { step, color: toHex(candidate) };
        break;
      }
    }
  }
  return best?.color ?? null;
}

// GitHub refuses comments longer than 65536 characters; leave room for the marker.
export const COMMENT_LIMIT = 65000;

// results: [{ file, line, selector, text, background, ratio, pass }]
// With maxLength, a report that would be longer lists failing pairs first and
// leaves out the rows that don't fit, saying how many and where to find them.
export function formatReport(results, level, { maxLength = Infinity } = {}) {
  const failing = results.filter((r) => !r.pass);
  if (results.length === 0) return '### X-Contrast\nNo text/background color pairs found in the changed CSS.';
  const head = failing.length
    ? `### X-Contrast: ${failing.length} of ${results.length} color pairs fail WCAG ${level}`
    : `### X-Contrast: all ${results.length} color pairs pass WCAG ${level}`;
  const row = (r) =>
    `| ${r.pass ? '✅' : '❌'} | \`${r.file}:${r.line}\` | \`${r.selector.replace(/\|/g, '\\|')}\` | \`${r.text}\` on \`${r.background}\` | ${r.ratio.toFixed(2)}:1${r.large ? ' (large text)' : ''} | ${r.suggestion ? `\`${r.suggestion}\`` : ''} |`;
  const top = [head, '', '| | Where | Selector | Colors | Ratio | Try |', '|---|---|---|---|---|---|'];
  const full = [...top, ...results.map(row)].join('\n');
  if (full.length <= maxLength) return full;
  const ordered = [...failing, ...results.filter((r) => r.pass)];
  const note = (n) => `\n\n${n} more ${n === 1 ? 'row' : 'rows'} left out to fit in a comment; the job summary has them all.`;
  let text = top.join('\n');
  let shown = 0;
  for (const r of ordered) {
    const next = `${text}\n${row(r)}`;
    if (next.length + note(ordered.length - shown - 1).length > maxLength) break;
    text = next;
    shown++;
  }
  return text + note(ordered.length - shown);
}
