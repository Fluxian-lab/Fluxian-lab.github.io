// One bounded 2D effect layer, independent of the live page and ambient particle canvas.
// Full-viewport wind/sparks are not clipped to the propagation front.
const root=document.documentElement;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const mobile=matchMedia('(max-width: 720px)');
const layer=document.createElement('div');
layer.className='phase-shift-layer';
layer.setAttribute('aria-hidden','true');
layer.hidden=true;
const canvas=document.createElement('canvas');
layer.append(canvas);
const TAU=Math.PI*2;
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const wrap=v=>((v%1)+1)%1;
let ctx,contextTried=false,raf=0,deadline=0,generation=0,active=null;
let width=1,height=1,particles=[];
function init(){
  if(!contextTried){
    contextTried=true;
    try{ctx=canvas.getContext('2d',{alpha:true});}catch{ctx=null;}
  }
  return ctx;
}
function resize(){
  width=Math.max(1,innerWidth);height=Math.max(1,innerHeight);
  // At most 0.9M backing pixels, even on large high-DPI displays.
  const ratio=Math.min(mobile.matches?0.85:0.8,Math.sqrt(900000/(width*height)));
  canvas.width=Math.max(1,Math.round(width*ratio));
  canvas.height=Math.max(1,Math.round(height*ratio));
  ctx?.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
}
function seedParticles(){
  // Stratified starting positions cover all four quadrants, not just the black hole.
  const cols=mobile.matches?8:12,rows=mobile.matches?10:11;
  particles=Array.from({length:cols*rows},(_,i)=>({
    x:(i%cols+Math.random())/cols,
    y:(Math.floor(i/cols)+Math.random())/rows,
    depth:0.28+Math.random()*.72,
    angle:Math.random()*TAU,
    variant:i%4,
  }));
}
function finish(){
  generation++;
  cancelAnimationFrame(raf);raf=0;
  clearTimeout(deadline);deadline=0;
  layer.hidden=true;layer.remove();layer.style.removeProperty('opacity');
  active=null;
  delete root.dataset.phaseActive;
  root.style.removeProperty('--glacier-lift');
  root.style.removeProperty('--glacier-veil');
  delete window.__fluxianPhaseField;
  document.querySelector('.gravity-background')?.style.removeProperty('--phase-energy');
}
function canAnimate(){
  return !motion.matches&&!document.hidden&&root.dataset.motion!=='off'&&root.dataset.gravity!=='off'&&
    root.dataset.gravitySuspended!=='true'&&Boolean(document.body?.dataset.siteGravity)&&
    Boolean(document.querySelector('.gravity-background'));
}
function origin(){
  const r=document.querySelector('.event-horizon')?.getBoundingClientRect();
  if(r&&r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight)
    return [clamp((r.x+r.width/2)/Math.max(1,innerWidth)),1-clamp((r.y+r.height/2)/Math.max(1,innerHeight))];
  return [.5,.5];
}
function advance(now,s){
  const t=clamp((now-s.start)/s.duration);
  // Complete the sweep before the fade, so distant corners receive the same event.
  const u=clamp(t/.8),eased=u*u*(3-2*u);
  s.progress=s.from+(s.to-s.from)*eased;
  const attack=clamp(t/.09),decay=1-clamp((t-.76)/.24);
  s.energy=clamp((s.initialEnergy+(1-s.initialEnergy)*attack)*decay);
  s.elapsed=s.timeOffset+Math.max(0,now-s.start)/1000;
  s.aspect=width/height;
  s.radius=Math.max(...[[0,0],[0,1],[1,0],[1,1]].map(([x,y])=>Math.hypot((x-s.center[0])*s.aspect,y-s.center[1])))+.16;
  // Subtle temporary illumination; no opaque wash or text recoloring.
  document.querySelector('.gravity-background')?.style.setProperty('--phase-energy',String(s.cold?0:s.energy*.38));
  if(s.cold){
    // Finish the palette lift before the final particle tail, never add white light.
    const lift=clamp(t/.86);
    const smooth=lift*lift*(3-2*lift);
    root.style.setProperty('--glacier-lift',String(smooth*100)+'%');
    root.style.setProperty('--glacier-veil',String(.18+.82*smooth));
  }
  return t;
}
function fallback(s){
  layer.dataset.phaseMode='fallback';canvas.hidden=true;
  layer.style.setProperty('--phase-x',s.center[0]*100+'%');
  layer.style.setProperty('--phase-y',(1-s.center[1])*100+'%');
  layer.style.setProperty('--phase-color',s.cold?'rgba(65,103,136,.28)':'rgba(205,159,91,.38)');
  layer.style.setProperty('--phase-width',Math.max(32,height*.075)+'px');
  paintFallback(s);
}
function paintFallback(s){
  layer.style.setProperty('--phase-radius',Math.max(0,s.radius*s.progress*height)+'px');
  layer.style.setProperty('--phase-sweep',String(s.progress*140-20)+'%');
  layer.style.setProperty('--phase-wind',s.cold?'rgba(62,98,130,.07)':'transparent');
  layer.style.opacity=String(s.energy);
}
function drawFront(s,cx,cy,r){
  if(r<3)return;
  // Only thin, broken travelling arcs. No broad luminous disc, blur or full-screen fog.
  ctx.strokeStyle=s.cold?'#52748e':'#cfa76b';
  ctx.lineWidth=s.cold?1.8:1.6;
  ctx.globalAlpha=s.energy*.38;
  const segments=18,step=TAU/segments;
  ctx.beginPath();
  for(let i=0;i<segments;i++){
    const a=i*step+s.elapsed*.52;
    const rr=r+Math.sin(a*5+s.elapsed*5)*Math.min(12,r*.07);
    const b=a+step*.58;
    const x=cx+Math.cos(a)*rr,y=cy+Math.sin(a)*rr;
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(cx+Math.cos(a+step*.29)*(rr+5),cy+Math.sin(a+step*.29)*(rr+5),cx+Math.cos(b)*rr,cy+Math.sin(b)*rr);
  }
  ctx.stroke();
}
function draw(s){
  if(!ctx)throw Error('No phase canvas');
  ctx.clearRect(0,0,width,height);
  ctx.lineCap='round';ctx.lineJoin='round';
  const cx=s.center[0]*width,cy=(1-s.center[1])*height,r=s.radius*s.progress*height;
  drawFront(s,cx,cy,r);
  if(s.cold){
    // A lateral blizzard crosses the entire viewport, including on pale Glacier.
    // Dark steel-blue streaks remain visible against light backgrounds.
    for(const p of particles){
      const d=p.depth,t=s.elapsed;
      const x=wrap(p.x-t*(.42+.48*d))*width;
      const y=wrap(p.y+t*(.065+.16*d)+Math.sin(t*3+p.angle)*.012)*height;
      const dist=Math.hypot(x-cx,y-cy);
      const edge=Math.exp(-Math.abs(dist-r)/Math.max(50,height*.16));
      const opacity=s.energy*(.32+.24*d+.18*edge);
      const length=(4+16*d)*Math.min(1.2,Math.max(.75,width/900));
      ctx.globalAlpha=opacity;
      ctx.strokeStyle=p.variant===0?'#819cb2':'#466782';
      ctx.lineWidth=.75+1.3*d;
      ctx.beginPath();ctx.moveTo(x+length,y-length*.27);ctx.lineTo(x,y);ctx.stroke();
      const size=1.3+2.8*d;
      ctx.fillStyle=p.variant===1?'#9fb7c9':'#587c98';
      ctx.globalAlpha=s.energy*(.38+.30*d);
      ctx.beginPath();ctx.moveTo(x-size,y);ctx.lineTo(x,y-size*.7);ctx.lineTo(x+size*.68,y+.35*size);ctx.lineTo(x,y+size*.75);ctx.closePath();ctx.fill();
    }
  }else{
    // Small gold sparks and short curved trails, instead of dense red flame/fog.
    for(const p of particles){
      const d=p.depth,t=s.elapsed;
      const a=p.angle+t*(.55+.45*d);
      const baseDist=Math.hypot((p.x-.5)*width,(p.y-.5)*height);
      const spread=Math.max(4,r+(p.x-.5)*Math.min(height*.52,r*.6));
      const xr=cx+Math.cos(a)*spread,yr=cy+Math.sin(a)*spread;
      // A handful of free embers remain distributed away from the radial front.
      const free=p.variant===0;
      const x=free?wrap(p.x+t*.16*d)*width:xr;
      const y=free?wrap(p.y-t*.27*d)*height:yr;
      if(x<-24||x>width+24||y<-24||y>height+24)continue;
      const length=3+d*12+Math.min(4,baseDist/150);
      ctx.globalAlpha=s.energy*(.25+.45*d);
      ctx.strokeStyle=p.variant===1?'#f9dba5':'#c89b52';
      ctx.lineWidth=.8+d*1.15;
      ctx.beginPath();
      ctx.moveTo(x-Math.cos(a)*length,y-Math.sin(a)*length+3);
      ctx.quadraticCurveTo(x-Math.cos(a)*length*.3,y-Math.sin(a)*length*.5,x,y);
      ctx.stroke();
      ctx.fillStyle='#ffe5b0';ctx.fillRect(x,y,1+d*1.8,1+d*1.8);
    }
  }
  ctx.globalAlpha=1;
}
function frame(now,ticket){
  if(ticket!==generation)return;
  if(!active||!canAnimate()||(root.dataset.theme==='dark'?'dark':'light')!==active.target){finish();return;}
  const s=active,t=advance(now,s);
  if(t>=1){finish();return;}
  try{
    if(layer.dataset.phaseMode==='canvas')draw(s);else paintFallback(s);
  }catch{fallback(s);}
  raf=requestAnimationFrame(time=>frame(time,ticket));
}
function start(target){
  if(!canAnimate()||!['dark','light'].includes(target)){finish();return;}
  if(active?.target===target)return;
  const cold=target==='light'?1:0,now=performance.now(),previous=active;
  const reverse=Boolean(previous&&previous.target!==target);
  if(reverse)advance(now,previous);
  const from=reverse?previous.progress:0,to=reverse?(previous.to===1?0:1):1;
  const center=reverse?previous.center:origin(),insideDark=reverse?previous.insideDark:!cold;
  const duration=mobile.matches?550:700;
  const effectiveDuration=reverse?Math.max(160,duration*Math.abs(to-from)):duration;
  const initialEnergy=reverse?previous.energy:0,timeOffset=reverse?previous.elapsed:0;
  finish();
  if(!reverse)seedParticles();
  init();resize();
  active={target,start:now,duration:effectiveDuration,center,cold,from,to,progress:from,insideDark,energy:initialEnergy,initialEnergy,timeOffset,elapsed:timeOffset,aspect:1,radius:0};
  window.__fluxianPhaseField=active;root.dataset.phaseActive=target;
  advance(now,active);
  document.body.insertBefore(layer,document.querySelector('.gravity-background')?.nextSibling??document.body.firstChild);
  layer.hidden=false;
  if(ctx){canvas.hidden=false;layer.dataset.phaseMode='canvas';draw(active);}
  else fallback(active);
  const ticket=generation;
  deadline=setTimeout(()=>{if(ticket===generation)finish();},effectiveDuration+200);
  raf=requestAnimationFrame(time=>frame(time,ticket));
}
window.addEventListener('fluxian:phase-shift',e=>{try{start(e.detail);}catch{finish();}});
window.addEventListener('fluxian:phase-cancel',finish);
window.addEventListener('fluxian:gravity-visibility',()=>{if(active&&!canAnimate())finish();});
document.addEventListener('astro:before-swap',finish);
document.addEventListener('visibilitychange',()=>{if(document.hidden)finish();});
motion.addEventListener('change',()=>{if(motion.matches)finish();});
window.addEventListener('resize',()=>{if(active)finish();},{passive:true});
window.addEventListener('pagehide',finish);
