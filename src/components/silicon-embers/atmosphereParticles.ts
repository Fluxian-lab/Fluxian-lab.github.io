// Shared atmospheric particle pool. This is an artistic flow field, not a gravity simulation.
type Band = 'far' | 'mid' | 'near';
type Field = { x: number; y: number; innerRadius: number; outerRadius: number };
type PhaseField = {
  center: [number, number];
  progress: number;
  radius: number;
  aspect: number;
  insideDark: boolean;
  energy: number;
  elapsed: number;
  cold: number;
};
const phaseField = () => (window as Window & { __fluxianPhaseField?: PhaseField }).__fluxianPhaseField;
type Flake = {
  x: number;
  y: number;
  band: Band;
  size: number;
  fall: number;
  phase: number;
  spin: number;
  age: number;
  life: number;
  alpha: number;
  variant: number;
};
const TAU = Math.PI * 2;
const LIMIT = 180;
const SNOW_DENSITY = 0.75;
const EMBER_DENSITY = 0.75;
const SIDE = 64;
const random = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

// Bake irregular crystalline and incandescent sprites once, including the soft-focus halo.
// No per-frame gradients, filters, layout reads or image downloads.
function emberMaterial(ctx: CanvasRenderingContext2D, band: Band, variant: number, heat: number) {
  const center = SIDE / 2;
  const gradient = ctx.createRadialGradient(center - 2, center - 3, 0, center, center, center);
  gradient.addColorStop(0, heat > 1 ? '#fff8e3' : heat === 1 ? '#ffc272' : '#da7651');
  gradient.addColorStop(0.2, heat > 1 ? '#ffd48b' : heat === 1 ? '#e68c46' : '#a5492b');
  gradient.addColorStop(0.43, heat > 0 ? 'rgba(238, 123, 47, 0.42)' : 'rgba(185, 66, 34, 0.24)');
  gradient.addColorStop(1, 'rgba(192, 73, 27, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SIDE, SIDE);
  const points = 5;
  const radius = band === 'near' ? 8 : 12;
  ctx.beginPath();
  for (let i = 0; i < points; i += 1) {
    const angle = (i / points) * TAU + variant;
    const edge = radius * (0.68 + 0.32 * Math.sin(i * 2.7 + variant * 1.9));
    const x = center + Math.cos(angle) * edge;
    const y = center + Math.sin(angle) * edge;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = heat > 1 ? '#fff2c7' : heat === 1 ? '#f3aa60' : '#a74e31';
  ctx.fill();
}

// Snow is a collection of translucent ice fragments, not a shaded sphere.
// Bake asymmetric silhouettes, crystalline facets and depth-of-field once.
// Near flakes deliberately lack a hard core or a circular outline.
function snowMaterial(ctx: CanvasRenderingContext2D, band: Band, variant: number) {
  const center = SIDE / 2;
  const phase = variant * 1.73;
  const near = band === 'near';
  const radius = near ? 22 : band === 'mid' ? 24 : 23;
  const points = 9;
  const outline: Array<[number, number]> = [];
  for (let i = 0; i < points; i += 1) {
    const angle = (i / points) * TAU + phase;
    const edge = radius * (0.62 + 0.36 * (0.5 + 0.5 * Math.sin(i * 2.63 + phase)));
    outline.push([center + Math.cos(angle) * edge, center + Math.sin(angle) * edge * (0.68 + variant * 0.08)]);
  }
  const trace = () => {
    ctx.beginPath();
    outline.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  };

  // A faint cold shadow and a diffuse, broken silhouette remain visible on ice-white backgrounds.
  ctx.filter = near ? 'blur(3.2px)' : band === 'far' ? 'blur(0.65px)' : 'blur(0.4px)';
  trace();
  ctx.fillStyle = near ? 'rgba(81, 114, 146, 0.66)' : 'rgba(71, 105, 138, 0.87)';
  ctx.fill();
  const light = ctx.createLinearGradient(center - radius, center - radius, center + radius, center + radius);
  light.addColorStop(0, 'rgba(247, 252, 255, 0.95)');
  light.addColorStop(0.38, 'rgba(172, 204, 228, 0.91)');
  light.addColorStop(0.68, 'rgba(101, 143, 177, 0.88)');
  light.addColorStop(1, 'rgba(69, 103, 138, 0.82)');
  ctx.translate(-1.4, -1.8);
  trace();
  ctx.fillStyle = light;
  ctx.fill();
  ctx.translate(1.4, 1.8);
  ctx.filter = 'none';

  if (band === 'mid') {
    // Small irregular ice facets catch the light without a dark ring or glossy spherical highlight.
    for (let i = 0; i < points; i += 2) {
      const a = outline[i];
      const b = outline[(i + 1) % points];
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(center + Math.sin(phase + i) * 3, center + Math.cos(phase - i) * 4);
      ctx.lineTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.closePath();
      ctx.fillStyle = i % 4 === 0 ? 'rgba(250, 254, 255, 0.48)' : 'rgba(112, 152, 183, 0.16)';
      ctx.fill();
    }
  }
}

export function createAtmosphere(context: CanvasRenderingContext2D) {
  const bands: Band[] = ['far', 'mid', 'near'];
  // One atlas, 12 columns of variants and four rows of materials. A full
  // atmosphere used to need 48 independent contexts and backing textures.
  const atlas = document.createElement('canvas');
  atlas.width = SIDE * bands.length * 4;
  atlas.height = SIDE * 4;
  const ctx = atlas.getContext('2d');
  if (ctx) {
    bands.forEach((band, index) => {
      for (let variant = 0; variant < 4; variant++) {
        for (let row = 0; row < 4; row++) {
          ctx.save();
          ctx.translate((index * 4 + variant) * SIDE, row * SIDE);
          ctx.beginPath();
          ctx.rect(0, 0, SIDE, SIDE);
          ctx.clip();
          if (!row) snowMaterial(ctx, band, variant);
          else emberMaterial(ctx, band, variant, row - 1);
          ctx.restore();
        }
      }
    });
  }
  const pool: Flake[] = [];
  let width = 1;
  let height = 1;
  let blend = document.documentElement.dataset.theme === 'dark' ? 1 : 0;
  let elapsed = 0;
  let visibleCount = 0;
  let hadPhase = false;

  const spawn = (particle: Flake, scattered: boolean) => {
    particle.x = random(0, width);
    particle.y = scattered ? random(0, height) : -random(8, 60);
    particle.age = scattered ? random(0, particle.life * 0.75) : 0;
  };

  const resize = (w: number, h: number) => {
    const sx = w / width;
    const sy = h / height;
    width = w;
    height = h;
    for (const particle of pool) {
      particle.x *= sx;
      particle.y *= sy;
    }
    if (pool.length) return;
    // Interleave bands so reduced budgets preserve depth rather than selecting only distant flakes.
    for (let i = 0; i < LIMIT; i += 1) {
      const z = (i * 37) % 100;
      const band: Band = z < 46 ? 'far' : z < 84 ? 'mid' : 'near';
      const particle: Flake = {
        x: 0,
        y: 0,
        band,
        size: band === 'far' ? random(0.45, 0.95) : band === 'mid' ? random(1, 1.9) : random(1.9, 3.9),
        fall: band === 'far' ? random(6, 15) : band === 'mid' ? random(15, 30) : random(30, 55),
        phase: random(0, TAU),
        spin: random(-0.45, 0.45),
        age: 0,
        life: random(6, 20),
        alpha: band === 'far' ? random(0.24, 0.42) : band === 'mid' ? random(0.42, 0.76) : random(0.32, 0.62),
        variant: i % 4,
      };
      spawn(particle, true);
      pool.push(particle);
    }
  };

  const draw = (deltaMs: number, field: Field, dark: boolean, simple: boolean, home: boolean) => {
    const dt = clamp(deltaMs / 1000, 0, 0.04);
    elapsed += dt;
    const target = dark ? 1 : 0;
    const phase = phaseField();
    if (!phase && hadPhase) blend = target;
    else if (!phase) blend += clamp(target - blend, -dt / 0.3, dt / 0.3);
    hadPhase = Boolean(phase);
    const device = width <= 600 ? 0.65 : width <= 1024 ? 0.8 : 1;
    const density = dark ? EMBER_DENSITY : SNOW_DENSITY;
    const desired = Math.min(LIMIT, Math.round(LIMIT * density * device * (home ? 1 : 0.85) * (simple ? 0.25 : 1)));
    visibleCount = desired;
    context.globalCompositeOperation = 'source-over';
    for (let i = 0; i < desired; i += 1) {
      const p = pool[i];
      if (!p) continue;
      const dx = p.x - field.x;
      const dy = p.y - field.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      let materialBlend = blend;
      let gust = 0;
      if (phase) {
        const px = (p.x / width - phase.center[0]) * phase.aspect;
        const py = 1 - p.y / height - phase.center[1];
        const angle = Math.atan2(py, px);
        const edge =
          Math.hypot(px, py) - phase.radius * phase.progress + 0.04 * Math.sin(angle * 7 + phase.elapsed * 2.8);
        const crossed = clamp(0.5 - edge / 0.12, 0, 1);
        materialBlend = phase.insideDark ? crossed : 1 - crossed;
        gust = Math.exp(-Math.abs(edge) * 12) * phase.energy;
      }
      // Tangential velocity dominates locally, while the outer field continues to fall.
      const orbit = Math.exp(-Math.pow((distance - field.innerRadius * 1.8) / (field.innerRadius * 1.05), 2));
      const circulation = distance > field.innerRadius * 0.9 ? orbit * 124 : 0;
      const vx =
        5.2 +
        Math.sin(elapsed * 0.58 + p.phase) * 4.5 -
        (dy / distance) * circulation +
        gust * ((dx / distance) * 150 - (dy / distance) * 110 - (phase?.cold ? 85 : 0));
      const vy =
        p.fall * (1.067 + materialBlend * 0.283) +
        (dx / distance) * circulation +
        gust * ((dy / distance) * 150 + (dx / distance) * 110);
      p.x += vx * dt;
      p.y += vy * dt;
      p.age += dt;
      if (p.y > height + 12 || p.y < -80) spawn(p, false);
      else if (materialBlend > 0.9 && p.age > p.life) {
        spawn(p, true);
        p.age = 0;
      }
      if (p.x < -12) p.x = width + 12;
      else if (p.x > width + 12) p.x = -12;
      // The shared canvas also clips the event horizon to preserve its clean silhouette.
      if (distance < field.innerRadius && p.band !== 'near') continue;
      const edgeFade = Math.min(1, p.age * 2);
      const light = 0.88 + 0.12 * Math.sin(elapsed * 0.7 + p.phase);
      const size = p.size * (p.band === 'near' ? 7.5 : 5.4);
      const bandIndex = p.band === 'far' ? 0 : p.band === 'mid' ? 1 : 2;
      const sx = (bandIndex * 4 + p.variant) * SIDE;
      const alpha = Math.min(1, p.alpha * edgeFade * light * (width <= 600 ? 1.22 : 1.08));
      if (materialBlend < 0.999) {
        const near = p.band === 'near';
        // Fine distant ice, a clearer mid-plane and rare soft foreground flakes.
        const snowSize = p.size * (near ? 6.8 : p.band === 'mid' ? 8.0 : 8.2);
        // Separate the snow visibility budget from ember opacity: the light scene
        // and sprite downsampling otherwise multiply away small ice fragments.
        const snowAlpha = near
          ? 0.62 + p.alpha * 0.3
          : p.band === 'mid'
            ? 0.74 + p.alpha * 0.27
            : 0.58 + p.alpha * 0.35;
        context.globalAlpha = Math.min(1, snowAlpha * edgeFade * (0.94 + 0.06 * light) * (1 - materialBlend));
        const stretch = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(elapsed * p.spin + p.phase));
        const snowWidth = snowSize * stretch;
        context.drawImage(atlas, sx, 0, SIDE, SIDE, p.x - snowWidth / 2, p.y - snowSize / 2, snowWidth, snowSize);
      }
      if (materialBlend > 0.001) {
        const heat = p.age / p.life < 0.35 ? 2 : p.age / p.life < 0.75 ? 1 : 0;
        const progress = clamp(p.age / p.life, 0, 1);
        context.globalAlpha = alpha * materialBlend * (1.12 - 0.42 * progress) * Math.min(1, (1 - progress) * 5);
        if (p.band === 'mid' && i % 5 === 0) {
          context.strokeStyle = 'rgba(250, 164, 79, 0.64)';
          context.lineWidth = 0.85;
          context.beginPath();
          context.moveTo(p.x - vx * 0.075, p.y - vy * 0.075);
          context.lineTo(p.x, p.y);
          context.stroke();
        }
        context.drawImage(
          atlas,
          sx,
          (heat + 1) * SIDE,
          SIDE,
          SIDE,
          p.x - size * 0.42,
          p.y - size * 0.48,
          size * 0.84,
          size * 0.96,
        );
      }
    }
    context.globalAlpha = 1;
  };

  return { resize, draw, count: () => visibleCount };
}
