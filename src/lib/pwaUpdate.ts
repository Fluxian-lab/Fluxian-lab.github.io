import { whenWorkerReady } from './workerReady';
import { mountOnPage } from './pageLifecycle';

let checkedAtStartup = false;

type UpdateReply = { ok: boolean; reason?: string };

function activate(worker: ServiceWorker): Promise<UpdateReply> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const finish = (reply: UpdateReply) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(reply);
    };
    const timer = window.setTimeout(() => finish({ ok: false }), 5000);
    channel.port1.onmessage = (event) => finish(event.data as UpdateReply);
    try {
      worker.postMessage({ type: 'FLUXIAN_ACTIVATE_UPDATE' }, [channel.port2]);
    } catch {
      finish({ ok: false });
    }
  });
}

mountOnPage((signal) => {
  const panel = document.querySelector<HTMLElement>('[data-pwa-update]');
  if (!panel || !('serviceWorker' in navigator)) return;
  const apply = panel.querySelector<HTMLButtonElement>('[data-update-apply]');
  const indicator = panel.querySelector<HTMLElement>('[data-update-indicator]');
  const status = panel.querySelector<HTMLElement>('[data-update-status]');
  if (!apply || !indicator || !status) return;
  const zh = panel.dataset.lang === 'zh';
  const init = async (registration: ServiceWorkerRegistration) => {
    if (signal.aborted) return;
    let requested = false;
    let busy = false;
    let observed: ServiceWorker | null = null;
    const sync = () => {
      const ready = Boolean(registration.waiting && navigator.serviceWorker.controller);
      panel.hidden = !ready && !requested;
      indicator.hidden = !ready;
      apply.hidden = !ready;
      if (busy || requested) return;
      status.textContent = ready
        ? zh
          ? '新版本已准备就绪。更新由你决定，不会主动打断阅读。'
          : 'A new version is ready. Update when convenient; reading is not interrupted.'
        : zh
          ? '当前没有等待安装的更新。'
          : 'No update is currently waiting.';
    };
    const observe = () => {
      const worker = registration.installing;
      if (worker && worker !== observed) {
        observed = worker;
        worker.addEventListener('statechange', sync, { signal });
      }
      sync();
    };
    const checkNow = async () => {
      if (busy || requested || signal.aborted || !navigator.onLine) return;
      busy = true;
      try {
        await registration.update();
      } catch {
        // Keep the current working release.
      } finally {
        busy = false;
        if (!signal.aborted) observe();
      }
    };
    registration.addEventListener('updatefound', observe, { signal });
    window.addEventListener('online', () => void checkNow(), { signal });
    window.addEventListener('focus', () => void checkNow(), { signal });
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        if (requested) location.reload();
        else sync();
      },
      { signal },
    );
    apply.addEventListener(
      'click',
      async () => {
        const worker = registration.waiting;
        if (!worker || busy || requested) return;
        if (!navigator.onLine) {
          status.textContent = zh ? '请联网后更新。' : 'Reconnect before updating.';
          return;
        }
        requested = true;
        apply.disabled = true;
        status.textContent = zh ? '正在切换至新版本…' : 'Switching to the new version…';
        const result = await activate(worker);
        if (!result.ok && !signal.aborted) {
          requested = false;
          apply.disabled = false;
          sync();
          status.textContent =
            result.reason === 'other-windows'
              ? zh
                ? '请先关闭 FLUXIAN 的其他窗口，再点击更新。'
                : 'Close other FLUXIAN windows, then update.'
              : zh
                ? '未能切换，当前版本保持可用。'
                : 'Could not switch. Current version remains available.';
        }
        if (result.ok && !signal.aborted) {
          window.setTimeout(() => {
            if (!signal.aborted && requested) {
              requested = false;
              apply.disabled = false;
              status.textContent = zh ? '如更新尚未完成，请稍后重试。' : 'If the update is unfinished, try again.';
            }
          }, 15000);
        }
      },
      { signal },
    );
    observe();
    if (!checkedAtStartup) {
      checkedAtStartup = true;
      void checkNow();
    }
  };
  whenWorkerReady(signal, (registration) => {
    void init(registration).catch(() => {
      if (signal.aborted) return;
      panel.hidden = true;
    });
  });
});
