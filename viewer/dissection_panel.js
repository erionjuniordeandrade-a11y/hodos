/** The atlas Dissections panel: every Rhoton plate in one dialog, the plates linked to the selection first.
 * The link is not new data. A plate is linked to the tracts and parcels of the lesson relationship that already cites it
 * (a lesson step names its `referencePlate` and the bundles and regions it shows; an optional `scene.referencePlateBundles` on that
 * step narrows the tracts to those the plate itself dissects). Nothing in this file pairs a plate with a tract by hand. Pure parts first (no DOM), then one mount function that renders the state. */
import {LESSONS} from './lesson_content.js';
import {resolveBundleId} from './atlas_data.js';
import {DISSECTION_PLATES,DISSECTION_ORIENTATION,DISSECTION_INDEPENDENCE,dissectionPhoto,dissectionCredit} from './dissection_references.js';

/** Panel states: closed, the gallery of plates, or one plate enlarged on top of the gallery. */
export const PANEL_STATES=Object.freeze(['closed','gallery','viewing']);
export const INITIAL_PANEL=Object.freeze({state:'closed',plateId:null,target:null});
/** Events: {type:'open',target} (target is {kind:'tract'|'parcel',id,hemi?,label} or null), {type:'enlarge',id}, {type:'back'}, {type:'close'}.
 * Esc and the dialog's own close send `back` from a large view and `close` from the gallery. Anything else returns the same state. */
export function panelTransition(state,event){
  switch(event?.type){
    case 'open':return {state:'gallery',plateId:null,target:event.target??null};
    case 'enlarge':return state.state==='gallery'&&Object.hasOwn(DISSECTION_PLATES,event.id)?{...state,state:'viewing',plateId:event.id}:state;
    case 'back':return state.state==='viewing'?{...state,state:'gallery',plateId:null}:state;
    case 'close':return state.state==='closed'?state:INITIAL_PANEL;
    default:return state;
  }
}

/** For each plate id, where the lessons already cite it: the lesson, the relationship number, the tract ids and the parcels that
 * relationship shows. A relationship authored for one side (`scene.side` L or R) links that side's tracts and that side's parcels only;
 * only a `follow` side (the optic radiation) links both hemispheres. */
export function dissectionLinks(lessons=LESSONS){
  const links={};
  for(const lesson of lessons)for(const [index,step] of lesson.steps.entries()){
    const id=step.referencePlate;if(id==null)continue;
    const scene=step.scene??{},sides=scene.side==='L'||scene.side==='R'?[scene.side]:['L','R'];
    const tracts=[...new Set((scene.referencePlateBundles??scene.bundles??[]).flatMap(family=>sides.map(side=>resolveBundleId(family,side))))];
    (links[id]??=[]).push({lessonId:lesson.id,lessonTitle:lesson.title,step:index+1,tracts,regions:(scene.regions??[]).map(r=>({id:r.id,hemi:r.hemi==='follow'&&(scene.side==='L'||scene.side==='R')?scene.side:r.hemi}))});
  }
  return links;
}
export const DISSECTION_LINKS=Object.freeze(dissectionLinks());

const sameParcel=(region,target)=>region.id===target.id&&(region.hemi==='follow'||target.hemi==='both'||region.hemi===target.hemi);
/** The citations that tie one plate to a target, or [] when the lessons never pair them. */
export function citationsFor(plateId,target,links=DISSECTION_LINKS){
  const cited=links[plateId]??[];
  if(target?.kind==='tract')return cited.filter(c=>c.tracts.includes(target.id));
  if(target?.kind==='parcel')return cited.filter(c=>c.regions.some(r=>sameParcel(r,target)));
  return [];
}
/** What the panel lists. `related` are the plates the lessons tie to the target, in plate order; `others` are the rest. With no
 * target, or a target no lesson pairs with a plate, everything is listed and `note` says plainly which case it is. */
export function panelContent(target,{links=DISSECTION_LINKS,plates=DISSECTION_PLATES}={}){
  const ids=Object.keys(plates),label=target?.label??target?.id;
  if(!target)return {related:[],others:ids,citations:{},note:`Select a tract or a parcel to see the plates the lessons link to it. All ${ids.length} plates are shown.`};
  const citations={},related=ids.filter(id=>{const c=citationsFor(id,target,links);if(c.length)citations[id]=c;return c.length>0;});
  if(!related.length)return {related,others:ids,citations,note:`No lesson links a Rhoton plate to ${label}, so all ${ids.length} plates are shown.`};
  return {related,others:ids.filter(id=>!related.includes(id)),citations,note:`${related.length===1?'1 plate is':`${related.length} plates are`} linked to ${label} through a lesson relationship that cites it. The other ${ids.length-related.length} follow.`};
}
const citationText=c=>`Cited in the lesson "${c.lessonTitle}", relationship ${c.step}.`;

const node=(tag,attrs={},text='')=>{const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));el.textContent=text;return el;};

/** Mount the panel. `button` opens it; `getTarget()` returns the current selection ({kind,id,hemi,label}) or null.
 * Returns {state(), open(), close(), dispose()}. The dialogs are built on first open and removed on dispose. */
export function mountDissectionPanel({button,getTarget}){
  let state=INITIAL_PANEL,gallery=null,viewer=null,opener=null;
  const send=event=>{const next=panelTransition(state,event);if(next===state)return;state=next;render();};
  function build(){
    gallery=node('dialog',{class:'dissection-dialog dissection-gallery','aria-labelledby':'dissectionPanelTitle','data-dissection-panel':'closed'});
    viewer=node('dialog',{class:'dissection-dialog dissection-viewer','aria-labelledby':'dissectionViewerTitle'});
    // Native modal dialogs trap focus and close on Esc; their close events feed the machine, so Esc steps back one level.
    gallery.addEventListener('close',()=>send({type:'close'}));
    viewer.addEventListener('close',()=>send({type:'back'}));
    document.body.append(gallery,viewer);
  }
  function plateCard(id,citations){
    const plate=DISSECTION_PLATES[id],figure=node('figure',{class:'dissection-card','data-plate':id});
    const open=node('button',{type:'button',class:'dissection-open','aria-label':`Enlarge ${plate.title}`,'aria-haspopup':'dialog'});
    const image=dissectionPhoto(id,plate);open.append(image,node('span',{},'Enlarge reference'));
    const status=node('p',{class:'dissection-status',role:'status',hidden:''},'Reference image unavailable. Continue with the atlas and the written comparison.');
    image.addEventListener('error',()=>{image.hidden=true;open.disabled=true;status.hidden=false;});
    open.addEventListener('click',()=>send({type:'enlarge',id}));
    const caption=node('figcaption');
    caption.append(node('h3',{},plate.title),node('p',{class:'dissection-orientation'},DISSECTION_ORIENTATION));
    if(citations?.length)caption.append(node('p',{class:'dissection-link'},citations.map(citationText).join(' ')));
    caption.append(node('p',{},plate.observe),node('p',{class:'dissection-limit'},plate.limits),dissectionCredit());
    figure.append(open,status,caption);return figure;
  }
  function renderGallery(){
    const target=state.target,content=panelContent(target),head=node('div',{class:'dissection-dialog-head'});
    const close=node('button',{type:'button',class:'dissection-panel-close',autofocus:''},'Close');
    close.addEventListener('click',()=>send({type:'close'}));
    head.append(node('h2',{id:'dissectionPanelTitle'},'Rhoton dissections'),close);
    const list=(heading,ids)=>{if(!ids.length)return [];
      const section=node('section',{class:'dissection-section'});if(heading)section.append(node('h3',{class:'dissection-section-title'},heading));
      const grid=node('div',{class:'dissection-grid'});for(const id of ids)grid.append(plateCard(id,content.citations[id]));section.append(grid);return [section];};
    gallery.replaceChildren(head,
      node('p',{class:'dissection-intro'},'Independent reference photographs from the Rhoton Collection, shown untouched with their original highlights and watermarks. These specimens are not registered to the atlas.'),
      node('p',{class:'dissection-note',role:'status'},content.note),
      ...list(content.related.length?'Linked to your selection':'',content.related),...list(content.related.length?'Other plates':'',content.others));
    gallery.dataset.target=target?`${target.kind}:${target.id}`:'';
  }
  function renderViewer(){
    const plate=DISSECTION_PLATES[state.plateId],head=node('div',{class:'dissection-dialog-head'});
    const back=node('button',{type:'button',class:'dissection-panel-close',autofocus:''},'Back to plates');
    back.addEventListener('click',()=>send({type:'back'}));
    head.append(node('h2',{id:'dissectionViewerTitle'},plate.title),back);
    const large=dissectionPhoto(state.plateId,plate);large.loading='eager';
    viewer.replaceChildren(head,large,node('p',{},DISSECTION_ORIENTATION),node('p',{},DISSECTION_INDEPENDENCE),node('p',{},plate.limits),dissectionCredit());
  }
  function render(){
    if(!gallery)build();
    gallery.dataset.dissectionPanel=state.state;
    if(state.state==='closed'){if(viewer.open)viewer.close();if(gallery.open)gallery.close();opener?.focus?.();opener=null;return;}
    if(!gallery.open){renderGallery();gallery.showModal();}
    if(state.state==='viewing'){renderViewer();if(!viewer.open)viewer.showModal();}
    else if(viewer.open)viewer.close();
  }
  const onClick=()=>{opener=button;send({type:'open',target:getTarget?.()??null});};
  button.addEventListener('click',onClick);
  return {
    state:()=>state,
    open:()=>onClick(),
    close:()=>send({type:'close'}),
    dispose(){button.removeEventListener('click',onClick);gallery?.remove();viewer?.remove();gallery=viewer=null;state=INITIAL_PANEL;},
  };
}
