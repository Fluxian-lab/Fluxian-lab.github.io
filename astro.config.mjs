import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { studyAliasIntegration } from './scripts/lib/study-aliases.mjs';
import { pwaReleaseIntegration } from './scripts/stamp-pwa-release.mjs';

import { labIntegration } from './scripts/build-lab.mjs';
import { typographyIntegration } from './scripts/typography.mjs';
import { securityIntegration } from './scripts/secure-pages.mjs';

export default defineConfig({
  site: 'https://fluxian-lab.github.io',
  base: '/',
  integrations: [mdx(), studyAliasIntegration(), pwaReleaseIntegration(), labIntegration(), typographyIntegration(), securityIntegration()],
  i18n: {
    defaultLocale: 'zh',
    locales: ['zh', 'en'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  vite: {
    // ClientRouter must not require data: URLs for inline module execution.
    build: { assetsInlineLimit: (path) => (path.endsWith('.js') ? false : undefined) },
    resolve: {
      preserveSymlinks: true,
    },
  },
});
