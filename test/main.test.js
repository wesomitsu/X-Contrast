import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addedLines, annotation, run } from '../src/main.js';

function setup(files) {
  const dir = mkdtempSync(join(tmpdir(), 'xc-'));
  const eventPath = join(dir, 'event.json');
  writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 3, head: { sha: 'abc' } } }));
  const comments = [];
  const client = {
    changedFiles: async () => Object.keys(files).map((filename) => ({ filename, status: 'modified' })),
    fileContent: async (path) => files[path],
    upsertComment: async (pr, body) => comments.push({ pr, body }),
  };
  return { env: { GITHUB_EVENT_PATH: eventPath }, client, comments };
}

test('fails and comments when a pair misses AA', async () => {
  const { env, client, comments } = setup({ 'a.css': '.x { color: #777; background: #fff; }', 'b.js': '' });
  assert.equal(await run({ env, client }), 1);
  assert.equal(comments[0].pr, 3);
  assert.match(comments[0].body, /1 of 1 color pairs fail WCAG AA/);
  assert.match(comments[0].body, /`a.css:1`/);
});

test('passes when everything meets AA', async () => {
  const { env, client, comments } = setup({ 'a.css': '.x { color: #000; background: #fff; }' });
  assert.equal(await run({ env, client }), 0);
  assert.match(comments[0].body, /all 1 color pairs pass/);
});

test('measures see-through text against its background', async () => {
  // 50% black on white looks like #808080, which is 3.95:1
  const { env, client, comments } = setup({ 'a.css': '.x { color: rgba(0, 0, 0, 0.5); background: #fff; }' });
  assert.equal(await run({ env, client }), 1);
  assert.match(comments[0].body, /3\.95:1/);
});

test('uses the 3:1 large-text threshold', async () => {
  const { env, client } = setup({ 'a.css': '.x { color: #777; background: #fff; font-size: 32px; }' });
  assert.equal(await run({ env, client }), 0);
});

test('suggests a passing text color', async () => {
  const { env, client, comments } = setup({ 'a.css': '.x { color: #777; background: #fff; }' });
  await run({ env, client });
  assert.match(comments[0].body, /\| `#767676` \|/);
});

test('paths limits which files are checked', async () => {
  const { env, client, comments } = setup({
    'src/styles/a.css': '.x { color: #000; background: #fff; }',
    'src/stylesheet.css': '.y { color: #777; background: #fff; }',
    'legacy/b.css': '.z { color: #777; background: #fff; }',
  });
  process.env.INPUT_PATHS = './src/styles';
  try {
    assert.equal(await run({ env, client }), 0);
    assert.match(comments[0].body, /all 1 color pairs pass/);
  } finally {
    delete process.env.INPUT_PATHS;
  }
});

test('exclude skips files, even inside paths', async () => {
  const { env, client, comments } = setup({
    'src/a.css': '.x { color: #000; background: #fff; }',
    'src/vendor/lib.css': '.y { color: #777; background: #fff; }',
    'dist/app.css': '.z { color: #777; background: #fff; }',
  });
  process.env.INPUT_PATHS = 'src';
  process.env.INPUT_EXCLUDE = 'src/vendor/, ./dist';
  try {
    assert.equal(await run({ env, client }), 0);
    assert.match(comments[0].body, /all 1 color pairs pass/);
    delete process.env.INPUT_PATHS;
    assert.equal(await run({ env, client }), 0);
  } finally {
    delete process.env.INPUT_PATHS;
    delete process.env.INPUT_EXCLUDE;
  }
});

test('writes the report to the job summary', async () => {
  const { env, client } = setup({ 'a.css': '.x { color: #000; background: #fff; }' });
  env.GITHUB_STEP_SUMMARY = join(mkdtempSync(join(tmpdir(), 'xc-')), 'summary.md');
  await run({ env, client });
  assert.match(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'), /all 1 color pairs pass/);
});

test('sets checked and failures outputs', async () => {
  const { env, client } = setup({ 'a.css': '.x { color: #777; background: #fff; } .y { color: #000; background: #fff; }' });
  env.GITHUB_OUTPUT = join(mkdtempSync(join(tmpdir(), 'xc-')), 'out');
  await run({ env, client });
  assert.equal(readFileSync(env.GITHUB_OUTPUT, 'utf8'), 'checked=2\nfailures=1\n');
});

test('formats a line annotation for failures', () => {
  const line = annotation({ file: 'a,b.css', line: 4, selector: '.x', text: '#777', background: '#fff', ratio: 4.48, suggestion: '#767676' }, 'AA');
  assert.equal(line, '::error file=a%2Cb.css,line=4,title=Contrast below WCAG AA::.x: #777 on #fff is 4.48:1. Try #767676.');
});

test('variables files define tokens for every checked file', async () => {
  const { env, client, comments } = setup({
    'a.css': '.x { color: var(--muted); background: $paper; }',
  });
  const read = client.fileContent;
  client.fileContent = async (path, ref) =>
    path === 'tokens/colors.css' ? ':root { /* --muted: #000; */ --muted: #777; }' : path === 'tokens/_vars.scss' ? '$paper: #fff;' : read(path, ref);
  process.env.INPUT_VARIABLES = 'tokens/colors.css, tokens/_vars.scss';
  try {
    assert.equal(await run({ env, client }), 1);
    assert.match(comments[0].body, /`#777` on `#fff` \| 4\.48:1/);
    assert.match(comments[0].body, /`a\.css:1`/);
  } finally {
    delete process.env.INPUT_VARIABLES;
  }
});

test('a read-only token (fork PR) skips the comment but still reports', async () => {
  const { env, client } = setup({ 'a.css': '.x { color: #777; background: #fff; }' });
  client.upsertComment = async () => {
    throw Object.assign(new Error('GitHub API POST /issues/3/comments failed with 403'), { status: 403 });
  };
  assert.equal(await run({ env, client }), 1);
  client.upsertComment = async () => {
    throw Object.assign(new Error('GitHub API POST /issues/3/comments failed with 500'), { status: 500 });
  };
  await assert.rejects(run({ env, client }), /failed with 500/);
});

test('addedLines reads the new-side line numbers of a patch', () => {
  const patch = '@@ -1,3 +1,4 @@\n .a { color: #000; }\n-.b { color: #111; }\n+.b { color: #777; }\n+.c { color: #222; }\n \\ No newline at end of file\n@@ -10,2 +11,2 @@\n .d {}\n+.e {}';
  assert.deepEqual([...addedLines(patch)], [2, 3, 12]);
  assert.equal(addedLines(undefined), null);
});

test('only-changed-lines skips rules the PR did not touch', async () => {
  const css = '.old { color: #777; background: #fff; }\n.new {\n  color: #000;\n  background: #888;\n}\n';
  const { env, client, comments } = setup({ 'a.css': css });
  client.changedFiles = async () => [{ filename: 'a.css', status: 'modified', patch: '@@ -2,3 +2,3 @@\n .new {\n-  color: #fff;\n+  color: #000;\n   background: #888;' }];
  process.env['INPUT_ONLY-CHANGED-LINES'] = 'true';
  try {
    assert.equal(await run({ env, client }), 0);
    assert.match(comments[0].body, /all 1 color pairs pass/);
    assert.doesNotMatch(comments[0].body, /\.old/);
  } finally {
    delete process.env['INPUT_ONLY-CHANGED-LINES'];
  }
});

test('only-changed-lines checks the whole file when GitHub gives no patch', async () => {
  const { env, client } = setup({ 'a.css': '.old { color: #777; background: #fff; }' });
  process.env['INPUT_ONLY-CHANGED-LINES'] = 'true';
  try {
    assert.equal(await run({ env, client }), 1);
  } finally {
    delete process.env['INPUT_ONLY-CHANGED-LINES'];
  }
});

test('talks to GITHUB_API_URL, as on GitHub Enterprise Server', async () => {
  const { env } = setup({});
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => (urls.push(url), { ok: true, json: async () => [] });
  try {
    await run({ env: { ...env, GITHUB_REPOSITORY: 'o/r', GITHUB_API_URL: 'https://ghe.example.com/api/v3' } });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.ok(urls.length > 0);
  assert.ok(urls.every((u) => u.startsWith('https://ghe.example.com/api/v3/repos/o/r/')), urls.join('\n'));
});

test('writes every checked pair to results-file', async () => {
  const { env, client } = setup({ 'a.css': '.x { color: #777; background: #fff; }\n.y { color: #000; background: #fff; font-size: 32px; }' });
  const dir = mkdtempSync(join(tmpdir(), 'xc-out-'));
  env.RUNNER_TEMP = dir;
  env.GITHUB_OUTPUT = join(dir, 'out');
  process.env.INPUT_COMMENT = 'false';
  try {
    await run({ env, client });
  } finally {
    delete process.env.INPUT_COMMENT;
  }
  const file = join(dir, 'x-contrast-results.json');
  assert.match(readFileSync(env.GITHUB_OUTPUT, 'utf8'), new RegExp(`results-file=${file.replace(/[.\\]/g, '\\$&')}`));
  const data = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(data.level, 'AA');
  assert.equal(data.checked, 2);
  assert.equal(data.failures, 1);
  assert.deepEqual(data.results[0], {
    file: 'a.css', line: 1, selector: '.x', text: '#777', background: '#fff', large: false, ratio: 4.48, pass: false, suggestion: '#767676',
  });
  assert.equal(data.results[1].large, true);
  assert.equal(data.results[1].pass, true);
});

test('a push checks the files it changed, without a comment', async () => {
  const { env, client, comments } = setup({ 'a.css': '.x { color: #777; background: #fff; }' });
  writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify({ before: 'b1', after: 'a2' }));
  const calls = [];
  client.pushedFiles = async (before, after) => {
    calls.push([before, after]);
    return [{ filename: 'a.css', status: 'modified' }, { filename: 'gone.css', status: 'removed' }];
  };
  const refs = [];
  const read = client.fileContent;
  client.fileContent = async (path, ref) => (refs.push(ref), read(path));
  assert.equal(await run({ env, client }), 1);
  assert.deepEqual(calls, [['b1', 'a2']]);
  assert.deepEqual(refs, ['a2']);
  assert.equal(comments.length, 0);
});

test('a branch deletion push checks nothing', async () => {
  const { env, client } = setup({});
  writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify({ before: 'b1', after: '0000000000000000000000000000000000000000' }));
  assert.equal(await run({ env, client }), 0);
});

test('ignore-selectors leaves out rules with those selectors', async () => {
  const { env, client, comments } = setup({
    'a.css': '.logo { color: #fbbf24; background: #fff; }\nh1, .brand { color: #777; background: #fff; }\n.x { color: #000; background: #fff; }\n.logo-text { color: #777; background: #fff; }',
  });
  process.env['INPUT_IGNORE-SELECTORS'] = '.logo,\n.brand';
  try {
    assert.equal(await run({ env, client }), 1);
    assert.match(comments[0].body, /1 of 2 color pairs fail/);
    assert.match(comments[0].body, /\.logo-text/);
  } finally {
    delete process.env['INPUT_IGNORE-SELECTORS'];
  }
});
