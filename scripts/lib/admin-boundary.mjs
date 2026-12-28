export const adminHeaders = {
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; script-src 'self'; script-src-attr 'none'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'",
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

const root = 'public/study-materials/';
const portfolio = 'src/data/portfolio.json';
const order = 'study-order.json';
const sha = (v) => typeof v === 'string' && /^[a-f0-9]{40}$/.test(v);
function check(ok) {
  if (!ok) throw Error('本机后台只允许读取指定资源或发布已校验的内容。请重新加载后重试。');
}

// Never forward an arbitrary URL, ref, tree or force flag supplied by the browser.
export function editorGateway({ api, repo, branch, study, checkText, checkFile, validateEditors, snapshot }) {
  const blobs = new Map(),
    trees = new Map(),
    commits = new Map();
  function remember(map, key, value) {
    check(sha(key));
    map.set(key, value);
    if (map.size > 10000) map.delete(map.keys().next().value);
  }
  return async ({ path, method = 'GET', body: b }) => {
    check(typeof path === 'string' && path.startsWith('/' + repo + '/'));
    const route = path.slice(repo.length + 1);
    if (method === 'GET') {
      if (route === '/git/ref/heads/main') return api('/git/ref/heads/' + branch);
      if (
        /^\/git\/(commits|blobs)\/[a-f0-9]{40}$/.test(route) ||
        /^\/actions\/runs\?head_sha=[a-f0-9]{40}$/.test(route)
      )
        return api(route);
      if (/^\/git\/trees\/[a-f0-9]{40}\?recursive=1$/.test(route)) {
        const result = await api(route);
        for (const e of result.tree)
          if (e.type === 'blob' && e.path.startsWith(root) && study(e.path.slice(root.length)))
            remember(blobs, e.sha, e.path.split('.').pop().toLowerCase());
        return result;
      }
      const prefix = '/commits?sha=main&per_page=15&path=';
      if (route.startsWith(prefix)) {
        const file = decodeURIComponent(route.slice(prefix.length));
        check(file.startsWith(root) && study(file.slice(root.length)));
        return api('/commits?sha=' + encodeURIComponent(branch) + '&per_page=15&path=' + encodeURIComponent(file));
      }
    }
    if (method === 'POST' && route === '/git/blobs') {
      check(
        b.path.startsWith(root) &&
          study(b.path.slice(root.length)) &&
          typeof b.content === 'string' &&
          b.encoding === 'base64',
      );
      checkFile(b.path, b.content);
      const result = await api(route, { content: b.content, encoding: 'base64' });
      remember(blobs, result.sha, b.path.split('.').pop().toLowerCase());
      return { sha: result.sha };
    }
    if (method === 'POST' && route === '/git/trees') {
      check(Array.isArray(b.tree) && b.tree.length > 0 && b.tree.length <= 10000);
      const base = await snapshot();
      check(b.base_tree === base.tree);
      const seen = new Set();
      const tree = b.tree.map((e) => {
        const p = e.path;
        check(!seen.has(p) && e.mode === '100644' && e.type === 'blob');
        seen.add(p);
        const entry = { path: p, mode: '100644', type: 'blob' };
        if (p === order || p === portfolio) {
          check(typeof e.content === 'string');
          checkText(e.content);
          const value = JSON.parse(e.content);
          if (p === portfolio) validateEditors({ ...base.data, [p]: value }, base.data);
          else check(Array.isArray(value.files) && value.files.every(study) && Array.isArray(value.folders));
          return { ...entry, content: e.content };
        }
        check(p.startsWith(root) && study(p.slice(root.length)));
        check(e.sha === null || (sha(e.sha) && blobs.get(e.sha) === p.split('.').pop().toLowerCase()));
        return { ...entry, sha: e.sha };
      });
      check(seen.has(portfolio) ? seen.size === 1 : seen.has(order));
      const result = await api(route, { base_tree: base.tree, tree });
      remember(trees, result.sha, base.head);
      return { sha: result.sha };
    }
    if (method === 'POST' && route === '/git/commits') {
      check(
        sha(b.tree) &&
          Array.isArray(b.parents) &&
          b.parents.length === 1 &&
          sha(b.parents[0]) &&
          trees.get(b.tree) === b.parents[0],
      );
      check(
        typeof b.message === 'string' &&
          /^(Update study archive|Update public content: src\/data\/portfolio\.json)\n\n\[FLUXIAN:L[123]\]$/.test(
            b.message,
          ),
      );
      const result = await api(route, { tree: b.tree, parents: b.parents, message: b.message });
      remember(commits, result.sha, b.parents[0]);
      return { sha: result.sha };
    }
    if (method === 'PATCH' && route === '/git/refs/heads/main') {
      check(b.force === false && sha(b.sha) && commits.has(b.sha));
      check((await api('/git/ref/heads/' + branch)).object.sha === commits.get(b.sha));
      const result = await api('/git/refs/heads/' + branch, { sha: b.sha, force: false }, 'PATCH');
      commits.delete(b.sha);
      return result;
    }
    check(false);
  };
}
