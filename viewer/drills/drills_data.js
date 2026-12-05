// Curated 90-second mid-OR surgical puzzles 1-3 (left insular / opercular teaching case).
// Fictional teaching cases with a presumed low-grade glioma. Coordinates are MNI mm taken from
// the shipped scenarios, so every key tract id exists in the real HCP1065 tracts.json.
// atlasShiftMm = how far this patient's tract sits from the group atlas, toward the cavity.
import { definePuzzle } from './drills_model.js';
import { PUZZLE_4, PUZZLE_5, PUZZLE_6 } from './drills_data_b.js';

export const PUZZLE_1 = definePuzzle({
  number: 1, id: 'p1-insular-ifof-silent',
  title: '#1 · Silent Negative Map — Limen Insulae IFOF',
  corridor: 'Left insular LGG, deep limen insulae', scenarioId: 'left-insular-opercular', seed: 1101,
  hemisphere: 'L', eorStartPct: 55, activeTask: 'counting', ecogState: 'IDLE',
  patientUtterance: 'One, two, three, four, five, six, seven, eight, nine, ten.',
  clinicalPrompt: 'At 55% EoR the patient counts 1-10 fluently during 3.5 mA 60 Hz bipolar stimulation over the deep limen insulae. What now?',
  cavityCenter: [-37, -2, 2], cavityRadiusMm: 10, probePoint: [-33.9, -4.2, -8.6],
  keyTracts: ['IFOF_L', 'AF_L', 'CST_L'], atlasShiftMm: [-3.0, -2.4, -2.5], atlasChoiceId: 'B',
  tags: [{ id: 'tag_1', number: 1, label: 'Counting arrest (vPMC)', tractId: 'SLF3_L', point3: [-48.8, -7.3, 24.3], confirmed: true }],
  sculptor: {
    tractId: 'IFOF_L', direction: [0.1, 0, -1], boundaryMm: 3, eorPerMm: 1.6, basePermPct: 3, maxPermPct: 70, baseTransPct: 6, maxTransPct: 30,
    samples: {
      safe: 'Day 7: fluent, slightly slow naming. Month 6: normal conversation.',
      caution: 'Day 7: odd word substitutions (cup for glass). Month 6: mostly resolved, rare slips.',
      critical: 'Day 7: calls a key a "door", cannot match pictures by meaning. Month 6: persistent semantic errors in naming and reading.',
    },
  },
  choices: [
    { id: 'A', label: 'Switch to PPTT semantic association before resecting deeper',
      detail: 'Counting does not load the ventral semantic stream. Re-test the deep limen with the matched task, then keep resecting laterally and superiorly.',
      eorFinalPct: 71, permanentProbPct: 4, transientProbPct: 18, isOptimal: true, sculptDeltaMm: 0.5,
      day7Outcome: 'Mild word-finding slowing', month6Outcome: 'Normal conversation',
      livedPatientSim: 'Day 7: "It takes a second to find words." Month 6: back to work, no detectable naming deficit.',
      teachingTakeaway: 'A negative map is only valid for the task that could have been positive. Counting cannot test IFOF.' },
    { id: 'B', label: 'Trust the silent map and aspirate 5 mm deeper',
      detail: 'The map was negative, so the atlas-guided cavity seems safe.',
      eorFinalPct: 66, permanentProbPct: 55, transientProbPct: 22, isOptimal: false, sculptDeltaMm: 5,
      day7Outcome: 'Semantic paraphasia, picture-matching failure', month6Outcome: 'Persistent semantic deficit in most simulated cases',
      livedPatientSim: 'Day 7: "That is a... a boat" for an anchor. Month 6: still misnames objects and misses word meaning in reading.',
      teachingTakeaway: 'A false negative from the wrong task plus a shifted tract is how the deep IFOF gets cut.' },
    { id: 'C', label: 'Raise the 60 Hz current to 6.0 mA on Counting',
      detail: 'More current should reveal a deficit if one exists.',
      eorFinalPct: 60, permanentProbPct: 40, transientProbPct: 30, isOptimal: false, sculptDeltaMm: 2.5,
      day7Outcome: 'Afterdischarge risk, then semantic errors', month6Outcome: 'Partial semantic deficit',
      livedPatientSim: 'Day 7: seizure-like arrest after stimulation, later semantic slips. Month 6: lingering naming errors.',
      teachingTakeaway: 'Escalating current on the wrong task buys seizure risk, not sensitivity.' },
    { id: 'D', label: 'Close the cavity immediately',
      detail: 'Stop at 55% EoR with the map as it stands.',
      eorFinalPct: 55, permanentProbPct: 2, transientProbPct: 6, isOptimal: false, sculptDeltaMm: 0,
      day7Outcome: 'No new deficit', month6Outcome: 'No new deficit, residual tumor',
      livedPatientSim: 'Day 7: neurologically intact. Month 6: intact; more residual lesion to follow.',
      teachingTakeaway: 'Safe, but it leaves resectable lesion because the right task was never run.' },
  ],
});

export const PUZZLE_2 = definePuzzle({
  number: 2, id: 'p2-vpmc-ad-trap',
  title: '#2 · ECoG 3 Hz Afterdischarge Trap — vPMC',
  corridor: 'Left ventral premotor / opercular cortex', scenarioId: 'left-insular-opercular', seed: 1102,
  hemisphere: 'L', eorStartPct: 40, activeTask: 'do80_naming', ecogState: 'AFTERDISCHARGE',
  patientUtterance: 'This is a... [stops mid-phrase, silent, eyes open]',
  clinicalPrompt: 'Cortical mapping at 4.0 mA gives naming arrest at the same moment the strip shows rhythmic 3 Hz spike-and-wave afterdischarges on Ch1-Ch4. What do you do?',
  cavityCenter: [-38, 0, 12], cavityRadiusMm: 8, probePoint: [-48.8, -7.3, 24.3],
  keyTracts: ['SLF3_L', 'AF_L', 'FAT_L'], atlasShiftMm: [-2.0, 1.5, -1.2], atlasChoiceId: 'B', tags: [],
  sculptor: {
    tractId: 'SLF3_L', direction: [-0.4, -0.5, 0.7], boundaryMm: 4, eorPerMm: 1.4, basePermPct: 4, maxPermPct: 55, baseTransPct: 10, maxTransPct: 45,
    samples: {
      safe: 'Day 7: normal naming. Month 6: normal.',
      caution: 'Day 7: slurred, effortful speech. Month 6: back to baseline.',
      critical: 'Day 7: near-mute with articulatory breakdown. Month 6: residual effortful speech.',
    },
  },
  choices: [
    { id: 'A', label: "Discard the trial, apply ice-cold Ringer's, step down -0.5 mA",
      detail: 'Deficits during afterdischarges reflect current spread, not a true positive. Clear the AD, then re-test below the AD ceiling.',
      eorFinalPct: 62, permanentProbPct: 5, transientProbPct: 12, isOptimal: true, sculptDeltaMm: 1,
      day7Outcome: 'No seizure, clean map', month6Outcome: 'Normal speech',
      livedPatientSim: 'Day 7: speaks normally, remembers a brief pause. Month 6: no speech problems.',
      teachingTakeaway: 'Irrigate, discard, step down. An arrest during an AD is not a map.' },
    { id: 'B', label: 'Drop a sterile Speech Arrest tag and keep mapping',
      detail: 'The arrest looks positive, so mark it.',
      eorFinalPct: 45, permanentProbPct: 8, transientProbPct: 35, isOptimal: false, sculptDeltaMm: -1,
      day7Outcome: 'Focal seizure risk, false-positive tag', month6Outcome: 'Normal speech, less tumor removed',
      livedPatientSim: 'Day 7: a focal seizure interrupts the case. Month 6: speech fine, resection stopped short around a false tag.',
      teachingTakeaway: 'A tag placed during an AD both misleads the resection and invites a seizure.' },
    { id: 'C', label: 'Restimulate immediately at 4.0 mA to confirm 2/3',
      detail: 'Repeat the trial to check reproducibility.',
      eorFinalPct: 40, permanentProbPct: 12, transientProbPct: 55, isOptimal: false, sculptDeltaMm: 0,
      day7Outcome: 'Focal seizure, -10 min of awake time', month6Outcome: 'Mostly recovered, some fatigue-related deficits',
      livedPatientSim: 'Day 7: seizure, post-ictal speech arrest for hours. Month 6: speech recovered.',
      teachingTakeaway: 'Stimulating through an active AD is the classic route to an intraoperative seizure.' },
    { id: 'D', label: 'Switch to monopolar HF on the language cortex',
      detail: 'Try a different modality over cortex.',
      eorFinalPct: 48, permanentProbPct: 15, transientProbPct: 30, isOptimal: false, sculptDeltaMm: 0,
      day7Outcome: 'Uninterpretable result, ongoing AD', month6Outcome: 'Partial recovery',
      livedPatientSim: 'Day 7: no clear language map, tired and anxious. Month 6: near baseline.',
      teachingTakeaway: 'HF train-of-5 is a motor-tract tool, not a language-cortex mapper.' },
  ],
});

export const PUZZLE_3 = definePuzzle({
  number: 3, id: 'p3-posterior-insula-cst',
  title: '#3 · Posterior Insula CST Threshold — 4 mA HF To5',
  corridor: 'Left posterior-medial insula, internal capsule', scenarioId: 'left-insular-opercular', seed: 1103,
  hemisphere: 'L', eorStartPct: 62, activeTask: 'finger_tapping', ecogState: 'IDLE',
  patientUtterance: 'My right hand just jumped. I did not move it.',
  clinicalPrompt: 'Cathodal HF train-of-5 gives a contralateral hand dMEP at 4.0 mA. Where does the medial resection stop?',
  cavityCenter: [-30, -6, 6], cavityRadiusMm: 10, probePoint: [-23, -11, 6],
  keyTracts: ['CST_L', 'CBT_L', 'TR_S_L'], atlasShiftMm: [-4.3, -0.9, -1.0], atlasChoiceId: 'B', tags: [],
  sculptor: {
    tractId: 'CST_L', direction: [1, -0.3, 0], boundaryMm: 3, eorPerMm: 1.5, basePermPct: 3, maxPermPct: 75, baseTransPct: 8, maxTransPct: 40,
    samples: {
      safe: 'Day 7: full strength. Month 6: normal.',
      caution: 'Day 7: mild clumsiness of the right hand. Month 6: recovered.',
      critical: 'Day 7: right hand plegia. Month 6: persistent hemiparesis, grip weak.',
    },
  },
  choices: [
    { id: 'A', label: 'Stop medial resection at the ~4 mm PLIC functional boundary',
      detail: 'Roughly 1 mA per mm: a 4 mA MEP puts the capsule about 4 mm away. This is a rough heuristic from stimulation studies, not a safe distance.',
      eorFinalPct: 70, permanentProbPct: 3, transientProbPct: 10, isOptimal: true, sculptDeltaMm: 0.5,
      day7Outcome: 'Full strength', month6Outcome: 'Full strength',
      livedPatientSim: 'Day 7: walks and grips normally. Month 6: no motor deficit, residual lesion medially.',
      teachingTakeaway: 'Live subcortical stimulation beats the atlas when the tract has shifted.' },
    { id: 'B', label: 'Aspirate one more 5 mm medial pass guided by pre-op DTI',
      detail: 'DTI and the atlas both say the capsule is further away.',
      eorFinalPct: 78, permanentProbPct: 60, transientProbPct: 20, isOptimal: false, sculptDeltaMm: 5,
      day7Outcome: 'Dense hemiparesis', month6Outcome: 'Persistent hemiparesis in most simulated cases',
      livedPatientSim: 'Day 7: right arm and leg plegic. Month 6: walks with a cane, hand function poor.',
      teachingTakeaway: 'Motor deficits from PLIC injury rarely recover. Do not resect on pre-op tractography alone.' },
    { id: 'C', label: 'Switch to 60 Hz bipolar to re-test CST distance',
      detail: 'Bipolar stimulation should show how close the tract is.',
      eorFinalPct: 74, permanentProbPct: 35, transientProbPct: 15, isOptimal: false, sculptDeltaMm: 3,
      day7Outcome: 'Hemiparesis after false reassurance', month6Outcome: 'Partial recovery, residual weakness',
      livedPatientSim: 'Day 7: marked right weakness. Month 6: improved, hand still clumsy.',
      teachingTakeaway: 'The 1 mA ~ 1 mm rule belongs to cathodal monopolar HF, not to 60 Hz bipolar.' },
    { id: 'D', label: 'Increase HF current to 12 mA to confirm',
      detail: 'A stronger pulse should confirm the tract is there.',
      eorFinalPct: 62, permanentProbPct: 6, transientProbPct: 8, isOptimal: false, sculptDeltaMm: 0,
      day7Outcome: 'No new information, time lost', month6Outcome: 'Normal strength',
      livedPatientSim: 'Day 7: intact, case ran long. Month 6: intact.',
      teachingTakeaway: 'A larger current only reports a larger radius. Titrate down to the stop threshold instead.' },
  ],
});

/** The six curated puzzles, in teaching order (number 1..6). */
export const SURGICAL_PUZZLES = Object.freeze([PUZZLE_1, PUZZLE_2, PUZZLE_3, PUZZLE_4, PUZZLE_5, PUZZLE_6]);

export function getPuzzleByNumber(number) {
  return SURGICAL_PUZZLES.find((p) => p.number === Number(number)) ?? null;
}
