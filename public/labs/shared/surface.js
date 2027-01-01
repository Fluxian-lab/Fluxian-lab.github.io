// Equipment is authored in millimetres. Keep the finish on the workpiece as
// the view and the rotor move. All lighting is generated locally.
const vertex = `
  attribute vec3 position,normal;
  uniform mat4 projectionMatrix,modelViewMatrix;
  uniform mat3 normalMatrix;
  varying vec3 vNormal,vPosition,vLocal,vLocalNormal;
  void main(){
    vec4 view=modelViewMatrix*vec4(position,1.);
    vNormal=normalMatrix*normal;
    vLocalNormal=normal;
    vPosition=view.xyz;
    vLocal=position;
    gl_Position=projectionMatrix*view;
  }`;

const common = `
  precision highp float;
  varying vec3 vPosition,vLocal;
  uniform sampler2D holes;
  uniform float drillScale;
  void machineHoles(){
    if(drillScale>0. && texture2D(holes, vec2(.5)+drillScale*vec2(vLocal.z,-vLocal.y)).a>.5) discard;
  }`;

// Linear eye distance in RGB8 keeps the edge of a 2 mm section distinct
// even on hardware with a 16-bit depth buffer. The two passes use one mask.
const distance =
  common +
  `
  void main(){
    machineHoles();
    vec3 d=fract((-vPosition.z/40.)*vec3(1.,255.,65025.));
    gl_FragColor=vec4(d - d.yzz*vec3(1./255.,1./255.,0.),1.);
  }`;

const fragment =
  common +
  `
  varying vec3 vNormal,vLocalNormal;
  uniform vec2 witness;
  uniform vec3 paint;
  uniform float metal,selected,finish,machined,bore,halfSpan;
  uniform vec2 screen;
  uniform vec4 lens;
  uniform sampler2D depthField;
  uniform sampler2D plaque;
  uniform vec3 inscribed;
  // Reconstruct the direction to the closest material at a neighbouring
  // pixel. Reject distant faces, the sky and coplanar machining marks.
  float contact(vec2 uv, vec2 offset, vec3 n, float radius){
    vec2 tap=(floor((uv+offset)*lens.xy)+.5)/lens.xy;
    float z=dot(texture2D(depthField,tap).rgb,vec3(40.,40./255.,40./65025.));
    vec3 ray=vPosition/(-vPosition.z);
    ray.xy+=(tap-uv)*vec2(screen.x/screen.y,1.)*lens.z;
    vec3 delta=z*ray-vPosition;
    float len=max(length(delta),.00001);
    return max(0.,dot(n,delta)/len-.09)*(1.-smoothstep(.13*radius,1.3*radius,len));
  }
  float occlusion(vec3 n){
    if(lens.x<1.) return 1.;
    vec2 uv=gl_FragCoord.xy/screen;
    float pixel=-vPosition.z*lens.z/lens.y;
    float r=clamp(.056/pixel,8.,36.);
    float radius=r*pixel;
    vec2 a=vec2(1.5,.45)/lens.xy;
    vec2 b=vec2(-.45,1.5)/lens.xy;
    vec2 c=vec2(.205,.155)*r/lens.xy;
    vec2 d=vec2(-.155,.205)*r/lens.xy;
    vec2 e=vec2(.57,-.24)*r/lens.xy;
    vec2 f=vec2(.24,.57)*r/lens.xy;
    float ao=contact(uv,a,n,radius)+contact(uv,-a,n,radius)
            +contact(uv,b,n,radius)+contact(uv,-b,n,radius)
            +contact(uv,c,n,radius)+contact(uv,-c,n,radius)
            +contact(uv,d,n,radius)+contact(uv,-d,n,radius)
            +contact(uv,e,n,radius)+contact(uv,-e,n,radius)
            +contact(uv,f,n,radius)+contact(uv,-f,n,radius);
    return max(.38,1.-ao*.12);
  }
  float beam(vec3 v,vec3 d,float k){
    return pow(max(0.,dot(v,normalize(d))),k);
  }
  float band(float x,float w,float b){ return 1.-smoothstep(w,w+b,abs(x)); }
  float grain(vec3 p){
    vec3 q=fract(p*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z)-.5;
  }
  // Large panels light the metal in a studio. The lower bounce is warmer
  // than the cool light across the upper rim. Gloss depends on the finish.
  vec3 studio(vec3 r,float polish){
    float blur=mix(.34,.085,polish);
    float sky=smoothstep(-.15,.66,r.y);
    float window=band(r.y-.56,.095,blur)*band(r.x+.32,.46,blur);
    float strip=band(r.x+.56,.061,blur)*smoothstep(-.6,.24,r.y);
    float rim=band(r.x-.77,.038,blur)*smoothstep(-.71,.22,r.y);
    float bench=band(r.y+.58,.037,blur);
    float slot=band(r.y+.15,.068,blur);
    float soft=beam(r,vec3(-.47,.66,.59),11.)+.55*beam(r,vec3(.77,.6,.32),22.);
    vec3 ambient=mix(vec3(.38,.37,.36),vec3(.78,.87,.98),sky);
    ambient*=1.-.62*slot-.27*band(r.x-.16,.054,blur);
    return ambient+vec3(.96,.98,1.)*(.57*window+.67*strip+.53*rim+.41*soft)
                  +vec3(.42,.385,.34)*bench;
  }
  void main(){
    machineHoles();
    vec3 n=normalize(vNormal);
    vec3 v=normalize(-vPosition);
    if(dot(n,v)<0.) n=-n;
    float incidence=clamp(dot(n,v),0.,1.);
    float rim=pow(1.-incidence,4.);
    vec3 refl=reflect(-v,n);
    float radius=length(vLocal.yz);
    float footprint=-vPosition.z*lens.w/max(.23,incidence);
    float polished=smoothstep(.25,.73,metal);
    float brushed=machined==2.||finish>=2.?1.:0.;
    float alloy=step(.43,metal);
    float noise=grain(floor(vLocal*2.8));
    float grit=noise*(1.-smoothstep(.32,2.6,footprint));
    float shade=occlusion(n);
    float light=max(0.,dot(n,normalize(vec3(-.52,.81,.62))));
    float fill=max(0.,dot(n,normalize(vec3(.88,.16,.54))));
    float base=.48+.42*light+.16*fill+.13*n.y;
    float rough=mix(.066,.016,polished);
    vec3 sky=studio(refl,polished);
    float fresnel=.075+.18*rim;
    vec3 diffuse=paint*base;
    vec3 coating=diffuse*(1.+rough*grit)+fresnel*sky;
    vec3 reflection=paint*(.28+.79*sky)*(.9+.25*light+.055*n.y);
    reflection+=vec3(.94,.96,1.)*(.13+.19*rim)*sky;
    vec3 c=mix(coating,reflection,polished*.89);
    c+=vec3(.006,.013,.019)*alloy;
    // Break up the mirror only when the machining pitch is resolved.
    // The small grain is locked to the part, including while turning.
    float feed=mix(vLocal.x,radius,step(2.,finish));
    float marks=(sin(feed*7.6)+.65*sin(feed*10.32))*(1.-smoothstep(.13,.52,footprint));
    float fine=(sin(feed*1.97+.5*sin(feed*2.61))+.5*sin(feed*3.12))*(1.-smoothstep(.61,2.1,footprint));
    c*=1.+brushed*(.043*marks+.019*fine)+(.054-.024*polished)*grit;
    if(machined==1.) {
      float inBank=1.-smoothstep(-.5,0.,abs(vLocal.x)-halfSpan);
      float bundle=.56+.4*smoothstep(.28,.97,radius/bore);
      float sheet=.63+.37*smoothstep(0.,.4,(halfSpan-abs(vLocal.x))/bore);
      c*=mix(1.,bundle*sheet,inBank);
      if(metal<.2) c*=.43+.47*smoothstep(-18.,1.,abs(vLocal.x)-halfSpan);
    }
    if(finish==3.) c*=.75+.27*smoothstep(35.,94.,radius)-.12*smoothstep(133.,146.,radius);
    // Inspection mark on the moving balls, only in the bearing close-up.
    if(dot(witness,witness)>.5){
      float line=abs(dot(normalize(vLocalNormal).yz,witness));
      c=mix(c,vec3(.025,.28,.47),.88*(1.-smoothstep(.07,.13,line)));
    }
    // A smooth shoulder protects highlights on turned steel and tube ends.
    vec3 over=max(c-.72,vec3(0.));
    c=min(c,vec3(.72))+.28*over/(over+.28);
    if(finish==1.){
      float pitch=8.*max(1.,screen.y/lens.y*.7);
      float h=(gl_FragCoord.x+gl_FragCoord.y)/pitch;
      float hatch=1.-smoothstep(.035,.17,abs(fract(h)-.5));
      c=mix(c,paint,.77)*(1.-.28*hatch);
      shade=mix(1.,shade,.49);
    }
    if(inscribed.z>0.){
      vec2 st=vec2(.5)+(vLocal.xy-inscribed.xy)*vec2(1.,2.)/inscribed.z;
      vec3 ink=texture2D(plaque,st).rgb;
      c=ink*(.89+.1*sky.y+.022*grit+.012*sin(st.y*512.));
    }
    c*=mix(vec3(.05,.075,.095),vec3(1.),shade);
    if(selected>0.)c=mix(c,vec3(.98,.66,.29),.16)+.048;
    if(selected<0.)c*=.62;
    gl_FragColor=vec4(clamp(c,0.,1.),1.);
  }`;

// Reuse the reduced depth map until either solid geometry or the camera
// moves. The transparent section film is never a light blocker.
export function equipmentSurface(renderer, { Program, RenderTarget, Texture }, holes) {
  const { gl } = renderer;
  const plaque = new Texture(gl);
  const drill = { holes: { value: holes }, drillScale: { value: 0 } };
  const field = renderer.isWebgl2 ? new RenderTarget(gl, { width: 1, height: 1, minFilter: gl.NEAREST }) : null;
  const depth = field && new Program(gl, { vertex, fragment: distance, uniforms: { ...drill }, cullFace: false });
  const program = new Program(gl, {
    vertex,
    fragment,
    cullFace: false,
    uniforms: {
      ...drill,
      paint: { value: [1, 1, 1] },
      metal: { value: 0 },
      finish: { value: 0 },
      machined: { value: 0 },
      bore: { value: 1 },
      halfSpan: { value: 1 },
      selected: { value: 0 },
      lens: { value: [0, 1, 1, 1] },
      screen: { value: [1, 1] },
      depthField: { value: field?.texture ?? holes },
      plaque: { value: plaque },
      inscribed: { value: [0, 0, 0] },
      witness: { value: [0, 0] },
    },
  });
  let valid = false;
  function render(scene, camera, scale, changed, dense) {
    // Bound the scratch space independently of projector resolution / phone DPR.
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight;
    const ratio = Math.min(1, 1050 / w, 680 / h, Math.sqrt(590000 / (w * h)));
    const use = field && !dense;
    if (use && (changed || !valid)) {
      field.setSize(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)));
      for (const m of scene.children) {
        if (m.fluid) {
          m.wasVisible = m.visible;
          m.visible = false;
        } else m.program = depth;
      }
      renderer.render({ scene, camera, target: field, sort: false });
      for (const m of scene.children) {
        if (m.fluid) m.visible = m.wasVisible;
        else m.program = program;
      }
    }
    valid = !!use;
    const cone = 2 / camera.projectionMatrix[5];
    program.uniforms.screen.value = [w, h];
    program.uniforms.lens.value = [use ? field.width : 0, use ? field.height : h, cone, cone / (h * scale)];
    renderer.render({ scene, camera });
  }
  function dispose() {
    program.remove();
    gl.deleteTexture(plaque.texture);
    if (field) {
      depth.remove();
      gl.deleteTexture(field.texture.texture);
      gl.deleteRenderbuffer(field.depthBuffer);
      gl.deleteFramebuffer(field.buffer);
    }
  }
  let inscription = '';
  function stamp(text) {
    const key = JSON.stringify(text);
    if (key !== inscription) {
      plaque.image = engrave(text);
      inscription = key;
    }
  }
  return { program, render, dispose, stamp };
}

function engrave([code, name, ...rows]) {
  const face = document.createElement('canvas');
  face.width = 1024;
  face.height = 512;
  const g = face.getContext('2d');
  const pen = (t, x, y, size, w) => {
    g.font = 'bold ' + size + 'px "Microsoft YaHei",Arial,sans-serif';
    g.fillText(t, x, y, w);
  };
  g.fillStyle = '#e3e7e7';
  g.fillRect(0, 0, 1024, 512);
  g.strokeStyle = g.fillStyle = '#1d3341';
  g.lineWidth = 4;
  g.strokeRect(63, 38, 898, 435);
  g.fillRect(63, 38, 898, 116);
  g.fillStyle = '#f3f5f4';
  pen(code, 84, 116, 60, 189);
  pen(name, 299, 111, 49, 398);
  pen('教学模型', 732, 113, 43, 204);
  rows.forEach((row, i) => {
    let y = 153 + 106 * i;
    g.strokeRect(63, y, 898, 107);
    [80, 281, 541, 742].forEach((x, j) => {
      g.fillStyle = j % 2 ? '#122330' : '#384d59';
      pen(row[j], x, y + 69, j % 2 ? 48 : 45, j % 2 ? 207 : 176);
    });
  });
  for (const x of [261, 516, 722]) g.fillRect(x, 155, 3, 318);
  return face;
}
