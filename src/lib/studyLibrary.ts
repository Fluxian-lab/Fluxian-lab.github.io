import { mountOnPage } from './pageLifecycle';

mountOnPage((signal) => {
  const library = document.querySelector<HTMLElement>('[data-study-library]');
  if (!library) return;
  const query = library.querySelector<HTMLInputElement>('[data-study-query]');
  const subject = library.querySelector<HTMLSelectElement>('[data-study-subject]');
  const format = library.querySelector<HTMLSelectElement>('[data-study-format]');
  const folder = library.querySelector<HTMLSelectElement>('[data-study-folder]');
  const count = library.querySelector<HTMLElement>('[data-study-count]');
  const saved = library.querySelector<HTMLButtonElement>('[data-only-saved]');
  const share = library.querySelector<HTMLButtonElement>('[data-study-share]');
  if (!query || !subject || !format || !count || !saved || !share) return;
  const empty = library.querySelector<HTMLElement>('[data-study-empty]');
  const emptyText = empty?.querySelector('span');
  const defaultEmpty = emptyText?.textContent ?? '';
  const resetButton = library.querySelector<HTMLButtonElement>('[data-study-reset]');
  const volumes = library.querySelectorAll<HTMLElement>('.study-volume');
  const rows = [...library.querySelectorAll<HTMLElement>('[data-study-file]')];
  const courses = [...library.querySelectorAll<HTMLElement>('[data-course-link]')];
  const zh = library.dataset.lang === 'zh';
  const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();
  const termsByItem = new Map(
    [...rows, ...courses].map((item) => [item, normalize(item.dataset.keywords ?? item.dataset.terms ?? '')]),
  );
  let onlySaved = false;
  let notice: HTMLElement | null = null;
  let noticeTimer: number | undefined;
  const clearNotice = () => {
    clearTimeout(noticeTimer);
    notice?.replaceChildren();
    notice = null;
  };
  signal.addEventListener('abort', clearNotice, { once: true });
  const copy = async (url: URL, status: HTMLElement | null) => {
    if (!status) return;
    clearNotice();
    notice = status;
    try {
      await navigator.clipboard.writeText(url.href);
      if (notice !== status) return;
      status.textContent = zh ? '链接已复制' : 'Link copied';
      noticeTimer = window.setTimeout(clearNotice, 2200);
    } catch {
      if (notice !== status) return;
      const field = document.createElement('input');
      field.readOnly = true;
      field.value = url.href;
      field.setAttribute('aria-label', zh ? '复制此链接' : 'Copy this link');
      status.append(field);
      field.focus();
      field.select();
      field.addEventListener('blur', clearNotice, { once: true });
    }
  };

  const filterUrl = (url: URL) => {
    url.hash = '';
    const filters = [
      ['q', query.value.trim()],
      ['subject', subject.value],
      ['format', format.value],
      ['folder', folder?.value ?? ''],
    ] as const;
    for (const [key, value] of filters) {
      if (value && (key === 'q' || value !== '*')) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    return url;
  };
  const update = (sync = true) => {
    clearNotice();
    const terms = normalize(query.value).split(/\s+/).filter(Boolean);
    const includesTerms = (item: HTMLElement) => terms.every((term) => termsByItem.get(item)?.includes(term));
    const subfolder = folder && folder.value !== '*' ? folder.value : '';
    let lectures = 0;
    for (const course of courses) {
      course.hidden =
        onlySaved ||
        Boolean(subfolder) ||
        !['*', 'practice'].includes(format.value) ||
        (subject.value !== '*' && course.dataset.topic !== subject.value) ||
        !includesTerms(course);
      if (!course.hidden) lectures++;
    }
    let matches = 0;
    let favorites = 0;
    for (const row of rows) {
      const favorited = onlySaved && row.querySelector('[data-study-favorite][aria-pressed="true"]');
      if (favorited) favorites++;
      row.hidden =
        (onlySaved && !favorited) ||
        !includesTerms(row) ||
        (subject.value !== '*' && row.dataset.subject !== subject.value) ||
        (format.value !== '*' && row.dataset.format !== format.value) ||
        (!!subfolder && row.dataset.folder !== subfolder && !row.dataset.folder?.startsWith(subfolder + '/'));
      if (!row.hidden) matches++;
    }
    const parts = [];
    if (lectures)
      parts.push(zh ? `${lectures} 门随讲随练` : `${lectures} practice ${lectures === 1 ? 'course' : 'courses'}`);
    if (matches || !lectures) parts.push(zh ? `${matches} 份资料` : `${matches} ${matches === 1 ? 'file' : 'files'}`);
    count.textContent = parts.join(' · ');
    for (const volume of volumes) {
      volume.hidden = !volume.querySelector('[data-study-file]:not([hidden]), [data-course-link]:not([hidden])');
    }
    if (resetButton)
      resetButton.hidden = !terms.length && subject.value === '*' && format.value === '*' && !onlySaved && !subfolder;
    if (empty) empty.hidden = matches + lectures > 0;
    if (emptyText)
      emptyText.textContent =
        onlySaved && !favorites
          ? zh
            ? '这台设备还没有收藏。点资料旁的「收藏」即可加入。'
            : 'No favorites on this device. Use Save next to a file to add it.'
          : defaultEmpty;
    saved.setAttribute('aria-pressed', String(onlySaved));
    share.disabled = onlySaved;
    share.title = onlySaved ? (zh ? '收藏仅保存在本机' : 'Favorites are local to this device') : '';
    if (!sync) return;
    const url = filterUrl(new URL(location.href));
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  };

  const restore = () => {
    onlySaved = false;
    const params = new URLSearchParams(location.search);
    const target = rows.find((row) => '#' + row.id === location.hash);
    query.value = target ? '' : (params.get('q') ?? '').slice(0, 200);
    const select = (field: HTMLSelectElement, value?: string | null) => {
      field.value = value && Array.from(field.options).some((option) => option.value === value) ? value : '*';
    };
    select(subject, target ? target.dataset.subject : params.get('subject'));
    select(format, target ? '*' : params.get('format'));
    if (folder) select(folder, target ? '*' : params.get('folder'));
    update(false);
    target?.scrollIntoView({ block: 'nearest' });
  };
  const reset = () => {
    query.value = '';
    subject.value = '*';
    format.value = '*';
    if (folder) folder.value = '*';
    onlySaved = false;
    update();
    query.focus();
  };
  const changeSubject = () => {
    if (folder) folder.value = '*';
    update();
  };
  query.addEventListener(
    'input',
    (e) => {
      if (!(e instanceof InputEvent && e.isComposing)) update();
    },
    { signal },
  );
  query.addEventListener('compositionend', () => update(), { signal });
  query.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || e.key !== 'Enter') return;
      e.preventDefault();
      const first = library.querySelector<HTMLElement>(
        '[data-course-link]:not([hidden]), [data-study-file]:not([hidden]) a, [data-study-empty]:not([hidden]) button',
      );
      first?.focus({ preventScroll: true });
      first?.scrollIntoView({ block: 'nearest' });
    },
    { signal },
  );
  subject.addEventListener('change', changeSubject, { signal });
  folder?.addEventListener(
    'change',
    () => {
      if (folder.value !== '*') {
        subject.value = '*';
        if (format.value === 'practice') format.value = '*';
      }
      update();
    },
    { signal },
  );
  format.addEventListener(
    'change',
    () => {
      if (format.value === 'practice') {
        if (folder) folder.value = '*';
        onlySaved = false;
      }
      update();
    },
    { signal },
  );
  saved.addEventListener(
    'click',
    () => {
      onlySaved = !onlySaved;
      if (onlySaved && format.value === 'practice') format.value = '*';
      update();
    },
    { signal },
  );
  const refreshFavorites = () => {
    if (!onlySaved) return;
    queueMicrotask(() => {
      if (signal.aborted || !onlySaved) return;
      const focused = document.activeElement?.closest<HTMLElement>('[data-study-file]');
      update(false);
      if (focused?.hidden) {
        const visible =
          rows.find((row, i) => i > rows.indexOf(focused) && !row.hidden) ?? rows.filter((row) => !row.hidden).at(-1);
        (visible?.querySelector<HTMLButtonElement>('[data-study-favorite]') ?? saved).focus();
      }
    });
  };
  window.addEventListener('fluxian:library-change', refreshFavorites, { signal });
  window.addEventListener('storage', refreshFavorites, { signal });
  window.addEventListener('popstate', restore, { signal });
  window.addEventListener('hashchange', restore, { signal });
  share.addEventListener(
    'click',
    () => {
      const url = filterUrl(new URL(location.pathname, location.origin));
      void copy(url, library.querySelector('[data-study-share-status]'));
    },
    { signal },
  );
  // Show the hand-off to the browser without assuming a download finished.
  library.addEventListener(
    'click',
    (event) => {
      if (
        !(event.target instanceof Element) ||
        document.documentElement.dataset.motion === 'off' ||
        matchMedia('(prefers-reduced-motion:reduce)').matches
      )
        return;
      const arrow = event.target.closest('a[download]')?.querySelector('[data-download-arrow]');
      if (!arrow) return;
      arrow.getAnimations().forEach((a) => a.cancel());
      arrow.animate(
        [
          { transform: 'translateY(0)' },
          { transform: 'translateY(4px)', opacity: 0.15, offset: 0.48 },
          { transform: 'translateY(-4px)', opacity: 0, offset: 0.5 },
          { transform: 'translateY(0)', opacity: 1 },
        ],
        { duration: 410, easing: 'ease-out' },
      );
    },
    { signal },
  );
  for (const row of rows) {
    row.querySelector('[data-study-copy]')?.addEventListener(
      'click',
      () => {
        const url = new URL(location.pathname, location.origin);
        url.hash = row.id;
        void copy(url, row.querySelector('[data-file-status]'));
      },
      { signal },
    );
  }
  library
    .querySelectorAll('[data-study-reset], [data-empty-reset]')
    .forEach((button) => button.addEventListener('click', reset, { signal }));
  library.querySelectorAll<HTMLElement>('[data-study-controls]').forEach((control) => {
    control.hidden = false;
  });
  restore();
});
