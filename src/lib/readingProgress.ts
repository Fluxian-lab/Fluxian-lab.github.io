import { mountOnPage } from './pageLifecycle';
import { isFavorite, setFavorite } from './localLibrary';

mountOnPage((signal) => {
  const tools = document.querySelector<HTMLElement>('[data-reading-tools]');
  const content = document.querySelector<HTMLElement>('.article-page .prose, .course-prose');
  const project = document.querySelector<HTMLElement>('.project-detail-content, .case-sections');
  if (tools && (content || project)) initializeReading(tools, (content || project)!, signal, !content);
});

function initializeReading(panel: HTMLElement, prose: HTMLElement, signal: AbortSignal, project: boolean) {
  const progress = panel.querySelector<HTMLProgressElement>('progress');
  const resume = panel.querySelector<HTMLButtonElement>('[data-reading-resume]');
  const trace = panel.querySelector<HTMLElement>('[data-reading-trace]');
  if (!progress || !resume || !trace) return;
  const key = 'fluxian-reading:' + location.pathname.replace(/\/$/, '');
  let saved = 0;
  try {
    const value = Number(localStorage.getItem(key));
    saved = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  } catch {}
  if (!project) {
    // Keep the controls in the reading column, never as a third course grid item.
    panel.dataset.reader = '';
    prose.prepend(panel);
  }
  panel.hidden = false;
  const save = panel.querySelector<HTMLButtonElement>('[data-reading-save]');
  if (save && !project) {
    const label = save.querySelector('span')!;
    const error = panel.querySelector<HTMLElement>('[data-reading-error]')!;
    const href = location.pathname;
    const title = document.querySelector('main h1')?.textContent?.trim() || document.title;
    let bookmarked = isFavorite(href);
    const syncSave = () => {
      save.setAttribute('aria-pressed', String(bookmarked));
      label.textContent = bookmarked ? (save.dataset.savedLabel ?? '') : (save.dataset.saveLabel ?? '');
    };
    save.hidden = false;
    syncSave();
    save.addEventListener(
      'click',
      () => {
        error.hidden = setFavorite(href, title, !bookmarked);
        bookmarked = isFavorite(href);
        syncSave();
      },
      { signal },
    );
    save.addEventListener(
      'blur',
      () => {
        error.hidden = true;
      },
      { signal },
    );
    const refreshBookmark = () => {
      bookmarked = isFavorite(href);
      syncSave();
    };
    window.addEventListener('fluxian:library-change', refreshBookmark, { signal });
    window.addEventListener('storage', refreshBookmark, { signal });
  }
  const indicator = panel.querySelector<HTMLElement>('[data-reading-percent]');
  const outline = panel.querySelector<HTMLDetailsElement>('[data-reading-outline]');
  const section = panel.querySelector<HTMLElement>('[data-reading-section]');
  const headings = project ? [] : Array.from(prose.querySelectorAll<HTMLElement>('h2, h3'));
  headings.forEach((heading, index) => {
    if (heading.id) return;
    let id = `reading-section-${index + 1}`;
    while (document.getElementById(id)) id += '-section';
    heading.id = id;
  });
  const outlineLinks: HTMLAnchorElement[] = [];
  if (!project && outline && headings.length >= 2) {
    const list = outline.querySelector('nav')!;
    const summary = outline.querySelector('summary')!;
    for (const heading of headings) {
      const link = document.createElement('a');
      link.href = '#' + encodeURIComponent(heading.id);
      link.textContent = heading.textContent?.trim() || heading.id;
      if (heading.tagName === 'H3') link.classList.add('subheading');
      link.addEventListener(
        'click',
        (event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          outline.open = false;
          if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        },
        { signal },
      );
      list.append(link);
      outlineLinks.push(link);
    }
    outline.hidden = false;
    outline.addEventListener(
      'toggle',
      () => {
        if (!outline.open) return;
        const rect = panel.getBoundingClientRect();
        outline.toggleAttribute('data-up', rect.top > innerHeight - rect.bottom);
        const active = list.querySelector<HTMLElement>('[aria-current]');
        list.scrollTop = active ? active.offsetTop - (list.clientHeight - active.offsetHeight) / 2 : 0;
      },
      { signal },
    );
    const dismiss = (event: Event) => {
      if (outline.open && event.target instanceof Node && !outline.contains(event.target)) outline.open = false;
    };
    document.addEventListener('pointerdown', dismiss, { signal });
    document.addEventListener('focusin', dismiss, { signal });
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || !outline.open || document.querySelector('dialog[open]')) return;
        outline.open = false;
        summary.focus({ preventScroll: true });
      },
      { signal },
    );
  }
  resume.hidden = project || saved < 0.05 || saved >= 0.98 || Boolean(location.hash);
  if (!resume.hidden) resume.append(' ' + Math.round(saved * 100) + '%');
  let active = -1;
  let started = false;
  let frame = 0;
  let timer = 0;

  const geometry = () => {
    const rect = prose.getBoundingClientRect();
    const top = Math.max(0, rect.top + scrollY - 80);
    const end = Math.min(document.documentElement.scrollHeight - innerHeight, rect.bottom + scrollY - innerHeight + 24);
    return { top, length: Math.max(1, end - top) };
  };

  const current = () => {
    const { top, length } = geometry();
    return Math.max(0, Math.min(1, (scrollY - top) / length));
  };

  const persist = () => {
    if (!started || project) return;
    try {
      localStorage.setItem(key, String(current()));
    } catch {}
  };

  const chapterAtCursor = (value: number) => {
    if (!outlineLinks.length || value >= 99.99) return outlineLinks.length - 1;
    // Headings are in reading order. Avoid measuring the whole lesson on every frame.
    let low = 0,
      high = headings.length;
    const cursor = Math.max(panel.getBoundingClientRect().bottom + 24, Math.min(200, innerHeight * 0.32));
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (headings[mid]!.getBoundingClientRect().top <= cursor) low = mid + 1;
      else high = mid;
    }
    return low - 1;
  };

  const update = () => {
    frame = 0;
    const value = current() * 100;
    const next = chapterAtCursor(value);
    trace.hidden = prose.scrollHeight <= innerHeight * 1.15;
    trace.style.setProperty('--trace-progress', `${value.toFixed(3)}%`);
    trace.dataset.edge = value <= 0.01 ? 'start' : value >= 99.99 ? 'end' : 'middle';
    progress.value = value;
    if (project) return;
    const percent = Math.round(value) + '%';
    if (indicator && indicator.textContent !== percent) {
      indicator.textContent = percent;
      indicator.style.setProperty('--read', percent);
    }
    if (active !== next) {
      outlineLinks[active]?.removeAttribute('aria-current');
      active = next;
      outlineLinks[active]?.setAttribute('aria-current', 'location');
      if (section) section.textContent = outlineLinks[active]?.textContent ?? '';
    }
  };

  const scroll = () => {
    if (!frame) frame = requestAnimationFrame(update);
    if (project) return;
    if (!started && current() > 0.01) started = true;
    if (started && !resume.hidden) resume.hidden = true;
    clearTimeout(timer);
    timer = window.setTimeout(persist, 300);
  };

  resume.addEventListener('click', () => {
    resume.hidden = true;
    const { top, length } = geometry();
    window.scrollTo({ top: top + length * saved, behavior: 'instant' });
    started = true;
    update();
    const target = headings[active] ?? prose;
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    persist();
  });
  addEventListener('scroll', scroll, { passive: true, signal });
  addEventListener('resize', update, { signal });
  const observer = new ResizeObserver(() => {
    if (!frame) frame = requestAnimationFrame(update);
  });
  observer.observe(prose);
  addEventListener('pagehide', persist, { signal });
  signal.addEventListener(
    'abort',
    () => {
      persist();
      observer.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    },
    { once: true },
  );
  update();
}
