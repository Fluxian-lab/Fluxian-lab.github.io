import { box, el, action, svg } from './views.js';
import { makeBoard } from './readout.js';
const icons = {
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  back: 'M12 5 5 12l7 7m-7-7h15',
  close: 'M5 5l14 14M5 19 19 5',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M11 10h1v7m-1 0h3M12 6.5v.3',
  pin: 'M7 3h10l-2 3v5l4 4H5l4-4V6zM12 15v7',
  fluid: 'M12 2c1.2 4.2 7 8.5 7 13a7 7 0 1 1-14 0C5 10.5 10.8 6.2 12 2ZM8 15a4 4 0 0 0 4 4',
  cool: 'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3m0 16-3-3-3 3M4 11l3-1-1-4m12 12-1-4 3-1',
  valve: 'M2 7 22 17V7L2 17ZM12 12V4m-5 0h10',
  speed: 'M3 18a10 10 0 1 1 18 0M12 14l5-6M12 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM5 10l2 1M12 5v2',
  series: 'M1 12h3m6 0h4m6 0h3M7 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm10 0a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z',
  parallel:
    'M1 12h3V6h5m-5 6v6h5m6-12h5v12h-5m5-6h3M12 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 12a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  volute: 'M21 6h-7a8 8 0 1 0 7 7v-3h-7m-2 2 3-3-3-3',
  bearings: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 8a4 4 0 1 0 .01 0M12 5v.2M12 19v.2M5 12v.2M19 12v.2',
  assembly: 'M2 18h20M4 16h7V8H4zm9-6h8v5h-8Zm-6-2V4h3v4m3 4h-2',
  labels: 'M3 4h11l7 7-10 10-8-8Z M8 8h.01',
  dimension: 'M3 18 18 3l3 3L6 21Z M6 15l2 2m2-6 2 2m2-6 2 2',
  flow: 'M2 6c5-5 10 5 16 0l3-2m-1 4 1-4-4-1M2 13c6-5 10 5 18 0M2 19c6-5 10 5 18 0',
  cut: 'm12 2 9 5v10l-9 5-9-5V7l9-5ZM3 7l9 5 9-5M12 12v10M7 5l9 5v9',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  reset: 'M4 10a8 8 0 1 1 1.6 7M4 4v6h6',
  fullscreen: 'M4 9V4h5M15 4h5v5m0 6v5h-5M9 20H4v-5',
  play: 'M7 4v16l13-8Z',
  pause: 'M8 5v14M16 5v14',
  exit: 'M4 9h5V4M15 4v5h5m0 6h-5v5m-6 0v-5H4',
  rotate: 'M20 5v5h-5M4 19v-5h5M4 9a8 8 0 0 1 16 1M4 14a8 8 0 0 0 16 1',
  measure: 'M4 19h16M4 19V5m1 10 5-4 3 2 7-8',
  impeller: 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M12 9Q7 6 12 2M15 12q3-5 7 0M12 15q5 3 0 7M9 12q-3 5-7 0',
  pump: 'M4 13a7 7 0 1 0 7-7h7V3h3v6h-5M3 13h9m-1-2v4M5 20h14',
  seal: 'M2 10h20v4H2z M6 5v14h3V5zm8 0v14h3V5z',
  shaft: 'M2 11h20v2H2zm3 0V5h4v6m6 0V5h4v6M5 13v6h4v-6m6 0v6h4v-6',
  tubes: 'M3 6h16q4 0 2 4-1 2-4 2H7q-4 0-4 3t4 3h14M6 3 3 6l3 3m12 6 3 3-3 3',
  shell: 'M3 5h18M3 19h18M7 5v9M12 19V10M17 5v9',
  plate: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 8h.1M14 8h.1M7 12h.1M12 12h.1M17 12h.1M9 16h.1M14 16h.1',
  head: 'M18 4v16H9a6 6 0 0 1-6-6v-4a6 6 0 0 1 6-6h9ZM4 12h14m-4-8v16M8 4V1m0 22v-3',
  supports: 'M6 7h12a5 5 0 0 1 0 10H6A5 5 0 0 1 6 7ZM7 7v10m10-10v10M7 17l-2 4h4l-2-4m10 0-2 4h4l-2-4',
};
const iconFor = { overview: 'flow', circulation: 'pump' };
export const icon = (name) =>
  svg(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: 17,
      height: 17,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.65,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': true,
    },
    svg('path', { d: icons[iconFor[name] || name] ?? icons.cut }),
  );

function tool(name, code, click, long = false) {
  const b = action('', click, { title: name, 'aria-label': name });
  b.append(icon(code));
  if (long) b.append(el('span', {}, name));
  return b;
}
const pressed = (b, v) => b.setAttribute('aria-pressed', String(v));

export function buildStage(config, key, events) {
  const lesson = config.lesson;
  const solid = !!config.geometry,
    pump = key === 'pump';
  let viewer,
    art,
    active = false,
    visible = true,
    disposed = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let playing = !reduced.matches,
    speed = 1,
    frame = 0,
    t = 0,
    last = 0,
    phase = 0,
    redraw = true;
  let idx = 0,
    returnTo,
    override,
    orientation = 'home',
    p,
    r,
    revision = 0,
    level = 'normal',
    adjust;
  const flags = { labels: true, dimensions: false, flow: true, liquid: true };
  const box3d = box('eq-world');
  const graph = makeBoard(key);
  graph.board.hidden = true;
  const description = {
    pump: '实心点标出当前工作点。切换效率和轴功率，比较同一流量下节流与调速的差别。',
    pipe: '固定管径、管长和物性，观察水头损失如何随流量变化。虚线可与基准工况对照。',
    filtration: '过滤时间越长，滤饼阻力越大。比较累计滤液量与瞬时速率两条曲线。',
    exchanger: '横轴为总管数。其余条件保持当前设定，比较管数变化时的出口温度、换热量与管程压降。',
  }[key];
  let charting = false;
  const wait = box('eq-loading', el('span', {}, '正在绘制' + lesson.name + '…'));
  const viewNav = el('nav', { class: 'eq-views', 'aria-label': '观察视图' });
  const activeNote = el('span', { class: 'eq-scope' });
  const state = el('div', { role: 'status', class: 'lb-visually-hidden' });
  const tags = tool(
    '标注',
    'labels',
    () => {
      flags.labels = flags.dimensions || !flags.labels;
      flags.dimensions = false;
      sync();
    },
    true,
  );
  const dims = tool(
    '尺寸',
    'dimension',
    () => {
      flags.dimensions = !flags.dimensions;
      sync();
    },
    true,
  );
  const flow = tool(
    '流动',
    'flow',
    () => {
      if (!flags.flow || !viewer?.cut || !viewer?.view.flow?.length) {
        flags.flow = true;
        if (viewer && (!viewer.cut || !viewer.view.flow?.length)) go(0);
        if (!reduced.matches) setPlaying(true);
      } else flags.flow = false;
      sync();
    },
    true,
  );
  const liquid = tool(
    '介质',
    'fluid',
    () => {
      if (!viewer?.cut || !viewer.view.flow?.length) {
        go(0);
        flags.liquid = true;
      } else flags.liquid = !flags.liquid;
      sync();
    },
    true,
  );
  liquid.title = '显示或隐藏剖面内的液体';
  const cut = tool(
    '剖开',
    'cut',
    () => {
      if (!viewer) return;
      returnTo = null;
      override = !viewer.cut;
      viewer.setScene(idx, override);
      orientation = 'home';
      sync();
      events.changed();
    },
    true,
  );
  const jog = tool(
    '盘车 15°',
    'rotate',
    () => {
      if (!viewer) return;
      if (!viewer.cut) go(0);
      setPlaying(false);
      // Keep total turns for elements geared to a fraction of shaft speed.
      phase += Math.PI / 12;
      state.textContent = '转子沿工作方向盘车 15°，叶轮角度约 ' + (Math.round((phase * 180) / Math.PI) % 360) + '°。';
      draw();
    },
    true,
  );
  const legend = box(
    'eq-legend',
    lesson.legend.map(([c, n]) => el('span', { class: 'eq-' + c }, n)),
  );
  const play = tool('播放', 'play', () => setPlaying(play.dataset.state !== 'playing'));
  play.className = 'eq-play';
  const rate = el(
    'select',
    {
      'aria-label': '演示速度',
      change: (e) => {
        speed = Number(e.target.value);
        if (!playing) setPlaying(true);
      },
    },
    [0.25, 0.5, 1, 2].map((v) => el('option', { value: v }, v + '×')),
  );
  rate.value = '1';
  const orient = box(
    'eq-orient',
    solid &&
      [
        ['home', '整体'],
        ['front', '正视'],
        ['end', '端面'],
        ['top', '俯视'],
        ['detail', '特写'],
        ['tag', '铭牌'],
      ].map(([v, label]) =>
        action(
          label,
          () => {
            const back = (v === 'tag' && orientation === 'tag') || (v === 'detail' && viewer?.detailed);
            orientation = back ? 'home' : v;
            if (v === 'tag') returnTo = null;
            viewer?.orient(orientation);
            sync();
            revealStage();
          },
          { 'data-angle': v, ...(['tag', 'detail'].includes(v) ? { hidden: true, class: 'eq-close-view' } : {}) },
        ),
      ),
  );
  const full = tool('全屏演示', 'fullscreen', () => toggleFull());
  const wide = matchMedia('(min-width: 961px)');
  const narrow = matchMedia('(max-width: 670px)');
  const chartButton = tool('曲线', 'measure', () => showChart(!charting), true);
  function showPanel(visible) {
    events.desk.classList.toggle('eq-show-panel', visible);
    adjustButton.textContent = visible ? '收起面板' : '展开调节';
    adjustButton.setAttribute('aria-expanded', String(visible));
    draw();
  }
  const adjustButton = action('展开调节', () => showPanel(!events.desk.classList.contains('eq-show-panel')), {
    class: 'eq-project-toggle',
    'aria-controls': 'eq-side',
    'aria-expanded': 'false',
  });
  const reset = tool('复位', 'reset', () => {
    t = 0;
    phase = 0;
    last = 0;
    state.textContent = '已复位';
    if (solid) go(idx);
    else sync();
  });
  const left = box('eq-tools', tags, solid && dims, solid && flow, solid && liquid, solid && cut, pump && jog);
  left.id = 'eq-layers';
  const layers = tool('图层', 'layers', () => expandLayers(!expanded()), true);
  const expanded = () => layers.getAttribute('aria-expanded') === 'true';
  function expandLayers(open) {
    layers.setAttribute('aria-expanded', String(open));
  }
  layers.className = 'eq-layers';
  layers.setAttribute('aria-controls', left.id);
  expandLayers(false);
  const right = box(
    'eq-tools',
    adjustButton,
    chartButton,
    solid && tool('缩小', 'minus', () => viewer?.magnify(0.82)),
    solid && tool('放大', 'plus', () => viewer?.magnify(1.22)),
    reset,
    full,
  );
  const top = box('eq-top', solid && layers, left, activeNote, right);
  const playback = box('eq-speeds', rate, play);
  const bottom = box('eq-bottom', legend, orient, playback);
  const quick = box('eq-quick');
  const stage = el(
    'section',
    { class: 'eq-stage', 'aria-label': lesson.name + '设备演示' },
    top,
    box3d,
    graph.board,
    wait,
    bottom,
    state,
    quick,
  );
  const watch = new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    last = 0;
    if (visible) draw();
  });
  watch.observe(stage);
  const size = new ResizeObserver(() => draw());
  size.observe(box3d);
  const life = new AbortController();
  const signal = life.signal;
  const listen = (obj, type, fn) => obj.addEventListener(type, fn, { signal });
  // Some browsers omit the click immediately after a two-finger zoom.
  // Complete a single tap on the close-up control once, without stealing a scroll.
  let tap;
  listen(orient, 'touchstart', (e) => {
    const button = e.target.closest('.eq-close-view');
    tap = button && e.touches.length === 1 ? { button, start: e.touches[0] } : null;
  });
  const clearTap = () => (tap = null);
  listen(orient, 'touchcancel', clearTap);
  listen(orient, 'contextmenu', clearTap);
  listen(orient, 'touchmove', (e) => {
    if (!tap) return;
    const { start } = tap;
    const point = e.touches[0];
    if (e.touches.length !== 1 || Math.hypot(point.clientX - start.clientX, point.clientY - start.clientY) > 8)
      clearTap();
  });
  listen(orient, 'touchend', (e) => {
    const candidate = tap;
    clearTap();
    if (!candidate || e.touches.length || !e.cancelable || e.defaultPrevented) return;
    const { button, start } = candidate;
    const end = e.changedTouches[0];
    if (end.identifier !== start.identifier || !button.contains(document.elementFromPoint(end.clientX, end.clientY)))
      return;
    e.preventDefault();
    button.click();
  });
  function closeLayers(e) {
    if (expanded() && !layers.contains(e.target) && !left.contains(e.target)) expandLayers(false);
  }
  listen(document, 'pointerdown', closeLayers);
  listen(document, 'focusin', closeLayers);
  listen(narrow, 'change', () => expandLayers(false));
  listen(wide, 'change', () => {
    if (level !== 'normal') placeTools();
    if (wide.matches && events.desk.classList.contains('eq-tuning')) events.returnToModel();
  });
  listen(document, 'visibilitychange', () => {
    last = 0;
    draw();
  });
  listen(reduced, 'change', () => {
    if (reduced.matches) setPlaying(false);
  });
  listen(document, 'keydown', (e) => {
    if (!active || e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && expanded()) {
      e.preventDefault();
      expandLayers(false);
      layers.focus({ preventScroll: true });
      return;
    }
    if (e.key === 'Escape' && events.desk.classList.contains('eq-tuning')) {
      e.preventDefault();
      events.returnToModel();
      return;
    }
    if (e.key === 'Escape' && level === 'fixed') {
      toggleFull();
      e.preventDefault();
    }
    // A presenter can step through the views without moving the pointer.
    // The chart, ranges, number fields and native selects own their arrow keys.
    if (
      level !== 'normal' &&
      viewer &&
      !charting &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      !e.target.closest('input,select,textarea,[role="slider"],[contenteditable]') &&
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    ) {
      e.preventDefault();
      const n = viewer.data.views.length;
      go((idx + n + (e.key === 'ArrowRight' ? 1 : -1)) % n);
    }
    if (e.code === 'Space' && document.activeElement === box3d.querySelector('canvas')) {
      e.preventDefault();
      play.click();
    }
  });
  listen(document, 'fullscreenchange', () => {
    if (level === 'native' && document.fullscreenElement !== events.desk) setFull('normal');
  });
  const theme = new MutationObserver(() => draw());
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  function placeTools() {
    const actions = events.desk.querySelector('.eq-actions');
    if (wide.matches && level !== 'normal' && actions) {
      actions.append(adjustButton, full);
    } else {
      right.prepend(adjustButton);
      right.append(full);
    }
  }
  function setFull(type) {
    level = type;
    const on = type !== 'normal';
    events.desk.classList.toggle('eq-classroom', on);
    showPanel(on && events.desk.classList.contains('eq-guided'));
    stage.classList.toggle('eq-projection', on);
    full.title = on ? '退出全屏' : '全屏演示';
    full.setAttribute('aria-label', full.title);
    full.replaceChildren(icon(on ? 'exit' : 'fullscreen'));
    placeTools();
    full.focus({ preventScroll: true });
    draw();
  }
  async function toggleFull() {
    if (document.fullscreenElement === events.desk) await document.exitFullscreen();
    else if (level === 'fixed') setFull('normal');
    else {
      try {
        if (!events.desk.requestFullscreen) throw Error('no fullscreen');
        await events.desk.requestFullscreen();
        setFull('native');
      } catch {
        setFull('fixed');
      }
    }
  }

  let fallback = false,
    pendingView,
    needPose = false;
  const summary = box('eq-summary');
  const focusNote = box('eq-full-note');
  const navCopy = box('eq-full-nav');
  quick.append(navCopy, summary, focusNote);
  function chart(reset = false) {
    if (charting && p && r) graph.show(p, r, events.reference(), reset);
  }
  function showChart(on) {
    charting = on;
    expandLayers(false);
    layers.hidden = on || fallback;
    box3d.hidden = on;
    graph.board.hidden = !on;
    left.hidden = bottom.hidden = on || fallback;
    for (const b of right.children) if (![chartButton, full, adjustButton].includes(b)) b.hidden = on || fallback;
    chartButton.title = on ? '返回设备' : '曲线';
    chartButton.setAttribute('aria-label', chartButton.title);
    chartButton.lastElementChild.textContent = on ? '返回设备' : '曲线';
    pressed(chartButton, on);
    chart();
    sync();
    events.changed();
    last = 0;
    draw();
  }
  function draw(force = true) {
    if (force) redraw = true;
    if (!disposed && active && visible && !document.hidden && !frame) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    if (disposed || !active || !visible || document.hidden || charting || (!viewer && !art)) return;
    const moving = playing && (art || pump || ((flags.flow || flags.liquid) && viewer.cut && viewer.view.flow?.length));
    if (!redraw && !moving && !viewer?.approaching) return;
    if (!redraw && last && now - last < 31) {
      draw(false);
      return;
    }
    const interval = last ? now - last : 0;
    const dt = Math.min(0.08, interval * 0.001) * speed;
    last = now;
    if (moving) {
      t += dt;
      if (pump) phase += (dt * p.speed * 2 * Math.PI) / (60 * 150);
    }
    if (art) art.frame(t);
    else viewer.render(t, phase, flags, redraw, moving && interval);
    redraw = false;
    if (moving || viewer?.approaching) draw(false);
  }
  function setPlaying(on) {
    if (on && viewer && !pump && (!(flags.flow || flags.liquid) || !viewer.cut || !viewer.view.flow?.length)) {
      flags.flow = true;
      if (!viewer.cut || !viewer.view.flow?.length) go(0);
    }
    playing = on;
    last = 0;
    sync();
  }
  function sync() {
    const tracks = viewer?.cut && viewer.view.flow?.length;
    const moving = playing && !!(art || pump || ((flags.flow || flags.liquid) && tracks));
    const playingText = moving ? '暂停' : '播放';
    if (play.title !== playingText || !play.dataset.state) {
      play.title = playingText;
      play.setAttribute('aria-label', playingText);
      play.dataset.state = moving ? 'playing' : 'paused';
      play.replaceChildren(icon(moving ? 'pause' : 'play'));
    }
    pressed(tags, flags.labels && !flags.dimensions);
    pressed(dims, flags.dimensions);
    pressed(cut, !!viewer?.cut);
    pressed(flow, !!tracks && flags.flow);
    pressed(liquid, !!tracks && flags.liquid);
    art?.labels(flags.labels);
    for (const node of orient.children) {
      if (node.dataset.angle === 'detail') {
        const detail = viewer?.view.detail;
        node.hidden = !detail;
        if (detail) {
          node.textContent = viewer.detailed ? '返回' : detail.label;
          node.title = viewer.detailed ? '返回' + viewer.data.views[idx].title : '近看' + detail.title;
          node.setAttribute('aria-label', node.title);
        }
      }
      if (node.dataset.angle === 'tag') {
        node.hidden = !viewer?.tag;
        if (viewer?.tag) {
          const content = viewer.tag.text.flat().join(' ');
          node.title = orientation === 'tag' ? '返回总装' : '近看教学铭牌';
          node.setAttribute('aria-label', node.title + '，' + content);
        }
      }
      pressed(node, node.dataset.angle === orientation);
    }
    for (const nav of [viewNav, navCopy])
      Array.from(nav.children).forEach((node) => pressed(node, node.dataset.view === viewer?.view.id));
    activeNote.textContent = fallback
      ? '二维演示'
      : pump
        ? p.speed + ' r/min · 1/150 慢放'
        : viewer
          ? p.passes + ' 管程 · ' + p.tubes + ' 根'
          : '';
    if (charting) focusNote.textContent = description;
    else if (viewer) {
      const title = viewer.chosen || viewer.view.title;
      focusNote.textContent = title + '　' + (viewer.info.parts[viewer.chosen] || viewer.view.hint);
    } else focusNote.textContent = lesson.note;
    draw();
  }
  // On a phone in landscape the site header may use half the screen.
  // Reveal the complete instrument after an explicit view/part change.
  function revealStage() {
    if (
      !matchMedia('(max-width: 960px) and (orientation: landscape) and (max-height: 540px)').matches ||
      stage.closest('.eq-classroom, .eq-tuning')
    )
      return;
    const rect = stage.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > innerHeight) stage.scrollIntoView({ block: 'end', behavior: 'instant' });
  }
  function go(i) {
    if (!viewer) return;
    returnTo = null;
    if (charting) showChart(false);
    idx = i;
    pendingView = null;
    override = undefined;
    orientation = 'home';
    viewer.setScene(idx);
    if (viewer.view.flow?.length) flags.flow = true;
    sync();
    events.changed();
    revealStage();
  }
  function listViews() {
    const views = viewer.data.views;
    for (const nav of [viewNav, navCopy]) {
      nav.replaceChildren(
        ...views.map(({ id, title }, i) => {
          const btn = action('', () => go(i), { 'data-view': id });
          btn.append(icon(id), el('span', {}, title));
          return btn;
        }),
      );
    }
  }
  function apply() {
    clearTimeout(adjust);
    adjust = undefined;
    if (!active || disposed || !r) return;
    if (viewer) {
      if (pendingView) {
        idx = Math.max(
          0,
          viewer.data.views.findIndex((v) => v.id === pendingView),
        );
        pendingView = null;
        override = undefined;
        orientation = 'home';
        flags.flow = true;
      }
      viewer.update(p, r, idx, override, !needPose);
    } else if (art) art.update(p, r);
    else if (fallback) box3d.replaceChildren(events.flat(p, r));
    else return;
    needPose = false;
    sync();
    events.changed();
  }
  function update(input, result, viewId, keep = true) {
    p = { ...input };
    r = result;
    if (!keep || viewId) returnTo = null;
    chart(!!viewId);
    if (viewId) pendingView = viewId;
    if (!keep || viewId) needPose = true;
    summary.replaceChildren(...events.readings(p, r));
    if (!viewer && !art && !fallback) return;
    if (viewer && !pump && !viewId) {
      // Coalesce mesh rebuilds during a drag. Readings and the curve stay live.
      if (adjust === undefined) adjust = setTimeout(apply, p.tubes > 500 ? 100 : 44);
    } else apply();
  }
  function flatten(message) {
    fallback = true;
    viewer?.dispose();
    viewer = null;
    stage.classList.add('eq-flat');
    layers.hidden = left.hidden = orient.hidden = reset.hidden = viewNav.hidden = bottom.hidden = true;
    right.querySelectorAll('button').forEach((b) => {
      if (![full, chartButton, adjustButton].includes(b)) b.hidden = true;
    });
    activeNote.textContent = '二维演示';
    top.prepend(el('span', { class: 'eq-unavailable', role: 'status' }, message));
    wait.hidden = true;
    apply();
  }
  async function start(input, result) {
    const current = ++revision;
    active = true;
    last = 0;
    p = { ...input };
    r = result;
    chart();
    summary.replaceChildren(...events.readings(p, r));
    if (viewer || art || fallback) {
      needPose = true;
      apply();
      return;
    }
    try {
      if (solid) {
        const [{ createViewer }, graphics, model] = await Promise.all([
          import('./viewer.js'),
          events.graphics(),
          config.geometry(),
        ]);
        if (disposed || !active || current !== revision) return;
        viewer = createViewer(box3d, graphics, model, {
          draw,
          cut: (value) => {
            override = value;
          },
          pick: (selected) => {
            if (!selected && returnTo) {
              ({ idx, override } = returnTo);
              returnTo = null;
              orientation = 'home';
              viewer.setScene(idx, override);
            }
            sync();
            events.changed();
          },
          orbit: (value = '') => {
            if (value === 'tag') returnTo = null;
            if (orientation === value) return;
            orientation = value;
            for (const node of orient.children) pressed(node, node.dataset.angle === orientation);
          },
          failed: () => flatten('图形设备已中断，可继续调参与预测。'),
        });
        viewer.update(p, r, idx, override, false);
        listViews();
      } else {
        const { createProcessArt } = await lesson.art();
        if (disposed || !active || current !== revision) return;
        art = createProcessArt(key, p, r);
        box3d.append(art.element);
        viewNav.hidden = true;
      }
      wait.hidden = true;
      if (pendingView) apply();
      else {
        sync();
        events.changed();
      }
    } catch (e) {
      if (disposed || current !== revision) return;
      if (e.message?.includes('WebGL')) flatten('此浏览器未启用 WebGL，可继续调参与预测。');
      else {
        console.error(e);
        events.fail('设备图加载失败。' + e.message);
      }
    }
  }
  function pause() {
    active = false;
    revision++;
    clearTimeout(adjust);
    adjust = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (level !== 'normal') toggleFull();
  }
  function dispose() {
    disposed = true;
    pause();
    life.abort();
    watch.disconnect();
    size.disconnect();
    theme.disconnect();
    viewer?.dispose();
  }
  return {
    stage,
    viewNav,
    start,
    update,
    pause,
    dispose,
    go,
    chart,
    toggleChart: showChart,
    showPanel,
    dockPlayback(before) {
      if (before && !bottom.hidden) before.before(playback);
      else bottom.append(playback);
    },
    description,
    get charting() {
      return charting;
    },
    pick(name) {
      if (charting) showChart(false);
      if (!viewer) return;
      orientation = 'home';
      if (viewer.chosen === name) {
        viewer.pick(name, !returnTo);
        return;
      }
      // Use the section where the selected part is exposed. In particular
      // a seal cannot be inspected through the intact bearing bracket.
      const focus = {
        直管束: 'tubes',
        弓形折流板: 'shell',
        固定管板: 'plate',
        管箱与分程隔板: 'head',
        鞍式支座: 'supports',
        管程接管: 'head',
        壳程接管: 'overview',
        后弯叶片: 'impeller',
        前后盖板: 'impeller',
        叶轮轮毂: 'impeller',
        渐扩蜗壳: 'volute',
        隔舌: 'volute',
        机械密封: 'seal',
        滚动轴承: 'bearings',
        泵轴: 'bearings',
        轴承托架: 'assembly',
        泵脚与底座: 'assembly',
        吸入口: 'circulation',
        排出口: 'volute',
      }[name];
      const i = viewer.data.views.findIndex((v) => v.id === focus);
      returnTo ??= { idx, override };
      idx = i >= 0 ? i : 0;
      override = undefined;
      viewer.setScene(idx);
      const close = viewer.view.detail?.part === name;
      if (close) {
        orientation = 'detail';
        viewer.orient('detail');
      }
      viewer.pick(name, !close && (!focus || name === '隔舌' || name === '鞍式支座'));
      revealStage();
    },
    get viewer() {
      return viewer;
    },
    get fallback() {
      return fallback;
    },
  };
}
