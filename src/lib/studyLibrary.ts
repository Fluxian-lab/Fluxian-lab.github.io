import { mountOnPage } from './pageLifecycle';

mountOnPage((signal) => {
  const library = document.querySelector<HTMLElement>('[data-study-library]');

  if (library) {
    const query = library.querySelector<HTMLInputElement>('[data-study-query]');
    const subject = library.querySelector<HTMLSelectElement>('[data-study-subject]');
    const format = library.querySelector<HTMLSelectElement>('[data-study-format]');
    const folder = library.querySelector<HTMLSelectElement>('[data-study-folder]');
    const count = library.querySelector<HTMLElement>('[data-study-count]');
    const empty = library.querySelector<HTMLElement>('[data-study-empty]');
    const rows = [...library.querySelectorAll<HTMLElement>('[data-study-file]')];
    const buttons = [...library.querySelectorAll<HTMLButtonElement>('[data-subject]')];
    const zh = library.dataset.lang === 'zh';
  
    if (query && subject && format && count) {
      const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();
      const restoreFilters = () => {
        const params = new URLSearchParams(location.search);
        query.value = (params.get('q') ?? '').slice(0, 200);
        const requestedSubject = params.get('subject') ?? '*';
        const requestedFormat = params.get('format') ?? '*';
        subject.value = Array.from(subject.options).some((option) => option.value === requestedSubject)
          ? requestedSubject
          : '*';
        format.value = Array.from(format.options).some((option) => option.value === requestedFormat)
          ? requestedFormat
          : '*';
        if (folder) {
          const requestedFolder = params.get('folder') ?? '*';
          folder.value = Array.from(folder.options).some((option) => option.value === requestedFolder) ? requestedFolder : '*';
        }
        if (location.hash) {
          const target = rows.find((row) => '#' + row.id === location.hash);
          if (target) {
            query.value = '';
            subject.value = target.dataset.subject ?? '*';
            format.value = '*';
            if (folder) folder.value = '*';
          }
        }
      };
      const update = (sync = true) => {
        const terms = normalize(query.value).split(/\s+/).filter(Boolean);
        const courses = library.querySelectorAll<HTMLElement>('[data-course-link]');
        for (const course of courses) {
          course.hidden = (subject.value !== '*' && course.dataset.topic !== subject.value) || !terms.every((term) => normalize(course.dataset.terms ?? '').includes(term));
        }
        const matchedCourse = Array.from(courses).some((course) => !course.hidden);
        const strip = library.querySelector<HTMLElement>('.practice-links');
        if (strip) strip.hidden = !matchedCourse;
        let matches = 0;
        for (const row of rows) {
          const text = normalize(row.dataset.keywords || '');
          const visible =
            terms.every((term) => text.includes(term)) &&
            (subject.value === '*' || row.dataset.subject === subject.value) &&
            (format.value === '*' || row.dataset.format === format.value) &&
            (!folder || folder.value === '*' || row.dataset.folder === folder.value || row.dataset.folder?.startsWith(folder.value + '/'));
          row.hidden = !visible;
          if (visible) matches++;
        }
        count.textContent = zh ? `显示 ${matches} / ${rows.length} 份资料` : `Showing ${matches} of ${rows.length} files`;
        if (terms.length && matchedCourse && !matches) {
          count.textContent = zh ? '匹配的随讲随练见上方' : 'Matching practice is listed above';
        }
        if (empty) empty.hidden = matches > 0 || (terms.length > 0 && matchedCourse);
        for (const button of buttons) {
          button.setAttribute('aria-pressed', String(button.dataset.subject === subject.value));
        }
        if (sync) {
          const url = new URL(location.href);
          url.hash = '';
          const filters = [
            ['q', query.value.trim().slice(0, 200)],
            ['subject', subject.value === '*' ? '' : subject.value],
            ['format', format.value === '*' ? '' : format.value],
            ['folder', !folder || folder.value === '*' ? '' : folder.value],
          ] as const;
          for (const [key, value] of filters) {
            if (value) url.searchParams.set(key, value);
            else url.searchParams.delete(key);
          }
          if (url.href !== location.href) history.replaceState(history.state, '', url);
        }
      };
  
      for (const button of buttons) {
        button.addEventListener('click', () => {
          subject.value = button.dataset.subject ?? '*';
          if (folder) folder.value = '*';
          update();
        }, { signal });
      }
      query.addEventListener('input', () => update(), { signal });
      subject.addEventListener('change', () => {
        if (folder) folder.value = '*';
        update();
      }, { signal });
      folder?.addEventListener('change', () => {
        if (folder.value !== '*') subject.value = '*';
        update();
      }, { signal });
      format.addEventListener('change', () => update(), { signal });
      const restore = () => {
        restoreFilters();
        update(false);
        const target = rows.find((row) => '#' + row.id === location.hash);
        target?.scrollIntoView({ block: 'nearest' });
      };
      addEventListener('popstate', restore, { signal });
      addEventListener('hashchange', restore, { signal });
      library.querySelector('[data-study-share]')?.addEventListener('click', async () => {
        const feedback = library.querySelector<HTMLElement>('[data-study-share-status]');
        try {
          await navigator.clipboard.writeText(location.href);
          if (feedback) feedback.textContent = zh ? '链接已复制' : 'Link copied';
        } catch {
          if (feedback) feedback.textContent = zh ? '请复制浏览器地址栏的链接' : 'Copy the URL from your address bar';
        }
      });
      library.querySelector('[data-study-reset]')?.addEventListener('click', () => {
        query.value = '';
        subject.value = '*';
        format.value = '*';
        if (folder) folder.value = '*';
        update();
        query.focus();
      });
      library.querySelectorAll<HTMLElement>('[data-study-controls]').forEach((control) => {
        control.hidden = false;
      });
      restore();
    }
  }
});
