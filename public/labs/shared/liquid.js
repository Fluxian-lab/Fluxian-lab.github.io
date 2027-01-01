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
  uniform float moment,heat;
  varying vec2 uv;
  void main(){
    // Several frequencies at nearby speeds give a moving band of reflected light.
    // No bubbles: both models represent single-phase liquids in filled equipment.
    vec2 p=uv;
    float wave=sin(1.42*p.x+2.1*p.y-.7*moment);
    float a=sin(2.8*p.x-2.3*moment+1.5*sin(4.1*p.y+.25*moment))*.45;
    float b=sin(5.2*p.y+.52*wave+.24*sin(5.*p.x-2.*moment));
    float c=sin(10.*p.y+wave+a+.3*sin(9.*p.x-3.*moment));
    float glint=pow(max(0.,.48*b+.52*c),5.);
    float veins=pow(1.-min(1.,abs(a+b+c*.32)),6.);
    float ripple=sin(6.7*p.x+3.7*p.y-moment*3.2+.95*sin(2.9*p.y+moment));
    float fleck=pow(max(0.,ripple*.54+.46*b),6.);
    float shine=.15*veins+.29*glint+.44*fleck;
    vec3 deep=mix(vec3(.005,.34,.47),vec3(.85,.24,.018),heat);
    vec3 bright=mix(vec3(.19,.87,.93),vec3(1.,.71,.26),heat);
    vec3 col=mix(deep,bright,.55+.15*b+.13*a+.12*c);
    col+=vec3(.92,.96,1.)*shine;
    float film=.34+.04*c+.06*b+shine;
    gl_FragColor=vec4(col,clamp(film,.16,.72));
  }`;

export function liquidSection(gl, { Mesh, Geometry, Program }, scene) {
  const program = new Program(gl, {
    vertex,
    fragment,
    transparent: true,
    depthWrite: false,
    cullFace: false,
    uniforms: { moment: { value: 0 }, heat: { value: 0 } },
  });
  const batches = new Map();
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
        program.uniforms.moment.value = time * mesh.rate;
      });
      mesh.setParent(scene);
    }
    batches.clear();
  }
  return {
    build,
    setTime(t) {
      time = t;
    },
    dispose() {
      program.remove();
    },
  };
}
