import { whenWorkerReady } from './workerReady';
import { mountOnPage } from './pageLifecycle';

const SAVED = 'fluxian-saved-study-v1';

function requestWorker(signal: AbortSignal, worker: ServiceWorker, type: string, href?: string, timeout = 120000) {
  return new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    const finish = (ok: boolean) => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      channel.port1.close();
      resolve(ok);
    };
    const abort = () => finish(false);
    const timer = window.setTimeout(abort, timeout);
    signal.addEventListener('abort', abort, { once: true });
    channel.port1.onmessage = (event) => finish(event.data?.ok === true);
    try {
      worker.postMessage({ type, href }, [channel.port2]);
    } catch {
      finish(false);
    }
  });
}

mountOnPage((signal) => {
  const panel = document.querySelector<HTMLElement>('[data-offline-study]');
  if (!panel || !('serviceWorker' in navigator) || !('caches' in window)) return;
  const zh = panel.dataset.lang === 'zh';
  const count = panel.querySelector<HTMLElement>('[data-offline-count]');
  const list = panel.querySelector<HTMLUListElement>('[data-offline-list]');
  const status = panel.querySelector<HTMLElement>('[data-offline-status]');
  const query = panel.querySelector<HTMLInputElement>('[data-offline-query]');
  const usage = panel.querySelector<HTMLElement>('[data-offline-usage]');
  const empty = panel.querySelector<HTMLElement>('[data-offline-empty]');
  if (!count || !list || !status || !query || !usage || !empty) return;
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-study-save]')];

  const formatBytes = (bytes: number) => {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MiB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KiB';
    return bytes + ' B';
  };
  const filter = () => {
    const term = query.value.normalize('NFKC').trim().toLowerCase();
    let shown = 0;
    for (const row of list.querySelectorAll('li')) {
      row.hidden = !(row.dataset.search ?? '').includes(term);
      if (!row.hidden) shown++;
    }
    empty.hidden = shown > 0;
  };
  query.addEventListener('input', filter, { signal });

  const init = async (registration: ServiceWorkerRegistration) => {
    const worker = registration.active;
    if (!worker || signal.aborted || !(await requestWorker(signal, worker, 'FLUXIAN_OFFLINE_STATUS', undefined, 1500)))
      return;
    if (signal.aborted) return;
    panel.hidden = false;
    const openFromHash = () => {
      if (location.hash === '#offline-study' && panel instanceof HTMLDetailsElement) {
        panel.open = true;
        panel.scrollIntoView({ block: 'start' });
      }
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash, { signal });
    let busy = false;
    let revision = 0;

    const refresh = async () => {
      const id = ++revision;
      const stale = () => signal.aborted || id !== revision;
      const cache = await caches.open(SAVED);
      const keys = await cache.keys();
      const urls = new Set(keys.map((key) => key.url));
      if (stale()) return;
      const rows = document.createDocumentFragment();
      let total = 0;
      let unknown = 0;
      for (const request of keys) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        const url = new URL(request.url);
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = decodeURIComponent(url.pathname.split('/').at(-1) ?? url.pathname);
        row.dataset.search = decodeURIComponent(url.pathname).normalize('NFKC').toLowerCase();
        const response = await cache.match(request);
        if (stale()) return;
        const header = response?.headers.get('Content-Length');
        const encoding = response?.headers.get('Content-Encoding');
        const length = header && (!encoding || encoding === 'identity') ? Number(header) : NaN;
        if (Number.isSafeInteger(length) && length >= 0) {
          total += length;
          link.textContent += ' · ' + formatBytes(length);
        } else {
          unknown++;
        }
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = zh ? '删除离线副本' : 'Remove offline copy';
        remove.dataset.remove = url.href;
        row.append(link, remove);
        rows.append(row);
      }
      count.textContent = zh ? `已保存 ${keys.length} 份资料` : `${keys.length} saved files`;
      list.replaceChildren(rows);
      usage.textContent = zh
        ? `文件标称容量 ${formatBytes(total)}${unknown ? `（另有 ${unknown} 份大小未知）` : ''}`
        : `Reported file size ${formatBytes(total)}${unknown ? ` (${unknown} unknown)` : ''}`;
      filter();
      for (const button of buttons) {
        const saved = urls.has(new URL(button.dataset.studySave ?? '', location.href).href);
        button.hidden = false;
        button.disabled = busy;
        button.textContent = saved ? (zh ? '已离线保存' : 'Saved offline') : zh ? '离线保存' : 'Save offline';
        button.setAttribute('aria-pressed', String(saved));
      }
    };

    const change = async (href: string, save: boolean) => {
      if (busy || signal.aborted) return;
      ++revision;
      busy = true;
      buttons.forEach((button) => (button.disabled = true));
      panel.setAttribute('open', '');
      status.textContent = zh ? (save ? '正在保存…' : '正在删除…') : save ? 'Saving…' : 'Removing…';
      try {
        const ok = await requestWorker(signal, worker, save ? 'FLUXIAN_SAVE_STUDY' : 'FLUXIAN_REMOVE_STUDY', href);
        if (signal.aborted) return;
        status.textContent = ok
          ? zh
            ? save
              ? '已保存到此设备。'
              : '已删除离线副本。'
            : save
              ? 'Saved on this device.'
              : 'Offline copy removed.'
          : zh
            ? '操作未完成，请检查网络与存储空间后重试。'
            : 'Could not complete. Check connection and storage, then retry.';
      } finally {
        busy = false;
        if (!signal.aborted)
          await refresh().catch(() => {
            buttons.forEach((button) => (button.disabled = false));
            status.textContent = zh
              ? '无法读取离线列表，请刷新后重试。'
              : 'Could not read offline files. Reload and try again.';
          });
      }
    };

    list.addEventListener(
      'click',
      (event) => {
        const href = event.target instanceof HTMLButtonElement && event.target.dataset.remove;
        if (href) void change(href, false);
      },
      { signal },
    );

    for (const button of buttons) {
      button.addEventListener(
        'click',
        () => {
          const href = button.dataset.studySave;
          if (href && button.getAttribute('aria-pressed') !== 'true') void change(href, true);
        },
        { signal },
      );
    }
    window.addEventListener(
      'focus',
      () => {
        if (!busy) void refresh().catch(() => {});
      },
      { signal },
    );
    await refresh();
  };
  whenWorkerReady(signal, (registration) => {
    void init(registration).catch(() => {
      if (signal.aborted) return;
      panel.hidden = true;
      buttons.forEach((button) => (button.hidden = true));
    });
  });
});
