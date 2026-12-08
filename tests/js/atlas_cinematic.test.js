import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {SURFACE_OWNERS,surfaceOwner,revealedSurfaceLevel,fibreMotion,fibreControl,BOOT_PEEL,exploreWantsLit} from '../../viewer/atlas_cinematic.js';

test('cinematic: the Peel owns the surface in Cinematic view, the Layers slider otherwise',()=>{
  assert.deepEqual([...SURFACE_OWNERS],['layers','peel']);
  assert.equal(surfaceOwner(false),'layers');assert.equal(surfaceOwner(true),'peel');
});
test('cinematic: a reveal opens a defined cortex to 15 and leaves a transparent one alone',()=>{
  assert.equal(revealedSurfaceLevel({level:60,cinematic:false}),15);
  assert.equal(revealedSurfaceLevel({level:80,cinematic:false}),15);
  assert.equal(revealedSurfaceLevel({level:59,cinematic:false}),null);
  assert.equal(revealedSurfaceLevel({level:15,cinematic:false}),null);
});
// The confirmed defect: a pathway chip in Cinematic view changed the Layers surface level the Peel owns.
test('cinematic: in Cinematic view a reveal never changes the Layers surface level',()=>{
  for(const level of [95,80,60,59,15])assert.equal(revealedSurfaceLevel({level,cinematic:true}),null,`level ${level} stays with the Peel`);
});
test('cinematic: fibre animation runs only in Study, with motion allowed, in a visible tab',()=>{
  const base={playing:true,profile:'teaching',reducedMotion:false,hidden:false,cinematic:false};
  assert.equal(fibreMotion(base),true);
  assert.equal(fibreMotion({...base,playing:false}),false);
  assert.equal(fibreMotion({...base,profile:'presenter'}),false);
  assert.equal(fibreMotion({...base,reducedMotion:true}),false,'reduced motion stays static');
  assert.equal(fibreMotion({...base,hidden:true}),false);
});
// The confirmed defect: the animation kept advancing while Cinematic view hid the traces.
test('cinematic: no fibre-animation work while the traces are hidden; it resumes when they show',()=>{
  const base={playing:true,profile:'teaching',reducedMotion:false,hidden:false};
  assert.equal(fibreMotion({...base,cinematic:true}),false,'Cinematic view hides the traces: nothing animates');
  assert.equal(fibreMotion({...base,cinematic:false}),true,'leaving Cinematic view resumes the animation');
  assert.equal(fibreMotion({...base,cinematic:true,reducedMotion:true}),false);
});
// Animate fibre paths does nothing while the Lit streamlines hide the traces, so the control says so.
test('cinematic: Animate fibre paths is disabled with a reason while Cinematic view is on',()=>{
  const base={profile:'teaching',reducedMotion:false,cinematic:false};
  assert.deepEqual(fibreControl(base),{enabled:true,reason:''});
  const lit=fibreControl({...base,cinematic:true});
  assert.equal(lit.enabled,false);assert.match(lit.reason,/Cinematic view/);assert.match(lit.reason,/Turn Cinematic view off/);
  assert.equal(fibreControl({...base,profile:'presenter'}).enabled,false);
  assert.equal(fibreControl({...base,reducedMotion:true}).enabled,false);
  assert.match(fibreControl({...base,reducedMotion:true}).reason,/Reduced motion/);
  assert.match(fibreControl({...base,profile:'presenter'}).reason,/Present/i);
  assert.match(fibreControl({...base,profile:'presenter',cinematic:true}).reason,/Present/i,'the profile reason comes first');
});
test('cinematic: the Peel slider starts at BOOT_PEEL in atlas.html, so every entry (boot, relight, Views menu) opens at the same Peel',()=>{
  assert.equal(BOOT_PEEL,85);
  const html=readFileSync(new URL('../../viewer/atlas.html',import.meta.url),'utf8');
  assert.match(html,new RegExp(`id="cinematicPeelRange"[^>]*value="${BOOT_PEEL}"`));
  assert.match(html,new RegExp(`id="cinematicPeelValue"[^>]*>${BOOT_PEEL}%<`));
});
test('cinematic: Explore and lesson 01 default to lit, with opt-out and dissection taking precedence',()=>{
  assert.equal(exploreWantsLit(),true);
  assert.equal(exploreWantsLit({optedOut:true}),false,'view=layers, a slice or the Views menu off');
  assert.equal(exploreWantsLit({lessonId:'evidence-classes'}),true,'Lesson 01 opens lit');
  assert.equal(exploreWantsLit({lessonId:'evidence-classes',optedOut:true}),false,'Lesson 01 respects the opt-out');
  assert.equal(exploreWantsLit({lessonId:'motor-cst'}),false,'other lessons keep their own scene');
  assert.equal(exploreWantsLit({dissecting:true}),false,'a Klingler step keeps its own scene');
  assert.equal(exploreWantsLit({lessonId:'evidence-classes',dissecting:true}),false);
  assert.equal(exploreWantsLit({lessonId:null}),true,'leaving a lesson brings it back');
});

test('cinematic: the Cortex control starts as Peel 85, keeps the Peel ids the gates read and offers three pressed-state modes',()=>{
  const html=readFileSync(new URL('../../viewer/atlas.html',import.meta.url),'utf8');
  for(const mode of ['peel','glass','solid'])assert.match(html,new RegExp(`<button type="button" data-cortex-mode="${mode}" aria-pressed="${mode==='peel'}">`));
  assert.match(html,/id="cinematicPeel" class="cinematic-peel cortex-control" data-cortex="peel" role="group" aria-label="Cortex" hidden/);
  assert.match(html,/id="cortexToggle"[^>]*aria-expanded="false"/);
  assert.match(html,/id="openDissections" type="button" aria-haspopup="dialog">Dissections<\/button>/);
});
