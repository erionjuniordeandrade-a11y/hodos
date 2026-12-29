// Fictional exercises. Coordinates place markers on the reference atlas only.
import { definePuzzle } from './drills_model.js';

export const PUZZLE_4 = definePuzzle({
  "number": 4,
  "id": "p4-right-parietal-neglect",
  "tractPage": "slf2",
  "corridor": "Right inferior parietal lobule, SLF-II",
  "hemisphere": "R",
  "activeTask": "double_task",
  "ecogState": "IDLE",
  "patientUtterance": "Cat... bell... anchor... [left arm slides off the armrest, unnoticed]",
  "cavityCenter": [
    32,
    -34,
    24
  ],
  "cavityRadiusMm": 11,
  "probePoint": [
    34.1,
    -44.2,
    34.3
  ],
  "keyTracts": [
    "SLF2_R",
    "SLF3_R",
    "OR_R"
  ],
  "title": "#4 · Arm drift during naming",
  "clinicalPrompt": "Line bisection was near the midpoint. While naming pictures, the patient stops maintaining arm position. What would help interpret the change?",
  "evidence": [
    {
      "pmid": "23417885",
      "label": "Spatial attention and parietofrontal stimulation",
      "finding": "During awake surgery, stimulation along the second branch of the superior longitudinal fasciculus (SLF II) disrupted line bisection.",
      "limit": "The study assessed spatial attention with line bisection. It did not validate arm drift during naming as a sign of SLF II injury."
    }
  ],
  "choices": [
    {
      "id": "A",
      "label": "Pause and recheck strength and attention separately, then repeat the dual task",
      "detail": "Compare arm position and naming in isolation with performance during the combined task. Record what changes without assigning the observation to a single bundle.",
      "teachingTakeaway": "The combined task changed. Which component changed first?",
      "isOptimal": true
    },
    {
      "id": "B",
      "label": "Continue because bisection was near the midpoint",
      "teachingTakeaway": "Bisection did not test arm position during naming.",
      "isOptimal": false
    },
    {
      "id": "C",
      "label": "Test only pseudoword repetition",
      "teachingTakeaway": "That would leave the arm observation unexplained.",
      "isOptimal": false
    },
    {
      "id": "D",
      "label": "Assign the drift to permanent neglect",
      "teachingTakeaway": "A single combined-task observation establishes neither a cause nor a prognosis.",
      "isOptimal": false
    }
  ]
});

export const PUZZLE_5 = definePuzzle({
  "number": 5,
  "id": "p5-sma-fat-vs-cst",
  "tractPage": "fat",
  "corridor": "Left superior frontal / SMA",
  "hemisphere": "L",
  "activeTask": "counting",
  "ecogState": "IDLE",
  "patientUtterance": "I… [pauses] I could not get started.",
  "cavityCenter": [
    -13,
    22,
    53
  ],
  "cavityRadiusMm": 10,
  "probePoint": [
    -15.5,
    17.6,
    50.8
  ],
  "keyTracts": [
    "FAT_L",
    "CST_L",
    "CC"
  ],
  "title": "#5 · Initiation difficulty with stable MEPs",
  "clinicalPrompt": "At a deep frontal site, stimulation repeatedly interrupts speech initiation. Strength and monitored motor evoked potentials (MEPs) are unchanged. Which response respects both observations?",
  "evidence": [
    {
      "pmid": "33615216",
      "label": "Motor deficits despite stable MEPs",
      "finding": "A perirolandic surgery series reported persistent motor deficits despite stable muscle MEPs, associated with resections involving supplementary motor, dorsal premotor and anterior cingulate regions.",
      "limit": "This association does not predict the course of an individual speech disturbance."
    },
    {
      "pmid": "25816090",
      "label": "Deep frontal language mapping",
      "finding": "In dominant frontal glioma surgery, mapping identified language responses associated with the left frontal aslant tract.",
      "limit": "The fictional response alone cannot identify that tract."
    }
  ],
  "choices": [
    {
      "id": "A",
      "label": "Preserve the reproducible positive site and reassess initiation separately from strength",
      "detail": "Keep the positive site marked. Compare spontaneous initiation with cued movement and speech, without promising recovery or diagnosing a particular tract injury.",
      "teachingTakeaway": "Speech initiation changed even though the monitored motor signal did not.",
      "isOptimal": true
    },
    {
      "id": "B",
      "label": "Assume permanent corticospinal injury",
      "teachingTakeaway": "The scenario provides no follow-up or evidence of permanent injury.",
      "isOptimal": false
    },
    {
      "id": "C",
      "label": "Test only primary motor cortex",
      "teachingTakeaway": "The reproducible speech finding would remain unexplored.",
      "isOptimal": false
    },
    {
      "id": "D",
      "label": "Dismiss the response because MEPs are stable",
      "teachingTakeaway": "That interpretation ignores the task that changed.",
      "isOptimal": false
    }
  ]
});

export const PUZZLE_6 = definePuzzle({
  "number": 6,
  "id": "p6-brain-shift-af",
  "tractPage": "af",
  "corridor": "Left posterior temporal, arcuate fasciculus",
  "hemisphere": "L",
  "activeTask": "repetition_phonological",
  "ecogState": "IDLE",
  "patientUtterance": "blatrimo... platino. [hesitates] platino.",
  "cavityCenter": [
    -42,
    -42,
    10
  ],
  "cavityRadiusMm": 11,
  "probePoint": [
    -37.5,
    -35.8,
    28.1
  ],
  "keyTracts": [
    "AF_L",
    "ILF_L",
    "IFOF_L"
  ],
  "title": "#6 · Repetition and navigation disagree",
  "clinicalPrompt": "During bipolar stimulation the patient repeatedly substitutes sounds on a familiar practice item. Repetition is intact off stimulation. The preoperative tract overlay appears distant. Which evidence would you retain?",
  "evidence": [
    {
      "pmid": "18759577",
      "label": "Phonemic errors during subcortical mapping",
      "finding": "In awake left-hemisphere glioma surgery, stimulation attributed to the arcuate fasciculus elicited phonemic paraphasias.",
      "limit": "The study does not establish that every sound substitution uniquely identifies the arcuate fasciculus."
    },
    {
      "pmid": "18813171",
      "label": "Tract position during resection",
      "finding": "Preoperative and intraoperative tractography in glioma surgery showed changes in the position of reconstructed pathways during resection.",
      "limit": "These observations give no displacement estimate for the fictional exercise."
    }
  ],
  "choices": [
    {
      "id": "A",
      "label": "Stop along this trajectory and mark the reproducible task-specific response",
      "detail": "Keep the task result distinct from the anatomical hypothesis. The bipolar response gives no calibrated distance to the arcuate fasciculus.",
      "teachingTakeaway": "The contrast between stimulated and unstimulated trials is reproducible.",
      "isOptimal": true
    },
    {
      "id": "B",
      "label": "Continue because the overlay looks distant",
      "teachingTakeaway": "The overlay cannot explain away the repeated change in speech.",
      "isOptimal": false
    },
    {
      "id": "C",
      "label": "Use fluent counting to clear the repetition site",
      "teachingTakeaway": "Counting would not retest the problem heard on repetition.",
      "isOptimal": false
    },
    {
      "id": "D",
      "label": "Recalibrate navigation and disregard the response",
      "teachingTakeaway": "Updating the image would not erase the task observation.",
      "isOptimal": false
    }
  ]
});
