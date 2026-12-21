import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findColorPairs } from '../src/css.js';
import { extractCss, isCheckable } from '../src/sources.js';

test('knows which files to check', () => {
  for (const f of ['a.css', 'b.SCSS', 'c.html', 'd.vue', 'e.svelte', 'f.astro', 'g.less']) assert.ok(isCheckable(f), f);
  for (const f of ['a.js', 'README.md']) assert.ok(!isCheckable(f), f);
});

test('keeps line numbers for <style> blocks in markup', () => {
  const vue = `<template>
  <p class="x">hi</p>
</template>
<style scoped>
.x { color: #777; background: #fff; }
</style>`;
  assert.deepEqual(findColorPairs(extractCss('a.vue', vue)), [{ selector: '.x', line: 5, text: '#777', background: '#fff', large: false }]);
});

test('ignores // comments in SCSS', () => {
  const scss = `// .old { color: #777; background: #fff; }
.new { color: #000; background: #fff; }`;
  assert.deepEqual(findColorPairs(extractCss('a.scss', scss)).map((p) => p.selector), ['.new']);
});

test('reads Less files and their @variables', () => {
  const less = `// .old { color: #777; background: #fff; }
@brand: #1d4ed8;
@text: @brand;
@media (min-width: 600px) {
  .btn { color: @text; background: #fff; }
}`;
  assert.deepEqual(findColorPairs(extractCss('a.less', less)), [{ selector: '.btn', line: 5, text: '#1d4ed8', background: '#fff', large: false }]);
});

test('checks PostCSS .pcss and .postcss files as CSS', () => {
  for (const f of ['a.pcss', 'b.postcss']) assert.ok(isCheckable(f), f);
  assert.equal(extractCss('a.pcss', '.x { color: #000; }'), '.x { color: #000; }');
});
