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
