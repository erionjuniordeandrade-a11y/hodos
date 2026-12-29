import test from 'node:test';
import assert from 'node:assert/strict';
import {CASES,CASE_VERSION} from '../../viewer/case_content.js';
import {CASE_KEY,createCaseStore} from '../../viewer/case_state.js';
import {LESSONS} from '../../viewer/lesson_content.js';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
test('review does not unlock practice stages or remain sticky when practice resumes',()=>{
 const store=createCaseStore(memory()),id=CASES[0].id;
 store.move(id,'review');assert.equal(store.get(id).maxStage,0);
 store.move(id,'0');assert.equal(store.get(id).reviewOnly,false);assert.equal(store.get(id).maxStage,0);
});
test('four fictional cases reference installed lessons and evidence',()=>{
 assert.equal(CASES.length,4);assert.equal(new Set(CASES.map(c=>c.id)).size,4);
 for(const c of CASES){assert.ok(c.fictional);assert.equal(c.rubric.length,4);assert.ok(c.finding);assert.ok(c.debrief.length>=3);
  for(const r of c.references){const l=LESSONS.find(l=>l.id===r.lesson);assert.ok(l,r.lesson);assert.ok(l.steps[r.step]);}
  for(const s of c.sources)assert.match(s.url,/^https:\/\/(pubmed\.ncbi\.nlm\.nih\.gov|doi\.org)\//);
 }
});
test('drafts are memory-only until opted in and never touch lesson progress',()=>{
 const storage=memory();storage.setItem('tractlab.anatomy.learning.v1','original');const store=createCaseStore(storage),id=CASES[0].id;
 store.update(id,{response:'draft',mode:'spoken',stage:4});assert.equal(storage.getItem(CASE_KEY),null);
 store.remember(id,true);assert.equal(store.persistent(id),true);assert.equal(createCaseStore(storage).get(id).response,'draft');
 assert.equal(storage.getItem('tractlab.anatomy.learning.v1'),'original');store.remember(id,false);assert.equal(storage.getItem(CASE_KEY),null);assert.equal(store.get(id).response,'draft');
});
test('reject incompatible records without merging or deleting them silently',()=>{
 const storage=memory(),id=CASES[0].id;storage.setItem(CASE_KEY,JSON.stringify({version:'older',records:{[id]:{response:'old'}}}));
 const store=createCaseStore(storage);assert.equal(store.get(id).response,'');assert.ok(store.notice);assert.match(storage.getItem(CASE_KEY),/older/);
 assert.equal(store.remember(id,true),false);store.clearSaved();assert.equal(store.remember(id,true),true);
});
test('storage denial stays usable and cannot claim saved',()=>{
 const store=createCaseStore({getItem(){throw Error('denied');},setItem(){throw Error('denied');},removeItem(){throw Error('denied');}}),id=CASES[0].id;
 store.update(id,{initial:'still here'});assert.equal(store.remember(id,true),false);assert.equal(store.persistent(id),false);assert.equal(store.get(id).initial,'still here');
});
test('invalid ids, stages, input sizes and non-text fields cannot enter saved records',()=>{
 const storage=memory(),store=createCaseStore(storage),id=CASES[0].id;
 assert.throws(()=>store.get('unknown'));store.update(id,{stage:99,response:'x'.repeat(12000),blob:'secret',mode:'other'});
 assert.equal(store.get(id).stage,0);assert.equal(store.get(id).mode,'written');assert.equal(store.get(id).response.length,10000);
 store.remember(id,true);assert.equal(JSON.parse(storage.getItem(CASE_KEY)).version,CASE_VERSION);assert.ok(!storage.getItem(CASE_KEY).includes('secret'));
 store.clear(id);assert.equal(store.get(id).response,'');assert.equal(storage.getItem(CASE_KEY),null);
});
test('every case carries a fictional lesion marker that resolves inside the installed atlas',async()=>{
 const {readFileSync}=await import('node:fs');
 const {CASE_LESIONS,lesionScene}=await import('../../viewer/case_lesions.js');
 const {resolveScene}=await import('../../viewer/lesson_scene.js');
 const {DEFAULT_SCENE}=await import('../../viewer/lesson_content.js');
 const surface=JSON.parse(readFileSync(new URL('../../viewer/atlas/surface.json',import.meta.url)));
 assert.deepEqual(Object.keys(CASE_LESIONS).sort(),CASES.map(c=>c.id).sort());
 for(const c of CASES){
  const l=CASE_LESIONS[c.id];
  assert.ok(['L','R'].includes(l.side),c.id);
  assert.equal(Math.sign(l.mni.x),l.side==='L'?-1:1,`${c.id}: marker x agrees with its side`);
  assert.ok(l.radiusMm>=8&&l.radiusMm<=30,`${c.id}: illustrative radius`);
  for(const k of ['x','y','z'])assert.ok(Math.abs(l.mni[k])<=90,`${c.id}: inside the MNI head`);
  const resolved=resolveScene({scene:{...DEFAULT_SCENE,...lesionScene(l)}},'both');
  assert.equal(resolved.side,l.side);
  assert.ok(resolved.regions.length>=3,`${c.id}: focus set`);
  for(const r of resolved.regions){assert.equal(r.hemi,l.side);assert.ok(surface.sets.glasser.regions[r.hemi][r.id],`${c.id}: parcel ${r.id}`);}
  assert.ok(resolved.bundleIds.length>=1);
  for(const id of [...resolved.bundleIds,...resolved.ghostIds])assert.ok(id.endsWith(`_${l.side}`),`${c.id}: ${id} is on the marker side`);
  assert.deepEqual(resolved.lesion,{...l.mni,radiusMm:l.radiusMm,side:l.side,label:l.label});
  assert.ok(resolved.camera&&resolved.camera.zoom>0);
 }
 // Lessons never place a marker; a step that says nothing leaves any marker alone.
 assert.equal(resolveScene({scene:DEFAULT_SCENE},'L').lesion,null);
});
test('prior answers stay attributed to their original wording and cannot bypass a revised decision',()=>{
 const storage=memory(),id='insular';
 storage.setItem(CASE_KEY,JSON.stringify({version:'2026-09-12.1',records:{[id]:{
   stages:7,stage:6,maxStage:6,response:'Keep my draft',decision:{optionId:'unresolved-request',at:'2026-09-25'}
 }}}));
 const store=createCaseStore(storage);
 const old=store.get(id);
 assert.equal(old.response,'Keep my draft');
 assert.equal(old.decision,null);
 assert.equal(old.previousDecision.optionId,'unresolved-request');
 assert.equal(old.stage,4);
 store.move(id,6,{reach:true});assert.equal(store.get(id).stage,4);
 store.move(id,'review');assert.equal(store.get(id).reviewOnly,true);
 store.move(id,4);store.decide(id,'gap-is-margin');store.move(id,5,{reach:true});
 const restored=createCaseStore(storage).get(id);
 assert.equal(restored.stage,5);assert.equal(restored.response,'Keep my draft');
 assert.equal(restored.decision.optionId,'gap-is-margin');
 assert.equal(restored.previousDecision.optionId,'unresolved-request');
});

test('case conference separates fictional observations from sourced discussion',()=>{
 for(const c of CASES){
  const clinical=[c.vignette,...c.known,c.finding.text,c.decision.question].join(' ');
  assert.doesNotMatch(clinical,/\d+-year-old|\d+\s*(?:hours|days|mL|mm)\b|day \d|grade \d|one millilitre|\d+%/i,c.id);
  for(const block of [...c.debrief,...c.decision.options]){
   assert.ok(block.sourceIds.length,c.id+' '+(block.id || block.title));
   for(const id of block.sourceIds)assert.ok(c.sources.some(s=>s.id===id && s.scope),id);
  }
 }
});
