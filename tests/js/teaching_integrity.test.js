import test from 'node:test';
import assert from 'node:assert/strict';
import {CASES} from '../../viewer/case_content.js';
import {filterProtocols} from '../../viewer/testing_model.js';
import {LESSONS} from '../../viewer/lesson_content.js';
import {resolveTeachingScene} from '../../viewer/anatomy_learning.js';

test('case decisions vary in position and the fourth debrief separates reflexes from volition',()=>{
 const supported=['characterize-first','unresolved-request','hypothesis-plus-vision','initiation-oedema-hypothesis'];
 const positions=CASES.map((c,i)=>c.decision.options.findIndex(o=>o.id===supported[i]));
 assert.ok(positions.every(i=>i>=0));assert.ok(new Set(positions).size>=3);
 const text=CASES[3].debrief.map(x=>x.text).join(' ');
 assert.match(text,/yawning/i);assert.match(text,/haematoma/);assert.doesNotMatch(text,/separates initiation failure from paralysis|until the examination plateaus/);
});
test('testing search includes related structures without losing side filters',()=>{
 const ids=(query,hemi='all')=>filterProtocols({query,hemi}).map(p=>p.id);
 for(const key of ['af-left','ifof-left','cst-bilateral','slf3-left','uf-left'])assert.ok(ids('left insular glioma').includes(key),key);
 assert.ok(ids('Broca').includes('ctx-ifg-left'));assert.equal(ids('Broca','R').includes('ctx-ifg-left'),false);
});
test('compare changes perspective and preserves authored targets on every relationship',()=>{
 for(const lesson of LESSONS)for(const step of lesson.steps){
   const a=resolveTeachingScene(lesson,step,'orient'),b=resolveTeachingScene(lesson,step,'compare');
   assert.notEqual(a.camera.view,b.camera.view,lesson.id+' '+step.title);
   for(const k of ['side','bundleIds','regions','deepRegionIds','network'])assert.deepEqual(a[k],b[k]);
 }
});
