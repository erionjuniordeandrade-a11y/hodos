// DuLIP trial prompt banks and deterministic awake patient response generator
// (including blind raw OR observation output for Graded Mode and clinical teaching hints).

const COUNTING_TRIALS = Object.freeze([
  { promptLabel: 'Count 1 → 5', sequence: ['1', '2', '3', '4', '5'], expectedResponse: '1, 2, 3, 4, 5' },
  { promptLabel: 'Count 6 → 10', sequence: ['6', '7', '8', '9', '10'], expectedResponse: '6, 7, 8, 9, 10' },
  { promptLabel: 'Count 11 → 15', sequence: ['11', '12', '13', '14', '15'], expectedResponse: '11, 12, 13, 14, 15' },
  { promptLabel: 'Count 1 → 5', sequence: ['1', '2', '3', '4', '5'], expectedResponse: '1, 2, 3, 4, 5' },
]);

const DO80_TRIALS = Object.freeze([
  {
    target: 'Cat', category: 'Animal', icon: 'cat',
    svgPath: 'M12 28 L16 14 L22 20 L34 20 L40 14 L44 28 C44 37 37 42 28 42 C19 42 12 37 12 28 Z M21 29 A2 2 0 1 0 21 29.1 M35 29 A2 2 0 1 0 35 29.1',
    semanticFoil: 'Dog', phonologicalFoil: 'Cap... tat',
  },
  {
    target: 'Hammer', category: 'Tool', icon: 'hammer',
    svgPath: 'M14 16 L36 16 L40 20 L36 24 L29 24 L29 44 L23 44 L23 24 L14 24 Z',
    semanticFoil: 'Wrench', phonologicalFoil: 'Ham-pler',
  },
  {
    target: 'Anchor', category: 'Maritime', icon: 'anchor',
    svgPath: 'M28 11 A4 4 0 1 0 28 19 A4 4 0 1 0 28 11 M28 19 L28 43 M18 24 L38 24 M14 33 C15 41 21 44 28 44 C35 44 41 41 42 33',
    semanticFoil: 'Boat', phonologicalFoil: 'Am-kor',
  },
  {
    target: 'Scissors', category: 'Tool', icon: 'scissors',
    svgPath: 'M17 17 A5 5 0 1 0 17 27 A5 5 0 1 0 17 17 M17 31 A5 5 0 1 0 17 41 A5 5 0 1 0 17 31 M22 23 L42 36 M22 35 L42 22',
    semanticFoil: 'Knife', phonologicalFoil: 'Siz-lers',
  },
  {
    target: 'Umbrella', category: 'Object', icon: 'umbrella',
    svgPath: 'M10 27 C12 16 20 12 28 12 C36 12 44 16 46 27 Z M28 27 L28 40 C28 43 24 44 22 41',
    semanticFoil: 'Raincoat', phonologicalFoil: 'Um-bel-da',
  },
  {
    target: 'Clock', category: 'Object', icon: 'clock',
    svgPath: 'M28 10 A18 18 0 1 0 28 46 A18 18 0 1 0 28 10 M28 28 L28 17 M28 28 L36 31',
    semanticFoil: 'Calendar', phonologicalFoil: 'Krock',
  },
  {
    target: 'Lighthouse', category: 'Structure', icon: 'lighthouse',
    svgPath: 'M24 16 L32 16 L35 44 L21 44 Z M23 16 L28 10 L33 16 M14 14 L20 15 M36 15 L42 14',
    semanticFoil: 'Bridge', phonologicalFoil: 'Light-mouse',
  },
  {
    target: 'Bicycle', category: 'Vehicle', icon: 'bicycle',
    svgPath: 'M16 36 A7 7 0 1 0 16 36.1 M40 36 A7 7 0 1 0 40 36.1 M16 36 L26 24 L37 24 L40 36 M26 24 L29 36 L16 36',
    semanticFoil: 'Motorcycle', phonologicalFoil: 'Bi-si-kelp',
  },
]);

const PPTT_TRIALS = Object.freeze([
  { cue: 'Pyramid', choices: ['Palm tree', 'Pine tree'], correctIndex: 0, wrongChoice: 'Pine tree' },
  { cue: 'Spectacles', choices: ['Eye', 'Ear'], correctIndex: 0, wrongChoice: 'Ear' },
  { cue: 'Eskimo', choices: ['Tent', 'Igloo'], correctIndex: 1, wrongChoice: 'Tent' },
  { cue: 'Saddle', choices: ['Horse', 'Goat'], correctIndex: 0, wrongChoice: 'Goat' },
  { cue: 'Envelope', choices: ['Stove', 'Mailbox'], correctIndex: 1, wrongChoice: 'Stove' },
  { cue: 'Windmill', choices: ['Tulip', 'Cactus'], correctIndex: 0, wrongChoice: 'Cactus' },
  { cue: 'Clown', choices: ['Circus tent', 'Hospital'], correctIndex: 0, wrongChoice: 'Hospital' },
  { cue: 'Acorn', choices: ['Shark', 'Squirrel'], correctIndex: 1, wrongChoice: 'Shark' },
]);

const REPETITION_TRIALS = Object.freeze([
  { word: 'Catastrophe', phonologicalError: 'Ca-tas-to-fee... ca-trap-stree' },
  { word: 'Electricity', phonologicalError: 'E-lek-tri-ti-sy' },
  { word: 'Artillery', phonologicalError: 'Ar-til-er-lee... ar-tril-ery' },
  { word: 'Refrigerator', phonologicalError: 'Re-fri-jer-la-tor' },
  { word: 'Thermometer', phonologicalError: 'Ther-mo-ne-ter' },
  { word: 'Perpendicular', phonologicalError: 'Per-pen-di-ku-lar... per-den-pik-ular' },
]);

const LINE_BISECTION_TRIALS = Object.freeze([
  { lineWidthPct: 76, trueCenterPct: 50, label: 'Horizontal bar A (18 cm)' },
  { lineWidthPct: 68, trueCenterPct: 50, label: 'Horizontal bar B (16 cm)' },
  { lineWidthPct: 84, trueCenterPct: 50, label: 'Horizontal bar C (20 cm)' },
  { lineWidthPct: 72, trueCenterPct: 50, label: 'Horizontal bar D (17 cm)' },
]);

const MOTOR_TRIALS = Object.freeze([
  { pattern: 'Contralateral index–thumb opposition', cadenceBpm: 90, cueText: 'Tap steady rhythm (1.5 Hz)' },
  { pattern: 'Contralateral wrist flexion–extension', cadenceBpm: 84, cueText: 'Smooth alternating flexion' },
  { pattern: 'Contralateral 4-finger sequential tap', cadenceBpm: 96, cueText: 'Keep even finger sequence' },
]);

const DOUBLE_TASK_TRIALS = Object.freeze([
  {
    motorCue: 'Continuous contralateral arm flexion',
    cognitiveCue: 'Name object: "Bridge" + report left border',
    expectedResponse: 'Steady arm cadence + "This is a bridge" (midline centered)',
    semanticFoil: 'Steady pause... "tunnel?" (arm cadence slowed)',
  },
  {
    motorCue: 'Rhythmic finger opposition',
    cognitiveCue: 'Bisect line while counting 1–5',
    expectedResponse: 'Even tapping + centered mark + "1, 2, 3, 4, 5"',
    semanticFoil: 'Tapping stalled + rightward shift',
  },
  {
    motorCue: 'Alternating wrist rotation',
    cognitiveCue: 'Name object: "Violin" + maintain rhythm',
    expectedResponse: 'Smooth wrist rotation + "This is a violin"',
    semanticFoil: 'Rotation arrested + delayed "guitar"',
  },
]);

const VISUAL_QUADRANT_TRIALS = Object.freeze([
  { fovealItem: 'Key', peripheralItem: 'Star', quadrant: 'Contralateral Superior', quadrantKey: 'upper_contra' },
  { fovealItem: 'Cup', peripheralItem: 'Leaf', quadrant: 'Contralateral Superior', quadrantKey: 'upper_contra' },
  { fovealItem: 'Bell', peripheralItem: 'Fish', quadrant: 'Contralateral Inferior', quadrantKey: 'lower_contra' },
  { fovealItem: 'Book', peripheralItem: 'Moon', quadrant: 'Contralateral Superior', quadrantKey: 'upper_contra' },
]);

/** Build a structured visual prompt for a resolved DuLIP task object and trial index. */
export function buildTrialPrompt(task, trialIndex = 0) {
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
      return {
        ...base,
        title: item.promptLabel,
        sequence: [...item.sequence],
        expectedResponse: item.expectedResponse,
      };
    }
    case 'do80_naming': {
      const item = DO80_TRIALS[idx % DO80_TRIALS.length];
      return {
        ...base,
        title: item.target,
        target: item.target,
        category: item.category,
        icon: item.icon,
        svgPath: item.svgPath,
        semanticFoil: item.semanticFoil,
        phonologicalFoil: item.phonologicalFoil,
        expectedResponse: `This is a ${item.target.toLowerCase()}.`,
        carrierPhrase: 'This is a...',
      };
    }
    case 'pptt_semantic': {
      const item = PPTT_TRIALS[idx % PPTT_TRIALS.length];
      return {
        ...base,
        title: `${item.cue} → ${item.choices[0]} vs ${item.choices[1]}`,
        cue: item.cue,
        choices: [...item.choices],
        correctIndex: item.correctIndex,
        correctChoice: item.choices[item.correctIndex],
        wrongChoice: item.wrongChoice,
        expectedResponse: `${item.cue} goes with ${item.choices[item.correctIndex]}.`,
      };
    }
    case 'repetition_phonological': {
      const item = REPETITION_TRIALS[idx % REPETITION_TRIALS.length];
      return {
        ...base,
        title: item.word,
        targetWord: item.word,
        phonologicalError: item.phonologicalError,
        expectedResponse: item.word,
        carrierPhrase: 'Repeat aloud:',
      };
    }
    case 'line_bisection': {
      const item = LINE_BISECTION_TRIALS[idx % LINE_BISECTION_TRIALS.length];
      return {
        ...base,
        title: item.label,
        lineWidthPct: item.lineWidthPct,
        trueCenterPct: item.trueCenterPct,
        expectedResponse: 'Midpoint marked accurately (within ±3% of center).',
      };
    }
    case 'finger_tapping': {
      const item = MOTOR_TRIALS[idx % MOTOR_TRIALS.length];
      return {
        ...base,
        title: item.pattern,
        pattern: item.pattern,
        cadenceBpm: item.cadenceBpm,
        cueText: item.cueText,
        expectedResponse: 'Steady contralateral motor cadence preserved.',
      };
    }
    case 'double_task': {
      const item = DOUBLE_TASK_TRIALS[idx % DOUBLE_TASK_TRIALS.length];
      return {
        ...base,
        title: `${item.motorCue} + ${item.cognitiveCue}`,
        motorCue: item.motorCue,
        cognitiveCue: item.cognitiveCue,
        expectedResponse: item.expectedResponse,
        semanticFoil: item.semanticFoil,
      };
    }
    case 'visual_field_naming': {
      const item = VISUAL_QUADRANT_TRIALS[idx % VISUAL_QUADRANT_TRIALS.length];
      return {
        ...base,
        title: `${item.fovealItem} (center) + ${item.peripheralItem} (${item.quadrant})`,
        fovealItem: item.fovealItem,
        peripheralItem: item.peripheralItem,
        quadrant: item.quadrant,
        quadrantKey: item.quadrantKey,
        expectedResponse: `Center: ${item.fovealItem}; ${item.quadrant}: ${item.peripheralItem}.`,
      };
    }
    default:
      return { ...base, title: task.name, expectedResponse: 'Normal baseline response.' };
  }
}

function buildBlindNormalText(prompt, neglectOffsetPct) {
  switch (prompt.taskId) {
    case 'counting':
      return `Patient counts smoothly: "${prompt.expectedResponse}."`;
    case 'do80_naming':
      return `Patient: "${prompt.expectedResponse}"`;
    case 'pptt_semantic':
      return `Patient points to "${prompt.correctChoice}": "${prompt.cue} goes with ${String(prompt.correctChoice).toLowerCase()}."`;
    case 'repetition_phonological':
      return `Patient repeats clearly: "${prompt.targetWord}."`;
    case 'line_bisection': {
      const sign = (neglectOffsetPct ?? 0) >= 0 ? '+' : '';
      return `Patient marks near the middle (${sign}${neglectOffsetPct ?? 0}%): "Right here looks centered."`;
    }
    case 'finger_tapping':
      return 'Patient maintains steady contralateral hand rhythm without pause.';
    case 'double_task':
      return `Patient keeps steady arm movement: "${prompt.expectedResponse}"`;
    case 'visual_field_naming':
      return `Patient fixates center: "I see ${String(prompt.fovealItem).toLowerCase()} in the middle and ${String(prompt.peripheralItem).toLowerCase()} in the corner."`;
    default:
      return `Patient responds fluently: "${prompt.expectedResponse}"`;
  }
}

/**
 * Generate a simulated awake patient response with both raw blind OR observation
 * (`blindDisplayText`, never leaking technical labels/tract names) and teaching metadata.
 */
export function buildPatientResponse({
  prompt,
  deficitType = null,
  fatigue = 0,
  isFalseNegative = false,
  rng = Math.random,
}) {
  const clampedFatigue = Math.max(0, Math.min(1, Number(fatigue) || 0));
  const jitter = (rng() - 0.5) * 140;
  const baseLatency = Math.round(640 + clampedFatigue * 480 + jitter);

  if (isFalseNegative || !deficitType || deficitType === 'normal') {
    const tiredHesitation = !isFalseNegative && clampedFatigue >= 0.85 && rng() < 0.35;
    if (tiredHesitation) {
      return {
        text: `Delayed response (fatigue): "${prompt.expectedResponse}"`,
        blindDisplayText: `Patient pauses, blinks, then says slowly: "Uh… ${prompt.expectedResponse}"`,
        diagnosticHint: 'Generalized fatigue-related slowing rather than focal pathway disruption.',
        status: 'hesitation',
        latencyMs: Math.round(baseLatency + 720),
        speechText: `Uh... ${prompt.expectedResponse}`,
      };
    }
    const offsetPct = prompt.taskId === 'line_bisection'
      ? +((rng() - 0.5) * 4).toFixed(1)
      : undefined;
    const normalResponse = {
      text: prompt.expectedResponse,
      blindDisplayText: buildBlindNormalText(prompt, offsetPct),
      diagnosticHint: isFalseNegative
        ? 'Deceptive silent response (false negative): active task does not interrogate the stimulated pathway.'
        : 'Baseline task performance preserved at this site and current.',
      status: 'normal',
      latencyMs: Math.max(320, baseLatency),
      speechText: prompt.expectedResponse,
    };
    if (offsetPct !== undefined) normalResponse.neglectOffsetPct = offsetPct;
    return normalResponse;
  }

  switch (deficitType) {
    case 'speech_arrest': {
      const prefix = prompt.taskId === 'counting'
        ? `${prompt.sequence?.[0] ?? '1'}, ${prompt.sequence?.[1] ?? '2'} — [complete arrest]`
        : prompt.taskId === 'do80_naming'
          ? 'This is... — [speech arrest, silent]'
          : '… [complete speech arrest — unable to initiate]';
      const blind = prompt.taskId === 'counting'
        ? `Patient: "${prompt.sequence?.[0] ?? '1'}, ${prompt.sequence?.[1] ?? '2'}…" (falls completely silent, lips still, shakes head)`
        : prompt.taskId === 'do80_naming'
          ? 'Patient: "This is…" (abrupt silence for >2 s, cannot get the word out)'
          : 'Patient opens mouth to answer, then stays completely silent until the pulse ends.';
      return {
        text: prefix,
        blindDisplayText: blind,
        diagnosticHint: 'Speech arrest / initiation block — typical of ventral premotor (SLF III) or SMA/pars opercularis (FAT) disruption.',
        status: 'speech_arrest',
        latencyMs: Math.round(baseLatency + 2400),
        speechText: '',
      };
    }
    case 'semantic_paraphasia': {
      if (prompt.taskId === 'pptt_semantic') {
        const wrong = prompt.wrongChoice ?? 'unrelated picture';
        return {
          text: `Selected "${wrong}" instead of "${prompt.correctChoice}" (semantic association error)`,
          blindDisplayText: `Patient points to "${wrong}": "${prompt.cue} goes with ${wrong.toLowerCase()}."`,
          diagnosticHint: `Semantic paraphasia / non-verbal association error (chose "${wrong}" for "${prompt.cue}") — ventral semantic stream (IFOF).`,
          status: 'semantic_paraphasia',
          latencyMs: Math.round(baseLatency + 920),
          speechText: `${prompt.cue} goes with ${wrong}.`,
        };
      }
      const foil = prompt.semanticFoil ?? 'table';
      return {
        text: `"This is a… ${foil.toLowerCase()}" (semantic paraphasia for ${prompt.target ?? 'target'})`,
        blindDisplayText: `Patient looks at the picture and says: "This is a… ${foil.toLowerCase()}."`,
        diagnosticHint: `Semantic paraphasia ("${foil}" substituted for "${prompt.target ?? 'target'}") — ventral semantic pathway (IFOF).`,
        status: 'semantic_paraphasia',
        latencyMs: Math.round(baseLatency + 860),
        speechText: `This is a ${foil.toLowerCase()}.`,
      };
    }
    case 'phonological_paraphasia': {
      const distorted = prompt.phonologicalError ?? prompt.phonologicalFoil ?? 'pa-ta-stra-fee';
      return {
        text: `"${distorted}" (phonemic paraphasia)`,
        blindDisplayText: `Patient stumbles over the sounds: "${distorted}."`,
        diagnosticHint: 'Phonological paraphasia — syllable/phoneme distortion along the dorsal arcuate fasciculus (AF) loop.',
        status: 'phonological_paraphasia',
        latencyMs: Math.round(baseLatency + 780),
        speechText: distorted,
      };
    }
    case 'articulatory_slur': {
      const target = prompt.target ?? prompt.targetWord ?? prompt.expectedResponse;
      return {
        text: `"Th-th... ${String(target).slice(0, 4).toLowerCase()}… [slurred dysarthria]"`,
        blindDisplayText: `Patient speaks thickly with stiff lip movement: "Th-th… ${String(target).slice(0, 4).toLowerCase()}…"`,
        diagnosticHint: 'Articulatory slur / dysarthria — disruption of speech-motor execution (SLF III / ventral premotor).',
        status: 'articulatory_slur',
        latencyMs: Math.round(baseLatency + 950),
        speechText: `Uh... ${target}`,
      };
    }
    case 'neglect_shift': {
      const neglectOffsetPct = +(16 + rng() * 16 + clampedFatigue * 6).toFixed(1);
      return {
        text: `Marked +${neglectOffsetPct}% rightward of true center — left hemispatial neglect shift`,
        blindDisplayText: `Patient places the mark far to the right (+${neglectOffsetPct}% off center): "Right there — that looks like the middle."`,
        diagnosticHint: `Rightward line-bisection deviation (+${neglectOffsetPct}%) indicating left hemispatial neglect (right SLF II / III).`,
        status: 'neglect_shift',
        latencyMs: Math.round(baseLatency + 540),
        neglectOffsetPct,
        speechText: 'Right here... that looks like the middle.',
      };
    }
    case 'motor_arrest':
      return {
        text: 'Contralateral motor arrest — finger tapping / arm cadence abruptly stalled',
        blindDisplayText: 'Contralateral fingers freeze mid-rhythm. Patient: "My hand feels heavy — it won\'t move."',
        diagnosticHint: 'Motor or sensorimotor cadence arrest — watch SMA/callosal initiation versus primary sensory/pyramidal boundary.',
        status: 'motor_arrest',
        latencyMs: Math.round(baseLatency + 620),
        speechText: 'My hand feels heavy... I cannot move my fingers.',
      };
    case 'visual_miss': {
      const fov = prompt.fovealItem ?? 'center item';
      const quad = prompt.quadrant ?? 'contralateral quadrant';
      return {
        text: `Named center "${fov}", missed ${quad} target ("grey shadow / flashing blur")`,
        blindDisplayText: `Patient: "I see the ${fov.toLowerCase()} in the middle, but the side corner went dark and fuzzy — I can't tell what's there."`,
        diagnosticHint: `Contralateral visual quadrant deficit (${quad}) — optic radiation / Meyer's loop boundary.`,
        status: 'visual_miss',
        latencyMs: Math.round(baseLatency + 680),
        speechText: `I see the ${fov.toLowerCase()}, but the corner went blurry and dark.`,
      };
    }
    case 'mep_twitch':
      return {
        text: 'Evoked contralateral hand/forearm MEP twitch on HF monopolar train',
        blindDisplayText: 'Contralateral hand and forearm visibly jerk during the pulse. Patient: "My hand just jumped on its own."',
        diagnosticHint: 'Positive motor evoked twitch (HF monopolar) — direct pyramidal (CST) proximity via 1 mA ≈ 1 mm rule.',
        status: 'mep_twitch',
        latencyMs: Math.max(120, Math.round(240 + rng() * 80)),
        speechText: 'My hand just jumped on its own.',
      };
    case 'hesitation':
    default:
      return {
        text: `Marked word-finding hesitation (>2 s): "This is a… uh… ${prompt.target ?? prompt.expectedResponse}"`,
        blindDisplayText: `Patient pauses for over 2 seconds searching for the word: "This is a… uh… ${prompt.target ?? prompt.expectedResponse}?"`,
        diagnosticHint: 'Prolonged lexical retrieval hesitation — watch basal temporal (ILF) or fatigue boundary.',
        status: 'hesitation',
        latencyMs: Math.round(baseLatency + 1450),
        speechText: `Uh... wait... ${prompt.target ?? prompt.expectedResponse}`,
      };
  }
}
