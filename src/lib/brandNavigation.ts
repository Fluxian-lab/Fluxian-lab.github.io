import settings from '../data/admin-settings.json';
import { routePath, type SiteLang } from './siteRoutes';

export function brandNavigation(lang: SiteLang, home = false) {
  const hrefs: Record<string, string> = {
    home: routePath('brand-home', lang),
    resources: routePath('resources', lang),
    projects: home ? '#works' : routePath('projects', lang),
    labs: routePath('labs', lang),
  };
  return settings.nav.flatMap((item) => {
    const href = hrefs[item.id];
    return href ? [{ label: item[lang], href }] : [];
  });
}
