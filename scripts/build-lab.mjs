// Maintain one self-contained source for development and downloads. Only the
// deployed page splits out immutable assets. Both documents must pass securePages.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDownloads } from './lib/portable-labs.mjs';

export function buildLab(root) {
  const directory = join(root, 'labs/distillation');
  const file = join(directory, 'index.html');
  const output = join(root, '_astro');
  mkdirSync(output, { recursive: true });
  function emit(name, extension, content) {
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
    const asset = 'lab-' + name + '.' + hash + '.' + extension;
    writeFileSync(join(output, asset), content);
    return '/_astro/' + asset;
  }

  // The header link must never offer the network-dependent shell as the download.
  const original = readFileSync(file, 'utf8');
  const standalone = original.replace(
    'href="/labs/distillation/index.html" download=',
    'href="/labs/distillation/standalone.html" download=',
  );
  if (standalone === original) throw Error('Missing single-file laboratory download');
  writeFileSync(
    join(directory, 'standalone.html'),
    standalone.replace('</head>', '<meta name="robots" content="noindex"></head>'),
  );

  // Native @font-face selection loads only the weights and math symbols in use.
  let fonts = 0;
  const scripts = [];
  let earlyModel;
  const page = standalone
    .replace(/url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/g, (_, data) => {
      const bytes = Buffer.from(data, 'base64');
      if (bytes.toString('ascii', 0, 4) !== 'wOF2') throw Error('Bad lab font');
      fonts++;
      return 'url("' + emit('font', 'woff2', bytes) + '")';
    })
    .replace(/<script data-lab="(katex|model|workbench)">([\s\S]*?)<\/script>/g, (_, name, source) => {
      scripts.push(name);
      const src = emit(name, 'js', source);
      if (name === 'model') earlyModel = '<link rel="preload" as="script" fetchpriority="high" href="' + src + '">';
      return '<script defer src="' + src + '"></script>';
    });
  // The workbench supplies the initial model parameters before DOMContentLoaded.
  if (!fonts || scripts.join() !== 'katex,model,workbench') throw Error('Incomplete lab or unexpected script order');
  writeFileSync(file, page.replace('<head>', '<head>' + earlyModel));
  console.log('[lab] emitted', fonts, 'fonts and', scripts.length, 'ordered scripts');
}

export const labIntegration = () => ({
  name: 'fluxian-distillation-lab',
  hooks: { 'astro:build:done': async ({ dir }) => {
    const root=fileURLToPath(dir);
    buildLab(root);
    await buildDownloads(root);
  } },
});
