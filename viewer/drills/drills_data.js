// Fictional exercises. Coordinates place markers on the reference atlas only.
import { definePuzzle } from './drills_model.js';
import { PUZZLE_4, PUZZLE_5, PUZZLE_6 } from './drills_data_b.js';

export const PUZZLE_1 = definePuzzle({
  "number": 1,
  "id": "p1-insular-ifof-silent",
  "tractPage": "ifof",
  "corridor": "Left insular LGG, deep limen insulae",
  "hemisphere": "L",
  "activeTask": "counting",
  "ecogState": "IDLE",
  "patientUtterance": "One, two, three, four, five, six, seven, eight, nine, ten.",
  "cavityCenter": [
    -37,
    -2,
    2
  ],
  "cavityRadiusMm": 10,
  "probePoint": [
    -33.9,
    -4.2,
    -8.6
  ],
  "keyTracts": [
    "IFOF_L",
    "AF_L",
    "CST_L"
  ],
  "title": "#1 · Counting at the limen insulae",
  "clinicalPrompt": "Counting continues during stimulation at the deep margin. How would you investigate semantic processing here?",
  "evidence": [
    {
      "pmid": "23778263",
      "label": "Left IFOF and semantic association",
      "finding": "In awake glioma surgery, stimulation of the left inferior fronto-occipital fasciculus (IFOF) reproducibly disturbed verbal and nonverbal semantic processing.",
      "limit": "This finding does not locate the IFOF in the fictional case or define a resection margin."
    }
  ],
  "choices": [
    {
      "id": "A",
      "label": "Switch to a semantic association task before considering a deeper pass",
      "detail": "Compare semantic associations with and without stimulation. Look for a reproducible change on the same items.",
      "teachingTakeaway": "Fluent counting only answers the question you asked.",
      "isOptimal": true
    },
    {
      "id": "B",
      "label": "Continue deeper on the strength of fluent counting",
      "teachingTakeaway": "Counting gave no information about matching concepts.",
      "isOptimal": false
    },
    {
      "id": "C",
      "label": "Repeat counting with a stronger stimulus",
      "teachingTakeaway": "A stronger stimulus leaves the task mismatch unresolved.",
      "isOptimal": false
    },
    {
      "id": "D",
      "label": "End the exercise on the basis of the atlas",
      "teachingTakeaway": "The image supplies context but contains no semantic test result.",
      "isOptimal": false
    }
  ]
});

export const PUZZLE_2 = definePuzzle({
  "number": 2,
  "id": "p2-vpmc-ad-trap",
  "tractPage": "slf3",
  "corridor": "Left ventral premotor / opercular cortex",
  "hemisphere": "L",
  "activeTask": "do80_naming",
  "ecogState": "AFTERDISCHARGE",
  "patientUtterance": "This is a... [stops mid-phrase, silent, eyes open]",
  "cavityCenter": [
    -38,
    0,
    12
  ],
  "cavityRadiusMm": 8,
  "probePoint": [
    -48.8,
    -7.3,
    24.3
  ],
  "keyTracts": [
    "SLF3_L",
    "AF_L",
    "FAT_L"
  ],
  "title": "#2 · Speech arrest during an afterdischarge",
  "clinicalPrompt": "Naming stops during stimulation. The ECoG shows an afterdischarge. Does this trial localize speech arrest?",
  "evidence": [
    {
      "pmid": "30269940",
      "label": "Afterdischarges during cortical stimulation",
      "finding": "Human cortical stimulation recordings documented afterdischarges with different patterns of propagation, some evolving into seizures.",
      "limit": "These epilepsy recordings do not identify a language site or dictate a glioma mapping protocol."
    },
    {
      "pmid": "38220155",
      "label": "Guidelines for Awake Surgery",
      "finding": "The Japan Awake Surgery Conference describes monitoring for afterdischarges to avoid attributing effects at distant sites to the stimulation site.",
      "limit": "This is guidance on interpretation. The response options are teaching examples."
    }
  ],
  "choices": [
    {
      "id": "A",
      "label": "Stop stimulation, discard this trial and address the afterdischarge",
      "detail": "Pause the exercise. Check the ECoG and the unstimulated naming baseline before interpreting any further trials.",
      "teachingTakeaway": "The naming interruption and the afterdischarge coincide.",
      "isOptimal": true
    },
    {
      "id": "B",
      "label": "Mark a definite speech arrest site",
      "teachingTakeaway": "The observed interruption has a competing explanation.",
      "isOptimal": false
    },
    {
      "id": "C",
      "label": "Repeat the stimulus immediately to confirm",
      "teachingTakeaway": "The ongoing afterdischarge would still complicate interpretation.",
      "isOptimal": false
    },
    {
      "id": "D",
      "label": "Change stimulation technique and label the site negative",
      "teachingTakeaway": "Changing the technique cannot turn this ambiguous observation into a negative result.",
      "isOptimal": false
    }
  ]
});

export const PUZZLE_3 = definePuzzle({
  "number": 3,
  "id": "p3-posterior-insula-cst",
  "tractPage": "cst",
  "corridor": "Left posterior-medial insula, internal capsule",
  "hemisphere": "L",
  "activeTask": "finger_tapping",
  "ecogState": "IDLE",
  "patientUtterance": "My right hand just jumped. I did not move it.",
  "cavityCenter": [
    -30,
    -6,
    6
  ],
  "cavityRadiusMm": 10,
  "probePoint": [
    -23,
    -11,
    6
  ],
  "keyTracts": [
    "CST_L",
    "CBT_L",
    "TR_S_L"
  ],
  "title": "#3 · A motor response at the medial margin",
  "clinicalPrompt": "Monopolar subcortical stimulation evokes a hand response while monitored motor evoked potentials (MEPs) remain stable. How would you investigate the response?",
  "evidence": [
    {
      "pmid": "23198802",
      "label": "Motor mapping and MEP monitoring",
      "finding": "Seidel and colleagues observed low subcortical mapping thresholds in patients whose monitored MEPs remained stable.",
      "limit": "The authors describe a particular mapping protocol. Its findings do not define a universal safe margin."
    },
    {
      "pmid": "26047412",
      "label": "Current and CST distance",
      "finding": "In a surgical series, stimulation intensity had a nonlinear relationship to estimated corticospinal tract (CST) distance.",
      "limit": "The distance was estimated using postoperative tractography and a surgical marker."
    }
  ],
  "choices": [
    {
      "id": "A",
      "label": "Pause the medial pass and confirm the lowest reproducible motor threshold",
      "detail": "Distinguish the mapping threshold from the monitoring trend. What response can you reproduce, with which stimulation parameters?",
      "teachingTakeaway": "One response establishes neither the lowest effective current nor a distance.",
      "isOptimal": true
    },
    {
      "id": "B",
      "label": "Continue based on preoperative tractography alone",
      "teachingTakeaway": "The preoperative image cannot answer the threshold question.",
      "isOptimal": false
    },
    {
      "id": "C",
      "label": "Use a bipolar response as a distance ruler",
      "teachingTakeaway": "The mapping studies below do not justify converting a bipolar response to an exact distance.",
      "isOptimal": false
    },
    {
      "id": "D",
      "label": "Confirm only that a stronger stimulus also works",
      "teachingTakeaway": "That leaves the lowest effective current unknown.",
      "isOptimal": false
    }
  ]
});

/** The six curated puzzles, in teaching order (number 1..6). */
export const SURGICAL_PUZZLES = Object.freeze([PUZZLE_1, PUZZLE_2, PUZZLE_3, PUZZLE_4, PUZZLE_5, PUZZLE_6]);

export function getPuzzleByNumber(number) {
  return SURGICAL_PUZZLES.find((p) => p.number === Number(number)) ?? null;
}
