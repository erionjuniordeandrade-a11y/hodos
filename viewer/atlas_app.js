import {createAtlasScene} from './atlas_scene.js';
import {atlasSelectionFromSearch,regionIdentity,resolveBundleId} from './atlas_data.js';
import {mountAnatomyLessons} from './anatomy_lesson_player.js';
import {lessonStateFromSearch} from './lesson_state.js';
import {resolveTeachingScene,focusTeachingTarget} from './anatomy_learning.js';
import {TEACHING_GUIDES} from './lesson_briefings.js';
import {resolveScene} from './lesson_scene.js';
import {DEFAULT_SCENE} from './lesson_content.js';
import {toggleBundle,ensureBundle,MAX_BUNDLES,tintForIndex,tintCss,filterBundles,selectionCaption,cinematicEntryBundles} from './bundle_picker.js';
import {YEO7,networkLabel,networkToSearchValue,networkSelection,rgbCss} from './atlas_networks.js';
import {anatomyCatalog,searchAnatomy,pathwayFamilies} from './atlas_catalog.js';
import {parcelDisplayName,parcelRegionGroup,PARCEL_GROUPS} from './atlas_parcel_names.js';
import {TRACT_PROTOCOLS} from './testing_tracts_data.js';
import {bundleLabel,bundleAliases} from './atlas_glossary.js';
import {caseReference} from './case_reference.js';
import {CASE_LESIONS,lesionScene,LESION_NOTE} from './case_lesions.js';
import {mountSlicePanel} from './atlas_slice_panel.js';
import {tractsToSearchValue,tractsFromSearch,cameraToSearchValue,cameraFromSearch,viewToSearchValue,bootCinematicFromSearch} from './atlas_deeplink.js';
import {surfaceToSearchValue,surfaceFromSearch,sliceToSearchValue,sliceFromSearch,cortexToSearch,cortexFromSearch} from './atlas_deeplink.js';
import {arterialSelection,arterialToSearchValue,arterialLabel} from './atlas_arterial.js';
import {networkWash,arterialWash,washOf,washLayers,washFromSearch,washReadout} from './cortex_wash.js';
import {INITIAL_WORKSPACE,workspaceTransition,drawerOf} from './atlas_workspace.js';
import {revealedSurfaceLevel,fibreControl,exploreWantsLit,INITIAL_CORTEX,cortexTransition,cortexLook,cortexSummary} from './atlas_cinematic.js';
import {INITIAL_SELECTION_PANEL,selectionTransition,focusedBundleId,selectionCardVisible,pathwaysInViewVisible} from './selection_panel_state.js';
import {INITIAL_TOUCH_LOCK,touchLockTransition,touchShieldActive,INITIAL_COMPARE_VIEW,compareViewTransition,resolveCompareMode} from './compare_touch_state.js';
import {DISSECTION_PLATES,DISSECTION_INDEPENDENCE,dissectionPhoto,dissectionCredit} from './dissection_references.js';
import {mountDissectionPanel} from './dissection_panel.js';
import {KLINGLER_STRATA,INITIAL_KLINGLER,klinglerLayer,klinglerTransition} from './klingler_dissection.js';

const $=id=>document.getElementById(id),initial=atlasSelectionFromSearch(location.search);
// Read the boot query before any syncURL() runs: a pick/clear rewrites the URL from scene state, which is still off at boot.
const bootParams=new URLSearchParams(location.search);
let slicePanel=null,scene,player,profile=initial.profile,playing=false,currentStep=null,currentLesson=null,exploration=null,lastResolvedTrace=false;
// Ordered primary selection (pick order = tint order in the scene) and the ghost set that
// came with the current lesson step. Manual picks keep the ghosts unless a ghost is promoted.
let selectedBundles=[],currentGhosts=[];
// CONTEXT.md: never invent L or R. 'both' (or anything else) is null, not L.
const currentHemisphere=()=>{const v=$('atlasHemisphere').value;return v==='L'||v==='R'?v:null;};
let currentPick=null; // {hemi:'L'|'R'|'both',id} once a parcel has actually been picked
let currentDeep=null,currentTract=null,catalog=[],cinematic=false;
// Keep the opt-out on a lesson's history entry so a reload preserves it with a clean URL.
const lessonLayersOptOut=(params,state)=>params.get('view')==='layers'||(!params.has('view')&&state?.hodosLessonLayers===true);
let litOptOut=bootParams.has('lesson')&&lessonLayersOptOut(bootParams,history.state);
let authoredLink=bootParams.has('case')&&!bootParams.has('lesson');
let sceneURLTimer=0;
// Cortex look in Cinematic view (atlas_cinematic.js cortexTransition): Peel, Glass or Solid and the level of the current mode.
let cortex=INITIAL_CORTEX,dissectionPanel=null,selectionPanel=INITIAL_SELECTION_PANEL,touchLock=INITIAL_TOUCH_LOCK,compareView=INITIAL_COMPARE_VIEW,currentPhase='library',renderedCompareKey='';
const option=(value,text)=>{const n=document.createElement('option');n.value=value;n.textContent=text;return n;};
function syncURL(){clearTimeout(sceneURLTimer);const p=new URLSearchParams(location.search);p.set('profile',profile);
  const lessonURL=!!currentLesson||p.has('lesson');
  const view=!lessonURL&&(cinematic||!(klingler.active||authoredLink))?viewToSearchValue(cinematic):null;if(view)p.set('view',view);else p.delete('view');
  if(klingler.active)p.set('dissect',String(klingler.step));else p.delete('dissect');
  const slice=cinematic?null:sliceToSearchValue(slicePanel?.state());
  if(slice)p.set('slice',slice);else p.delete('slice');
  if(cinematic&&!lessonURL)p.delete('surface');
  // `cortex` and `opacity` belong to the lit view only; a layered or lesson scene never carries them.
  for(const [key,value] of Object.entries(cinematic&&!lessonURL?cortexToSearch(cortex):{cortex:null,opacity:null}))if(value!==null)p.set(key,value);else p.delete(key);
  const write=()=>{const url=`${location.pathname}?${p}${location.hash}`;
    const state=history.state,keepOptOut=lessonURL&&litOptOut;
    if(keepOptOut!==!!state?.hodosLessonLayers)history.replaceState({...state,hodosLessonLayers:keepOptOut},'',url);
    else if(url!==`${location.pathname}${location.search}${location.hash}`)history.replaceState(state,'',url);};
  // The lesson owns its bundles and camera. Keep the reading and any Explore keys already present.
  if(lessonURL){p.delete('tracts');p.delete('cam');write();return;}
  const surface=cinematic?null:surfaceToSearchValue(Number($('surfaceLevel').value));
  if(surface)p.set('surface',surface);else p.delete('surface');
  p.set('hemi',$('atlasHemisphere').value);
  if(currentPick){p.set('area',String(currentPick.id));p.set('areaHemi',currentPick.hemi);}else{p.delete('area');p.delete('areaHemi');}
  if(currentDeep)p.set('deep',currentDeep.id);else p.delete('deep');
  const nv=scene?networkToSearchValue(scene.state.network):null;if(nv)p.set('net',nv);else p.delete('net');
  const av=scene?arterialToSearchValue(scene.state.arterial,scene.arterialRows):null;if(av)p.set('art',av);else p.delete('art');
  // Free-explore deep link: ordered primary bundles + camera. Ghosts belong to a lesson step, so they are never written.
  const tv=tractsToSearchValue(selectedBundles);if(tv)p.set('tracts',tv);else p.delete('tracts');
  const cv=scene?cameraToSearchValue(scene.snapshot()):null;if(cv)p.set('cam',cv);else p.delete('cam');
  write();}
function syncSceneURL({continuous=false}={}){
  if(!continuous){syncURL();return;}
  clearTimeout(sceneURLTimer);sceneURLTimer=setTimeout(syncURL,150);
}
function motionUI(){const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,control=fibreControl({profile,reducedMotion:reduced,cinematic}),canPlay=control.enabled;
  const play=$('tracePlay');play.disabled=!canPlay;play.textContent=playing&&canPlay?'Pause fibre animation':'Animate fibre paths';
  play.setAttribute('aria-pressed',String(playing&&canPlay));play.setAttribute('aria-disabled',String(!canPlay));
  if(control.reason)play.title=control.reason;else play.removeAttribute('title');
  $('traceNote').textContent=profile==='presenter'?'Presenter · static reference anatomy.':reduced?'Reduced motion · static reference anatomy.':cinematic?'Cinematic view · static streamlines. Turn Cinematic view off to animate fibre paths.':
    `${playing?'Animating':'Paused'} · fibre paths are illustrative: no direction or conduction speed is implied.`;
  scene?.setPlaying(playing&&canPlay);
}
function setProfile(value){profile=value==='presenter'?'presenter':'teaching';document.body.dataset.profile=profile;$('lessonProfile').value=profile;scene?.setProfile(profile);motionUI();syncURL();}
const VIEW_NAMES={superior:'superior view',anterior:'anterior view',posterior:'posterior view',inferior:'inferior view',medial:'medial view',free:'free view'};
function viewName(hemisphere,view){
  if(view==='left'||view==='right')return hemisphere==='both'||(hemisphere==='L')===(view==='left')?`${view} lateral view`:`${view} view`;
  return VIEW_NAMES[view]||`${view} view`;
}
function syncMedialLabel(){document.querySelector('[data-view="medial"]').textContent=$('atlasHemisphere').value==='R'?'Right medial':'Left medial';}
function clearTractActions(){currentTract=null;const actions=$('tractQuickActions');actions.replaceChildren();actions.hidden=true;}
function tractTestingProtocol(bundleId){
  const family=bundleId.replace(/_[LR]$/,''),side=bundleId.endsWith('_L')?'L':bundleId.endsWith('_R')?'R':null;
  return TRACT_PROTOCOLS.find(p=>p.families.includes(family)&&(p.hemi==='both'||(side&&p.hemi===side)))||null;
}
function decKeyForGroup(group){
  const g=String(group||'').toLowerCase();
  return g.includes('commissur')?'commissural':g.includes('project')?'projection':'association';
}
function renderSelectionPanel(){
  const stage=document.querySelector('.atlas-stage');
  if(stage)stage.dataset.selectionMode=selectionPanel.mode;
  scene?.setFocusedBundle?.(currentLesson||klingler.active?null:focusedBundleId(selectionPanel));
  const card=$('selectionCard'),inView=$('pathwaysInView');
  if(!card||!inView)return;
  const ctx={lessonActive:Boolean(currentLesson),klinglerActive:klingler.active};
  const showCard=selectionCardVisible(selectionPanel,ctx);
  card.hidden=!showCard;
  if(showCard){
    const p=selectionPanel.picked;
    card.replaceChildren();
    const head=document.createElement('div');head.className='sel-head';
    const kicker=document.createElement('span');kicker.className='sel-kicker';
    if(p.dec){const sw=document.createElement('i');sw.className='sel-swatch';sw.dataset.dec=p.dec;kicker.append(sw);}
    kicker.append(document.createTextNode(p.group||(p.kind==='parcel'?'Cortex · HCP-MMP1':p.kind==='deep'?'Deep structure':'White matter tract')));
    const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.className='sel-close';closeBtn.setAttribute('aria-label','Close selection');closeBtn.textContent='×';
    closeBtn.addEventListener('click',()=>{if(selectionPanel.mode==='isolated'){const prior=selectionPanel.preIsolateBundles;sendSelection({type:'RESTORE_ALL'});if(prior?.length)applyBundles(prior);clearPick();}else clearPick();});
    head.append(kicker,closeBtn);
    const title=document.createElement('h3');title.textContent=p.label;
    const desc=document.createElement('p');desc.className='sel-desc';desc.textContent=p.summary;
    card.append(head,title,desc);
    if(p.source){const src=document.createElement('p');src.className='sel-source';src.textContent=p.source;card.append(src);}
    const acts=document.createElement('div');acts.className='sel-actions';
    if(p.tractSlug){
      const sheet=document.createElement('a');sheet.className='sel-primary';
      sheet.href=location.pathname.endsWith('.html')?`./tracts/${p.tractSlug}.html`:`/tracts/${p.tractSlug}`;
      sheet.textContent='Tract sheet';acts.append(sheet);
    }
    if(p.kind==='bundle'&&(selectionPanel.activeBundles.length>1||selectionPanel.mode==='isolated')){
      const iso=document.createElement('button');iso.type='button';
      if(selectionPanel.mode==='isolated'){
        iso.textContent='Show all';
        iso.addEventListener('click',()=>{
          const prior=selectionPanel.preIsolateBundles;
          clearTractActions();
          sendSelection({type:'RESTORE_ALL'});
          if(prior?.length){pauseForExploration();applyBundles(prior);}
          clearPick();
        });
      }else{
        iso.textContent='Isolate';
        iso.addEventListener('click',()=>{
          pauseForExploration();
          sendSelection({type:'ISOLATE'});
          applyBundles([p.id]);
          ($('selectionCard')?.querySelector('button, a')||$('atlasCanvas')?.querySelector(':scope>canvas'))?.focus({preventScroll:true});
        });
      }
      acts.append(iso);
    }
    const practiseHref=p.testingUrl||p.practiceUrl||(location.pathname.endsWith('.html')?'./practice.html':'/practice');
    const practise=document.createElement('a');practise.className='sel-quiet';practise.href=practiseHref;
    practise.textContent=p.testingUrl?'Practise · Testing':'Practise';acts.append(practise);
    card.append(acts);
  }
  const showList=pathwaysInViewVisible(selectionPanel,ctx);
  inView.hidden=!showList;
  if(showList){
    inView.replaceChildren();
    const h=document.createElement('h3');h.textContent='Pathways in view';inView.append(h);
    const list=selectionPanel.mode==='isolated'&&selectionPanel.preIsolateBundles?.length?selectionPanel.preIsolateBundles:selectionPanel.activeBundles;
    const ul=document.createElement('ul');ul.className='inview-list';
    const focusedId=selectionPanel.picked?.id;
    const visibleItems=list.slice(0,6);
    for(const id of visibleItems){
      const li=document.createElement('li');
      const btn=document.createElement('button');btn.type='button';btn.className='inview-row';
      const isLit=id===focusedId;
      btn.setAttribute('aria-pressed',String(isLit));
      const dot=document.createElement('i');dot.className='inview-dot';dot.setAttribute('aria-hidden','true');
      const nm=document.createElement('span');nm.textContent=bundleLabel(id);
      btn.append(nm,dot);
      btn.addEventListener('click',()=>{
        if(selectionPanel.mode==='isolated'){const prior=selectionPanel.preIsolateBundles;sendSelection({type:'RESTORE_ALL'});if(prior?.length)applyBundles(prior);}
        inspectTract(id);
      });
      li.append(btn);ul.append(li);
    }
    inView.append(ul);
    const foot=document.createElement('div');foot.className='inview-foot';
    const extra=list.length-visibleItems.length;
    const note=document.createElement('span');note.textContent=extra>0?`${extra} more, dimmed`:`${list.length} pathways`;
    const lightAll=document.createElement('button');lightAll.type='button';lightAll.textContent='Light all';
    lightAll.addEventListener('click',()=>{
      const prior=selectionPanel.mode==='isolated'?selectionPanel.preIsolateBundles:null;
      clearTractActions();
      sendSelection({type:'LIGHT_ALL'});
      if(prior?.length){pauseForExploration();applyBundles(prior);}
      clearPick();
    });
    foot.append(note,lightAll);inView.append(foot);
  }
}
function sendSelection(event){selectionPanel=selectionTransition(selectionPanel,event);renderSelectionPanel();}
function inspectTract(bundleId){
  currentPick=null;currentDeep=null;currentTract=bundleId;scene.select(null);scene.setDeepHighlight([]);
  $('deepRegion').value='';$('atlasArea').value='';
  document.querySelector('.parcel-legend').hidden=true;$('pickedNetwork').textContent='';
  $('pickedClass').textContent='White matter tract';
  $('pickedName').textContent=bundleLabel(bundleId);
  const meta=scene.tractMeta.bundles.find(b=>b.id===bundleId);
  const linesText=meta?`${meta.lines} sampled atlas streamlines`:'Sampled atlas tract';
  const groupText=meta?.group?`, ${meta.group.toLowerCase()} group`:'';
  const countText=selectedBundles.length>1?` (${selectedBundles.length} tracts shown)`:'';
  $('pickedDescription').textContent=`${linesText}${groupText}${countText}.`;
  const actions=$('tractQuickActions');actions.replaceChildren();
  const isSelected=selectedBundles.includes(bundleId);
  if(selectionPanel.mode==='isolated'&&selectionPanel.preIsolateBundles?.length>1){
    const showAll=document.createElement('button');showAll.type='button';showAll.textContent='Show all';
    showAll.addEventListener('click',()=>{
      const prior=selectionPanel.preIsolateBundles;
      clearTractActions();sendSelection({type:'RESTORE_ALL'});
      if(prior?.length){pauseForExploration();applyBundles(prior);}
      clearPick();
      $('atlasCanvas')?.querySelector(':scope>canvas')?.focus({preventScroll:true});
    });
    actions.append(showAll);
  }else if(isSelected&&selectedBundles.length>1){
    const isolate=document.createElement('button');isolate.type='button';isolate.textContent='Isolate tract';
    isolate.addEventListener('click',()=>{
      pauseForExploration();sendSelection({type:'ISOLATE'});applyBundles([bundleId]);
      ($('tractQuickActions').querySelector('button, a')||$('atlasCanvas').querySelector(':scope>canvas'))?.focus({preventScroll:true});
    });
    actions.append(isolate);
  }
  if(isSelected){
    const remove=document.createElement('button');remove.type='button';remove.textContent='Remove tract';
    remove.addEventListener('click',()=>{
      togglePathway(bundleId);clearPick();
      $('atlasCanvas').querySelector(':scope>canvas')?.focus({preventScroll:true});
    });
    actions.append(remove);
  }
  const slug=bundleId.replace(/_[LR]$/,'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
  const sheet=document.createElement('a');
  sheet.href=location.pathname.endsWith('.html')?`./tracts/${slug}.html`:`/tracts/${slug}`;
  sheet.textContent='Tract sheet';
  actions.append(sheet);
  const protocol=tractTestingProtocol(bundleId);
  let testingUrl='';
  if(protocol){
    const link=document.createElement('a');
    const base=location.pathname.endsWith('.html')?'./testing.html':'./testing';
    testingUrl=`${base}?target=${encodeURIComponent(protocol.id)}`;
    link.href=testingUrl;link.textContent='Testing card';
    actions.append(link);
  }
  actions.hidden=!actions.children.length;
  sendSelection({
    type:'PICK',
    activeBundles:selectedBundles,
    pick:{
      kind:'bundle',
      id:bundleId,
      label:bundleLabel(bundleId),
      group:meta?.group?`${meta.group} tract`:'White matter tract',
      dec:decKeyForGroup(meta?.group),
      summary:protocol?.errorSignature||protocol?.execution||`${linesText}${groupText}.`,
      source:`HCP1065 group sample ${bundleId}.`,
      tractSlug:slug,
      testingUrl,
    },
  });
  syncURL();
}
function readRegion(hemi,id,vertex=null){
  if(!['L','R','both'].includes(hemi))return clearPick();
  clearTractActions();
  currentDeep=null;$('deepRegion').value='';scene.setDeepHighlight([]);
  if($('atlasHemisphere').value!=='both'&&$('atlasHemisphere').value!==hemi){
    $('atlasHemisphere').value=hemi;scene.setHemisphere(hemi);syncMedialLabel();
  }
  const region=regionIdentity(scene.surfaceMeta,hemi==='both'?'L':hemi,id);scene.select(hemi,id);
  currentPick={hemi,id};
  document.querySelector('.parcel-legend').hidden=id===0;
  $('pickedClass').textContent='Cortex · HCP-MMP1';
  const sideWord=hemi==='L'?'Left':hemi==='R'?'Right':'Both';
  const display=id===0?'':parcelDisplayName(region.code);
  $('pickedName').textContent=id===0?`${sideWord} · medial wall`:display?`${sideWord} · ${region.code}, ${display}`:`${sideWord} · area ${region.code}`;
  $('pickedDescription').textContent=id===0?'Unlabelled medial wall in this atlas.':
    hemi==='both'
      ? `Area ${region.code} in both hemispheres · Group reference boundary. Individual function and tract endpoints require separate evidence.`
      : `Area ${region.code}, ${hemi==='L'?'left':'right'} hemisphere · HCP-MMP1 code ${region.raw}.${parcelNetworkNote(hemi,id)} Group reference boundary; individual function and tract endpoints require separate evidence.`;
  const paired=$('atlasPairedArea');
  paired.hidden=hemi!=='both';paired.value=`both:${id}`;paired.textContent=`Both · ${region.code}`;
  $('atlasArea').value=`${hemi}:${id}`;
  // Yeo-7 is a per-VERTEX label: report it only for an actual clicked vertex, never inferred
  // for a parcel (a parcel can straddle networks) and never for a lesson/URL pick.
  const nid=(vertex!=null&&hemi!=='both')?scene.networkAt(hemi,vertex):null;
  const aid=(vertex!=null&&hemi!=='both'&&scene.state.arterial?.mode!=='off')?scene.arterialAt(hemi,vertex):null;
  $('pickedNetwork').textContent=aid!=null?(aid===0?'Arterial atlas at this vertex: unlabelled':`Arterial atlas at this vertex: ${arterialLabel(scene.arterialRows,aid)} · group template, not an individual`)
    :nid==null?'':nid===0?'Yeo-7 at this vertex: medial wall (unlabelled)'
    :`Yeo-7 at this vertex: ${networkLabel(nid).replace(' · ',', ')} · group resting-state label, not an individual`;
  if(id!==0){
    const netNote=parcelNetworkNote(hemi,id).trim();
    sendSelection({
      type:'PICK',
      activeBundles:selectedBundles,
      pick:{
        kind:'parcel',
        id:`${hemi}:${id}`,
        label:$('pickedName').textContent,
        group:'Cortex · HCP-MMP1',
        summary:netNote||'Group reference cortical parcel; individual function and tract endpoints require separate evidence.',
        source:`HCP-MMP1 ${region.raw}. Group reference boundary.`,
      },
    });
  }else sendSelection({type:'CLEAR'});
  syncURL();
}
/** Majority Yeo-7 label across a parcel's vertices: a group expectation, shown with its share. */
function parcelNetworkNote(hemi,id){
  const summary=scene.parcelNetwork?.(hemi,id);if(!summary||!summary.id)return '';
  return ` Mostly ${networkLabel(summary.id).replace(' · ',', ')} in the Yeo-7 group atlas (${Math.round(summary.share*100)}% of its vertices).`;
}
/** The one entry point for the Wash (cortex_wash.js): scene layers, both selects and legends, the
 * scene chip, an empty picked panel and the URL. Choosing a Network turns the arterial wash off, and back. */
function applyWash(next){
  const rows=scene.arterialRows,layers=washLayers(next,rows);
  scene.setNetworks(layers.network);scene.setArterial(layers.arterial);
  const wash=washOf(scene.state),view=washReadout(wash,rows);
  for(const [kind,select,legend] of [['network',$('atlasNetworks'),$('networkLegend')],['arterial',$('atlasArterial'),$('arterialLegend')]]){
    const on=wash.kind===kind;select.value=!on?'off':wash.mode==='all'?'all':String(wash.focus);legend.hidden=!on;
    for(const li of legend.children)li.classList.toggle('dim',on&&wash.mode==='focus'&&Number(li.dataset.id)!==wash.focus);
  }
  const chip=$('sceneNetwork');chip.hidden=!view.chip;
  if(view.chip){chip.querySelector('span').textContent=view.chip;chip.querySelector('i').style.background=view.swatch;}
  if(!currentPick&&!currentDeep&&!currentTract)[$('pickedClass').textContent,$('pickedName').textContent,$('pickedDescription').textContent]=view.picked;
  document.body.dataset.wash=wash.kind;
  syncURL();
}
/** No parcel asserted (S-5): nothing is lit and the readout does not name a side. */
function clearPick(){
  clearTractActions();
  currentPick=null;currentDeep=null;scene.select(null);scene.setDeepHighlight([]);$('deepRegion').value='';
  document.querySelector('.parcel-legend').hidden=true;
  // An empty picked panel always describes the current Wash.
  [$('pickedClass').textContent,$('pickedName').textContent,$('pickedDescription').textContent]=washReadout(washOf(scene.state),scene.arterialRows).picked;
  $('pickedNetwork').textContent='';
  $('atlasArea').value='';sendSelection({type:'CLEAR'});syncURL();
}
function showDeep(entry,{reveal=true}={}){
  clearTractActions();
  currentPick=null;currentDeep=entry;scene.select(null);scene.setDeep(true);scene.setDeepHighlight([entry.id]);
  document.querySelector('.parcel-legend').hidden=true;
  if(reveal)revealInterior();
  $('atlasArea').value='';$('deepRegion').value=entry.id;$('deepStructures').checked=true;$('pickedNetwork').textContent='';
  if($('atlasHemisphere').value!=='both'&&$('atlasHemisphere').value!==entry.hemisphere){
    $('atlasHemisphere').value=entry.hemisphere;scene.setHemisphere(entry.hemisphere);syncMedialLabel();
  }
  $('pickedClass').textContent='Deep structure · Melbourne S1';
  $('pickedName').textContent=`${entry.hemisphere==='L'?'Left':'Right'} · ${entry.name}`;
  $('pickedDescription').textContent=entry.name==='Thalamus'?'Merged thalamic atlas territory. No specific relay nucleus or circuit is identified.':
    'Group reference surface. Its appearance does not establish a functional state or connection.';
  sendSelection({
    type:'PICK',
    activeBundles:selectedBundles,
    pick:{
      kind:'deep',
      id:entry.id,
      label:$('pickedName').textContent,
      group:'Deep structure · Melbourne S1',
      summary:$('pickedDescription').textContent,
      source:'Melbourne subcortex group atlas.',
    },
  });
  syncURL();
}
/** Open a defined cortex so a picked pathway or deep structure shows. In Cinematic view the Peel owns
 * the surface (atlas_cinematic.js), so the Layers level is left exactly as it was for the exit restore. */
function revealInterior(){
  const level=revealedSurfaceLevel({level:Number($('surfaceLevel').value),cinematic});
  if(level!=null){scene.setSurface(level/100);$('surfaceLevel').value=String(level);syncURL();}
}
/** Apply one or more bundles at once (v2 `bundles`+`ghost`); a single id keeps the exact
 * v1 pathway-summary text. Owns `selectedBundles` (pick order = tint order) and syncs the chips. */
function applyBundles(ids,ghostIds=[]){
  selectedBundles=[...new Set(ids)].slice(0,MAX_BUNDLES);currentGhosts=[...new Set(ghostIds)].filter(id=>!selectedBundles.includes(id));
  if(currentTract){
    if(!selectedBundles.includes(currentTract)){if(!currentLesson)clearPick();else clearTractActions();}
    else if(!currentLesson)inspectTract(currentTract);
  }
  ids=selectedBundles;ghostIds=currentGhosts;
  scene.setBundles(ids,{ghost:ghostIds});
  sendSelection({type:'SYNC_BUNDLES',activeBundles:ids});
  syncPicker();syncURL();
  if(!ids.length&&!ghostIds.length){
    $('pathwaySummary').textContent='Cortical reference · no pathway displayed';return;
  }
  const metaOf=id=>scene.tractMeta.bundles.find(x=>x.id===id);
  const ghostNote=ghostIds.length?`${ghostIds.length} ghosted for context`:'';
  let summary;
  if(ids.length===1){const b=metaOf(ids[0]);summary=b?`${bundleLabel(ids[0])}, ${b.lines} sampled atlas paths`:bundleLabel(ids[0]);}
  else if(ids.length){
    // Several primaries: one total, then the names in pick (= tint) order — the per-bundle
    // "220 sampled atlas paths" repeated N times was unreadable past three picks.
    const total=ids.reduce((n,id)=>n+(metaOf(id)?.lines||0),0);
    summary=`${ids.length} pathways with ${total.toLocaleString('en-GB')} sampled atlas paths · ${ids.map(id=>bundleLabel(id).replace(' · ',' ')).join(', ')}`;
  }
  // Ghost-only steps (no primary bundle) must not open with a dangling separator.
  $('pathwaySummary').textContent=summary
    ? summary+(ghostNote?`, ${ghostNote}`:'')
    : `Cortical reference · ${ghostNote}`;
}
function showBundle(id){applyBundles(id?[id]:[]);if(id)revealInterior();}
/** Candidate pathway ids for a lesson group: an explicit side, else the control's side,
 * else BOTH sides — never a defaulted L. */
function candidateIds(group,side){
  const fam=group==='or'?'OR':group.toUpperCase();const s=side||currentHemisphere();
  return s?[`${fam}_${s}`]:[`${fam}_L`,`${fam}_R`];
}
/** Reflect the selection on the chips: pressed state, tint swatch in pick order, count, limit. */
// The palette follows the actual on-screen order, including changes
// triggered by inspecting one bundle. Direction colour has its own key.
function syncLessonKey(){
  const key=$('lessonBundleKey');
  if(!key)return;
  key.replaceChildren();
  key.hidden=!currentLesson||!selectedBundles.length||cinematic||scene.state.cinematic.tractDirectionColor;
  if(key.hidden)return;
  selectedBundles.forEach((id,i)=>{
    const item=document.createElement('span');
    item.textContent=id.replace(/_([LR])$/,' · $1');
    item.title=bundleLabel(id);
    item.style.setProperty('--key-tint',tintCss(tintForIndex(i)));
    key.append(item);
  });
}
function syncPicker(){
  syncLessonKey();
  const full=selectedBundles.length>=MAX_BUNDLES;
  for(const chip of document.querySelectorAll('#pathwayGroups .bundle-chip')){
    const i=selectedBundles.indexOf(chip.dataset.bundle),on=i>=0;
    chip.setAttribute('aria-pressed',String(on));chip.style.setProperty('--chip',on?tintCss(tintForIndex(i)):'');
    chip.disabled=!on&&full;
    chip.title=on?'Click to remove':full?`Limit of ${MAX_BUNDLES} pathways reached`:'Click to add';
  }
  $('pathwayCount').textContent=selectionCaption(selectedBundles.length);
  $('pathwayClear').disabled=!selectedBundles.length;
  const status=$('pathwayStatus');status.replaceChildren(document.createTextNode(full?`${MAX_BUNDLES} of ${MAX_BUNDLES} shown`:`${selectedBundles.length} of ${MAX_BUNDLES} shown`));
  syncFilterChip();
  const activeId=document.activeElement?.id;
  const selected=$('selectedPathways');selected.replaceChildren();
  for(const id of selectedBundles){const b=document.createElement('button');b.type='button';b.id=`remove-${id}`;
    b.textContent=`${bundleLabel(id)} ×`;b.setAttribute('aria-label',`Remove ${bundleLabel(id)}`);
    b.addEventListener('click',()=>togglePathway(id));selected.append(b);}
  if(activeId?.startsWith('remove-'))(document.getElementById(activeId)||selected.firstElementChild||$('pathwayFilter')).focus({preventScroll:true});
  if(catalog.length)applyPathwayFilter();
}
/** The Layers list mirrors the Find box: say so, with a way out. Never re-enters the filter. */
function syncFilterChip(){
  const q=$('pathwayFilter').value.trim(),status=$('pathwayStatus');let chip=$('pathwayFilterClear');
  if(!q){chip?.remove();return;}
  if(!chip){chip=document.createElement('button');chip.type='button';chip.id='pathwayFilterClear';chip.className='filter-chip';
    chip.addEventListener('click',()=>{$('pathwayFilter').value='';applyPathwayFilter();});status.append(document.createTextNode(' '),chip);}
  chip.textContent=`Filtered by “${q}” ×`;chip.setAttribute('aria-label',`Show all pathways (remove the filter “${q}”)`);
}
/** Manual chip click: toggle in the ordered set. A ghosted bundle that gets picked is promoted. */
function togglePathway(id){
  pauseForExploration();
  const next=toggleBundle(selectedBundles,id);
  if(next===selectedBundles)return; // limit refused the add; syncPicker already disabled the chip
  applyBundles(next,currentGhosts.filter(g=>g!==id));
  if(next.includes(id))revealInterior();
}
/** A search result means "take me to it": show the tract if needed, then focus it. Never removes. */
function goToPathway(id){
  if(selectionPanel.mode==='isolated'&&!selectedBundles.includes(id)){
    const prior=selectionPanel.preIsolateBundles;sendSelection({type:'RESTORE_ALL'});if(prior?.length)applyBundles(prior);
  }
  const next=ensureBundle(selectedBundles,id);
  if(!next.includes(id))return;
  if(next!==selectedBundles)applyBundles(next,currentGhosts.filter(g=>g!==id));
  revealInterior();inspectTract(id);
}
function applyPathwayFilter(){
  const q=$('pathwayFilter').value;
  const focusedResult=$('anatomyResults').contains(document.activeElement)?document.activeElement.id:null;
  for(const group of document.querySelectorAll('#pathwayGroups .picker-group')){
    const chips=[...group.querySelectorAll('.bundle-chip')];
    const keep=new Set(filterBundles(chips.map(c=>({id:c.dataset.bundle,label:c.dataset.label})),q,b=>b.label).map(b=>b.id));
    let any=false;for(const c of chips){c.hidden=!keep.has(c.dataset.bundle);any=any||!c.hidden;}
    for(const row of group.querySelectorAll('.pathway-row'))row.hidden=![...row.querySelectorAll('.bundle-chip')].some(c=>!c.hidden);
    group.hidden=!any;
  }
  const results=$('anatomyResults');results.replaceChildren();results.hidden=!q.trim();
  $('clearAnatomySearch').disabled=!q;
  syncFilterChip();
  if(!q.trim()){$('anatomySearchStatus').hidden=false;$('anatomySearchStatus').textContent='Search by name or code, for example arcuate, 44, Broca, MCA or default mode.';return;}
  const matches=searchAnatomy(catalog,q);
  const quickHits=Number($('anatomySearch')?.dataset.quickHits||0);
  $('anatomySearchStatus').hidden=!matches.length&&quickHits>0;
  $('anatomySearchStatus').textContent=matches.length?`${matches.length} anatomy matches${matches.length>40?' · first 40 shown; refine your search':''}.`
    :'No anatomy matches. Try a tract, parcel, network or artery.';
  for(const kind of ['Cortical parcels','Deep structures','White matter tracts','Resting-state networks','Arterial territories']){
    const group=matches.slice(0,40).filter(e=>e.kind===kind);if(!group.length)continue;
    const section=document.createElement('div'),heading=document.createElement('h3');heading.textContent=kind;section.append(heading);
    for(const entry of group){const b=document.createElement('button');b.type='button';b.textContent=entry.label;
      b.id=`anatomy-${kind.split(' ')[0]}-${entry.hemi||''}-${entry.id}`;
      if(kind==='White matter tracts'){const on=selectedBundles.includes(entry.id);b.setAttribute('aria-pressed',String(on));
        b.disabled=!on&&selectedBundles.length>=MAX_BUNDLES;b.textContent=`${on?'✓ ':''}${entry.label}`;}
      b.addEventListener('click',()=>{pauseForExploration();
        if(kind==='Cortical parcels')readRegion(entry.hemi,entry.id);
        else if(kind==='Deep structures')showDeep(scene.subMeta.structures.find(d=>d.id===entry.id));
        else if(kind==='Resting-state networks')applyWash(networkWash(networkSelection('focus',entry.id)));
        else if(kind==='Arterial territories')applyWash(arterialWash(arterialSelection('focus',entry.id,scene.arterialRows)));
        else goToPathway(entry.id);
        // The result is now on the atlas; the popover must not keep covering it.
        closeSearch({refocus:false});$('atlasCanvas').querySelector(':scope>canvas')?.focus({preventScroll:true});
      });section.append(b);}
    results.append(section);
  }
  if(focusedResult)document.getElementById(focusedResult)?.focus({preventScroll:true});
}
/** Apply a resolved scene (from resolveScene) to the live atlas: bundles+ghost, the region
 * set (first = focus, rest = secondary highlight), deep structures, surface and camera. */
function applySceneEffects(resolved,{authored=false,keepCamera=false}={}){
  setCinematic(false); // a Lesson Scene owns its teaching look
  applyBundles(resolved.bundleIds,resolved.ghostIds);
  if(resolved.regions.length){
    readRegion(resolved.regions[0].hemi,resolved.regions[0].id);
    scene.highlight(resolved.regions.slice(1));
  }else{
    clearPick();
  }
  scene.setDeep(resolved.deep);$('deepStructures').checked=resolved.deep;
  scene.setDeepHighlight(resolved.deepRegionIds,{focus:resolved.deepFocusIds||[]});
  if(resolved.surface!=null){scene.setSurface(resolved.surface);$('surfaceLevel').value=String(Math.round(resolved.surface*100));}
  // A Lesson Scene owns its teaching look: its network is the whole Wash, so an arterial wash turns off.
  if(resolved.network)applyWash(networkWash(resolved.network));
  if(resolved.lesion)scene.setLesion(resolved.lesion);
  if(!keepCamera){
    if(resolved.camera)scene.flyTo(authored?resolved.camera:{...resolved.camera,zoom:1,focus:true});
    else if(resolved.view)scene.setView(resolved.view==='top'?'superior':resolved.view);
  }
}
function applyStep(lesson,step,{authored=false,phase=currentPhase}={}){
  if(lesson&&!currentLesson&&!exploration)exploration=exploreSnapshot();
  currentStep=step;currentLesson=lesson;if(!step){lastResolvedTrace=false;$('lessonSceneStatus').hidden=true;restoreExploration({retain:true});return;}
  $('explorationStatus').hidden=true;
  const resolved=resolveTeachingScene(lesson,step,phase);
  const hemisphere=resolved.side??'both';$('atlasHemisphere').value=hemisphere;scene.setHemisphere(hemisphere);syncMedialLabel();
  applySceneEffects(resolved,{authored});
  if(resolved.bundleIds.length && exploreWantsLit({optedOut:litOptOut,lessonId:lesson.id,dissecting:klingler.active}))setCinematic(true);
  if(!resolved.regions.length&&resolved.bundleIds.length&&resolved.network.mode==='off'){
    $('pickedClass').textContent='Pathway reference';
    $('pickedName').textContent=resolved.bundleIds.length===1?bundleLabel(resolved.bundleIds[0]):`${resolved.bundleIds.length} pathways in comparison`;
  }
  lastResolvedTrace=resolved.trace;playing=lastResolvedTrace;motionUI();
  $('lessonSceneStatus').hidden=false;$('lessonSceneStatus').textContent='Lesson view, focus and neighbours';
  touchLock=touchLockTransition(touchLock,{type:'STEP_CHANGE'});
  compareView=compareViewTransition(compareView,{type:'STEP_CHANGE'});
  renderSelectionPanel();renderCompareAndTouch();
}
const isPhoneViewport=()=>matchMedia('(max-width:760px)').matches;
function renderCompareAndTouch(){
  const stage=document.querySelector('.atlas-stage');
  if(!stage)return;
  const lessonActive=Boolean(currentLesson&&currentStep);
  const phone=isPhoneViewport();
  const plateId=currentStep?.referencePlate||null;
  const plate=plateId?DISSECTION_PLATES[plateId]:null;
  const canvasToolActive=klingler.active||Boolean(slicePanel?.state()?.open);
  const compareMode=resolveCompareMode(compareView,{phase:currentPhase,hasPlate:Boolean(plate),isPhone:phone,canvasToolActive});
  stage.dataset.touchLock=touchLock.mode;
  stage.dataset.compareMode=compareMode;
  const shield=$('canvasTouchShield'),lockBtn=$('canvasTouchLock');
  const shieldOn=touchShieldActive(touchLock,{lessonActive,isPhone:phone})&&compareMode!=='plate';
  if(shield)shield.hidden=!shieldOn;
  if(lockBtn){
    const showLock=lessonActive&&phone&&compareMode!=='plate';
    lockBtn.hidden=!showLock;
    lockBtn.setAttribute('aria-pressed',String(touchLock.mode==='interactive'));
    lockBtn.textContent=touchLock.mode==='interactive'?'Done turning':'Turn the brain';
  }
  const tabs=$('compareTabs'),pane=$('comparePlatePane'),figA=$('figABadge');
  const showTabs=phone&&(compareMode==='atlas'||compareMode==='plate');
  if(tabs){
    tabs.hidden=!showTabs;
    for(const btn of tabs.querySelectorAll('[data-compare-tab]'))
      btn.setAttribute('aria-selected',String(btn.dataset.compareTab===(compareMode==='plate'?'plate':'atlas')));
  }
  if(figA)figA.hidden=compareMode!=='diptych';
  const showPane=compareMode==='diptych'||compareMode==='plate';
  if(pane){
    pane.hidden=!showPane;
    const key=showPane?`${currentLesson?.id}:${currentStep?.title}:${plateId}`:'';
    if(showPane&&key!==renderedCompareKey){
      renderedCompareKey=key;
      pane.replaceChildren();
      const fig=document.createElement('figure');fig.className='diptych-fig';
      const wrap=document.createElement('div');wrap.className='diptych-img-wrap';
      const tag=document.createElement('span');tag.className='fig-badge';tag.textContent='b';tag.setAttribute('aria-hidden','true');
      const img=dissectionPhoto(plateId,plate);img.loading='eager';
      const enlarge=document.createElement('button');enlarge.type='button';enlarge.className='diptych-enlarge';enlarge.textContent='Enlarge plate';
      enlarge.addEventListener('click',()=>{
        $('diptychPlateDialog')?.remove();
        const dlg=document.createElement('dialog');
        dlg.id='diptychPlateDialog';dlg.className='dissection-dialog';
        dlg.setAttribute('aria-labelledby','diptychDialogTitle');
        const head=document.createElement('div');head.className='dissection-dialog-head';
        const h2=document.createElement('h2');h2.id='diptychDialogTitle';h2.textContent=plate.title;
        const close=document.createElement('button');close.type='button';close.textContent='Close reference';close.addEventListener('click',()=>dlg.close());
        head.append(h2,close);
        const large=dissectionPhoto(plateId,plate);large.loading='eager';
        const pInd=document.createElement('p');pInd.textContent=DISSECTION_INDEPENDENCE;
        const pLim=document.createElement('p');pLim.textContent=plate.limits;
        dlg.append(head,large,pInd,pLim,dissectionCredit());
        dlg.addEventListener('close',()=>{dlg.remove();if(enlarge.isConnected)enlarge.focus();});
        document.body.append(dlg);
        dlg.showModal();close.focus();
      });
      wrap.append(img,tag,enlarge);
      const cap=document.createElement('figcaption');
      const strong=document.createElement('strong');strong.textContent='Fig. b ';
      const titleSpan=document.createElement('span');titleSpan.textContent=`${plate.title}. Untouched specimen photograph. `;
      cap.append(strong,titleSpan,dissectionCredit());
      fig.append(wrap,cap);
      pane.append(fig);
      const below=document.createElement('div');below.className='diptych-below';
      if(currentStep?.targets?.length){
        const leg=document.createElement('div');leg.className='diptych-legend';
        const h=document.createElement('h4');h.textContent='Compare structures';leg.append(h);
        const ol=document.createElement('ol');
        for(const [idx,t] of currentStep.targets.slice(0,4).entries()){
          const li=document.createElement('li');
          const num=document.createElement('span');num.className='diptych-num';num.textContent=String(idx+1);
          const lbl=document.createElement('span');lbl.textContent=t.label||t.id;
          li.append(num,lbl);ol.append(li);
        }
        leg.append(ol);below.append(leg);
      }
      if(currentStep?.question){
        const ask=document.createElement('div');ask.className='diptych-ask';
        const h=document.createElement('h4');h.textContent='Your turn';
        const q=document.createElement('p');q.textContent=currentStep.question;
        ask.append(h,q);below.append(ask);
      }
      pane.append(below);
    }else if(!showPane){renderedCompareKey='';$('diptychPlateDialog')?.remove();}
  }
}
function inspectLessonTarget(target){
  if(!currentLesson||!currentStep)return;
  const authored=resolveTeachingScene(currentLesson,currentStep,currentPhase);
  const focused=focusTeachingTarget(authored,target);
  $('explorationStatus').hidden=true;
  scene.setHemisphere(authored.side??'both');$('atlasHemisphere').value=authored.side??'both';syncMedialLabel();
  applySceneEffects(focused,{keepCamera:true});
  if(target.kind==='deep'||target.kind==='bundle'){
    $('pickedClass').textContent=target.kind==='deep'?'Deep structure':'Pathway';
    $('pickedName').textContent=target.label||target.id;
  }
  $('lessonSceneStatus').hidden=false;$('lessonSceneStatus').textContent=`Comparing ${target.label||target.id}, neighbours retained`;
  playing=false;motionUI();
}
function compareLecture(comparison,option){
  if(!currentLesson)return;
  const side=TEACHING_GUIDES[currentLesson.id].hemisphere;
  scene.setHemisphere(side);$('atlasHemisphere').value=side;syncMedialLabel();
  const resolved=resolveScene({scene:{...currentStep.scene,side,regions:option.regions||[],deep:false,deepRegions:[],network:option.network||'off',
    bundles:option.bundles||[],ghost:option.ghost||[],surface:option.network ? .8 : .14,camera:{view:comparison.view,tweenMs:0}}},side);
  applySceneEffects(resolved,{authored:true});
  $('pickedClass').textContent='Lecture comparison';$('pickedName').textContent=option.label;$('pickedDescription').textContent=comparison.note;
  $('explorationStatus').hidden=true;$('lessonSceneStatus').hidden=false;$('lessonSceneStatus').textContent=`Lecture comparison · ${option.label}. Restore returns to this relationship.`;
}
/** Render the Cortex state: the control's DOM and the scene's Peel and ghost cortex. The scene keeps both until Cinematic view draws them. */
function paintCortex(){
  const look=cortexLook(cortex),{slider}=look,box=$('cinematicPeel'),range=$('cinematicPeelRange');
  box.dataset.cortex=cortex.mode;box.dataset.open=String(cortex.open);
  for(const b of box.querySelectorAll('[data-cortex-mode]'))b.setAttribute('aria-pressed',String(b.dataset.cortexMode===cortex.mode));
  range.min=slider.min;range.max=slider.max;range.value=slider.value;range.disabled=!slider.enabled;range.closest('.cortex-level').hidden=!slider.enabled;
  $('cinematicPeelLabel').textContent=slider.label;$('cinematicPeelValue').textContent=slider.text;$('cinematicPeelHint').textContent=slider.hint;
  $('cortexToggle').setAttribute('aria-expanded',String(cortex.open));$('cortexSummary').textContent=cortexSummary(cortex);
  scene?.setPeel(look.peel);scene?.setGhost(look.ghost);
}
function sendCortex(event){const before=cortex;cortex=cortexTransition(cortex,event);if(cortex===before)return;paintCortex();if(cinematic)syncSceneURL({continuous:event.type==='level'});}
/** Cinematic view: Lit streamlines in Direction colour. Entry with nothing selected selects the entry set; the camera stays. */
function setCinematic(on){
  on=!!on;
  // Cinematic view and a Klingler step both own the cortex, so turning the lit view on ends the dissection first (QA 2026-12-07).
  if(on&&scene&&klingler.active)sendKlingler({type:'exit'});
  if(!scene||on===cinematic)return;cinematic=on;
  if(on&&slicePanel?.open)slicePanel.setOpen(false);
  // The Peel owns the cortex here, so the Layers surface level is neither changed nor used until exit.
  if(on)paintCortex();
  syncLessonKey();
  scene.setCinematic(on);
  if(on){const ids=cinematicEntryBundles(selectedBundles,scene.tractMeta.bundles.map(b=>b.id));
    if(ids!==selectedBundles)applyBundles(ids,currentGhosts);}
  $('atlasCinematic').setAttribute('aria-pressed',String(on));$('cinematicLegend').hidden=!(on||scene.state.cinematic.tractDirectionColor);
  const dirBtn=$('atlasDirectionColor');
  if(dirBtn){dirBtn.disabled=on;dirBtn.setAttribute('aria-pressed',String(on||scene.state.cinematic.tractDirectionColor));}
  if(!on&&selectedBundles.length&&Number($('surfaceLevel').value)>65){$('surfaceLevel').value='25';scene.setSurface(0.25);}
  $('cinematicPeel').hidden=!on;$('surfaceLevel').disabled=on;
  motionUI();syncURL();
}
/** Explore's default look. Brought back when a lesson, a case or a dissection hands the scene back, unless the learner opted out. */
function relightExplore(){if(currentLesson||!exploreWantsLit({optedOut:litOptOut,dissecting:klingler.active}))return;
  revealInterior(); // the Layers level under the lit view must show the interior, or leaving it later would hide the selected Bundles under an opaque cortex
  setCinematic(true);}
let klingler=INITIAL_KLINGLER,klinglerReturn=null;
function ensureKlinglerHud(){
  const hud=$('klinglerHud');
  if(!hud||hud.childElementCount)return hud;
  hud.innerHTML='<div class="klingler-top"><span class="klingler-kicker">Klingler stepwise dissection</span><div class="klingler-actions"><div class="klingler-hemi" role="group" aria-label="Dissection hemisphere"><button type="button" data-klingler-hemi="L" aria-pressed="true">L</button><button type="button" data-klingler-hemi="R" aria-pressed="false">R</button></div><button type="button" id="klinglerDec" aria-pressed="false">DEC</button><button type="button" id="klinglerMore" class="klingler-more" aria-expanded="false" aria-controls="klinglerSteps klinglerNote">Notes</button><button type="button" id="klinglerExit" aria-label="Exit Klingler dissection">Exit</button></div></div><div id="klinglerSteps" class="klingler-steps" role="tablist" aria-label="Dissection depth strata"></div><div class="klingler-body"><div class="klingler-copy"><p id="klinglerDepth" class="klingler-depth"></p><h3 id="klinglerTitle"></h3><p id="klinglerNote" class="klingler-note"></p></div><div class="klingler-nav"><button type="button" id="klinglerPrev">Shallower</button><button type="button" id="klinglerNext">Deeper</button></div></div>';
  $('klinglerPrev').addEventListener('click',()=>sendKlingler({type:'prev'}));
  $('klinglerNext').addEventListener('click',()=>sendKlingler({type:'next'}));
  $('klinglerDec').addEventListener('click',()=>sendKlingler({type:'dec'}));
  $('klinglerExit').addEventListener('click',()=>sendKlingler({type:'exit'}));
  // Phone width: the HUD stays a compact bar over the stage; Notes opens the strata and the text (QA 2026-12-07).
  $('klinglerMore').addEventListener('click',e=>{const open=hud.dataset.expanded!=='true';hud.dataset.expanded=String(open);e.currentTarget.setAttribute('aria-expanded',String(open));});
  for(const b of hud.querySelectorAll('[data-klingler-hemi]'))b.addEventListener('click',()=>sendKlingler({type:'hemi',hemi:b.dataset.klinglerHemi}));
  return hud;
}
function renderKlinglerUI(){
  const hud=ensureKlinglerHud();if(!hud)return;
  hud.hidden=!klingler.active;
  $('atlasKlingler')?.setAttribute('aria-pressed',String(klingler.active));
  if(!klingler.active)return;
  const layer=klinglerLayer(klingler);
  $('klinglerDepth').textContent=`${layer.hemi==='L'?'Left':'Right'} hemisphere · ${layer.depth}`;
  $('klinglerTitle').textContent=layer.title;
  const publication=document.createElement('a');
  publication.href=`https://pubmed.ncbi.nlm.nih.gov/${layer.pmid}/`;
  publication.textContent=`PMID ${layer.pmid}`;
  publication.target='_blank';
  publication.rel='noopener noreferrer';
  $('klinglerNote').replaceChildren(layer.note+' ',publication);
  $('klinglerPrev').disabled=klingler.step===0;
  $('klinglerNext').disabled=klingler.step===KLINGLER_STRATA.length-1;
  $('klinglerDec').setAttribute('aria-pressed',String(klingler.dec));
  for(const b of hud.querySelectorAll('[data-klingler-hemi]'))b.setAttribute('aria-pressed',String(b.dataset.klinglerHemi===klingler.hemi));
  const tabs=$('klinglerSteps');
  if(!tabs.childElementCount){
    for(const s of KLINGLER_STRATA){
      const b=document.createElement('button');b.type='button';b.role='tab';b.dataset.klinglerStep=String(s.step);
      b.textContent=`${s.step+1} ${s.short}`;b.addEventListener('click',()=>sendKlingler({type:'step',step:s.step}));
      tabs.append(b);
    }
  }
  for(const b of tabs.children)b.setAttribute('aria-selected',String(Number(b.dataset.klinglerStep)===klingler.step));
}
function applyKlinglerScene({orient=false}={}){
  if(!scene||!klingler.active)return;
  const layer=klinglerLayer(klingler);
  if(cinematic)setCinematic(false);
  $('atlasHemisphere').value=layer.hemi;scene.setHemisphere(layer.hemi);syncMedialLabel();
  $('surfaceLevel').value=String(layer.surface);scene.setSurface(layer.surface/100);
  $('deepStructures').checked=layer.deep;scene.setDeep(layer.deep);
  scene.setTractDirectionColor(klingler.dec);
  $('atlasDirectionColor')?.setAttribute('aria-pressed',String(klingler.dec));
  $('cinematicLegend').hidden=!klingler.dec;
  applyBundles(layer.bundles,layer.ghost);
  if(orient)scene.setView(layer.view);
}
function sendKlingler(event){
  const prev=klingler;
  klingler=klinglerTransition(klingler,event);
  if(!prev.active&&klingler.active&&scene){
    klinglerReturn={hemi:$('atlasHemisphere').value,surface:Number($('surfaceLevel').value),deep:$('deepStructures').checked,
      bundles:[...selectedBundles],ghosts:[...currentGhosts],dec:scene.state.cinematic.tractDirectionColor,mode:workspace.mode,expanded:workspace.expanded,selection:selectionPanel};
    setMode('explore');if(!workspace.expanded)sendWorkspace({type:'expand'});
    renderKlinglerUI();renderSelectionPanel();renderCompareAndTouch();applyKlinglerScene({orient:true});syncURL();return;
  }
  if(prev.active&&!klingler.active&&scene){
    renderKlinglerUI();
    if(klinglerReturn){
      $('atlasHemisphere').value=klinglerReturn.hemi;scene.setHemisphere(klinglerReturn.hemi);syncMedialLabel();
      $('surfaceLevel').value=String(klinglerReturn.surface);scene.setSurface(klinglerReturn.surface/100);
      $('deepStructures').checked=klinglerReturn.deep;scene.setDeep(klinglerReturn.deep);
      scene.setTractDirectionColor(klinglerReturn.dec);
      $('atlasDirectionColor')?.setAttribute('aria-pressed',String(klinglerReturn.dec));
      $('cinematicLegend').hidden=!(cinematic||klinglerReturn.dec);
      const savedSel=klinglerReturn.selection;
      applyBundles(klinglerReturn.bundles,klinglerReturn.ghosts);
      if(savedSel)sendSelection({type:'RESTORE_SNAPSHOT',snapshot:savedSel});
      if(klinglerReturn.mode&&workspace.mode!==klinglerReturn.mode)setMode(klinglerReturn.mode);
      if(workspace.expanded!==klinglerReturn.expanded)sendWorkspace({type:'expand'});
      klinglerReturn=null;
    }
    syncURL();
    relightExplore();
    renderSelectionPanel();renderCompareAndTouch();
    return;
  }
  renderKlinglerUI();
  applyKlinglerScene({orient:event.type==='hemi'});
  syncURL();
}
/** Explore's scene, kept while a Lesson owns the atlas. The scene snapshot has no arterial layer, so the Wash rides along. */
const exploreSnapshot=()=>({...scene.snapshot(),wash:washOf(scene.state),selection:selectionPanel});
function pauseForExploration(){
  playing=false;motionUI();
  $('explorationStatus').hidden=!currentLesson;
  $('lessonSceneStatus').hidden=true;
  $('explorationStatus').textContent='Free inspection. Restore scene returns to the authored relationship.';
}
function restoreExploration({retain=false}={}){
  if(!exploration)return;
  if(cinematic)setCinematic(false); // restore into the layered scene, as before; the lit default comes back at the end
  scene.restore(exploration);
  $('atlasHemisphere').value=exploration.hemisphere;$('surfaceLevel').value=String(exploration.surface*100);
  $('deepStructures').checked=exploration.deepVisible;if(exploration.selected)readRegion(exploration.selected.hemi,exploration.selected.id);else clearPick();
  if(!exploration.selected&&exploration.deepHighlight?.length===1){
    const d=scene.subMeta.structures.find(d=>d.id===exploration.deepHighlight[0]);if(d)showDeep(d,{reveal:false});
  }
  scene.highlight(exploration.highlighted||[]);scene.setDeepHighlight(exploration.deepHighlight||[]);scene.setDeep(exploration.deepVisible);
  applyWash(exploration.wash);
  const savedSel=exploration.selection;
  applyBundles(exploration.bundles||[],exploration.ghostBundles||[]);
  if(savedSel)sendSelection({type:'RESTORE_SNAPSHOT',snapshot:savedSel});
  playing=false;if(!retain)exploration=null;
  $('explorationStatus').hidden=true;syncMedialLabel();
  relightExplore();motionUI(); // the lit default returns unless the learner opted out; a lesson that is still open keeps its own look
}
/** Workspace mode (atlas_workspace.js): the machine decides, this renders. Handlers only send events. */
let workspace=INITIAL_WORKSPACE;
// Whether the stylesheet floats the drawer over the page (an overlay) rather than docking it as a column.
const drawerOverlay=()=>['fixed','absolute'].includes(getComputedStyle($('anatomyDrawer')).position);
function renderWorkspace(){
  const {mode,expanded,drawerOpen}=workspace;
  document.body.dataset.mode=mode;document.body.dataset.expanded=String(expanded);
  document.body.dataset.drawer=drawerOf(workspace,drawerOverlay()); // after data-mode: the stylesheet docks by mode
  $('expandAnatomy').setAttribute('aria-pressed',String(expanded));
  $('expandAnatomy').textContent=expanded?(mode==='explore'?'Show layers':mode==='library'?'Show lessons':'Back to lesson'):'Expand';
  $('anatomyDrawer').open=drawerOpen;
  $('atlasWorkspace').dataset.lessonHidden=String(mode==='explore');$('toggleLesson').setAttribute('aria-expanded',String(mode!=='explore'));
  $('learnHome').setAttribute('aria-current',mode==='explore'?'false':'page');$('toggleLesson').setAttribute('aria-current',mode==='explore'?'page':'false');
  renderSelectionPanel();
}
function sendWorkspace(event){workspace=workspaceTransition(workspace,event);renderWorkspace();}
function setMode(mode){
  // Capture before the library changes the canvas aspect ratio and auto-framing.
  if(mode==='library'&&workspace.mode==='explore'&&!exploration&&scene)exploration=exploreSnapshot();
  sendWorkspace({type:'mode',mode});
}
renderWorkspace();
$('learnHome').addEventListener('click',()=>player?.library());
$('toggleLesson').addEventListener('click',()=>player?.explore());
$('lessonProfile').addEventListener('change',()=>setProfile($('lessonProfile').value));
function closeSearch({refocus=true}={}){
  if($('anatomySearch').hidden)return;
  $('anatomySearch').hidden=true;$('openAnatomySearch').setAttribute('aria-expanded','false');
  if(refocus)$('openAnatomySearch').focus();
}
$('openAnatomySearch').addEventListener('click',()=>{const open=$('anatomySearch').hidden;
  if(open){$('anatomySearch').hidden=false;$('openAnatomySearch').setAttribute('aria-expanded','true');$('pathwayFilter').focus();}
  else closeSearch();});
$('openAtlasTools').addEventListener('click',()=>{const docked=drawerOf(workspace,drawerOverlay())==='docked';sendWorkspace({type:'tools',overlay:drawerOverlay()});if(docked)$('atlasArea').focus({preventScroll:false});});
// The summary is a heading while the drawer is docked and a toggle while it floats: the machine decides, never the native toggle.
$('anatomyDrawer').querySelector(':scope>summary').addEventListener('click',event=>{event.preventDefault();sendWorkspace({type:'summary',overlay:drawerOverlay()});});
$('anatomyDrawer').addEventListener('toggle',()=>{$('openAtlasTools').setAttribute('aria-expanded',String($('anatomyDrawer').open));});
// The skip link moves focus itself; following its fragment would add a history entry and fire popstate.
document.querySelector('.skip-link').addEventListener('click',event=>{event.preventDefault();sendWorkspace({type:'skip'});$('atlasControls').focus();});
const viewMenu=document.querySelector('.atlas-view-menu');
// Keyboard users need a visible starting point after the active button is folded away.
function closeViews(){viewMenu.open=false;viewMenu.querySelector('summary').focus({preventScroll:true});}
document.addEventListener('pointerdown',event=>{if(viewMenu.open&&!viewMenu.contains(event.target))viewMenu.open=false;});
document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;
  if(viewMenu.open)closeViews();
  else if(!$('anatomySearch').hidden)closeSearch();
  else if(drawerOf(workspace,drawerOverlay())==='open'){sendWorkspace({type:'escape',overlay:drawerOverlay()});$('openAtlasTools').focus();}
});
$('expandAnatomy').addEventListener('click',()=>sendWorkspace({type:'expand'}));
$('tracePlay').addEventListener('click',()=>{playing=!playing;motionUI();});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',motionUI);
// Copy link (in the Views menu, so the default toolbar and its pixel baselines stay unchanged): Clipboard API where allowed, else a hidden input + execCommand; announced in the polite status line.
$('atlasCopyLink').addEventListener('click',async()=>{
  if(scene)syncURL();
  const url=location.href;let ok=false;
  try{await navigator.clipboard.writeText(url);ok=true;}catch{
    const t=document.createElement('input');t.value=url;t.setAttribute('aria-hidden','true');t.className='sr-only';document.body.append(t);t.select();
    try{ok=document.execCommand('copy');}catch{}t.remove();}
  $('linkStatus').textContent=ok?'Link copied':'Could not copy the link. Copy it from the address bar.';
  setTimeout(()=>{$('linkStatus').textContent='';},4000);
  closeViews();});
$('atlasFit').addEventListener('click',()=>{scene?.setView(scene.state.view);});
$('atlasCinematic').addEventListener('click',()=>{litOptOut=cinematic;setCinematic(!cinematic);closeViews();});
$('atlasKlingler')?.addEventListener('click',()=>{sendKlingler({type:klingler.active?'exit':'enter',step:klingler.active?klingler.step:1});closeViews();});
$('atlasDirectionColor')?.addEventListener('click',()=>{if(!scene)return;const next=$('atlasDirectionColor').getAttribute('aria-pressed')!=='true';$('atlasDirectionColor').setAttribute('aria-pressed',String(next));scene.setTractDirectionColor(next);syncLessonKey();$('cinematicLegend').hidden=!(cinematic||next);closeViews();});
// The level applies on every input, with no easing, so prefers-reduced-motion needs no separate path. Glass and Solid are written to the URL, the Peel percent is not.
$('cinematicPeelRange').addEventListener('input',()=>sendCortex({type:'level',value:$('cinematicPeelRange').value}));
for(const b of document.querySelectorAll('[data-cortex-mode]'))b.addEventListener('click',()=>sendCortex({type:'mode',mode:b.dataset.cortexMode}));
$('cortexToggle').addEventListener('click',()=>sendCortex({type:'toggle'}));
$('cinematicPeel').addEventListener('keydown',e=>{if(e.key==='Escape'&&cortex.open){sendCortex({type:'toggle'});$('cortexToggle').focus();}}); // Esc folds the phone disclosure
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{
  if(b.dataset.view==='medial'&&$('atlasHemisphere').value==='both'){
    $('atlasHemisphere').value='L';scene?.setHemisphere('L');if(currentPick)readRegion('L',currentPick.id);syncURL();}
  scene?.setView(b.dataset.view);
  closeViews();
}));

let wheelHintTimer=0,wheelHintActive=false;
function showWheelHint(){
  const tip=$('atlasHover');
  tip.textContent='Pinch or Ctrl + scroll to zoom';
  tip.style.left='';tip.style.top='';tip.hidden=false;wheelHintActive=true;
  clearTimeout(wheelHintTimer);
  wheelHintTimer=setTimeout(()=>{wheelHintActive=false;tip.hidden=true;},1600);
}
try{
  scene=await createAtlasScene($('atlasCanvas'),{scrollZoom:'modifier',onWheelHint:showWheelHint,
    onStatus:(text,{ready=false}={})=>{const status=$('atlasLoading');status.textContent=text;status.hidden=ready;},
    onHover:(pick,pointer)=>{const tip=$('atlasHover');
      if(pick){clearTimeout(wheelHintTimer);wheelHintActive=false;}
      else if(wheelHintActive)return;
      tip.hidden=!pick;if(!pick)return;
      tip.textContent=pick.bundle?`${bundleLabel(pick.bundle)}, streamline ${pick.streamline+1} of ${pick.total}, click to inspect`
        :pick.deep?`${pick.deep.name} · ${pick.deep.hemisphere==='L'?'left':'right'}`
        :`${regionIdentity(scene.surfaceMeta,pick.hemi,pick.id).code}, ${pick.hemi==='L'?'left':'right'} · click to select`;
      if(pointer){const rect=$('atlasCanvas').getBoundingClientRect();
        tip.style.left=`${Math.max(8,Math.min(pointer.x-rect.left+14,rect.width-tip.offsetWidth-8))}px`;
        tip.style.top=`${Math.max(8,Math.min(pointer.y-rect.top+14,rect.height-tip.offsetHeight-8))}px`;}
    },
    onPick:pick=>{
      if(currentLesson){inspectLessonTarget(
        pick.bundle?{kind:'bundle',id:pick.bundle.replace(/_[LR]$/,''),label:bundleLabel(pick.bundle)}
          :pick.deep?{kind:'deep',id:pick.deep.id.replace(/-(lh|rh)$/,''),label:pick.deep.name}
          :{kind:'parcel',id:pick.id,label:regionIdentity(scene.surfaceMeta,pick.hemi,pick.id).code});}
      else{pick.bundle?inspectTract(pick.bundle):pick.deep?showDeep(pick.deep):readRegion(pick.hemi,pick.id,pick.vertex);}
    },onInteraction:()=>{playing=false;motionUI();},
    onView:({hemisphere,view})=>{const label=`${hemisphere==='both'?'Both hemispheres':hemisphere==='L'?'Left hemisphere':'Right hemisphere'}, ${viewName(hemisphere,view)}`;const el=$('sceneOrientation');if(el){el.textContent=label;el.title=label;}}});
  $('atlasLoading').hidden=true;
  const area=$('atlasArea');area.replaceChildren(option('','Choose an area…'));
  const paired=option('','Both hemispheres');paired.id='atlasPairedArea';paired.hidden=true;area.append(paired);
  for(const h of ['L','R']){
    const sideLabel=h==='L'?'Left':'Right';
    const buckets=new Map(PARCEL_GROUPS.map(g=>[g,[]]));
    const sortedIds=Object.keys(scene.surfaceMeta.sets.glasser.regions[h]).sort((a,b)=>
      regionIdentity(scene.surfaceMeta,h,Number(a)).code.localeCompare(regionIdentity(scene.surfaceMeta,h,Number(b)).code,undefined,{numeric:true}));
    for(const id of sortedIds){
      const r=regionIdentity(scene.surfaceMeta,h,Number(id));
      const groupName=parcelRegionGroup(r.code);
      const name=parcelDisplayName(r.code);
      buckets.get(groupName).push({id,label:`${h} · ${r.code}${name?`, ${name}`:''}`});
    }
    for(const [groupName,items] of buckets){
      if(!items.length)continue;
      const group=document.createElement('optgroup');group.label=`${sideLabel} · ${groupName}`;
      for(const item of items)group.append(option(`${h}:${item.id}`,item.label));
      area.append(group);
    }
  }area.disabled=false;
  area.addEventListener('change',()=>{if(!area.value)return;const [h,id]=area.value.split(':');
    pauseForExploration();
    if($('atlasHemisphere').value!=='both'){$('atlasHemisphere').value=h;scene.setHemisphere(h);}readRegion(h,Number(id));});
  // Yeo-7 networks: options + legend from the pure table; disabled when the set is absent.
  const netSel=$('atlasNetworks'),legend=$('networkLegend');
  if(scene.hasNetworks()){
    netSel.append(option('all','Yeo-7 · all networks'));
    for(const n of YEO7){netSel.append(option(String(n.id),networkLabel(n.id)));
      const li=document.createElement('li');li.dataset.id=String(n.id);
      const sw=document.createElement('i');sw.style.background=rgbCss(n.rgb);li.append(sw,document.createTextNode(networkLabel(n.id)));legend.append(li);}
    netSel.disabled=false;
    netSel.addEventListener('change',()=>{pauseForExploration();
      const v=netSel.value;applyWash(networkWash(v==='off'?networkSelection('off'):v==='all'?networkSelection('all'):networkSelection('focus',Number(v))));});
  }
  // Arterial territories: options + legend from the installed table; disabled when the set is absent.
  const artSel=$('atlasArterial'),artLegend=$('arterialLegend');
  if(scene.hasArterial()){
    artSel.append(option('all','All four territories'));
    for(const r of scene.arterialRows){artSel.append(option(String(r.id),arterialLabel(scene.arterialRows,r.id)));
      const li=document.createElement('li');li.dataset.id=String(r.id);
      const sw=document.createElement('i');sw.style.background=rgbCss(r.rgb);li.append(sw,document.createTextNode(arterialLabel(scene.arterialRows,r.id)));artLegend.append(li);}
    artSel.disabled=false;
    artSel.addEventListener('change',()=>{pauseForExploration();
      const v=artSel.value;applyWash(arterialWash(v==='off'?arterialSelection('off'):v==='all'?arterialSelection('all'):arterialSelection('focus',Number(v),scene.arterialRows)));});
  }
  $('atlasHemisphere').value=initial.hemi;scene.setHemisphere(initial.hemi);syncMedialLabel();
  $('atlasHemisphere').addEventListener('change',()=>{
    const h=$('atlasHemisphere').value;scene.setHemisphere(h);
    pauseForExploration();
    if(currentPick)readRegion(h,currentPick.id);
    else if(currentDeep&&h!=='both'){
      const mirrored=scene.subMeta.structures.find(d=>d.name===currentDeep.name&&d.hemisphere===h);
      if(mirrored)showDeep(mirrored);
    }
    if(h!=='both')scene.setView(h==='L'?'left':'right');
    if(currentStep&&['L','R'].includes(currentStep.scene.side)){
      $('explorationStatus').hidden=false;
      $('explorationStatus').textContent=`Exploring ${h==='both'?'both hemispheres':h==='L'?'the left hemisphere':'the right hemisphere'} · this lesson's evidence is ${currentStep.scene.side==='L'?'left':'right'}-sided.`;
    }
    syncMedialLabel();syncURL();});
  // Multi-bundle chip picker, grouped by the atlas manifest's own `group` field (Association/
  // Cerebellum/Commissural/Cranial nerve/Projection) so every shipped bundle is reachable. No
  // separate "brainstem" bucket exists in the shipped metadata (CBT/DRTT/RST/ML are Projection).
  const groups=$('pathwayGroups');groups.replaceChildren();
  const pathwayGroups=new Map();
  for(const family of pathwayFamilies(scene.tractMeta.bundles,bundleLabel)){
    if(!pathwayGroups.has(family.group)){const g=document.createElement('div');g.className='picker-group';
      const title=document.createElement('h3');title.textContent=family.group;g.append(title);pathwayGroups.set(family.group,g);groups.append(g);}
    const row=document.createElement('div');row.className='pathway-row';const name=document.createElement('span');name.textContent=family.label;row.append(name);
    for(const b of family.bundles){
    const chip=document.createElement('button');chip.type='button';chip.className='bundle-chip';chip.dataset.bundle=b.id;
    chip.dataset.label=bundleLabel(b.id);chip.setAttribute('aria-pressed','false');chip.setAttribute('aria-label',bundleLabel(b.id));
    const dot=document.createElement('i');dot.setAttribute('aria-hidden','true');chip.append(dot,document.createTextNode(/_[LR]$/.test(b.id)?b.id.slice(-1):'Show'));
    chip.addEventListener('click',()=>togglePathway(b.id));row.append(chip);
    }pathwayGroups.get(family.group).append(row);
  }
  catalog=anatomyCatalog(scene.surfaceMeta,scene.tractMeta,scene.subMeta,bundleLabel,bundleAliases,
    {networks:scene.hasNetworks()?YEO7:[],arterial:scene.hasArterial()?scene.arterialRows:[]});
  document.addEventListener('hodos:quick-select',event=>{
    const {k,b,id,kind=k,bundleIds=b,code=id}=event.detail||{};
    if(kind==='tract'&&Array.isArray(bundleIds)){
      const ids=tractsFromSearch(bundleIds.join(','),scene.tractMeta.bundles.map(b=>b.id),MAX_BUNDLES);
      if(!ids.length)return;
      pauseForExploration();applyBundles(ids,currentGhosts);revealInterior();inspectTract(ids[0]);
    }else if(kind==='parcel'&&typeof code==='string'){
      const [,side,parcel]=/^(?:([LR])_)?(.+?)(?:_ROI)?$/i.exec(code)||[];
      const matches=catalog.filter(p=>p.kind==='Cortical parcels'&&p.code.toLowerCase()===parcel?.toLowerCase()
        &&(!side||p.hemi===side.toUpperCase()));
      const pick=matches.find(p=>p.hemi===currentHemisphere())||matches[0];
      if(!pick)return;
      const paired=!side&&!currentHemisphere()&&matches[1]?.id===pick.id;
      pauseForExploration();readRegion(paired?'both':pick.hemi,pick.id);
    }else return;
    event.preventDefault();
    closeSearch({refocus:false});$('atlasCanvas').querySelector(':scope>canvas')?.focus({preventScroll:true});
  });
  $('pathwayFilter').disabled=false;$('pathwayFilter').addEventListener('input',applyPathwayFilter);
  $('clearAnatomySearch').addEventListener('click',()=>{$('pathwayFilter').value='';applyPathwayFilter();$('pathwayFilter').focus();});applyPathwayFilter();
  $('pathwayClear').addEventListener('click',()=>{pauseForExploration();applyBundles([],currentGhosts);});
  const surfaceLevel=$('surfaceLevel');
  surfaceLevel.addEventListener('input',()=>{pauseForExploration();scene.setSurface(Number(surfaceLevel.value)/100);syncSceneURL({continuous:true});});
  surfaceLevel.addEventListener('change',syncURL);
  $('deepStructures').addEventListener('change',()=>{pauseForExploration();const show=$('deepStructures').checked;
    if(!show&&currentDeep)clearPick();scene.setDeep(show);if(show)revealInterior();});
  const sub=scene.subMeta;
  for(const d of sub.structures)$('deepRegion').append(option(d.id,`${d.hemisphere} · ${d.name}`));
  $('deepRegion').addEventListener('change',()=>{const entry=sub.structures.find(d=>d.id===$('deepRegion').value);if(!entry)return;
    pauseForExploration();
    $('deepStructures').checked=true;scene.setDeep(true);showDeep(entry);});
  const requestedH=new URLSearchParams(location.search).get('areaHemi');
  // S-5: no pick is asserted at boot unless the URL names one; nothing pre-fills "Left · area 4".
  if(new URLSearchParams(location.search).has('area')){
    readRegion(['L','R','both'].includes(requestedH)?requestedH:initial.hemi,initial.area);
  }else clearPick();
  applyWash(washFromSearch(bootParams.toString(),scene.arterialRows));
  applyBundles([]);setProfile(profile);
  let camTimer=0;scene.onCameraRest(()=>{clearTimeout(camTimer);camTimer=setTimeout(syncURL,300);}); // never per frame
  const bootExplore=!bootParams.has('lesson')&&!bootParams.has('case'),bootCinematic=bootExplore&&bootCinematicFromSearch(bootParams);
  if(bootExplore)litOptOut=!bootCinematic; // view=layers, or a link that describes a layered scene
  const deepFromUrl=scene.subMeta.structures.find(d=>d.id===bootParams.get('deep'));if(deepFromUrl)showDeep(deepFromUrl,{reveal:false});
  // Deep link (Explore only): lesson/case own the scene, so they win. Bad values are ignored silently.
  const bootCam=bootExplore?cameraFromSearch(bootParams.get('cam')):null;
  const bootTracts=bootExplore?tractsFromSearch(bootParams.get('tracts'),scene.tractMeta.bundles.map(b=>b.id),MAX_BUNDLES):[];
  if(bootExplore){
    if(bootTracts.length)applyBundles(bootTracts);
    if(bootCam)scene.setCamera(bootCam);
  }
  slicePanel=mountSlicePanel($('slicePanel'),{scene,onChange:syncSceneURL});
  if(bootExplore&&!bootCinematic){
    const level=surfaceFromSearch(bootParams.get('surface'))??Number(surfaceLevel.defaultValue);
    surfaceLevel.value=String(level);scene.setSurface(level/100);
  }
  const bootSlice=bootCinematic?null:sliceFromSearch(bootParams.get('slice'));
  if(bootSlice)slicePanel.applyState(bootSlice,{face:bootExplore&&!bootCam});
  for(const b of document.querySelectorAll('[data-slice-open]'))b.addEventListener('click',()=>{
    litOptOut=true;if(klingler.active)sendKlingler({type:'exit'});setCinematic(false);slicePanel.setAxis(b.dataset.sliceOpen);slicePanel.setOpen(true);renderCompareAndTouch();closeViews();});
  $('slicePanel').querySelector('[data-slice-close]').addEventListener('click',()=>{slicePanel.setOpen(false);renderCompareAndTouch();viewMenu.querySelector('summary').focus();});
  player=mountAnatomyLessons($('lessonPanel'),{
    readOnlyProgress:caseReference,
    onStep:applyStep,
    onPhase:(lesson,step,phase)=>{
      const prevPhase=currentPhase;
      currentPhase=phase;
      if(!lesson){touchLock=touchLockTransition(touchLock,{type:'EXIT_LESSON'});}
      if(prevPhase!==phase)compareView=compareViewTransition(compareView,{type:'PHASE_CHANGE'});
      renderCompareAndTouch();
    },
    onMode:setMode,onInspect:inspectLessonTarget,onCompare:compareLecture,
    onRestore:()=>applyStep(currentLesson,currentStep),onExplore:restoreExploration,
  });
  $('canvasTouchLock')?.addEventListener('click',()=>{touchLock=touchLockTransition(touchLock,{type:'TOGGLE'});renderCompareAndTouch();});
  const compareTabButtons=[...document.querySelectorAll('#compareTabs [data-compare-tab]')];
  for(const [idx,btn] of compareTabButtons.entries()){
    btn.addEventListener('click',()=>{compareView=compareViewTransition(compareView,{type:'TAB',tab:btn.dataset.compareTab});renderCompareAndTouch();});
    btn.addEventListener('keydown',e=>{
      if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
      e.preventDefault();
      const next=compareTabButtons[(idx+(e.key==='ArrowRight'?1:-1)+compareTabButtons.length)%compareTabButtons.length];
      compareView=compareViewTransition(compareView,{type:'TAB',tab:next.dataset.compareTab});renderCompareAndTouch();next.focus();
    });
  }
  const phoneMQ=matchMedia('(max-width:760px)');
  phoneMQ.addEventListener?.('change',renderCompareAndTouch);
  renderCompareAndTouch();
  scene.setProfile(profile);motionUI();
  // Explore loads its linked look here. Lessons apply their scene in applyStep.
  if(bootCinematic){
    cortex=cortexTransition(cortex,{type:'load',state:cortexFromSearch(bootParams)}); // `cortex=glass&opacity=22`; setCinematic paints it before the first lit frame
    revealInterior(); // as in relightExplore: leaving the lit view must not leave an opaque cortex over the selected Bundles
    setCinematic(true);
  }
  if(bootExplore&&bootTracts.length&&!bootParams.has('area'))inspectTract(bootTracts[0]);
  if(bootParams.has('dissect')&&!bootParams.has('lesson')){
    const rawStep=Number(bootParams.get('dissect'));
    sendKlingler({type:'enter',step:Number.isFinite(rawStep)?rawStep:1,hemi:bootParams.get('hemi')==='R'?'R':'L'});
  }
  // Case Conference reference: `?case=<id>` places that case's fictional lesion marker and its
  // authored focus set. Nothing is persisted; the marker is illustrative (case_lesions.js).
  const caseLesion=CASE_LESIONS[bootParams.get('case')];
  if(caseLesion&&!bootParams.has('lesson')){
    authoredLink=true;
    $('atlasHemisphere').value=caseLesion.side;scene.setHemisphere(caseLesion.side);syncMedialLabel();
    applySceneEffects(resolveScene({scene:{...DEFAULT_SCENE,...lesionScene(caseLesion)}},caseLesion.side),{authored:true});
    $('lessonSceneStatus').hidden=false;$('lessonSceneStatus').textContent=`Fictional lesion marker · ${caseLesion.label}. ${LESION_NOTE}`;
  }
  syncURL();
  window.addEventListener('popstate',event=>{const search=location.search,s=atlasSelectionFromSearch(search),q=new URLSearchParams(search),ah=q.get('areaHemi');
    const now=player.controller.state,then=lessonStateFromSearch(search);
    const readingChanged=now.lessonId!==then.lessonId||now.step!==then.step||now.phase!==then.phase;
    profile=s.profile;document.body.dataset.profile=profile;$('lessonProfile').value=profile;scene.setProfile(profile);
    // Same Reading in a Lesson (a fragment-only entry): the URL's Explore keys describe the kept Explore, not the scene.
    if(!readingChanged&&now.lessonId){motionUI();return;}
    $('atlasHemisphere').value=s.hemi;scene.setHemisphere(s.hemi);
    // Clear the current lesson before rebuilding the Explore snapshot from the URL.
    currentLesson=null;currentStep=null;exploration=null;
    if(then.lessonId)litOptOut=lessonLayersOptOut(q,event.state);
    if(q.has('area')&&['L','R','both'].includes(ah)){
      readRegion(ah,s.area);
    }else clearPick();
    const d=scene.subMeta.structures.find(d=>d.id===q.get('deep'));if(d)showDeep(d);
    applyWash(washFromSearch(search,scene.arterialRows));
    if(readingChanged){player.restore(search);player.refresh({restoreView:true});}
    // Back to an Explore entry: its own `view` decides, as at boot.
    if(readingChanged&&!then.lessonId){litOptOut=!bootCinematicFromSearch(q);if(!litOptOut){cortex=cortexTransition(cortex,{type:'load',state:cortexFromSearch(q)});paintCortex();}setCinematic(!litOptOut);}
    syncMedialLabel();motionUI();});
  // Dissections: the Rhoton plates linked to the inspected tract or parcel come first (dissection_panel.js); nothing selected lists them all.
  dissectionPanel=mountDissectionPanel({button:$('openDissections'),getTarget:()=>currentTract?{kind:'tract',id:currentTract,label:bundleLabel(currentTract)}
    :currentPick?{kind:'parcel',id:currentPick.id,hemi:currentPick.hemi,label:$('pickedName').textContent}:null});
  if(new URLSearchParams(location.search).has('test'))Object.defineProperty(window,'__atlasTest',{get:()=>({...scene.state,lesson:player.controller.state,
    // Test-only: inject a v2 declarative scene directly, bypassing lesson content, so Playwright
    // can exercise SCENE GRAMMAR v2 (bundles/ghost/regions/camera/deepRegions) in isolation.
    applyScene:sceneInput=>applySceneEffects(resolveScene({scene:{...DEFAULT_SCENE,...sceneInput}},currentHemisphere()),{authored:true}),
    togglePathway,projectBundleVertex:scene.projectBundleVertex,setGhost:scene.setGhost,slicePanel:slicePanel.state(),selectedBundles:[...selectedBundles],learningPhase:player.phase,
    workspace:{...workspace,drawer:drawerOf(workspace,drawerOverlay())},cortex:{...cortex,look:cortexLook(cortex)},dissectionPanel:{...dissectionPanel.state()},selectionPanel:{...selectionPanel,focusedBundle:focusedBundleId(selectionPanel)},touchLock:touchLock.mode,compareMode:document.querySelector('.atlas-stage')?.dataset.compareMode||'off'})});
  window.addEventListener('pagehide',()=>{dissectionPanel.dispose();clearTimeout(wheelHintTimer);clearTimeout(sceneURLTimer);clearTimeout(camTimer);slicePanel.dispose();scene.dispose();player.dispose();},{once:true});
}catch(error){
  $('atlasLoading').hidden=false;$('atlasLoading').textContent=`Reference atlas unavailable: ${String(error.message).replace(/\.$/,'')}. Reload to retry.`;
  $('tracePlay').disabled=true;console.error(error);
}
