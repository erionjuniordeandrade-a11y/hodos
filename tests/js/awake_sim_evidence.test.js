import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, validateScenario } from '../../viewer/sim/sim_scenarios.js';
import { applyCaseVariant, CASE_VARIANTS } from '../../viewer/sim/sim_case_variants.js';
import { createInitialState, simTransition, exportSessionLog } from '../../viewer/sim/sim_fsm.js';
import { sourcesFor } from '../../viewer/sim/sim_evidence.js';

test('each fictional case pairs observations with a publication and omits fabricated patient measurements', () => {
  const primary = {
    'left-insular-opercular': 23778263, 'right-parietal': 22067336,
    'left-sma-frontal': 33615216, 'left-posterior-temporal': 23226349,
  };
  for (const base of SCENARIOS) for (const {id} of CASE_VARIANTS) {
    const sc = applyCaseVariant(base, id);
    assert.equal(validateScenario(sc).valid, true);
    assert.match(sc.clinical_vignette, /Fictional teaching case/);
    assert.doesNotMatch(sc.clinical_vignette + sc.learning_objectives.join(' '), /year-old|%|\d+ (?:mA|mm)\b/);
    if (id !== 'primary_lgg') assert.doesNotMatch(sc.clinical_vignette, /presumed low-grade/i);
    const sources = sourcesFor(sc.id);
    for (const pmid of [primary[sc.id], 20578169, 32019940, 26351094, 35454957, 28506487, 22270233, 9452250]) {
      assert(sources.some(s => s.url === 'https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/' && s.observation.length > 30));
    }
  }
});

test('learner practice is open-ended and never computes a grade or publishes simulator physiology', () => {
  const initial = createInitialState(SCENARIOS[0], {seed:42, openEndedPractice:true});
  const tasks = ['counting','double_task','pptt_semantic','repetition_phonological','line_bisection','visual_field_naming'];
  const selected = simTransition(initial, {type:'SELECT_BATTERY',taskIds:tasks});
  assert.equal(selected.event.ok, true);
  const active = simTransition(selected.state, {type:'TICK_TIME',deltaSec:9999}).state;
  assert.equal(active.stage, 'CORTICAL_MAPPING');
  const closed = simTransition(active, {type:'CLOSE_CAVITY'}).state;
  assert.deepEqual(closed.debrief, {practice:true});
  const extra = {action:'COMPLETE_STIMULATION', summary:'Invented distance 3 mm',detail:{
    mepReadout:{muscle:'Hand',latencyMs:18,amplitudeUv:500}, mepPct:73, trueDeficit:'normal',
    activeTaskId:'counting',hitFraction:0.1, brainShiftMm:2, score:42,
  }};
  const record = exportSessionLog({...closed,timeline:[...closed.timeline,extra]}, {
    reference:100, notes:[{phase:'check',mepPct:73,timeSec:11,eor:35}], samples:[],reason:'Mapping only',
  });
  assert.match(record.educationalNotice, /Fictional/);
  assert.equal(record.mode, 'blind');
  assert.deepEqual(record.timeline.at(-1).detail.mepReadout,{muscle:'Hand'});
  assert.equal(record.timeline.at(-1).detail.trueDeficit,'normal');
  assert.deepEqual(record.rehearsal.notes,[{phase:'check'}]);
  assert.doesNotMatch(JSON.stringify(record),/latencyMs|amplitudeUv|mepPct|brainShiftMm|eorPercent|overall|score|hitFraction|timeSec|3 mm/i);
});
