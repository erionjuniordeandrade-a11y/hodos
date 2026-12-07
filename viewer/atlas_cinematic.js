/** Cinematic view decisions shared by atlas_app.js and atlas_scene.js. In Cinematic view the Peel
 * owns the cortex and the fibre traces are hidden under the Lit streamlines, so nothing else may
 * move the Layers surface level and no fibre animation runs. Pure: no DOM, no three. */
export const SURFACE_OWNERS=Object.freeze(['layers','peel']);
/** Who owns the cortical surface level: the Layers slider, or the Peel while Cinematic view is on. */
export const surfaceOwner=cinematic=>cinematic?'peel':'layers';
/** The Layers level (0..100) a reveal sets when a pathway or deep structure is picked, or null to
 * leave the level alone. A defined cortex (>= 60) opens to 15 so the interior shows. */
export function revealedSurfaceLevel({level,cinematic=false}){
  if(surfaceOwner(cinematic)==='peel')return null;
  return level>=60?15:null;
}
/** Whether the fibre-path animation advances this frame. Only the Study profile animates, never
 * under prefers-reduced-motion, in a hidden tab, or while Cinematic view hides the traces. */
export function fibreMotion({playing,profile,reducedMotion=false,hidden=false,cinematic=false}){
  return !!playing&&profile==='teaching'&&!reducedMotion&&!hidden&&!cinematic;
}
/** The Peel slider's start value (the default in atlas.html). Plain /atlas, view=cinematic, a relight after a lesson and the Views
 * menu all start there, and a reload of the atlas own URL (which carries cam=) looks like the first visit. */
export const BOOT_PEEL=85;
/** State of the "Animate fibre paths" button: enabled only where animation can run, with the reason when it cannot. */
export function fibreControl({profile,reducedMotion=false,cinematic=false}){
  if(profile!=='teaching')return {enabled:false,reason:'Present mode shows static reference anatomy.'};
  if(reducedMotion)return {enabled:false,reason:'Reduced motion keeps fibre paths static.'};
  if(cinematic)return {enabled:false,reason:'Cinematic view draws static streamlines. Turn Cinematic view off in the Views menu to animate fibre paths.'};
  return {enabled:true,reason:''};
}
/** Whether Explore shows the lit default now. A lesson or a Klingler step owns the scene while it lasts; only the learner's own
 * opt-out (Views menu off, a slice, view=layers or a layered link) keeps Explore layered once the scene is handed back. */
export const exploreWantsLit=({optedOut=false,inLesson=false,dissecting=false}={})=>!optedOut&&!inLesson&&!dissecting;

/** Cortex look in Cinematic view: one of three modes and one slider whose meaning follows the mode.
 * Peel dissolves the cortex with a noisy sweep (the slider is the peel percent), Glass keeps a translucent whole cortex over
 * the fibres (the slider is the cortex opacity percent), Solid draws the opaque cortex and has no slider. */
export const CORTEX_MODES=Object.freeze(['peel','glass','solid']);
export const GLASS_RANGE=Object.freeze({min:4,max:70});
export const BOOT_GLASS=22;
export const INITIAL_CORTEX=Object.freeze({mode:'peel',peel:BOOT_PEEL,glass:BOOT_GLASS,open:false});
const level=(value,min,max)=>{const n=Math.round(Number(value));return Number.isFinite(n)?Math.min(max,Math.max(min,n)):null;};
/** The one transition function. Events: {type:'mode',mode}, {type:'level',value} (moves the current mode's level; Solid has none),
 * {type:'toggle'} (the phone width disclosure), {type:'load',state:{mode,glass}} (a link or history entry; the Peel percent and the disclosure are kept). Anything else returns the same state. */
export function cortexTransition(state,event){
  switch(event?.type){
    case 'mode':return CORTEX_MODES.includes(event.mode)&&event.mode!==state.mode?{...state,mode:event.mode}:state;
    case 'level':{
      if(state.mode==='solid')return state;
      const range=state.mode==='glass'?GLASS_RANGE:{min:0,max:100},next=level(event.value,range.min,range.max);
      return next===null||next===state[state.mode]?state:{...state,[state.mode]:next};}
    case 'toggle':return {...state,open:!state.open};
    case 'load':return event.state?{...state,mode:CORTEX_MODES.includes(event.state.mode)?event.state.mode:state.mode,glass:level(event.state.glass,GLASS_RANGE.min,GLASS_RANGE.max)??state.glass}:state;
    default:return state;
  }
}
/** What the scene draws for a state: the Peel amount, the ghost cortex opacity (0..1) and the slider description. */
export function cortexLook(state){
  const {mode}=state;
  if(mode==='glass')return {peel:100,ghost:state.glass/100,slider:{enabled:true,label:'Opacity',min:GLASS_RANGE.min,max:GLASS_RANGE.max,value:state.glass,text:`${state.glass}%`,hint:'Sets how opaque the translucent cortex is. The fibres stay visible through it.'}};
  if(mode==='solid')return {peel:0,ghost:0,slider:{enabled:false,label:'Opacity',min:0,max:100,value:100,text:'100%',hint:'The cortex is opaque. Choose Peel or Glass to see the pathways beneath it.'}};
  return {peel:state.peel,ghost:0,slider:{enabled:true,label:'Peel',min:0,max:100,value:state.peel,text:`${state.peel}%`,hint:'Dissolves the cortical surface to show the pathways beneath it.'}};
}
/** The collapsed phone button's text. */
export const cortexSummary=state=>state.mode==='peel'?`Peel ${state.peel}%`:state.mode==='glass'?`Glass ${state.glass}%`:'Solid';
