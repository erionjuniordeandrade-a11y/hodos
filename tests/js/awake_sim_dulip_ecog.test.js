import { test } from 'node:test';
import { previewLiveInterruption } from '../../viewer/sim/sim_dulip_responses.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DULIP_TASKS,
  AWAKE_BATTERY_TASKS,
  BATTERY_FRAMEWORK_LABEL,
  MAPPING_BUDGET_NOTE,
  DEFICIT_CLASSIFICATION_OPTIONS,
  applyDoubleTaskSwap,
  computeBatteryBudgetCost,
  createTrialPrompt,
  generatePatientResponse,
  createSimAudio,
} from '../../viewer/sim/sim_dulip.js';

const ATLAS_ROOT = new URL('../../viewer/atlas/', import.meta.url);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('DULIP_TASKS catalog references real HCP1065 tracts and generates structured trials', async () => {
  const meta = JSON.parse(await readFile(new URL('tracts.json', ATLAS_ROOT), 'utf8'));
  const tractIds = new Set(meta.bundles.map((b) => b.id));

  const expectedTasks = [
    'counting',
    'do80_naming',
    'pptt_semantic',
    'repetition_phonological',
    'finger_tapping',
    'double_task',
    'line_bisection',
    'visual_field_naming',
    'reading_aloud',
  ];
  assert.deepEqual(
    DULIP_TASKS.map((t) => t.id),
    expectedTasks,
  );
  assert.equal(AWAKE_BATTERY_TASKS, DULIP_TASKS);
  assert.match(BATTERY_FRAMEWORK_LABEL, /Montpellier/i);
  assert.match(MAPPING_BUDGET_NOTE, /mapping-cycle/i);

  for (const task of DULIP_TASKS) {
    assert.equal(task.pacingSec, 4);
    assert.ok(task.timeCostSec > 0);
    assert.ok(task.targetTracts.length > 0);
    for (const tid of task.targetTracts) {
      assert.ok(tractIds.has(tid), `DULIP task ${task.id} targetTract ${tid} must exist in tracts.json`);
    }

    const p0 = createTrialPrompt(task.id, 0);
    const p1 = createTrialPrompt(task.id, 1);
    assert.equal(p0.taskId, task.id);
    assert.equal(p0.stimulusType, task.stimulusType);
    assert.equal(p0.pacingSec, 4);
    assert.ok(typeof p0.title === 'string' && p0.title.length > 0);
    assert.ok(typeof p0.expectedResponse === 'string' && p0.expectedResponse.length > 0);
    assert.equal(p1.trialIndex, 1);
  }

  const do80 = createTrialPrompt('do80_naming', 0);
  assert.ok(do80.svgPath && do80.target === 'Cat');

  const pptt = createTrialPrompt('pptt_semantic', 0);
  assert.equal(pptt.cue, 'Pyramid');
  assert.deepEqual(pptt.choices, ['Palm tree', 'Pine tree']);
  for (let i = 0; i < 8; i++) {
    const p = createTrialPrompt('pptt_semantic', i);
    assert.equal(/eskimo/i.test(JSON.stringify(p)), false);
  }
  for (let i = 0; i < 6; i++) {
    const c = createTrialPrompt('counting', i);
    assert.ok(c.sequence.every((n) => Number(n) >= 1 && Number(n) <= 10), `counting must stay in 1–10: ${c.sequence}`);
  }
  const rpVis = createTrialPrompt('visual_field_naming', 0, { targetQuadrant: 'lower_left' });
  assert.equal(rpVis.quadrantKey, 'lower_left');
  assert.match(rpVis.quadrant, /Left Inferior/i);

  // Phonotactically valid pseudoword repetition (prevents lexical/semantic rescue)
  const pseudo0 = createTrialPrompt('repetition_phonological', 0);
  const pseudo1 = createTrialPrompt('repetition_phonological', 1);
  assert.equal(pseudo0.isPseudoword, true);
  assert.equal(pseudo0.targetWord, 'blatrimo');
  assert.equal(pseudo1.targetWord, 'paltrena');
  assert.equal(DULIP_TASKS.find((t) => t.id === 'repetition_phonological')?.shortName, 'Pseudowords');
  assert.equal(DULIP_TASKS.find((t) => t.id === 'double_task')?.badge, 'Replaces #2 + #5');
  assert.match(DULIP_TASKS.find((t) => t.id === 'finger_tapping')?.clinicalNote ?? '', /negative motor network/i);

  // Double-Task auto-swap & synergy budget math (95 s vs 75 + 50 = 125 s, saving 30 s)
  const swappedIn = applyDoubleTaskSwap(
    ['counting', 'do80_naming', 'pptt_semantic', 'repetition_phonological', 'finger_tapping'],
    'double_task',
    true,
  );
  assert.deepEqual(swappedIn, ['counting', 'pptt_semantic', 'repetition_phonological', 'double_task']);

  const swappedOut = applyDoubleTaskSwap(swappedIn, 'do80_naming', true);
  assert.deepEqual(swappedOut, ['counting', 'pptt_semantic', 'repetition_phonological', 'do80_naming']);

  const optimal = computeBatteryBudgetCost(['counting', 'double_task', 'pptt_semantic', 'repetition_phonological']);
  assert.equal(optimal.effectiveCostSec, 275);
  assert.match(optimal.synergyNote, /saves 30 s/i);

  const deduped = computeBatteryBudgetCost([
    'counting',
    'do80_naming',
    'pptt_semantic',
    'repetition_phonological',
    'finger_tapping',
    'double_task',
  ]);
  assert.equal(deduped.rawCostSec, 400);
  assert.equal(deduped.mergeSavingsSec, 125);
  assert.equal(deduped.effectiveCostSec, 275);

  const standalone = computeBatteryBudgetCost([
    'counting',
    'do80_naming',
    'pptt_semantic',
    'repetition_phonological',
    'finger_tapping',
  ]);
  assert.equal(standalone.mergeSavingsSec, 0);
  assert.equal(standalone.effectiveCostSec, 305);
});

test('generatePatientResponse distinguishes positive deficits, false negatives, and fatigue deterministically', () => {
  const trial = createTrialPrompt('pptt_semantic', 0);

  const posA = generatePatientResponse({
    taskId: 'pptt_semantic',
    trial,
    deficitType: 'semantic_paraphasia',
    fatigue: 0.1,
    isFalseNegative: false,
    rng: mulberry32(42),
  });
  const posB = generatePatientResponse({
    taskId: 'pptt_semantic',
    trial,
    deficitType: 'semantic_paraphasia',
    fatigue: 0.1,
    isFalseNegative: false,
    rng: mulberry32(42),
  });
  assert.deepEqual(posA, posB, 'seeded patient responses must be deterministic');
  assert.equal(posA.status, 'semantic_paraphasia');
  assert.match(posA.text, /Pine tree/);

  const countTrial = createTrialPrompt('counting', 0);
  const fn = generatePatientResponse({
    taskId: 'counting',
    trial: countTrial,
    deficitType: 'semantic_paraphasia',
    fatigue: 0.1,
    isFalseNegative: true,
    rng: mulberry32(7),
  });
  assert.equal(fn.status, 'normal');
  assert.equal(fn.text, countTrial.expectedResponse);

  const bisectionTrial = createTrialPrompt('line_bisection', 0);
  const neglect = generatePatientResponse({
    taskId: 'line_bisection',
    trial: bisectionTrial,
    deficitType: 'neglect_shift',
    fatigue: 0.2,
    isFalseNegative: false,
    rng: mulberry32(99),
  });
  assert.equal(neglect.status, 'neglect_shift');
  assert.ok(neglect.neglectOffsetPct >= 15, `expected rightward offset >= 15%, got ${neglect.neglectOffsetPct}`);

  for (const deficit of [
    'speech_arrest',
    'phonological_paraphasia',
    'articulatory_slur',
    'motor_arrest',
    'visual_miss',
    'mep_twitch',
    'anomia',
    'sensory_paresthesia',
    'hesitation',
  ]) {
    const r = generatePatientResponse({
      taskId: 'do80_naming',
      trial: createTrialPrompt('do80_naming', 1),
      deficitType: deficit,
      fatigue: 0.15,
      isFalseNegative: false,
      rng: mulberry32(13),
    });
    assert.equal(r.status, deficit);
    assert.ok(r.latencyMs > 0);
    assert.ok(typeof r.text === 'string' && r.text.length > 0);
    if (deficit === 'motor_arrest') {
      assert.equal(/HF monopolar MEP/i.test(r.text), false);
      assert.match(r.text, /clonic twitching/i);
    }
  }

  // Double-task neglect describes arm extinction without line-bisection offset
  const dtNeglect = generatePatientResponse({
    taskId: 'double_task',
    trial: createTrialPrompt('double_task', 0),
    deficitType: 'neglect_shift',
    fatigue: 0.1,
    rng: mulberry32(21),
  });
  assert.equal(dtNeglect.status, 'neglect_shift');
  assert.equal(dtNeglect.neglectOffsetPct, undefined);
  assert.match(dtNeglect.text, /Stopped moving contralateral left arm/i);

  const lowFatigue = generatePatientResponse({
    taskId: 'do80_naming',
    deficitType: null,
    fatigue: 0.0,
    rng: () => 0.5,
  });
  const highFatigue = generatePatientResponse({
    taskId: 'do80_naming',
    deficitType: null,
    fatigue: 0.75,
    rng: () => 0.5,
  });
  assert.ok(highFatigue.latencyMs > lowFatigue.latencyMs);

  const audio = createSimAudio();
  assert.equal(audio.isMuted(), true);
  audio.setMuted(false);
  assert.equal(audio.playPacingTick(), false);
  assert.equal(audio.playStimHum('penfield_60hz', 0.4), false);
  assert.equal(audio.playStimHum({ mode: 'taniguchi_hf', durationSec: 0.3 }), false);
  assert.equal(audio.playAdAlarm(), false);
  assert.equal(audio.speak('This is a cat'), false);
  audio.dispose();
});

test('DEFICIT_CLASSIFICATION_OPTIONS and blindDisplayText never leak technical labels or tract names', () => {
  const expectedOptionIds = [
    'speech_arrest',
    'semantic_paraphasia',
    'phonological_paraphasia',
    'articulatory_slur',
    'neglect_shift',
    'motor_arrest',
    'visual_miss',
    'mep_twitch',
    'anomia',
    'sensory_paresthesia',
    'reading_error',
    'normal',
  ];
  assert.deepEqual(
    DEFICIT_CLASSIFICATION_OPTIONS.map((o) => o.id),
    expectedOptionIds,
  );
  for (const opt of DEFICIT_CLASSIFICATION_OPTIONS) {
    assert.ok(opt.label && opt.shortLabel && opt.cue);
  }

  const forbiddenTerms =
    /\b(paraphasia|semantic|phonological|phonemic|speech arrest|arrest|neglect|dysarthria|articulatory|mep|anomia|paresthesia|hemispatial|quadrantanopia|ifof|slf|cst|fat|ilf|tract|false negative)\b/i;

  const combinations = [
    ['counting', 'speech_arrest'],
    ['do80_naming', 'speech_arrest'],
    ['do80_naming', 'semantic_paraphasia'],
    ['pptt_semantic', 'semantic_paraphasia'],
    ['repetition_phonological', 'phonological_paraphasia'],
    ['do80_naming', 'articulatory_slur'],
    ['line_bisection', 'neglect_shift'],
    ['double_task', 'neglect_shift'],
    ['finger_tapping', 'motor_arrest'],
    ['visual_field_naming', 'visual_miss'],
    ['reading_aloud', 'reading_error'],
    ['finger_tapping', 'mep_twitch'],
    ['do80_naming', 'anomia'],
    ['finger_tapping', 'sensory_paresthesia'],
    ['do80_naming', 'hesitation'],
    ['do80_naming', 'normal'],
    ['counting', null],
  ];

  for (const [taskId, deficitType] of combinations) {
    const res = generatePatientResponse({
      taskId,
      trial: createTrialPrompt(taskId, 0),
      deficitType,
      fatigue: 0.2,
      isFalseNegative: false,
      rng: mulberry32(101),
    });
    assert.ok(
      typeof res.blindDisplayText === 'string' && res.blindDisplayText.length > 5,
      `missing blindDisplayText for ${taskId}/${deficitType}`,
    );
    assert.ok(
      typeof res.diagnosticHint === 'string' && res.diagnosticHint.length > 5,
      `missing diagnosticHint for ${taskId}/${deficitType}`,
    );
    assert.equal(
      forbiddenTerms.test(res.blindDisplayText),
      false,
      `blindDisplayText leaked technical term for ${taskId}/${deficitType}: "${res.blindDisplayText}"`,
    );
  }

  const fnRes = generatePatientResponse({
    taskId: 'counting',
    trial: createTrialPrompt('counting', 0),
    deficitType: 'semantic_paraphasia',
    fatigue: 0.1,
    isFalseNegative: true,
    rng: mulberry32(55),
  });
  assert.equal(fnRes.status, 'normal');
  assert.equal(forbiddenTerms.test(fnRes.blindDisplayText), false);
  assert.match(fnRes.diagnosticHint, /false negative/i);
});

test('visual field naming pairs opposite pictures and misses only the quadrant at risk', () => {
  for (const [targetQuadrant, index, target, comparison] of [
    ['lower_left', 0, 'lower_left', 'upper_right'],
    ['right_field', 0, 'upper_right', 'lower_left'],
    ['right_field', 1, 'lower_right', 'upper_left'],
  ]) {
    const trial = createTrialPrompt('visual_field_naming', index, { targetQuadrant });
    assert.equal(trial.quadrantKey, target);
    assert.equal(trial.comparisonKey, comparison);
    assert.notEqual(trial.comparisonItem, trial.peripheralItem);
    const normal = generatePatientResponse({ trial });
    const miss = generatePatientResponse({ trial, deficitType: 'visual_miss' });
    for (const response of [normal, miss]) {
      assert.ok(response.blindDisplayText.toLowerCase().includes(trial.comparisonItem.toLowerCase()));
      assert.doesNotMatch(response.blindDisplayText, /middle|foveal/);
    }
    assert.ok(normal.blindDisplayText.toLowerCase().includes(trial.peripheralItem.toLowerCase()));
    assert.ok(!miss.blindDisplayText.toLowerCase().includes(trial.peripheralItem.toLowerCase()));
    assert.ok(miss.text.includes(trial.quadrant));
    const preview = previewLiveInterruption(trial, {
      activeTaskId: trial.taskId, deficitTriggered: true, deficitType: 'visual_miss',
    }, '');
    assert.equal(preview.speech, miss.speechText);
    assert.ok(preview.recovery.includes(trial.expectedResponse));
  }
});

test('bisection errors keep the simulated direction across trials and report the correct sign', () => {
  for (const [caseSeed, side, sign] of [[1337, 'right', 1], [1338, 'left', -1]]) {
    for (let index = 0; index < 4; index++) {
      const trial = createTrialPrompt('line_bisection', index, { caseSeed });
      const response = generatePatientResponse({ trial, deficitType: 'neglect_shift', rng: () => 0.4 });
      assert.equal(Math.sign(response.neglectOffsetPct), sign);
      assert.ok(response.blindDisplayText.includes('far to the ' + side));
      assert.ok(response.blindDisplayText.includes((sign > 0 ? '+' : '') + response.neglectOffsetPct + '%'));
      assert.ok(response.text.includes(side + 'ward'));
    }
  }
});
