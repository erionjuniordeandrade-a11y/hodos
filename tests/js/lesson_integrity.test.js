import test from 'node:test';
import assert from 'node:assert/strict';
import {LESSONS, SOURCES, relationshipStudies, recapStudies, validateLessons} from '../../viewer/lesson_content.js';
import {TEACHING_GUIDES} from '../../viewer/lesson_briefings.js';

function step(id, number) {
  return LESSONS.find(lesson => lesson.id === id).steps[number - 1];
}
test('each recap answers its own question instead of recycling the last retrieval answer', () => {
  for (const lesson of LESSONS) {
    const guide = TEACHING_GUIDES[lesson.id];
    assert.ok(guide.explanation?.length > 80, lesson.id);
    assert.notEqual(guide.explanation, lesson.steps.at(-1).answer);
  }
});
test('insular teaching distinguishes descending motor fibres and the two vascular risks', () => {
  const motor = step('insular-floor', 4), vessels = step('insular-floor', 6);
  for (const line of [motor.text, motor.answer, ...motor.anatomy]) {
    assert.doesNotMatch(line, /CST (?:family,? )?ascend/i);
  }
  assert.match(motor.answer, /descend/i);
  assert.match(vessels.answer, /long insular/i);
  assert.match(vessels.answer, /corona radiata/i);
  assert.doesNotMatch(JSON.stringify(TEACHING_GUIDES['insular-floor']), /insular perforators arise from M2/i);
});
test('capsular hypotheses, motor monitoring and temporal distances cite their own studies', () => {
  for (const [id,n,pmid,match] of [
    ['internal-capsule',3,24034408,/posterior limb/i],
    ['internal-capsule',6,23198802,/2 mA/],
    ['internal-capsule',7,3729746,/anterior choroidal/i],
    ['motor-beyond-m1',7,21623594,/pyramid/i],
    ['optic-radiation',4,19460796,/quadrantanopia/i],
    ['limen-crossroads',7,25859806,/6 mm/],
    ['brainstem-corridors',6,26452114,/peritrigeminal/i],
    ['reading-route',5,24484222,/alexia/i],
    ['medial-system',1,16846621,/amnesia/i],
  ]) {
    const s = step(id,n);
    assert(s.sources.some(key => SOURCES[key].url.endsWith('/'+pmid+'/')), id+' '+n);
    assert.match([s.text,...s.anatomy,s.surgical,s.answer].join(' '),match);
  }
});

test('each relationship and recap has a selected reading from its own publications', () => {
  for(const lesson of LESSONS){
    for(const [index,step] of lesson.steps.entries()){
      const refs=relationshipStudies(lesson,index);
      assert.ok(refs.length);
      for(const id of refs)assert(step.sources.includes(id),lesson.id+' '+index+' '+id);
    }
    assert.ok(recapStudies(lesson).length);
    for(const id of recapStudies(lesson))assert(lesson.steps.some(step=>step.sources.includes(id)),lesson.id+' '+id);
  }
  const sources={...SOURCES,R1:{...SOURCES.R1,url:''}};
  assert.throws(()=>validateLessons(LESSONS,{sources}),/Invalid source URL R1/);
  const copy=structuredClone(LESSONS);
  copy[0].steps[0].sources=[];
  assert.throws(()=>validateLessons(copy),/Invalid step/);
});

// Scope this check to patient counts, proportions, measurements and named
// study findings. Parcel IDs, atlas versions and teaching times are unrelated.
test('reported quantities appear beside the reviewed publications',()=>{
  const reviewed=[
    ['motor-cst',2,'11 of 23',11552019],
    ['optic-radiation',2,'24–43 mm|24–47 mm',19460796],
    ['optic-radiation',4,'22–87%|9 of 21',19460796],
    ['internal-capsule',4,'17 of 20',15665224],
    ['internal-capsule',6,'100 operations|13 and 20 mA|1–3 mA|2 mA|25 patients|4 ms|500 μs|80%',23198802],
    ['corpus-callosum',1,'20 cadaveric brains|80%',8938760],
    ['brainstem-corridors',6,'13 “safe entry zones”|3.1 to 5.7 mm|4.64 mm',26452114,18424962],
    ['limen-crossroads',2,'14 hemispheres',25859806],
    ['limen-crossroads',7,'6 mm',25859806],
    ['insular-floor',6,'22 of 40',10761659],
    ['motor-beyond-m1',2,'19 patients',25086832],
    ['motor-beyond-m1',3,'11 of 23|12 of 22',11552019,33615216],
    ['motor-beyond-m1',6,'17 of 20',15665224],
    ['reading-route',5,'eight awake operations',24484222],
  ];
  const measurements=/\b(?:\d+(?:\.\d+)?(?:(?:–| to | and )\d+(?:\.\d+)?)?(?:%|\s+(?:of \d+|mm\b|mA\b|μs\b|ms\b|patients?\b|hemispheres?\b|operations?\b|cadaveric brains\b|“safe entry zones”))|eight awake operations\b)/g;
  const found=[];
  for(const lesson of LESSONS)for(const [i,s] of lesson.steps.entries()){
    const prose=[s.text,s.observe,...s.anatomy,s.answer,s.surgical,s.notes].join(' ');
    const quantities=[...new Set(prose.match(measurements))].sort();
    if(quantities.length)found.push([lesson.id,i+1,quantities.join('|')]);
  }
  assert.deepEqual(found,reviewed.map(row=>row.slice(0,3)),'Review changed quantities against the cited paper');
  for(const [id,n,,...pmids] of reviewed){
    const lesson=LESSONS.find(l=>l.id===id);
    const urls=relationshipStudies(lesson,n-1).map(key=>SOURCES[key].url);
    for(const pmid of pmids)assert(urls.includes('https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/'),id+' '+n+' '+pmid);
  }
  assert.match(step('reading-route',5).surgical,/IFOF stimulation in eight, alexia with ILF stimulation in three and visual disturbance with optic radiation stimulation in five/);
});

test('contrasting reports stay distinguishable in attention and commissure lessons',()=>{
  const bias=step('attention-networks',5);
  assert.match(bias.text,/rightward and leftward/);
  assert(bias.sources.includes('N16')&&bias.sources.includes('N14'));
  assert.match(step('limen-crossroads',4).text,/could not identify the anterior olfactory limb in every dissection/);
  assert.match(step('limen-crossroads',5).text,/lateral pallidal region/);
});
