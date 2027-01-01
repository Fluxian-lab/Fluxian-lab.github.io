import { mountOnPage } from './pageLifecycle';
import { favoriteLookup, isFavorite, setFavorite } from './localLibrary';

mountOnPage((signal) => {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-study-favorite]')];
  if (!buttons.length) return;
  const zh = document.documentElement.lang === 'zh';
  const sync = () => {
    const lookup = favoriteLookup();
    for (const button of buttons) {
      const saved = lookup(button.dataset.studyFavorite ?? '');
      if (!button.hidden && button.getAttribute('aria-pressed') === String(saved)) continue;
      button.setAttribute('aria-pressed', String(saved));
      button.textContent = saved ? (zh ? '已收藏' : 'Saved') : zh ? '收藏' : 'Save';
      button.hidden = false;
    }
  };
  for (const button of buttons) {
    button.addEventListener(
      'click',
      () => {
        const href = button.dataset.studyFavorite ?? '';
        const name = button.closest('[data-study-file]')?.querySelector('h3')?.textContent?.trim() || href;
        const ok = setFavorite(href, name, !isFavorite(href));
        if (!ok) button.title = zh ? '本地保存失败' : 'Local save failed';
        else button.removeAttribute('title');
      },
      { signal },
    );
  }
  window.addEventListener('fluxian:library-change', sync, { signal });
  window.addEventListener(
    'storage',
    (e) => {
      if (!e.key || e.key === 'fluxian-library-favorites-v1' || e.key.startsWith('fluxian-saved:')) sync();
    },
    { signal },
  );
  sync();
});
