import { el } from './views.js';
import { annotationLayer } from './traces.js';
import { Solid } from './solid.js';
import { liquidSection } from './liquid.js';
import { equipmentSurface } from './surface.js';

const rgb = (color) =>
  color
    .slice(1)
    .match(/../g)
    .map((pair) => parseInt(pair, 16) / 255);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// One projected mask for the entire bundle, independent of the baffle count.
// Keep the same angular resolution as the actual swept tube walls.
function drillMask(pattern) {
  const image = document.createElement('canvas');
  const size = pattern.refine ? 2048 : pattern.diameter > 600 ? 1024 : 512;
  image.width = image.height = size;
  const ctx = image.getContext('2d');
  const factor = size / pattern.diameter;
  ctx.setTransform(factor, 0, 0, factor, size / 2, size / 2);
  const rims = new Map();
  ctx.beginPath();
  for (const tube of pattern.points) {
    const { x, y } = tube;
    const sides = pattern.refine?.(tube) ?? pattern.sides;
    if (!rims.has(sides))
      rims.set(
        sides,
        Array.from({ length: sides }, (_, i) => {
          const t = (2 * Math.PI * i) / sides;
          return [pattern.radius * Math.sin(t), -pattern.radius * Math.cos(t)];
        }),
      );
    const rim = rims.get(sides);
    ctx.moveTo(x + rim[0][0], y + rim[0][1]);
    for (let i = 1; i < rim.length; i++) ctx.lineTo(x + rim[i][0], y + rim[i][1]);
    ctx.closePath();
  }
  ctx.fill();
  return image;
}

export function createViewer(host, library, model, events) {
  let p, r;
  const { Renderer, Geometry, Camera, Mesh, Transform, Raycast, Vec3, Texture } = library;
  const canvas = el('canvas', {
    tabindex: 0,
    title: '拖动旋转 · 滚轮定位缩放 · 双指或 Shift 拖动平移 · 点选部件',
    'aria-label':
      '拖动或方向键旋转，按住 Shift 平移，双指可平移和缩放，滚轮或加减键缩放，Home 复位，空格播放或暂停，点选部件查看说明',
  });
  if (
    !window.WebGLRenderingContext ||
    !(
      canvas.getContext('webgl2', { alpha: true, antialias: true }) ||
      canvas.getContext('webgl', { alpha: true, antialias: true })
    )
  ) {
    throw Error('浏览器未启用 WebGL，仍可使用计算与图表。');
  }
  const renderer = new Renderer({ canvas, alpha: true, antialias: true, dpr: Math.min(devicePixelRatio || 1, 2) });
  const { gl } = renderer;
  host.append(canvas);
  const floor = el('div', { class: 'eq-ground', 'aria-hidden': 'true' });
  host.append(floor);
  const holes = new Texture(gl, {
    flipY: false,
    generateMipmaps: false,
  });
  const scene = new Transform(),
    camera = new Camera(gl, { near: 0.02, far: 40, fov: 26 }),
    ray = new Raycast();
  const surface = equipmentSurface(renderer, library, holes);
  const { program } = surface;
  const film = liquidSection(gl, library, scene);
  let lastFilm = -1;
  const overlay = annotationLayer(host, (name) => pick(name, false));
  let center,
    span,
    scale,
    info,
    data,
    mainView,
    detailed = false,
    view,
    cut,
    tag,
    readingTag = false,
    pattern,
    chosen = '',
    drag;
  let yaw,
    pitch,
    zoom,
    angle = 0,
    dirty = true,
    lost = false;
  const target = new Vec3();
  let c = 1,
    s = 0;
  function release() {
    for (const mesh of [...scene.children]) {
      mesh.geometry.remove();
      mesh.setParent(null);
    }
  }
  function dispose() {
    lost = true;
    release();
    gl.deleteTexture(holes.texture);
    surface.dispose();
    film.dispose();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  function rebuild() {
    release();
    const solid = new Solid();
    pattern = model.borePattern?.(p, r, view.refine ? view.point : undefined);
    if (pattern) holes.image = drillMask(pattern);
    info = model.build(solid, p, r, cut, pattern);
    tag = solid.tag;
    if (tag) surface.stamp(tag.text);
    floor.replaceChildren(...info.feet.map(() => el('i', {})));
    center = solid.min.map((n, i) => (n + solid.max[i]) * 0.5);
    span = solid.max.map((n, i) => n - solid.min[i]);
    scale = 2 / Math.max(...span);
    scene.position.set(...center.map((n) => -n * scale));
    scene.scale.set(scale, scale, scale);
    span = span.map((n) => n * scale);
    for (const { position, normal, color, name, metal, engraved } of solid.batches.values()) {
      if (!position.length) continue;
      const geometry = new Geometry(gl, {
        position: { size: 3, data: new Float32Array(position) },
        normal: { size: 3, data: new Float32Array(normal) },
      });
      const mesh = new Mesh(gl, { geometry, program, frustumCulled: false });
      const paint = rgb(color);
      const finish =
        color === '#f59b47' || color === '#f7ad53'
          ? 1
          : color === '#a86434'
            ? 3
            : name === '固定管板' || name === '弓形折流板' || name === '前后盖板'
              ? 2
              : 0;
      mesh.name = name;
      mesh.engraved = engraved;
      const print = engraved ? [tag.center[0], tag.center[1], tag.width] : [0, 0, 0];
      mesh.rotor = model.rotates?.({ name, color });
      mesh.speedRatio = model.speedRatio?.({ name, color }) ?? (mesh.rotor ? 1 : 0);
      const spin = model.relativeSpin?.({ name, color });
      const mark = [0, 0];
      mesh.drilled = cut && pattern?.parts.includes(name);
      mesh.onBeforeRender(() => {
        program.uniforms.drillScale.value = mesh.drilled ? 1 / pattern.diameter : 0;
        program.uniforms.paint.value = paint;
        mark[0] = spin && detailed && view.id === 'bearings' ? Math.cos(angle * spin) : 0;
        mark[1] = spin && detailed && view.id === 'bearings' ? Math.sin(angle * spin) : 0;
        program.uniforms.witness.value = mark;
        program.uniforms.inscribed.value = print;
        program.uniforms.metal.value = metal;
        program.uniforms.finish.value = finish;
        program.uniforms.machined.value = name === '直管束' ? 1 : name === '泵轴' || name === '法兰与紧固件' ? 2 : 0;
        program.uniforms.bore.value = (p.shell || 2) / 2;
        program.uniforms.halfSpan.value = (p.length || 1) * 500;
        program.uniforms.selected.value = chosen ? (chosen === name ? 1 : -1) : 0;
      });
      mesh.setParent(scene);
    }
    if (cut) film.build(model, p, r);
    dirty = true;
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let travel;
  function pose([point, azimuth, elevation, magnification], fly = false) {
    const end = point.map((v, i) => (v - center[i]) * scale);
    if (fly && zoom != null && !motion.matches) {
      const step = azimuth - yaw;
      travel = {
        start: performance.now(),
        from: [...target],
        end,
        azimuth: yaw,
        turn: Math.atan2(Math.sin(step), Math.cos(step)),
        pitch,
        elevation,
        zoom,
        magnification,
      };
    } else {
      travel = null;
      target.set(...end);
      yaw = azimuth;
      pitch = elevation;
      zoom = magnification;
    }
    dirty = true;
  }
  function approach() {
    const move = travel;
    if (!move) return;
    const u = motion.matches ? 1 : clamp((performance.now() - move.start) / 430, 0, 1);
    const ease = u * u * (3 - 2 * u);
    for (let i = 0; i < 3; i++) target[i] = move.from[i] + (move.end[i] - move.from[i]) * ease;
    yaw = move.azimuth + move.turn * ease;
    pitch = move.pitch + (move.elevation - move.pitch) * ease;
    zoom = move.zoom * (move.magnification / move.zoom) ** ease;
    if (u === 1) travel = null;
    dirty = true;
  }
  function setScene(i, override, keep = false, fly = true) {
    const old = view;
    const preset = data.views[i] ?? data.views[0];
    const nextCut = override ?? preset.cut;
    mainView = nextCut === preset.cut ? preset : data.views[nextCut ? 0 : data.views.length - 1];
    detailed = !!(keep && detailed && mainView.detail);
    view = detailed ? { ...mainView, ...mainView.detail } : mainView;
    if (nextCut !== cut || !info || !!pattern?.refine !== !!view.refine) {
      cut = nextCut;
      rebuild();
    }
    for (const m of scene.children) m.visible = !cut || !view.hide?.includes(m.name);
    if (!keep || zoom == null) {
      readingTag = false;
      chosen = view.focus ?? '';
      pose(mainPose(), fly);
    } else if (readingTag && tag) frameTag(false);
    else if (detailed && (old.height !== view.height || old.point.some((v, j) => v !== view.point[j]))) {
      pose(detailPose(), false);
    }
    overlay.set(data, view);
    dirty = true;
    events.draw();
  }
  function update(input, result, idx, override, keep) {
    p = { ...input };
    r = result;
    data = model.scenes(p, r);
    if (info && model.describe) info = model.describe(p, r, cut);
    else info = null;
    setScene(idx, override, keep, false);
  }
  function pick(name, focus = false) {
    if (readingTag) {
      events.orbit('home');
      orient('home');
      return;
    }
    const n = chosen === name ? '' : name;
    if (focus && n) {
      if (!cut && info.internal.includes(n)) {
        cut = true;
        rebuild();
        events.cut(cut);
      }
      for (const m of scene.children) m.visible = m.name === n || !cut || !view.hide?.includes(m.name);
      if (info.views[n]) pose(info.views[n], true);
    } else if (focus) {
      for (const m of scene.children) m.visible = !cut || !view.hide?.includes(m.name);
      pose(detailed ? detailPose() : mainPose(), true);
    }
    chosen = n;
    events.pick(n);
    dirty = true;
    events.draw();
  }
  function distance(aspect) {
    const [sx, sy, sz] = span;
    const extent = Math.max(sy + 0.35 * sz, Math.hypot(sx, sz) / aspect);
    return extent * 2.18 + 0.46;
  }
  function mainPose(aspect = host.clientWidth / Math.max(1, host.clientHeight)) {
    if (!view.wideZoom) return view.pose;
    const [point, azimuth, elevation, base] = view.pose;
    return [point, azimuth, elevation, base + (view.wideZoom - base) * clamp((aspect - 1.42) / 0.8, 0, 1)];
  }
  function frameTag(fly) {
    const aspect = host.clientWidth / Math.max(1, host.clientHeight);
    const coverage = Math.min(1.2, 0.85 * aspect);
    const d = (tag.width * scale * camera.projectionMatrix[5]) / (2 * Math.max(0.1, coverage));
    pose([tag.center, 0, 0, distance(aspect) / d], fly);
  }
  function detailPose() {
    const { point, yaw, pitch, height } = mainView.detail;
    const aspect = host.clientWidth / Math.max(1, host.clientHeight);
    const d = (height * scale * camera.projectionMatrix[5]) / (2 * Math.min(1, Math.max(0.1, aspect)));
    return [point, yaw, pitch, distance(aspect) / d];
  }
  function orient(which) {
    if (which === 'detail' || which === 'home') {
      detailed = which === 'detail' && !!mainView.detail;
      view = detailed ? { ...mainView, ...mainView.detail } : mainView;
      if (!!pattern?.refine !== !!view.refine) {
        rebuild();
        for (const m of scene.children) m.visible = !cut || !view.hide?.includes(m.name);
      }
      overlay.set(data, view);
      dirty = true;
    }
    readingTag = which === 'tag' && !!tag;
    if (readingTag) {
      chosen = '';
      frameTag(true);
      events.pick('');
      events.draw();
      return;
    }
    const [point, azimuth, elevation, magnification] = detailed ? detailPose() : mainPose();
    const [y, x] = { front: [0, 0], end: [-Math.PI / 2, 0], top: [0, 1.553] }[which] ?? [azimuth, elevation];
    pose([point, y, x, magnification], true);
    if (which === 'home') {
      for (const m of scene.children) m.visible = !cut || !view.hide?.includes(m.name);
      chosen = '';
      events.pick('');
    }
    dirty = true;
    events.draw();
  }
  function rotate(dx, dy) {
    travel = null;
    readingTag = false;
    yaw += dx;
    pitch = clamp(pitch + dy, -1.553, 1.553);
    events.orbit();
    dirty = true;
    events.draw();
  }
  function eyeDistance(aspect) {
    return Math.max(readingTag || detailed ? 0.048 : 0.21, distance(aspect) / zoom);
  }
  // Preserve the point on the target plane under the cursor or finger
  // midpoint. The eye follows the same pan, leaving the orbit axis there.
  function magnify(k, from, to = from) {
    if (!info) return;
    travel = null;
    const aspect = renderer.width / renderer.height;
    const before = eyeDistance(aspect);
    const stop = readingTag || detailed ? 0.048 : 0.21;
    zoom = clamp(zoom * k, 0.54, distance(aspect) / stop);
    if (from) {
      const b = canvas.getBoundingClientRect();
      const m = 2 / (b.height * camera.projectionMatrix[5]);
      const after = eyeDistance(aspect);
      const x = b.left + b.width * 0.5,
        y = b.top + b.height * 0.5;
      const dx = ((from.x - x) * before - (to.x - x) * after) * m;
      const dy = ((y - from.y) * before - (y - to.y) * after) * m;
      const uy = dy * Math.sin(pitch);
      const offset = [
        dx * Math.cos(yaw) - uy * Math.sin(yaw),
        dy * Math.cos(pitch),
        -dx * Math.sin(yaw) - uy * Math.cos(yaw),
      ];
      for (let i = 0; i < 3; i++) {
        const limit = span[i] * 0.53;
        target[i] = clamp(target[i] + offset[i], -limit, limit);
      }
    }
    dirty = true;
    events.draw();
  }
  // Screen coordinates are calculated from the exact matrix used for the rendered solids.
  function project(point, rotor, repeat) {
    const [a, b, d] = point;
    const x = (a - center[0]) * scale;
    // For repeated elements label the visible one nearest the cut plane.
    let phase = typeof rotor === 'number' ? rotor * angle : angle;
    if (repeat) {
      const pitch = (2 * Math.PI) / repeat;
      phase -= pitch * Math.round(phase / pitch);
    }
    const aCos = typeof rotor === 'number' ? Math.cos(phase) : c;
    const aSin = typeof rotor === 'number' ? Math.sin(phase) : s;
    const y = ((rotor ? b * aCos - d * aSin : b) - center[1]) * scale;
    const z = ((rotor ? b * aSin + d * aCos : d) - center[2]) * scale;
    const m = camera.projectionViewMatrix;
    const k = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (k <= 0.018) return null;
    return [
      (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / k) * renderer.width * 0.5,
      (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / k) * renderer.height * 0.5,
    ];
  }
  // Use measured frame pacing rather than inferring GPU speed from the
  // device name. Geometry, text and picking stay at CSS resolution.
  let pressure = 0,
    economical = false;
  function render(time, phase, flags, force, interval) {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h || !info || lost) return;
    approach();
    if (interval && !travel && !force) {
      if (interval > 64) pressure = Math.max(0, pressure) + 1;
      else if (interval < 38) pressure = Math.min(0, pressure) - 1;
      else pressure = 0;
      if (pressure >= 5 || pressure <= -120) {
        economical = pressure > 0;
        pressure = 0;
      }
    } else pressure = 0;
    const light = !!(interval && economical && !readingTag);
    const cap = Math.sqrt((light ? 680000 : 1750000) / (w * h));
    const ratio = Math.max(light ? 0.66 : 0.8, Math.min(cap, Math.min(devicePixelRatio || 1, 2) * (light ? 0.78 : 1)));
    const resized = w !== renderer.width || h !== renderer.height;
    if (resized && view.wideZoom && !detailed) {
      const prev = renderer.width / renderer.height;
      if (!travel && Math.abs(zoom - mainPose(prev)[3]) < 0.001) zoom = mainPose()[3];
      if (travel) travel.magnification = mainPose()[3];
    }
    if (resized || Math.abs(renderer.dpr - ratio) > 0.01) {
      renderer.dpr = ratio;
      renderer.setSize(w, h);
      if (resized && readingTag) frameTag(false);
      else if (resized && detailed) pose(detailPose(), false);
      dirty = true;
    }
    if (dirty) {
      const aspect = w / h;
      const d = eyeDistance(aspect);
      camera.perspective({ aspect, near: Math.max(0.02, d - 3.5) });
      camera.position
        .set(d * Math.sin(yaw) * Math.cos(pitch), d * Math.sin(pitch), d * Math.cos(yaw) * Math.cos(pitch))
        .add(target);
      camera.lookAt(target);
    }
    const spin = !!model.rotates && !readingTag && angle !== phase;
    const showLiquid = !!(flags.liquid && cut && view.flow?.length);
    for (const m of scene.children)
      if (m.fluid) {
        const allowed =
          showLiquid &&
          view.flow.includes(m.fluid) &&
          (m.zone === 'intake'
            ? view.id === 'circulation'
            : m.zone === 'scroll' || m.zone === 'discharge'
              ? view.id !== 'impeller'
              : true);
        if (m.visible !== allowed) {
          dirty = true;
          m.visible = allowed;
        }
        if (allowed)
          m.rate = (data.flows.find((f) => f.kind === m.fluid)?.speed ?? 1) * (m.zone === 'discharge' ? 1.51 : 1);
      }
    film.setTime(time);
    // Freeze the subtle film on very large tube banks. The independent traces
    // stay live without redrawing hundreds of thousands of solid triangles.
    if (
      spin ||
      dirty ||
      (showLiquid &&
        (model.rotates || p.tubes <= 400) &&
        lastFilm !== time &&
        (!light || !flags.flow || time - lastFilm >= 0.1))
    ) {
      lastFilm = time;
      angle = phase;
      c = Math.cos(angle);
      s = Math.sin(angle);
      for (const mesh of scene.children) {
        const ratio = mesh.fluid ? Number(!!mesh.rotor) : mesh.speedRatio;
        if (ratio) mesh.rotation.x = angle * ratio;
      }
      surface.render(scene, camera, scale, spin || dirty, light || p.tubes > 400);
    }
    if (dirty) {
      floor.hidden = pitch < 0.024 || !['overview', 'supports', 'circulation', 'assembly'].includes(view.id);
      if (!floor.hidden)
        info.feet.forEach(([x, y, w, z], i) => {
          const corners = [
            [x - w, y, -z],
            [x + w, y, -z],
            [x + w, y, z],
            [x - w, y, z],
          ].map((pt) => project(pt));
          if (corners.some((pt) => !pt)) {
            floor.hidden = true;
            return;
          }
          floor.children[i].style.clipPath = 'polygon(' + corners.map(([u, v]) => u + 'px ' + v + 'px').join(',') + ')';
        });
    }
    overlay.draw(
      project,
      w,
      h,
      time,
      {
        ...flags,
        labels: flags.labels && !readingTag,
        dimensions: flags.dimensions && !readingTag,
        flow: flags.flow && cut,
        spin,
        angle,
      },
      dirty || force,
    );
    dirty = false;
  }
  canvas.addEventListener('keydown', (e) => {
    const key = e.key;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (key === '+' || key === '=') magnify(1.2);
    else if (key === '-') magnify(1 / 1.2);
    else if (key === 'Home') {
      events.orbit('home');
      orient('home');
    } else if (key.startsWith('Arrow')) {
      const x = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
      const y = key === 'ArrowUp' ? 1 : key === 'ArrowDown' ? -1 : 0;
      if (e.shiftKey) magnify(1, { x: 0, y: 0 }, { x: 36 * x, y: -36 * y });
      else rotate(x * 0.15, y * 0.15);
    } else return;
    e.preventDefault();
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
      magnify(Math.exp(clamp(-delta * 0.001, -0.8, 0.8)), { x: e.clientX, y: e.clientY });
    },
    { passive: false },
  );
  const fingers = new Map();
  const pinch = () => {
    const [a, b] = fingers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
      if (fingers.size >= 2) {
        drag = null;
        return;
      }
    }
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, distance: 0 };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) {
      const from = fingers.size === 2 && pinch();
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (from) {
        const to = pinch();
        magnify(to.span / from.span, from, to);
        return;
      }
    }
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.distance += Math.hypot(dx, dy);
    if (drag.distance > 4) {
      if (e.shiftKey) magnify(1, drag, { x: e.clientX, y: e.clientY });
      else rotate(-dx * 0.009, dy * 0.009);
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    fingers.delete(e.pointerId);
    if (!drag || !e.isPrimary) return;
    if (drag.distance <= 4 && !e.shiftKey) {
      const rect = canvas.getBoundingClientRect();
      ray.castMouse(camera, [
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      ]);
      const hits = ray.intersectMeshes(
        scene.children.filter((m) => m.visible && !m.fluid),
        { cullFace: false, includeUV: false, includeNormal: false },
      );
      const visible = hits.find((part) => {
        if (!part.drilled) return true;
        const [, y, z] = part.hit.localPoint;
        return !pattern.points.some((v) => (v.x - z) ** 2 + (v.y + y) ** 2 < pattern.radius ** 2);
      });
      if (visible?.engraved && !readingTag) {
        events.orbit('tag');
        orient('tag');
      } else pick(visible?.name ?? '');
    }
    drag = null;
  });
  function cancel(e) {
    fingers.delete(e.pointerId);
    if (drag?.id === e.pointerId) drag = null;
  }
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);

  canvas.addEventListener('webglcontextlost', () => {
    if (!lost) events.failed('图形设备中断，可刷新重试，工艺计算不受影响。');
  });
  return {
    dispose,
    update,
    setScene,
    pick,
    orient,
    magnify,
    render,
    get approaching() {
      return !!travel;
    },
    get data() {
      return data;
    },
    get info() {
      return info;
    },
    get view() {
      return view;
    },
    get cut() {
      return cut;
    },
    get tag() {
      return tag;
    },
    get detailed() {
      return detailed;
    },
    get chosen() {
      return chosen;
    },
  };
}
