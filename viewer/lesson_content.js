/** Original educational drafts derived from the reviewed audit source pack.
 * Reference photographs retain separate source identity from atlas geometry.
 * No patient images or functional coordinates are supplied by the lessons.
 * A source supports only its stated claim, modality and population.
 */
import {BUNDLE_FAMILIES,SUBCORTEX_IDS} from './atlas_data.js';
import {REFERENCE_SOURCES,REGIONS as BASE_REGIONS} from './lesson_references.js';
import {networkFromScene} from './atlas_networks.js';
import {RESIDENT_LESSONS,RESIDENT_SOURCES} from './lessons/resident-anatomy.js';
import {NETWORK_LECTURES,NETWORK_SOURCES} from './lessons/network-lectures.js';
import {CORPUS_CALLOSUM_LESSONS,CORPUS_CALLOSUM_SOURCES} from './lessons/corpus-callosum.js';
import {internalCapsule,INTERNAL_CAPSULE_SOURCES} from './lessons/internal-capsule.js';
import {VENTRAL_LESSONS,VENTRAL_SOURCES} from './lessons/ventral-stream.js';
import {BRAINSTEM_LESSONS,BRAINSTEM_SOURCES} from './lessons/brainstem-corridors.js';
import * as W3_limen from './lessons/limen-crossroads.js';
import * as W3_insularFloor from './lessons/insular-floor.js';
import * as W3_medialSystem from './lessons/medial-system.js';
import * as W3_motorBeyondM1 from './lessons/motor-beyond-m1.js';
import * as W3_controlNetwork from './lessons/control-network.js';
import * as W3_readingRoute from './lessons/reading-route.js';
import {DISSECTION_PLATES} from './dissection_references.js';
export const CONTENT_VERSION='2026-12-29.2';
export const REVIEW_STATUSES=Object.freeze(['draft','author-reviewed','peer-reviewed']);
export const EVIDENCE_CLASSES=Object.freeze(['atlas','reconstruction','association',
  'schematic','recovery_overlay','functional_measurement','model_metric',
  'experimental_anatomy','conceptual_model']);

export function lessonStatusNotice(lesson){
  if(!lesson||lesson.reviewStatus==='draft')return 'Lesson text is an educational draft awaiting anatomical review.';
  if(lesson.reviewStatus==='author-reviewed'){
    const when=lesson.reviewedAt?` (${lesson.reviewedAt})`:'';
    return `Educational reference reviewed by Dr. Erion de Andrade${when}; awaiting independent peer review. Group anatomy, not for surgical navigation.`;
  }
  if(lesson.reviewStatus==='peer-reviewed'){
    const who=lesson.reviewedBy?`${lesson.reviewedBy}${lesson.reviewedAt?`, ${lesson.reviewedAt}`:''}`:(lesson.reviewedAt||'');
    return `Peer-reviewed educational reference${who?` (${who})`:''}. Group anatomy, not for surgical navigation.`;
  }
  throw new Error(`Unknown reviewStatus: ${lesson.reviewStatus}`);
}

export function curriculumStatusNotice(lessons,draftNoticeText='Lesson text is an educational draft awaiting anatomical review.'){
  const draftCount=lessons.filter(l=>l.reviewStatus==='draft').length;
  if(draftCount===lessons.length)return draftNoticeText;
  if(draftCount===0)return 'All lessons have been reviewed. Group anatomy reference only, not for surgical navigation.';
  return `${lessons.length-draftCount} of ${lessons.length} lessons reviewed; ${draftCount} remain educational drafts awaiting anatomical review.`;
}

export const SOURCES=Object.freeze({...REFERENCE_SOURCES,...RESIDENT_SOURCES,...CORPUS_CALLOSUM_SOURCES,...INTERNAL_CAPSULE_SOURCES,...VENTRAL_SOURCES,...BRAINSTEM_SOURCES,...NETWORK_SOURCES,...W3_limen.SOURCES,...W3_insularFloor.SOURCES,...W3_medialSystem.SOURCES,...W3_motorBeyondM1.SOURCES,...W3_controlNetwork.SOURCES,...W3_readingRoute.SOURCES});
// Wave-3 modules carry their own region cards; ids must not collide with the base set.
export const REGIONS=Object.freeze({...BASE_REGIONS,...W3_limen.REGIONS,...W3_insularFloor.REGIONS,...W3_medialSystem.REGIONS,...W3_motorBeyondM1.REGIONS,...W3_controlNetwork.REGIONS,...W3_readingRoute.REGIONS});

// Cards can introduce a source not cited in the main prose. Both routes must be
// reachable in the player's Sources & limits section.
export function sourceIdsForStep(step,regions=REGIONS){
  return [...new Set([...step.sources,...step.regions.flatMap(id=>regions[id].sources)])];
}

// Selected publications beside each relationship. The complete direct and
// regional bibliography remains available separately in the source drawer.
const READINGS={
  'motor-cst':['R1 M1','M9 R11 R23','M4 R2','M4','R2 M5 R10','R2','M6 R28','B8 B5 R27','M2','R2 M9 R27 R26'],
  'fat-language':['R9 S4','S4 M4','R7','R6 S4','M9 R11 R23 R26'],
  'optic-radiation':['R3 R4','R4','R3','R4','M11 M12 R4'],
  interoception:['R5 M1','R5','R2 R5','S11 S12','R2 R13 R24 R25'],
  'evidence-classes':['M1 R1','M11 D2','S4 R7','M1 M11 R7'],
  'sampling-support':['M10 D2','S8 D2','S8','M10 M11'],
  'internal-capsule':['R2 Q5','Q5 M6','R10','M5','R2 Q4','Q6','R14 R10'],
  'corpus-callosum':['K4 K1','K5','K3 M9 R23 R26','K1 K5','K1 K3','R16 K2','K7 R16'],
  'ventral-stream':['R3 K3','V2 V6','Q4 R3 V7','N6','V4 V7','N5 N6'],
  'brainstem-corridors':['R15 B3','B3 B4','B3 B5','B5','B3 B6','B2 B1','R20 B4'],
  'attention-networks':['N2 N4','N2','N3 N4','N13','N14 N16 N4','N3 N4'],
  'language-networks':['N5 N7','N5 R21','N5 N6','N15 N6','R6 R7','N7','R21 N5 N6'],
  'default-mode-network':['N1 N9','N9 N10','N10','N9','N8 N9','N9 N10'],
  'salience-network':['N11','R2 R5','N11 N13','N12','N11','N11 N12 N13'],
  'limen-crossroads':['R3 Q4','Q4','Q4 R3','LC1 R3','LC2 LC1','Q4','Q4'],
  'insular-floor':['Q1 R5','Q4 R3','K3 R2','Q1 R2 R12 R13','R2 Q5','R12 R13 R25'],
  'medial-system':['MS2 R18 R19','R22 MS2','MS1 MS3','MS1 MS3','MS2 MS3','R18 R19'],
  'motor-beyond-m1':['MB1 MB3','MB2','R23 M9 R11 R26','MB3 MB5','M4 D2','M5','R15'],
  'control-network':['CN1 CN2','CN2 N13','M1 CN1','CN1 CN3','CN4','CN2 N13','CN3'],
  'reading-route':['RR4 R16','RR1','RR1 N15','RR5','R17 RR6','RR2','RR2 N5','RR2'],
};

// Recaps synthesise several relationships. The last relationship alone is
// rarely the right bibliography for the final answer.
const RECAP_READINGS={
  'motor-cst':'R2 M9 R27 R11','fat-language':'R23 R11 R26 R6','optic-radiation':'R4 M10 M11',
  interoception:'R2 R13 R24 R25','evidence-classes':'M1 M11 R7','sampling-support':'M10 M11',
  'internal-capsule':'R2 R10 R14','corpus-callosum':'K7 R16','ventral-stream':'N5 N6',
  'brainstem-corridors':'R20 B4','attention-networks':'N3 N4 N16','language-networks':'R21 N5 N6',
  'default-mode-network':'N9 N10','salience-network':'N11 N12 N13','limen-crossroads':'Q4 R3 LC1',
  'insular-floor':'R2 R12 R13 R25','medial-system':'MS2 R22 R18','motor-beyond-m1':'MB2 M5 R15 R11',
  'control-network':'CN2 N13 CN3','reading-route':'RR4 R16 R17 RR1',
};

export const relationshipStudies=(lesson,index)=>READINGS[lesson.id]?.[index]?.split(' ')??[];
export const recapStudies=lesson=>RECAP_READINGS[lesson.id]?.split(' ')??[];
export function studyLabel(source){
  const name=source.title.split(' · ')[0];
  return name.replace(/, (\d{4}), .+$/,', $1');
}

// Declarative per-step scene state. 'follow' means: use the current hemisphere
// control (L, R or both). A fixed 'L'/'R' means the lesson's
// evidence is side-specific and must not silently track the control.
//
// SCENE GRAMMAR v2 adds: bundles (family list, supersedes `bundle`), ghost (dimmed
// context families), regions (list, first = focus, supersedes `region`), camera
// (flight, supersedes `view`), durationSec (per-step auto-advance pace) and
// deepRegions (subcortex highlight subset). Every v1 lesson leaves these at their
// default below, so resolveScene's v1 behaviour is unchanged.
export const DEFAULT_SCENE=Object.freeze({side:'follow',bundle:null,region:null,
  deep:false,surface:null,view:null,trace:false,
  bundles:Object.freeze([]),ghost:Object.freeze([]),regions:Object.freeze([]),
  camera:null,durationSec:null,deepRegions:Object.freeze([]),network:null,lesion:null});

export const LESSONS=Object.freeze([...RESIDENT_LESSONS,internalCapsule,...CORPUS_CALLOSUM_LESSONS,...VENTRAL_LESSONS,...BRAINSTEM_LESSONS,...NETWORK_LECTURES,...W3_limen.LESSONS,...W3_insularFloor.LESSONS,...W3_medialSystem.LESSONS,...W3_motorBeyondM1.LESSONS,...W3_controlNetwork.LESSONS,...W3_readingRoute.LESSONS].map(l=>({...l,version:CONTENT_VERSION,
  steps:l.steps.map(s=>({...s,scene:{...DEFAULT_SCENE,...s.scene}}))})));

const SCENE_SIDES=Object.freeze(['follow','L','R']);
const SCENE_BUNDLES=Object.freeze([null,'CST','FAT','OR','AF']);
const SCENE_VIEWS=Object.freeze([null,'follow','left','right','top','medial']);
const SCENE_REGION_HEMIS=Object.freeze(['follow','L','R']);
const SCENE_CAMERA_VIEWS=Object.freeze(['left','right','superior','anterior','posterior','medial','follow']);

function validRegionEntry(r){
  return r && typeof r==='object' && Number.isInteger(r.id) && r.id>=0 && SCENE_REGION_HEMIS.includes(r.hemi);
}

function validateScene(scene,lessonId){
  if(!scene || typeof scene!=='object') throw new Error(`Missing scene in ${lessonId}`);
  if(!SCENE_SIDES.includes(scene.side)) throw new Error(`Invalid scene side in ${lessonId}`);
  if(!SCENE_BUNDLES.includes(scene.bundle)) throw new Error(`Invalid scene bundle in ${lessonId}`);
  if(!SCENE_VIEWS.includes(scene.view)) throw new Error(`Invalid scene view in ${lessonId}`);
  if(typeof scene.deep!=='boolean') throw new Error(`Invalid scene deep flag in ${lessonId}`);
  if(typeof scene.trace!=='boolean') throw new Error(`Invalid scene trace flag in ${lessonId}`);
  if(scene.surface!==null && (typeof scene.surface!=='number' || Number.isNaN(scene.surface) || scene.surface<0 || scene.surface>1))
    throw new Error(`Invalid scene surface range in ${lessonId}`);
  if(scene.region!==null){
    if(typeof scene.region!=='object' || !Number.isInteger(scene.region.id) || scene.region.id<0 ||
      !SCENE_REGION_HEMIS.includes(scene.region.hemi)) throw new Error(`Invalid scene region in ${lessonId}`);
  }
  if(scene.network!=null)networkFromScene(scene.network);
  // SCENE GRAMMAR v2
  if(!Array.isArray(scene.bundles) || scene.bundles.some(f=>!BUNDLE_FAMILIES.includes(f)))
    throw new Error(`Invalid scene bundles in ${lessonId}`);
  if(!Array.isArray(scene.ghost) || scene.ghost.some(f=>!BUNDLE_FAMILIES.includes(f)))
    throw new Error(`Invalid scene ghost in ${lessonId}`);
  if(!Array.isArray(scene.regions) || scene.regions.some(r=>!validRegionEntry(r)))
    throw new Error(`Invalid scene regions in ${lessonId}`);
  if(scene.camera!==null){
    const c=scene.camera;
    if(typeof c!=='object' || !SCENE_CAMERA_VIEWS.includes(c.view) ||
      (c.zoom!=null && (typeof c.zoom!=='number' || Number.isNaN(c.zoom) || c.zoom<=0)) ||
      (c.tweenMs!=null && (typeof c.tweenMs!=='number' || Number.isNaN(c.tweenMs) || c.tweenMs<0)))
      throw new Error(`Invalid scene camera in ${lessonId}`);
  }
  if(scene.durationSec!==null && (typeof scene.durationSec!=='number' || Number.isNaN(scene.durationSec) || scene.durationSec<=0))
    throw new Error(`Invalid scene durationSec in ${lessonId}`);
  if(!Array.isArray(scene.deepRegions) || scene.deepRegions.some(id=>!SUBCORTEX_IDS.includes(id)&&!SUBCORTEX_IDS.includes(`${id}-lh`)))
    throw new Error(`Invalid scene deepRegions in ${lessonId}`);
  // v4: optional fictional lesion marker (case_lesions.js). Lessons leave it null.
  if(scene.lesion!=null){
    const l=scene.lesion;
    if(typeof l!=='object' || !['x','y','z'].every(k=>Number.isFinite(l[k])&&Math.abs(l[k])<=120) ||
      !Number.isFinite(l.radiusMm) || l.radiusMm<=0 || l.radiusMm>40 || !['L','R'].includes(l.side) || typeof l.label!=='string')
      throw new Error(`Invalid scene lesion in ${lessonId}`);
  }
}

function isIsoDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [y,m,d]=value.split('-').map(Number);
  const dt=new Date(Date.UTC(y,m-1,d));
  return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d;
}

export function validateLessons(lessons=LESSONS,{sources=SOURCES,regions=REGIONS}={}){
  const ids=new Set(),usedSources=new Set(),usedRegions=new Set(),papers=new Set();
  for(const [id,s] of Object.entries(sources)){
    if(s.id!==id||!s.title||!s.scope||!EVIDENCE_CLASSES.includes(s.evidenceClass))
      throw new Error(`Invalid source ${id}`);
    if(typeof s.url!=='string'||!/^https:\/\/(?:pubmed\.ncbi\.nlm\.nih\.gov\/[1-9]\d*\/?|doi\.org\/10\.\d{4,9}\/[^?#\s]+)$/.test(s.url))
      throw new Error(`Invalid source URL ${id}`);
    const paper=s.url.toLowerCase().replace(/\/$/,'');
    if(papers.has(paper))throw new Error(`Duplicate source ${id}`);
    papers.add(paper);
  }
  for(const [id,r] of Object.entries(regions)){
    if(!r.name||!r.text||!EVIDENCE_CLASSES.includes(r.evidenceClass)||!Array.isArray(r.sources)||!r.sources.length)
      throw new Error(`Invalid region card ${id}`);
    if(r.sources.some(source=>!sources[source]))throw new Error(`Unresolved source in region card ${id}`);
  }
  for(const l of lessons){
    if(ids.has(l.id)||!l.version||!REVIEW_STATUSES.includes(l.reviewStatus)||!l.steps.length)throw new Error('Invalid lesson identity or review state');
    if(l.reviewStatus==='draft'&&(l.reviewedAt!=null||l.reviewedBy!=null))throw new Error(`Draft lesson ${l.id} must not carry review metadata`);
    if(l.reviewStatus!=='draft'&&!isIsoDate(l.reviewedAt))throw new Error(`Reviewed lesson ${l.id} requires valid ISO reviewedAt date`);
    if(l.reviewStatus==='author-reviewed'&&l.reviewedBy!=null)throw new Error(`Author-reviewed lesson ${l.id} must not set reviewedBy`);
    if(l.reviewStatus==='peer-reviewed'&&!(typeof l.reviewedBy==='string'&&l.reviewedBy.trim()))throw new Error(`Peer-reviewed lesson ${l.id} requires reviewedBy`);
    ids.add(l.id);
    if(READINGS[l.id]?.length!==l.steps.length)throw new Error(`Incomplete relationship readings in ${l.id}`);
    for(const [index,s] of l.steps.entries()){
      if(s.referencePlate!=null&&!Object.hasOwn(DISSECTION_PLATES,s.referencePlate))throw new Error(`Unknown dissection reference in ${l.id}`);
      if(!s.title||!s.text||!s.notes||!EVIDENCE_CLASSES.includes(s.evidenceClass)||
        !Array.isArray(s.sources)||!s.sources.length||!Array.isArray(s.regions))throw new Error(`Invalid step in ${l.id}`);
      if(s.sources.some(id=>!sources[id])||s.regions.some(id=>!regions[id]))throw new Error(`Unresolved reference in ${l.id}`);
      const readings=relationshipStudies(l,index);
      if(!readings.length||readings.some(id=>!s.sources.includes(id)))throw new Error(`Invalid reading in ${l.id} relationship ${index+1}`);
      s.regions.forEach(id=>usedRegions.add(id));
      sourceIdsForStep(s,regions).forEach(id=>usedSources.add(id));
      validateScene(s.scene,l.id);
    }
    const recap=recapStudies(l);
    if(!recap.length||recap.some(id=>!l.steps.some(s=>s.sources.includes(id))))throw new Error(`Invalid recap reading in ${l.id}`);
  }
  for(const id of Object.keys(regions))if(!usedRegions.has(id))throw new Error(`Unreferenced region ${id}`);
  for(const id of Object.keys(sources))if(!usedSources.has(id))throw new Error(`Unreferenced source ${id}`);
  return true;
}
validateLessons();
