// Run after the normal Astro build. Nothing from the administrative or account pages is bundled.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parse, serializeOuter } from 'parse5';
import { shell, buildEquipment } from './lib/portable-labs.mjs';

const out = resolve('output/labs-offline');
const read = (path) => readFile(path, 'utf8');
const save = async (folder, body) => {
  await mkdir(join(out, folder), { recursive: true });
  await writeFile(join(out, folder, 'index.html'), body);
  console.log(folder || 'labs', Buffer.byteLength(body), 'bytes');
};
function findIndex(node) {
  if (node.attrs?.some((a) => a.name === 'class' && a.value === 'lab-index')) return node;
  for (const child of node.childNodes ?? []) {
    const hit = findIndex(child);
    if (hit) return hit;
  }
}
const home = await read('dist/labs/index.html');
const cssFile = home.match(/href="(\/_astro\/LabIndex\.[^"]+\.css)"/)?.[1];
if (!cssFile) throw Error('Build the lab index with Astro first.');
// Rewrite only actual links. File routes and directory routes coexist in this menu.
function localizeLinks(node) {
  if (node.tagName === 'a') {
    const href = node.attrs.find((a) => a.name === 'href');
    if (!href) throw Error('Missing lab destination');
    if (href.value === '/labs/worksheet.html') href.value = '随堂记录.html';
    else {
      const matched = /^\/labs\/([a-z0-9-]+)\/([?#].*)?$/.exec(href.value);
      if (!matched) throw Error('Review offline destination: ' + href.value);
      href.value = matched[1] + '/index.html' + (matched[2] || '');
    }
  }
  for (const child of node.childNodes ?? []) localizeLinks(child);
}
const labIndex = findIndex(parse(home));
if (!labIndex) throw Error('Missing lab index');
localizeLinks(labIndex);
const index = serializeOuter(labIndex);
await save('', shell('化工原理实验室', await read('dist' + cssFile), index));
const sheet = await read('public/labs/worksheet.html');
const script = await read('public/scripts/lab-worksheet.js');
const external = '<script src="/scripts/lab-worksheet.js"></script>';
if (!sheet.includes(external)) throw Error('Check the student worksheet script URL.');
await writeFile(
  join(out, '随堂记录.html'),
  sheet.replace(external, () => '<script>' + script.replaceAll(/<\/script/gi, '<\\/script') + '</script>'),
);
await buildEquipment(save);
const tower = await read('public/labs/distillation/index.html');
const match = "if (!a.hasAttribute('download')) a.href = 'https://fluxian-lab.github.io' + a.getAttribute('href');";
if (!tower.includes(match)) throw Error('Review the tower offline navigation before packaging.');
await save(
  'distillation',
  tower.replace('@view-transition{navigation:auto}', '@view-transition{navigation:none}').replace(
    match,
    `if(a.getAttribute('href')==='/labs/' || a.classList.contains('sa-brand'))a.href='../index.html';
else ${match}`,
  ),
);
await writeFile(
  join(out, 'LICENSE.txt'),
  (await read('LICENSE')) +
    '\nOGL 1.0.11 · Unlicense · https://github.com/oframe/ogl\n' +
    (await read('node_modules/ogl/README.md')).split('## Unlicense').at(-1),
);
