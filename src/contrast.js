// The CSS named colors, as name:rrggbb.
const NAMED = Object.fromEntries(
  `
  aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4
  black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887
  cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc
  crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9
  darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f
  darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f
  darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3
  deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222
  floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700
  goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4
  indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5
  lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff
  lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1
  lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899
  lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff
  maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db
  mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc
  mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5
  navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500
  orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093
  papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080
  rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072
  sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb
  slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4
  tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3
  white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32`
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [name, hex] = pair.split(':');
      return [name, [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))];
    }),
);
NAMED.transparent = [0, 0, 0, 0];

// Returns [r, g, b] or [r, g, b, a] for #rgb(a), #rrggbb(aa), rgb(a)(), hsl(a)() (comma or space separated), hwb(), oklch(), oklab(), lab(), lch(), color() in any predefined space,
// a named color or transparent; null otherwise.
export function parseColor(input) {
  let value = String(input).trim().toLowerCase();
  // Modern space-separated syntax: rgb(29 78 216 / 50%), hsl(220deg 70% 40%).
  value = value.replace(/^((?:rgb|hsl)a?)\(\s*([^,()\/]+?)\s*(?:\/\s*([^,()\/]+?)\s*)?\)$/, (all, fn, parts, alpha) => {
    const list = parts.split(/\s+/);
    return list.length === 3 ? `${fn}(${[...list, ...(alpha ? [alpha] : [])].join(', ')})` : all;
  });
  // Relative colors that keep the channels and only set the alpha, the usual
  // way to fade a token: rgb(from var(--brand) r g b / 50%), oklch(from #1d4ed8 l c h / 0.5).
  const rel = value.match(/^(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*from\s+(.+?)\s+([a-z]+)\s+([a-z]+)\s+([a-z]+)\s*(?:\/\s*([\d.]+%?|alpha)\s*)?\)$/);
  if (rel) {
    const channels = { rgb: 'r g b', hsl: 'h s l', hwb: 'h w b', lab: 'l a b', lch: 'l c h', oklab: 'l a b', oklch: 'l c h' }[rel[1].replace(/a$/, '')];
    const base = parseColor(rel[2]);
    if (!base || rel.slice(3, 6).join(' ') !== channels) return null;
    const alpha = rel[6] === undefined || rel[6] === 'alpha' ? (base[3] ?? 1) : parseAlpha(rel[6]);
    if (alpha === null) return null;
    return alpha < 1 ? [...base.slice(0, 3), alpha] : base.slice(0, 3);
  }
  // CSS Color 4 "missing" components, like oklch(98% 0 none) for a gray, count as 0.
  if (/^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/.test(value)) value = value.replace(/\bnone\b/g, '0');
  // Hues in any unit (deg, turn, rad, grad) and outside 0-360, like hsl(-30 80% 40%) or hwb(0.5turn 10% 20%).
  value = value.replace(/^(hsla?\(|hwb\()\s*(-?[\d.]+)(deg|turn|rad|grad)?\b/, (all, fn, n, unit) => `${fn}${hueDegrees(n, unit)}`);
  if (Object.hasOwn(NAMED, value)) return NAMED[value];

  // SCSS and Less rgba(color, alpha), like rgba($brand, 0.5) once the variable is read: rgba(#1d4ed8, 0.5).
  const sass = value.match(/^rgba?\(\s*(#[\da-f]{3,8}|[a-z]+)\s*,\s*([\d.]+%?)\s*\)$/);
  if (sass) {
    const base = parseColor(sass[1]);
    const alpha = parseAlpha(sass[2]);
    if (!base || alpha === null) return null;
    const a = (base[3] ?? 1) * alpha;
    return a < 1 ? [...base.slice(0, 3), a] : base.slice(0, 3);
  }

  // color-mix(in <space>, A [p%], B [p%]), as Tailwind v4 writes opacity:
  // color-mix(in oklab, var(--color-blue-500) 50%, transparent). Spaces: srgb,
  // srgb-linear, oklab, lab, oklch, lch, hsl, hwb, xyz, xyz-d65 and xyz-d50 (the hue
  // spaces take the shorter way round the hue circle, the CSS default).
  let m = value.match(/^color-mix\(\s*in\s+(srgb-linear|srgb|oklab|oklch|lab|lch|hsl|hwb|xyz-d65|xyz-d50|xyz)(?:\s+shorter\s+hue)?\s*,(.*)\)$/);
  if (m) return mixColors(m[1], m[2]);

  // oklch(L C H [/ A]) and oklab(L a b [/ A]), as Tailwind v4 and modern design tokens write them.
  m = value.match(/^(oklch|oklab)\(\s*([\d.]+%?)\s+(-?[\d.]+%?)\s+(-?[\d.]+(?:%|deg|turn|rad|grad)?)\s*(?:\/\s*([\d.]+%?)\s*)?\)$/);
  if (m) {
    const num = (raw, percentOf) => (raw.endsWith('%') ? (parseFloat(raw) / 100) * percentOf : parseFloat(raw));
    const L = num(m[2], 1);
    let x = num(m[3], 0.4);
    let y = m[1] === 'oklab' ? num(m[4], 0.4) : null;
    if (m[1] === 'oklch' && m[4].endsWith('%')) return null;
    if (m[1] === 'oklch') [x, y] = polar(x, m[4]);
    const alpha = parseAlpha(m[5]);
    if (L > 1 || alpha === null) return null;
    const rgb = oklabToRgb(L, x, y);
    return alpha < 1 ? [...rgb, alpha] : rgb;
  }

  // lab(L a b [/ A]) and lch(L C H [/ A]): CIE Lab, as design tools export it.
  m = value.match(/^(lab|lch)\(\s*([\d.]+%?)\s+(-?[\d.]+%?)\s+(-?[\d.]+(?:%|deg|turn|rad|grad)?)\s*(?:\/\s*([\d.]+%?)\s*)?\)$/);
  if (m) {
    const num = (raw, percentOf) => (raw.endsWith('%') ? (parseFloat(raw) / 100) * percentOf : parseFloat(raw));
    const L = num(m[2], 100);
    let x = num(m[3], m[1] === 'lab' ? 125 : 150);
    let y = m[1] === 'lab' ? num(m[4], 125) : null;
    if (m[1] === 'lch' && m[4].endsWith('%')) return null;
    if (m[1] === 'lch') [x, y] = polar(x, m[4]);
    const alpha = parseAlpha(m[5]);
    if (L > 100 || alpha === null) return null;
    const rgb = labToRgb(L, x, y);
    return alpha < 1 ? [...rgb, alpha] : rgb;
  }

  // color(<space> R G B [/ A]) in srgb, srgb-linear, display-p3, a98-rgb, rec2020,
  // prophoto-rgb, xyz, xyz-d65 or xyz-d50; channels 0-1 or percentages.
  m = value.match(/^color\(\s*(srgb|srgb-linear|display-p3|a98-rgb|rec2020|prophoto-rgb|xyz|xyz-d65|xyz-d50)\s+([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+%?)\s*(?:\/\s*([\d.]+%?)\s*)?\)$/);
  if (m) {
    const c = m.slice(2, 5).map((raw) => (raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw)));
    const alpha = parseAlpha(m[5]);
    if ((!m[1].startsWith('xyz') && c.some((v) => v > 1)) || alpha === null) return null;
    const rgb = m[1] === 'srgb' ? c.map((v) => Math.round(v * 255)) : linearToRgb(predefinedToLinearSrgb(m[1], c));
    return alpha < 1 ? [...rgb, alpha] : rgb;
  }

  m = value.match(/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/);
  if (m) {
    const hex = m[1].length <= 4 ? [...m[1]].map((c) => c + c).join('') : m[1];
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return hex.length === 8 ? [...rgb, parseInt(hex.slice(6), 16) / 255] : rgb;
  }
  m = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+%?)\s*)?\)$/);
  if (m) {
    const rgb = m.slice(1, 4).map(Number);
    const alpha = parseAlpha(m[4]);
    if (!rgb.every((c) => c <= 255) || alpha === null) return null;
    return alpha < 1 ? [...rgb, alpha] : rgb;
  }
  m = value.match(/^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+%?)\s*)?\)$/);
  if (m) {
    const [h, s, l] = m.slice(1, 4).map(Number);
    const alpha = parseAlpha(m[4]);
    if (s > 100 || l > 100 || alpha === null) return null;
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return alpha < 1 ? [f(0), f(8), f(4), alpha] : [f(0), f(8), f(4)];
  }
  // hwb(H W% B% [/ A]): a hue, then how much white and black to mix in.
  m = value.match(/^hwb\(\s*([\d.]+)(?:deg)?\s+([\d.]+)%\s+([\d.]+)%\s*(?:\/\s*([\d.]+%?)\s*)?\)$/);
  if (m) {
    const h = Number(m[1]);
    let [w, b] = [Number(m[2]) / 100, Number(m[3]) / 100];
    const alpha = parseAlpha(m[4]);
    if (w > 1 || b > 1 || alpha === null) return null;
    if (w + b > 1) [w, b] = [w / (w + b), b / (w + b)];
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const pure = 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(255 * (pure * (1 - w - b) + w));
    };
    return alpha < 1 ? [f(0), f(8), f(4), alpha] : [f(0), f(8), f(4)];
  }
  return null;
}

// A CSS hue in degrees, wrapped into 0-360.
function hueDegrees(n, unit) {
  const deg = parseFloat(n) * ({ turn: 360, rad: 180 / Math.PI, grad: 0.9 }[unit] ?? 1);
  return ((deg % 360) + 360) % 360;
}

// The a and b of a chroma and hue, for lch() and oklch().
function polar(chroma, rawHue) {
  const [n, unit] = [parseFloat(rawHue), rawHue.match(/[a-z]+$/)?.[0]];
  const h = (hueDegrees(n, unit) * Math.PI) / 180;
  return [chroma * Math.cos(h), chroma * Math.sin(h)];
}

// Mixes two colors as CSS does: percentages default to 50/50, add up to 100%
// (a smaller total makes the result see-through), and alpha is premultiplied.
function mixColors(space, args) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '(') depth++;
    else if (args[i] === ')') depth--;
    else if (args[i] === ',' && depth === 0) {
      parts.push(args.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(args.slice(start));
  if (parts.length !== 2) return null;
  const items = parts.map((part) => {
    const t = part.trim();
    const m = t.match(/^([\d.]+)%\s+(.+)$/) ?? t.match(/^(.+?)\s+([\d.]+)%$/);
    if (!m) return { color: parseColor(t), p: null };
    return /^[\d.]+$/.test(m[1]) ? { color: parseColor(m[2]), p: Number(m[1]) / 100 } : { color: parseColor(m[1]), p: Number(m[2]) / 100 };
  });
  if (items.some((x) => !x.color || x.p > 1)) return null;
  let [p1, p2] = items.map((x) => x.p);
  if (p1 === null && p2 === null) [p1, p2] = [0.5, 0.5];
  else if (p1 === null) p1 = 1 - p2;
  else if (p2 === null) p2 = 1 - p1;
  const sum = p1 + p2;
  if (!(sum > 0)) return null;
  // XYZ is a linear map of linear-light sRGB, so mixing in it gives the same color.
  const linear = space === 'srgb-linear' || space.startsWith('xyz');
  const coords = (c) => {
    if (space === 'oklab') return rgbToOklab(c);
    if (space === 'lab') return rgbToLab(c);
    return linear ? c.slice(0, 3).map((v) => srgbDecode(v / 255)) : c.slice(0, 3);
  };
  const [a1, a2] = items.map((x) => x.color[3] ?? 1);
  const [w1, w2] = [(a1 * p1) / sum, (a2 * p2) / sum];
  const alpha = w1 + w2;
  if (!alpha) return [0, 0, 0, 0];
  if (space === 'hsl' || space === 'hwb') return mixCylindrical(space, items, p1 / sum, w1, w2, alpha, sum);
  if (space === 'oklch' || space === 'lch') return mixPolar(space, items, p1 / sum, w1, w2, alpha, sum);
  const [c1, c2] = items.map((x) => coords(x.color));
  const mixed = c1.map((v, i) => (v * w1 + c2[i] * w2) / alpha);
  const rgb = space === 'oklab' ? oklabToRgb(...mixed) : space === 'lab' ? labToRgb(...mixed) : linear ? linearToRgb(mixed) : mixed.map(Math.round);
  const a = alpha * Math.min(1, sum);
  return a < 1 ? [...rgb, a] : rgb;
}

// color-mix() in oklch or lch: lightness and chroma are mixed with premultiplied
// alpha, the hue by the percentages alone, along the shorter arc. A gray has no
// hue of its own, so it takes the other color's.
function mixPolar(space, items, t1, w1, w2, alpha, sum) {
  const ok = space === 'oklch';
  const [c1, c2] = items.map((x) => {
    const [L, a, b] = ok ? rgbToOklab(x.color) : rgbToLab(x.color);
    const C = Math.hypot(a, b);
    return [L, C, C < (ok ? 1e-4 : 0.02) ? null : (Math.atan2(b, a) * 180) / Math.PI];
  });
  let [h1, h2] = [c1[2] ?? c2[2] ?? 0, c2[2] ?? c1[2] ?? 0];
  if (h2 - h1 > 180) h1 += 360;
  else if (h1 - h2 > 180) h2 += 360;
  const L = (c1[0] * w1 + c2[0] * w2) / alpha;
  const C = (c1[1] * w1 + c2[1] * w2) / alpha;
  const [a, b] = polar(C, String(h1 * t1 + h2 * (1 - t1)));
  const rgb = ok ? oklabToRgb(L, a, b) : labToRgb(L, a, b);
  const out = alpha * Math.min(1, sum);
  return out < 1 ? [...rgb, out] : rgb;
}

// color-mix() in hsl or hwb: saturation and lightness (or whiteness and blackness)
// are mixed with premultiplied alpha, the hue by the percentages alone, along the
// shorter arc. A gray has no hue of its own, so it takes the other color's.
function mixCylindrical(space, items, t1, w1, w2, alpha, sum) {
  const [c1, c2] = items.map((x) => (space === 'hsl' ? rgbToHsl(x.color) : rgbToHwb(x.color)));
  let [h1, h2] = [c1[0] ?? c2[0] ?? 0, c2[0] ?? c1[0] ?? 0];
  if (h2 - h1 > 180) h1 += 360;
  else if (h1 - h2 > 180) h2 += 360;
  const h = (h1 * t1 + h2 * (1 - t1)) % 360;
  const [x, y] = [1, 2].map((i) => (c1[i] * w1 + c2[i] * w2) / alpha);
  const rgb = space === 'hsl' ? hslToRgb(h, x, y) : hwbToRgb(h, x, y);
  const out = alpha * Math.min(1, sum);
  return out < 1 ? [...rgb, out] : rgb;
}

// sRGB (0-255) to [hue or null for a gray, saturation, lightness] (0-1).
function rgbToHsl(rgb) {
  const [r, g, b] = rgb.slice(0, 3).map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [null, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

// sRGB (0-255) to [hue or null for a gray, whiteness, blackness] (0-1).
function rgbToHwb(rgb) {
  const [h] = rgbToHsl(rgb);
  const c = rgb.slice(0, 3).map((v) => v / 255);
  return [h, Math.min(...c), 1 - Math.max(...c)];
}

function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

function hwbToRgb(h, w, b) {
  if (w + b >= 1) return Array(3).fill(Math.round((255 * w) / (w + b)));
  return hslToRgb(h, 1, 0.5).map((v) => Math.round(v * (1 - w - b) + 255 * w));
}

// sRGB (0-255) to OKLab.
function rgbToOklab(rgb) {
  const [r, g, b] = rgb.slice(0, 3).map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

// sRGB (0-255) to CIE Lab (D50), via XYZ and the Bradford D65 to D50 adaptation.
function rgbToLab(rgb) {
  const xyz = mul(D65_TO_D50, mul(SRGB_TO_XYZ, rgb.slice(0, 3).map((c) => srgbDecode(c / 255))));
  const white = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
  const [e, k] = [216 / 24389, 24389 / 27];
  const [fx, fy, fz] = xyz.map((v, i) => {
    const r = v / white[i];
    return r > e ? Math.cbrt(r) : (k * r + 16) / 116;
  });
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

// OKLab to sRGB (0-255); colors outside sRGB are clipped to it.
function oklabToRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return linearToRgb([
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]);
}

// CIE Lab (D50) to sRGB (0-255), via XYZ and the Bradford D50 to D65 adaptation.
function labToRgb(L, a, b) {
  const [e, k] = [216 / 24389, 24389 / 27];
  const fy = (L + 16) / 116;
  const [fx, fz] = [fy + a / 500, fy - b / 200];
  const inv = (f) => (f ** 3 > e ? f ** 3 : (116 * f - 16) / k);
  const [X, Y, Z] = [inv(fx) * 0.3457 / 0.3585, L > k * e ? fy ** 3 : L / k, inv(fz) * (1 - 0.3457 - 0.3585) / 0.3585];
  const d65 = [
    0.955473421488075 * X - 0.02309845494876471 * Y + 0.06325924320057072 * Z,
    -0.0283697093338637 * X + 1.0099953980813041 * Y + 0.021041441191917323 * Z,
    0.012314014864481998 * X - 0.020507649298898964 * Y + 1.330365926242124 * Z,
  ];
  return linearToRgb([
    3.2409699419045226 * d65[0] - 1.537383177570094 * d65[1] - 0.4986107602930034 * d65[2],
    -0.9692436362808796 * d65[0] + 1.8759675015077202 * d65[1] + 0.04155505740717559 * d65[2],
    0.05563007969699366 * d65[0] - 0.20397695888897652 * d65[1] + 1.0569715142428786 * d65[2],
  ]);
}

const mul = (M, [x, y, z]) => M.map((row) => row[0] * x + row[1] * y + row[2] * z);
// Bradford D50 to D65, and XYZ (D65) to linear sRGB.
const D50_TO_D65 = [
  [0.955473421488075, -0.02309845494876471, 0.06325924320057072],
  [-0.0283697093338637, 1.0099953980813041, 0.021041441191917323],
  [0.012314014864481998, -0.020507649298898964, 1.330365926242124],
];
const XYZ_TO_SRGB = [
  [3.2409699419045226, -1.537383177570094, -0.4986107602930034],
  [-0.9692436362808796, 1.8759675015077202, 0.04155505740717559],
  [0.05563007969699366, -0.20397695888897652, 1.0569715142428786],
];
const SRGB_TO_XYZ = [
  [0.41239079926595934, 0.357584339383878, 0.1804807884018343],
  [0.21263900587151027, 0.715168678767756, 0.07219231536073371],
  [0.01933081871559182, 0.11919477979462598, 0.9505321522496607],
];
const D65_TO_D50 = [
  [1.0479298208405488, 0.022946793341019088, -0.05019222954313557],
  [0.029627815688159344, 0.990434484573249, -0.01707382502938514],
  [-0.009243058152591178, 0.015055144896577895, 0.7518742899580008],
];
const srgbDecode = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
// Per space: how to undo its transfer curve, its linear-to-XYZ matrix, and whether that XYZ is D50.
const SPACES = {
  'srgb-linear': [(v) => v, null],
  'display-p3': [srgbDecode, [
    [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
    [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
    [0, 0.04511338185890264, 1.043944368900976],
  ]],
  'a98-rgb': [(v) => v ** (563 / 256), [
    [0.5766690429101305, 0.1855582379065463, 0.1882286462349947],
    [0.29734497525053605, 0.6273635662554661, 0.07529145849399788],
    [0.02703136138641234, 0.07068885253582723, 0.9913375368376388],
  ]],
  rec2020: [(v) => (v < 0.018053968510807 * 4.5 ? v / 4.5 : ((v + 0.09929682680944) / 1.09929682680944) ** (1 / 0.45)), [
    [0.6369580483012914, 0.14461690358620832, 0.1688809751641721],
    [0.2627002120112671, 0.6779980715188708, 0.05930171646986196],
    [0, 0.028072693049087428, 1.060985057710791],
  ]],
  'prophoto-rgb': [(v) => (v <= 16 / 512 ? v / 16 : v ** 1.8), [
    [0.7977604896723027, 0.13518583717574031, 0.0313493495815248],
    [0.2880711282292934, 0.7118432178101014, 0.00008565396060525902],
    [0, 0, 0.8251046025104601],
  ], true],
  xyz: [(v) => v, 'xyz'],
  'xyz-d65': [(v) => v, 'xyz'],
  'xyz-d50': [(v) => v, 'xyz', true],
};

// A color() value in a predefined space to linear-light sRGB (possibly outside 0-1).
function predefinedToLinearSrgb(space, channels) {
  const [decode, toXyz, d50] = SPACES[space];
  const linear = channels.map(decode);
  if (!toXyz) return linear;
  let xyz = toXyz === 'xyz' ? linear : mul(toXyz, linear);
  if (d50) xyz = mul(D50_TO_D65, xyz);
  return mul(XYZ_TO_SRGB, xyz);
}

// Linear-light sRGB to 0-255; values outside sRGB are clipped to it.
function linearToRgb(linear) {
  return linear.map((c) => {
    const v = Math.min(1, Math.max(0, c));
    return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
  });
}

function parseAlpha(raw) {
  if (raw === undefined) return 1;
  const a = raw.endsWith('%') ? Number(raw.slice(0, -1)) / 100 : Number(raw);
  return a >= 0 && a <= 1 ? a : null;
}

// Paints a (possibly transparent) color over an opaque one.
export function blend([r, g, b, a = 1], [br, bg, bb]) {
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)].map(Math.round);
}

function luminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

// WCAG 2.x contrast ratio between two parsed colors.
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Minimum ratios for normal and large text (24px+, or 18.66px+ bold).
export const THRESHOLDS = { AA: { normal: 4.5, large: 3 }, AAA: { normal: 7, large: 4.5 } };
