import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findColorPairs } from './css.js';
import { createClient } from './github.js';
import { extractCss, isCheckable } from './sources.js';
import { checkPairs, COMMENT_LIMIT, formatReport } from './report.js';

const input = (name, fallback = '') => process.env[`INPUT_${name.toUpperCase()}`]?.trim() || fallback;

export async function run({ env = process.env, client } = {}) {
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const pr = event.pull_request;
  // A push (e.g. to main) checks the files it changed; there is no PR to comment on.
  const push = !pr && event.after && !/^0+$/.test(event.after) ? event : null;
  if (!pr && !push) {
    console.log('Not a pull_request or push event, nothing to check.');
    return 0;
  }
  const sha = pr ? pr.head.sha : push.after;

  const level = input('level', 'AA').toUpperCase();
  if (level !== 'AA' && level !== 'AAA') throw new Error('level must be AA or AAA');
  const gh = client ?? createClient({ token: input('token'), repo: env.GITHUB_REPOSITORY, api: env.GITHUB_API_URL || undefined });

  // Optional comma/newline separated folder or file prefixes, e.g. "src/styles, app/".
  // `exclude` takes the same form and wins, e.g. "vendor/, dist/".
  const list = (name) => input(name).split(/[\n,]/).map((p) => p.trim().replace(/^\.\//, '')).filter(Boolean);
  const under = (name, p) => name === p || name.startsWith(p.endsWith('/') ? p : `${p}/`);
  const paths = list('paths');
  const exclude = list('exclude');
  const wanted = (name) => (paths.length === 0 || paths.some((p) => under(name, p))) && !exclude.some((p) => under(name, p));
  const changed = pr ? await gh.changedFiles(pr.number) : await gh.pushedFiles(push.before, push.after);
  const files = changed.filter(
    (f) => isCheckable(f.filename) && f.status !== 'removed' && wanted(f.filename),
  );
  // `variables`: files whose variables every checked file can use, e.g. "src/tokens.css".
  let shared = '';
  for (const name of list('variables')) shared += extractCss(name, await gh.fileContent(name, sha)) + '\n';
  // `only-changed-lines`: report only rules with a line the PR added or changed.
  const onlyChanged = input('only-changed-lines', 'false') === 'true';
  // `ignore-selectors`: selectors to leave out wherever they appear, e.g. ".sr-only, .logo",
  // for CSS you can't put an ignore comment in (like generated styles).
  const ignored = new Set(list('ignore-selectors'));
  const kept = (p) => !p.selector.replace(/ \(dark\)$/, '').split(',').map((s) => s.trim()).some((s) => ignored.has(s));
  const results = [];
  for (const file of files) {
    const css = extractCss(file.filename, await gh.fileContent(file.filename, sha));
    let pairs = findColorPairs(css, shared).filter(kept);
    if (onlyChanged) {
      const added = addedLines(file.patch);
      if (added) pairs = pairs.filter((p) => [...added].some((n) => n >= p.line && n <= p.endLine));
    }
    results.push(...checkPairs(pairs, level).map((r) => ({ file: file.filename, ...r })));
  }

  const report = formatReport(results, level);
  console.log(report);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${report}\n`);
  if (pr && input('comment', 'true') === 'true') {
    try {
      await gh.upsertComment(pr.number, formatReport(results, level, { maxLength: COMMENT_LIMIT }));
    } catch (err) {
      // On pull requests from forks the default token is read-only; the summary,
      // log and annotations still carry the results, so don't fail the job over it.
      if (err.status !== 403) throw err;
      console.log(`::warning::Couldn't post the PR comment (the token can't write to this PR, as on pull requests from forks). The results are in the job summary.`);
    }
  }

  for (const r of results.filter((x) => !x.pass)) console.log(annotation(r, level));
  const failing = results.filter((r) => !r.pass).length;
  // Every checked pair as JSON, for a later step to upload or process.
  let resultsFile = '';
  if (env.RUNNER_TEMP) {
    resultsFile = join(env.RUNNER_TEMP, 'x-contrast-results.json');
    const rows = results.map(({ file, line, selector, text, background, large, ratio, pass, suggestion }) =>
      ({ file, line, selector, text, background, large: Boolean(large), ratio: Number(ratio.toFixed(2)), pass, suggestion }));
    writeFileSync(resultsFile, `${JSON.stringify({ level, checked: results.length, failures: failing, results: rows }, null, 2)}\n`);
  }
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `checked=${results.length}\nfailures=${failing}\n${resultsFile ? `results-file=${resultsFile}\n` : ''}`);
  return failing && input('fail-on-error', 'true') === 'true' ? 1 : 0;
}

// The new-side line numbers a unified diff adds, or null when there is no patch
// (GitHub leaves it out for very large diffs), so the whole file is checked.
export function addedLines(patch) {
  if (typeof patch !== 'string') return null;
  const lines = new Set();
  let n = 0;
  for (const row of patch.split('\n')) {
    const hunk = row.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) n = Number(hunk[1]);
    else if (row.startsWith('+')) lines.add(n++);
    else if (!row.startsWith('-') && !row.startsWith('\\')) n++;
  }
  return lines;
}

// A workflow command that GitHub shows on that line of the PR's diff.
export function annotation(r, level) {
  const esc = (v) => String(v).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const prop = (v) => esc(v).replace(/:/g, '%3A').replace(/,/g, '%2C');
  const tip = r.suggestion ? ` Try ${r.suggestion}.` : '';
  return `::error file=${prop(r.file)},line=${r.line},title=${prop(`Contrast below WCAG ${level}`)}::${esc(`${r.selector}: ${r.text} on ${r.background} is ${r.ratio.toFixed(2)}:1.${tip}`)}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().then(
    (code) => process.exit(code),
    (err) => {
      console.error(`::error::${err.message}`);
      process.exit(1);
    },
  );
}
