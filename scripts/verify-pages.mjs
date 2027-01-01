// Run after deployment: node scripts/verify-pages.mjs [expected commit SHA]
// Report real HTTP headers separately from markup and provider limitations.
import { createHash } from 'node:crypto';
import { parse } from 'parse5';
import assert from 'node:assert/strict';
const base = 'https://fluxian-lab.github.io';
const expected = process.argv[2];
const names = [
  'strict-transport-security',
  'content-security-policy',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'cross-origin-embedder-policy',
  'cache-control',
  'content-type',
  'access-control-allow-origin',
];
function* walk(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes || []) yield* walk(child);
}
const response = await fetch('http://fluxian-lab.github.io/', { redirect: 'manual' });
assert.ok(
  [301, 308].includes(response.status) && response.headers.get('location') === base + '/',
  'HTTPS redirect failed',
);
const routes = [
  '/build-meta.json',
  '/',
  '/en/',
  '/projects/',
  '/resources/',
  '/profile/',
  '/topics/',
  '/silicon-ashes/courses/ai-research-efficiency/',
  '/labs/distillation/',
  '/labs/distillation/standalone.html',
  '/labs/',
  '/en/labs/',
  '/labs/heat-exchanger/',
  '/labs/heat-exchanger/standalone.html',
  '/labs/worksheet.html',
  '/labs/unit-operations/',
  '/labs/unit-operations/standalone.html',
  '/404.html',
  '/offline.html',
  '/sw.js',
  '/route-contract.json',
  '/styles/site.css',
  '/admin/',
  '/admin/resources/',
];
const failures = [];
for (const route of routes) {
  const res = await fetch(base + route + (expected ? '?release=' + encodeURIComponent(expected) : ''), {
    redirect: 'manual',
  });
  const row = { route, status: res.status, ...Object.fromEntries(names.map((n) => [n, res.headers.get(n)])) };
  try {
    assert.equal(res.status, route.startsWith('/admin/') ? 404 : 200);
    assert.ok(Number(/max-age=(\d+)/i.exec(row['strict-transport-security'])?.[1]) >= 31536000, 'Missing HSTS');
    if (route === '/build-meta.json' && expected) assert.equal((await res.json()).commitHash, expected);
    if (route.endsWith('/') || route.endsWith('.html')) {
      assert.match(row['content-type'], /^text\/html/i);
      const doc = parse(await res.text());
      let policy;
      for (const node of walk(doc)) {
        const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]));
        if (node.tagName === 'meta' && attrs.name === 'referrer') row.metaReferrer = attrs.content;
        if (node.tagName === 'meta' && attrs['http-equiv']?.toLowerCase() === 'content-security-policy')
          policy = attrs.content;
        if (node.tagName === 'script') {
          assert.ok(policy, 'CSP must precede scripts');
          if (!attrs.src && attrs.type !== 'application/ld+json') {
            const hash = createHash('sha256')
              .update(node.childNodes.map((n) => n.value).join(''))
              .digest('base64');
            assert.ok(policy.includes("'sha256-" + hash + "'"), 'Inline script hash mismatch');
          }
        }
      }
      assert.ok(
        policy?.includes("object-src 'none'") &&
          policy.includes("base-uri 'none'") &&
          policy.includes("script-src-attr 'none'"),
      );
      assert.doesNotMatch(policy, /script-src [^;]*(unsafe-inline|unsafe-eval|data:|blob:)/);
      assert.equal(row.metaReferrer, 'strict-origin-when-cross-origin');
      row.metaPolicyVerified = true;
    }
  } catch (e) {
    failures.push([route, e.message]);
  } finally {
    if (!res.bodyUsed) await res.body?.cancel();
  }
  console.log(JSON.stringify(row));
}
if (failures.length) {
  console.error(failures);
  process.exitCode = 1;
}
