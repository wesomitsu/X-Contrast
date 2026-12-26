export const MARKER = '<!-- x-contrast -->';

// Minimal GitHub REST client using fetch. `fetch` can be swapped in tests.
export function createClient({ token, repo, fetch = globalThis.fetch, api = 'https://api.github.com' }) {
  // On GitHub Enterprise Server the API lives on the server itself (GITHUB_API_URL).
  api = api.replace(/\/+$/, '');
  async function request(method, path, body, accept = 'application/vnd.github+json') {
    const res = await fetch(`${api}/repos/${repo}${path}`, {
      method,
      headers: {
        Accept: accept,
        Authorization: `Bearer ${token}`,
        'User-Agent': 'x-contrast',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw Object.assign(new Error(`GitHub API ${method} ${path} failed with ${res.status}`), { status: res.status });
    return accept.endsWith('raw') ? res.text() : res.json();
  }

  return {
    async changedFiles(pr) {
      const files = [];
      for (let page = 1; ; page++) {
        const batch = await request('GET', `/pulls/${pr}/files?per_page=100&page=${page}`);
        files.push(...batch);
        if (batch.length < 100) return files;
      }
    },

    // Files changed by a push: between two commits, or by one commit when
    // `before` is missing (a new branch). The compare API lists up to 300 files.
    async pushedFiles(before, after) {
      if (!before || /^0+$/.test(before)) return (await request('GET', `/commits/${after}`)).files ?? [];
      return (await request('GET', `/compare/${before}...${after}`)).files ?? [];
    },

    fileContent(path, ref) {
      const encoded = path.split('/').map(encodeURIComponent).join('/');
      return request('GET', `/contents/${encoded}?ref=${encodeURIComponent(ref)}`, null, 'application/vnd.github.raw');
    },

    // Keeps a single bot comment per PR: edits it if it exists, creates it otherwise.
    async upsertComment(pr, body) {
      const text = `${MARKER}\n${body}`;
      for (let page = 1; ; page++) {
        const comments = await request('GET', `/issues/${pr}/comments?per_page=100&page=${page}`);
        const mine = comments.find((c) => c.body?.startsWith(MARKER));
        if (mine) return request('PATCH', `/issues/comments/${mine.id}`, { body: text });
        if (comments.length < 100) break;
      }
      return request('POST', `/issues/${pr}/comments`, { body: text });
    },
  };
}
