import { createAtmosphere } from './atmosphereParticles';

interface GravityField {
  x: number;
  y: number;
  innerRadius: number;
  outerRadius: number;
}

type ParticleBand = 'far' | 'mid' | 'near';
type RandomSource = () => number;
type NumberRange = readonly [number, number];

interface ParticleProfile {
  angularVelocity: NumberRange;
  radialVelocity: NumberRange;
  size: NumberRange;
  alpha: NumberRange;
}

interface OrbitParticle {
  band: ParticleBand;
  radius: number;
  spawnRadius: number;
  angle: number;
  angularVelocity: number;
  radialVelocity: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  previousX: number;
  previousY: number;
  x: number;
  y: number;
}

const TAU = Math.PI * 2;
const PARTICLE_LIMIT = 64;
const PARTICLE_GAIN = 1.2;
const GLOW_SIZE = 32;
const FRAME_FALLBACK_DELAY = 48;
const ORBIT_COSINE = Math.cos(-0.2);
const ORBIT_SINE = Math.sin(-0.2);
const PARTICLE_PROFILES: Record<ParticleBand, ParticleProfile> = {
  far: {
    angularVelocity: [0.00008, 0.00017],
    radialVelocity: [0.002, 0.006],
    size: [0.3, 0.72],
    alpha: [0.12, 0.32],
  },
  mid: {
    angularVelocity: [0.00013, 0.0003],
    radialVelocity: [0.004, 0.01],
    size: [0.48, 1.15],
    alpha: [0.2, 0.56],
  },
  near: {
    angularVelocity: [0.00018, 0.00038],
    radialVelocity: [0.006, 0.013],
    size: [0.82, 1.62],
    alpha: [0.3, 0.7],
  },
};
const rand = (minimum: number, maximum: number, random: RandomSource = Math.random) =>
  minimum + random() * (maximum - minimum);

const createSeededRandom =
  (seed: number): RandomSource =>
  () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

const bandFor = (value: number): ParticleBand => (value < 0.46 ? 'far' : value < 0.86 ? 'mid' : 'near');

const createGlowSprite = (core: string, edge: string) => {
  const sprite = document.createElement('canvas');
  sprite.width = GLOW_SIZE;
  sprite.height = GLOW_SIZE;
  const spriteContext = sprite.getContext('2d');
  if (!spriteContext) return sprite;

  const center = GLOW_SIZE / 2;
  const gradient = spriteContext.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, core);
  gradient.addColorStop(0.18, core);
  gradient.addColorStop(0.5, edge);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  spriteContext.fillStyle = gradient;
  spriteContext.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  return sprite;
};

const projectParticle = (particle: OrbitParticle, field: GravityField) => {
  const planeX = Math.cos(particle.angle) * particle.radius;
  const planeY = Math.sin(particle.angle) * particle.radius * 0.38;
  particle.x = field.x + planeX * ORBIT_COSINE - planeY * ORBIT_SINE;
  particle.y = field.y + planeX * ORBIT_SINE + planeY * ORBIT_COSINE;
};

const mountEmberField = (canvas: HTMLCanvasElement) => {
  if (canvas.dataset.emberReady === 'true') return;
  canvas.dataset.emberReady = 'true';

  const context = canvas.getContext('2d', { alpha: true });
  const host = canvas.parentElement;
  if (!context || !host) return;

  const scene = host.querySelector<HTMLElement>('.black-hole-scene');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const particles: OrbitParticle[] = [];
  const atmosphere = createAtmosphere(context);
  const isDark = () => document.documentElement.dataset.theme === 'dark';
  const glowSprites = {
    warm: createGlowSprite('rgba(255, 220, 160, 0.34)', 'rgba(224, 139, 66, 0.1)'),
    cool: createGlowSprite('rgba(255, 244, 220, 0.28)', 'rgba(238, 219, 187, 0.08)'),
    silver: createGlowSprite('rgba(181, 203, 221, 0.34)', 'rgba(82, 106, 125, 0.1)'),
  };
  let width = 0;
  let height = 0;
  let frame = 0;
  let frameFallback = 0;
  let lastTime = performance.now();
  let emissionCarry = 0;
  let isIntersecting = true;
  let scrollEnergy = 0;
  let lastScrollY = window.scrollY;
  let lastScrollTime = performance.now();
  const sharedBackground = host.closest('.gravity-background');
  const suspended = () => sharedBackground !== null && document.documentElement.dataset.gravitySuspended === 'true';
  const motionMode = () => document.documentElement.dataset.motion;
  const motionDisabled = () => reducedMotion.matches || motionMode() === 'off';
  const onScroll = () => {
    const now = performance.now();
    const distance = Math.abs(window.scrollY - lastScrollY);
    const speed = distance / Math.max(16, now - lastScrollTime);
    lastScrollY = window.scrollY;
    lastScrollTime = now;
    if (!suspended() && !motionDisabled() && motionMode() !== 'simple') {
      scrollEnergy = Math.min(1, Math.max(scrollEnergy, speed / 1.8));
    }
  };
  let destroyed = false;
  let resizeFrame = 0;
  let warmStartTimers: number[] = [];
  let gravityField: GravityField = {
    x: 0,
    y: 0,
    innerRadius: 22,
    outerRadius: 138,
  };

  const updateGravityField = (hostRect: DOMRect) => {
    const sceneRect = scene?.getBoundingClientRect();
    const size = sceneRect?.width ?? Math.min(width * 0.48, 680);

    gravityField = {
      x: sceneRect ? sceneRect.left - hostRect.left + sceneRect.width / 2 : width * 0.72,
      y: sceneRect ? sceneRect.top - hostRect.top + sceneRect.height / 2 : height * 0.5,
      innerRadius: Math.max(22, size * 0.195),
      outerRadius: Math.max(138, size * 0.68),
    };
  };

  const resize = () => {
    const rect = host.getBoundingClientRect();
    const lowPower =
      window.innerWidth <= 720 || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
    const ratio = Math.min(window.devicePixelRatio || 1, sharedBackground && lowPower ? 1 : 1.5);
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    updateGravityField(rect);
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    atmosphere.resize(width, height);
  };

  const createParticle = (random: RandomSource = Math.random): OrbitParticle => {
    const gravity = gravityField;
    const band = bandFor(random());
    const radius = rand(gravity.outerRadius * 0.55, gravity.outerRadius * 1.02, random);
    const angle = rand(0, TAU, random);
    const profile = PARTICLE_PROFILES[band];
    const particle: OrbitParticle = {
      band,
      radius,
      spawnRadius: radius,
      angle,
      angularVelocity: rand(profile.angularVelocity[0], profile.angularVelocity[1], random),
      radialVelocity: rand(profile.radialVelocity[0], profile.radialVelocity[1], random),
      size: rand(profile.size[0], profile.size[1], random),
      alpha: rand(profile.alpha[0], profile.alpha[1], random),
      life: 0,
      maxLife: rand(13000, 24000, random),
      previousX: 0,
      previousY: 0,
      x: 0,
      y: 0,
    };
    projectParticle(particle, gravity);
    particle.previousX = particle.x;
    particle.previousY = particle.y;
    return particle;
  };

  const emit = (count: number, random: RandomSource = Math.random) => {
    for (let index = 0; index < count && particles.length < PARTICLE_LIMIT; index += 1) {
      particles.push(createParticle(random));
    }
  };

  const drawParticle = (particle: OrbitParticle, opacity: number, pull: number) => {
    const warm = particle.angle % 1.8 > 0.46;
    const depth = particle.band === 'far' ? 0.7 : particle.band === 'near' ? 1.18 : 1;
    const trailAlpha = opacity * (warm ? 0.28 : 0.16) * depth;
    const dark = isDark();
    const trailColor = dark ? (warm ? 'rgb(211, 125, 60)' : 'rgb(232, 215, 186)') : 'rgb(111, 145, 173)';
    const trailWidth = Math.max(0.4, particle.size * (0.58 + pull * 0.42));
    context.strokeStyle = trailColor;
    context.globalAlpha = trailAlpha * 0.42;
    context.lineWidth = trailWidth * 2.4;
    context.beginPath();
    context.moveTo(particle.previousX, particle.previousY);
    context.lineTo(particle.x, particle.y);
    context.stroke();

    context.globalAlpha = trailAlpha;
    context.lineWidth = trailWidth;
    context.beginPath();
    context.moveTo(particle.previousX, particle.previousY);
    context.lineTo(particle.x, particle.y);
    context.stroke();

    const radius = particle.size * (1 + pull * 0.65);
    const glowRadius = radius * (particle.band === 'near' ? 3.35 : particle.band === 'mid' ? 2.95 : 2.55);
    context.globalAlpha = opacity * depth * (warm ? 0.64 : 0.54);
    context.drawImage(
      dark ? (warm ? glowSprites.warm : glowSprites.cool) : glowSprites.silver,
      particle.x - glowRadius,
      particle.y - glowRadius,
      glowRadius * 2,
      glowRadius * 2,
    );

    context.globalAlpha = opacity * (warm ? 0.94 : 0.68);
    context.fillStyle = dark ? (warm ? 'rgb(239, 169, 91)' : 'rgb(239, 224, 197)') : 'rgb(111, 145, 173)';
    context.beginPath();
    context.arc(particle.x, particle.y, radius, 0, TAU);
    context.fill();
    context.globalAlpha = 1;
  };

  const draw = (time: number, delta: number, shouldEmit: boolean, weatherDelta = delta) => {
    const gravity = gravityField;
    context.clearRect(0, 0, width, height);
    context.save();
    context.globalCompositeOperation = isDark() ? 'lighter' : 'source-over';
    context.lineCap = 'round';
    // The foreground Canvas must not let distant particles shine through the shadow.
    context.beginPath();
    context.rect(0, 0, width, height);
    context.arc(gravity.x, gravity.y, gravity.innerRadius, 0, TAU, true);
    context.clip('evenodd');

    if (shouldEmit) {
      emissionCarry += delta * (width < 640 ? 0.0015 : 0.0024);
      const count = Math.min(2, Math.floor(emissionCarry));
      if (count > 0) {
        emissionCarry -= count;
        emit(count);
      }
    }

    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index];
      if (!particle) continue;

      particle.life += delta;
      const range = Math.max(1, particle.spawnRadius - gravity.innerRadius);
      const remaining = Math.min(1, Math.max(0, (particle.radius - gravity.innerRadius) / range));
      const pull = 1 - remaining;
      const progress = particle.life / particle.maxLife;

      if (progress >= 1 || particle.radius <= gravity.innerRadius * 1.05) {
        particles.splice(index, 1);
        continue;
      }

      particle.previousX = particle.x;
      particle.previousY = particle.y;
      particle.radius -= particle.radialVelocity * delta * (1 + pull * 1.4);
      particle.angle += particle.angularVelocity * delta * (1 + pull * 2.15);
      projectParticle(particle, gravity);

      const fadeIn = Math.min(1, particle.life / 800);
      const fadeOut = Math.min(1, (1 - progress) * 3.2);
      const inwardFade = Math.pow(remaining, 0.34);
      const flicker = 0.82 + Math.sin(time * 0.002 + particle.angle * 3) * 0.12;
      const opacity = Math.min(1, particle.alpha * fadeIn * fadeOut * inwardFade * flicker * PARTICLE_GAIN);
      drawParticle(particle, opacity * (isDark() ? 1 : 0.65), pull);
    }

    if (shouldEmit && sharedBackground) {
      atmosphere.draw(
        weatherDelta,
        gravity,
        isDark(),
        motionMode() === 'simple',
        document.body.dataset.siteGravity === 'home',
      );
      const count = String(atmosphere.count());
      if (canvas.dataset.atmosphereCount !== count) canvas.dataset.atmosphereCount = count;
      const material = isDark() ? 'ember' : 'snow';
      if (canvas.dataset.atmosphereMaterial !== material) canvas.dataset.atmosphereMaterial = material;
    } else {
      if (canvas.dataset.atmosphereCount !== '0') canvas.dataset.atmosphereCount = '0';
    }
    context.restore();
  };

  const renderStatic = () => {
    const random = createSeededRandom(240713);
    particles.length = 0;
    emit(30, random);
    const gravity = gravityField;
    const alphaCap = width < 640 ? 0.5 : 0.62;
    for (const particle of particles) {
      particle.radius = rand(gravity.innerRadius * 1.7, particle.spawnRadius, random);
      particle.angle += rand(0, TAU, random);
      particle.alpha = Math.min(particle.alpha, alphaCap);
      particle.life = particle.maxLife * rand(0.16, 0.66, random);
      projectParticle(particle, gravity);
      particle.previousX = particle.x - rand(-4, 4, random);
      particle.previousY = particle.y - rand(-2, 2, random);
    }
    // A reduced-motion scene is a deterministic still, not a time-dependent flicker sample.
    draw(0, 0, false);
  };

  // On long articles the field is a faint watermark. Preserve the static
  // composition, then wake it as soon as the cover becomes visible again.
  const isReading = () =>
    sharedBackground &&
    (sharedBackground.getAttribute('data-gravity-profile') !== 'home' ||
      document.querySelector('.editorial-home[data-cover-away]'));
  const shouldAnimate = () => !destroyed && !document.hidden && isIntersecting && !suspended() && !motionDisabled();

  const queueFrame = () => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(frameFallback);
    frame = window.requestAnimationFrame((time) => {
      window.clearTimeout(frameFallback);
      frameFallback = 0;
      tick(time);
    });
    frameFallback = window.setTimeout(() => {
      window.cancelAnimationFrame(frame);
      frame = 0;
      frameFallback = 0;
      tick(performance.now());
    }, FRAME_FALLBACK_DELAY);
  };

  const tick = (time: number) => {
    if (!shouldAnimate()) {
      frame = 0;
      frameFallback = 0;
      return;
    }

    const delta = Math.max(0, Math.min(40, time - lastTime));
    lastTime = time;
    scrollEnergy *= Math.exp(-delta / 260);
    const intensity = motionMode() === 'simple' ? 0.55 : 1 + scrollEnergy * 1.4;
    draw(time, delta * intensity, true, delta);
    queueFrame();
  };

  const syncAnimation = () => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(frameFallback);
    frame = 0;
    frameFallback = 0;
    if (destroyed || suspended()) {
      canvas.dataset.atmosphereCount = '0';
      return;
    }

    if (motionDisabled() || isReading()) {
      scrollEnergy = 0;
      renderStatic();
    } else if (!document.hidden && isIntersecting) {
      const now = performance.now();
      lastTime = now;
      draw(now, 0, false);
      queueFrame();
    }
  };

  const clearWarmStartTimers = () => {
    for (const timer of warmStartTimers) window.clearTimeout(timer);
    warmStartTimers = [];
  };

  const handleMotionChange = () => {
    clearWarmStartTimers();
    syncAnimation();
    if (motionDisabled() || suspended() || isReading()) return;

    for (const delay of [96, 192]) {
      warmStartTimers.push(
        window.setTimeout(() => {
          if (!destroyed && !motionDisabled()) syncAnimation();
        }, delay),
      );
    }
  };

  const resizeAndSync = () => {
    resize();
    particles.length = 0;
    emissionCarry = 0;
    emit(width < 640 ? 18 : 30);
    syncAnimation();
  };

  const scheduleResize = (entries?: ResizeObserverEntry[] | Event) => {
    if (destroyed || resizeFrame) return;
    const observedRect = Array.isArray(entries) ? entries[0]?.contentRect : undefined;
    if (observedRect && Math.abs(observedRect.width - width) < 0.5 && Math.abs(observedRect.height - height) < 0.5) {
      return;
    }

    resizeFrame = window.requestAnimationFrame(() => {
      resizeFrame = 0;
      resizeAndSync();
    });
  };

  const handleVisibilityChange = () => syncAnimation();
  const handleThemeApplied = () => {
    // The running particle loop already reads the theme on each frame. Only
    // a static scene needs a repaint; restarting a live loop clears its snow.
    if (motionDisabled() || isReading()) syncAnimation();
  };
  const intersectionObserver =
    'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => {
          isIntersecting = entry?.isIntersecting ?? false;
          syncAnimation();
        })
      : undefined;
  const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(scheduleResize) : undefined;

  const cleanup = () => {
    if (destroyed) return;
    destroyed = true;
    window.cancelAnimationFrame(frame);
    window.clearTimeout(frameFallback);
    window.cancelAnimationFrame(resizeFrame);
    clearWarmStartTimers();
    window.removeEventListener('resize', scheduleResize);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('fluxian:preferences', handleMotionChange);
    window.removeEventListener('fluxian:cover-change', syncAnimation);
    window.removeEventListener('fluxian:theme-applied', handleThemeApplied);
    window.removeEventListener('fluxian:gravity-visibility', handleMotionChange);
    window.removeEventListener('pageshow', handleVisibilityChange);
    reducedMotion.removeEventListener('change', handleMotionChange);
    intersectionObserver?.disconnect();
    resizeObserver?.disconnect();
    canvas.removeAttribute('data-ember-ready');
    canvas.removeAttribute('data-atmosphere-count');
    canvas.removeAttribute('data-atmosphere-material');
  };

  intersectionObserver?.observe(host);
  resizeObserver?.observe(host);
  window.addEventListener('resize', scheduleResize, { passive: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('fluxian:preferences', handleMotionChange);
  window.addEventListener('fluxian:cover-change', syncAnimation);
  window.addEventListener('fluxian:theme-applied', handleThemeApplied);
  window.addEventListener('fluxian:gravity-visibility', handleMotionChange);
  window.addEventListener('pageshow', handleVisibilityChange);
  reducedMotion.addEventListener('change', handleMotionChange);
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) cleanup();
    else {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(frameFallback);
      clearWarmStartTimers();
    }
  });
  if (!sharedBackground) document.addEventListener('astro:before-swap', cleanup, { once: true });
  resizeAndSync();
};

document.querySelectorAll('[data-ember-canvas]').forEach((canvas) => {
  if (canvas instanceof HTMLCanvasElement) mountEmberField(canvas);
});
