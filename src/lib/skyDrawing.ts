import { expose } from './discEtching';

type Surface = HTMLCanvasElement | OffscreenCanvas;

export interface SkyRequest {
  w: number;
  h: number;
  dark: boolean;
  dpr: number;
  discScale: number;
}

// Fixed field: returning to the cover or switching palette preserves the sky.
function randomSequence() {
  let state = 0x29a5bf;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function lattice() {
  const random = randomSequence();
  const values = Float32Array.from({ length: 128 * 128 }, () => random() * 2 - 1);
  const sample = (x: number, y: number) => values[((y & 127) << 7) + (x & 127)]!;
  return (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    return (
      (1 - v) * (sample(i, j) * (1 - u) + sample(i + 1, j) * u) +
      v * (sample(i, j + 1) * (1 - u) + sample(i + 1, j + 1) * u)
    );
  };
}

// Distort a dusty rift through the galactic plane. The opacity map doubles
// as a density map for the fine stellar population on the sharper layer.
function paintCloud(canvas: Surface, w: number, h: number, dark: boolean) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const scale = Math.min(0.7, Math.sqrt(110000 / (w * h)));
  const width = (canvas.width = Math.ceil(w * scale));
  const height = (canvas.height = Math.ceil(h * scale));
  const frame = context.createImageData(width, height);
  const pixels = frame.data;
  const unit = Math.min(width, height);
  const noise = lattice();
  const curve = (n: number) => Math.exp(-n * n);
  for (let i = 0; i < width; i++) {
    const x = (i - width / 2) / unit;
    const axis = x * 0.39 + 0.05 * Math.sin(5.7 * x - 0.6);
    for (let j = 0; j < height; j++) {
      const y = (j - height / 2) / unit;
      const distance = y + axis;
      if (Math.abs(distance) > 0.82) continue;
      const flow = noise(x * 3.1 + 23, y * 4.1 + 27);
      const u = x * 6 + flow * 0.54 + 13;
      const v = y * 8 - flow * 0.47 + 21;
      const fold = noise(u, v);
      const vein = noise(v * 2.4, u * 2.4);
      const detail = noise(u * 5.1, v * 5.1) + noise(v * 11, u * 11) * 0.58 + noise(u * 21, v * 21) * 0.34;
      const d = distance - flow * 0.075 + fold * 0.03 + vein * 0.013;
      const dust = curve((d + 0.014 * detail) * 26) + 0.43 * curve((d - 0.075 + 0.02 * fold) * 49);
      const mist = curve(distance * 2.85) * 0.32 + curve(d * 6.4) * 0.68;
      const grain = Math.max(0, 0.76 + 0.46 * fold + 0.31 * vein + 0.21 * detail);
      const mass = mist * grain * grain * Math.max(0.04, 1 - 0.91 * dust);
      const warmth = Math.min(1, curve(d * 7) * 0.84 + (1 + flow) * 0.12);
      const p = (j * width + i) * 4;
      pixels[p] = dark ? 109 + 142 * warmth : 55 + 34 * warmth;
      pixels[p + 1] = dark ? 150 + 48 * warmth : 90 + 17 * warmth;
      pixels[p + 2] = dark ? 211 - 66 * warmth : 130 + 9 * warmth;
      pixels[p + 3] = Math.min(135, 65 * mass + 11 * curve(distance * 2.2));
    }
  }
  context.putImageData(frame, 0, 0);
  return (x: number, y: number) => pixels[4 * (Math.floor(y * height) * width + Math.floor(x * width)) + 3] ?? 0;
}

function paintStars(
  canvas: Surface,
  w: number,
  h: number,
  dark: boolean,
  dpr: number,
  density: (_x: number, _y: number) => number,
) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const area = w * h;
  const scale = Math.min(dpr, 2, Math.sqrt(1700000 / area));
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  c.scale(scale, scale);
  const random = randomSequence();
  const palette = dark ? ['#fff1d0', '#d4e3fc', '#efb87c', '#fff9f2'] : ['#234563', '#476079', '#1e3759', '#345375'];
  // Distant stars, then a more luminous scatter with a long brightness tail.
  for (let i = 0; i < Math.min(32000, area * 0.031); i++) {
    const x = random(),
      y = random();
    const mass = density(x, y);
    if (random() > 0.07 + mass / 90) continue;
    const r = random() ** 6;
    const size = 0.36 + r * 1.12;
    c.fillStyle = palette[Math.floor(random() * 4)]!;
    c.globalAlpha = 0.23 + random() * 0.37 + 0.32 * r;
    c.fillRect(x * w, y * h, size, size);
  }
  const star = (x: number, y: number, radius: number, flare = false) => {
    const warm = random() > 0.37;
    const rgb = dark ? (warm ? '255,219,171' : '188,220,255') : '35,70,100';
    const glow = c.createRadialGradient(x, y, 0, x, y, radius * 8);
    glow.addColorStop(0, 'rgba(' + rgb + ',.75)');
    glow.addColorStop(0.18, 'rgba(' + rgb + ',.34)');
    glow.addColorStop(0.48, 'rgba(' + rgb + ',.09)');
    glow.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = glow;
    c.fillRect(x - radius * 8, y - radius * 8, radius * 16, radius * 16);
    c.fillStyle = dark ? '#fff6de' : '#214363';
    if (flare) {
      c.beginPath();
      for (let arm = 0; arm < 8; arm++) {
        const angle = (arm * Math.PI) / 4;
        const length = radius * (arm % 2 ? 0.62 : arm % 4 ? 9 : 6);
        c.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      }
      c.closePath();
      c.fill();
    }
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fill();
  };

  c.globalAlpha = 0.82;
  for (let i = 0; i < Math.min(145, area * 0.00014); i++) {
    star(random() * w, random() * h, 0.37 + random() ** 3 * 0.87);
  }

  // Keep the scale of the asterisms independent of the viewport aspect ratio.
  const unit = Math.min(w, h);
  const chart = (cx: number, cy: number, path: [number, number][], bright: number) => {
    const points = path.map(([x, y]) => ({ x: cx * w + x * unit, y: cy * h + y * unit }));
    c.beginPath();
    points.forEach((p) => c.lineTo(p.x, p.y));
    c.strokeStyle = dark ? '#f0d6af' : '#294b67';
    c.lineWidth = 0.8;
    c.globalAlpha = 0.38;
    c.stroke();
    c.globalAlpha = 1;
    points.forEach((p, i) => star(p.x, p.y, i === bright ? 1.38 : 0.6 + random() * 0.45, i === bright));
  };
  chart(
    0.46,
    0.22,
    [
      [-0.12, -0.02],
      [-0.045, 0.026],
      [0.01, -0.04],
      [0.063, 0.011],
      [0.107, -0.061],
    ],
    2,
  );
  chart(
    0.53,
    0.77,
    [
      [-0.11, -0.05],
      [-0.078, -0.007],
      [-0.025, 0.003],
      [0.022, 0.035],
      [0.02, 0.083],
      [0.106, 0.075],
      [0.123, 0.007],
      [0.022, 0.035],
    ],
    4,
  );
  chart(
    0.8,
    0.35,
    [
      [-0.055, -0.07],
      [-0.019, -0.024],
      [0.033, -0.037],
      [0.054, 0.047],
      [0.001, 0.06],
      [-0.019, -0.024],
    ],
    0,
  );
  chart(
    0.16,
    0.61,
    [
      [-0.09, 0.04],
      [-0.03, 0.012],
      [0.01, -0.052],
      [0.06, -0.04],
      [0.108, -0.085],
    ],
    1,
  );
  if (w < h) {
    star(w * 0.76, h * 0.39, 1.32, true);
    star(w * 0.21, h * 0.57, 1.15, true);
  }
}

// Same deterministic drawings in a worker and on browsers without OffscreenCanvas.
export function drawSky<T extends Surface>({ w, h, dark, dpr, discScale }: SkyRequest, create: () => T): T[] {
  const cloud = create();
  const stars = create();
  const density = paintCloud(cloud, w, h, dark);
  if (!density) throw Error('No cloud canvas');
  paintStars(stars, w, h, dark, dpr, density);
  const layers = [cloud, stars];
  if (discScale) {
    const light = create();
    for (const front of [false, true]) {
      const disc = create();
      expose(disc, front, discScale, light);
      layers.push(disc);
    }
  }
  return layers;
}
