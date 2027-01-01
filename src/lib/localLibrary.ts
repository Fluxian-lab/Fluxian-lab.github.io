import { siteRoutes } from './siteRoutes';
import topics from '../data/knowledge-topics.json';
import order from '../../study-order.json';
import { getStudyMaterials } from './studyMaterials';

const FAVORITES = 'fluxian-library-favorites-v1';

type Entry = { href: string; title: string; time: number };

const paths = new Set(
  siteRoutes
    .filter((route) => route.canonical && route.kind === 'static')
    .flatMap((route) => [route.zh.path, route.en.path])
    .map((item) => item.replace(/\/$/, '') || '/'),
);

function publicHref(value: string): string | undefined {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return;
  try {
    const url = new URL(value, location.origin);
    if (url.origin !== location.origin || url.search || url.hash) return;
    const path = url.pathname;
    const base = path.replace(/\/$/, '') || '/';
    if (paths.has(base)) return path;
    const topic = /^\/(?:en\/)?topics\/([a-z0-9-]+)\/?$/.exec(path);
    if (topic && topics.some((item) => item.id === topic[1])) return path;
    // Match only the single-slug routes defined by the article and riverbound schemas.
    const publication = /^\/(?:articles|riverbound)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(path);
    if (publication?.[1] && publication[1].length <= 80) return path;
    if (/^\/(?:en\/)?silicon-ashes\/(?:writing|courses)(?:\/[a-z0-9_-]+)*\/?$/i.test(path)) return path;
    if (/^\/study-materials\/.+\.(pdf|docx|pptx|xlsx|txt|md|zip|png|jpe?g)$/i.test(path)) return path;
  } catch {}
}

const resourceIds = new Map(getStudyMaterials().map((item) => [item.href, item.id]));
for (const [path, id] of Object.entries(order.aliases as Record<string, string>)) {
  resourceIds.set('/study-materials/' + path.split('/').map(encodeURIComponent).join('/'), id);
}

function key(href: string) {
  return resourceIds.get(href) ?? (href.replace(/\/$/, '') || '/');
}

function read(): Entry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FAVORITES) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (item): item is Entry =>
          item &&
          typeof item.href === 'string' &&
          Boolean(publicHref(item.href)) &&
          typeof item.title === 'string' &&
          item.title.length <= 300 &&
          Number.isFinite(item.time),
      )
      .slice(0, 200);
  } catch {
    return [];
  }
}

function write(entries: Entry[]) {
  try {
    localStorage.setItem(FAVORITES, JSON.stringify(entries));
    window.dispatchEvent(new Event('fluxian:library-change'));
    return true;
  } catch {
    return false;
  }
}

function getFavorites() {
  const entries = read();
  // Existing article bookmarks remain the source of truth for the article button.
  try {
    const result = entries.filter((item) => localStorage.getItem('fluxian-saved:' + key(item.href)) !== 'false');
    const seen = new Set(result.map((item) => key(item.href)));
    // Recover older article bookmarks even before the article is revisited.
    for (let i = 0; i < localStorage.length && result.length < 200; i++) {
      const stored = localStorage.key(i);
      if (!stored?.startsWith('fluxian-saved:') || localStorage.getItem(stored) !== 'true') continue;
      const href = publicHref(stored.slice('fluxian-saved:'.length));
      if (!href || seen.has(key(href))) continue;
      seen.add(key(href));
      result.push({ href, title: href.split('/').filter(Boolean).at(-1) || 'FLUXIAN', time: 0 });
    }
    return result;
  } catch {
    return entries;
  }
}

// Resolve aliases once per refresh, not once per visible study file.
export function favoriteLookup() {
  const saved = new Set(getFavorites().map((item) => key(item.href)));
  return (href: string) => saved.has(key(href));
}

export function isFavorite(href: string) {
  try {
    if (localStorage.getItem('fluxian-saved:' + key(href)) === 'true') return true;
  } catch {}
  return getFavorites().some((item) => key(item.href) === key(href));
}

export function setFavorite(href: string, title: string, saved: boolean) {
  const path = publicHref(href);
  if (!path || !title.trim()) return false;
  const items = getFavorites().filter((item) => key(item.href) !== key(path));
  if (saved && items.length >= 200) return false;
  try {
    if (/\/silicon-ashes\/(writing|courses)\//.test(path)) {
      localStorage.setItem('fluxian-saved:' + key(path), String(saved));
    }
  } catch {
    return false;
  }
  if (saved) items.unshift({ href: path, title: title.trim().slice(0, 300), time: Date.now() });
  return write(items);
}
