import { action, el } from './views.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const tau = 2 * Math.PI;

// Tracer distance is measured on the three-dimensional path, before perspective projection.
export function tracePath(path) {
  const lengths = [0];
  for (let i = 1; i < path.points.length; i++) {
    const [x, y, z] = path.points[i],
      [a, b, c] = path.points[i - 1];
    lengths.push(lengths[i - 1] + Math.hypot(x - a, y - b, z - c));
  }
  return { ...path, lengths, length: lengths.at(-1) };
}

export function pointAt(path, u) {
  const s = path.length * clamp(u, 0, 1);
  let a = 0,
    b = path.lengths.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (path.lengths[m] <= s) a = m;
    else b = m;
  }
  const t = (s - path.lengths[a]) / (path.lengths[b] - path.lengths[a] || 1);
  const p = path.points[a],
    q = path.points[b];
  return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2] + t * (q[2] - p[2])];
}

function layer(container, cls) {
  const sheet = el('canvas', { class: cls, 'aria-hidden': 'true' });
  const ctx = sheet.getContext('2d');
  container.append(sheet);
  let scale;
  return (w, h) => {
    const next = Math.min(2, devicePixelRatio || 1);
    if (scale !== next || sheet.width !== Math.round(w * next) || sheet.height !== Math.round(h * next)) {
      sheet.width = Math.round(w * next);
      sheet.height = Math.round(h * next);
      scale = next;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    }
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return ctx;
  };
}

const colors = {
  hot: ['#c7490e', '#ff973d', '#fff5bc'],
  cold: ['#045dbe', '#29c4ff', '#ecffff'],
  water: ['#066685', '#42cbe7', '#efffff'],
};

function stroke(c, color, width, opacity) {
  c.lineWidth = width;
  c.strokeStyle = color;
  c.globalAlpha = opacity;
  c.stroke();
}
function trail(c, project, path, t, index, scale, phase) {
  // The retained lower quarter of the shroud and volute is opaque. Rotate
  // vane paths into casing coordinates before checking this fixed cut plane.
  const locate =
    path.kind === 'water'
      ? (point) => {
          const [x, a, b] = point;
          if (x > -40 && a * a + b * b > 47 * 47) {
            const y = path.rotor ? a * Math.cos(phase) - b * Math.sin(phase) : a;
            const z = path.rotor ? a * Math.sin(phase) + b * Math.cos(phase) : b;
            if (y < -Math.abs(z)) return null;
          }
          return project(point, path.rotor);
        }
      : (point) => project(point, path.rotor);
  const [body, light, shine] = colors[path.kind];
  const width = scale * (path.weight ?? 1);
  const heavy = path.primary;
  const speed = path.speed ?? 1;
  const step = path.rotor ? 2 : heavy ? 7 : 4;
  const alpha = heavy ? 1 : 0.62;
  // Fade the full-length path into the metal. Short highlights show the local direction.
  c.beginPath();
  let start = true;
  for (const point of path.points) {
    const screen = locate(point);
    if (!screen) {
      start = true;
      continue;
    }
    if (start) c.moveTo(...screen);
    else c.lineTo(...screen);
    start = false;
  }
  stroke(c, body, width * 5, 0.14 * alpha);
  stroke(c, light, width * 2.25, 0.37 * alpha);
  if (!speed) return;
  for (let k = 0; k < step; k++) {
    const u = (k / step + t * speed * 0.156 + index * 0.173) % 1;
    const length = (heavy ? 0.33 : 0.23) / step;
    const last = locate(pointAt(path, u));
    if (!last) continue;
    const [x, y] = last;
    const head = width * (heavy ? 2.3 : 1.65);
    const fade = clamp(Math.min(u, 1 - u) * 35, 0, 1);
    if (fade === 0) continue;
    let prior;
    c.beginPath();
    for (let j = 0; j <= 10; j++) {
      const xy = locate(pointAt(path, u - length * (1 - j / 10)));
      if (!xy) {
        prior = undefined;
        continue;
      }
      if (!prior) c.moveTo(...xy);
      else c.lineTo(...xy);
      if (j < 10) prior = xy;
    }
    if (!prior) continue;
    stroke(c, body, head * 1.95, alpha * 0.3 * fade);
    stroke(c, light, head * 1.25, alpha * 0.85 * fade);
    stroke(c, shine, head * 0.35, alpha * 0.9 * fade);
    c.globalAlpha = fade;
    c.fillStyle = shine;
    c.strokeStyle = body;
    c.lineWidth = width * 0.55;
    c.beginPath();
    if (heavy) {
      const angle = Math.atan2(y - prior[1], x - prior[0]);
      for (const [a, b] of [
        [1.6, 0],
        [-1.25, 1.18],
        [-0.65, 0],
        [-1.25, -1.18],
      ]) {
        c.lineTo(
          x + head * (a * Math.cos(angle) - b * Math.sin(angle)),
          y + head * (b * Math.cos(angle) + a * Math.sin(angle)),
        );
      }
      c.closePath();
    } else c.arc(x, y, head * 0.95, 0, tau);
    c.fill();
    c.stroke();
  }
  c.globalAlpha = 1;
}

function measure(c, w, h, dim, project, index, night) {
  const a = project(dim.a),
    b = project(dim.b);
  if (!a || !b) return;
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (d < 8) return;
  const nx = -dy / d,
    ny = dx / d;
  const sign = index % 2 ? -1 : 1;
  const m = (Math.min(w, h) * 0.09 + (index % 3) * 9) * sign;
  const pts = [a, b].map(([x, y]) => [clamp(x + nx * m, 10, w - 10), clamp(y + ny * m, 12, h - 12)]);
  const tint = night ? '#f2c77d' : '#954910';
  c.beginPath();
  for (let i = 0; i < 2; i++) {
    c.moveTo(...[a, b][i]);
    c.lineTo(...pts[i]);
    const [x, y] = pts[i];
    c.moveTo(x - 4 * nx, y - 4 * ny);
    c.lineTo(x + 4 * nx, y + 4 * ny);
  }
  c.moveTo(...pts[0]);
  c.lineTo(...pts[1]);
  stroke(c, tint, 1.3, 0.98);
  c.font = (w < 540 ? '11' : '13') + 'px "Microsoft YaHei", sans-serif';
  const sw = c.measureText(dim.text).width + 14;
  const x = clamp((pts[0][0] + pts[1][0]) / 2, sw / 2 + 2, w - 2 - sw / 2);
  const y = clamp((pts[0][1] + pts[1][1]) / 2, 14, h - 14);
  c.fillStyle = night ? '#201d18' : '#fff9eb';
  c.fillRect(x - sw / 2, y - 12, sw, 24);
  c.fillStyle = tint;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(dim.text, x, y);
}

export function annotationLayer(host, pick) {
  const lines = layer(host, 'eq-flow');
  const guide = layer(host, 'eq-guide');
  const labels = el('div', { class: 'eq-pins' });
  host.append(labels);
  let pins = [],
    paths = [],
    dims = [],
    prevW = 0,
    prevH = 0,
    layout = [],
    theme,
    wide;
  function set(data, view) {
    wide = ['overview', 'tubes', 'supports'].includes(view.id);
    paths = data.flows
      .filter((f) => view.flow?.includes(f.kind) && (!f.views || f.views.includes(view.id)))
      .map(tracePath)
      .filter((p) => p.length > 0);
    dims = data.dimensions.filter((d) => !d.views || d.views.includes(view.id));
    pins = view.labels.map((l) => {
      // Only position() can reveal a label, after its anchor projects into the viewport.
      const pin = action(l.title, () => pick(l.part), { class: 'eq-pin', hidden: true });
      if (l.value) pin.append(el('small', {}, l.value));
      return { ...l, pin };
    });
    labels.replaceChildren(...pins.map((a) => a.pin));
    layout = [];
  }

  function position(project, w, h) {
    const candidates = pins
      .map((l) => ({ ...l, xy: project(l.point) }))
      .filter((l) => l.xy && l.xy[0] >= 0 && l.xy[0] <= w && l.xy[1] >= 0 && l.xy[1] <= h)
      .sort((a, b) => a.xy[0] - b.xy[0]);
    const mid = Math.ceil(candidates.length / 2);
    const rows = [];
    // Long equipment needs the space above and below the shell for its inlet labels.
    const extent = candidates.map((l) => l.xy[1]);
    if (
      wide &&
      candidates.length >= 3 &&
      candidates.at(-1).xy[0] - candidates[0].xy[0] > w * 0.36 &&
      Math.max(...extent) - Math.min(...extent) < h * 0.67
    ) {
      const order = [...candidates].sort((a, b) => a.xy[1] - b.xy[1]);
      for (const top of [true, false]) {
        const rail = (top ? order.slice(0, mid) : order.slice(mid)).sort((a, b) => a.xy[0] - b.xy[0]);
        const slot = w / rail.length;
        for (const [i, row] of rail.entries()) {
          const node = row.pin;
          node.hidden = false;
          node.style.maxWidth = slot - 8 + 'px';
          node.style.right = 'auto';
          const half = node.offsetWidth / 2,
            hh = node.offsetHeight / 2;
          const x = clamp(row.xy[0] * 0.45 + (i + 0.5) * slot * 0.55, i * slot + half + 4, (i + 1) * slot - half - 4);
          const center = top ? Math.max(hh + 5, h * 0.13) : Math.min(h - hh - 5, h * 0.87);
          node.style.left = x - half + 'px';
          node.style.top = center + 'px';
          rows.push({ ...row, x, y: center + (top ? hh : -hh), top, vertical: true });
        }
      }
      for (const p of pins) if (!rows.some((r) => r.pin === p.pin)) p.pin.hidden = true;
      return rows;
    }
    for (const left of [true, false]) {
      const side = (left ? candidates.slice(0, mid) : candidates.slice(mid)).sort((a, b) => a.xy[1] - b.xy[1]);
      const inset = w < 520 ? 7 : 16;
      const max = Math.max(1, Math.floor((h - 14) / (w < 550 ? 42 : 65)));
      if (side.length > max) side.splice(1, side.length - max);
      const space = Math.min(68, (h - 20) / Math.max(1, side.length));
      let minY = space / 2 + 10;
      for (const [i, row] of side.entries()) {
        const y = clamp(
          row.xy[1] * 0.66 + (((i + 0.5) * h) / side.length) * 0.34,
          minY,
          h - 10 - (side.length - i - 0.5) * space,
        );
        minY = y + space;
        row.pin.hidden = false;
        row.pin.style.maxWidth = '';
        row.pin.style.left = left ? inset + 'px' : 'auto';
        row.pin.style.right = left ? 'auto' : inset + 'px';
        row.pin.style.top = y + 'px';
        rows.push({ ...row, y, left, inset });
      }
    }
    for (const p of pins) if (!rows.some((r) => r.pin === p.pin)) p.pin.hidden = true;
    for (const row of rows) row.x = row.left ? row.inset + row.pin.offsetWidth : w - row.inset - row.pin.offsetWidth;
    return rows;
  }
  function draw(project, w, h, t, flags, update) {
    const night = document.documentElement.dataset.theme === 'dark';
    const dirty = update || w !== prevW || h !== prevH || theme !== night;
    prevW = w;
    prevH = h;
    theme = night;
    const c = lines(w, h);
    if (flags.flow) {
      for (const [i, path] of paths.entries()) trail(c, project, path, t, i, clamp(w / 700, 0.68, 1.55), flags.angle);
    }
    if (dirty || flags.spin) {
      const g = guide(w, h);
      labels.hidden = !flags.labels || flags.dimensions;
      if (flags.dimensions) {
        dims.forEach((d, i) => measure(g, w, h, d, project, i, night));
      } else if (flags.labels) {
        if (dirty || !layout.length) layout = position(project, w, h);
        const color = night ? '#b7ceca' : '#326975';
        for (const row of layout) {
          const pin = project(row.point, row.rotor || ['后弯叶片', '叶轮轮毂'].includes(row.part));
          if (!pin) continue;
          const [x, y] = pin;
          const sign = row.left ? 1 : -1;
          const bend = Math.min(29, Math.abs(row.x - x) * 0.45);
          g.beginPath();
          g.moveTo(row.x, row.y);
          if (row.vertical) g.lineTo(row.x, row.y + (row.top ? 1 : -1) * Math.min(22, Math.abs(y - row.y) * 0.4));
          else g.lineTo(row.x + sign * bend, row.y);
          g.lineTo(x, y);
          stroke(g, color, 1, night ? 0.62 : 0.72);
          g.globalAlpha = 1;
          g.beginPath();
          g.arc(x, y, 3.3, 0, tau);
          g.fillStyle = night ? '#6cb6bd' : '#0b7882';
          g.fill();
          stroke(g, night ? '#102f39' : '#f7fcff', 1.3, 1);
        }
      }
    }
  }
  return { set, draw };
}
