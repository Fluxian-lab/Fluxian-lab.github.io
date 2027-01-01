import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';
const read = (path) => readFile(path, 'utf8');
const common = `
:root{color-scheme:light;--bg:#e6eff6;--ink:#173248;--muted:#40596c;--accent:#315e7c;--primary-ink:#fff;--accent-soft:#345b7e12}
:root[data-theme=dark]{color-scheme:dark;--bg:#0a0c0e;--ink:#e6e1d7;--muted:#b2b4b3;--accent:#cbab70;--primary-ink:#100e0c;--accent-soft:#d6a85e16}
:root{--ember-strong:var(--accent);--rule-fine:color-mix(in srgb,var(--ink) 22%,transparent);--font-serif:Georgia,'Noto Serif SC','Songti SC','Microsoft YaHei',SimSun,serif}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 var(--font-serif)}
main,.lb-offline-head{width:min(92%,1320px);margin:auto}
.lb-offline-head{border-bottom:1px solid var(--rule-fine);display:flex;justify-content:space-between;align-items:center;min-height:64px;font:bold 14px/1.55 Consolas,monospace;letter-spacing:.12em}
#theme{color:var(--ink);font:14px/1.6 var(--font-serif);padding:6px 10px;background:none;border:1px solid var(--rule-fine);border-radius:4px;cursor:pointer}
a,h1,h2{color:var(--ink);margin:0}h1,h2{font-weight:600}
button,input,textarea,select{font:inherit}
@media print{main{width:100%}body{background:#fff;color:#111}}
`;
export function shell(title, style, body, js = '', direct = false) {
  const back = direct ? 'https://fluxian-lab.github.io/labs/' : js ? '../index.html' : 'index.html';
  return `<!doctype html><html lang="zh" data-theme="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">${direct ? '<meta name="robots" content="noindex">' : ''}<title>${title} | FLUXIAN-LAB</title>
<style>${common}${style}</style></head><body>
<header class="lb-offline-head"><a href="${back}" style="text-decoration:none">FLUXIAN-LAB</a><button id="theme">切换明暗</button></header>
<main>${body}</main><script data-offline-lab="equipment">
const root=document.documentElement;
try{root.dataset.theme=localStorage.getItem('resume-theme')||'dark'}catch{}
document.getElementById('theme').addEventListener('click',()=>{
  root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';
  try{localStorage.setItem('resume-theme',root.dataset.theme)}catch{}
});
${js.replaceAll(/<\/script/gi, '<\\/script')}
</script></body></html>`;
}

// The network download and the packaged files use the same HTML and code.
// Only the laboratory link differs when the document is outside a course folder.
export async function buildEquipment(save, direct = false) {
  const bench = await read('public/labs/shared/bench.css');
  for (const [slug, title] of [
    ['heat-exchanger', '列管换热器交互设计软件'],
    ['unit-operations', '化工原理单元操作交互实验软件'],
  ]) {
    const { outputFiles } = await build({
      stdin: {
        resolveDir: process.cwd(),
        contents: `
      import {start} from './public/labs/${slug}/app.js';
      start(document.getElementById('lab-bench'),new AbortController().signal,()=>import('./src/lib/labGraphics.ts'));
    `,
      },
      bundle: true,
      format: 'iife',
      charset: 'utf8',
      minify: true,
      write: false,
      target: 'es2022',
    });
    const code = '/* Includes OGL 1.0.11 (Unlicense) https://github.com/oframe/ogl */\n' + outputFiles[0].text;
    await save(
      slug,
      shell(
        title + ' V1.0',
        bench,
        '<div id="lab-bench" data-offline="true"' +
          (direct ? ' data-standalone="true"' : '') +
          ' class="lab-bench"><noscript>请启用 JavaScript。</noscript></div>',
        code,
        direct,
      ),
    );
  }
}

export async function buildDownloads(root) {
  await buildEquipment((slug, html) => writeFile(join(root, 'labs', slug, 'standalone.html'), html), true);
}
