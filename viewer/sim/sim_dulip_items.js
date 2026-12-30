// Fictional task items and display labels for the awake mapping exercises.
export const COUNTING_TRIALS = Object.freeze([
  { promptLabel: 'Count 1 → 5', sequence: ['1', '2', '3', '4', '5'], expectedResponse: '1, 2, 3, 4, 5' },
  { promptLabel: 'Count 6 → 10', sequence: ['6', '7', '8', '9', '10'], expectedResponse: '6, 7, 8, 9, 10' },
  { promptLabel: 'Count 1 → 10', sequence: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], expectedResponse: '1, 2, 3, 4, 5, 6, 7, 8, 9, 10' },
  { promptLabel: 'Count 1 → 5', sequence: ['1', '2', '3', '4', '5'], expectedResponse: '1, 2, 3, 4, 5' },
]);

export const DO80_TRIALS = Object.freeze([
  { target: 'Cat', category: 'Animal', icon: 'cat', svgPath: 'M12 28 L16 14 L22 20 L34 20 L40 14 L44 28 C44 37 37 42 28 42 C19 42 12 37 12 28 Z M21 29 A2 2 0 1 0 21 29.1 M35 29 A2 2 0 1 0 35 29.1', semanticFoil: 'Dog', phonologicalFoil: 'Cap... tat' },
  { target: 'Hammer', category: 'Tool', icon: 'hammer', svgPath: 'M14 16 L36 16 L40 20 L36 24 L29 24 L29 44 L23 44 L23 24 L14 24 Z', semanticFoil: 'Wrench', phonologicalFoil: 'Ham-pler' },
  { target: 'Anchor', category: 'Maritime', icon: 'anchor', svgPath: 'M28 11 A4 4 0 1 0 28 19 A4 4 0 1 0 28 11 M28 19 L28 43 M18 24 L38 24 M14 33 C15 41 21 44 28 44 C35 44 41 41 42 33', semanticFoil: 'Boat', phonologicalFoil: 'Am-kor' },
  { target: 'Scissors', category: 'Tool', icon: 'scissors', svgPath: 'M17 17 A5 5 0 1 0 17 27 A5 5 0 1 0 17 17 M17 31 A5 5 0 1 0 17 41 A5 5 0 1 0 17 31 M22 23 L42 36 M22 35 L42 22', semanticFoil: 'Knife', phonologicalFoil: 'Siz-lers' },
  { target: 'Umbrella', category: 'Object', icon: 'umbrella', svgPath: 'M10 27 C12 16 20 12 28 12 C36 12 44 16 46 27 Z M28 27 L28 40 C28 43 24 44 22 41', semanticFoil: 'Raincoat', phonologicalFoil: 'Um-bel-da' },
  { target: 'Clock', category: 'Object', icon: 'clock', svgPath: 'M28 10 A18 18 0 1 0 28 46 A18 18 0 1 0 28 10 M28 28 L28 17 M28 28 L36 31', semanticFoil: 'Calendar', phonologicalFoil: 'Krock' },
  { target: 'Lighthouse', category: 'Structure', icon: 'lighthouse', svgPath: 'M24 16 L32 16 L35 44 L21 44 Z M23 16 L28 10 L33 16 M14 14 L20 15 M36 15 L42 14', semanticFoil: 'Bridge', phonologicalFoil: 'Light-mouse' },
  { target: 'Bicycle', category: 'Vehicle', icon: 'bicycle', svgPath: 'M16 36 A7 7 0 1 0 16 36.1 M40 36 A7 7 0 1 0 40 36.1 M16 36 L26 24 L37 24 L40 36 M26 24 L29 36 L16 36', semanticFoil: 'Motorcycle', phonologicalFoil: 'Bi-si-kelp' },
]);

export const PPTT_TRIALS = Object.freeze([
  { cue: 'Pyramid', choices: ['Palm tree', 'Pine tree'], correctIndex: 0, wrongChoice: 'Pine tree' },
  { cue: 'Spectacles', choices: ['Eye', 'Ear'], correctIndex: 0, wrongChoice: 'Ear' },
  { cue: 'Igloo', choices: ['Snow', 'Cactus'], correctIndex: 0, wrongChoice: 'Cactus' },
  { cue: 'Saddle', choices: ['Horse', 'Goat'], correctIndex: 0, wrongChoice: 'Goat' },
  { cue: 'Envelope', choices: ['Stove', 'Mailbox'], correctIndex: 1, wrongChoice: 'Stove' },
  { cue: 'Windmill', choices: ['Tulip', 'Cactus'], correctIndex: 0, wrongChoice: 'Cactus' },
  { cue: 'Penguin', choices: ['Ice', 'Palm'], correctIndex: 0, wrongChoice: 'Palm' },
  { cue: 'Acorn', choices: ['Shark', 'Squirrel'], correctIndex: 1, wrongChoice: 'Shark' },
]);

export const REPETITION_TRIALS = Object.freeze([
  { word: 'blatrimo', phonologicalError: 'bra-ti-no... bla-mri-to' },
  { word: 'paltrena', phonologicalError: 'pal-te-ra... prat-le-na' },
  { word: 'krisolva', phonologicalError: 'kri-sov-la... kli-sor-va' },
  { word: 'tarmelok', phonologicalError: 'tar-ne-lot... tam-re-lok' },
  { word: 'frenibla', phonologicalError: 'fe-ni-bra... fle-bi-na' },
  { word: 'splodema', phonologicalError: 'spo-de-la... splo-me-da' },
  { word: 'gandoril', phonologicalError: 'gan-lo-dir... gad-no-ril' },
  { word: 'veltrona', phonologicalError: 'ver-to-na... velt-lo-na' },
]);

// Illustrative English items. Each pair contrasts a word with a pronounceable invented string.
export const READING_PAIRS = [['garden', 'miplen'], ['yacht', 'tovisk'], ['market', 'nurvek'], ['island', 'plimot']];

export const LINE_BISECTION_TRIALS = Object.freeze([
  { lineWidthPct: 76, trueCenterPct: 50, label: 'Horizontal bar A (18 cm)' },
  { lineWidthPct: 68, trueCenterPct: 50, label: 'Horizontal bar B (16 cm)' },
  { lineWidthPct: 84, trueCenterPct: 50, label: 'Horizontal bar C (20 cm)' },
  { lineWidthPct: 72, trueCenterPct: 50, label: 'Horizontal bar D (17 cm)' },
]);

export const MOTOR_TRIALS = Object.freeze([
  { pattern: 'Contralateral arm & hand flexion–extension', cadenceBpm: 84, cueText: 'Smooth limb flexion–extension' },
  { pattern: 'Contralateral wrist flexion–extension', cadenceBpm: 84, cueText: 'Steady alternating flexion' },
  { pattern: 'Contralateral index–thumb tapping', cadenceBpm: 90, cueText: 'Even finger opposition (watch NMN)' },
]);

export const DOUBLE_TASK_TRIALS = Object.freeze([
  { motorCue: 'Continuous arm flexion–extension', target: 'Bridge', expectedResponse: 'This is a bridge', semanticFoil: 'tunnel', phonologicalFoil: 'brish' },
  { motorCue: 'Continuous limb flexion–extension', target: 'Anchor', expectedResponse: 'This is an anchor', semanticFoil: 'boat', phonologicalFoil: 'am-kor' },
  { motorCue: 'Alternating wrist flexion–extension', target: 'Violin', expectedResponse: 'This is a violin', semanticFoil: 'guitar', phonologicalFoil: 'vio-nin' },
]);

// Two pictures across fixation as in Gras-Combe et al. (PMID 22794319).
// Both objects must have a matching SVG in sim_task_visuals.js.
export const VISUAL_QUADRANT_TRIALS = Object.freeze([
  ['Anchor', 'Tulip'], ['Cactus', 'Horse'], ['Bridge', 'Penguin'], ['Violin', 'Envelope'],
]);
export const OPPOSITE_QUADRANT = Object.freeze({
  upper_left: 'lower_right', upper_right: 'lower_left',
  lower_left: 'upper_right', lower_right: 'upper_left',
});

export const QUADRANT_LABELS = Object.freeze({
  lower_left: 'Left Inferior Quadrant',
  upper_left: 'Left Superior Quadrant',
  lower_right: 'Right Inferior Quadrant',
  upper_right: 'Right Superior Quadrant',
});
