import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Pages installs the same Python tools used by prepare-brand-fonts.py.
// Node-only checkouts always retain the complete Fontsource fallback.
export const typographyIntegration = () => ({
  name: 'fluxian:typography',
  hooks: {
    'astro:build:done': ({ dir, logger }) => {
      const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
      const script = fileURLToPath(new URL('./font-slices.py', import.meta.url));
      const { status, error, stderr, stdout } = spawnSync(python, [script, fileURLToPath(dir)], { encoding: 'utf8' });
      if (status === 0) return logger.info(stdout.trim());
      if (!process.env.CI && (error?.code === 'ENOENT' || stderr?.includes('ModuleNotFoundError'))) {
        logger.warn('Using full webfonts. Install fonttools and brotli to enable variable font slicing.');
        return;
      }
      throw error || new Error(stderr || 'Failed to build font slices');
    },
  },
});
