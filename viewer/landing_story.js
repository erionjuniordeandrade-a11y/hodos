// Landing story controller: reads scroll, the pointer and the index list, and draws one frame.
import {ACTS,INSULA_BUNDLES,settlePosition,storyFrame,storyPosition,clamp01} from './landing_story_state.js';
import {createFibreRenderer,loadFibres} from './landing_fibres.js';

const story=document.querySelector('[data-story]');
const canvas=document.getElementById('storyCanvas');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const tallQuery=matchMedia('(max-width: 760px)');
// The header floats over the story and becomes a solid bar once there is text to pass over.
const reading=document.querySelector('.reading');
if(reading){
  const under=new Set(),bar=new IntersectionObserver(entries=>{
    for(const e of entries)under[e.isIntersecting?'add':'delete'](e.target);
    document.body.classList.toggle('is-reading',under.size>0);
  },{rootMargin:'0px 0px -94% 0px'});
  for(const el of [document.querySelector('.index-head'),document.querySelector('.tract-index'),reading,document.querySelector('footer.source-footer')])if(el)bar.observe(el);
}
if(story&&canvas)start().catch(error=>{console.error(error);story.classList.remove('is-live');story.dataset.storyState='still';});

async function start(){
  const saveData=Boolean(navigator.connection?.saveData);
  if(saveData||typeof DecompressionStream!=='function'){story.dataset.storyState='still';return;}
  const lite=tallQuery.matches||(navigator.hardwareConcurrency||8)<4;
  const acts=ACTS.map(name=>story.querySelector(`[data-act="${name}"]`));
  const list=document.getElementById('tractIndex'),rows=[...list.children];
  const rowByBundle=new Map(rows.flatMap(li=>li.dataset.bundles.split(' ').map(id=>[id,li])));
  const data=await loadFibres('./media/landing/',lite);
  const fibres=createFibreRenderer(canvas,data,id=>rowByBundle.get(id),{lite});
  if(!fibres){story.dataset.storyState='still';return;}
  const ids=data.bundles.map(b=>b.id),insula=new Set(INSULA_BUNDLES);
  const eased=new Map(ids.map(id=>[id,{emph:1,home:0}]));
  const labels=[...story.querySelectorAll('[data-leader]')].map(el=>({el,line:story.querySelector(`[data-line="${el.dataset.leader}"]`),
    point:fibres.anchor(el.dataset.leader,el.dataset.at.split(',').map(Number)),wide:el.dataset.wide.split(',').map(Number),tall:el.dataset.tall.split(',').map(Number)}));
  const keys=[...story.querySelectorAll('[data-axis]')],tissue=story.querySelector('.tissue-photo');
  let boxes=[],active=null,axisPick=-1,turn=0,tilt=0,drag=null,grow=reduced.matches?1:0,sway=0,visible=true,dirty=true,frame=0,then=0,axis=[0,0,0];

  function measure(){
    const w=canvas.parentElement.clientWidth,h=canvas.parentElement.clientHeight;
    fibres.resize(w,h,Math.min(devicePixelRatio||1,lite?2:1.75));
    boxes=acts.map(a=>{const r=a.getBoundingClientRect();return {top:r.top+scrollY,height:r.height};});
    for(const l of labels)l.right=w-8;
    rowsChanged();
  }
  function rowsChanged(){
    const frameBox=list.closest('.act-pin').getBoundingClientRect();
    for(const li of rows){
      const run=li.querySelector('.run').getBoundingClientRect(),x=run.left-frameBox.left,y=run.top-frameBox.top+run.height/2;
      for(const id of li.dataset.bundles.split(' '))fibres.setRow(id,x,y,run.height*.74,run.width/fibres.longest);
    }
    dirty=true;
  }
  const approach=(from,to,dt,speed)=>reduced.matches||Math.abs(to-from)<.002?to:from+(to-from)*(1-Math.exp(-dt*speed));

  function tick(now){
    frame=0;if(!visible)return;
    const dt=Math.min(.05,(now-then)/1000||.016);then=now;
    let at=storyPosition(boxes,scrollY,innerHeight);if(reduced.matches)at=settlePosition(at);
    const f=storyFrame(at,tallQuery.matches),name=ACTS[at.act];
    let moving=false;
    if(grow<1){grow=Math.min(1,grow+dt/2.1);moving=true;}
    // The specimen breathes only on the opening screen, and stops for good once the reader takes hold of it.
    const idle=at.act===0&&!drag&&!turn&&!reduced.matches;
    if(idle&&scrollY<innerHeight){sway+=dt;moving=true;}
    f.az+=turn+Math.sin(sway*.22)*13*(at.act===0?1-at.move:0);f.el+=tilt;
    if(!drag&&at.act!==0&&(turn||tilt)){turn=approach(turn,0,dt,5);tilt=approach(tilt,0,dt,5);moving=true;}
    const axisNow=axisPick>=0&&at.act===1?axisPick:f.axis;
    axis=axis.map((v,i)=>{const n=approach(v,i===axisNow?1:0,dt,7);if(n!==(i===axisNow?1:0))moving=true;return n;});
    keys.forEach((k,i)=>k.setAttribute('aria-pressed',String(i===axisNow)));
    let dimmed=axis.some(v=>v>0);
    const laid=f.unspool>.97;
    for(const id of ids){
      const s=eased.get(id),mine=active&&laid&&rowByBundle.get(id)===active;
      const scene=1-Math.max(f.insula*(insula.has(id)?0:1),f.tissue*(id==='IFOF_L'?0:1));
      const emph=active&&laid?(mine?1:.12):1,home=mine?1:0;
      s.emph=approach(s.emph,emph,dt,9);s.home=approach(s.home,home,dt,4.2);
      if(s.emph!==emph||s.home!==home)moving=true;
      const e=Math.min(scene,s.emph);if(e<.97)dimmed=true;fibres.setState(id,e,s.home*s.home*(3-2*s.home));
    }
    story.dataset.storyAct=name;story.classList.toggle('is-laid',laid);
    story.classList.toggle('is-choosing',Boolean(active&&laid));
    story.style.setProperty('--laid',clamp01((f.unspool-.42)/.4).toFixed(3));
    fibres.draw({...f,grow,dimmed,axisWeights:axis,isolate:Math.max(f.insula,f.tissue,active&&laid?1:0)});
    tissue.style.opacity=String(clamp01((f.tissue-.45)/.5));
    const show=clamp01((f.insula-.82)/.18);
    for(const l of labels){
      const [x,y]=fibres.project(l.point),off=(tallQuery.matches?l.tall:l.wide),X=Math.max(8,Math.min(l.right-l.el.offsetWidth,x+off[0])),Y=y+off[1];
      l.el.style.transform=`translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`;l.el.style.opacity=String(show);l.el.style.visibility=show?'visible':'hidden';
      l.line.setAttribute('d',`M${x.toFixed(1)} ${y.toFixed(1)}L${X.toFixed(1)} ${Y.toFixed(1)}`);l.line.style.opacity=String(show);
    }
    if(!story.classList.contains('is-live')){story.classList.add('is-live');story.dataset.storyState='live';}
    if(moving||dirty){dirty=false;request();}
  }
  function request(){if(!frame&&visible)frame=requestAnimationFrame(tick);}
  const wake=()=>{dirty=true;request();};

  // Turn the brain on the opening screen. Vertical swipes still scroll the page.
  const hero=acts[0];
  hero.addEventListener('pointerdown',e=>{if(e.target.closest('a,button,input,[popover]')||e.button)return;drag={x:e.clientX,y:e.clientY,turn,tilt};hero.setPointerCapture(e.pointerId);hero.classList.add('is-turning');});
  hero.addEventListener('pointermove',e=>{if(!drag)return;turn=drag.turn-(e.clientX-drag.x)*.32;tilt=Math.max(-40,Math.min(60,drag.tilt+(e.clientY-drag.y)*.25));wake();});
  for(const end of ['pointerup','pointercancel'])hero.addEventListener(end,()=>{drag=null;hero.classList.remove('is-turning');});

  let timer=0;
  const choose=(li,wait)=>{clearTimeout(timer);timer=setTimeout(()=>{active=li;rows.forEach(r=>r.classList.toggle('is-active',r===li));wake();},wait);};
  for(const li of rows){
    li.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')choose(li,90);});
    li.addEventListener('focusin',()=>choose(li,0));
  }
  list.addEventListener('pointerleave',()=>choose(null,120));
  list.addEventListener('focusout',e=>{if(!list.contains(e.relatedTarget))choose(null,0);});
  keys.forEach((k,i)=>k.addEventListener('click',()=>{axisPick=axisPick===i?-1:i;wake();}));

  const sorts=[...story.querySelectorAll('[data-sort]')];
  for(const button of sorts)button.addEventListener('click',()=>{
    if(button.getAttribute('aria-pressed')==='true')return;
    sorts.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    const from=new Map(rows.map(li=>[li,li.getBoundingClientRect()]));
    const order=[...rows].sort((a,b)=>button.dataset.sort==='length'?b.dataset.mm-a.dataset.mm:a.dataset.family-b.dataset.family||b.dataset.mm-a.dataset.mm);
    list.append(...order);
    const to=new Map(rows.map(li=>[li,li.getBoundingClientRect()])),t0=performance.now(),box=list.closest('.act-pin').getBoundingClientRect();
    if(reduced.matches){rowsChanged();wake();return;}
    // Labels and fibres travel together: one clock sets both.
    const step=now=>{
      const raw=clamp01((now-t0)/760),t=1-(1-raw)**4;
      for(const li of rows){
        const a=from.get(li),b=to.get(li),dx=(a.left-b.left)*(1-t),dy=(a.top-b.top)*(1-t);
        li.style.transform=raw<1?`translate(${dx}px,${dy}px)`:'';
        const run=li.querySelector('.run'),x=b.left+run.offsetLeft+dx-box.left,y=b.top+run.offsetTop+run.offsetHeight/2+dy-box.top;
        for(const id of li.dataset.bundles.split(' '))fibres.setRow(id,x,y,run.offsetHeight*.74,run.offsetWidth/fibres.longest);
      }
      wake();if(raw<1)requestAnimationFrame(step);else rowsChanged();
    };
    requestAnimationFrame(step);
  });

  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();visible=false;story.classList.remove('is-live');story.dataset.storyState='still';});
  new IntersectionObserver(entries=>{visible=entries.at(-1).isIntersecting;wake();}).observe(story);
  addEventListener('scroll',wake,{passive:true});
  new ResizeObserver(()=>{measure();wake();}).observe(story);
  reduced.addEventListener('change',wake);
  await document.fonts?.ready;
  measure();request();
}
