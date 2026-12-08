import test from 'node:test';
import assert from 'node:assert/strict';
import {PANEL_STATES,INITIAL_PANEL,panelTransition,dissectionLinks,DISSECTION_LINKS,citationsFor,panelContent} from '../../viewer/dissection_panel.js';
import {DISSECTION_PLATES} from '../../viewer/dissection_references.js';
import {LESSONS} from '../../viewer/lesson_content.js';

const ids=Object.keys(DISSECTION_PLATES);
test('panel: closed, gallery and viewing; every event moves one step',()=>{
  assert.deepEqual([...PANEL_STATES],['closed','gallery','viewing']);
  const target={kind:'tract',id:'AF_L',label:'Arcuate'};
  const gallery=panelTransition(INITIAL_PANEL,{type:'open',target});
  assert.deepEqual({...gallery},{state:'gallery',plateId:null,target});
  const viewing=panelTransition(gallery,{type:'enlarge',id:'ifof'});
  assert.equal(viewing.state,'viewing');assert.equal(viewing.plateId,'ifof');assert.equal(viewing.target,target,'the target survives an enlarge');
  assert.deepEqual({...panelTransition(viewing,{type:'back'})},{state:'gallery',plateId:null,target},'back returns to the gallery with its target');
  assert.deepEqual({...panelTransition(viewing,{type:'close'})},{...INITIAL_PANEL});
  assert.deepEqual({...panelTransition(gallery,{type:'close'})},{...INITIAL_PANEL});
});
test('panel: events that do not apply return the same state',()=>{
  const gallery=panelTransition(INITIAL_PANEL,{type:'open',target:null});
  assert.equal(panelTransition(INITIAL_PANEL,{type:'back'}),INITIAL_PANEL);
  assert.equal(panelTransition(INITIAL_PANEL,{type:'close'}),INITIAL_PANEL);
  assert.equal(panelTransition(INITIAL_PANEL,{type:'enlarge',id:'ifof'}),INITIAL_PANEL,'nothing enlarges from closed');
  assert.equal(panelTransition(gallery,{type:'enlarge',id:'not-a-plate'}),gallery,'an unknown plate never opens');
  assert.equal(panelTransition(gallery,{type:'back'}),gallery);
  assert.equal(panelTransition(gallery,{type:'nope'}),gallery);assert.equal(panelTransition(gallery,undefined),gallery);
});
test('links: derived from the lessons that cite a plate, never from a hand-written table',()=>{
  const links=dissectionLinks(LESSONS);
  assert.deepEqual(Object.keys(links).sort(),[...ids].sort(),'every plate is cited by a lesson relationship');
  assert.deepEqual(DISSECTION_LINKS,links);
  for(const id of ids)for(const c of links[id]){
    const lesson=LESSONS.find(l=>l.id===c.lessonId);assert.equal(lesson.steps[c.step-1].referencePlate,id,`${id} is cited at ${c.lessonId} relationship ${c.step}`);
  }
  assert(links['lateral-association'][0].tracts.includes('AF_L'));
  assert(links.ifof[0].tracts.includes('IFOF_L')&&!links.ifof[0].tracts.includes('EMC_L'),'the IFOF plate does not claim the extreme capsule');
  assert(links.uncinate[0].tracts.includes('UF_L')&&!links.uncinate[0].tracts.includes('ILF_L'),'the uncinate plate does not claim the ILF');
  assert(links['optic-radiation'][0].tracts.includes('OR_L')&&links['optic-radiation'][0].tracts.includes('OR_R'),'a follow side lists both hemispheres');
});
test('links: a tract matches only the plates whose lesson relationship shows it, on its own side',()=>{
  const af=panelContent({kind:'tract',id:'AF_L',label:'Arcuate fasciculus, left'});
  assert.deepEqual(af.related,['lateral-association']);assert.equal(af.others.length,ids.length-1);
  assert.match(af.note,/1 plate is linked to Arcuate fasciculus, left/);
  assert.deepEqual(af.citations['lateral-association'].map(c=>c.lessonId),['language-networks']);
  assert.deepEqual(panelContent({kind:'tract',id:'UF_L'}).related,['uncinate']);
  assert.deepEqual(panelContent({kind:'tract',id:'OR_R'}).related,['optic-radiation','temporal-horn'],'both optic radiation plates, in plate order');
  const right=panelContent({kind:'tract',id:'AF_R',label:'Arcuate, right'});
  assert.deepEqual(right.related,[],'the language relationship is authored for the left side only');
  assert.deepEqual(right.others,ids);assert.match(right.note,/^No lesson links a Rhoton plate to Arcuate, right, so all 5 plates are shown\.$/);
  assert.deepEqual(panelContent({kind:'tract',id:'CC'}).related,[]);
  assert.deepEqual(panelContent({kind:'tract',id:'EMC_L'}).related,[],'the extreme capsule has no plate of its own');
  assert.deepEqual(panelContent({kind:'tract',id:'ILF_L'}).related,[],'the ILF has no plate of its own');
});
test('links: a parcel matches through the regions of the relationship that cites the plate',()=>{
  assert.deepEqual(panelContent({kind:'parcel',id:129,hemi:'L'}).related,['lateral-association','ifof'],'area 129 is shown by two relationships');
  assert.deepEqual(panelContent({kind:'parcel',id:172,hemi:'L'}).related,['uncinate']);
  assert.deepEqual(panelContent({kind:'parcel',id:172,hemi:'R'}).related,[],'the language relationships are authored for the left side, as for their tracts');
  assert.deepEqual(panelContent({kind:'parcel',id:129,hemi:'R'}).related,[]);
  assert.deepEqual(panelContent({kind:'parcel',id:1,hemi:'L'}).related,['optic-radiation','temporal-horn'],'a follow relationship (optic radiation) matches either hemisphere');
  assert.deepEqual(panelContent({kind:'parcel',id:1,hemi:'R'}).related,['optic-radiation','temporal-horn']);
  assert.deepEqual(panelContent({kind:'parcel',id:129,hemi:'both'}).related,['lateral-association','ifof']);
  assert.deepEqual(panelContent({kind:'parcel',id:3,hemi:'L'}).related,[]);
  assert.deepEqual(citationsFor('ifof',{kind:'parcel',id:75,hemi:'L'}).map(c=>c.step),[3]);
});
test('content: nothing selected lists every plate with a plain note',()=>{
  const all=panelContent(null);
  assert.deepEqual(all.related,[]);assert.deepEqual(all.others,ids);assert.match(all.note,/Select a tract or a parcel/);assert.match(all.note,/All 5 plates are shown/);
  assert.deepEqual([...panelContent({kind:'tract',id:'AF_L'}).related,...panelContent({kind:'tract',id:'AF_L'}).others].sort(),[...ids].sort(),'related and others together are every plate once');
});
