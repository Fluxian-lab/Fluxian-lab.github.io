// serviceWorker.ready can stay pending forever when registration is blocked.
// Subscribe to it once per tab, never once per swapped document.
const ready = new EventTarget();
let registration: ServiceWorkerRegistration | undefined;
let started = false;

function publish(worker: ServiceWorkerRegistration) {
  registration = worker;
  ready.dispatchEvent(new Event('ready'));
}

// Keep both Promise callbacks outside setup’s closure. Even the rejection
// handler would otherwise retain the first page when ready never settles.
function reset() {
  started = false;
}

export function whenWorkerReady(signal: AbortSignal, setup: (_worker: ServiceWorkerRegistration) => void) {
  if (signal.aborted || !('serviceWorker' in navigator)) return;
  if (registration) return setup(registration);
  ready.addEventListener(
    'ready',
    () => {
      if (registration) setup(registration);
    },
    { once: true, signal },
  );
  if (!started) {
    started = true;
    navigator.serviceWorker.ready.then(publish, reset);
  }
}
