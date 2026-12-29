// One motion coordinator for Astro swaps and full-document routes (including the lab).
// It never intercepts navigation or waits for an outro.
(() => {
  if (window.__fluxianVoyage) return;
  window.__fluxianVoyage = true;
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const allowed = () => !reduce.matches && root.dataset.motion !== 'off' && !document.hidden;
  const ease = 'cubic-bezier(.18,.78,.22,1)';
  const memoryKey = 'fx:departure';
  const one = (s, doc = document) => doc.querySelector(s);
  const clips = new Set();
  let owner,
    observer,
    previous,
    ready,
    pending,
    run = 0;
  const online = location.protocol.startsWith('http');
  const budget = () =>
    navigator.connection?.saveData ||
    (navigator.deviceMemory && navigator.deviceMemory <= 2) ||
    navigator.hardwareConcurrency <= 2;
  function animate(node, keyframes, duration = 320, delay = 0) {
    if (!node?.animate || !allowed()) return;
    const a = node.animate(keyframes, { duration, delay, easing: ease });
    clips.add(a);
    a.oncancel = a.onfinish = () => clips.delete(a);
    return a;
  }
  function removeInk() {
    document.querySelectorAll('[data-flight-art]').forEach((el) => el.removeAttribute('data-flight-art'));
  }
  function stop() {
    ++run;
    clearTimeout(pending);
    root.removeAttribute('data-depart');
    root.removeAttribute('data-flight');
    removeInk();
  }
  function dispose() {
    owner?.abort();
    observer?.disconnect();
    for (const a of clips) a.cancel();
    clips.clear();
  }
  function badge(node, cls) {
    const element = document.createElement('div');
    element.className = cls;
    element.setAttribute('aria-hidden', 'true');
    node.append(element);
    return element;
  }
  // The aperture is sized to the furthest corner, including corner taps on narrow phones.
  function origin(point, back) {
    const w = innerWidth,
      h = innerHeight;
    const x = Math.round(w * (point?.x ?? (back ? 0.18 : 0.54)));
    const y = Math.round(h * (point?.y ?? (back ? 0.39 : 0.34)));
    root.style.setProperty('--gate-x', x + 'px');
    root.style.setProperty('--gate-y', y + 'px');
    const radius = Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y))) + 4;
    root.style.setProperty('--gate-radius', radius + 'px');
    root.style.setProperty('--gate-zoom', String(radius / 142));
    root.dataset.flight = back ? 'back' : 'forward';
    root.toggleAttribute('data-fx-compact', Boolean(budget()));
  }
  function center(node) {
    if (!node?.getBoundingClientRect) return;
    const box = node.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (box.left + box.width / 2) / innerWidth)),
      y: Math.max(0, Math.min(1, (box.top + box.height / 2) / innerHeight)),
    };
  }
  function capture(event) {
    const a = event.target.closest?.('a[href]');
    if (
      !a ||
      a.download ||
      a.hasAttribute('download') ||
      event.button ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      event.ctrlKey ||
      a.target === '_blank'
    )
      return;
    let url;
    try {
      url = new URL(a.getAttribute('href'), location.href);
    } catch {
      return;
    }
    if (url.origin !== location.origin || !online) return;
    const point =
      event.detail && (event.clientX || event.clientY)
        ? { x: event.clientX / innerWidth, y: event.clientY / innerHeight }
        : center(a);
    const lastPoint = { ...point, t: Date.now() };
    if (url.pathname === location.pathname && url.search === location.search) return;
    if (!allowed() || /\.[^/]+$/.test(url.pathname.replace(/\.html?$/, ''))) return;
    // Store only two unit coordinates and a short-lived timestamp. No path, query or user data.
    try {
      sessionStorage.setItem(memoryKey, JSON.stringify(lastPoint));
    } catch {}
    ++run;
    clearTimeout(pending);
    root.setAttribute('data-depart', '');
    pending = setTimeout(stop, 2600);
  }
  function consume() {
    try {
      const raw = sessionStorage.getItem(memoryKey);
      sessionStorage.removeItem(memoryKey);
      if (raw) {
        const p = JSON.parse(raw);
        // An embedded 3D scene may take longer to prepare than a regular page.
        // Match its navigation start to the tap, independent of shader startup time.
        const age = Date.now() - p.t;
        const fresh = age < 6000 || (age < 45000 && Math.abs(performance.timeOrigin - p.t) < 1500);
        if (age >= 0 && fresh && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) return p;
      }
    } catch {}
  }
  function flight(point, back, vt) {
    stop();
    // A second navigation can interrupt native snapshots before their first frame.
    // Handle that cancellation on this transition only. CSS makes reduced motion instant.
    vt?.ready?.catch((error) => {
      if (error.name !== 'AbortError') throw error;
    });
    if (!allowed()) return;
    const token = run;
    origin(point, back);
    const finish = () => {
      if (run === token) stop();
    };
    pending = setTimeout(finish, 1100);
    if (vt?.finished && document.startViewTransition) vt.finished.then(finish, finish);
    else {
      // Browsers without cross-document snapshots keep a compositor-only arrival.
      const body = one('main:not(#stage),#stage');
      animate(
        body,
        [
          { opacity: 0.64, translate: '0 9px' },
          { opacity: 1, translate: '0 0' },
        ],
        240,
      );
      const mark = one('.fx-flight');
      if (mark && !budget()) {
        mark.setAttribute('data-pulse', '');
        const animation = animate(
          mark,
          [
            { opacity: 0.8, transform: 'scale(.14)' },
            { opacity: 0, transform: 'scale(2.45)' },
          ],
          480,
        );
        animation?.finished.then(
          () => mark.removeAttribute('data-pulse'),
          () => mark.removeAttribute('data-pulse'),
        );
      }
    }
  }

  // Only one copperplate travels, and only when both pages actually show it.
  let preparation;
  // The loader fills newDocument on the original event. The completion event carries no payload.
  document.addEventListener('astro:before-preparation', (e) => {
    preparation = e;
  });
  document.addEventListener('astro:after-preparation', () => {
    const e = preparation;
    preparation = undefined;
    removeInk();
    if (!allowed() || budget() || !e?.newDocument || e.signal?.aborted) return;
    const going = one('.detail-study [data-plate]', e.newDocument);
    const returning = one('.detail-study [data-plate]');
    const id = (going || returning)?.dataset.plate;
    if (!id) return;
    const sel = '[data-plate="' + CSS.escape(id) + '"]';
    const old = going ? one(sel) : returning;
    const next = going || one(sel, e.newDocument);
    if (!old || !next) return;
    const box = old.getBoundingClientRect();
    if (box.width < 8 || box.top > innerHeight || box.bottom < 0) return;
    old.parentElement.setAttribute('data-flight-art', '');
    next.parentElement.setAttribute('data-flight-art', '');
    e.signal?.addEventListener('abort', removeInk, { once: true });
  });
  let crossing;
  document.addEventListener('astro:before-swap', (e) => {
    dispose();
    crossing = { back: e.direction === 'back', vt: e.viewTransition, point: consume() || center(e.sourceElement) };
  });
  document.addEventListener('astro:after-swap', () => {
    mount();
    if (!crossing) return;
    const { point, back, vt } = crossing;
    crossing = undefined;
    const art = one('[data-flight-art]');
    flight(point, back, vt);
    art?.setAttribute('data-flight-art', '');
  });
  let revealed = false;
  function arrive(e) {
    if (!online) return;
    revealed = true;
    const point = consume();
    const activation = window.navigation?.activation;
    const back = activation?.navigationType === 'traverse' && activation.from?.index > activation.entry?.index;
    if (!e.viewTransition && !point) return;
    mount();
    flight(point, back, e.viewTransition);
  }
  window.addEventListener('pagereveal', arrive);
  window.addEventListener('pagehide', () => {
    stop();
    dispose();
    previous = null;
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) mount();
    if (!revealed)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!revealed && !root.hasAttribute('data-depart')) arrive({});
        }),
      );
  });
  document.addEventListener('click', capture, true);
  reduce.addEventListener('change', () => {
    dispose();
    stop();
    previous = null;
    mount();
  });

  function mount() {
    if (document.readyState === 'loading' || !document.body || previous === document.body) return;
    previous = document.body;
    owner = new AbortController();
    const { signal } = owner;
    const lab = one('#stage');
    const header = one('.sa-nav');
    if (!one('.fx-flight')) badge(document.body, 'fx-flight');
    if ((!('onpagereveal' in window) || (document.readyState === 'complete' && !revealed)) && !ready) {
      const point = consume();
      if (point) flight(point, false);
    }
    ready = true;
    if (reduce.matches) return;
    // Local, non-blocking feedback. No listeners on controls that require free-form dragging.
    const contactSelector =
      '.btn,.material-open,.archive-nav a,.lightbox button,.viewer-actions button,[data-media-nav] button,.reading-tools button,.study-search-actions button,.crumbs a,.category-tabs button,.filter-actions button,.language-link,.primary-link,.fx-header-tools button,.sa-brand,.sidebar-contact button,.footer-link,.text-link,.topic-links a,.command-item,.section-links a,.section-nav a,.category-links a,.case-nav a,.case-toc a,.back-to-top,#nav button,#lenses button,#quick button,#layerMenu,#tabs button,#bnav button,.tools button,#play,#tags .tag,button[data-orbit-close],.orbit-controls a';
    const spark = badge(document.body, 'fx-contact-spark');
    let sparkClip;
    const pulse = (el, x, y) => {
      if (!allowed()) return;
      const modal = el.closest('dialog[open]') || document.fullscreenElement;
      const parent = modal || document.body;
      if (spark.parentNode !== parent) parent.append(spark);
      sparkClip?.cancel();
      spark.style.left = x + 'px';
      spark.style.top = y + 'px';
      sparkClip = animate(
        spark,
        [
          { opacity: 0.94, transform: 'scale(.15) rotate(0)' },
          { opacity: 0, transform: 'scale(1.18) rotate(52deg)' },
        ],
        415,
      );
    };
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        const el = e.target.closest?.(contactSelector);
        if (!el || el.matches(':disabled')) return;
        pulse(el, e.clientX, e.clientY);
      },
      { passive: true, signal },
    );
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.repeat || !['Enter', ' '].includes(e.key)) return;
        const el = e.target.closest?.(contactSelector);
        if (el) {
          const pt = center(el);
          pulse(el, pt.x * innerWidth, pt.y * innerHeight);
        }
      },
      { signal },
    );
    signal.addEventListener('abort', () => spark.remove(), { once: true });
    if (header) {
      const nav = one('.primary-nav', header);
      if (nav) {
        const needle = badge(nav, 'fx-needle');
        const home = one('a[aria-current]', nav);
        const aim = (el) => {
          if (!el) {
            needle.style.opacity = '0';
            return;
          }
          const b = el.getBoundingClientRect(),
            n = nav.getBoundingClientRect();
          needle.style.transform = 'translateX(' + (b.left - n.left + b.width / 2 - 3) + 'px) rotate(45deg)';
          needle.style.opacity = '1';
        };
        const reset = () => aim(home);
        needle.style.transition = 'none';
        reset();
        needle.getBoundingClientRect();
        needle.style.removeProperty('transition');
        const track = (e) => aim(e.target.closest('a') || home);
        nav.addEventListener('pointerover', track, { signal });
        nav.addEventListener('focusin', track, { signal });
        nav.addEventListener('pointerleave', reset, { signal });
        nav.addEventListener('focusout', reset, { signal });
        nav.addEventListener('pointercancel', reset, { signal });
        const size = window.ResizeObserver && new ResizeObserver(reset);
        size?.observe(nav);
        signal.addEventListener(
          'abort',
          () => {
            size?.disconnect();
            needle.remove();
          },
          { once: true },
        );
      }
    }
    if (lab) mountLab(lab, signal);
    // Let the drawing reveal itself only on entering a new block. Never hide unvisited text.
    if ('IntersectionObserver' in window && !budget()) {
      observer = new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting, boundingClientRect: box } of entries) {
            if (!isIntersecting) continue;
            observer.unobserve(target);
            if (box.top < innerHeight * 0.35 || root.hasAttribute('data-flight')) continue;
            animate(
              target,
              [
                { opacity: 0.58, translate: '0 12px' },
                { opacity: 1, translate: '0 0' },
              ],
              445,
            );
          }
        },
        { rootMargin: '0px 0px -5% 0px' },
      );
      document
        .querySelectorAll(
          '.material-groups h2,.editorial-content .fx-anchor,.topic-group h2,.course-prose h2,.profile-sections .fx-anchor,.case-sections h2,.related-projects h2,.course-hero__index,.evidence-archive h2',
        )
        .forEach((el) => observer.observe(el));
    }
    // Only animate an image once decoded. Never move the target while inspecting a zoomed detail.
    let print;
    document.addEventListener(
      'load',
      (e) => {
        const image = e.target;
        if (!image.matches?.('dialog[open] #lb-img,dialog[open] [data-media-image]') || image.closest('[data-zoomed]'))
          return;
        print?.cancel();
        print = animate(
          image,
          [
            { scale: '.977', opacity: 0.54 },
            { scale: '1', opacity: 1 },
          ],
          270,
        );
      },
      { capture: true, signal },
    );
    // Focus is managed by the existing native dialogs, including QR codes and keyboard search.
    document.addEventListener(
      'toggle',
      (e) => {
        const el = e.target;
        if (!el.open || el.matches?.('[data-orbit-dialog]')) return;
        if (el.matches?.('dialog'))
          animate(
            el,
            [
              { opacity: 0.5, scale: '.96' },
              { opacity: 1, scale: '1' },
            ],
            245,
          );
        else if (el.matches?.('details'))
          animate(
            el.querySelector(':scope > :not(summary)'),
            [
              { opacity: 0.32, translate: '0 -6px' },
              { opacity: 1, translate: '0 0' },
            ],
            270,
          );
      },
      { capture: true, signal },
    );
    window.addEventListener(
      'hashchange',
      () => {
        if (!location.hash || !allowed()) return;
        let target;
        try {
          target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        } catch {
          return;
        }
        const title = target?.matches('h2,h3,h4') ? target : target?.querySelector('h2,h3,h4');
        if (title)
          animate(
            title,
            [
              { translate: '-5px 0', opacity: 0.63 },
              { translate: '0 0', opacity: 1 },
            ],
            360,
          );
      },
      { signal },
    );
  }
  function mountLab(stage, signal) {
    let current;
    const modes = one('#nav');
    const reticle = badge(stage, 'fx-reticle');
    // Watch only discrete view changes, never the continuous rendering of labels or inputs.
    const sceneChange = new MutationObserver(() => {
      current?.cancel();
      current = animate(
        reticle,
        [
          { opacity: 0, transform: 'scale(.3) rotate(-36deg)' },
          { opacity: 0.86, offset: 0.19 },
          { opacity: 0, transform: 'scale(1.22) rotate(16deg)' },
        ],
        560,
      );
      const active = modes?.querySelector('button.active');
      if (active)
        animate(active.querySelector('svg'), [
          { scale: '.65', rotate: '-18deg' },
          { scale: '1', rotate: '0deg' },
        ]);
    });
    sceneChange.observe(stage, { attributes: true, attributeFilter: ['data-mode'] });
    let panelClip;
    document.addEventListener(
      'click',
      (e) => {
        const item = e.target.closest?.('#tabs button,#nav button,#bnav button,#lenses button');
        if (!item) return;
        const panel = item.closest('#bnav') ? one('#bench .bpage.active, #bench .bpage.on') : one('#panel');
        if (panel && !item.closest('#lenses')) {
          panelClip?.cancel();
          panelClip = animate(
            panel,
            [
              { opacity: 0.66, translate: '0 8px' },
              { opacity: 1, translate: '0 0' },
            ],
            235,
          );
        }
      },
      { signal },
    );
    signal.addEventListener(
      'abort',
      () => {
        reticle.remove();
        sceneChange.disconnect();
      },
      { once: true },
    );
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
  document.addEventListener('astro:page-load', mount);
})();
