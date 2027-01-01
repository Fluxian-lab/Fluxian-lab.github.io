// Resolve the CSP from the actual static HTML, after Astro/Vite have emitted it.
// Nothing here assumes that GitHub Pages reads an _headers file.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';

const guard = "if(window.self!==window.top){document.documentElement.style.setProperty('display','none','important')}";
const digest = (code) => "'sha256-" + createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64') + "'";
function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes || []) yield* elements(child);
}
function inspect(root, file) {
  const html = readFileSync(join(root, file), 'utf8');
  const nodes = [...elements(parse(html, { sourceCodeLocationInfo: true }))];
  const head = nodes.find((n) => n.tagName === 'head')?.sourceCodeLocation?.startTag?.endOffset;
  if (!head && !/^<!doctype html><title>Redirecting/i.test(html)) throw Error('Expected <head>: ' + file);
  const hashes = new Set([digest(guard)]);
  const remove = [];
  for (const node of nodes) {
    const a = Object.fromEntries(node.attrs.map((x) => [x.name, x.value]));
    const loc = node.sourceCodeLocation;
    if (
      node.tagName === 'meta' &&
      (a['http-equiv']?.toLowerCase() === 'content-security-policy' || a.name === 'referrer' || a.charset)
    )
      remove.push(loc);
    if (node.tagName === 'base' || Object.keys(a).some((k) => /^on[a-z]+$/.test(k)))
      throw Error('Unexpected base or event attribute: ' + file);
    if (node.tagName !== 'script' || a.type === 'application/ld+json') continue;
    if (a.src !== undefined) {
      const url = new URL(a.src, 'https://fluxian-lab.github.io/');
      if (url.origin !== 'https://fluxian-lab.github.io' || !/^\/(?:scripts|_astro)\//.test(url.pathname))
        throw Error('Unexpected script source: ' + file);
    } else {
      // Only audited layout scripts and the self-contained laboratory use inline JS.
      if (
        file !== 'labs/distillation/index.html' &&
        file !== 'labs/distillation/standalone.html' &&
        !(a['data-offline-lab']==='equipment' && /^labs\/(?:heat-exchanger|unit-operations)\/standalone\.html$/.test(file)) &&
        !['data-theme-init', 'data-theme-runtime', 'data-pwa-runtime', 'data-astro-rerun'].some((k) => k in a)
      )
        throw Error('Unreviewed inline script in ' + file);
      hashes.add(digest(html.slice(loc.startTag.endOffset, loc.endTag.startOffset)));
    }
  }
  let stripped = html;
  for (const { startOffset, endOffset } of remove.sort((a, b) => b.startOffset - a.startOffset))
    stripped = stripped.slice(0, startOffset) + stripped.slice(endOffset);
  return { file, head: head ?? html.indexOf('>') + 1, hashes, stripped, shell: html.includes('data-theme-init') };
}

export function securePages(root) {
  // Keep the local editor in the source checkout, never in the Pages artifact.
  if (!existsSync(join(root, 'index.html')) || !existsSync(join(root, 'build-meta.json')))
    throw Error('Invalid output');
  rmSync(join(root, 'admin'), { recursive: true, force: true });
  for (const forbidden of ['write', '_internal', 'api', 'assets/evidence/private']) {
    if (existsSync(join(root, forbidden))) throw Error('Private output: ' + forbidden);
  }
  const pages = readdirSync(root, { recursive: true })
    .filter((p) => p.endsWith('.html'))
    .map((p) => inspect(root, p.replaceAll('\\', '/')));
  // ClientRouter swaps documents in-place. Give the shared layout a stable hash list.
  const shared = new Set(pages.filter((p) => p.shell).flatMap((p) => [...p.hashes]));
  for (const { file, head, hashes, stripped, shell } of pages) {
    const analytics = shell ? ' https://cloud.umami.is/script.js' : '';
    const endpoints = shell ? ' https://cloud.umami.is https://gateway.umami.is' : '';
    const policy = [
      "default-src 'none'",
      "base-uri 'none'",
      "object-src 'none'",
      "script-src 'self'" + analytics + ' ' + [...(shell ? shared : hashes)].sort().join(' '),
      "script-src-attr 'none'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'" + endpoints,
      "frame-src 'none'",
      "media-src 'self'",
      "worker-src 'self'",
      "manifest-src 'self'",
      "form-action 'self'",
      'upgrade-insecure-requests',
    ].join('; ');
    // A best-effort framed-view guard cannot replace the HTTP frame-ancestors header.
    const prefix =
      '<meta charset="utf-8"><meta name="referrer" content="strict-origin-when-cross-origin">' +
      '<meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '"><script>' +
      guard +
      '</script>';
    writeFileSync(join(root, file), stripped.slice(0, head) + prefix + stripped.slice(head));
  }
  // Also emit a compatible template for hosts with native _headers support.
  // GitHub Pages does not apply it. Meta remains scoped per page group.
  const template = join(root, '_headers');
  const all = [...new Set(pages.flatMap((p) => [...p.hashes]))].sort().join(' ');
  const headers = readFileSync(template, 'utf8').replace("script-src 'self' ", "script-src 'self' " + all + ' ');
  writeFileSync(template, headers);
  console.log('[security] protected HTML documents:', pages.length);
}
export const securityIntegration = () => ({
  name: 'fluxian-public-security',
  hooks: { 'astro:build:done': ({ dir }) => securePages(fileURLToPath(dir)) },
});
