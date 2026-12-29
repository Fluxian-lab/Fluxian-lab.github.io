// One scroll handler in SiteNavigationRuntime drives all the local chapter lists.
export function sectionNavigation(signal: AbortSignal) {
  const nav = document.querySelector<HTMLElement>(
    '.editorial-home .section-links, .profile-hero .section-nav, .project-detail-layout > .case-nav, .case-sections > .case-toc, .evidence-archive .category-links',
  );
  if (!nav) return;
  const entries = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')).flatMap((link) => {
    const section = document.getElementById(link.hash.slice(1));
    return section ? [{ link, section }] : [];
  });
  if (!entries.length) return;
  const home = nav.closest('.editorial-home');
  const dock = nav.closest('.section-dock');
  let active = -1;
  let previousWidth = 0;
  // Deliberately scroll the list only. scrollIntoView here also moves the article.
  function reveal(link: HTMLElement) {
    if (!nav || nav.scrollWidth <= nav.clientWidth + 1) return;
    const track = nav.getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    if (rect.right > track.right - 10 || rect.left < track.left + 10) {
      nav.scrollLeft += (rect.left + rect.right - track.left - track.right) / 2;
    }
  }
  nav.addEventListener(
    'keydown',
    (event) => {
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const current = entries.findIndex(({ link }) => link === event.target);
      if (current < 0) return;
      const last = entries.length - 1;
      const vertical = !!home && innerWidth > 900;
      const next = new Map([
        ['ArrowLeft', Math.max(0, current - 1)],
        ['ArrowRight', Math.min(last, current + 1)],
        ...(vertical
          ? ([
              ['ArrowUp', Math.max(0, current - 1)],
              ['ArrowDown', Math.min(last, current + 1)],
            ] as const)
          : []),
        ['Home', 0],
        ['End', last],
      ]).get(event.key);
      if (next === undefined) return;
      event.preventDefault();
      const link = entries[next]?.link;
      if (!link) return;
      link.focus();
      reveal(link);
    },
    { signal },
  );

  return (scroll: number, headerHeight: number) => {
    const phone = innerWidth <= 900;
    const horizontal = phone || nav.matches('.case-toc, .category-links');
    const line = Math.max(Math.min(220, innerHeight * 0.24), headerHeight + (horizontal ? 76 : 26));
    const width = nav.clientWidth;
    const docked = phone && dock && dock.getBoundingClientRect().top <= 8;
    let index = 0;
    entries.forEach(({ section }, i) => {
      if (section.getBoundingClientRect().top <= line) index = i;
    });
    if (scroll + innerHeight >= document.documentElement.scrollHeight - 4) {
      // Several short final sections can share the same maximum scroll position.
      const anchored = entries.findIndex(
        ({ link, section }) =>
          link.hash === location.hash &&
          section.getBoundingClientRect().top >= headerHeight - 1 &&
          section.getBoundingClientRect().top < innerHeight,
      );
      index = anchored >= 0 ? anchored : entries.length - 1;
    }
    const away = phone && scroll > 42;
    if (home && home.hasAttribute('data-cover-away') !== away) {
      home.toggleAttribute('data-cover-away', away);
      window.dispatchEvent(new Event('fluxian:cover-change'));
    }
    home?.toggleAttribute('data-reading', scroll > innerHeight * 0.35);
    dock?.toggleAttribute('data-docked', Boolean(docked));
    if (index === active && previousWidth === width) return;
    const current = entries[index];
    if (!current) return;
    if (index !== active) {
      entries[active]?.link.removeAttribute('aria-current');
      current.link.setAttribute('aria-current', 'location');
      active = index;
    }
    previousWidth = width;
    if (horizontal && !nav.querySelector(':focus-visible')) reveal(current.link);
  };
}
