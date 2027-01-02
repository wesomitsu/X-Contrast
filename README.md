# X-Contrast

A GitHub Action that checks the color contrast of CSS changed in a pull request (or a push).
It finds rules that set both `color` and a background, checks each pair against
[WCAG 2.x](https://www.w3.org/TR/WCAG21/#contrast-minimum), and posts one comment
on the PR with the results and a suggested fix for each failing pair (updated on every push, never duplicated).

## Usage

```yaml
# .github/workflows/contrast.yml
name: Contrast
on: pull_request

permissions:
  contents: read
  pull-requests: write

jobs:
  contrast:
    runs-on: ubuntu-latest
    steps:
      - uses: wesomitsu/X-Contrast@main
        with:
          level: AA # or AAA
```

The same table is added to the run's summary page, and each failing rule is flagged on its line in the PR's "Files changed" view. The comment looks like this:

> ### X-Contrast: 1 of 2 color pairs fail WCAG AA
>
> | | Where | Selector | Colors | Ratio | Try |
> |---|---|---|---|---|---|
> | ✅ | `examples/demo.css:2` | `.button-primary` | `#ffffff` on `#1d4ed8` | 6.70:1 |  |
> | ❌ | `examples/demo.css:3` | `.hint` | `#94a3b8` on `#ffffff` | 2.56:1 | `#6c7786` |

### On pushes

Run it on `push` too, to check what lands on `main` (from direct pushes or merges)
without a PR. It checks the files the push changed, at the pushed commit, and
reports in the job summary, the log and line annotations; there is no comment
to post, so it only needs `contents: read`.

```yaml
on:
  pull_request:
  push:
    branches: [main]
```

## Inputs

| Input | Default | What it does |
|---|---|---|
| `level` | `AA` | `AA` (4.5:1, or 3:1 for large text) or `AAA` (7:1, or 4.5:1) |
| `paths` | (all) | Only check files under these folders, comma or newline separated |
| `exclude` | (none) | Skip files under these folders (like `vendor/, dist/`), even inside `paths` |
| `variables` | (none) | Files whose CSS, SCSS or Less variables every checked file can use (like `src/tokens.css`), read at the PR's head |
| `ignore-selectors` | (none) | Leave out rules with these selectors wherever they appear (like `.sr-only, .logo`), for CSS you can't add an ignore comment to; a rule with several selectors is left out if any of them is listed |
| `only-changed-lines` | `false` | Only report rules that contain a line the PR added or changed, so old issues elsewhere in a touched file are left out |
| `comment` | `true` | Post or update the PR comment |
| `fail-on-error` | `true` | Fail the job when a pair misses the level |
| `token` | `github.token` | Token used to read the PR and write the comment |

## Outputs

| Output | What it is |
|---|---|
| `checked` | Number of color pairs checked |
| `failures` | Number of pairs that missed the level |
| `results-file` | Path of a JSON file with every checked pair: `{ level, checked, failures, results: [{ file, line, selector, text, background, large, ratio, pass, suggestion }] }` |

```yaml
- uses: wesomitsu/X-Contrast@main
  id: contrast
  with:
    fail-on-error: 'false'
- run: echo "${{ steps.contrast.outputs.failures }} contrast issues"
- uses: actions/upload-artifact@v4
  with:
    name: contrast-results
    path: ${{ steps.contrast.outputs.results-file }}
```

## What it understands

- Files: `.css`, `.scss`, `.less`, PostCSS `.pcss` and `.postcss`, and `<style>` blocks in `.html`, `.vue`, `.svelte` and `.astro`
- Colors: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, `hsl()`, `hsla()` (comma or space separated, like `rgb(29 78 216 / 50%)`), `hwb()`, `oklch()` and `oklab()` (like Tailwind v4's `oklch(62.3% 0.214 259.815)`; colors outside sRGB are clipped to it), `lab()` and `lch()`, `color()` in every predefined space: `srgb`, `srgb-linear`, `display-p3`, `a98-rgb`, `rec2020`, `prophoto-rgb`, `xyz`, `xyz-d65` and `xyz-d50` (like `color(display-p3 0.2 0.4 0.8)`), `color-mix()` in `srgb`, `srgb-linear`, `oklab`, `lab`, `oklch`, `lch`, `hsl`, `hwb` (the last four along the shorter hue arc), `xyz`, `xyz-d65` or `xyz-d50` (like Tailwind v4's `color-mix(in oklab, var(--color-blue-500) 50%, transparent)`), relative colors that keep the channels and set the alpha (like `rgb(from var(--brand) r g b / 50%)` or `oklch(from #1d4ed8 l c h / 0.5)`), SCSS and Less `rgba(color, alpha)` (like `rgba($brand, 0.5)`), hues in `deg`, `turn`, `rad` or `grad` and outside 0-360 (like `hsl(-30 80% 40%)`), the `none` keyword for a missing component (like `oklch(98% 0 none)`, read as 0), every CSS named color (`navy`, `rebeccapurple`...) and `transparent`
- `light-dark(light, dark)`: each color scheme is checked as its own pair, the dark one shown as `.selector (dark)`
- Dark themes: variables redefined inside `@media (prefers-color-scheme: dark)`, `.dark` or `[data-theme="dark"]` (in the file or a `variables` file) give each rule that uses them a second pair, shown as `.selector (dark)`; rules inside those blocks use the dark values
- See-through text is blended over its background; a see-through background is assumed to sit on white
- Gradients in `background` (`linear-gradient(...)`, `radial-gradient(...)`...): the text is checked against the stop it contrasts least with
- Properties: `color` (or `-webkit-text-fill-color`, which wins over it) with `background-color` or `background` in the same rule, including rules that hold nested rules (SCSS, Less, CSS nesting) and rules inside `@media`
- CSS variables defined in the same file or in a `variables` file, including `var(--x, fallback)`, SCSS variables (`$brand: #1d4ed8;`) and Less variables (`@brand: #1d4ed8;`)
- `currentColor` in a background, read as the rule's `color` (like a tinted badge, `background: color-mix(in srgb, currentColor 10%, white)`)
- Gradient text (`background-clip: text`) is skipped, since its background paints the letters rather than sitting behind them
- Large text: `font-size` of 24px+, or 18.66px+ with bold, in the same rule, from `font-size`/`font-weight` or the `font` shorthand (px, pt, rem/em and % at 16px, keywords like `x-large`, `calc()` of absolute lengths like `calc(1rem + 8px)`, `clamp()` at its minimum, and `max()`/`min()` of known sizes like `max(24px, 5vw)`)

On pull requests from forks, the default token can't write comments. The
action then skips the comment with a warning and the results stay in the job
summary, the log and the line annotations (set `comment: 'false'` to skip it
quietly).

GitHub caps a comment at 65,536 characters. When a big PR has more pairs than
fit, the comment lists the failing pairs first and says how many rows it left
out; the job summary still has the full table.

## Skipping a rule

Put `/* x-contrast-ignore */` right before a rule to leave it out, for example a logo with brand colors:

```css
/* x-contrast-ignore */
.logo { color: #fbbf24; background: #fff; }
```

To leave out a whole section, such as vendored styles, wrap it in
`/* x-contrast-ignore-start */` and `/* x-contrast-ignore-end */` (without an
end marker, the rest of the file is skipped):

```css
/* x-contrast-ignore-start */
.brand-badge { color: #fbbf24; background: #fff; }
.brand-banner { color: #fff; background: #fbbf24; }
/* x-contrast-ignore-end */
```

For styles you can't edit, such as generated CSS, list the selectors in the
`ignore-selectors` input instead.

## How it works

It uses the GitHub REST API (on GitHub Enterprise Server, the server's own API from `GITHUB_API_URL`) to list the PR's changed files, read each `.css`
file at the PR's head commit, and create or update its comment. No dependencies.

## Development

```sh
npm test
```

## License

MIT
