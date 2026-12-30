import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrialPrompt, generatePatientResponse } from '../../viewer/sim/sim_dulip.js';
import { previewLiveInterruption } from '../../viewer/sim/sim_dulip_responses.js';
import { createInitialState, simTransition, exportSessionLog } from '../../viewer/sim/sim_fsm.js';
import { SCENARIOS, getScenarioById } from '../../viewer/sim/sim_scenarios.js';
import { computeDebriefScore, evaluateStimulation } from '../../viewer/sim/sim_neurophys.js';
import { buildHfMep, isTaskValidForTract } from '../../viewer/sim/sim_neurophys_core.js';
import { evaluateResectionStep } from '../../viewer/sim/sim_neurophys_resect.js';
import { fullSpatialIndex } from './awake_sim_test_helpers.js';

test('any CST overlap costs points and is disclosed, with no preservation or safe percentage claim', () => {
  const scenario = getScenarioById('left-sma-frontal');
  const initial = createInitialState(scenario);
  const resectedVoxelIds = initial.voxels.slice(0, 50).map(v => v.id);
  let previous = Infinity;
  for (const fraction of [0, .001, .05, .10, .20, .25]) {
    const result = computeDebriefScore({ ...initial, resectedVoxelIds, tractDamage: { CST_L: { fraction } } });
    const summary = result.summaryBullets.join(' ');
    assert.doesNotMatch(summary, /preserved|transection|safe percentage/i);
    assert.match(summary, /streamline/i);
    assert.equal(result.oncoFunctionalBalance.breakdown.criticalBreaches.length, Number(fraction > 0));
    if (fraction > 0) assert.match(summary, new RegExp('CST_L.*' + (fraction * 100) + '%'));
    assert.ok(result.oncoFunctionalBalance.score < previous);
    previous = result.oncoFunctionalBalance.score;
  }
});

test('the SMA atlas case discloses combined streamline overlap and a dMEP alarm', () => {
  const state = createInitialState(getScenarioById('left-sma-frontal'));
  const r = evaluateResectionStep(state, [-23, -9, 43], 5, fullSpatialIndex);
  assert.equal(r.nextTractDamage.CST_L.percent, 13.18);
  assert.ok(r.criticalBreaches.some(t => t.tractId === 'CST_L'));
  const debrief = computeDebriefScore({ ...state, tractDamage: r.nextTractDamage,
    monitoring:r.nextMonitoring, perforatorIschemia:r.nextIschemia, resectedVoxelIds:r.nextResectedVoxelIds });
  assert.match(debrief.summaryBullets.join(' '), /CST_L.*13\.18%.*dMEP nadir/);
});

test('motor proximity alone cannot change dMEP or trigger a perfusion alarm', () => {
  const state = createInitialState(getScenarioById('left-sma-frontal'));
  for (const minDistanceMm of [1.5, 3, 4, 6, 7.9, 10]) {
    const result = evaluateResectionStep(state, state.scenario.tumor_mesh.center, 1, {
      querySphere: () => ({ tracts: {} }),
      queryAllDistances: () => [{ tractId: 'CST_L', minDistanceMm }],
    });
    assert.ok(result.removedCount);
    assert.equal(result.nextMonitoring.mepAmplitudePct, 100);
    assert.equal(result.nextIschemia.active, false);
  }
});

test('subcortical responses use the case hand channel, not cortical Z somatotopy', () => {
  for (const point3 of [[-23,-11,6], [25,-12,11]]) {
    const opts = { point3, polarity: 'cathodal', amplitudeMa: 5, effectiveAmpMa: 5 };
    const hit = { tractId: 'CST_L', minDistanceMm: 1 };
    assert.match(buildHfMep(hit, {}, { ...opts, surface: 'subcortical' }).muscle, /Hand/);
    assert.match(buildHfMep(hit, {}, { ...opts, surface: 'cortical' }).muscle, /Face/);
  }
});

test('naming cannot clear posterior reading or adequately assess FAT initiation', () => {
  for (const {tract_thresholds: {FAT_L}} of SCENARIOS) if (FAT_L) {
    assert.equal(isTaskValidForTract(FAT_L, 'do80_naming'), false);
    assert.equal(isTaskValidForTract(FAT_L, 'counting'), true);
  }
  const temporal = getScenarioById('left-posterior-temporal');
  const state = createInitialState(temporal);
  for (const activeTaskId of ['do80_naming', 'visual_field_naming']) {
    assert.equal(isTaskValidForTract(temporal.tract_thresholds.ILF_L, activeTaskId), false);
    const result = evaluateStimulation({ ...state, activeTaskId }, {
      point3: [-40.5, -23.6, -5], surface:'subcortical', amplitudeMa:4, mode:'penfield_60hz', activeTaskId,
    }, { querySphere: () => ({tracts:{ILF_L:{fraction:.8, minDistanceMm:0}}}), queryAllDistances: () => [] });
    assert.equal(result.meaningfulNegative, false);
    assert.deepEqual(result.falseNegative.validTasks, ['reading_aloud']);
    assert.equal(result.deficitTriggered, false);
  }
  assert.match(temporal.clinical_vignette, /reading/i);
  assert.match(computeDebriefScore(state).summaryBullets.join(' '), /reading.*untested/i);
});

test('reading compares printed words and pseudowords to baseline, independent of naming', () => {
  const scenario = getScenarioById('left-posterior-temporal');
  const initial = createInitialState(scenario, { seed: 1337, mode: 'graded' });
  const start = simTransition(initial, { type:'SELECT_BATTERY', taskIds:['reading_aloud', 'do80_naming'] });
  const state = start.state;
  assert.equal(start.event.ok, true);
  for (const [i, kind] of ['word', 'pseudoword'].entries()) {
    const trial = createTrialPrompt('reading_aloud', i);
    assert.equal(trial.readingKind, kind);
    const baseline = generatePatientResponse({ trial });
    assert.ok(baseline.blindDisplayText.includes(trial.targetWord));
    const reading = simTransition(state, { type: 'START_STIMULATION', point3: [-55.3,-55.5,-10.8],
      surface:'cortical', readingIndex:i }, fullSpatialIndex);
    const interruption = previewLiveInterruption(trial, reading.event.preview, '');
    assert.match(interruption.text, /letters/);
    assert.ok(interruption.recovery.includes(trial.targetWord));
    const completed = simTransition(reading.state, { type: 'COMPLETE_STIMULATION' }, fullSpatialIndex);
    assert.equal(completed.event.result.trueDeficit, 'reading_error');
    const classified = simTransition(completed.state, { type:'CLASSIFY_RESPONSE', classifiedDeficit:'reading_error' });
    assert.equal(classified.state.classifications.at(-1).correct, true);
    const log = exportSessionLog(classified.state);
    assert.equal(log.timeline.find(e => e.action === 'COMPLETE_STIMULATION').detail.readingItem, trial.targetWord);
    assert.match(computeDebriefScore(classified.state).summaryBullets.join(' '), /1 valid reading trial/i);
    const naming = evaluateStimulation(state, { point3: [-55.3,-55.5,-10.8], activeTaskId:'do80_naming' }, fullSpatialIndex);
    assert.equal(naming.trueDeficit, 'normal');
    assert.deepEqual(naming.falseNegative.validTasks, ['reading_aloud']);
  }
  const deep = evaluateStimulation(state, {
    point3:[-40.5,-23.6,-5], surface:'subcortical', amplitudeMa:4,
  }, fullSpatialIndex);
  assert.equal(deep.hitTractId, 'ILF_L');
  assert.equal(deep.trueDeficit, 'reading_error');
  const untested = stimHistory => assert.match(computeDebriefScore({ ...state, stimHistory }).summaryBullets.join(' '), /reading remains untested/i);
  untested([]);
  untested([{ ...deep, invalidatedByAd: true }, { ...deep, mode:'taniguchi_hf' }, { ...deep, stateConfound: true }]);
});

test('an unchanged naming trial at a reading site cannot earn mapping credit by adding a tag', () => {
  const initial=createInitialState(getScenarioById('left-posterior-temporal'), { seed:1337, mode:'practice' });
  const point3=[-55.3,-55.5,-10.8];
  let state=initial;
  for (const action of [
    { type:'SELECT_BATTERY', taskIds:['do80_naming'] },
    { type:'START_STIMULATION', point3, surface:'cortical' },
    { type:'COMPLETE_STIMULATION' },
    { type:'CLASSIFY_RESPONSE', classifiedDeficit:'normal' },
    { type:'PLACE_TAG', point3, label:'No change on task', classifiedDeficit:'normal' },
  ]) {
    const next=simTransition(state,action,fullSpatialIndex);
    assert.equal(next.event.ok,true,action.type);
    state=next.state;
  }
  assert.equal(state.stimHistory.at(-1).falseNegative,true);
  assert.equal(state.tags.at(-1).taskId,'do80_naming');
  assert.equal(state.tags.at(-1).confirmed,false);
  const breakdown=computeDebriefScore(state).mappingEfficiency.breakdown;
  assert.equal(breakdown.meaningfulNegatives,0);
  assert.equal(breakdown.creditedTags,0);
  // A useful, task-specific negative can count once. A duplicate tag
  // cannot create an extra observation.
  const control={...state, tags:[...state.tags,...state.tags],
    stimHistory:[{...state.stimHistory[0],falseNegative:false,meaningfulNegative:true}]};
  assert.equal(computeDebriefScore(control).mappingEfficiency.breakdown.creditedTags,1);
});
