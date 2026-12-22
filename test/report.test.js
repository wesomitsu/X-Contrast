import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatReport } from '../src/report.js';

const pair = (i, pass) => ({
  file: 'src/app.css', line: i, selector: `.item-${i}`, text: '#777', background: '#fff',
  ratio: pass ? 4.6 : 4.4, pass, suggestion: pass ? null : '#767676',
});

test('a short report is the same with or without maxLength', () => {
  const results = [pair(1, true), pair(2, false)];
  assert.equal(formatReport(results, 'AA', { maxLength: 65000 }), formatReport(results, 'AA'));
});

test('a long report keeps failing rows first and says how many were left out', () => {
  const results = Array.from({ length: 2000 }, (_, i) => pair(i + 1, i % 100 !== 99));
  const full = formatReport(results, 'AA');
  assert.ok(full.length > 65000);
  const short = formatReport(results, 'AA', { maxLength: 65000 });
  assert.ok(short.length <= 65000);
  assert.match(short, /^### X-Contrast: 20 of 2000 color pairs fail WCAG AA/);
  const rows = short.split('\n').filter((l) => l.startsWith('| ✅') || l.startsWith('| ❌'));
  assert.ok(rows.slice(0, 20).every((l) => l.startsWith('| ❌')));
  assert.ok(rows.slice(20).every((l) => l.startsWith('| ✅')));
  assert.match(short, new RegExp(`\\n\\n${2000 - rows.length} more rows left out to fit in a comment; the job summary has them all\\.$`));
});
