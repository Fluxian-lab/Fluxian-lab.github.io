import { coursePaths } from './courseCatalog';
import { routePath } from '../lib/siteRoutes';

const courseBase = `${coursePaths.zh}/`;

export type SiliconEmbersLang = 'zh' | 'en';

export const siliconEmbersHomeCopy = {
  zh: {
    htmlLabel: 'FLUXIAN-LAB 主站',
    brand: '硅基余烬',
    wordmark: 'silicon-embers',
    homeHref: '/',
    skipLabel: '跳到正文',
    navLabel: '主站导航',
    switchHref: '/en/',
    switchLabel: 'EN',
    nav: [
      { label: '主站', href: '/' },
      { label: '资源', href: '/resources/' },
      { label: '作品', href: '#works' },
      { label: '实验室', href: routePath('labs', 'zh') },
    ],
    hero: {
      eyebrow: '',
      title: '硅基余烬',
      lead: '技术越明亮，人类越需要凝视自己的阴影。',
      sublead: '在硅基智能升起的年代，记录碳基人类尚未熄灭的余温。',
      actionsLabel: '主要入口',
      actions: [
        { label: '查看作品', href: '/projects', variant: 'primary' },
        { label: '复习资料', href: '/resources/', variant: 'default' },
      ],
    },
    thesis: {
      kicker: 'thesis',
      title: '在技术里保留判断。',
      body: '这里整理博客、课程和资源，关注 AI 如何进入科研、教育与表达。',
      principles: [
        { title: '判断', body: '先看清问题，再选择工具。' },
        { title: '流程', body: '把方法落到可复用的步骤。' },
        { title: '实践', body: '让内容服务具体工作。' },
      ],
    },
    operatingSystem: {
      kicker: 'system',
      title: '从问题到方法',
      body: '把观察写成文章，把方法整理成课程和模板。',
      railLabel: 'workflow',
      phases: [
        {
          code: 'observe',
          title: '观察日常',
          body: '从教学、科研和表达现场开始。',
          output: '文章',
        },
        {
          code: 'compose',
          title: '写出判断',
          body: '把经验整理成可讨论的文本。',
          output: '框架',
        },
        {
          code: 'transfer',
          title: '整理方法',
          body: '把 AI 方法拆成课、模板和清单。',
          output: '课程',
        },
        {
          code: 'return',
          title: '回到实践',
          body: '用反馈修正语言和工具。',
          output: '实践',
        },
      ],
    },
    writing: {
      kicker: 'blog',
      title: '博客',
      more: '全部文章 →',
      href: '/silicon-ashes/writing/',
      empty: '文章正在整理。',
      fallbackReadingTime: 'note',
    },
    signalDesk: {
      kicker: 'next',
      title: '下一步',
      body: '选择文章或资源。',
      statsLabel: 'signal',
      postCountLabel: '篇文章',
      stats: [{ value: '8h', label: '课程起步' }],
      lanes: [
        {
          code: 'read',
          title: '读文章',
          body: '从问题开始。',
          href: '/silicon-ashes/writing/',
          cta: '进入博客',
        },
        {
          code: 'learn',
          title: '学流程',
          body: '把方法落到个人工作。',
          href: '/resources/',
          cta: '课程资料',
        },
        {
          code: 'use',
          title: '查找复习资料',
          body: '按课程检索和下载。',
          href: '/resources/',
          cta: '进入资源',
        },
      ],
    },
    course: {
      kicker: 'course',
      title: 'AI 编程与科研效率基础课',
      body: '面向非计算机背景。目标是一套可执行的科研 AI 工作流。',
      links: [
        { label: '课程资料', href: '/resources/' },
        { label: '课程首页', href: courseBase },
        { label: '课程安排', href: `${courseBase}schedule/` },
        { label: '连续讲义', href: `${courseBase}handout/` },
      ],
    },
    resources: {
      kicker: 'resources',
      title: '资源',
      body: '按科目查找和下载复习资料。',
      links: [{ label: '课程资料', href: '/resources/' }],
    },
    footer: {
      note: '© 2026 FLUXIAN-LAB',
      contact: '联系',
      aboutHref: '/#contact',
    },
  },
  en: {
    htmlLabel: 'FLUXIAN-LAB site',
    brand: 'silicon-embers',
    wordmark: 'silicon-embers',
    homeHref: '/en/',
    skipLabel: 'Skip to content',
    navLabel: 'Main navigation',
    switchHref: '/',
    switchLabel: '中文',
    nav: [
      { label: 'Home', href: '/en/' },
      { label: 'Resources', href: '/en/resources/' },
      { label: 'Projects', href: '#works' },
      { label: 'Labs', href: routePath('labs', 'en') },
    ],
    hero: {
      eyebrow: '',
      title: 'silicon-embers',
      lead: 'Notes on AI, research, and education.',
      sublead: 'Exploring how technology changes human work and learning.',
      actionsLabel: 'Primary links',
      actions: [
        { label: 'View projects', href: '/en/projects', variant: 'primary' },
        { label: 'Study archive', href: '/en/resources/', variant: 'default' },
      ],
    },
    thesis: {
      kicker: 'thesis',
      title: 'Keep judgment inside technology.',
      body: 'Essays, courses, and resources on how AI enters research, education, and expression.',
      principles: [
        { title: 'Judgment', body: 'Understand the problem before choosing tools.' },
        { title: 'Workflow', body: 'Turn methods into reusable steps.' },
        { title: 'Practice', body: 'Make content serve real work.' },
      ],
    },
    operatingSystem: {
      kicker: 'system',
      title: 'From problem to method',
      body: 'Turn observations into essays, and methods into courses and templates.',
      railLabel: 'workflow',
      phases: [
        {
          code: 'observe',
          title: 'Observe daily work',
          body: 'Start from teaching, research, and expression.',
          output: 'essays',
        },
        {
          code: 'compose',
          title: 'Write the judgment',
          body: 'Turn experience into discussable text.',
          output: 'frames',
        },
        {
          code: 'transfer',
          title: 'Package the method',
          body: 'Break AI methods into lessons, templates, and checklists.',
          output: 'courses',
        },
        {
          code: 'return',
          title: 'Return to practice',
          body: 'Revise language and tools with feedback.',
          output: 'practice',
        },
      ],
    },
    writing: {
      kicker: 'blog',
      title: 'Blog',
      more: 'All articles →',
      href: '/en/silicon-ashes/writing/',
      empty: 'Articles are being organized.',
      fallbackReadingTime: 'note',
    },
    signalDesk: {
      kicker: 'next',
      title: 'Choose the next action',
      body: 'Pick an essay or a resource.',
      statsLabel: 'signal',
      postCountLabel: 'essays',
      stats: [{ value: '8h', label: 'course start' }],
      lanes: [
        {
          code: 'read',
          title: 'Read an essay',
          body: 'Start from the question.',
          href: '/en/silicon-ashes/writing/',
          cta: 'Open blog',
        },
        {
          code: 'learn',
          title: 'Learn a workflow',
          body: 'Bring methods into personal work.',
          href: '/en/resources/',
          cta: 'Course materials',
        },
        {
          code: 'use',
          title: 'Find study materials',
          body: 'Search and download by subject.',
          href: '/en/resources/',
          cta: 'Open resources',
        },
      ],
    },
    course: {
      kicker: 'course',
      title: 'AI Programming and Research Efficiency Basics',
      body: 'For non-CS backgrounds. The goal is an executable research AI workflow.',
      links: [
        { label: 'Course materials', href: '/en/resources/' },
        { label: 'English course overview', href: `${coursePaths.en}/` },
        { label: 'Schedule · Chinese', href: `${courseBase}schedule/` },
        { label: 'Handout · Chinese', href: `${courseBase}handout/` },
      ],
    },
    resources: {
      kicker: 'resources',
      title: 'Resources',
      body: 'Find and download study materials by subject.',
      links: [{ label: 'Course materials', href: '/en/resources/' }],
    },
    footer: {
      note: '© 2026 FLUXIAN-LAB',
      contact: 'Contact',
      aboutHref: '/en/#contact',
    },
  },
} as const;

export type SiliconEmbersHomeCopy = (typeof siliconEmbersHomeCopy)[SiliconEmbersLang];
export interface SiliconEmbersNavCopy {
  htmlLabel: string;
  brand: string;
  homeHref: string;
  navLabel: string;
  switchHref: string;
  switchLabel: string;
  nav: readonly { label: string; href: string }[];
}
export type SiliconEmbersHeroCopy = SiliconEmbersHomeCopy['hero'];
export type SiliconEmbersThesisCopy = SiliconEmbersHomeCopy['thesis'];
export type SiliconEmbersOperatingSystemCopy = SiliconEmbersHomeCopy['operatingSystem'];
export type SiliconEmbersWritingCopy = SiliconEmbersHomeCopy['writing'];
export type SiliconEmbersSignalDeskCopy = SiliconEmbersHomeCopy['signalDesk'];
export type SiliconEmbersLinkSectionCopy = SiliconEmbersHomeCopy['course'] | SiliconEmbersHomeCopy['resources'];

export const siliconEmbersArticleAlternates: Readonly<Record<string, string>> = {
  'ai-research-efficiency-101': 'en-ai-research-workflow-101',
  'en-ai-research-workflow-101': 'ai-research-efficiency-101',
  'chemistry-ai-toolbox': 'en-chemistry-ai-toolbox',
  'en-chemistry-ai-toolbox': 'chemistry-ai-toolbox',
  'prompt-engineering-for-research': 'en-prompting-as-task-design',
  'en-prompting-as-task-design': 'prompt-engineering-for-research',
};
