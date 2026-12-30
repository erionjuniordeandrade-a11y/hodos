// Live specimen for tract sheets and lesson pages: the named tracts inside a faint group brain.
// Drag turns it; one button pulls the fibres straight, left over right, at their sampled length.
// States: data-stage-state loading -> live | still; data-form brain | straight.
import {createFibreRenderer,loadTracts} from './landing_fibres.js';

export const VIEWS=Object.freeze({'Left lateral view':[14,8],'Left medial view':[166,8],'Anterior view':[72,10],'Posterior view':[-72,14],'Superior view':[30,58]});
/** Small structures are brought closer: size and centre follow the box around the named bundles. */
export function framing(boxes){
  const lo=[0,1,2].map(a=>Math.min(...boxes.map(b=>b[0][a]))),hi=[0,1,2].map(a=>Math.max(...boxes.map(b=>b[1][a])));
  const extent=Math.max(...hi.map((v,a)=>v-lo[a])),size=Math.min(2.5,Math.max(1,178/(extent*1.55))),t=Math.min(1,(size-1)*1.4);
  return {size,centre:[0,-19,6].map((v,a)=>v+((lo[a]+hi[a])/2-v)*t)};
}
export const lengthLabel=(id,[median,p5,p95])=>`${id.endsWith('_L')?'Left':id.endsWith('_R')?'Right':'Midline'}, median ${Math.round(median)} mm, ${Math.round(p5)} to ${Math.round(p95)} mm (5th to 95th percentile)`;

const stage=globalThis.document?.querySelector('[data-tract-stage]');
if(stage)start(stage).catch(error=>{console.error(error);stage.dataset.stageState='still';});

async function start(stage){
  if(navigator.connection?.saveData||typeof DecompressionStream!=='function'){stage.dataset.stageState='still';return;}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),narrow=matchMedia('(max-width: 760px)');
  const canvas=stage.querySelector('canvas'),toggle=stage.querySelector('[data-straighten]'),lengths=stage.querySelector('.stage-lengths');
  const data=await loadTracts('/media/fibres/',stage.dataset.tracts.split(' '));
  const fibres=createFibreRenderer(canvas,data,id=>id);
  if(!fibres){stage.dataset.stageState='still';return;}
  const ids=data.bundles.map(b=>b.id),named=ids.filter(id=>!id.startsWith('~'));
  const family=new Set(named),{size,centre}=framing(named.map(id=>fibres.bounds(id)));
  const [az,el]=VIEWS[stage.dataset.view]||VIEWS['Left lateral view'];
  for(const id of ids)fibres.setState(id,!family.has(id)?0:1,family.has(id)?0:1);
  const shown=named.slice(0,8);
  lengths.replaceChildren(...shown.map(id=>{const li=document.createElement('li');li.textContent=(stage.dataset.tracts.includes(' ')?id.replace(/_[LR]$/,'').replace(/_/g,' ')+' ':'')+lengthLabel(id,data.stats[id]);return li;}));
  let turn=0,tilt=0,drag=null,sway=0,grow=reduced.matches?1:0,form=0,goal=0,ghost=0,visible=true,frame=0,then=0,w=1,h=1;
  function measure(){
    w=stage.clientWidth;h=stage.clientHeight;fibres.resize(w,h,Math.min(devicePixelRatio||1,2));
    const left=narrow.matches?16:w*.40,width=(narrow.matches?w-32:w*.56),top=h*(narrow.matches?.14:.17),step=Math.min(h*(narrow.matches?.42:.62)/shown.length,150);
    const scale=width/Math.max(...shown.map(id=>data.stats[id][2]*1.18));
    named.forEach((id,i)=>{const row=Math.min(i,shown.length-1);fibres.setRow(id,left,top+step*row+26+(step-34)/2,step-34,scale);});
    [...lengths.children].forEach((li,i)=>{li.style.left=left+'px';li.style.top=(top+step*i)+'px';});
  }
  function tick(now){
    frame=0;if(!visible)return;
    const dt=Math.min(.05,(now-then)/1000||.016);then=now;let moving=false;
    if(grow<1){grow=Math.min(1,grow+dt/1.6);moving=true;}
    if(form!==goal){form=reduced.matches?goal:goal>form?Math.min(goal,form+dt/1.7):Math.max(goal,form-dt/1.2);moving=true;}
    if(!drag&&!turn&&!goal&&!reduced.matches){sway+=dt;moving=true;}
    // The surrounding brain steps back while the lengths are being read.
    if(form!==ghost){ghost=form;for(const id of ids)if(!family.has(id))fibres.setState(id,-.8*form,1);}
    lengths.style.opacity=String(Math.max(0,(form-.7)/.3));
    fibres.draw({az:az+turn+Math.sin(sway*.24)*16,el:el+tilt,size:size*(narrow.matches?1.05:1.02),centre,x:narrow.matches?0:.36,y:narrow.matches?.5:.06,
      bg:[10,14,17],ink:0,unspool:form,grow,dimmed:true,axisWeights:[0,0,0],isolate:1});
    if(stage.dataset.stageState!=='live'){stage.dataset.stageState='live';toggle.hidden=false;}
    if(moving)request();
  }
  const request=()=>{if(!frame&&visible)frame=requestAnimationFrame(tick);};
  canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,turn,tilt};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!drag)return;turn=drag.turn-(e.clientX-drag.x)*.32||.001;tilt=Math.max(-60,Math.min(70,drag.tilt+(e.clientY-drag.y)*.25));request();});
  for(const end of ['pointerup','pointercancel'])canvas.addEventListener(end,()=>{drag=null;});
  toggle.addEventListener('click',()=>{goal=goal?0:1;stage.dataset.form=goal?'straight':'brain';toggle.textContent=goal?'Back into the brain':'Pull it straight';toggle.setAttribute('aria-pressed',String(Boolean(goal)));lengths.setAttribute('aria-hidden',String(!goal));request();});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();visible=false;stage.dataset.stageState='still';});
  new IntersectionObserver(es=>{visible=es.at(-1).isIntersecting;request();}).observe(stage);
  new ResizeObserver(()=>{measure();request();}).observe(stage);
  reduced.addEventListener('change',request);
  measure();request();
}
