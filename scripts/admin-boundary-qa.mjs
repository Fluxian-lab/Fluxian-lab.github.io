import assert from 'node:assert/strict';
import { createAdminServer, checkFile } from './admin-server.mjs';
import { editorGateway, adminHeaders } from './lib/admin-boundary.mjs';

// Never access gh, real files or live credentials in this test.
const server = createAdminServer(0, async () => ({ ok: true }));
await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
try {
  const origin = 'http://127.0.0.1:' + server.address().port;
  const headers = { 'Content-Type': 'application/json', 'X-Fluxian': '1', origin };
  const post = { method: 'POST', headers, body: '{}' };
  for (const [url, options, status] of [
    ['/admin/resources/', {}, 200],
    ['/admin/resources/theme.js', {}, 200],
    ['/api/connect', post, 200],
    ['/api/connect', { ...post, headers: { ...headers, origin: 'https://example.invalid' } }, 403],
    ['/api/connect', { ...post, headers: { ...headers, 'X-Fluxian': '' } }, 403],
    ['/missing', {}, 404],
    ['/admin/', { method: 'PUT' }, 405],
  ]) {
    const r = await fetch(origin + url, options);
    assert.equal(r.status, status);
    for (const [key, value] of Object.entries(adminHeaders)) assert.equal(r.headers.get(key), value, key);
    await r.arrayBuffer();
  }
} finally {
  server.close();
}
const repo = 'repos/test/site',
  head = 'a'.repeat(40),
  tree = 'b'.repeat(40),
  file = 'c'.repeat(40),
  newTree = 'd'.repeat(40),
  commit = 'e'.repeat(40);
const fake = async (path, body, method) => {
  if (path === '/git/ref/heads/test') return { object: { sha: head } };
  if (path === '/git/refs/heads/test' && method === 'PATCH') {
    assert.deepEqual(body, { sha: commit, force: false });
    return { ok: true };
  }
  return { sha: { '/git/blobs': file, '/git/trees': newTree, '/git/commits': commit }[path] };
};
const gateway = editorGateway({
  api: fake,
  repo,
  branch: 'test',
  study: (p) => p === 'fixture.txt',
  checkFile,
  checkText: () => {},
  snapshot: async () => ({ head, tree }),
});
const send = (path, body, method = 'POST') => gateway({ path: '/' + repo + '/git/' + path, method, body });
const entry = { type: 'blob', mode: '100644', path: 'public/study-materials/fixture.txt' };
const order = { ...entry, path: 'study-order.json', content: JSON.stringify({ files: ['fixture.txt'], folders: [] }) };
await assert.rejects(send('refs/heads/main', { sha: commit, force: false }, 'PATCH'));
await assert.rejects(
  send('trees', { base_tree: tree, tree: [order, { ...entry, path: 'unrelated.json', sha: null }] }),
);
await send('blobs', { path: entry.path, content: 'Zml4dHVyZQ==', encoding: 'base64' });
await send('trees', { base_tree: tree, tree: [order, { ...entry, sha: file }] });
await send('commits', { parents: [head], tree: newTree, message: 'Update study archive\n\n[FLUXIAN:L1]' });
await assert.rejects(send('refs/heads/main', { sha: commit, force: true }, 'PATCH'));
assert.ok((await send('refs/heads/main', { sha: commit, force: false }, 'PATCH')).ok);
console.log('Local editor headers, same-origin policy and simulated publish passed.');
