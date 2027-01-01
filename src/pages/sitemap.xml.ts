import { getCollection } from 'astro:content';
import { coursePaths } from '../data/courseCatalog';
import { labs } from '../data/labs';
import { absoluteUrl } from '../data/siteConfig';
import { canonicalRoutes } from '../lib/siteRoutes';
import { articles, articlePath } from '../lib/articles';
import { riverbound, riverboundPath } from '../lib/riverbound';
import { knowledgeTopics, topicPath } from '../lib/knowledgeTopics';

const staticRoutes = [
  ...new Set(
    canonicalRoutes
      .filter((route) => route.kind === 'static' && route.sitemap)
      .flatMap((route) => [route.zh.path, route.en.path]),
  ),
];

const xmlEscape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function GET() {
  const course = await getCollection('course');
  const fallbackDate = new Date('2026-07-06T00:00:00Z');

  const courseDates = course.flatMap((entry) => entry.data.sources.map((source) => source.reviewedAt));
  const courseLastmod = courseDates.sort((a, b) => b.valueOf() - a.valueOf())[0] ?? fallbackDate;
  const courseRoutes = [
    { path: `${coursePaths.zh}/`, lastmod: courseLastmod, priority: '0.86' },
    ...course.map((entry) => ({
      path: `${coursePaths.zh}/${entry.id}/`,
      lastmod: courseLastmod,
      priority: '0.78',
    })),
    ...['schedule', 'instructor', 'reference', 'handout'].map((slug) => ({
      path: `${coursePaths.zh}/${slug}/`,
      lastmod: courseLastmod,
      priority: '0.7',
    })),
    { path: `${coursePaths.en}/`, lastmod: courseLastmod, priority: '0.72' },
  ];

  const seenPaths = new Set<string>();
  const entries = [
    ...staticRoutes.map((path) => ({
      path,
      lastmod: fallbackDate,
      priority: path === '/' || path === '/en/' ? '1.0' : path.includes('silicon-ashes') ? '0.8' : '0.55',
    })),
    ...courseRoutes,
    ...labs.map(({ href }) => ({ path: href, lastmod: new Date('2027-01-01T00:00:00Z'), priority: '0.7' })),
    ...(articles[0] ? [{ path: articlePath(), lastmod: new Date(articles[0].date), priority: '0.6' }] : []),
    ...articles.map(({ slug, date }) => ({ path: articlePath(slug), lastmod: new Date(date), priority: '0.55' })),
    ...(riverbound[0] ? [{ path: riverboundPath(), lastmod: new Date(riverbound[0].date), priority: '0.6' }] : []),
    ...riverbound.map(({ slug, date }) => ({ path: riverboundPath(slug), lastmod: new Date(date), priority: '0.55' })),
    ...knowledgeTopics.flatMap((topic) =>
      (['zh', 'en'] as const).map((lang) => ({
        path: topicPath(topic.id, lang),
        lastmod: courseLastmod,
        priority: '0.55',
      })),
    ),
  ].filter((entry) => {
    if (seenPaths.has(entry.path)) return false;
    seenPaths.add(entry.path);
    return true;
  });

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (entry) => `  <url>
    <loc>${xmlEscape(absoluteUrl(entry.path))}</loc>
    <lastmod>${entry.lastmod.toISOString().slice(0, 10)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>`;

  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
}
