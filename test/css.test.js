import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findColorPairs } from '../src/css.js';

test('finds rules with both colors, with line numbers', () => {
  const css = `/* header */
.a { color: #777; background: #fff url(x.png); }
.b { color: #000; }

@media (min-width: 600px) {
  .c,
  .d { background-color: rgb(0, 0, 0) !important; color: white }
}`;
  assert.deepEqual(findColorPairs(css), [
    { selector: '.a', line: 2, text: '#777', background: '#fff', large: false },
    { selector: '.c, .d', line: 6, text: 'white', background: 'rgb(0, 0, 0)', large: false },
  ]);
});

test('ignores unknown variables, unknown names and commented-out rules', () => {
  const css = `.x { color: var(--fg); background: #fff; }
.y { color: currentcolor; background: #fff; }
/* .z { color: #777; background: #fff; } */`;
  assert.deepEqual(findColorPairs(css), []);
});

test('resolves CSS variables, fallbacks and nested variables', () => {
  const css = `:root { --brand: #1d4ed8; --fg: var(--brand); }
.a { color: var(--fg); background: #fff; }
.b { color: var(--missing, #777); background: white; }`;
  assert.deepEqual(findColorPairs(css).map((p) => [p.selector, p.text, p.background]), [
    ['.a', '#1d4ed8', '#fff'],
    ['.b', '#777', 'white'],
  ]);
});

test('reads large text from the font shorthand', () => {
  const css = `
.a { color: #777; background: #fff; font: bold 19px/1.4 system-ui, sans-serif; }
.b { color: #777; background: #fff; font: italic 1.5rem Georgia; }
.c { color: #777; background: #fff; font: 19px sans-serif; }
.d { color: #777; background: #fff; font-weight: 700; font: 19px sans-serif; }
.e { color: #777; background: #fff; font: 700 14px sans-serif; }`;
  assert.deepEqual(findColorPairs(css).map((p) => p.large), [true, true, false, false, false]);
});

test('detects large text', () => {
  const css = `.a { color: #000; background: #fff; font-size: 24px; }
.b { color: #000; background: #fff; font-size: 14pt; font-weight: bold; }
.c { color: #000; background: #fff; font-size: 1.25rem; font-weight: 700; }
.d { color: #000; background: #fff; font-size: 18px; font-weight: 700; }`;
  assert.deepEqual(findColorPairs(css).map((p) => p.large), [true, true, true, false]);
});

test('skips rules marked with x-contrast-ignore', () => {
  const css = `/* x-contrast-ignore */
.logo { color: #aaa; background: #fff; }
.text { color: #777; background: #fff; }`;
  assert.deepEqual(findColorPairs(css).map((p) => [p.selector, p.line]), [['.text', 3]]);
});

test('skips every rule between x-contrast-ignore-start and -end', () => {
  const css = `.a { color: #777; background: #fff; }
/* x-contrast-ignore-start */
.b { color: #aaa; background: #fff; }
@media (min-width: 40em) { .c { color: #bbb; background: #fff; } }
/* x-contrast-ignore-end */
.d { color: #888; background: #fff; }
/* x-contrast-ignore-start */
.e { color: #ccc; background: #fff; }`;
  assert.deepEqual(findColorPairs(css).map((p) => p.selector), ['.a', '.d']);
});

test('reads named colors, also in the background shorthand', () => {
  const css = `.n { color: navy; background: url(red.png) no-repeat center ivory; }`;
  assert.deepEqual(findColorPairs(css), [{ selector: '.n', line: 1, text: 'navy', background: 'ivory', large: false }]);
});

test('finds pairs written with space-separated rgb()', () => {
  const [pair] = findColorPairs('.a { color: rgb(255 255 255); background: rgb(29 78 216 / 90%); }');
  assert.equal(pair.text, 'rgb(255 255 255)');
  assert.equal(pair.background, 'rgb(29 78 216 / 90%)');
});

test('finds pairs written with oklch()', () => {
  const [pair] = findColorPairs('.a { color: oklch(98.5% 0 0); background: oklch(62.3% 0.214 259.815); }');
  assert.equal(pair.text, 'oklch(98.5% 0 0)');
  assert.equal(pair.background, 'oklch(62.3% 0.214 259.815)');
});

test('resolves SCSS variables defined in the same file', () => {
  const css = `$brand: #1d4ed8;\n$ink: $white !default;\n$white: #fff;\n.btn { color: $ink; background: $brand; }\n.muted { color: $missing; background: #fff; }`;
  const pairs = findColorPairs(css);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].text, '#fff');
  assert.equal(pairs[0].background, '#1d4ed8');
  assert.equal(pairs[0].line, 4);
});

test('reads hwb() in the background shorthand', () => {
  assert.deepEqual(findColorPairs('.a { color: #fff; background: hwb(220 10% 30%) url(x.png) no-repeat; }'), [
    { selector: '.a', line: 1, text: '#fff', background: 'hwb(220 10% 30%)', large: false },
  ]);
});

test('finds lab() and lch() colors in rules', () => {
  const pairs = findColorPairs('.a { color: lab(30% 20 -40); background: lch(95 5 90deg); }');
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].text, 'lab(30% 20 -40)');
  assert.equal(pairs[0].background, 'lch(95 5 90deg)');
});

test('reads a rule that holds nested rules', () => {
  const pairs = findColorPairs('.card {\n  color: #999;\n  background: #fff;\n  &:hover { color: #000; background: #eee; }\n}\n@media (min-width: 40em) { .x { color: #aaa; background: #fff; } }');
  assert.deepEqual(pairs.map((p) => [p.selector, p.line, p.text, p.background]), [
    ['.card', 1, '#999', '#fff'],
    ['&:hover', 4, '#000', '#eee'],
    ['.x', 6, '#aaa', '#fff'],
  ]);
});

test('checks text on a gradient against its worst stop', () => {
  const css = `.a { color: #fff; background: linear-gradient(to right, #1d4ed8, #93c5fd 60%, navy); }
.b { color: #000; background: #fff radial-gradient(circle, rgb(0 0 0 / 50%), white); }
.c { color: #000; background-color: #fff; background-image: linear-gradient(#000, #fff); }`;
  assert.deepEqual(findColorPairs(css).map((p) => [p.selector, p.background]), [
    ['.a', '#93c5fd'],
    ['.b', 'rgb(0 0 0 / 50%)'],
    ['.c', '#fff'],
  ]);
});

test('finds color-mix() colors, with variables inside', () => {
  const css = `:root { --blue: oklch(62.3% 0.214 259.815); }
.a { color: color-mix(in oklab, var(--blue) 50%, transparent); background: #fff; }`;
  assert.deepEqual(findColorPairs(css).map((p) => [p.text, p.background]), [
    ['color-mix(in oklab, oklch(62.3% 0.214 259.815) 50%, transparent)', '#fff'],
  ]);
});

test('checks both color schemes of light-dark()', () => {
  const css = `:root { --fg: light-dark(#333, rgb(200 200 200)); }
.a { color: var(--fg); background: light-dark(#fff, #111); }
.b { color: light-dark(#000, #fff); background: #777; }
.c { color: #000; background: #fff; }`;
  assert.deepEqual(findColorPairs(css).map((p) => [p.selector, p.text, p.background]), [
    ['.a', '#333', '#fff'],
    ['.a (dark)', 'rgb(200 200 200)', '#111'],
    ['.b', '#000', '#777'],
    ['.b (dark)', '#fff', '#777'],
    ['.c', '#000', '#fff'],
  ]);
});

test('finds color() colors in rules', () => {
  const pairs = findColorPairs('.a { color: color(display-p3 0.1 0.2 0.5); background: color(srgb 1 1 1); }');
  assert.deepEqual([pairs[0].text, pairs[0].background], ['color(display-p3 0.1 0.2 0.5)', 'color(srgb 1 1 1)']);
});

test('uses -webkit-text-fill-color as the text color', () => {
  const css = `.a { color: #000; -webkit-text-fill-color: #999; background: #fff; }
.b { color: #777; -webkit-text-fill-color: currentColor; background: #fff; }`;
  assert.deepEqual(findColorPairs(css).map((p) => [p.selector, p.text]), [['.a', '#999'], ['.b', '#777']]);
});

test('skips gradient text made with background-clip: text', () => {
  const css = `.title { background: linear-gradient(#f00, #00f); -webkit-background-clip: text; background-clip: text; color: transparent; }
.b { color: #777; background: #fff; background-clip: padding-box; }`;
  assert.deepEqual(findColorPairs(css).map((p) => p.selector), ['.b']);
});

test('checks variables redefined for a dark theme as their own pair', () => {
  const css = `:root { --fg: #333; --bg: #fff; }
@media (prefers-color-scheme: dark) { :root { --fg: #555; --bg: #111; } }
.a { color: var(--fg); background: var(--bg); }
.b { color: #000; background: #fff; }
[data-theme="dark"] .c { color: var(--fg); background: var(--bg); }`;
  assert.deepEqual(findColorPairs(css).map((p) => [p.selector, p.text, p.background]), [
    ['.a', '#333', '#fff'],
    ['.a (dark)', '#555', '#111'],
    ['.b', '#000', '#fff'],
    ['[data-theme="dark"] .c', '#555', '#111'],
  ]);
});

test('reads dark-theme variables from a shared tokens file', () => {
  const shared = `:root { --fg: #333; } .dark { --fg: #444; }`;
  assert.deepEqual(findColorPairs('.a { color: var(--fg); background: #fff; }', shared).map((p) => [p.selector, p.text]), [
    ['.a', '#333'],
    ['.a (dark)', '#444'],
  ]);
});

test('reads SCSS rgba($color, alpha)', () => {
  const [pair] = findColorPairs('$ink: #111827;\n.a { color: rgba($ink, .6); background: #fff; }');
  assert.equal(pair.text, 'rgba(#111827, .6)');
});

test('reads keyword and clamp() font sizes as large text', () => {
  const css = `
.a { color: #777; background: #fff; font-size: x-large; }
.b { color: #777; background: #fff; font-size: large; font-weight: bold; }
.c { color: #777; background: #fff; font-size: clamp(1.5rem, 1rem + 2vw, 3rem); }
.d { color: #777; background: #fff; font-size: clamp(1rem, 4vw, 3rem); }
.e { color: #777; background: #fff; font: bold XX-Large serif; }`;
  assert.deepEqual(findColorPairs(css).map((p) => p.large), [true, false, true, false, true]);
});

test('reads max() and min() font sizes for large text', () => {
  const css = `
.a { color: #777; background: #fff; font-size: max(24px, 5vw); }
.b { color: #777; background: #fff; font-size: max(1rem, 4vw); }
.c { color: #777; background: #fff; font-size: min(2rem, 30px); }
.d { color: #777; background: #fff; font-size: min(2rem, 5vw); }
.e { color: #777; background: #fff; font-size: max(1rem, calc(1rem + 2vw)); }`;
  assert.deepEqual(findColorPairs(css).map((p) => p.large), [true, false, true, false, false]);
});

test('reads percentage font sizes at 16px for large text', () => {
  const css = `
.a { color: #777; background: #fff; font-size: 150%; }
.b { color: #777; background: #fff; font-size: 120%; font-weight: 700; }
.c { color: #777; background: #fff; font-size: 110%; font-weight: bold; }
.d { color: #777; background: #fff; font: italic bold 125%/1.2 serif; }`;
  assert.deepEqual(findColorPairs(css).map((p) => p.large), [true, true, false, true]);
});

test('reads currentColor in a background as the rule\'s color', () => {
  const css = `.tag { background: color-mix(in srgb, currentColor 10%, white); color: #1d4ed8; }
.same { color: #333; background-color: currentColor; }
.grad { color: navy; background: linear-gradient(white, currentcolor); }
.none { background: currentColor; }`;
  assert.deepEqual(findColorPairs(css), [
    { selector: '.tag', line: 1, text: '#1d4ed8', background: 'color-mix(in srgb, #1d4ed8 10%, white)', large: false },
    { selector: '.same', line: 2, text: '#333', background: '#333', large: false },
    { selector: '.grad', line: 3, text: 'navy', background: 'navy', large: false },
  ]);
});

test('reads relative colors built from a variable', () => {
  const [pair] = findColorPairs(':root { --brand: #1d4ed8; }\n.badge { color: #fff; background: oklch(from var(--brand) l c h / 0.5); }');
  assert.equal(pair.background, 'oklch(from #1d4ed8 l c h / 0.5)');
  // Inside a gradient, the nested rgb() stays one stop and is the one checked (it reads worse than white).
  const [grad] = findColorPairs('.g { color: #000; background: linear-gradient(rgb(from rgb(0 0 0) r g b / 10%), white); }');
  assert.equal(grad.background, 'rgb(from rgb(0 0 0) r g b / 10%)');
});

test('reads calc() font sizes made of absolute lengths for large text', () => {
  const css = `
.a { color: #777; background: #fff; font-size: calc(1rem + 8px); }
.b { color: #777; background: #fff; font-size: calc(1.5 * 1rem); }
.c { color: #777; background: #fff; font-size: calc((16px + 4px) * 1.2); }
.d { color: #777; background: #fff; font-size: calc(1rem + 2vw); }
.e { color: #777; background: #fff; font-size: calc(2rem - 10px); }
.f { color: #777; background: #fff; font-size: calc(36px / 2); font-weight: 700; }
.g { color: #777; background: #fff; font-size: calc(1rem * 1rem); }`;
  assert.deepEqual(findColorPairs(css).map((p) => p.large), [true, true, true, false, false, false, false]);
});
