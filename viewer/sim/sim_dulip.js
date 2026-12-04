// DuLIP-inspired awake intraoperative task battery catalog, blind classification options,
// and public entry exports (re-exporting trial/response generator and audio helper).
// Note: each task's `timeCostSec` represents intraoperative mapping-cycle budget overhead
// (task-rotation setup & monitoring time inside the awake OR window, not literal full
// preoperative 80-item neuropsychology administration time).

import { buildPatientResponse } from './sim_dulip_responses.js';
export { createSimAudio } from './sim_dulip_audio.js';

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
    targetTracts: Object.freeze(['AF_L', 'IFOF_L', 'ILF_L', 'SLF3_L', 'FAT_L']),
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
    clinicalNote: 'Pyramids & Palm Trees visual matching. Protects the deep ventral IFOF at the limen insulae and temporal stem. (Paced for 4.0 s DES window.)',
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
    clinicalNote: 'Simultaneous DO-80 naming and contralateral limb movement. Gold standard for opercular/insular cases—catches NMN arrest and monitors language + motor in parallel.',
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
    targetTracts: Object.freeze(['OR_L', 'OR_R', 'ILF_L']),
    stimulusType: 'visual_quadrant',
    carrierPhrase: 'Fixate center and name both foveal + contralateral quadrant items',
    clinicalNote: 'Protects optic radiations (Meyer\'s loop). Reserve for posterior-inferior insular or deep temporal stem extension.',
  }),
]);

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
    label: 'Hemispatial Neglect Shift',
    shortLabel: 'Neglect',
    cue: 'Reproducible rightward midpoint bias ignoring the left half',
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
    cue: 'Fluent carrier phrase with missing noun or lexical retrieval block (ILF/IFOF)',
  }),
  Object.freeze({
    id: 'sensory_paresthesia',
    label: 'Sensory Paresthesia',
    shortLabel: 'Paresthesia',
    cue: 'Contralateral tingling, numbness, or dysesthesia (somatosensory TR_S)',
  }),
  Object.freeze({
    id: 'normal',
    label: 'Normal / Negative Site',
    shortLabel: 'Normal',
    cue: 'Fluent, accurate baseline performance without disruption',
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

const COUNTING_TRIALS = Object.freeze([
  { promptLabel: 'Count 1 → 5', sequence: ['1', '2', '3', '4', '5'], expectedResponse: '1, 2, 3, 4, 5' },
  { promptLabel: 'Count 6 → 10', sequence: ['6', '7', '8', '9', '10'], expectedResponse: '6, 7, 8, 9, 10' },
  { promptLabel: 'Count 1 → 10', sequence: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], expectedResponse: '1, 2, 3, 4, 5, 6, 7, 8, 9, 10' },
  { promptLabel: 'Count 1 → 5', sequence: ['1', '2', '3', '4', '5'], expectedResponse: '1, 2, 3, 4, 5' },
]);

const DO80_TRIALS = Object.freeze([
  { target: 'Cat', category: 'Animal', icon: 'cat', svgPath: 'M12 28 L16 14 L22 20 L34 20 L40 14 L44 28 C44 37 37 42 28 42 C19 42 12 37 12 28 Z M21 29 A2 2 0 1 0 21 29.1 M35 29 A2 2 0 1 0 35 29.1', semanticFoil: 'Dog', phonologicalFoil: 'Cap... tat' },
  { target: 'Hammer', category: 'Tool', icon: 'hammer', svgPath: 'M14 16 L36 16 L40 20 L36 24 L29 24 L29 44 L23 44 L23 24 L14 24 Z', semanticFoil: 'Wrench', phonologicalFoil: 'Ham-pler' },
  { target: 'Anchor', category: 'Maritime', icon: 'anchor', svgPath: 'M28 11 A4 4 0 1 0 28 19 A4 4 0 1 0 28 11 M28 19 L28 43 M18 24 L38 24 M14 33 C15 41 21 44 28 44 C35 44 41 41 42 33', semanticFoil: 'Boat', phonologicalFoil: 'Am-kor' },
  { target: 'Scissors', category: 'Tool', icon: 'scissors', svgPath: 'M17 17 A5 5 0 1 0 17 27 A5 5 0 1 0 17 17 M17 31 A5 5 0 1 0 17 41 A5 5 0 1 0 17 31 M22 23 L42 36 M22 35 L42 22', semanticFoil: 'Knife', phonologicalFoil: 'Siz-lers' },
  { target: 'Umbrella', category: 'Object', icon: 'umbrella', svgPath: 'M10 27 C12 16 20 12 28 12 C36 12 44 16 46 27 Z M28 27 L28 40 C28 43 24 44 22 41', semanticFoil: 'Raincoat', phonologicalFoil: 'Um-bel-da' },
  { target: 'Clock', category: 'Object', icon: 'clock', svgPath: 'M28 10 A18 18 0 1 0 28 46 A18 18 0 1 0 28 10 M28 28 L28 17 M28 28 L36 31', semanticFoil: 'Calendar', phonologicalFoil: 'Krock' },
  { target: 'Lighthouse', category: 'Structure', icon: 'lighthouse', svgPath: 'M24 16 L32 16 L35 44 L21 44 Z M23 16 L28 10 L33 16 M14 14 L20 15 M36 15 L42 14', semanticFoil: 'Bridge', phonologicalFoil: 'Light-mouse' },
  { target: 'Bicycle', category: 'Vehicle', icon: 'bicycle', svgPath: 'M16 36 A7 7 0 1 0 16 36.1 M40 36 A7 7 0 1 0 40 36.1 M16 36 L26 24 L37 24 L40 36 M26 24 L29 36 L16 36', semanticFoil: 'Motorcycle', phonologicalFoil: 'Bi-si-kelp' },
]);

const PPTT_TRIALS = Object.freeze([
  { cue: 'Pyramid', choices: ['Palm tree', 'Pine tree'], correctIndex: 0, wrongChoice: 'Pine tree' },
  { cue: 'Spectacles', choices: ['Eye', 'Ear'], correctIndex: 0, wrongChoice: 'Ear' },
  { cue: 'Igloo', choices: ['Snow', 'Cactus'], correctIndex: 0, wrongChoice: 'Cactus' },
  { cue: 'Saddle', choices: ['Horse', 'Goat'], correctIndex: 0, wrongChoice: 'Goat' },
  { cue: 'Envelope', choices: ['Stove', 'Mailbox'], correctIndex: 1, wrongChoice: 'Stove' },
  { cue: 'Windmill', choices: ['Tulip', 'Cactus'], correctIndex: 0, wrongChoice: 'Cactus' },
  { cue: 'Penguin', choices: ['Ice', 'Palm'], correctIndex: 0, wrongChoice: 'Palm' },
  { cue: 'Acorn', choices: ['Shark', 'Squirrel'], correctIndex: 1, wrongChoice: 'Shark' },
]);

const REPETITION_TRIALS = Object.freeze([
  { word: 'blatrimo', phonologicalError: 'bra-ti-no... bla-mri-to' },
  { word: 'paltrena', phonologicalError: 'pal-te-ra... prat-le-na' },
  { word: 'krisolva', phonologicalError: 'kri-sov-la... kli-sor-va' },
  { word: 'tarmelok', phonologicalError: 'tar-ne-lot... tam-re-lok' },
  { word: 'frenibla', phonologicalError: 'fe-ni-bra... fle-bi-na' },
  { word: 'splodema', phonologicalError: 'spo-de-la... splo-me-da' },
  { word: 'gandoril', phonologicalError: 'gan-lo-dir... gad-no-ril' },
  { word: 'veltrona', phonologicalError: 'ver-to-na... velt-lo-na' },
]);

const LINE_BISECTION_TRIALS = Object.freeze([
  { lineWidthPct: 76, trueCenterPct: 50, label: 'Horizontal bar A (18 cm)' },
  { lineWidthPct: 68, trueCenterPct: 50, label: 'Horizontal bar B (16 cm)' },
  { lineWidthPct: 84, trueCenterPct: 50, label: 'Horizontal bar C (20 cm)' },
  { lineWidthPct: 72, trueCenterPct: 50, label: 'Horizontal bar D (17 cm)' },
]);

const MOTOR_TRIALS = Object.freeze([
  { pattern: 'Contralateral arm & hand flexion–extension', cadenceBpm: 84, cueText: 'Smooth limb flexion–extension' },
  { pattern: 'Contralateral wrist flexion–extension', cadenceBpm: 84, cueText: 'Steady alternating flexion' },
  { pattern: 'Contralateral index–thumb tapping', cadenceBpm: 90, cueText: 'Even finger opposition (watch NMN)' },
]);

const DOUBLE_TASK_TRIALS = Object.freeze([
  { motorCue: 'Continuous contralateral arm flexion–extension', cognitiveCue: 'Name object: "Bridge"', expectedResponse: 'Steady arm cadence + "This is a bridge"', semanticFoil: 'Steady pause... "tunnel?" (arm cadence slowed)' },
  { motorCue: 'Continuous contralateral limb flexion–extension', cognitiveCue: 'Name object: "Anchor"', expectedResponse: 'Steady limb movement + "This is an anchor"', semanticFoil: 'Limb stalled + "boat?"' },
  { motorCue: 'Alternating wrist flexion–extension', cognitiveCue: 'Name object: "Violin"', expectedResponse: 'Smooth wrist cadence + "This is a violin"', semanticFoil: 'Limb paused + delayed "guitar"' },
]);

const VISUAL_QUADRANT_TRIALS = Object.freeze([
  { fovealItem: 'Key', peripheralItem: 'Star', quadrant: 'Contralateral Visual Field', quadrantKey: 'upper_contra' },
  { fovealItem: 'Cup', peripheralItem: 'Leaf', quadrant: 'Contralateral Inferior Quadrant', quadrantKey: 'lower_contra' },
  { fovealItem: 'Bell', peripheralItem: 'Fish', quadrant: 'Contralateral Visual Field', quadrantKey: 'upper_contra' },
  { fovealItem: 'Book', peripheralItem: 'Moon', quadrant: 'Contralateral Inferior Quadrant', quadrantKey: 'lower_contra' },
]);

const QUADRANT_LABELS = Object.freeze({
  lower_left: 'Left Inferior Quadrant',
  upper_left: 'Left Superior Quadrant',
  lower_right: 'Right Inferior Quadrant',
  upper_right: 'Right Superior Quadrant',
  right_field: 'Right Visual Field',
});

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
    case 'line_bisection': {
      const item = LINE_BISECTION_TRIALS[idx % LINE_BISECTION_TRIALS.length];
      return {
        ...base, title: item.label, lineWidthPct: item.lineWidthPct, trueCenterPct: item.trueCenterPct,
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
        ...base, title: `${item.motorCue} + ${item.cognitiveCue}`, motorCue: item.motorCue,
        cognitiveCue: item.cognitiveCue, expectedResponse: item.expectedResponse, semanticFoil: item.semanticFoil,
      };
    }
    case 'visual_field_naming': {
      const item = VISUAL_QUADRANT_TRIALS[idx % VISUAL_QUADRANT_TRIALS.length];
      const qKey = options?.targetQuadrant || item.quadrantKey;
      const quadrant = QUADRANT_LABELS[qKey] ?? item.quadrant;
      return {
        ...base, title: `${item.fovealItem} (center) + ${item.peripheralItem} (${quadrant})`,
        fovealItem: item.fovealItem, peripheralItem: item.peripheralItem, quadrant, quadrantKey: qKey,
        expectedResponse: `Center: ${item.fovealItem}; ${quadrant}: ${item.peripheralItem}.`,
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
