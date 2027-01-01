const CACHE = 'resume-v33';
const RUNTIME = 'fluxian-runtime-v33';
const SAVED = 'fluxian-saved-study-v1';
const SHELL_ASSETS = []; // Populated from emitted HTML and Vite imports at build time.
const coreAssets = new Set(SHELL_ASSETS);
const ROUTE_CONTRACT = '/route-contract.json';
const OFFLINE = '/offline.html';
const CACHEABLE_PREFIXES = ['/assets/', '/styles/', '/_astro/', '/silicon-ashes/courses/ai-research-efficiency/'];
const BYPASS_PREFIXES = ['/admin/', '/write/'];
const MAX_ENTRY_BYTES = 5 * 1024 * 1024;
const MAX_RUNTIME_ENTRIES = 20; // 20 entries × 5 MiB = at most 100 MiB of response bodies.
const studyWrites = new Map();
// Lab modules keep their public URLs. A previous release can still be
// fresh in the browser's HTTP cache after the user accepts an update.
const checkedLabs = new Set();
let writes = Promise.resolve();

async function parseRouteContract(response) {
  if (!response.ok) throw new Error('Route contract unavailable');
  const payload = await response.json();
  if (payload?.version !== 1 || !Array.isArray(payload.appShell) ||
      payload.appShell.some((route) => typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//'))) {
    throw new Error('Route contract payload is invalid');
  }
  return payload.appShell;
}

function isBypassed(url) {
  return BYPASS_PREFIXES.some((prefix) => url.pathname === prefix.slice(0, -1) || url.pathname.startsWith(prefix));
}

function isStudyFile(url) {
  return url.origin === location.origin && !url.search && !url.hash &&
    url.pathname.startsWith('/study-materials/') &&
    /\.(pdf|docx|pptx|xlsx|txt|md|zip|png|jpe?g)$/i.test(url.pathname);
}

function mayCache(request, url) {
  if (url.search) return false;
  return !request.headers.has('Range') &&
    !/\.(pdf|zip|docx|pptx|xlsx|mp4|webm|glb|gltf)$/i.test(url.pathname);
}

async function installShell() {
  const response = await fetch(ROUTE_CONTRACT, { cache: 'no-store' });
  const appShell = await parseRouteContract(response.clone());
  const cache = await caches.open(CACHE);
  const paths = new Set([...appShell, OFFLINE, '/styles/brand-fonts.css', ...coreAssets]);
  paths.delete(ROUTE_CONTRACT);
  // Reuse both the contract we actually validated and immutable chunks already in the HTTP cache.
  const requests = [...paths].map(path =>
    new Request(path, { cache: path.startsWith('/_astro/') ? 'default' : 'no-cache' })
  );
  await Promise.all([cache.put(ROUTE_CONTRACT, response), cache.addAll(requests)]);
}

self.addEventListener('install', (event) => {
  event.waitUntil(installShell());
  // Do not skipWaiting automatically: open readers keep their current worker.
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) =>
      (/^resume-v\d+$/.test(key) && key !== CACHE) ||
      (/^fluxian-runtime-v\d+$/.test(key) && key !== RUNTIME)
    ).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function storeRuntime(request, response) {
  if (response.status !== 200 || response.type !== 'basic' || response.redirected ||
      /no-store|private/i.test(response.headers.get('Cache-Control') || '')) return;
  const length = Number(response.headers.get('Content-Length') || 0);
  if (length > MAX_ENTRY_BYTES) return;
  // Bound the decoded response, not just the compressed Content-Length.
  const reader = response.body?.getReader();
  if (!reader) return;
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ENTRY_BYTES) {
        void reader.cancel();
        return;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const headers = new Headers(response.headers);
  headers.delete('Content-Encoding');
  headers.set('Content-Length', String(size));
  const stored = new Response(new Blob(chunks), { status: 200, headers });
  const operation = writes.catch(() => {}).then(async () => {
    const cache = await caches.open(RUNTIME);
    await cache.delete(request);
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_RUNTIME_ENTRIES + 1))) await cache.delete(key);
    await cache.put(request, stored);
  });
  writes = operation.catch(() => {});
  await operation;
}

async function savedResponse(request, url) {
  const response = await caches.match(url.href, { cacheName: SAVED }).catch(() => undefined);
  if (!response) return fetch(request);
  const range = request.headers.get('Range');
  if (!range) return response;
  // PDF viewers may request single byte ranges.
  const blob = await response.blob();
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return new Response(null, {
    status: 416, headers: { 'Content-Range': 'bytes */' + blob.size },
  });
  const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(blob.size - 1, Number(match[2])) : blob.size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= blob.size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

async function cachedFallback(request, url, navigation) {
  const core = await caches.open(CACHE);
  if (mayCache(request, url)) {
    // Core files were stored by URL. Module requests additionally send Origin
    // (dev servers may emit Vary: Origin), so replay their original URL cache key.
    const cached = await core.match(url.href) || await caches.match(request, { cacheName: RUNTIME });
    if (cached) return cached;
  }
  if (!navigation) return Response.error();
  // Production canonicalizes /profile to /profile/, while the contract stores /profile.
  // Only the public archive is allowed to reuse a cached document across query strings.
  if (!url.search || /^\/(en\/)?resources\/?$/.test(url.pathname)) {
    const other = url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname + '/';
    const base = (url.search && await core.match(url.pathname)) || (other && await core.match(other));
    if (base) return base;
  }
  return await core.match(OFFLINE) || Response.error();
}

async function handleFetch(event, url) {
  const request = event.request;
  if (isStudyFile(url)) return savedResponse(request, url);
  const navigation = request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html');
  const eligible = mayCache(request, url);
  const immutable = eligible && !navigation && url.pathname.startsWith('/_astro/');
  const inShell = coreAssets.has(url.pathname) ||
    (navigation && coreAssets.has(url.pathname.replace(/\/$/, '')));
  if (immutable) {
    const cached = await caches.match(inShell ? url.href : request, { cacheName: inShell ? CACHE : RUNTIME }).catch(() => undefined);
    if (cached) return cached;
  }
  // No CacheStorage reads block online navigation or revalidation of stable URLs.
  const checkLab = eligible && request.cache === 'default' && url.pathname.startsWith('/labs/') &&
    (navigation || /\.(js|css|html)$/.test(url.pathname)) && !checkedLabs.has(url.pathname);
  let response;
  try {
    response = checkLab ? await fetch(request, { cache: 'no-cache' }) : await fetch(request);
    if (checkLab && response.status === 200 && !response.redirected) checkedLabs.add(url.pathname);
  } catch {
    return cachedFallback(request, url, navigation).catch(() => Response.error());
  }
  if (eligible && !inShell && response.status === 200 && !response.redirected &&
      Number(response.headers.get('Content-Length') || 0) <= MAX_ENTRY_BYTES &&
      (request.mode === 'navigate' || CACHEABLE_PREFIXES.some(prefix => url.pathname.startsWith(prefix)))) {
    event.waitUntil(storeRuntime(request, response.clone()).catch(() => {}));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || isBypassed(url)) return;
  event.respondWith(handleFetch(event, url));
});

// Explicit saves are separate from transient caching and survive site updates.
self.addEventListener('message', (event) => {
  const port = event.ports[0];
  if (!port) return;
  if (event.data?.type === 'FLUXIAN_ACTIVATE_UPDATE') {
    event.waitUntil((async () => {
      try {
        // Never replace another open reader or editor's active worker.
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (windows.some((client) => client.id !== event.source?.id)) {
          port.postMessage({ ok: false, reason: 'other-windows' });
          return;
        }
        // Only activate an installed worker whose core shell is already complete.
        if (!(await (await caches.open(CACHE)).match(OFFLINE))) throw new Error('Incomplete release');
        port.postMessage({ ok: true });
        await self.skipWaiting();
      } catch {
        port.postMessage({ ok: false, reason: 'unavailable' });
      } finally {
        port.close();
      }
    })());
    return;
  }
  if (event.data?.type === 'FLUXIAN_OFFLINE_STATUS') {
    port.postMessage({ ok: true });
    port.close();
    return;
  }
  if (!['FLUXIAN_SAVE_STUDY', 'FLUXIAN_REMOVE_STUDY'].includes(event.data?.type)) return;
  event.waitUntil((async () => {
    try {
      const url = new URL(event.data.href, location.origin);
      if (!isStudyFile(url)) throw new Error('Invalid study file');
      // Preserve command order across tabs, while unrelated files remain independent.
      const previous = studyWrites.get(url.href) || Promise.resolve();
      const operation = previous.catch(() => {}).then(async () => {
        const cache = await caches.open(SAVED);
        if (event.data.type === 'FLUXIAN_REMOVE_STUDY') return cache.delete(url.href);
        const response = await fetch(url.href, { cache: 'no-store' });
        if (response.status !== 200 || response.redirected || response.type !== 'basic' ||
            /text\/html/i.test(response.headers.get('Content-Type') || '')) throw new Error('File unavailable');
        await cache.put(url.href, response);
      });
      studyWrites.set(url.href, operation);
      try {
        await operation;
      } finally {
        if (studyWrites.get(url.href) === operation) studyWrites.delete(url.href);
      }
      port.postMessage({ ok: true });
    } catch {
      port.postMessage({ ok: false });
    } finally {
      port.close();
    }
  })());
});
