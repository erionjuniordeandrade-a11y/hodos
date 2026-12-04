// DuLIP-inspired awake intraoperative task battery catalog, blind classification options,
// and public entry exports (re-exporting trial/response generator and audio helper).

import { buildTrialPrompt, buildPatientResponse } from './sim_dulip_responses.js';
export { createSimAudio } from './sim_dulip_audio.js';

export const DULIP_TASKS = Object.freeze([
  Object.freeze({
    id: 'counting',
    name: 'Automatic Speech (Counting 1–10)',
    shortName: 'Counting',
    domain: 'Articulation & Initiation',
    timeCostSec: 45,
    pacingSec: 4,
    targetTracts: Object.freeze(['SLF3_L', 'FAT_L']),
    stimulusType: 'sequence',
    carrierPhrase: 'Count aloud steadily in sequence (1 to 10)',
    clinicalNote: 'Screens vPMC / SLF III articulatory arrest and SMA / FAT speech initiation; silent over ventral semantic (IFOF) and spatial (SLF II) pathways.',
  }),
  Object.freeze({
    id: 'do80_naming',
    name: 'DO-80 Picture Naming',
    shortName: 'DO-80 Naming',
    domain: 'Lexical Naming',
    timeCostSec: 75,
    pacingSec: 4,
    targetTracts: Object.freeze(['AF_L', 'IFOF_L', 'ILF_L', 'SLF3_L', 'FAT_L']),
    stimulusType: 'object',
    carrierPhrase: 'Carrier phrase ("This is a...") + object name within 4 s',
    clinicalNote: 'Core awake language backbone separating speech arrest from anomia, phonemic paraphasia, and semantic substitution.',
  }),
  Object.freeze({
    id: 'pptt_semantic',
    name: 'PPTT Semantic Association',
    shortName: 'PPTT Semantic',
    domain: 'Non-Verbal Semantics',
    timeCostSec: 75,
    pacingSec: 4,
    targetTracts: Object.freeze(['IFOF_L', 'IFOF_R']),
    stimulusType: 'semantic_pair',
    carrierPhrase: 'Match the top cue picture to the semantically related lower picture',
    clinicalNote: 'Gold-standard non-verbal semantic association probe for the deep limen insulae and sagittal stratum IFOF corridor.',
  }),
  Object.freeze({
    id: 'repetition_phonological',
    name: 'Word Repetition (Phonological)',
    shortName: 'Word Repetition',
    domain: 'Phonology',
    timeCostSec: 65,
    pacingSec: 4,
    targetTracts: Object.freeze(['AF_L', 'SLF3_L']),
    stimulusType: 'word',
    carrierPhrase: 'Repeat complex 3–4 syllable words aloud cleanly',
    clinicalNote: 'Probes dorsal perisylvian phonological loop (AF_L / SLF3_L); leaves deep ventral semantic IFOF untested.',
  }),
  Object.freeze({
    id: 'line_bisection',
    name: 'Horizontal Line Bisection',
    shortName: 'Line Bisection',
    domain: 'Spatial Attention',
    timeCostSec: 65,
    pacingSec: 4,
    targetTracts: Object.freeze(['SLF2_R', 'SLF3_R']),
    stimulusType: 'line',
    carrierPhrase: 'Mark the exact midpoint of the horizontal line',
    clinicalNote: 'Essential in right parietal resections (SLF II / III) to catch rightward midpoint deviation predicting left hemispatial neglect.',
  }),
  Object.freeze({
    id: 'finger_tapping',
    name: 'Contralateral Finger Tapping',
    shortName: 'Finger Tapping',
    domain: 'Motor & Praxis',
    timeCostSec: 55,
    pacingSec: 4,
    targetTracts: Object.freeze(['CST_L', 'CST_R', 'TR_S_R', 'CC']),
    stimulusType: 'motor',
    carrierPhrase: 'Maintain rhythmic contralateral index-thumb opposition',
    clinicalNote: 'Continuously monitors pyramidal conduction (CST), sensory feedback (TR_S), and SMA motor initiation.',
  }),
  Object.freeze({
    id: 'double_task',
    name: 'Double-Task (Motor + Spatial / Cognitive)',
    shortName: 'Double-Task',
    domain: 'Dual Network Load',
    timeCostSec: 80,
    pacingSec: 4,
    targetTracts: Object.freeze(['SLF2_R', 'SLF3_R', 'CST_L', 'CST_R', 'FAT_L', 'TR_S_R', 'CC']),
    stimulusType: 'motor',
    carrierPhrase: 'Simultaneous contralateral limb cadence + naming or spatial check',
    clinicalNote: 'Unmasks subtle executive, right-parietal attention, and SMA/callosal disconnection under dual-network load.',
  }),
  Object.freeze({
    id: 'visual_field_naming',
    name: 'Dual-Quadrant Visual Field Naming',
    shortName: 'Visual Quadrant',
    domain: 'Visual Pathway',
    timeCostSec: 70,
    pacingSec: 4,
    targetTracts: Object.freeze(['OR_L', 'OR_R', 'ILF_L']),
    stimulusType: 'visual_quadrant',
    carrierPhrase: 'Fixate center and name both foveal + contralateral quadrant items',
    clinicalNote: 'Maps Meyer\'s loop and deep optic radiation (OR_L / OR_R) while preventing gaze cheating.',
  }),
]);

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
    id: 'normal',
    label: 'Normal / Negative Site',
    shortLabel: 'Normal',
    cue: 'Fluent, accurate baseline performance without disruption',
  }),
]);

export function getDulipTaskById(taskId) {
  return TASK_BY_ID[taskId] ?? null;
}

/** Create a structured visual prompt object for the active DuLIP task and trial index. */
export function createTrialPrompt(taskId, trialIndex = 0) {
  const task = getDulipTaskById(taskId) ?? DULIP_TASKS[0];
  return buildTrialPrompt(task, trialIndex);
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
