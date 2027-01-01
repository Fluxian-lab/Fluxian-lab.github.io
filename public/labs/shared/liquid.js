// These are section planes through filled passages, not free surfaces.
// Streamwise coordinates follow the casing or tube route rather than screen axes.
const vertex = `
  attribute vec3 position;
  attribute vec2 station;
  uniform mat4 projectionMatrix,modelViewMatrix;
  varying vec2 uv;
  void main(){
    uv=station;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const fragment = `
  precision highp float;
  uniform float moment,heat,passage;
  varying vec2 uv;
  void main(){
    // The section is a filled passage. Modulate transmitted light along
    // the station coordinate, keeping the metal and cut face legible.
    float s=uv.x-.84*moment;
    float edge=.24*sin(.73*s+uv.y*.56)+.15*sin(1.88*s-.49*uv.y);
    float path=uv.y+edge;
    float wake=.5+.5*sin(4.1*path+.7*sin(2.6*path-1.1*s));
    float streak=.5+.5*sin(10.7*path+1.4*sin(1.6*uv.y-.78*s));
    float glint=pow(wake*streak,3.)*(.53+.47*sin(2.27*s+uv.y));
    float band=.5+.5*sin(s*1.39+.6*path+sin(.67*s+1.85*path));
    vec3 deep=mix(vec3(.025,.31,.42),vec3(.78,.29,.036),heat);
    vec3 tint=mix(vec3(.14,.77,.88),vec3(1.,.69,.24),heat);
    vec3 col=mix(deep,tint,.3+.25*band+.19*wake+.11*streak);
    col+=vec3(.81,.96,1.)*(.46*glint+.08*pow(wake,6.));
    float film=.25+.09*band+.055*wake+.33*glint;
    gl_FragColor=vec4(col,film*mix(1.,.7,passage));
  }`;

export function liquidSection(gl, { Mesh, Geometry, Program }, scene) {
  const program = new Program(gl, {
    vertex,
    fragment,
    transparent: true,
    depthWrite: false,
    cullFace: false,
    uniforms: { moment: { value: 0 }, heat: { value: 0 }, passage: { value: 0 } },
  });
  const batches = new Map();
  const phases = new Map();
  let time = 0;
  function patch(kind, zone, rotor, rows, cols, sample) {
    if (!batches.has(zone)) batches.set(zone, { kind, rotor, position: [], station: [] });
    const { position, station } = batches.get(zone);
    const row = (i) => Array.from({ length: cols + 1 }, (_, j) => sample(i / rows, j / cols));
    let a = row(0);
    for (let i = 1; i <= rows; i++) {
      const b = row(i);
      for (let j = 0; j < cols; j++)
        for (const [x, y, z, u, v] of [a[j], b[j], b[j + 1], a[j], b[j + 1], a[j + 1]]) {
          position.push(x, y, z);
          station.push(u, v);
        }
      a = b;
    }
  }
  function build(model, p, r) {
    batches.clear();
    model.liquid(patch, p, r);
    for (const [zone, { kind, rotor, position, station }] of batches) {
      const geometry = new Geometry(gl, {
        position: { size: 3, data: new Float32Array(position) },
        station: { size: 2, data: new Float32Array(station) },
      });
      const mesh = new Mesh(gl, { geometry, program, frustumCulled: false });
      mesh.fluid = kind;
      mesh.zone = zone;
      mesh.rotor = rotor;
      mesh.onBeforeRender(() => {
        program.uniforms.heat.value = kind === 'hot' ? 1 : 0;
        program.uniforms.passage.value = zone === 'wheel' ? 1 : 0;
        program.uniforms.moment.value = phases.get(zone) ?? 0;
      });
      mesh.setParent(scene);
    }
    batches.clear();
  }
  return {
    build,
    setTime(t) {
      // Integrate station travel. Applying the latest speed retroactively
      // would snap the liquid backwards when the student closes a valve.
      if (t < time || !t) phases.clear();
      const dt = Math.max(0, t - time);
      for (const m of scene.children)
        if (m.fluid && m.visible) phases.set(m.zone, (phases.get(m.zone) ?? 0) + dt * m.rate);
      time = t;
    },
    dispose() {
      program.remove();
    },
  };
}
