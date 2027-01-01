import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

// A cold offline shell needs its actual Vite modules and CSS, including shared imports.
// Follow only local code references. Never traverse study links, media or font files.
function shellAssets(output) {
  const read = (path) => readFileSync(join(output, path), 'utf8');
  const { appShell } = JSON.parse(read('route-contract.json'));
  const assets = new Set([...appShell, '/search-index.json']);
  for (const route of appShell) {
    if (extname(route)) continue;
    const html = read(join(route, 'index.html'));
    for (const [, path] of html.matchAll(/(?:src|href)="(\/(?:_astro|scripts|styles)\/[\w.\/-]+\.(?:css|js))"/g)) {
      assets.add(path);
    }
  }
  // Set iteration also visits newly discovered chunks, once per path.
  for (const path of assets) {
    if (!path.endsWith('.js')) continue;
    for (const [, ref] of read(path).matchAll(
      /(?:from|import|import\(|new URL\()\s*["']((?:\.\.?\/|\/_astro\/)[\w./-]+\.js)["']/g,
    )) {
      const child = new URL(ref, 'https://build.invalid' + path).pathname;
      if (child.startsWith('/_astro/')) assets.add(child);
    }
  }
  return [...assets].sort();
}

export function stampPwaRelease(output = 'dist') {
  const file = resolve(output, 'sw.js');
  const meta = JSON.parse(readFileSync(resolve(output, 'build-meta.json'), 'utf8'));
  const version = Date.parse(meta.buildTime);
  if (!Number.isSafeInteger(version) || version <= 0) throw new Error('Invalid build version');
  const assets = shellAssets(output);
  const source = readFileSync(file, 'utf8');
  const stamped = source
    .replace(/const CACHE = 'resume-v\d+';/, `const CACHE = 'resume-v${version}';`)
    .replace(/const RUNTIME = 'fluxian-runtime-v\d+';/, `const RUNTIME = 'fluxian-runtime-v${version}';`)
    .replace(/const SHELL_ASSETS = \[.*?\];/, `const SHELL_ASSETS = ${JSON.stringify(assets)};`);
  if (
    !stamped.includes(`const CACHE = 'resume-v${version}';`) ||
    !stamped.includes(`const RUNTIME = 'fluxian-runtime-v${version}';`) ||
    !stamped.includes(`const SHELL_ASSETS = ${JSON.stringify(assets)};`)
  ) {
    throw new Error('Could not stamp release-specific caches');
  }
  writeFileSync(file, stamped);
  console.log('[pwa] release cache:', version, 'shell entries:', assets.length);
}

export const pwaReleaseIntegration = () => ({
  name: 'fluxian-pwa-release',
  hooks: { 'astro:build:done': ({ dir }) => stampPwaRelease(fileURLToPath(dir)) },
});
