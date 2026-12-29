// DuLIP-inspired awake intraoperative task battery catalog, blind classification options,
// and public entry exports (re-exporting trial/response generator and audio helper).
// Note: each task's `timeCostSec` represents intraoperative mapping-cycle budget overhead
// (task-rotation setup & monitoring time inside the awake OR window, not literal full
// preoperative 80-item neuropsychology administration time).

import {
  COUNTING_TRIALS,
  DO80_TRIALS,
  PPTT_TRIALS,
  REPETITION_TRIALS,
  READING_PAIRS,
  LINE_BISECTION_TRIALS,
  MOTOR_TRIALS,
  DOUBLE_TASK_TRIALS,
  VISUAL_QUADRANT_TRIALS,
  OPPOSITE_QUADRANT,
  QUADRANT_LABELS,
} from './sim_dulip_items.js';
import { buildPatientResponse } from './sim_dulip_responses.js';
export { createSimAudio } from './sim_dulip_audio.js';

export const UNCHANGED_TASK_LABEL = 'No change on task';
export const BATTERY_FRAMEWORK_LABEL =
  'Multimodal Awake Battery (Montpellier / Duffau + DuLIP repetition)';

export const MAPPING_BUDGET_NOTE =
  'Intraoperative OR mapping-cycle rotation budget (not literal pre-op full-battery duration). Double-Task merges contralateral limb movement + DO-80 naming simultaneously, crediting overlap time.';

export const DULIP_TASKS = Object.freeze([
  Object.freeze({
    id: 'counting',
    name: 'Automatic Speech (Counting 1–10)',
    shortName: 'Counting',
    domain: 'Articulation & Initiation',
    timeCostSec: 40,
    pacingSec: 4,
    targetTracts: Object.freeze(['SLF3_L', 'FAT_L']),
    stimulusType: 'sequence',
    carrierPhrase: 'Count aloud steadily in sequence (1 to 10)',
    clinicalNote: 'Calibrates cortical threshold and maps ventral premotor speech arrest / anarthria (vPMC / SLF-III) and initiation arrest (FAT). Retire after cortical mapping.',
  }),
  Object.freeze({
    id: 'do80_naming',
    name: 'Picture Naming (DO-80 + Carrier Phrase)',
    shortName: 'DO-80 Naming',
    domain: 'Lexical Naming',
    timeCostSec: 75,
    pacingSec: 4,
    targetTracts: Object.freeze(['AF_L', 'IFOF_L', 'SLF3_L']),
    stimulusType: 'object',
    carrierPhrase: 'Carrier phrase ("This is a...") + object name within 4 s',
    clinicalNote: '"This is a [noun]..." — separates anomia (fluent carrier, missing noun) from speech arrest across perisylvian cortex and deep AF / IFOF borders.',
  }),
  Object.freeze({
    id: 'pptt_semantic',
    name: 'Non-Verbal Semantics (PPTT)',
    shortName: 'PPTT Semantic',
    domain: 'Non-Verbal Semantics',
    timeCostSec: 75,
    pacingSec: 4,
    targetTracts: Object.freeze(['IFOF_L', 'IFOF_R']),
    stimulusType: 'semantic_pair',
    carrierPhrase: 'Match the top cue picture to the semantically related lower picture',
    clinicalNote: 'Pyramids & Palm Trees visual matching. Probes semantic processing near the deep ventral IFOF at the limen insulae and temporal stem. (Paced for 4.0 s DES window.)',
  }),
  Object.freeze({
    id: 'repetition_phonological',
    name: 'Pseudoword & Word Repetition',
    shortName: 'Pseudowords',
    domain: 'Phonology',
    timeCostSec: 65,
    pacingSec: 4,
    targetTracts: Object.freeze(['AF_L', 'SLF3_L']),
    stimulusType: 'word',
    carrierPhrase: 'Repeat unfamiliar pseudowords aloud cleanly within 4 s',
    clinicalNote: 'Isolates the dorsal phonological stream (AF and SLF-III) from lexical rescue, catching phonemic paraphasias and articulatory breakdown.',
  }),
  Object.freeze({
    id: 'finger_tapping',
    name: 'Continuous Limb Movement (Arm/Hand)',
    shortName: 'Limb Motor',
    domain: 'Motor & Praxis',
    timeCostSec: 50,
    pacingSec: 4,
    targetTracts: Object.freeze(['CST_L', 'CST_R', 'TR_S_R', 'CC']),
    stimulusType: 'motor',
    carrierPhrase: 'Maintain continuous contralateral arm/hand flexion–extension',
    clinicalNote: 'Rhythmic contralateral flexion-extension to monitor the corticospinal tract (PLIC) and negative motor network (NMN) during deep insular resection.',
  }),
  Object.freeze({
    id: 'double_task',
    name: 'Double-Task (Naming + Limb Movement)',
    shortName: 'Double-Task',
    badge: 'Replaces #2 + #5',
    domain: 'Dual Network Load',
    timeCostSec: 95,
    pacingSec: 4,
    targetTracts: Object.freeze(['SLF2_R', 'SLF3_R', 'CST_L', 'CST_R', 'FAT_L', 'AF_L', 'IFOF_L', 'TR_S_R', 'CC']),
    stimulusType: 'motor',
    carrierPhrase: 'Simultaneous DO-80 naming and contralateral limb flexion–extension',
    clinicalNote: 'Simultaneous DO-80 naming and contralateral limb movement. Observe speech and movement separately. One can change while the other continues.',
  }),
  Object.freeze({
    id: 'line_bisection',
    name: 'Horizontal Line Bisection',
    shortName: 'Line Bisection',
    domain: 'Spatial Attention',
    timeCostSec: 60,
    pacingSec: 4,
    targetTracts: Object.freeze(['SLF2_R', 'SLF3_R']),
    stimulusType: 'line',
    carrierPhrase: 'Mark the exact midpoint of the horizontal line',
    clinicalNote: 'Screens for visuospatial neglect (right SLF-II / parietal). Low yield for a left-dominant anterior-superior insular corridor.',
  }),
  Object.freeze({
    id: 'visual_field_naming',
    name: 'Dual-Quadrant Visual Field Naming',
    shortName: 'Visual Quadrant',
    domain: 'Visual Pathway',
    timeCostSec: 65,
    pacingSec: 4,
    targetTracts: Object.freeze(['OR_L', 'OR_R']),
    stimulusType: 'visual_quadrant',
    carrierPhrase: 'Fixate the central cross and name both pictures in diagonally opposite quadrants',
    clinicalNote: 'Compare the at-risk quadrant with the opposite one. Check fixation and baseline naming before interpreting a missed picture. A screen cannot exclude a field deficit.',
  }),
  // Fictional items and time cost. For the clinical task, see Zemmoura et al.
  // (PMID 25684729) and the sagittal stratum series (PMID 24484222).
  Object.freeze({
    id: 'reading_aloud',
    name: 'Word & Pseudoword Reading',
    shortName: 'Read aloud',
    domain: 'Reading',
    timeCostSec: 65,
    pacingSec: 4,
    targetTracts: Object.freeze(['ILF_L']),
    stimulusType: 'print',
    carrierPhrase: 'Read the print aloud',
    clinicalNote: 'Compare familiar words and invented strings with baseline. A change can involve several pathways. Check vision, speech and picture naming separately.',
  }),
]);

export function tasksForScenario(scenario) {
  return DULIP_TASKS.filter(t => t.id !== 'reading_aloud' || scenario?.id === 'left-posterior-temporal');
}

export const AWAKE_BATTERY_TASKS = DULIP_TASKS;

const TASK_BY_ID = Object.freeze(
  Object.fromEntries(DULIP_TASKS.map((t) => [t.id, t])),
);

export const DEFICIT_CLASSIFICATION_OPTIONS = Object.freeze([
  Object.freeze({
    id: 'speech_arrest',
    label: 'Speech Arrest / Initiation Block',
    shortLabel: 'Speech Arrest',
    cue: 'Abrupt silence or mid-sequence initiation block with intact comprehension',
  }),
  Object.freeze({
    id: 'semantic_paraphasia',
    label: 'Semantic Paraphasia',
    shortLabel: 'Semantic',
    cue: 'Meaning-related substitution or conceptual picture mismatch',
  }),
  Object.freeze({
    id: 'phonological_paraphasia',
    label: 'Phonological Paraphasia',
    shortLabel: 'Phonological',
    cue: 'Phoneme/syllable distortion or repetition breakdown',
  }),
  Object.freeze({
    id: 'articulatory_slur',
    label: 'Articulatory Slur / Dysarthria',
    shortLabel: 'Dysarthria',
    cue: 'Labored, slurred orofacial speech articulation',
  }),
  Object.freeze({
    id: 'neglect_shift',
    label: 'Spatial Attention Shift',
    shortLabel: 'Spatial Shift',
    cue: 'Reproducible midpoint shift relative to baseline in either direction',
  }),
  Object.freeze({
    id: 'motor_arrest',
    label: 'Motor / Sensory Arrest',
    shortLabel: 'Motor Arrest',
    cue: 'Abrupt contralateral hand freeze, heaviness, or paresthesia',
  }),
  Object.freeze({
    id: 'visual_miss',
    label: 'Visual Field Deficit',
    shortLabel: 'Visual Miss',
    cue: 'Missed peripheral quadrant target or transient visual shadowing',
  }),
  Object.freeze({
    id: 'mep_twitch',
    label: 'Positive Motor Twitch (MEP)',
    shortLabel: 'MEP Twitch',
    cue: 'Involuntary contralateral limb jerk evoked by stimulation',
  }),
  Object.freeze({
    id: 'anomia',
    label: 'Anomia / Hesitation',
    shortLabel: 'Anomia',
    cue: 'Fluent carrier phrase with missing noun or lexical retrieval block',
  }),
  Object.freeze({
    id: 'sensory_paresthesia',
    label: 'Sensory Paresthesia',
    shortLabel: 'Paresthesia',
    cue: 'Contralateral tingling, numbness, or dysesthesia (somatosensory TR_S)',
  }),
  Object.freeze({
    id: 'reading_error',
    label: 'Reading Disruption',
    shortLabel: 'Reading',
    cue: 'Unable to read familiar print aloud despite seeing the letters and speaking',
  }),
  Object.freeze({
    id: 'normal',
    label: UNCHANGED_TASK_LABEL,
    shortLabel: 'No change',
    cue: 'No new change from baseline on this task. Other functions may remain untested.',
  }),
]);

export function getDulipTaskById(taskId) {
  return TASK_BY_ID[taskId] ?? null;
}

/**
 * Apply mutual-exclusion auto-swap between Double-Task (#6) and standalone DO-80 (#2) + Limb Movement (#5):
 * - Checking `double_task` removes standalone `do80_naming` and `finger_tapping` (95 s vs 125 s, saving 30 s).
 * - Checking `do80_naming` or `finger_tapping` while `double_task` is active removes `double_task`.
 */
export function applyDoubleTaskSwap(selectedTaskIds = [], toggledTaskId, checked) {
  const next = new Set(Array.isArray(selectedTaskIds) ? selectedTaskIds : []);
  if (!toggledTaskId) return Array.from(next);

  if (checked) {
    if (toggledTaskId === 'double_task') {
      next.delete('do80_naming');
      next.delete('finger_tapping');
      next.add('double_task');
    } else if (toggledTaskId === 'do80_naming' || toggledTaskId === 'finger_tapping') {
      next.delete('double_task');
      next.add(toggledTaskId);
    } else {
      next.add(toggledTaskId);
    }
  } else {
    next.delete(toggledTaskId);
  }
  return Array.from(next);
}

/**
 * Compute intraoperative mapping-cycle budget cost with Double-Task synergy.
 * Double-Task (95 s) replaces standalone DO-80 (75 s) + Limb Movement (50 s) = 125 s (saving 30 s)
 * and never double-charges standalone `do80_naming` or `finger_tapping` if co-present.
 */
export function computeBatteryBudgetCost(taskIds = [], taskCosts = null) {
  const unique = Array.from(new Set(Array.isArray(taskIds) ? taskIds : []));
  const selected = new Set(unique);
  const costOf = (id) =>
    taskCosts && Number.isFinite(taskCosts[id])
      ? taskCosts[id]
      : (TASK_BY_ID[id]?.timeCostSec ?? 0);

  let rawCostSec = 0;
  for (const id of unique) {
    rawCostSec += costOf(id);
  }

  let mergeSavingsSec = 0;
  const hasDouble = selected.has('double_task');
  if (hasDouble) {
    if (selected.has('do80_naming')) mergeSavingsSec += costOf('do80_naming');
    if (selected.has('finger_tapping')) mergeSavingsSec += costOf('finger_tapping');
  }

  const effectiveCostSec = Math.max(0, rawCostSec - mergeSavingsSec);
  const synergyNote = hasDouble
    ? 'Double-Task active — replaces standalone DO-80 + Limb Movement (saves 30 s)'
    : '';

  return { rawCostSec, mergeSavingsSec, effectiveCostSec, synergyNote };
}

/** Create a structured visual prompt object for the active task, trial index, and optional scenario hints. */
export function createTrialPrompt(taskId, trialIndex = 0, options = {}) {
  const task = getDulipTaskById(taskId) ?? DULIP_TASKS[0];
  const idx = Math.abs(Math.trunc(Number(trialIndex) || 0));
  const base = {
    taskId: task.id,
    trialIndex: idx,
    stimulusType: task.stimulusType,
    pacingSec: task.pacingSec,
    carrierPhrase: task.carrierPhrase,
  };

  switch (task.id) {
    case 'counting': {
      const item = COUNTING_TRIALS[idx % COUNTING_TRIALS.length];
      return { ...base, title: item.promptLabel, sequence: [...item.sequence], expectedResponse: item.expectedResponse };
    }
    case 'do80_naming': {
      const item = DO80_TRIALS[idx % DO80_TRIALS.length];
      return {
        ...base, title: item.target, target: item.target, category: item.category, icon: item.icon,
        svgPath: item.svgPath, semanticFoil: item.semanticFoil, phonologicalFoil: item.phonologicalFoil,
        expectedResponse: `This is a ${item.target.toLowerCase()}.`, carrierPhrase: 'This is a...',
      };
    }
    case 'pptt_semantic': {
      const item = PPTT_TRIALS[idx % PPTT_TRIALS.length];
      return {
        ...base, title: `${item.cue} → ${item.choices[0]} vs ${item.choices[1]}`, cue: item.cue,
        choices: [...item.choices], correctIndex: item.correctIndex, correctChoice: item.choices[item.correctIndex],
        wrongChoice: item.wrongChoice, expectedResponse: `${item.cue} goes with ${item.choices[item.correctIndex]}.`,
      };
    }
    case 'repetition_phonological': {
      const item = REPETITION_TRIALS[idx % REPETITION_TRIALS.length];
      return {
        ...base, title: item.word, targetWord: item.word, isPseudoword: true,
        phonologicalError: item.phonologicalError, expectedResponse: item.word, carrierPhrase: 'Repeat pseudoword:',
      };
    }
    case 'reading_aloud': {
      const targetWord = READING_PAIRS[Math.floor(idx / 2) % READING_PAIRS.length][idx % 2];
      const readingKind = idx % 2 ? 'pseudoword' : 'word';
      return { ...base, title: targetWord, targetWord, readingKind, expectedResponse: targetWord };
    }
    case 'line_bisection': {
      const item = LINE_BISECTION_TRIALS[idx % LINE_BISECTION_TRIALS.length];
      return {
        // A fictional patient has a repeatable direction, independent of line width.
        ...base, shiftDirection: options.caseSeed % 2 === 0 ? -1 : 1,
        title: item.label, lineWidthPct: item.lineWidthPct, trueCenterPct: item.trueCenterPct,
        expectedResponse: 'Midpoint marked accurately (within ±3% of center).',
      };
    }
    case 'finger_tapping': {
      const item = MOTOR_TRIALS[idx % MOTOR_TRIALS.length];
      return {
        ...base, title: item.pattern, pattern: item.pattern, cadenceBpm: item.cadenceBpm, cueText: item.cueText,
        expectedResponse: 'Steady contralateral limb movement preserved.',
      };
    }
    case 'double_task': {
      const item = DOUBLE_TASK_TRIALS[idx % DOUBLE_TASK_TRIALS.length];
      return {
        ...base, ...item, title: item.motorCue, cognitiveCue: 'Name the picture while moving',
      };
    }
    case 'visual_field_naming': {
      const [comparisonItem, peripheralItem] = VISUAL_QUADRANT_TRIALS[idx % VISUAL_QUADRANT_TRIALS.length];
      // Sample a broad right field one quadrant at a time, never both at once.
      const quadrantKey = Object.hasOwn(OPPOSITE_QUADRANT, options.targetQuadrant)
        ? options.targetQuadrant : idx % 2 ? 'lower_right' : 'upper_right';
      const comparisonKey = OPPOSITE_QUADRANT[quadrantKey];
      const quadrant = QUADRANT_LABELS[quadrantKey];
      const comparisonQuadrant = QUADRANT_LABELS[comparisonKey];
      return {
        ...base, title: `${comparisonItem} (${comparisonQuadrant}) + ${peripheralItem} (${quadrant})`,
        comparisonItem, comparisonKey, comparisonQuadrant, peripheralItem, quadrant, quadrantKey,
        expectedResponse: `${comparisonItem} and ${peripheralItem.toLowerCase()}.`,
      };
    }
    default:
      return { ...base, title: task.name, expectedResponse: 'Normal baseline response.' };
  }
}

/** Generate a simulated awake patient response for a trial and stimulation outcome. */
export function generatePatientResponse({
  taskId,
  trial,
  deficitType = null,
  fatigue = 0,
  isFalseNegative = false,
  rng = Math.random,
} = {}) {
  const prompt = trial ?? createTrialPrompt(taskId ?? 'do80_naming', 0);
  return buildPatientResponse({ prompt, deficitType, fatigue, isFalseNegative, rng });
}
