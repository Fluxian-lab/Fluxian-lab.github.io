import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { canonicalRoutes, routePath } from '../lib/siteRoutes';
import { coursePaths } from '../data/courseCatalog';
import { articles, articlePath } from '../lib/articles';
import { riverbound, riverboundPath } from '../lib/riverbound';
import projects from '../data/portfolio.json';
import { practiceCatalog } from '../lib/practiceCatalog';
import { getStudyMaterials } from '../lib/studyMaterials';
import { knowledgeTopics, topicKeywords, topicPath } from '../lib/knowledgeTopics';

export const prerender = true;

export const GET: APIRoute = async () => {
  const lessons = await getCollection('course', ({ data }) => data.kind === 'lesson' || data.kind === 'lab');
  const studyMaterials = getStudyMaterials();
  const entries = (['zh', 'en'] as const).flatMap((lang) => {
    const isZh = lang === 'zh';
    const labels = isZh
      ? { page: '页面', project: '作品', resource: '资源', course: '课程' }
      : { page: 'Page', project: 'Project', resource: 'Resource', course: 'Course' };
    return [
      {
        lang,
        title: isZh ? '实验室 · 浮阀精馏塔' : 'Labs · Valve tray distillation',
        href: '/labs/distillation/',
        kind: labels.resource,
        description: isZh
          ? '三维交互实验、苯–甲苯分离与 McCabe–Thiele 图解计算'
          : 'Interactive distillation column and McCabe–Thiele calculations in Chinese',
      },
      ...(isZh
        ? articles.map(({ title, slug, body }) => ({
            lang,
            title,
            href: articlePath(slug),
            kind: '文章',
            description: body.slice(0, 180),
          }))
        : []),
      ...riverbound.map(({ title, slug, body }) => ({
        lang,
        title,
        href: riverboundPath(slug),
        kind: isZh ? '摄影旅行' : 'Photography and travel',
        description: body.slice(0, 180),
      })),
      ...canonicalRoutes
        .filter(
          (route) =>
            route.kind === 'static' && route.id !== 'resources' && !projects.some((project) => project.id === route.id),
        )
        .map((route) => ({
          lang,
          title: route[lang].h1,
          href: route[lang].path,
          kind: labels.page,
          description: route.id.replaceAll('-', ' '),
        })),
      ...projects.map((project) => ({
        lang,
        title: project[lang].title,
        href: (isZh ? '' : '/en') + project.path,
        kind: labels.project,
        description: [
          project[lang].summary,
          project[lang].method,
          project[lang].status,
          topicKeywords(project.id),
        ].join(' · '),
      })),
      {
        lang,
        title: isZh ? '复习资料库' : 'Study archive',
        href: routePath('resources', lang),
        kind: labels.resource,
        description: isZh ? '复习笔记 期末考试 下载' : 'Study notes exam revision downloads',
      },
      ...practiceCatalog.map(({ course, href }) => ({
        lang,
        title: [course.subject, course.title].join(' · '),
        href,
        kind: labels.resource,
        description: [
          isZh ? '随讲随练 复测 考前' : 'Study practice in Chinese',
          ...course.chapters.map((c) => c.title),
        ].join(' '),
      })),
      ...knowledgeTopics.map((topic) => ({
        lang,
        title: topic[lang],
        href: topicPath(topic.id, lang),
        kind: isZh ? '主题' : 'Topic',
        description: [topic.zh, topic.en, ...topic.aliases].join(' · '),
      })),
      ...studyMaterials.map((item) => ({
        lang,
        title: item.title,
        href: routePath('resources', lang) + '#' + item.id,
        kind: labels.resource,
        description: [item.subject, item.format, item.size].join(' · '),
      })),
      {
        lang,
        title: isZh ? 'AI 编程与科研效率' : 'AI programming and research efficiency',
        href: coursePaths[lang] + '/',
        kind: labels.course,
        description: isZh ? '硅基余烬 · 课程' : 'Silicon Embers · Course',
      },
      ...(isZh
        ? lessons.map((lesson) => ({
            lang,
            title: lesson.data.title,
            href: coursePaths.zh + '/' + lesson.id + '/',
            kind: labels.course,
            description: lesson.data.summary,
          }))
        : []),
    ];
  });
  return new Response(JSON.stringify(entries), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
