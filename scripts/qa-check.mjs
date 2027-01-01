import { createAdminServer } from './admin-server.mjs';
import { chromium } from 'playwright';
import {
  containsEncodingCorruption,
  courseRoutes,
  hasFragmentTarget,
  localUrl,
  normalizePathname,
  pdfPageCount,
  previewBase,
  printRoutes,
  staticRouteLocales,
  withPreview,
} from './lib/contracts.mjs';

const SITE_URL = 'https://fluxian-lab.github.io';
const failures = [];
const routeResults = [];
const requestCache = new Map();
const printRouteIds = new Set(['resume-onepage', 'resume-academic', 'resume-career']);

function fail(message) {
  failures.push(message);
}

async function requestStatus(page, url) {
  const key = `${url.origin}${url.pathname}${url.search}`;
  if (!requestCache.has(key)) {
    requestCache.set(
      key,
      page.request
        .get(key, { failOnStatusCode: false, timeout: 8000 })
        .then((response) => response.status())
        .catch(() => 0),
    );
  }
  return requestCache.get(key);
}

async function checkLinks(page, route) {
  const links = await page.locator('a[href]').evaluateAll((anchors) =>
    anchors.map((anchor) => ({
      href: anchor.href,
      target: anchor.getAttribute('target') || '',
      rel: anchor.getAttribute('rel') || '',
    })),
  );

  for (const link of links) {
    if (link.target === '_blank' && (!/\bnoopener\b/i.test(link.rel) || !/\bnoreferrer\b/i.test(link.rel))) {
      fail(`${route}: target="_blank" link lacks noopener noreferrer (${link.href})`);
    }
    const url = localUrl(link.href);
    if (!url) continue;
    const status = await requestStatus(page, url);
    if (status >= 400 || status === 0) fail(`${route}: broken local link ${url.pathname} returned ${status}`);
    if (url.hash && !hasFragmentTarget(url)) fail(`${route}: missing fragment target ${url.pathname}${url.hash}`);
  }
}

async function checkMetadataAndShell(page, route) {
  const canonicalLinks = await page
    .locator('link[rel="canonical"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  if (canonicalLinks.length !== 1) fail(`${route.path}: expected one canonical link, found ${canonicalLinks.length}`);

  const expectedCanonical = new URL(route.path, SITE_URL).toString();
  const samePublicUrl = (actual, expected) => {
    if (!actual) return false;
    const actualUrl = new URL(actual);
    const expectedUrl = new URL(expected);
    return (
      actualUrl.origin.toLowerCase() === expectedUrl.origin.toLowerCase() &&
      normalizePathname(actualUrl) === normalizePathname(expectedUrl)
    );
  };
  if (route.canonical && !samePublicUrl(canonicalLinks[0], expectedCanonical)) {
    fail(`${route.path}: canonical is ${canonicalLinks[0]}; expected ${expectedCanonical}`);
  }
  if (!route.canonical && samePublicUrl(canonicalLinks[0], expectedCanonical)) {
    fail(`${route.path}: compatibility page must canonicalize to its maintained destination`);
  }

  const alternates = await page
    .locator('link[rel="alternate"][hreflang]')
    .evaluateAll((links) =>
      links.map((link) => ({ lang: link.getAttribute('hreflang'), href: link.getAttribute('href') })),
    );
  for (const lang of [route.lang, route.alternateLang]) {
    if (alternates.filter((alternate) => alternate.lang === lang).length !== 1) {
      fail(`${route.path}: expected one ${lang} alternate link`);
    }
  }
  if (route.canonical) {
    const expectedAlternate = new URL(route.alternatePath, SITE_URL).toString();
    if (!alternates.some(({ lang, href }) => lang === route.alternateLang && samePublicUrl(href, expectedAlternate))) {
      fail(`${route.path}: ${route.alternateLang} alternate does not match ${expectedAlternate}`);
    }
  }

  for (const [selector, label] of [
    ['script[data-theme-init]', 'theme initializer'],
    ['script[data-pwa-runtime]', 'PWA runtime'],
    ['link[rel="manifest"]', 'manifest link'],
  ]) {
    const count = await page.locator(selector).count();
    if (count !== 1) fail(`${route.path}: expected one ${label}, found ${count}`);
  }

  if (printRouteIds.has(route.id)) {
    if ((await page.locator('.gravity-background[data-gravity-profile="resume"]').count()) !== 1) {
      fail(`${route.path}: expected a shared background for the screen preview`);
    }
  }
  const brandShell = route.domain !== 'resume';
  const navSelector = '.sa-nav';
  const footerSelector = brandShell ? '.sa-footer' : 'footer[role="contentinfo"]';
  if ((await page.locator('.gravity-background').count()) !== 1) fail(`${route.path}: expected one shared gravity scene`);
  const navCount = await page.locator(navSelector).count();
  const footerCount = await page.locator(footerSelector).count();
  if (footerCount === 1 && /silicon[-\s]?embers|硅基余烬/i.test(await page.locator(footerSelector).innerText())) {
    fail(`${route.path}: legacy brand remains in public footer`);
  }
  if (navCount !== 1) fail(`${route.path}: expected one shared navigation, found ${navCount}`);
  if (navCount === 1) {
    const header = page.locator(navSelector);
    if (await header.evaluate((el) => !['none', 'normal'].includes(getComputedStyle(el, '::after').content)))
      fail(`${route.path}: redundant masthead underline remains`);
    const primaryLabels = await header.locator('.primary-nav .primary-link').allTextContents();
    const expected = route.lang === 'zh' ? ['主站', '资源', '作品', '实验室'] : ['Home', 'Resources', 'Projects', 'Labs'];
    if ((await header.locator('.brand-name').innerText()).trim() !== 'FLUXIAN-LAB') fail(`${route.path}: incorrect shared brand name`);
    const labels = await header.locator('.primary-nav .primary-link').allInnerTexts();
    if (primaryLabels.length !== expected.length || labels.some((label, index) => label.trim() !== expected[index]))
      fail(`${route.path}: primary navigation differs from home: ${labels.join(', ')}`);
    const labHref = route.lang === 'en' ? '/en/labs/' : '/labs/';
    if ((await header.locator(`.primary-nav a[href="${labHref}"]`).count()) !== 1)
      fail(`${route.path}: missing lab index link`);
    if (await header.locator('.secondary-toggle, .secondary-nav, #menuToggle, #navLinks').count())
      fail(`${route.path}: legacy secondary navigation remains`);
    if ((await header.locator('nav a').filter({ hasText: /^\s*(主站|Home)\s*$/ }).count()) !== 1)
      fail(`${route.path}: expected a labeled home navigation entry`);
    const controls = await header.locator('.fx-header-tools').evaluate((el) => {
      const theme = el.querySelector('[data-theme-toggle]');
      const search = el.querySelector('[data-command-open]');
      return !!theme && !!search && !!(theme.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    if (!controls) fail(`${route.path}: search must follow the theme switch`);
  }
  if (footerCount !== 1) fail(`${route.path}: expected one shared footer, found ${footerCount}`);
  else {
    const copyright = await page.locator(footerSelector + ' .footer-note').evaluate((el) => {
      const style = getComputedStyle(el);
      return { centered: style.textAlign === 'center', size: parseFloat(style.fontSize) };
    });
    if (!(await page.locator(footerSelector + ' .footer-note').innerText()).includes('FLUXIAN-LAB')) fail(`${route.path}: incorrect footer brand name`);
    if (!copyright.centered || copyright.size < 16) fail(`${route.path}: copyright is not enlarged and centered`);
  }
}

async function checkRoute(page, route) {
  const response = await page.goto(`${previewBase}${route.path}`, { waitUntil: 'load' });
  await page.waitForTimeout(120);
  const status = response?.status() ?? 0;
  const h1 = await page
    .locator('h1')
    .first()
    .innerText()
    .catch(() => '');
  const bodyText = await page
    .locator('body')
    .innerText()
    .catch(() => '');
  const brokenImages = await page
    .locator('img')
    .evaluateAll((images) =>
      images
        .filter((image) => image.complete && image.naturalWidth === 0)
        .map((image) => image.currentSrc || image.src),
    );
  routeResults.push({ route: route.path, status, h1: h1.trim(), brokenImages: brokenImages.length });
  if (status >= 400 || status === 0) fail(`${route.path}: returned HTTP ${status}`);
  if (!h1.trim()) fail(`${route.path}: visible h1 is missing`);
  if (bodyText.trim().length < 80) fail(`${route.path}: rendered too little text`);
  if (containsEncodingCorruption(bodyText)) fail(`${route.path}: rendered text contains an encoding corruption marker`);
  brokenImages.forEach((source) => fail(`${route.path}: broken image ${source}`));
  await checkMetadataAndShell(page, route);
  if ((route.id === 'brand-home' || route.id === 'profile' || route.id === 'resources') && route.lang === 'zh') {
    const typography = await page.evaluate(async () => {
      const [latin, italic, chinese] = await Promise.all([
        document.fonts.load('400 16px "Source Serif 4 Variable"', 'FLUXIAN-LAB'),
        document.fonts.load('italic 400 16px "Source Serif 4 Variable"', 'We must know.'),
        document.fonts.load('400 16px "Noto Serif SC Variable"', '浔川'),
      ]);
      return {
        latin: latin.some((face) => face.status === 'loaded'),
        italic: italic.some((face) => face.status === 'loaded'),
        chinese: chinese.some((face) => face.status === 'loaded'),
        body: getComputedStyle(document.body).fontFamily,
      };
    });
    if (!typography.latin || !typography.italic || !typography.chinese || !typography.body.includes('Source Serif 4 Variable')) {
      fail(`${route.path}: self-hosted serif fonts did not load: ${JSON.stringify(typography)}`);
    }
  }
  if (route.id === 'brand-home' && (await page.locator('.motto blockquote').innerText()) !== 'We must know. We shall know.') {
    fail(`${route.path}: the motto must be on one line`);
  }
  if (route.id === 'brand-home' && !(await page.locator('.motto figcaption').innerText()).includes('David Hilbert')) {
    fail(`${route.path}: motto lacks author attribution`);
  }
  await checkLinks(page, route.path);
}

async function checkXml(page) {
  for (const route of ['/sitemap.xml']) {
    const response = await page.request.get(`${previewBase}${route}`, { failOnStatusCode: false });
    const body = await response.text();
    if (!response.ok()) fail(`${route}: returned HTTP ${response.status()}`);
    if (!(response.headers()['content-type'] || '').includes('xml')) fail(`${route}: content type is not XML`);
    if (containsEncodingCorruption(body)) fail(`${route}: contains an encoding corruption marker`);
    if (route === '/sitemap.xml') {
      if (!/<urlset\b[\s\S]*<url>/i.test(body)) fail(`${route}: missing urlset/url structure`);
      for (const path of ['https://fluxian-lab.github.io/', '/profile', '/silicon-ashes/courses/ai-research-efficiency/']) {
        if (!body.toLowerCase().includes(path.toLowerCase())) fail(`${route}: missing required location ${path}`);
      }
    } else {
      if (!/<rss\b[\s\S]*<channel>[\s\S]*<item>/i.test(body)) fail(`${route}: missing rss/channel/item structure`);
    }
  }
}

async function checkStudyManager(browser) {
  const admin=createAdminServer(0,async()=>{throw Error('Unexpected fixture request')});
  await new Promise((resolve,reject)=>admin.once('error',reject).listen(0,'127.0.0.1',resolve));
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const errors = [];
  const head = 'a'.repeat(40);
  const tree = 'c'.repeat(40);
  const order = JSON.stringify({ folders: [], files: [] });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const action = url.pathname.split('/').pop();
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (action === 'connect') return reply({ head, tree, files: [], order: { folders: [], files: [] }, data: {} });
    if (action === 'data') return reply({ head, data: {}, order: { folders: [], files: [] } });
    if (action === 'dashboard') return reply({ history: [], commits: [] });
    if (action === 'gallerylist') return reply({ head, revision: 'e'.repeat(40), rows: [] });
    if (action === 'contentoverview') return reply({ head, items: [] });
    if (action === 'inboxlist') return reply({ items: [] });
    if (action === 'markdown') return reply({ html: '<p>preview</p>' });
    if (action === 'github') {
      const body = route.request().postDataJSON();
      const path = body.path || '';
      if (path.endsWith('/git/ref/heads/main')) return reply({ object: { sha: head } });
      if (path.includes('/git/commits/')) return reply({ tree: { sha: tree } });
      if (path.includes('/git/trees/')) return reply({ truncated: false, sha: tree, tree: [{ path: 'study-order.json', type: 'blob', sha: 'd'.repeat(40) }] });
      if (path.includes('/git/blobs/')) return reply({ content: Buffer.from(order).toString('base64') });
      if (path.includes('/actions/runs')) return reply({ workflow_runs: [] });
      return reply({});
    }
    return reply({}, 404);
  });
  try {
    await page.goto('http://127.0.0.1:'+admin.address().port+'/admin/resources/', { waitUntil: 'load' });
    const themeToggle = page.locator('#theme-toggle');
    if (!(await themeToggle.isVisible())) fail('Study manager missing shared theme control');
    const root = page.locator('html');
    if ((await root.getAttribute('data-theme')) !== 'dark') fail('Study manager should default to dark');
    const font = await page.locator('.manager-wordmark').evaluate((el) => getComputedStyle(el).fontFamily);
    if (!font.includes('IBM Plex Mono')) fail('Study manager wordmark uses a different font');
    await themeToggle.click();
    if ((await root.getAttribute('data-theme')) === 'dark') fail('Study manager light theme failed');
    await page.reload();
    if ((await root.getAttribute('data-theme')) === 'dark') fail('Study manager theme preference did not persist');
    await themeToggle.click();
    if ((await root.getAttribute('data-theme')) !== 'dark') fail('Study manager dark theme failed');
    if (await page.locator('#token').count()) fail('Study manager must not expose a GitHub token field');
    const modules = await page.locator('[data-module]').evaluateAll(nodes => nodes.map(n => n.dataset.module));
    if (modules.join(',') !== 'overview,resources,articles,works,riverbound,settings,profile') fail('Study manager module order mismatch');
    if (!(await page.locator('#workspace').isVisible())) {
      await page.locator('#connect-button').click();
      await page.locator('#workspace').waitFor({ state: 'visible' });
    }
    if (!(await page.locator('#summary').textContent()).includes('0 个文件夹')) fail('Study manager did not read the local snapshot');
    await page.locator('#files').setInputFiles({ name: 'fixture.txt', mimeType: 'text/plain', buffer: Buffer.from('QA resource') });
    await page.locator('.file-row').waitFor();
    await page.locator('#all').check();
    await page.locator('#copy-selected').click();
    await page.locator('#paste-selected').click();
    if (await page.locator('.file-row').count() !== 2) fail('Resource clipboard copy failed');
    await page.locator('#undo').click();
    if (await page.locator('.file-row').count() !== 1) fail('Resource clipboard undo failed');
    await page.locator('#all').check();
    await page.locator('#rename-selected').click();
    await page.locator('#edit-value').fill('QA');
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#edit-form button.primary').click();
    if (!(await page.locator('.file-row').textContent()).includes('QA-01.txt')) fail('Resource batch rename failed');
    await page.locator('#undo').click();
    await page.locator('#undo').click();
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)) fail('Study manager overflow at ' + width);
    }
    await page.locator('[data-module="riverbound"]').click();
    await page.waitForFunction(() => document.querySelector('#riverbound-status')?.textContent.includes('已读取'));
    await page.locator('#riverbound-new').click();
    await page.locator('#riverbound-title').fill('QA private photo draft');
    await page.locator('#riverbound-save').click();
    await page.waitForFunction(() => document.querySelector('#riverbound-status')?.textContent.includes('草稿已保存在本机'));
    await page.reload();
    await page.locator('#workspace').waitFor({ state: 'visible' });
    await page.locator('[data-module="riverbound"]').click();
    await page.waitForFunction(() => document.querySelector('#riverbound-title')?.value === 'QA private photo draft');
    if (await page.locator('#riverbound-privacy').isChecked()) fail('Riverbound privacy approval must not persist');
    await page.locator('[data-module="overview"]').click();
    await page.locator('#private-inbox').waitFor({ state: 'visible' });
    if (errors.length) fail('Study manager browser errors: ' + errors.join('; '));
  } finally {
    admin.close();
    await page.close({ runBeforeUnload: false });
  }
}

async function checkLearningSpace(page) {
  await page.goto(previewBase + '/research/bioisosteres', { waitUntil: 'load' });
  if ((await page.locator('.related-projects a[href="/research/cellulose-cof"]').count()) !== 1)
    fail('Expected curated project relationship');
  await page.goto(previewBase + '/research/cellulose-cof', { waitUntil: 'load' });
  if ((await page.locator('.related-projects a[href="/research/bioisosteres"]').count()) !== 1)
    fail('Expected reciprocal project relationship');
  await page.goto(previewBase + '/resources/', { waitUntil: 'load' });
  if (await page.locator('[data-display-open], [data-display-dialog], [data-local-library], [data-local-backup]').count()) {
    fail('Removed visitor management panels remain mounted');
  }
  const favorite = page.locator('[data-study-favorite]').first();
  if (await favorite.count()) {
    await favorite.waitFor({ state: 'visible' });
    const previous = await favorite.getAttribute('aria-pressed');
    await favorite.click();
    const updated = await favorite.getAttribute('aria-pressed');
    if (updated === previous) fail('Resource favorite did not toggle');
    await page.reload({ waitUntil: 'load' });
    await favorite.waitFor({ state: 'visible' });
    if ((await favorite.getAttribute('aria-pressed')) !== updated) fail('Resource favorite did not persist');
    await favorite.click();
  }
}

async function checkStudyLibrary(page) {
  for (const prefix of ['', '/en']) {
    await page.goto(previewBase + prefix + '/', { waitUntil: 'load' });
    const subjectShortcut = page.locator('[data-home-subject]').first();
    if (await subjectShortcut.count()) {
      const subject = await subjectShortcut.getAttribute('data-home-subject');
      const href = await subjectShortcut.getAttribute('href');
      await subjectShortcut.click();
      await page.locator('[data-study-query]').waitFor({ state: 'visible' });
      if (!href || new URL(page.url()).searchParams.get('subject') !== subject) fail('Home subject shortcut lost its filter');
      const visibleSubjects = await page.locator('[data-study-file]:visible').evaluateAll((rows) => rows.map(row => row.getAttribute('data-subject')));
      if (!visibleSubjects.length || visibleSubjects.some(value => value !== subject)) fail('Home subject shortcut did not restore filtered files');
      await page.goto(previewBase + prefix + '/', { waitUntil: 'load' });
    }
    const entry = page.locator('#learning a').filter({ hasText: prefix ? 'Study archive' : '复习资料库' });
    if ((await entry.count()) !== 1) fail(prefix + ': study archive entry missing');
    await entry.click();
    await page.locator('#study-materials').waitFor();
    if (await page.locator('[data-file-metrics], [data-study-metrics]').count()) fail('Public resource metrics must stay in the admin interface');
    if ((await page.locator('main h1').count()) !== 1 || (await page.locator('.resource-groups, .resource-row').count())) fail('Resource page contains obsolete sections');
    if (new URL(page.url()).pathname.replace(/\/$/, '') !== prefix + '/resources') fail('Study archive must open /resources');
    await page.locator('[data-study-query]').waitFor({ state: 'visible' });
    const personal = page.locator('.sa-footer [data-personal-wechat]');
    if ((await personal.count()) !== 1) fail('Study archive must expose one personal WeChat contact');
    await personal.click();
    await page.locator('#study-wechat[open]').waitFor();
    await page.waitForFunction(() => {
      const img = document.querySelector('#study-wechat img');
      return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
    });
    if (await page.locator('#study-support[open]').count()) fail('Personal WeChat opened the support dialog');
    await page.keyboard.press('Escape');
    await page.locator('#study-wechat').waitFor({ state: 'hidden' });
    const support = page.locator('.sa-footer [data-support-open]');
    if ((await support.count()) !== 1) fail('Study archive must expose one voluntary support link');
    await support.click();
    await page.locator('#study-support[open]').waitFor();
    const qrLoaded = await page.locator('#study-support img').evaluate((img) => img.complete && img.naturalWidth > 0);
    if (!qrLoaded) {
      await page.waitForFunction(() => {
        const img = document.querySelector('#study-support img');
        return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
      });
    }
    await page.keyboard.press('Escape');
    await page.locator('#study-support').waitFor({ state: 'hidden' });
    const total = await page.locator('[data-study-file]').count();
    await page.locator('[data-study-query]').fill('___fluxian_no_match___');
    if (await page.locator('[data-study-file]:visible').count()) fail('Study search failed to filter');
    await page.locator('[data-study-reset]').click();
    if ((await page.locator('[data-study-file]:visible').count()) !== total) fail('Study filter reset failed');
    for (const link of await page.locator('#study-materials a[download]').all()) {
      const href = await link.getAttribute('href');
      if (!href) {
        fail('Study file has no download URL');
        continue;
      }
      const response = await page.request.get(previewBase + href);
      if (!response.ok() || !((await response.body()).length)) fail('Broken study material: ' + href);
      if (/\.pdf$/i.test(href) && !(await response.body()).subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        fail('Study PDF response is not a PDF: ' + href);
      }
    }
  }
}

async function checkCourse(page) {
  await page.goto(previewBase + '/', { waitUntil: 'load' });
  const courseHref = await page.locator('#learning a[href="/silicon-ashes/courses/ai-research-efficiency/"]').first().getAttribute('href');
  if (normalizePathname(courseHref || '/') !== normalizePathname(courseRoutes[0])) {
    fail(`Course CTA points to ${courseHref}; expected ${courseRoutes[0]}`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of courseRoutes) {
    const response = await page.goto(`${previewBase}${route}`, { waitUntil: 'load' });
    const shellCount = await page.locator('.course-program').count();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (!response?.ok()) fail(`${route}: course route returned HTTP ${response?.status() ?? 0}`);
    if (shellCount !== 1) fail(`${route}: expected one unified course shell, found ${shellCount}`);
    if (overflow) fail(`${route}: course shell overflows at 390px`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

async function checkInPlaceContacts(page) {
  for (const route of ['/', '/en/', '/resources/?q=PDF', '/en/resources/?q=PDF', '/profile', '/en/profile', '/research/bioisosteres', '/silicon-ashes/courses/ai-research-efficiency/']) {
    await page.goto(previewBase + route, { waitUntil: 'load' });
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const triggers = page.locator('.sidebar-contact [data-contact-dialog], .sa-footer [data-contact-dialog], .profile-card-copy [data-contact-dialog]');
      if (await triggers.count() < 5) fail(route + ': missing shared contact buttons');
      for (const trigger of await triggers.all()) {
        const id = await trigger.getAttribute('data-contact-dialog');
        const before = page.url();
        await trigger.scrollIntoViewIfNeeded();
        const position = await page.evaluate(() => scrollY);
        const tabs = page.context().pages().length;
        await trigger.click();
        await page.locator('#' + id + '[open]').waitFor({ state: 'visible' });
        if (page.url() !== before || page.context().pages().length !== tabs)
          fail(route + ': contact button navigated or opened a tab: ' + id);
        if (await page.locator('[data-contact-modal][open]').count() !== 1)
          fail(route + ': multiple contact dialogs opened');
        await page.keyboard.press('Escape');
        await page.locator('#' + id).waitFor({ state: 'hidden' });
        if (page.url() !== before || Math.abs(await page.evaluate(() => scrollY) - position) > 2)
          fail(route + ': closing contact changed URL or scroll position: ' + id);
      }
    }
  }
}

async function checkMobileContactRow(page) {
  for (const width of [320, 360, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${previewBase}/`, { waitUntil: 'load' });
    const layout = await page.locator('.editorial-identity .sidebar-contact nav .contact-button').evaluateAll((links) => {
      const boxes = links.map((link) => link.getBoundingClientRect());
      const visibleLabels = links.filter((link) => {
        const label = link.querySelector('span');
        return label && getComputedStyle(label).display !== 'none' && label.getBoundingClientRect().width > 0;
      }).length;
      return {
        count: links.length,
        rowCount: new Set(boxes.map((box) => Math.round(box.top))).size,
        widths: boxes.map((box) => box.width),
        minHeight: Math.min(...boxes.map((box) => box.height)),
        overflow: boxes.some((box) => box.left < -1 || box.right > innerWidth + 1),
        visibleLabels,
        order: links.map((link) => link.getAttribute('aria-label')).join(','),
        missingNames: links.filter((link) => !link.getAttribute('aria-label')?.trim()).length,
      };
    });
    if (layout.count !== 5) fail(`Mobile contact footer exposes ${layout.count} links at ${width}px; expected 5`);
    if (layout.rowCount !== 1) fail(`Mobile contact links use ${layout.rowCount} rows at ${width}px; expected 1`);
    if (Math.max(...layout.widths) - Math.min(...layout.widths) > 1) {
      fail(`Mobile contact links are not equally sized at ${width}px`);
    }
    if (layout.minHeight < 44) fail(`Mobile contact targets are shorter than 44px at ${width}px`);
    if (layout.overflow) fail(`Mobile contact row overflows at ${width}px`);
    if (layout.visibleLabels !== 5) fail(`Mobile contact row must show five labels at ${width}px`);
    if (layout.order !== '个人信息,企业微信,邮箱,GitHub,微信公众号') fail(`Incorrect mobile contact order at ${width}px`);
    if (layout.missingNames !== 0) fail(`Mobile contact row has ${layout.missingNames} unnamed links at ${width}px`);
  }
}

async function checkUnifiedMasthead(page) {
  const snapshot = async () => page.locator('.sa-nav').evaluate((header) => {
    const selectors = ['.sa-brand', '.primary-nav', '.fx-header-tools', '.brand-mark', '.brand-name', '.language-link', '[data-theme-toggle]', '[data-command-open]'];
    const rect = header.getBoundingClientRect();
    return {
      width: rect.width,
      height: rect.height,
      display: getComputedStyle(header).display,
      background: getComputedStyle(header).backgroundColor,
      blur: getComputedStyle(header).backdropFilter,
      controls: selectors.map((selector) => {
        const el = header.querySelector(selector);
        if (!el) return null;
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return { selector, left: box.left - rect.left, top: box.top - rect.top, width: box.width, height: box.height, font: style.fontFamily, size: style.fontSize };
      }),
    };
  });
  for (const prefix of ['', '/en']) {
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(previewBase + prefix + '/', { waitUntil: 'load' });
      await page.locator('.sa-nav [data-command-open]').waitFor({ state: 'visible' });
      await page.evaluate(() => document.fonts.ready);
      const home = await snapshot();
      for (const route of ['/profile', '/projects', '/resources/', '/resume-academic']) {
        await page.goto(previewBase + prefix + route, { waitUntil: 'load' });
        await page.locator('.sa-nav [data-command-open]').waitFor({ state: 'visible' });
        await page.evaluate(() => document.fonts.ready);
        const current = await snapshot();
        if (current.display !== home.display || current.background !== home.background || current.blur !== home.blur ||
            Math.abs(current.width - home.width) > 2 || Math.abs(current.height - home.height) > 2)
          fail(prefix + route + ': masthead frame differs from home at ' + width + 'px');
        for (let i = 0; i < home.controls.length; i++) {
          const a = home.controls[i], b = current.controls[i];
          if (!a || !b || a.font !== b.font || a.size !== b.size ||
              ['left', 'top', 'width', 'height'].some((key) => Math.abs(a[key] - b[key]) > 2))
            fail(prefix + route + ': masthead control differs from home at ' + width + 'px: ' + (a?.selector ?? i));
        }
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function checkInteractions(page) {
  await page.goto(`${previewBase}/`, { waitUntil: 'load' });
  await page.locator('.sa-nav .language-link[href="/en/"]').click();
  await page.waitForURL(`${previewBase}/en/`);

  await page.goto(`${previewBase}/profile`, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.setItem('resume-layout', 'minimal'));
  await page.reload({ waitUntil: 'load' });
  if ((await page.locator('#layoutToggle').count()) !== 0) fail('Retired minimal-mode control is still present');
  if (await page.evaluate(() => document.documentElement.classList.contains('minimal-mode'))) {
    fail('Legacy layout preference still changes the profile');
  }
  await page.evaluate(() => localStorage.removeItem('resume-layout'));

  for (const prefix of ['', '/en']) {
    await page.goto(`${previewBase}${prefix}/projects#ai-km`, { waitUntil: 'load' });
    if (!(await page.locator('#ai-km').evaluate((item) => item.open))) fail(`${prefix}: practice deep link did not open`);
    await page.goto(`${previewBase}${prefix}/profile`, { waitUntil: 'load' });
    await page.locator(`#projects a[href="${prefix}/chemexam"]`).click();
    await page.waitForURL(`${previewBase}${prefix}/chemexam`);
    if ((await page.locator('#responsibilities li').count()) < 3) fail('ChemExam responsibilities are incomplete');
    if ((await page.locator('#implementation article').count()) < 4) fail('ChemExam implementation is incomplete');
    if (
      (await page.locator('a[href="https://github.com/Fluxian-lab/chemexam-releases/releases/tag/v1.1.0"]').count()) !== 1
    ) {
      fail('ChemExam public release link is missing');
    }
    for (const route of ['resume-onepage', 'resume-academic', 'resume-career']) {
      await page.goto(`${previewBase}${prefix}/${route}`, { waitUntil: 'load' });
      if (!(await page.locator('#projects').innerText()).includes('ChemExam'))
        fail(`${prefix}/${route} omits ChemExam`);
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${previewBase}/en/profile`, { waitUntil: 'load' });
  const nav = page.locator('.sa-nav');
  if (!(await nav.locator('.primary-nav').isVisible())) fail('Shared mobile navigation is not visible');
  if ((await nav.locator('.primary-link').count()) !== 4) fail('Shared mobile navigation has the wrong number of links');
  if (await nav.locator('#menuToggle, #navLinks').count()) fail('Legacy mobile menu remains');
  await nav.locator('[data-command-open]').click();
  await page.locator('#fluxian-command[open]').waitFor();
  await page.keyboard.press('Escape');

  await page.goto(`${previewBase}/materials`, { waitUntil: 'load' });
  await page.locator('a.cert-card').first().click();
  if ((await page.locator('#lightbox[open]').count()) !== 1) fail('Evidence lightbox did not open');
  await page.keyboard.press('Escape');
  if ((await page.locator('#lightbox[open]').count()) !== 0) fail('Escape did not close evidence lightbox');

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
  });
  await page.goto(`${previewBase}/#wechat`, { waitUntil: 'load' });
  await page.waitForSelector('#wechat[open]');
  const copy = page.locator('#wechat [data-copy-control]');
  if ((await copy.count()) !== 1) {
    fail('Home contact is missing the shared copy control');
  } else {
    const copiedLabel = await copy.getAttribute('data-copied-label');
    await copy.click();
    if ((await copy.innerText()).trim() !== copiedLabel) fail('Copy control did not expose its copied status');
  }

  await page.keyboard.press('Escape');
  await page.waitForSelector('#wechat', { state: 'hidden' });
  await page.goto(`${previewBase}/`, { waitUntil: 'load' });
  if ((await page.locator('.gravity-background .black-hole-scene').count()) !== 1)
    fail('Brand home lost its black-hole visual');
  if ((await page.locator('canvas[data-ember-canvas]').count()) !== 1) fail('Brand home lost its ember canvas');
  const homeChildren = page.locator('#main > :not(script)');
  if (
    (await homeChildren.count()) !== 1 ||
    !(await homeChildren.first().evaluate((element) => element.matches('.editorial-home')))
  ) {
    fail('Brand home must contain one editorial index');
  }
  if ((await page.locator('.editorial-content .project-entry').count()) !== 6) fail('Home project index is incomplete');
  if ((await page.locator('.editorial-identity .contact-button').count()) !== 5) {
    fail('Brand home must expose five sidebar contact buttons');
  }
  if (await page.locator('.sa-footer .footer-link').count()) fail('Homepage footer duplicates sidebar contacts');
  await page.setViewportSize({ width: 1440, height: 1000 });
}

async function checkEditorialHome(page) {
  for (const prefix of ['', '/en']) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${previewBase}${prefix}/`, { waitUntil: 'load' });
      const ids = await page.locator('.editorial-content > section').evaluateAll((sections) => sections.map((s) => s.id));
      if (ids.join(',') !== 'works,experience,learning') {
        fail(`${prefix}: editorial section order changed: ${ids.join(',')}`);
      }
      if (await page.locator('.editorial-identity .identity-name').count()) fail(`${prefix}: real name remains in brand sidebar`);
      if (await page.locator('#experience .timeline-entry').count()) fail(`${prefix}: academic timeline must not appear on brand home`);
      const topicLinks = await page.locator('#experience [data-home-topic]').all();
      if (topicLinks.length !== 4) fail(`${prefix}: curated topic links missing`);
      for (const link of topicLinks) {
        const href = await link.getAttribute('href');
        if (!href || !(await page.request.get(previewBase + href)).ok()) fail(`${prefix}: topic link is unavailable: ${href}`);
      }
      const projects = page.locator('#works .project-entry');
      if ((await projects.count()) !== 6) fail(`${prefix}: six project entries required`);
      const selected = await page.locator('#works .featured').evaluateAll((items) => items.map((item) => item.getAttribute('data-project')));
      if (selected.join(',') !== 'bioisosteres,engiflow,chemexam') fail(`${prefix}: selected project order changed`);
      if ((await page.locator('#works .compact').count()) !== 3) fail(`${prefix}: compact archive incomplete`);
      for (const card of await projects.all()) {
        if ((await card.locator('.themed-project-diagram').count()) !== 0 || (await card.locator('.project-tags li').count()) < 2) {
          fail(`${prefix}: obsolete illustration or missing method tags`);
        }
        if (await card.locator('.project-status').count()) fail(`${prefix}: unexpected project status`);
      }
      const gravity = page.locator('.gravity-background');
      if (!(await gravity.isVisible())) fail(`${prefix}: gravity background must remain visible`);
      if (await page.locator('[data-display-open], [data-gravity-toggle], [data-display-focus]').count()) {
        fail(`${prefix}: obsolete display preferences remain`);
      }
      await page.evaluate(() => localStorage.setItem('fluxian-gravity-disabled', 'true'));
      await page.reload({ waitUntil: 'load' });
      if (!(await gravity.isVisible())) fail(`${prefix}: old preference incorrectly hides gravity`);
      await page.evaluate(() => localStorage.removeItem('fluxian-gravity-disabled'));
      await page.locator('#works').scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      if (width > 900) {
        const top = await page.locator('.editorial-identity').evaluate((el) => el.getBoundingClientRect().top);
        if (top < 0 || top > 100) fail(`${prefix}: desktop identity not sticky at ${top}px`);
      }
    }
  }
}

async function checkPortfolio(page) {
  for (const prefix of ['', '/en']) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${previewBase}${prefix}/projects`, { waitUntil: 'load' });
      const cards = page.locator('.work-card');
      if ((await cards.count()) !== 6) fail(`${prefix}/projects: expected six core projects`);
      const links = await cards.evaluateAll((items) => items.map((item) => item.getAttribute('href')));
      if (new Set(links).size !== 6) fail(`${prefix}/projects: duplicate project links`);
      const category = (value) => page.locator(`[data-project-group="${value}"]`);
      const query = page.locator('[data-project-query]');
      if ((await cards.locator('.archive-status').count()) !== 6) fail(`${prefix}: project status missing`);
      await category('research').click();
      if ((await cards.filter({ visible: true }).count()) !== 2) fail(`${prefix}: research filter failed`);
      await query.fill('Gaussian');
      if ((await cards.filter({ visible: true }).count()) !== 1) fail(`${prefix}: method filter failed`);
      await query.fill('');
      await category('all').click();
      if ((await cards.filter({ visible: true }).count()) !== 6) fail(`${prefix}: reset filter failed`);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)) {
        fail(`${prefix}/projects: horizontal overflow at ${width}px`);
      }
    }
    await page.goto(`${previewBase}${prefix}/profile`, { waitUntil: 'load' });
    if ((await page.locator('#projects .project-entry').count()) !== 6) {
      fail(`${prefix}/profile: selected works are incomplete`);
    }
    await page.locator('#projects .project-entry').first().click();
    await page.waitForURL(`${previewBase}${prefix}/research/bioisosteres`);
    await page.locator('.case-index').waitFor({ state: 'visible' });
    // Exercise the shared viewer with an existing local image, without adding fake project evidence to production.
    await page.evaluate(() => {
      const fixture = document.createElement('a');
      fixture.href = '/assets/brand/favicon-16.svg';
      fixture.dataset.mediaViewer = '';
      fixture.id = 'qa-media-fixture';
      const image = document.createElement('img');
      image.src = fixture.href;
      image.alt = 'Viewer regression fixture';
      image.width = 32;
      image.height = 32;
      fixture.append(image);
      document.querySelector('.case-index').prepend(fixture);
    });
    const media = page.locator('#qa-media-fixture');
    await media.click();
    const viewer = page.locator('#fluxian-media-viewer');
    await viewer.waitFor({ state: 'visible' });
    if ((await viewer.locator('[data-media-image]').getAttribute('src')) !== new URL(await media.getAttribute('href'), previewBase).href) fail('Image viewer must use the selected asset');
    await viewer.locator('[data-media-zoom]').click();
    if ((await viewer.locator('[data-media-zoom]').getAttribute('aria-pressed')) !== 'true') fail('Image viewer zoom failed');
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'hidden' });
    await media.evaluate(el => el.remove());
    const expected = prefix
      ? ['Approach', 'Contribution', 'Results and progress', 'Validation', 'Problem and objectives', 'Scope and limitations']
      : ['技术路线', '个人贡献', '成果与进展', '验证', '问题与目标', '范围与局限'];
    const headings = await page.locator('.case-index section h2').allTextContents();
    if (JSON.stringify(headings.map(heading => heading.trim())) !== JSON.stringify(expected)) {
      fail(`${prefix}/research/bioisosteres: case structure is incomplete`);
    }
    if ((await page.locator('.featured-study .method-steps li').count()) !== 4 ||
        !(await page.locator('.featured-study .case-question').count())) {
      fail(`${prefix}/research/bioisosteres: research question or method steps missing`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function checkPersistentNavigation(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(previewBase + '/', { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('[data-ember-canvas]')?.dataset.emberReady === 'true');
  await page.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }));
  await page.waitForSelector('.fx-masthead[data-scroll-hidden]', { state: 'attached' });
  await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
  await page.waitForSelector('.fx-masthead:not([data-scroll-hidden])', { state: 'attached' });
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.evaluate(() => {
    window.__gravityNode = document.querySelector('.gravity-background');
    window.__gravityCanvas = document.querySelector('[data-ember-canvas]');
    window.__gravityFluid = document.querySelector('.magnetic-fluid canvas');
  });
  await page.locator('#works a.text-link[href="/projects"]').click();
  await page.waitForURL(/\/projects\/?$/);
  await page.locator('.sa-nav').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.querySelector('[data-command-open]')?.hidden === false);
  if (!await page.evaluate(() =>
    window.__gravityNode === document.querySelector('.gravity-background') &&
    window.__gravityCanvas === document.querySelector('[data-ember-canvas]') &&
    window.__gravityFluid === document.querySelector('.magnetic-fluid canvas')
  )) fail('Gravity render nodes were replaced by client navigation');
  await page.locator('[data-command-open]').click();
  await page.locator('#fluxian-command[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.goBack();
  await page.locator('.editorial-home').waitFor({ state: 'visible' });
  if (!await page.evaluate(() => window.__gravityCanvas === document.querySelector('[data-ember-canvas]'))) {
    fail('Gravity canvas was replaced on history back');
  }
}

async function checkWebsiteQr(page) {
  const resource = await page.request.get(previewBase + '/assets/website-qr.svg');
  if (!resource.ok()) fail('Existing website QR resource is unavailable');
  for (const prefix of ['', '/en']) {
    for (const route of ['', 'profile', 'resume-onepage', 'resume-academic', 'resume-career']) {
      await page.goto(`${previewBase}${prefix}/${route}`, { waitUntil: 'load' });
      if (await page.locator('.site-qr, .website-share, img[src*="website-qr.svg"]').count()) {
        fail(`${prefix}/${route}: unnecessary main-site QR is displayed`);
      }
      if (await page.locator('#experience').count()) {
        const text = await page.locator('#experience').innerText();
        if (/学习委员|教学信息员|Class Academic Representative|Teaching Information Liaison/i.test(text)) {
          fail(`${prefix}/${route}: low-priority routine roles remain visible`);
        }
      }
    }
  }
}

async function checkResumeAlignment(page) {
  for (const prefix of ['', '/en']) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${previewBase}${prefix}/profile`, { waitUntil: 'load' });
    const layout = await page.locator('.profile-layout').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    if (layout !== 2) fail(`${prefix}/profile: expected two-column editorial layout`);
    const columns = await page.locator('#honors .compact-award').evaluateAll((rows) =>
      rows.map((row) => {
        const children = [...row.children];
        return children.map((child) => Math.round(child.getBoundingClientRect().left));
      }),
    );
    if (columns.length === 0 || columns.some((row) => row.length !== 3)) {
      fail(`${prefix}/profile: award rows must contain date, level and title`);
    } else if (columns.some((row) => row.some((x, index) => Math.abs(x - columns[0][index]) > 1))) {
      fail(`${prefix}/profile: award columns are not aligned`);
    }

    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${previewBase}${prefix}/profile`, { waitUntil: 'load' });
      const overflow = await page.locator('.profile-hero, .profile-sections, .compact-award').evaluateAll(
        (nodes) => nodes.some((node) => node.scrollWidth > node.clientWidth + 2),
      );
      if (overflow) fail(`${prefix}/profile: resume content overflows at ${width}px`);
    }

    for (const route of ['resume-onepage', 'resume-academic', 'resume-career']) {
      await page.goto(`${previewBase}${prefix}/${route}`, { waitUntil: 'load' });
      if ((await page.locator('.metric-strip .metric').count()) !== 3) {
        fail(`${prefix}/${route}: expected GPA, class rank and major rank only`);
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function checkTopics(page) {
  for (const prefix of ['', '/en']) {
    await page.goto(previewBase + prefix + '/research/bioisosteres', { waitUntil: 'load' });
    const link = page.locator('.topic-links a[href="' + prefix + '/topics/computational-chemistry/"]');
    await link.click();
    await page.locator('.topic-page h1').waitFor({ state: 'visible' });
    if ((await page.locator('.topic-group a[href="' + prefix + '/research/cellulose-cof"]').count()) !== 1)
      fail('Computational chemistry topic missing related project');
    await checkLinks(page, prefix + '/topics/computational-chemistry/');
    const other = prefix ? '/topics/computational-chemistry/' : '/en/topics/computational-chemistry/';
    if (!(await page.locator('link[rel="alternate"][hreflang="' + (prefix ? 'zh' : 'en') + '"]').getAttribute('href'))?.endsWith(other))
      fail('Topic alternate language metadata missing');
    await page.setViewportSize({ width: 320, height: 720 });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1))
      fail('Topic page overflows mobile viewport');
    await page.setViewportSize({ width: 1440, height: 900 });
  }
}

async function checkCommandPalette(page) {
  const response = await page.request.get(previewBase + '/search-index.json');
  if (!response.ok()) fail('Public search index is unavailable');
  else {
    const index = await response.json();
    for (const lang of ['zh', 'en']) {
      const entries = index.filter((entry) => entry.lang === lang);
      for (const project of ['EngiFlow', 'ChemExam']) {
        if (!entries.some((entry) => (entry.title + ' ' + entry.href).toLowerCase().includes(project.toLowerCase()))) fail(`${lang}: missing search entry for ${project}`);
      }
      for (const entry of entries) {
        const url = new URL(entry.href, previewBase);
        const target = await page.request.get(url.href);
        if (url.hash && !hasFragmentTarget(url)) fail('Search index contains a broken anchor: ' + entry.href);
        if (!target.ok()) fail(`Search index contains a broken link: ${entry.href}`);
      }
    }
  }
  for (const route of ['/', '/en/profile']) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(previewBase + route, { waitUntil: 'load' });
    await page.locator('[data-command-open]').click();
    const panel = page.locator('#fluxian-command');
    await panel.waitFor({ state: 'visible' });
    await panel.locator('input').fill('ＣｈｅｍＥｘａｍ');
    const result = panel.locator('.command-item').filter({ hasText: 'ChemExam' }).first();
    await result.waitFor();
    if (!(await result.getAttribute('href'))?.endsWith('/chemexam')) fail(route + ': incorrect search result');
    if (!(await result.locator('.command-description').count())) fail(route + ': result description missing');
    if (!(await panel.locator('.command-group-title').count())) fail(route + ': search results not grouped');
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    if (!(await page.locator('[data-command-open]').evaluate((el) => el === document.activeElement))) {
      fail(route + ': command palette does not restore focus');
    }
    await page.keyboard.press('Control+k');
    await panel.waitFor({ state: 'visible' });
    await panel.locator('input').fill(route === '/' ? '切换明暗主题' : 'Toggle color theme');
    const previous = await page.locator('html').getAttribute('data-theme');
    await page.keyboard.press('Enter');
    await panel.waitFor({ state: 'hidden' });
    if ((await page.locator('html').getAttribute('data-theme')) === previous) fail(route + ': theme command failed');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function checkReadingAndCases(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/research/bioisosteres', '/engiflow', '/chemexam', '/en/research/bioisosteres', '/en/engiflow', '/en/chemexam']) {
    await page.goto(previewBase + route, { waitUntil: 'load' });
    const links = await page.locator('.case-nav a, .case-toc a').evaluateAll(nodes => nodes.map(node => node.hash.slice(1)));
    if (links.length < 5 || !await page.evaluate(ids => ids.every(id => document.getElementById(id)), links)) {
      fail(route + ': case navigation missing section targets');
    }
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)) fail(route + ': case page overflow');
  }
  await page.goto(previewBase + '/research/bioisosteres', { waitUntil: 'load' });
  const trace = page.locator('[data-reading-trace]');
  await trace.waitFor({ state: 'visible' });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  await page.waitForFunction(() => {
    const bar = document.querySelector('[data-reading-trace] progress');
    return bar && bar.value > 0;
  });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForFunction(() => document.querySelector('[data-reading-trace]')?.dataset.edge === 'end');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => document.querySelector('[data-reading-trace]')?.dataset.edge === 'start');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (await trace.locator('.trace-front i').first().isVisible()) fail('Reduced motion must hide reading flecks');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(previewBase + '/', { waitUntil: 'load' });
  if (await trace.isVisible()) fail('Home must not show a reading trace');
  const article = '/silicon-ashes/courses/ai-research-efficiency/01-ai-history/';
  const key = 'fluxian-reading:' + article.replace(/\/$/, '');
  await page.goto(previewBase + '/', { waitUntil: 'load' });
  await page.evaluate(k => localStorage.setItem(k, '0.45'), key);
  await page.goto(previewBase + article, { waitUntil: 'load' });
  const tools = page.locator('[data-reading-tools]');
  if (await tools.isVisible()) {
    const resume = tools.locator('[data-reading-resume]');
    await resume.waitFor({ state: 'visible' });
    await resume.click();
    await page.waitForFunction(() => {
      const bar = document.querySelector('[data-reading-tools] progress');
      return bar && bar.value >= 35 && bar.value <= 55;
    });
    const outline = tools.locator('[data-reading-outline]');
    if (await outline.isVisible()) {
      await outline.locator('summary').click();
      const links = await outline.locator('a').evaluateAll(nodes => nodes.map(node => decodeURIComponent(node.hash.slice(1))));
      if (links.length < 2 || !await page.evaluate(ids => ids.every(id => document.getElementById(id)), links)) fail('Reading contents contains invalid anchors');
    }
  }
  await page.evaluate(k => localStorage.removeItem(k), key);
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function checkPhaseShift(page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(previewBase + '/', { waitUntil: 'load' });
  const toggle = page.locator('[data-theme-toggle]').first();
  const theme = () => page.locator('html').getAttribute('data-theme');
  const settled = async () => {
    await page.waitForFunction(() => !document.documentElement.dataset.phaseActive);
    if (await page.locator('.phase-shift-layer, .phase-old-backdrop, [data-phase-region]').count())
      fail('Phase shift retained visual overrides');
    if (await page.evaluate(() => Boolean(window.__fluxianPhaseField)))
      fail('Phase field retained after completion');
  };
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('fluxian:theme', { detail: 'dark' })));
  const palette = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    return ['--bg', '--ink', '--accent', '--paper', '--line'].map(key => css.getPropertyValue(key).trim());
  });
  if (palette.join(',') !== '#080a0b,#e6e1d7,#b79562,#141719,#34383a')
    fail('Original Ember palette drifted: ' + palette.join(','));
  // Verify actual painted ice across all quadrants, not merely a mounted layer.
  // Sample from the event itself. Waiting for multiple browser round trips first
  // could consume most of the transition on software-rendered CI runners.
  await page.evaluate(() => {
    window.__phaseSamples = new Promise(resolve => {
      const timeout = setTimeout(() => resolve(null), 8000);
      window.addEventListener('fluxian:phase-shift', () => {
        // Let every synchronous animation listener run before reading its canvas.
        resolve(Promise.resolve().then(async () => {
            clearTimeout(timeout);
            const layers = document.querySelectorAll('.phase-shift-layer').length;
            const overrides = document.querySelectorAll('.phase-old-backdrop, [data-phase-region]').length;
            const radius = window.__fluxianPhaseField?.radius;
            const canvas = document.querySelector('.phase-shift-layer canvas');
            const ctx = canvas?.getContext('2d');
            if (!ctx) return null;
            const {width, height} = canvas;
            const hits = [0,0,0,0];
            let previous = null, changed = 0, samples = 0;
            const until = performance.now() + 350;
            while (performance.now() < until && document.documentElement.dataset.phaseActive) {
              if(samples>0)await new Promise(next => requestAnimationFrame(next));
              const data = ctx.getImageData(0,0,width,height).data;
              for(let y=0;y<height;y+=2)for(let x=0;x<width;x+=2){
                const i=(y*width+x)*4;
                if(data[i+3]>38)hits[(y>=height/2?2:0)+(x>=width/2?1:0)]++;
                if(previous&&Math.abs(data[i+3]-previous[i+3])>38)changed++;
              }
              previous=data;samples++;
              if(samples>=2&&hits.every(n=>n>20)&&changed>40)break;
            }
            return {layers,overrides,radius,hits,changed,samples,pixels:width*height};
        }));
      }, {once:true});
    });
  });
  await toggle.click();
  if (await theme() === 'dark') fail('Theme toggle did not apply immediately');
  const ice = await page.evaluate(() => window.__phaseSamples);
  if (!(ice?.radius > 0)) fail('Missing phase field radius');
  if (ice?.layers !== 1) fail('Duplicate or missing phase layer');
  if (ice?.overrides !== 0) fail('Live content must not receive artificial palette blocks');
  if (!ice || ice.hits.some(n=>n<=20) || ice.changed<=40 || ice.pixels>910000)
    fail('Cold phase coverage, motion or backing pixel budget failed: '+JSON.stringify(ice));
  // The short effect may have settled while sampling pixels; exercise reversal separately.
  await settled();
  await toggle.click();
  await page.waitForFunction(() => window.__fluxianPhaseField?.progress > 0.08);
  await toggle.click();
  await settled();
  await toggle.click();
  await settled();
  if (await theme() !== 'dark') fail('Rapid reversal did not restore Ember');
  // Rapid repeated toggles must never queue additional effects or stale cleanup.
  await toggle.evaluate(el => { for (let i = 0; i < 5; i++) el.click(); });
  await settled();
  if (await theme() === 'dark') fail('Repeated toggles lost the last requested theme');
  await toggle.click();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('fluxian:theme', { detail: 'light' })));
  await settled();
  if (await theme() === 'dark') fail('External theme change did not cancel the phase');
  await toggle.click();
  await page.evaluate(() => document.dispatchEvent(new Event('astro:before-swap')));
  await settled();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toggle.click();
  if (await page.locator('.phase-shift-layer').count()) fail('Reduced motion must not render phase shift');
  await toggle.click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}

async function checkPhaseFallback(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => fail('Phase fallback page error: ' + error.message));
  try {
    await page.addInitScript(() => {
      localStorage.setItem('resume-theme', 'dark');
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (kind === '2d' && this.parentElement?.classList.contains('phase-shift-layer')) return null;
        return getContext.call(this, kind, ...args);
      };
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(previewBase + '/', { waitUntil: 'load' });
    const toggle = page.locator('[data-theme-toggle]').first();
    await toggle.click();
    await page.locator('.phase-shift-layer[data-phase-mode="fallback"]').waitFor();
    await page.waitForFunction(() => window.__fluxianPhaseField?.progress > 0.04);
    const metrics = await page.locator('.phase-shift-layer').evaluate(el => ({
      radius: parseFloat(el.style.getPropertyValue('--phase-radius')),
      pointerEvents: getComputedStyle(el).pointerEvents,
      bg: getComputedStyle(el).backgroundImage,
    }));
    if (!(metrics.radius > 0) || metrics.pointerEvents !== 'none' || metrics.bg === 'none')
      fail('Fallback wave is not visibly progressing: ' + JSON.stringify(metrics));
    await page.setViewportSize({ width: 430, height: 844 });
    await page.waitForFunction(() => !document.documentElement.dataset.phaseActive);
    if (await page.locator('.phase-shift-layer').count()) fail('Fallback remained after resize');
    if (await page.locator('html').getAttribute('data-theme') === 'dark') fail('Resize reverted target theme');
    await toggle.click();
    await page.waitForFunction(() => !!document.documentElement.dataset.phaseActive);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => !document.documentElement.dataset.phaseActive);
    if (await page.locator('.phase-shift-layer').count()) fail('Reduced-motion change left fallback layer');
    if (await page.locator('meta[name="theme-color"]').getAttribute('content') !== '#080a0b')
      fail('Ember browser theme color did not restore');
  } finally {
    await page.close();
  }
}

async function checkPrint(page) {
  for (const route of printRoutes) {
    await page.goto(`${previewBase}${route}`, { waitUntil: 'load' });
    const pages = pdfPageCount(await page.pdf({ format: 'A4', printBackground: true }));
    if (pages !== 1) fail(`${route}: prints to ${pages} pages instead of one`);
  }

  const handout = '/silicon-ashes/courses/ai-research-efficiency/handout/';
  await page.emulateMedia({ media: 'print' });
  await page.goto(`${previewBase}${handout}`, { waitUntil: 'load' });
  const printStyle = await page.evaluate(() => {
    const nav = document.querySelector('.sa-nav');
    const prose = document.querySelector('.course-prose');
    return {
      navDisplay: nav ? getComputedStyle(nav).display : 'missing',
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      proseColor: prose ? getComputedStyle(prose).color : 'missing',
    };
  });
  if (printStyle.navDisplay !== 'none') fail(`${handout}: brand navigation remains visible when printing`);
  if (printStyle.bodyBackground !== 'rgb(255, 255, 255)') fail(`${handout}: print background is not white`);
  if (printStyle.proseColor !== 'rgb(17, 17, 17)') fail(`${handout}: print prose is not dark and readable`);
  const handoutPages = pdfPageCount(await page.pdf({ format: 'A4', printBackground: true }));
  if (handoutPages < 6 || handoutPages > 100) fail(`${handout}: unexpected PDF length (${handoutPages} pages)`);
  await page.emulateMedia({ media: 'screen' });
}

await withPreview(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(12000);
  page.on('console', (message) => {
    if (message.type() === 'error') fail(`Console error on ${page.url()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => fail(`Page error on ${page.url()}: ${error.message}`));
  try {
    for (const route of staticRouteLocales()) await checkRoute(page, route);
    await checkXml(page);
    await checkCourse(page);
    await checkStudyLibrary(page);
    await checkLearningSpace(page);
    await checkStudyManager(browser);
    await checkInPlaceContacts(page);
    await checkMobileContactRow(page);
    await checkUnifiedMasthead(page);
    await checkInteractions(page);
    await checkEditorialHome(page);
    await checkPortfolio(page);
    await checkPersistentNavigation(page);
    await checkWebsiteQr(page);
    await checkResumeAlignment(page);
    await checkTopics(page);
    await checkCommandPalette(page);
    await checkReadingAndCases(page);
    await checkPhaseShift(page);
    await checkPhaseFallback(browser);
    await checkPrint(page);
  } finally {
    await browser.close();
  }
});

if (failures.length) {
  console.error(JSON.stringify({ failures, routeResults }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({ browserRoutes: 'ok', routes: routeResults.length, interactions: 'ok', print: 'ok' }));
