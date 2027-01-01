import { el } from './views.js';
import { annotationLayer } from './traces.js';
import { Solid } from './solid.js';
import { liquidSection } from './liquid.js';

// A fixed studio light rig in camera space. Metal reflections use the current view direction.
const vertex = `
  attribute vec3 position, normal;
  uniform mat4 projectionMatrix, modelViewMatrix;
  uniform mat3 normalMatrix;
  varying vec3 vNormal,vPosition,vLocal;
  varying vec2 vCross;
  void main(){
    vec4 view=modelViewMatrix*vec4(position,1.);
    vCross=vec2(position.z,-position.y);
    vNormal=normalMatrix*normal;
    vPosition=view.xyz;
    vLocal=position;
    gl_Position=projectionMatrix*view;
  }`;
const fragment = `
  precision highp float;
  varying vec3 vNormal,vPosition,vLocal;
  uniform vec3 paint;
  uniform float metal,selected,drillScale,finish,machined,bore,halfSpan;
  uniform sampler2D holes;
  varying vec2 vCross;
  float beam(vec3 r,vec3 l,float gloss){return pow(max(dot(r,normalize(l)),0.),gloss);}
  void main(){
    if(drillScale>0. && texture2D(holes,vec2(.5)+drillScale*vCross).a>.5) discard;
    vec3 n=normalize(vNormal);
    vec3 v=normalize(-vPosition);
    if(dot(n,v)<0.) n=-n;
    vec3 r=reflect(-v,n);
    // A broad horizon and three vertical light panels give brass and steel
    // different reflections as the observer moves around the machine.
    vec3 key=normalize(vec3(-.54,.82,.63));
    float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
    float radius=length(vCross);
    float satin=clamp(metal*1.4,0.,1.);
    float ceiling=smoothstep(-.44,.76,r.y);
    float horizon=1.-smoothstep(.02,.27,abs(r.y+.17));
    float topbox=smoothstep(.52,.72,r.y)*(1.-smoothstep(.8,.99,r.y));
    float keyStrip=1.-smoothstep(.05,.29,abs(r.x+.34));
    float fineStrip=1.-smoothstep(.01,.075,abs(r.x-.76));
    float darkStrip=1.-smoothstep(.015,.2,abs(r.x-.26));
    float light=smoothstep(-.87,.12,r.x);
    vec3 ambient=mix(vec3(.55,.62,.7),vec3(1.1,1.08,1.02),ceiling);
    float diffuse=.31+.53*max(dot(n,key),0.)+.13*n.y+.21*max(dot(n,vec3(.71,.22,.62)),0.);
    vec3 c=paint*(diffuse+.105)*mix(vec3(1.),ambient,satin*.63);
    c*=1.+satin*(.07*light-.33*horizon-.15*darkStrip+.05*keyStrip);
    float soft=.2*beam(r,key,9.)+.35*beam(r,vec3(1.,.38,.08),24.)+.19*topbox;
    float hard=.5*beam(r,key,78.)+.36*beam(r,vec3(.12,-.8,.48),38.);
    float ribbon=(.24*keyStrip+.19*fineStrip)*(.31+.69*ceiling);
    vec3 spec=mix(vec3(.91,.96,1.),paint,.37*satin);
    c+=spec*(soft+hard+ribbon)*(.15+.91*satin);
    c+=vec3(.036,.060,.075)*satin;
    // Fine surface finish in object space; never white-noise animated.
    vec3 q=fract(vLocal*.0973);
    q+=dot(q,q.yzx+19.19);
    float grain=fract((q.x+q.y)*q.z)-.5;
    c+=grain*mix(.032,.016,satin);
    if(machined==1.) {
      // The tube bank is dimmer at its centre and next to the tube sheets.
      float ambientTube=.55+.42*smoothstep(.28,.91,radius/bore);
      float sheetShade=.68+.32*smoothstep(0.,.48,(halfSpan-abs(vLocal.x))/bore);
      c*=ambientTube*sheetShade;
      c=mix(c,vec3(.77,.81,.85)*dot(c,vec3(.32,.55,.13)),.2);
    }else if(machined==2.) {
      // Longitudinal highlights on the shaft and machined fasteners.
      c*=.98+.025*sin(vLocal.x*.81)+.018*sin(vLocal.x*1.76);
    }
    if(finish==1.){
      // Diagram hatching on the exposed casting wall, independent of zoom.
      float stroke=smoothstep(.79,.99,cos((gl_FragCoord.x+gl_FragCoord.y)*.84));
      c=mix(c,paint,.53)*(1.-.18*stroke);
    }else if(finish>1.){
      // Turned disks retain fine concentric tool marks. No texture download.
      float ring=sin(radius*.43)*.019+sin(radius*.103)*.027;
      c*=1.+ring+.08*light;
      if(finish==3.)c*=mix(.66,1.17,smoothstep(35.,86.,radius))-.12*smoothstep(130.,146.,radius);
    }
    c+=edge*vec3(.14,.17,.19);
    c=clamp(c,0.,1.);
    if(selected>0.) c=mix(c,vec3(.93,.59,.17),.20)+.075;
    if(selected<0.) c*=.64;
    gl_FragColor=vec4(c,1.);
  }`;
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
  const size = pattern.diameter > 600 ? 1024 : 512;
  image.width = image.height = size;
  const ctx = image.getContext('2d');
  const factor = size / pattern.diameter;
  ctx.setTransform(factor, 0, 0, factor, size / 2, size / 2);
  const rim = Array.from({ length: pattern.sides }, (_, i) => {
    const t = (2 * Math.PI * i) / pattern.sides;
    return [pattern.radius * Math.sin(t), -pattern.radius * Math.cos(t)];
  });
  ctx.beginPath();
  for (const { x, y } of pattern.points) {
    ctx.moveTo(x + rim[0][0], y + rim[0][1]);
    for (let i = 1; i < rim.length; i++) ctx.lineTo(x + rim[i][0], y + rim[i][1]);
    ctx.closePath();
  }
  ctx.fill();
  return image;
}

export function createViewer(host, library, model, events) {
  let p, r;
  const { Renderer, Geometry, Camera, Program, Mesh, Transform, Raycast, Vec3, Texture } = library;
  const canvas = el('canvas', {
    tabindex: 0,
    title: '拖动旋转 · 滚轮或双指缩放 · 点选部件',
    'aria-label': '拖动或使用方向键旋转，双指、滚轮或加减键缩放，空格播放或暂停，点选部件查看说明',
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
  const program = new Program(gl, {
    vertex,
    fragment,
    cullFace: false,
    uniforms: {
      paint: { value: [1, 1, 1] },
      metal: { value: 0 },
      finish: { value: 0 },
      machined: { value: 0 },
      bore: { value: 1 },
      halfSpan: { value: 1 },
      selected: { value: 0 },
      holes: { value: holes },
      drillScale: { value: 0 },
    },
  });

  const film = liquidSection(gl, library, scene);
  let lastFilm = -1;
  const overlay = annotationLayer(host, (name) => pick(name, false));
  let center,
    span,
    scale,
    info,
    data,
    view,
    cut,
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
    program.remove();
    film.dispose();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  function rebuild() {
    release();
    const solid = new Solid();
    info = model.build(solid, p, r, cut);
    floor.replaceChildren(...info.feet.map(() => el('i', {})));
    center = solid.min.map((n, i) => (n + solid.max[i]) * 0.5);
    span = solid.max.map((n, i) => n - solid.min[i]);
    scale = 2 / Math.max(...span);
    scene.position.set(...center.map((n) => -n * scale));
    scene.scale.set(scale, scale, scale);
    span = span.map((n) => n * scale);
    for (const { position, normal, color, name, metal } of solid.batches.values()) {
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
      mesh.rotor = model.rotates?.({ name, color });
      mesh.drilled = cut && pattern?.parts.includes(name);
      mesh.onBeforeRender(() => {
        program.uniforms.drillScale.value = mesh.drilled ? 1 / pattern.diameter : 0;
        program.uniforms.paint.value = paint;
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
    const preset = data.views[i] ?? data.views[0];
    const nextCut = override ?? preset.cut;
    view = nextCut === preset.cut ? preset : data.views[nextCut ? 0 : data.views.length - 1];
    if (nextCut !== cut || !info) {
      cut = nextCut;
      rebuild();
    }
    for (const m of scene.children) m.visible = !cut || !view.hide?.includes(m.name);
    if (!keep || zoom == null) {
      chosen = view.focus ?? '';
      pose(view.pose, fly);
    }
    const labels = cut === view.cut ? view.labels : data.views[cut ? 0 : data.views.length - 1].labels;
    overlay.set(data, { ...view, labels });
    dirty = true;
    events.draw();
  }
  function update(input, result, idx, override, keep) {
    p = { ...input };
    r = result;
    data = model.scenes(p, r);
    pattern = model.borePattern?.(p, r);
    if (pattern) holes.image = drillMask(pattern);
    if (info && model.describe) info = model.describe(p, r, cut);
    else info = null;
    setScene(idx, override, keep, false);
  }
  function pick(name, focus = false) {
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
      pose(view.pose, true);
    }
    chosen = n;
    events.pick(n);
    dirty = true;
    events.draw();
  }
  function orient(which) {
    const [point, azimuth, elevation, magnification] = view.pose;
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
    yaw += dx;
    pitch = clamp(pitch + dy, -1.553, 1.553);
    events.orbit();
    dirty = true;
    events.draw();
  }
  function magnify(k) {
    travel = null;
    zoom = clamp(zoom * k, 0.54, 14);
    dirty = true;
    events.draw();
  }
  // Screen coordinates are calculated from the exact matrix used for the rendered solids.
  function project(point, rotor) {
    const [a, b, d] = point;
    const x = (a - center[0]) * scale;
    const y = ((rotor ? b * c - d * s : b) - center[1]) * scale;
    const z = ((rotor ? b * s + d * c : d) - center[2]) * scale;
    const m = camera.projectionViewMatrix;
    const k = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (k <= 0.018) return null;
    return [
      (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / k) * renderer.width * 0.5,
      (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / k) * renderer.height * 0.5,
    ];
  }
  function render(time, phase, flags, force) {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h || !info || lost) return;
    approach();
    if (w !== renderer.width || h !== renderer.height) {
      renderer.setSize(w, h);
      dirty = true;
    }
    if (dirty) {
      const aspect = w / h;
      camera.perspective({ aspect });
      const [sx, sy, sz] = span;
      const extent = Math.max(sy + 0.35 * sz, Math.hypot(sx, sz) / aspect);
      const d = Math.max(0.21, (extent * 2.18 + 0.46) / zoom);
      camera.position
        .set(d * Math.sin(yaw) * Math.cos(pitch), d * Math.sin(pitch), d * Math.cos(yaw) * Math.cos(pitch))
        .add(target);
      camera.lookAt(target);
    }
    const spin = !!model.rotates && angle !== phase;
    const showLiquid = !!(flags.liquid && cut && view.flow?.length);
    if (showLiquid) film.setTime(time);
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
    // Freeze the subtle film on very large tube banks. The independent traces
    // stay live without redrawing hundreds of thousands of solid triangles.
    if (spin || dirty || (showLiquid && (model.rotates || p.tubes <= 400) && lastFilm !== time)) {
      lastFilm = time;
      angle = phase;
      c = Math.cos(angle);
      s = Math.sin(angle);
      for (const mesh of scene.children) if (mesh.rotor) mesh.rotation.x = angle;
      renderer.render({ scene, camera });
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
    overlay.draw(project, w, h, time, { ...flags, flow: flags.flow && cut, spin, angle }, dirty || force);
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
    } else if (key.startsWith('Arrow'))
      rotate(
        (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0) * 0.15,
        (key === 'ArrowUp' ? 1 : key === 'ArrowDown' ? -1 : 0) * 0.15,
      );
    else return;
    e.preventDefault();
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      magnify(Math.exp(-e.deltaY * 0.001));
    },
    { passive: false },
  );
  const fingers = new Map();
  const spanOfTouches = () => {
    const [a, b] = fingers.values();
    return Math.max(8, Math.hypot(a.x - b.x, a.y - b.y));
  };
  canvas.addEventListener('pointerdown', (e) => {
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
    drag = { x: e.clientX, y: e.clientY, distance: 0 };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) {
      const distance = fingers.size === 2 ? spanOfTouches() : 0;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (distance) {
        magnify(spanOfTouches() / distance);
        return;
      }
    }
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.distance += Math.hypot(dx, dy);
    if (drag.distance > 4) rotate(-dx * 0.009, dy * 0.009);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    fingers.delete(e.pointerId);
    if (!drag || !e.isPrimary) return;
    if (drag.distance <= 4) {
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
      pick(visible?.name ?? '');
    }
    drag = null;
  });
  canvas.addEventListener('pointercancel', (e) => {
    fingers.delete(e.pointerId);
    drag = null;
  });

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
    get chosen() {
      return chosen;
    },
  };
}
