import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const astroRoots = ['src/components', 'src/pages'];
const allowedSaControl = new Set([
  'src/components/silicon-embers/ActionButton.astro',
  'src/components/silicon-embers/CopyButton.astro',
]);
const shellContentComponents = [
  'src/components/StudyLibrary.astro',
  'src/components/SiliconAshesHome.astro',
];
const staticBrandPages = [
  'src/pages/index.astro',
  'src/pages/en/index.astro',
  'src/pages/resources.astro',
  'src/pages/en/resources.astro',
];
const forbiddenLocalButtonSelectors = [
  '.gateway-link',
  '.primary-course-link',
  '.section-link',
  '.article-return a',
  '.template-return a',
  '.contact-board a',
  '.feed-actions a',
  '.signal-links a',
  '.resource-links a',
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && full.endsWith('.astro')) out.push(full);
  }
  return out;
}

function rel(file) {
  return path.relative(root, file).replaceAll(path.sep, '/');
}

function read(relative) {
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) {
    failures.push(`Missing required file: ${relative}`);
    return '';
  }
  return fs.readFileSync(file, 'utf8');
}

const failures = [];
const files = astroRoots.flatMap((dir) => walk(path.join(root, dir)));

for (const file of files) {
  const relative = rel(file);
  const source = fs.readFileSync(file, 'utf8');
  if (!allowedSaControl.has(relative) && /<[^>]+class(?::list)?=[^>]*\bsa-control\b/.test(source)) {
    failures.push(`${relative}: use ActionButton or ActionLinks instead of writing sa-control directly`);
  }

  for (const selector of forbiddenLocalButtonSelectors) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|\\n)\\s*${escaped}\\s*\\{`).test(source)) {
      failures.push(`${relative}: local button skin "${selector}" should live in src/styles/silicon-embers.css`);
    }
  }
}

for (const required of allowedSaControl) {
  if (!fs.existsSync(path.join(root, required))) failures.push(`Missing required component: ${required}`);
}

const layoutSource = read('src/layouts/SiliconEmbersLayout.astro');
const documentLayoutSource = read('src/layouts/DocumentLayout.astro');
if ((layoutSource.match(/<SiliconEmbersSiteFrame\b/g) ?? []).length !== 1) {
  failures.push('SiliconEmbersLayout must render exactly one SiliconEmbersSiteFrame');
}
if (
  !/faviconPath="\/assets\/brand\/favicon\.svg"/.test(layoutSource) ||
  !/<link rel="icon" href=\{faviconPath\}/.test(documentLayoutSource)
) {
  failures.push('SiliconEmbersLayout must expose the FLUXIAN favicon');
}
for (const relative of shellContentComponents) {
  if (/SiliconEmbersSiteFrame/.test(read(relative))) {
    failures.push(`${relative}: content components must not own the brand shell`);
  }
}

const siteFrameSource = read('src/components/silicon-embers/SiliconEmbersSiteFrame.astro');
if ((siteFrameSource.match(/<BrandNav\b/g) ?? []).length !== 1) {
  failures.push('SiliconEmbersSiteFrame must render exactly one BrandNav');
}
if ((siteFrameSource.match(/<SiliconEmbersFooter\b/g) ?? []).length !== 1) {
  failures.push('SiliconEmbersSiteFrame must render exactly one brand footer');
}
if (!siteFrameSource.includes("variant={isHome ? 'contact' : 'default'}")) {
  failures.push('site frame must select the contact footer on the brand home');
}
if (
  !/normalizePath\(Astro\.url\.pathname\)[\s\S]*normalizePath\(routePath\('brand-home', lang\)\)/.test(siteFrameSource)
) {
  failures.push('site frame must normalize home paths before selecting the footer variant');
}
if (!siteFrameSource.includes('brandNavigation(lang, isHome)') || !/routePath\('resources', lang\)/.test(read('src/lib/brandNavigation.ts'))) {
  failures.push('Brand navigation paths must be derived from the route contract');
}

const footerSource = read('src/components/silicon-embers/SiliconEmbersFooter.astro');
for (const marker of ["variant?: 'default' | 'contact'", "class:list={['sa-footer', 'fx-footer', variant]}"]) {
  if (!footerSource.includes(marker)) failures.push(`SiliconEmbersFooter is missing ${marker}`);
}

const homeCopySource = read('src/data/siliconEmbersHome.ts');
const homeSource = read('src/components/SiliconAshesHome.astro');
const manifestoSource = read('src/components/silicon-embers/BrandManifesto.astro');
const heroSource = read('src/components/silicon-embers/EmberHero.astro');

for (const removedHomeDependency of [
  'BrandManifesto',
  'WritingPreview',
  'MethodStrip',
  'SignalLinksSection',
]) {
  if (homeSource.includes(removedHomeDependency)) {
    failures.push(`brand home still depends on ${removedHomeDependency}`);
  }
}
const gravitySource = read('src/components/GravityBackground.astro');
const documentSource = read('src/layouts/DocumentLayout.astro');
if (
  (gravitySource.match(/<EmberField\b/g) ?? []).length !== 1 ||
  (documentSource.match(/<GravityBackground\b/g) ?? []).length !== 1 ||
  homeSource.includes('<EmberField') ||
  !homeSource.includes('editorial-home')
) {
  failures.push('All public pages must use one centrally managed gravity scene');
}
for (const [relative, destination] of [
  ['src/pages/observatory.astro', '/'],
  ['src/pages/en/observatory.astro', '/en/'],
]) {
  const source = read(relative);
  if (!source.includes(`Astro.redirect('${destination}', 301)`) || source.includes('<EmberHero')) {
    failures.push(`${relative}: retired observatory must redirect to the localized homepage`);
  }
}
if (homeSource.includes("routePath('observatory'")) {
  failures.push('Home must not advertise the retired observatory');
}

const editorialComponents = [
  ['src/components/BrandThemeGlyph.astro', 'theme-glyph'],
  ['src/components/silicon-embers/SiliconEmbersFooter.astro', 'footer-link'],
];
for (const [relative, className] of editorialComponents) {
  if (!read(relative).includes(className)) failures.push(`${relative}: missing editorial marker ${className}`);
}
if (heroSource.includes('hero-status') || heroSource.includes('field-note')) {
  failures.push('EmberHero must omit decorative status and field metadata');
}
for (const forbiddenHeroPattern of ['ActionButton', 'hero-actions', 'scroll-cue']) {
  if (heroSource.includes(forbiddenHeroPattern)) failures.push(`EmberHero still includes ${forbiddenHeroPattern}`);
}
for (const requiredHeroMarker of ['hero-primary', 'hero-secondary']) {
  if (!heroSource.includes(requiredHeroMarker)) failures.push(`EmberHero is missing ${requiredHeroMarker}`);
}
if (heroSource.includes('hero-record') || heroSource.includes('record-state')) {
  failures.push('EmberHero must remove the multi-column observation record');
}
if (!/font-size:\s*clamp\([^;]+5\.2rem\)/.test(heroSource)) {
  failures.push('Hero display text must cap at 5.2rem');
}
for (const [relative, marker] of [
  ['src/components/silicon-embers/BrandManifesto.astro', 'principle-trace'],
  ['src/components/silicon-embers/MethodStrip.astro', 'method-track'],
  ['src/components/silicon-embers/SignalLinksSection.astro', 'resource-record'],
]) {
  if (!read(relative).includes(marker)) failures.push(`${relative}: missing precision marker ${marker}`);
}
for (const forbidden of ['7.4rem', '6.3rem']) {
  if (
    [manifestoSource].some((source) =>
      source.includes(forbidden),
    )
  ) {
    failures.push(`Poster-scale section cap ${forbidden} must be removed`);
  }
}
for (const [relative, marker] of [
  ['src/components/silicon-embers/BrandNav.astro', 'archive-index'],
  ['src/components/silicon-embers/SiliconEmbersFooter.astro', 'archive-note'],
]) {
  if (read(relative).includes(marker)) failures.push(`${relative}: decorative label ${marker} must be omitted`);
}

const navBlocks = [...homeCopySource.matchAll(/nav:\s*\[([\s\S]*?)\],/g)].map((match) => match[1]);
const expectedNavLabels = [
  ['主站', '资源', '作品', '实验室'],
  ['Home', 'Resources', 'Projects', 'Labs'],
];
if (navBlocks.length !== expectedNavLabels.length) {
  failures.push('Brand copy must define exactly one Chinese and one English primary nav');
} else {
  navBlocks.forEach((block, index) => {
    const labels = [...block.matchAll(/label:\s*'([^']+)'/g)].map((match) => match[1]);
    if (JSON.stringify(labels) !== JSON.stringify(expectedNavLabels[index])) {
      failures.push(`Brand primary nav ${index + 1} must contain only ${expectedNavLabels[index].join('/')}`);
    }
  });
}

const actionButtonSource = read('src/components/silicon-embers/ActionButton.astro');
if (!/type ButtonVariant = 'default' \| 'primary' \| 'text';/.test(actionButtonSource)) {
  failures.push('ActionButton variants must be exactly default/primary/text');
}
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  if (/variant=(?:"|')?(?:quiet|secondary)/.test(source)) {
    failures.push(`${rel(file)}: quiet/secondary button variants are not supported`);
  }
}
if (/variant:\s*'(?:quiet|secondary)'/.test(homeCopySource)) {
  failures.push('Brand data must use only default/primary/text control variants');
}

for (const relative of ['src/pages/resources.astro', 'src/pages/en/resources.astro']) {
  const source = read(relative);
  if (!source.includes('<StudyLibrary lang={lang} />') || /ResourceTemplatePage|ResourcesHub/.test(source)) {
    failures.push(relative + ': resource page must contain only the study archive');
  }
}
for (const relative of ['src/pages/resources/[slug].astro', 'src/pages/en/resources/[slug].astro', 'src/data/siliconAshesResources.ts']) {
  if (fs.existsSync(path.join(root, relative))) failures.push(relative + ': obsolete resource template remains');
}

for (const relative of staticBrandPages) {
  const source = read(relative);
  if (!/routePath\(routeId, lang\)/.test(source) || !/routeAlternatePath\(routeId, lang\)/.test(source)) {
    failures.push(`${relative}: static canonical and alternate paths must come from RouteId`);
  }
}

const routes = JSON.parse(read('src/data/routes.json'));
for (const route of routes.filter((entry) => entry.domain === 'compatibility')) {
  if (route.canonical || route.sitemap || route.pwa) {
    failures.push(`${route.id}: compatibility routes must be excluded from canonical, sitemap, and PWA lists`);
  }
}

const sharedControlCss = read('src/styles/silicon-embers.css');
const gravityCss = read('src/styles/gravity.css');
const emberHeroSource = read('src/components/silicon-embers/EmberHero.astro');
if (!/\.sa-shell \.sa-control\s*\{/.test(sharedControlCss) || !/\.sa-control:focus-visible/.test(sharedControlCss)) {
  failures.push('ActionButton and CopyButton must share themed control and visible focus styles');
}
if (/circle at 72% 48%/.test(sharedControlCss)) {
  failures.push('light theme black-hole wash must follow the centered gravity variables');
}
const editorialPalette = ['#e1edf6', '#f0f8ff', '#1c354c', '#315e7c', '#fafcfe', '#202c38', '#c89b52', '#f0b35a', '#8e4f35', '#26343d', '#3c627e', '#6f91ad'];
const lowerBrandCss = (sharedControlCss + read('src/styles/global.css')).toLowerCase();
for (const color of editorialPalette) {
  if (!lowerBrandCss.includes(color)) failures.push(`Brand palette is missing ${color}`);
}
for (const token of ['--amber:', '--rust:', '--steel:']) {
  if (!sharedControlCss.includes(token)) failures.push(`Brand palette is missing ${token}`);
}
if (/#(?:fff|ffffff)\b/i.test(sharedControlCss)) {
  failures.push('Brand shell must use bone white instead of pure white');
}
for (const marker of ['.ember-hero::after', 'var(--steel)', 'var(--rust)', 'carbon-reflection']) {
  if (!emberHeroSource.includes(marker)) failures.push(`Ember hero material system is missing ${marker}`);
}
if (sharedControlCss.includes('visibility: hidden !important')) {
  failures.push('Light mode must translate the gravity field instead of hiding it');
}
for (const token of ['--font-sans:', '--font-display:', '--font-mono:', '--display-section-max: 3.4rem']) {
  if (!sharedControlCss.includes(token)) failures.push(`Brand typography is missing ${token}`);
}
const brandTypefaceFiles = [
  'src/styles/silicon-embers.css',
  'src/styles/course.css',
  ...shellContentComponents,
  ...files.map(rel).filter((relative) => relative.startsWith('src/components/silicon-embers/')),
];
for (const relative of new Set(brandTypefaceFiles)) {
  const source = read(relative);
  if (/Satoshi|Source Han Serif SC|Songti SC/.test(source)) {
    failures.push(`${relative}: declares an unavailable brand font`);
  }
}
if (!/\.event-horizon::after\s*\{[^}]*background:\s*#283440/s.test(gravityCss)) {
  failures.push('Light-mode event horizon must remain one flat graphite plane');
}

const emberCanvasSource = read('src/components/silicon-embers/emberFieldCanvas.ts');
const emberFieldSource = read('src/components/silicon-embers/EmberField.astro');
for (const forbidden of [/max\(-6vw/, /inset:\s*0\s+-20vw/, /inset:\s*0\s+-49vw/]) {
  if (forbidden.test(emberFieldSource)) failures.push(`EmberField contains out-of-bounds geometry: ${forbidden}`);
}
if (!/overflow:\s*clip/.test(emberFieldSource)) {
  failures.push('EmberField must clip visual layers to the hero bounds');
}
if (!/--hole-x:\s*50%/.test(emberFieldSource) || !/--hole-y:\s*50%/.test(emberFieldSource)) {
  failures.push('black hole must be centered at 50% / 50%');
}
if (!/--hole-size:\s*min\(42vw,\s*560px\)/.test(emberFieldSource)) {
  failures.push('desktop black hole must use the larger 560px cap');
}
const eventHorizonRules = [...emberFieldSource.matchAll(/\.event-horizon\s*\{([\s\S]*?)\}/g)].map((match) => match[1]);
if (!eventHorizonRules.some((rule) => rule.includes('radial-gradient') && rule.includes('inset'))) {
  failures.push('event horizon must include tonal depth instead of a flat black center');
}
const stageAfterRules = [...emberFieldSource.matchAll(/\.ember-stage::after\s*\{([\s\S]*?)\}/g)].map(
  (match) => match[1],
);
if (stageAfterRules.some((rule) => rule.includes('linear-gradient(90deg'))) {
  failures.push('gravity overlay must not darken only the left half of a centered black hole');
}
for (const className of ['gravity-veil', 'accretion-disc', 'photon-ring', 'event-horizon']) {
  if (!emberFieldSource.includes(className)) failures.push(`EmberField is missing ${className}`);
}
for (const className of ['depth-far', 'depth-rear', 'depth-event', 'depth-front', 'depth-near']) {
  if (!emberFieldSource.includes(className)) failures.push(`EmberField is missing depth plane ${className}`);
}
for (const className of ['orbital-guide', 'disc-filament', 'disc-rim']) {
  if (!emberFieldSource.includes(className)) failures.push(`EmberField is missing precision detail ${className}`);
}
if (emberFieldSource.includes('field-caption')) {
  failures.push('EmberField must leave field metadata to the hero text layer');
}
for (const contract of [
  "type ParticleBand = 'far' | 'mid' | 'near'",
  'const createSeededRandom',
  'band: ParticleBand',
]) {
  if (!emberCanvasSource.includes(contract)) failures.push(`Ember canvas is missing ${contract}`);
}
if ((emberFieldSource.match(/data-ember-canvas/g) ?? []).length !== 1) {
  failures.push('EmberField must render exactly one particle canvas');
}
if (/drawGravityLens|drawEventHorizon/.test(emberCanvasSource)) {
  failures.push('Ember canvas must draw particles only; CSS owns the gravity lens and event horizon');
}
if (!/const PARTICLE_LIMIT = 64;/.test(emberCanvasSource)) {
  failures.push('Ember canvas particle budget must remain at 64');
}
for (const contract of ['let gravityField:', 'const updateGravityField', 'ResizeObserver']) {
  if (!emberCanvasSource.includes(contract)) failures.push(`Ember canvas geometry cache is missing ${contract}`);
}
for (const [start, end, label] of [
  ['const createParticle', 'const emit', 'createParticle'],
  ['const draw =', 'const renderStatic', 'draw'],
]) {
  const startIndex = emberCanvasSource.indexOf(start);
  const endIndex = emberCanvasSource.indexOf(end, startIndex + start.length);
  if (startIndex === -1 || endIndex === -1) {
    failures.push(`Ember canvas is missing the ${label} source segment`);
  } else if (emberCanvasSource.slice(startIndex, endIndex).includes('getBoundingClientRect')) {
    failures.push(`Ember canvas ${label} must not read layout geometry`);
  }
}
for (const contract of ['const PARTICLE_GAIN = 1.2;', 'const createGlowSprite', 'const glowSprites']) {
  if (!emberCanvasSource.includes(contract)) failures.push(`Ember canvas glow cache is missing ${contract}`);
}
{
  const startIndex = emberCanvasSource.indexOf('const drawParticle');
  const endIndex = emberCanvasSource.indexOf('const draw =', startIndex);
  if (startIndex === -1 || endIndex === -1) {
    failures.push('Ember canvas is missing the drawParticle source segment');
  } else if (emberCanvasSource.slice(startIndex, endIndex).includes('shadowBlur')) {
    failures.push('Ember particles must use cached glow instead of real-time shadowBlur');
  }
}
if (
  !/visibilitychange/.test(emberCanvasSource) ||
  !/IntersectionObserver/.test(emberCanvasSource) ||
  !/cleanup/.test(emberCanvasSource)
) {
  failures.push('Ember canvas must pause offscreen/hidden animation and clean up observers');
}

const notFoundSource = read('src/pages/404.astro');
if (
  !/SiliconEmbersLayout/.test(notFoundSource) ||
  /SiliconEmbersSiteFrame|<!doctype html>|<html\b/.test(notFoundSource)
) {
  failures.push('404 page must use the shared SiliconEmbersLayout document/runtime shell');
}

const profileSource = read('src/components/resume/ProfilePage.astro');
const resumeSource = read('src/components/resume/ResumePage.astro');
for (const [relative, source] of [
  ['src/components/resume/ProfilePage.astro', profileSource],
  ['src/components/resume/ResumePage.astro', resumeSource],
]) {
  if (/copy\.abilities|item\.abilities|class="tags"/.test(source)) {
    failures.push(`${relative}: repeats project capabilities or tags`);
  }
}
for (const marker of ['compact-award', 'skill-line', 'research-tags']) {
  if (!profileSource.includes(marker)) failures.push(`ProfilePage is missing ${marker}`);
}
if (!/\.profile-sections\s*>\s*section\s*\{[^}]*\bpadding:\s*0;/.test(profileSource)) {
  failures.push('ProfilePage must not stack global section padding inside its editorial grid');
}
if (
  (profileSource.match(/id="contact"/g) ?? []).length !== 1 ||
  !/<aside class="profile-hero" id="about">[\s\S]*?<div class="profile-card-copy" id="contact">/.test(profileSource)
) {
  failures.push('ProfilePage must expose exactly one contact anchor on the hero card');
}
for (const collection of ['data.achievements.map', 'data.skills.map', 'data.research.areas.map']) {
  if (!profileSource.includes(collection)) failures.push(`ProfilePage must retain the full ${collection} collection`);
}
if (!profileSource.includes('href={`${base}/projects`}')) failures.push('ProfilePage must link to the full project archive');
const baseLayoutSource = read('src/layouts/BaseLayout.astro');
const navSource = read('src/components/silicon-embers/BrandNav.astro');
const printLayoutSource = read('src/layouts/PrintLayout.astro');
if (!printLayoutSource.includes('<BrandNav') || /secondaryLinks|secondary-toggle|secondary-nav/.test(navSource)) {
  failures.push('Every public page must use the homepage masthead without secondary variants');
}
if (!baseLayoutSource.includes('<BrandNav') || !navSource.includes('<BrandLockup') || !navSource.includes('<HeaderTools')) {
  failures.push('Public layouts must share the same BrandNav and header tools');
}
if (!read('src/components/HeaderTools.astro').includes('<BrandThemeGlyph') || !read('src/components/HeaderTools.astro').includes('<SearchTrigger')) {
  failures.push('Header tools must reuse the common theme and search components');
}
if (!baseLayoutSource.includes('<SiliconEmbersFooter') || !baseLayoutSource.includes('brandNavigation(lang)')) {
  failures.push('Profile and portfolio pages must reuse the shared footer and navigation data');
}
if (!homeSource.includes('<BrandMotto') || !read('src/components/BrandMotto.astro').includes('David Hilbert')) {
  failures.push('The brand motto must be attributed to Hilbert');
}
if (
  !/faviconPath="\/assets\/brand\/favicon\.svg"/.test(baseLayoutSource) ||
  !/ogImagePath="\/silicon-ashes\/logo\.jpg"/.test(baseLayoutSource)
) {
  failures.push('BaseLayout must use the shared brand mark for favicon and social preview, not a portrait');
}

if (failures.length) {
  console.error(JSON.stringify({ failures }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({ failures: [], checked: files.length }, null, 2));
