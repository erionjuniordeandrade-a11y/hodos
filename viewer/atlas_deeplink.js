// Pure URL grammar for atlas scene links. No DOM or Three.js.
import {SLICE_AXES} from './atlas_slice.js';
import {CORTEX_MODES,GLASS_RANGE,INITIAL_CORTEX} from './atlas_cinematic.js';

// Slice drawing field in MNI millimetres, ordered x, y, z.
export const SLICE_FIELD=[[-76,76],[-112,78],[-74,86]];
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const decimal=value=>typeof value==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)?Number(value):value;
const sliceMm=(axis,value)=>clamp(Math.round(value),...SLICE_FIELD[SLICE_AXES[axis].normal])||0;
// Number() drops trailing zeros and `|| 0` turns -0 into 0, so the URL stays short and never shows "-0".
const num=(v,step)=>String(Number((Math.round(v/step)*step).toFixed(step<.01?3:1))||0);
/** Selected bundle ids in pick order (= tint order), or null when none. */
export function tractsToSearchValue(ids){return Array.isArray(ids)&&ids.length?ids.join(','):null;}
/** Keep only catalogue ids, deduped, in URL order, capped. Anything else is dropped silently. */
export function tractsFromSearch(value,knownIds,max){
  if(typeof value!=='string')return [];const known=new Set(knownIds),out=[];
  for(const raw of value.split(',')){const id=raw.trim();if(known.has(id)&&!out.includes(id))out.push(id);if(out.length>=max)break;}
  return out;}
/** "px,py,pz,tx,ty,tz,ux,uy,uz": position/target to 0.1, up to 0.001 (-0 stripped). */
export function cameraToSearchValue(c){
  if(!c||![c.camera,c.target,c.up].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)))return null;
  return [...c.camera.map(v=>num(v,.1)),...c.target.map(v=>num(v,.1)),...c.up.map(v=>num(v,.001))].join(',');}
/** Parse and sanity-check; null for anything that could not place a camera. */
export function cameraFromSearch(value){
  if(typeof value!=='string')return null;const parts=value.split(',');if(parts.length!==9||parts.some(p=>p.trim()===''))return null;
  const n=parts.map(Number);if(!n.every(Number.isFinite))return null;
  const camera=n.slice(0,3),target=n.slice(3,6),up=n.slice(6,9);
  if(Math.hypot(...up)<1e-3)return null;
  if(Math.hypot(camera[0]-target[0],camera[1]-target[1],camera[2]-target[2])<1e-3)return null;
  return {camera,target,up};}
/** `view=cinematic` while Cinematic view is on, `view=layers` once it is off. Writing `layers` (never nothing)
 * is what keeps an opt-out through a reload, because an absent `view` now means Cinematic view. */
export function viewToSearchValue(cinematic){return cinematic?'cinematic':'layers';}
/** Absent or `cinematic` is Cinematic view (the atlas opens lit); `layers`, or any other value, is not. */
export function viewFromSearch(value){return value==null||value==='cinematic';}
/** Keys that describe a layered scene (a slice, a parcel, a deep structure, a Klingler step, a wash, a surface level, a tract set,
 * a camera). When one is present and `view` is absent, the link keeps its own layered scene instead of lighting it: every link
 * shared before the lit default has `tracts=` and `cam=` and no `view`. Only a bare /atlas or an explicit view=cinematic lights. */
export const LIT_DEFAULT_BLOCKERS=Object.freeze(['slice','area','deep','dissect','net','art','surface','tracts','cam']);
/** Whether a boot in Explore opens Cinematic view. An explicit `view` always decides; with none, the atlas opens lit
 * unless the link names a layered scene or a single hemisphere. `params` is a URLSearchParams. */
export function bootCinematicFromSearch(params){
  const view=params.get('view');
  if(view!==null)return viewFromSearch(view);
  if(LIT_DEFAULT_BLOCKERS.some(key=>params.has(key)))return false;
  const hemi=params.get('hemi');
  return hemi!=='L'&&hemi!=='R';
}

/** The Cortex look in Cinematic view: `cortex=glass&opacity=22` or `cortex=solid`. Peel is the default, so it writes nothing, and its
 * percent is not carried (it opens at the same Peel as a first visit). Returns the keys to set, null to delete. */
export function cortexToSearch(state){
  if(state?.mode==='glass')return {cortex:'glass',opacity:String(Math.min(GLASS_RANGE.max,Math.max(GLASS_RANGE.min,Math.round(state.glass))))};
  if(state?.mode==='solid')return {cortex:'solid',opacity:null};
  return {cortex:null,opacity:null};
}
/** Parse `cortex` and `opacity` from URLSearchParams into {mode, glass}. Unknown modes fall back to Peel; an unusable or out of range
 * opacity falls back to the default or the nearest end. A link never carries the Peel percent, so a load keeps the one in memory. */
export function cortexFromSearch(params){
  const raw=params.get('cortex'),mode=CORTEX_MODES.includes(raw)?raw:'peel',base={mode,glass:INITIAL_CORTEX.glass};
  const text=params.get('opacity'),n=text!==null&&text.trim()!==''?Number(text):NaN;
  if(mode==='glass'&&Number.isFinite(n))base.glass=Math.min(GLASS_RANGE.max,Math.max(GLASS_RANGE.min,Math.round(n)));
  return base;
}

/** Cortical surface slider percent. The default keeps the query clean. */
export function surfaceToSearchValue(level){
  if(!Number.isFinite(level))return null;
  const percent=clamp(Math.round(level),8,95);
  return percent===60?null:String(percent);
}
export function surfaceFromSearch(value){
  const percent=decimal(value);
  return Number.isFinite(percent)&&percent>=8&&percent<=95?Math.round(percent):null;
}

/** Open slice: axis, MNI mm, kept side, clip toggle, template toggle. */
export function sliceToSearchValue(slice){
  if(!slice?.open)return null;
  const {axis,value,keep,clip,template}=slice;
  if(!Object.hasOwn(SLICE_AXES,axis)||!Number.isFinite(value)||(keep!==-1&&keep!==1)
    ||typeof clip!=='boolean'||typeof template!=='boolean')return null;
  return [axis,sliceMm(axis,value),keep,Number(clip),Number(template)].join(',');
}
export function sliceFromSearch(value){
  if(typeof value!=='string')return null;
  const parts=value.split(',');
  if(parts.length!==3&&parts.length!==5)return null;
  const [axis,raw,keep,clip='1',template='1']=parts,mm=decimal(raw);
  if(!Object.hasOwn(SLICE_AXES,axis)||!Number.isFinite(mm)||(keep!=='-1'&&keep!=='1')
    ||![clip,template].every(bit=>bit==='0'||bit==='1'))return null;
  return {open:true,axis,value:sliceMm(axis,mm),keep:Number(keep),clip:clip==='1',template:template==='1'};
}
