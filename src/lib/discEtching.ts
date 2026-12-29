// A stylised projection in units of the apparent shadow radius. Draw each
// half once and let the existing opaque event horizon occlude the rear.
function expose(canvas: HTMLCanvasElement, front: boolean, scale: number) {
  canvas.width = scale * 7;
  canvas.height = scale * 4;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let seed = 1738;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const normal = () => rand() + rand() + rand() - 1.5;
  const tau = Math.PI * 2;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  ctx.globalCompositeOperation = 'lighter';
  const ramp = ctx.createLinearGradient(-3.5, 0, 3.5, 0);
  [
    '#b1441600',
    '#ef702c55',
    '#ffac52d4',
    '#ffe3a5',
    '#ffb556',
    '#ed6527b0',
    '#d6491399',
    '#cc451240',
    '#86290600',
  ].forEach((color, i) => ramp.addColorStop(i / 8, color));
  ctx.strokeStyle = ramp;
  ctx.lineCap = 'round';
  // Doubled light paths around the far rim, then the flattened near plane.
  for (let i = 0; i < 480; i++) {
    const t = rand();
    const r = 1.32 + 1.92 * t;
    const hot = Math.exp(-Math.pow((t - 0.47) * 5.3, 2));
    const fine = rand();
    ctx.globalAlpha = (0.024 + 0.115 * hot) * (0.32 + fine * 1.2);
    ctx.lineWidth = (rand() < 0.8 ? 0.006 : 0.018) * (0.4 + rand());
    const b = r * 0.181 + 0.009 * normal();
    ctx.beginPath();
    if (front) {
      ctx.ellipse(0, 0, r, b, 0, 0, Math.PI);
    } else {
      const h = 0.985 + t * 0.335 + normal() * 0.008;
      const w = h * 0.92;
      ctx.moveTo(-r, 0);
      ctx.bezierCurveTo(-r, -b * 0.65, -w * 1.23, -b * 0.62, -w * 0.94, -h * 0.535);
      ctx.bezierCurveTo(-w * 0.68, -h * 0.95, -w * 0.34, -h, 0, -h);
      ctx.bezierCurveTo(w * 0.34, -h, w * 0.68, -h * 0.95, w * 0.94, -h * 0.535);
      ctx.bezierCurveTo(w * 1.23, -b * 0.62, r, -b * 0.65, r, 0);
    }
    ctx.stroke();
    if (!front) {
      ctx.beginPath();
      ctx.globalAlpha = 0.012 + 0.035 * hot;
      ctx.ellipse(0, 0, 1.01 + t * 0.23, 1.01 + t * 0.144, 0, 0, Math.PI);
      ctx.stroke();
    }
  }
  // A granular dust lane with short tangent streaks rather than a flat halo.
  for (let i = 0; i < 7200; i++) {
    const t = rand() * Math.PI;
    const r = 2.22 + normal() * (i % 4 ? 0.64 : 1.14);
    const x = r * Math.cos(t);
    const z = Math.sin(t);
    const h = front ? 0.18 * r : -(r * 0.14 + 0.86 * Math.exp(-x * x * 0.94));
    const spread = i % 5 ? 0.034 : 0.135;
    const y = z * h + normal() * spread;
    if (Math.abs(x) > 3.38 || (!front && x * x + y * y < 1)) continue;
    ctx.globalAlpha = (0.14 + rand() * 0.52) * Math.min(1, (3.4 - Math.abs(x)) * 1.8);
    ctx.lineWidth = 0.002 + rand() ** 4 * 0.011;
    const length = 0.002 + rand() ** 6 * 0.065;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - length * z, y + length * (front ? 0.16 * Math.cos(t) : -1.3 * x * Math.exp(-x * x)));
    ctx.stroke();
  }
  if (!front) {
    for (const [r, w, alpha] of [
      [1.013, 0.012, 0.93],
      [1.034, 0.005, 0.84],
      [1.046, 0.004, 0.62],
      [1.07, 0.003, 0.39],
    ]) {
      if (!r || !w || !alpha) continue;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, tau);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }
  // Copying from a quarter-size exposure keeps the soft scattered light cheap.
  const light = document.createElement('canvas');
  light.width = canvas.width / 4;
  light.height = canvas.height / 4;
  const small = light.getContext('2d');
  if (small) {
    small.drawImage(canvas, 0, 0, light.width, light.height);
    ctx.resetTransform();
    for (const blur of [scale * 0.05, scale * 0.16]) {
      ctx.filter = 'blur(' + blur + 'px)';
      ctx.globalAlpha = front ? 0.62 : 0.42;
      ctx.drawImage(light, 0, 0, canvas.width, canvas.height);
    }
    ctx.filter = 'none';
  }
}
export function etchDisc() {
  const scene = document.querySelector('.gravity-background .black-hole-scene');
  if (!scene || scene.querySelector('.disc-etch')) return;
  for (const front of [false, true]) {
    const canvas = document.createElement('canvas');
    canvas.className = 'disc-etch';
    expose(canvas, front, innerWidth > 740 ? 176 : 128);
    scene.querySelector(front ? '.depth-front' : '.depth-rear')?.append(canvas);
  }
}
