// Pure state for the landing story: scroll position in, one complete frame description out.
// No DOM and no WebGL here, so node tests read the same numbers the renderer draws.
export const ACTS=Object.freeze(['hero','colour','insula','tissue','index']);
export const INSULA_BUNDLES=Object.freeze(['AF_L','SLF3_L','IFOF_L','UF_L','CST_L']);

export const clamp01=v=>Math.min(1,Math.max(0,v));
export const ease=v=>{v=clamp01(v);return v*v*(3-2*v);};
const mix=(a,b,t)=>a+(b-a)*t;

/** acts: [{top,height}] in document px, one per ACTS entry. A pinned act holds from its top until
 * its end minus one viewport; the space between two holds is the move from one to the next. */
export function storyPosition(acts,scrollY,viewport){
  const holds=acts.map(a=>[a.top,Math.max(a.top,a.top+a.height-viewport)]);
  if(scrollY<=holds[0][0])return {act:0,move:0,hold:0};
  for(let i=0;i<holds.length;i++){
    const [from,to]=holds[i];
    if(scrollY<=to)return {act:i,move:0,hold:to>from?clamp01((scrollY-from)/(to-from)):0};
    const next=holds[i+1];
    if(next&&scrollY<next[0])return {act:i,move:clamp01((scrollY-to)/(next[0]-to)),hold:1};
  }
  return {act:holds.length-1,move:0,hold:1};
}

/** Reduced motion keeps every scene but removes the travel: the nearest act, fully arrived. */
export const settlePosition=p=>p.move>=.5&&p.act<ACTS.length-1
  ?{act:p.act+1,move:0,hold:p.act+1===ACTS.length-1?1:0}
  :{act:p.act,move:0,hold:p.act===ACTS.length-1?1:p.hold};

const DARK=[10,14,17],BLACK=[0,0,0],FILM=[228,230,227];
// az 0 is the left lateral view with anterior at image left; positive turns the face to the reader.
// size is the front-to-back length of the brain as a share of the fitted stage; x and y are its centre (-1..1).
const WIDE={
  hero:{az:33,el:15,size:.96,x:.2,y:.1,bg:DARK,ink:0},
  colour:{az:52,el:44,size:.96,x:.3,y:0,bg:DARK,ink:0},
  insula:{az:10,el:6,size:1,x:.35,y:-.02,bg:DARK,ink:0},
  tissue:{az:0,el:0,size:.74,x:-.5,y:.2,bg:BLACK,ink:0},
  index:{az:-22,el:20,size:.98,x:0,y:-.06,bg:FILM,ink:1},
};
const TALL={
  hero:{az:33,el:15,size:1.22,x:.12,y:.32,bg:DARK,ink:0},
  colour:{az:52,el:44,size:1,x:0,y:.3,bg:DARK,ink:0},
  insula:{az:10,el:6,size:.94,x:0,y:.32,bg:DARK,ink:0},
  tissue:{az:0,el:0,size:.82,x:0,y:.6,bg:BLACK,ink:0},
  index:{az:-22,el:20,size:.96,x:0,y:-.08,bg:FILM,ink:1},
};

/** One frame. unspool 0 is the brain, 1 is the index; isolate and tissue fade the other bundles;
 * axis is the direction being pointed out (0 red, 1 green, 2 blue, -1 none). */
export function storyFrame({act,move,hold},tall=false){
  const poses=tall?TALL:WIDE,a=poses[ACTS[act]],b=poses[ACTS[Math.min(act+1,ACTS.length-1)]],t=ease(move);
  const share=name=>{const i=ACTS.indexOf(name);return i===act?1-t:i===act+1?t:0;};
  const index=ACTS.length-1;
  return {
    az:mix(a.az,b.az,t),el:mix(a.el,b.el,t),size:mix(a.size,b.size,t),x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),
    bg:a.bg.map((v,i)=>mix(v,b.bg[i],t)),ink:mix(a.ink,b.ink,t),
    axis:act===1&&move<.35?Math.min(2,Math.floor(hold*3)):-1,
    insula:share('insula'),tissue:share('tissue'),
    unspool:act===index?clamp01(hold/.72):0,
  };
}
