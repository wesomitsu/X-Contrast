import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blend, contrastRatio, parseColor } from '../src/contrast.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} != ${b}`);

test('parses supported formats', () => {
  assert.deepEqual(parseColor('#fff'), [255, 255, 255]);
  assert.deepEqual(parseColor('#1E293B'), [30, 41, 59]);
  assert.deepEqual(parseColor('rgb(1, 2, 3)'), [1, 2, 3]);
  assert.deepEqual(parseColor('hsl(0, 100%, 50%)'), [255, 0, 0]);
  assert.deepEqual(parseColor('Black'), [0, 0, 0]);
  assert.deepEqual(parseColor('rebeccapurple'), [102, 51, 153]);
  assert.deepEqual(parseColor('LightGoldenrodYellow'), [250, 250, 210]);
});

test('returns null for anything else', () => {
  for (const v of ['toString', 'currentcolor', 'var(--x)', '#12', 'rgb(300,0,0)', 'rgba(0,0,0,2)', '']) assert.equal(parseColor(v), null, v);
});

test('known ratios', () => {
  close(contrastRatio(parseColor('#000'), parseColor('#fff')), 21);
  close(contrastRatio(parseColor('#767676'), parseColor('#fff')), 4.54);
  close(contrastRatio(parseColor('#fff'), parseColor('#fff')), 1);
});

test('parses transparency', () => {
  assert.deepEqual(parseColor('#00000080'), [0, 0, 0, 128 / 255]);
  assert.deepEqual(parseColor('#0008'), [0, 0, 0, 136 / 255]);
  assert.deepEqual(parseColor('rgba(10, 20, 30, 0.5)'), [10, 20, 30, 0.5]);
  assert.deepEqual(parseColor('rgba(10, 20, 30, 1)'), [10, 20, 30]);
  assert.deepEqual(parseColor('hsla(0, 100%, 50%, 50%)'), [255, 0, 0, 0.5]);
  assert.deepEqual(parseColor('transparent'), [0, 0, 0, 0]);
});

test('blends over a background', () => {
  assert.deepEqual(blend([0, 0, 0, 0.5], [255, 255, 255]), [128, 128, 128]);
  assert.deepEqual(blend([1, 2, 3], [9, 9, 9]), [1, 2, 3]);
});

test('parses space-separated rgb() and hsl()', () => {
  assert.deepEqual(parseColor('rgb(29 78 216)'), [29, 78, 216]);
  assert.deepEqual(parseColor('rgb(0 0 0 / 50%)'), [0, 0, 0, 0.5]);
  assert.deepEqual(parseColor('rgba(10 20 30 / 0.25)'), [10, 20, 30, 0.25]);
  assert.deepEqual(parseColor('hsl(0deg 100% 50%)'), [255, 0, 0]);
  assert.deepEqual(parseColor('hsl(0 100% 50% / 1)'), [255, 0, 0]);
  for (const v of ['rgb(1 2)', 'rgb(1 2 3 4)', 'rgb(300 0 0)', 'rgb(0 0 0 / 2)']) assert.equal(parseColor(v), null, v);
});

test('parses lab() and lch()', () => {
  assert.deepEqual(parseColor('lab(100 0 0)'), [255, 255, 255]);
  assert.deepEqual(parseColor('lab(50% 0 0)'), [119, 119, 119]);
  assert.deepEqual(parseColor('lab(54.29 80.8 69.89)'), [255, 0, 0]);
  assert.deepEqual(parseColor('LAB(54.29% 64.64% 55.91%)'), [255, 0, 0]);
  assert.deepEqual(parseColor('lch(32.39 61.24 308.86deg)'), [102, 51, 153]); // rebeccapurple
  assert.deepEqual(parseColor('lab(50 0 0 / 0.5)'), [119, 119, 119, 0.5]);
  assert.equal(parseColor('lab(101 0 0)'), null);
  assert.equal(parseColor('lch(50 10 10%)'), null);
});

test('parses oklch() and oklab()', () => {
  assert.deepEqual(parseColor('oklch(1 0 0)'), [255, 255, 255]);
  assert.deepEqual(parseColor('oklch(0% 0 0)'), [0, 0, 0]);
  assert.deepEqual(parseColor('oklab(0.627955 0.224863 0.125846)'), [255, 0, 0]);
  assert.deepEqual(parseColor('OKLCH(62.8% 0.2577 29.23deg)'), [255, 0, 0]);
  assert.deepEqual(parseColor('oklch(62.3% 0.214 259.815)'), [43, 127, 255]); // Tailwind v4 blue-500, #2b7fff
  assert.deepEqual(parseColor('oklch(0.5 0.1 120 / 50%)'), [92, 107, 33, 0.5]);
  assert.equal(parseColor('oklch(1.5 0 0)'), null);
  // A missing component ("none") counts as 0, as browsers do.
  assert.deepEqual(parseColor('oklch(1 0 none)'), [255, 255, 255]);
  assert.deepEqual(parseColor('hsl(none 0% 50%)'), parseColor('hsl(0 0% 50%)'));
  assert.deepEqual(parseColor('rgb(255 none 0 / none)'), [255, 0, 0, 0]);
  assert.equal(parseColor('none'), null);
  assert.equal(parseColor('oklch(0.5 0.1 20%)'), null);
});

test('parses hwb()', () => {
  assert.deepEqual(parseColor('hwb(0 0% 0%)'), [255, 0, 0]);
  assert.deepEqual(parseColor('hwb(120deg 0% 50%)'), [0, 128, 0]);
  assert.deepEqual(parseColor('hwb(240 20% 20%)'), [51, 51, 204]);
  assert.deepEqual(parseColor('hwb(0 60% 60%)'), [128, 128, 128]);
  assert.deepEqual(parseColor('hwb(0 100% 0% / 50%)'), [255, 255, 255, 0.5]);
  for (const v of ['hwb(0 0 0)', 'hwb(0 120% 0%)', 'hwb(0, 0%, 0%)']) assert.equal(parseColor(v), null, v);
});

test('parses color-mix() in srgb and oklab', () => {
  assert.deepEqual(parseColor('color-mix(in srgb, red, blue)'), [128, 0, 128]);
  assert.deepEqual(parseColor('color-mix(in srgb, 40% red, blue)'), [102, 0, 153]);
  assert.deepEqual(parseColor('color-mix(in srgb, #fff 25%, black)'), [64, 64, 64]);
  assert.deepEqual(parseColor('color-mix(in oklab, white, black)'), [99, 99, 99]);
  // Tailwind v4's bg-blue-500/50
  assert.deepEqual(parseColor('color-mix(in oklab, oklch(62.3% 0.214 259.815) 50%, transparent)'), [43, 127, 255, 0.5]);
  // Percentages under 100% in total make the result see-through.
  assert.deepEqual(parseColor('color-mix(in srgb, red 30%, blue 30%)'), [128, 0, 128, 0.6]);
  for (const v of ['color-mix(in hsv, red, blue)', 'color-mix(in oklch longer hue, red, blue)', 'color-mix(in srgb, red 0%, blue 0%)', 'color-mix(in srgb, red)', 'color-mix(in srgb, red, nope)']) assert.equal(parseColor(v), null, v);
});

test('parses color() in srgb, srgb-linear and display-p3', () => {
  assert.deepEqual(parseColor('color(srgb 1 0.5 0)'), [255, 128, 0]);
  assert.deepEqual(parseColor('color(srgb 100% 0% 0% / 50%)'), [255, 0, 0, 0.5]);
  assert.deepEqual(parseColor('color(srgb-linear 0.216 0.216 0.216)'), [128, 128, 128]);
  assert.deepEqual(parseColor('color(display-p3 0.5 0.5 0.5)'), [128, 128, 128]);
  assert.deepEqual(parseColor('color(display-p3 1 0 0)'), [255, 0, 0]);
  assert.deepEqual(parseColor('color(display-p3 0.2 0.4 0.8)'), [27, 104, 211]);
  assert.equal(parseColor('color(srgb 2 0 0)'), null);
});

test('parses SCSS and Less rgba(color, alpha)', () => {
  assert.deepEqual(parseColor('rgba(#1d4ed8, 0.5)'), [29, 78, 216, 0.5]);
  assert.deepEqual(parseColor('rgba(navy, 50%)'), [0, 0, 128, 0.5]);
  assert.deepEqual(parseColor('rgb(#fff, 1)'), [255, 255, 255]);
  assert.deepEqual(parseColor('rgba(#00000080, 0.5)'), [0, 0, 0, 0.25098039215686274]);
  for (const v of ['rgba(#fff, 2)', 'rgba(nope, 0.5)']) assert.equal(parseColor(v), null, v);
});

test('hues in turn, rad and grad, and outside 0-360', () => {
  const red = parseColor('hsl(0 100% 50%)');
  for (const v of ['hsl(1turn 100% 50%)', 'hsl(360deg, 100%, 50%)', 'hsl(-360 100% 50%)', 'hsl(400grad 100% 50%)']) assert.deepEqual(parseColor(v), red, v);
  assert.deepEqual(parseColor('hsl(-120 100% 50%)'), parseColor('hsl(240 100% 50%)'));
  assert.deepEqual(parseColor('hwb(0.5turn 0% 0%)'), [0, 255, 255]);
  assert.deepEqual(parseColor('hwb(400 0% 0%)'), parseColor('hwb(40 0% 0%)'));
  assert.deepEqual(parseColor('oklch(62.8% 0.2577 0.5turn)'), parseColor('oklch(62.8% 0.2577 180)'));
  assert.deepEqual(parseColor('lch(50% 60 -90deg)'), parseColor('lch(50% 60 270)'));
  assert.deepEqual(parseColor(`lch(50% 60 ${Math.PI}rad)`), parseColor('lch(50% 60 180)'));
});

test('parses color() in a98-rgb, rec2020, prophoto-rgb and xyz', () => {
  // Grays and white map to the same sRGB value in every space.
  for (const space of ['a98-rgb', 'rec2020', 'prophoto-rgb']) {
    assert.deepEqual(parseColor(`color(${space} 1 1 1)`), [255, 255, 255], space);
    assert.deepEqual(parseColor(`color(${space} 0 0 0 / 0.5)`), [0, 0, 0, 0.5], space);
  }
  assert.deepEqual(parseColor('color(a98-rgb 0.5 0.5 0.5)'), [129, 129, 129]);
  assert.deepEqual(parseColor('color(xyz 0.9505 1 1.089)'), [255, 255, 255]);
  assert.deepEqual(parseColor('color(xyz-d65 0.2051 0.2159 0.2351)'), [128, 128, 128]);
  assert.deepEqual(parseColor('color(xyz-d50 0.9642 1 0.8251)'), [255, 255, 255]);
  // Saturated colors wider than sRGB are clipped to it.
  assert.deepEqual(parseColor('color(rec2020 1 0 0)'), [255, 0, 0]);
  assert.deepEqual(parseColor('color(a98-rgb 0 1 0)'), [0, 255, 0]);
  assert.equal(parseColor('color(rec2020 2 0 0)'), null);
  assert.equal(parseColor('color(foo 1 0 0)'), null);
});

test('parses color-mix() in srgb-linear, xyz and lab', () => {
  assert.deepEqual(parseColor('color-mix(in srgb-linear, white, black)'), [188, 188, 188]);
  for (const space of ['xyz', 'xyz-d65', 'xyz-d50']) assert.deepEqual(parseColor(`color-mix(in ${space}, white, black)`), [188, 188, 188], space);
  assert.deepEqual(parseColor('color-mix(in lab, white, black)'), [119, 119, 119]);
  assert.deepEqual(parseColor('color-mix(in lab, #336699 100%, white)'), [51, 102, 153]);
  assert.deepEqual(parseColor('color-mix(in srgb-linear, red 50%, transparent)'), [255, 0, 0, 0.5]);
});

test('parses color-mix() in oklch and lch along the shorter hue arc', () => {
  // Red (hue 29) and blue (hue 264) meet at magenta, not green.
  assert.deepEqual(parseColor('color-mix(in oklch, red, blue)'), [186, 0, 194]);
  assert.deepEqual(parseColor('color-mix(in oklch shorter hue, red, blue)'), [186, 0, 194]);
  assert.deepEqual(parseColor('color-mix(in lch, red, blue)'), [245, 0, 134]);
  // A gray takes the other color's hue, so white tints red instead of shifting it.
  assert.deepEqual(parseColor('color-mix(in oklch, white, red)'), [255, 161, 145]);
  assert.deepEqual(parseColor('color-mix(in oklch, white, black)'), [99, 99, 99]);
  assert.deepEqual(parseColor('color-mix(in lch, #336699 100%, white)'), [51, 102, 153]);
  assert.deepEqual(parseColor('color-mix(in oklch, red 50%, transparent)'), [255, 0, 0, 0.5]);
});

test('parses color-mix() in hsl and hwb along the shorter hue arc', () => {
  // Values match Chromium's.
  assert.deepEqual(parseColor('color-mix(in hsl, red, blue)'), [255, 0, 255]);
  assert.deepEqual(parseColor('color-mix(in hsl, red 25%, #336699)'), [58, 41, 176]);
  assert.deepEqual(parseColor('color-mix(in hsl, hsl(350 80% 40%), hsl(20 60% 70%))'), [221, 73, 60]);
  // White has no hue, so the mix keeps red's.
  assert.deepEqual(parseColor('color-mix(in hsl, white, red)'), [223, 159, 159]);
  assert.deepEqual(parseColor('color-mix(in hsl shorter hue, red 50%, transparent)'), [255, 0, 0, 0.5]);
  assert.deepEqual(parseColor('color-mix(in hwb, red, blue)'), [255, 0, 255]);
  assert.deepEqual(parseColor('color-mix(in hwb, #336699, white 30%)'), [112, 148, 184]);
  assert.deepEqual(parseColor('color-mix(in hwb, white, black)'), [128, 128, 128]);
});

test('parses relative colors that only set the alpha', () => {
  assert.deepEqual(parseColor('rgb(from #1d4ed8 r g b / 50%)'), [29, 78, 216, 0.5]);
  assert.deepEqual(parseColor('rgb(from #1d4ed8 r g b)'), [29, 78, 216]);
  assert.deepEqual(parseColor('hsl(from navy h s l / 0.25)'), [0, 0, 128, 0.25]);
  assert.deepEqual(parseColor('oklch(from rgb(29 78 216) l c h / 0.5)'), [29, 78, 216, 0.5]);
  assert.deepEqual(parseColor('rgb(from #1d4ed880 r g b / alpha)'), [29, 78, 216, 128 / 255]);
  for (const v of ['rgb(from #1d4ed8 r r b)', 'rgb(from #1d4ed8 g r b / 50%)', 'rgb(from nope r g b)', 'rgb(from red r g b / 2)']) assert.equal(parseColor(v), null, v);
});
