import test from 'node:test';
import assert from 'node:assert/strict';
import {LESSONS, SOURCES} from '../../viewer/lesson_content.js';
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
