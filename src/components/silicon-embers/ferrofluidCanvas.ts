import fragment from './fluid.frag?raw';

const vertex = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0., 1.);
}
`;

// One full-screen triangle, one draw call. No camera, transform hierarchy,
// texture upload, depth buffer or per-frame palette array is needed.
function createSurface(gl: WebGLRenderingContext | WebGL2RenderingContext, backdrop: boolean) {
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  const points = gl.createBuffer();
  if (!points) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const index = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(index);
  gl.vertexAttribPointer(index, 2, gl.FLOAT, false, 0, 0);
  const locate = (name: string) => gl.getUniformLocation(program, name);
  const clock = locate('time');
  const color = locate('cold');
  const plane = locate('plane');
  const mask = locate('maskRatio');
  gl.uniform1f(locate('turbulence'), backdrop ? 1.48 : 1.22);
  gl.uniform1f(locate('fluidity'), backdrop ? 0.22 : 0.1);

  return {
    resize(width: number, height: number, diameter: number) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      const scale = 700 / 1.7;
      gl.uniform2f(plane, (scale * gl.drawingBufferWidth) / gl.drawingBufferHeight, scale);
      gl.uniform2f(mask, width / (diameter * 2.28), height / (diameter * 1.04));
    },
    draw(time: number, blend: number) {
      gl.uniform1f(clock, time * (backdrop ? 0.024 : 0.0006));
      gl.uniform1f(color, blend);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.disableVertexAttribArray(index);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.useProgram(null);
      gl.deleteBuffer(points);
      gl.deleteProgram(program);
    },
  };
}

export function mountFluid(root: HTMLElement, canvas: HTMLCanvasElement, signal: AbortSignal) {
  const backdrop = root.hasAttribute('data-backdrop');
  const scene = root.closest('.ember-stage')?.querySelector<HTMLElement>('.black-hole-scene');
  const html = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const target = () => (backdrop && html.dataset.theme !== 'dark' ? 1 : 0);
  let surface: ReturnType<typeof createSurface>;
  let frame = 0;
  let last = 0;
  let elapsed = 0;
  let blend = target();
  let busyFrames = 0;
  let pressure = 1;
  let inViewport = false;
  let away = false;
  let asleep = false;
  let dirtySize = true;
  let lost = false;
  let failed = false;
  const stop = () => {
    cancelAnimationFrame(frame);
    last = frame = 0;
  };

  const resize = () => {
    const width = Math.max(1, root.clientWidth);
    const height = Math.max(1, root.clientHeight);
    const diameter = Math.max(1, scene?.offsetWidth ?? 1);
    const budget = (width < 900 ? 104000 : 235000) * pressure;
    const ratio = backdrop ? Math.min(0.7, Math.sqrt(budget / (width * height))) : 1;
    const w = Math.max(1, Math.floor(width * ratio));
    const h = Math.max(1, Math.floor(height * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    surface?.resize(width, height, diameter);
    dirtySize = false;
  };
  const coldStart = () => {
    const options = {
      alpha: true,
      depth: false,
      stencil: false,
      antialias: false,
      premultipliedAlpha: false,
      powerPreference: 'low-power',
    } as const;
    const gl = (canvas.getContext('webgl2', options) ?? canvas.getContext('webgl', options)) as
      | WebGL2RenderingContext
      | WebGLRenderingContext
      | null;
    return gl && !gl.isContextLost() ? createSurface(gl, backdrop) : undefined;
  };
  const active = () =>
    !signal.aborted &&
    !lost &&
    !failed &&
    !asleep &&
    inViewport &&
    !document.hidden &&
    (!backdrop || (html.dataset.gravitySuspended !== 'true' && !away));

  function tick(time: number) {
    frame = 0;
    if (!surface || !active()) return;
    const still = calm.matches || html.dataset.motion === 'off';
    const interval = time - last;
    if (still || !last || dirtySize || interval >= (pressure < 1 ? 62 : 39)) {
      if (last && pressure === 1) {
        busyFrames = interval > 86 ? busyFrames + 1 : Math.max(0, busyFrames - 1);
        if (busyFrames >= 5) {
          pressure = 0.48;
          dirtySize = true;
        }
      }
      if (dirtySize) resize();
      if (!still && last) elapsed += Math.max(0, Math.min(50, interval)) * (html.dataset.motion === 'simple' ? 0.5 : 1);
      const step = still || !last ? 1 : interval / 300;
      blend += Math.max(-step, Math.min(step, target() - blend));
      surface.draw(elapsed, blend);
      last = time;
    }
    if (!still) frame = requestAnimationFrame(tick);
  }

  function sync() {
    away = backdrop && !!document.querySelector('.editorial-home[data-cover-away]');
    if (!active()) return stop();
    if (frame) return;
    if (!surface) {
      try {
        surface = coldStart();
      } catch {
        // Drivers and privacy settings can block context creation.
      }
      if (!surface) {
        failed = true;
        root.dataset.ferrofluidError = 'true';
        return;
      }
      delete root.dataset.ferrofluidError;
      root.dataset.ferrofluidReady = 'true';
      dirtySize = true;
    }
    frame = requestAnimationFrame(tick);
  }

  const size = new ResizeObserver(() => {
    dirtySize = true;
    sync();
  });
  const view = new IntersectionObserver(([entry]) => {
    inViewport = entry?.isIntersecting ?? false;
    sync();
  });
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      lost = true;
      stop();
      surface = undefined;
      delete root.dataset.ferrofluidReady;
    },
    { signal },
  );
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      lost = failed = false;
      sync();
    },
    { signal },
  );
  for (const event of [
    'fluxian:preferences',
    'fluxian:gravity-visibility',
    'fluxian:theme-applied',
    'fluxian:cover-change',
  ]) {
    window.addEventListener(event, sync, { signal });
  }
  document.addEventListener('visibilitychange', sync, { signal });
  calm.addEventListener('change', sync, { signal });
  window.addEventListener(
    'pageshow',
    () => {
      asleep = false;
      sync();
    },
    { signal },
  );
  function dispose() {
    stop();
    size.disconnect();
    view.disconnect();
    surface?.dispose();
    surface = undefined;
    canvas.width = canvas.height = 1;
    delete root.dataset.ferrofluidReady;
  }
  window.addEventListener(
    'pagehide',
    (e) => {
      asleep = true;
      if (!e.persisted) dispose();
      else stop();
    },
    { signal },
  );
  signal.addEventListener('abort', dispose, { once: true });
  size.observe(root);
  if (scene) size.observe(scene);
  view.observe(root);
}
