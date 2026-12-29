// Deterministic awake patient response generator (raw blind OR observation text
// for Graded Mode + clinical teaching hints for Practice Mode & Debrief).

export const BASELINE_HINT = 'Pre-operative baseline error, not a stimulation effect: the site response did not reproduce.';

// Task mismatch remains in the mapping record, but it cannot explain a visible baseline error.
export function practiceHint(result, fallback) {
  if (result.baselineError) return BASELINE_HINT;
  if (result.deficitType === 'reading_error' && result.deficitTriggered) return fallback;
  const corticalNote = result.corticalSiteId && !result.hitTractId
    ? result.falseNegative?.reason ?? (result.probabilisticMiss
      ? 'The simulated cortical response can vary between trials.'
      : result.symptom)
    : null;
  const note = corticalNote ?? result.falseNegative?.clinicalNote ?? result.mepReadout?.polarityCaution;
  return note || fallback || '';
}

const READING_BLOCK = 'I can see the letters, but I can’t read them aloud.';

function visualMissSpeech(prompt) {
  const comparison = (prompt.comparisonItem ?? 'other picture').toLowerCase();
  return `I see the ${comparison}, but the other corner went blurry and dark.`;
}

function buildBlindNormalText(prompt, neglectOffsetPct) {
  switch (prompt.taskId) {
    case 'counting':
      return `Patient counts smoothly: "${prompt.expectedResponse}."`;
    case 'do80_naming':
      return `Patient: "${prompt.expectedResponse}"`;
    case 'pptt_semantic':
      return `Patient points to “${prompt.correctChoice}”.`;
    case 'reading_aloud':
      return `Patient reads the printed ${prompt.readingKind} aloud: “${prompt.targetWord}.”`;
    case 'repetition_phonological':
      return `Patient repeats clearly: "${prompt.targetWord}."`;
    case 'line_bisection': {
      const sign = (neglectOffsetPct ?? 0) >= 0 ? '+' : '';
      return `Patient marks near the middle (${sign}${neglectOffsetPct ?? 0}%): "Right here looks centered."`;
    }
    case 'finger_tapping':
      return 'Patient maintains steady contralateral limb movement without pause.';
    case 'double_task':
      return `Patient keeps steady arm movement: "${prompt.expectedResponse}"`;
    case 'visual_field_naming':
      return `Patient fixates the cross: "${prompt.expectedResponse}"`;
    default:
      return `Patient responds fluently: "${prompt.expectedResponse}"`;
  }
}

/**
 * Generate a simulated awake patient response with raw blind OR observation
 * (`blindDisplayText`, never leaking technical labels/tract names) and clinical hint.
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
    const spokenTask = !['finger_tapping', 'pptt_semantic', 'line_bisection'].includes(prompt.taskId);
    const tiredHesitation = spokenTask && !isFalseNegative && clampedFatigue >= 0.85 && rng() < 0.35;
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
      speechText: ['pptt_semantic', 'finger_tapping'].includes(prompt.taskId) ? ''
        : prompt.taskId === 'line_bisection' ? 'Right here.' : prompt.expectedResponse,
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
        diagnosticHint: 'Speech arrest / initiation block — ventral premotor (SLF III) or SMA/pars opercularis (FAT).',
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
          blindDisplayText: `Patient points to “${wrong}”.`,
          diagnosticHint: `Semantic association error (chose "${wrong}" for "${prompt.cue}") — ventral IFOF.`,
          status: 'semantic_paraphasia',
          latencyMs: Math.round(baseLatency + 920),
          speechText: '',
        };
      }
      const foil = prompt.semanticFoil ?? 'table';
      return {
        text: `"This is a… ${foil.toLowerCase()}" (semantic paraphasia for ${prompt.target ?? 'target'})`,
        blindDisplayText: `Patient looks at the picture and says: "This is a… ${foil.toLowerCase()}."`,
        diagnosticHint: `Semantic paraphasia ("${foil}" substituted for "${prompt.target ?? 'target'}") — ventral IFOF.`,
        status: 'semantic_paraphasia',
        latencyMs: Math.round(baseLatency + 860),
        speechText: `This is a ${foil.toLowerCase()}.`,
      };
    }
    case 'phonological_paraphasia': {
      const distorted = prompt.phonologicalError ?? prompt.phonologicalFoil ?? 'bra-ti-no';
      return {
        text: `"${distorted}" (phonemic paraphasia)`,
        blindDisplayText: `Patient stumbles over the sounds: "${distorted}."`,
        diagnosticHint: 'Phonological paraphasia — syllable/phoneme distortion along dorsal AF / SLF III.',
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
        diagnosticHint: 'Articulatory slur / dysarthria — speech-motor execution (SLF III / vPMC).',
        status: 'articulatory_slur',
        latencyMs: Math.round(baseLatency + 950),
        speechText: `Uh... ${target}`,
      };
    }
    case 'neglect_shift': {
      if (prompt.taskId === 'double_task') {
        return {
          text: 'Stopped moving contralateral left arm during naming — unaware limb dropped (extinction/neglect)',
          blindDisplayText: 'Patient keeps naming while contralateral left arm drops and stops moving — seems unaware the limb stopped.',
          diagnosticHint: 'Contralateral motor extinction / hemispatial neglect under dual-task load (right SLF II / III).',
          status: 'neglect_shift',
          latencyMs: Math.round(baseLatency + 540),
          speechText: 'Wait—did I stop moving my arm?',
        };
      }
      const direction = prompt.shiftDirection === -1 ? -1 : 1;
      const neglectOffsetPct = direction * Number((16 + rng() * 16 + clampedFatigue * 6).toFixed(1));
      const offset = `${direction > 0 ? '+' : ''}${neglectOffsetPct.toFixed(1)}%`;
      const side = direction > 0 ? 'right' : 'left';
      return {
        text: `Marked ${offset} ${side}ward of true center`,
        blindDisplayText: `Patient places the mark far to the ${side} (${offset} off center): "There — that looks like the middle."`,
        diagnosticHint: `The mark shifted ${side}ward (${offset}). Look for reproducible changes in either direction from baseline.`,
        status: 'neglect_shift',
        latencyMs: Math.round(baseLatency + 540),
        neglectOffsetPct,
        speechText: 'There... that looks like the middle.',
      };
    }
    case 'anomia':
      return {
        text: 'Anomia — fluent carrier phrase with inability to retrieve target noun',
        blindDisplayText: 'Patient: "This is a… uh… I know it, it\'s on the tip of my tongue…"',
        diagnosticHint: 'Anomia with an intact carrier phrase. This naming task does not test reading.',
        status: 'anomia',
        latencyMs: Math.round(baseLatency + 1400),
        speechText: 'This is a... uh... I know it, it is on the tip of my tongue.',
      };
    case 'sensory_paresthesia':
      return {
        text: 'Contralateral sensory paresthesia — tingling and pins-and-needles in fingers and palm',
        blindDisplayText: 'Patient: "Tingling and pins-and-needles across my contralateral fingers and palm."',
        diagnosticHint: 'Somatosensory paresthesia along thalamocortical sensory radiation (TR_S), distinct from CST motor arrest.',
        status: 'sensory_paresthesia',
        latencyMs: Math.round(baseLatency + 420),
        speechText: 'Tingling and pins-and-needles across my contralateral fingers and palm.',
      };
    case 'motor_arrest':
    case 'motor_clonic':
      return {
        text: 'Involuntary rhythmic clonic twitching / arrest of contralateral hand',
        blindDisplayText: 'Contralateral hand freezes with brief involuntary rhythmic jerking. Patient: "My fingers won\'t cooperate—they\'re stiffening."',
        diagnosticHint: 'Positive motor/clonic response or NMN cadence arrest — distinguish pyramidal CST from SMA/NMN.',
        status: deficitType === 'motor_clonic' ? 'motor_clonic' : 'motor_arrest',
        latencyMs: Math.round(baseLatency + 520),
        speechText: 'My fingers will not cooperate—they feel stiff.',
      };
    case 'reading_error':
      return {
        text: `Could not read “${prompt.targetWord}” aloud during stimulation.`,
        blindDisplayText: `Patient: “${READING_BLOCK}”`,
        diagnosticHint: 'Reading changed from baseline. Repeat the item and compare visual fields, picture naming and repetition before localizing.',
        status: 'reading_error',
        latencyMs: Math.round(baseLatency + 900),
        speechText: READING_BLOCK,
      };
    case 'visual_miss': {
      const comparison = (prompt.comparisonItem ?? 'other picture').toLowerCase();
      const quad = prompt.quadrant ?? 'contralateral visual quadrant';
      const speechText = visualMissSpeech(prompt);
      return {
        text: `Named the ${comparison}, missed the picture in the ${quad}.`,
        blindDisplayText: `Patient: "${speechText}"`,
        diagnosticHint: `Missed picture in the ${quad}. Recheck fixation and baseline naming before interpreting the change.`,
        status: 'visual_miss',
        latencyMs: Math.round(baseLatency + 680),
        speechText,
      };
    }
    case 'mep_twitch':
      return {
        text: 'Evoked contralateral hand/forearm MEP twitch on HF monopolar train',
        blindDisplayText: 'Contralateral hand and forearm visibly jerk during the pulse. Patient: "My hand just jumped on its own."',
        diagnosticHint: 'Motor response to an HF train. The current-to-distance estimate is approximate and applies only to the simulated cathodal subcortical protocol.',
        status: 'mep_twitch',
        latencyMs: Math.max(120, Math.round(240 + rng() * 80)),
        speechText: 'My hand just jumped on its own.',
      };
    case 'hesitation':
    default:
      return {
        text: `Marked word-finding hesitation (>2 s): "This is a… uh… ${prompt.target ?? prompt.expectedResponse}"`,
        blindDisplayText: `Patient pauses for over 2 seconds searching for the word: "This is a… uh… ${prompt.target ?? prompt.expectedResponse}?"`,
        diagnosticHint: 'Prolonged lexical retrieval hesitation. Compare with baseline latency and fatigue.',
        status: 'hesitation',
        latencyMs: Math.round(baseLatency + 1450),
        speechText: `Uh... wait... ${prompt.target ?? prompt.expectedResponse}`,
      };
  }
}

export function createLiveUtterance(trial) {
  if (trial.taskId === 'finger_tapping') return null;
  if (trial.taskId === 'pptt_semantic' || trial.taskId === 'line_bisection') {
    return { textAt: () => '', audioAt: () => null };
  }
  const expected = trial.expectedResponse;

  const carrier = trial.taskId === 'do80_naming' ? 'This is a' : '';
  const words = trial.sequence ?? (carrier ? [carrier, trial.target.toLowerCase() + '.'] : expected.split(' '));
  const joiner = trial.sequence ? ', ' : ' ';
  const frames = words.map((word, index) => ({
    word,
    start: carrier ? [0.18, 2.05][index] : 0.18 + index * (3.45 / words.length),
  }));
  return {
    textAt(sec) {
      const spoken = frames.filter(({ start }) => sec >= start);
      if (!spoken.length) return '…';
      const last = spoken.at(-1);
      const progress = Math.min(last.word.length, 1 + Math.floor((sec - last.start) * 24));
      const text = [...spoken.slice(0, -1).map(({ word }) => word), last.word.slice(0, progress)].join(joiner);
      return text + (spoken.length < frames.length ? '…' : '');
    },
    audioAt(sec) {
      if (carrier || trial.sequence) return frames.findLast(({ start }) => sec >= start) ?? null;
      return sec >= frames[0].start ? { start: frames[0].start, word: expected } : null;
    },
  };
}

export function isExcludedTrial(result) {
  return Boolean(result && (result.invalidatedByAd || result.afterdischargeTriggered || result.seizureTriggered
    || result.stateConfound));
}

// Use the same observation for the task card and patient feed. A held pulse
// can change the result between its provisional preview and release.
export function observeTask(trial, result, fatigue = 0, rng = Math.random, previous = null) {
  if (isExcludedTrial(result)) return { trial, invalid: true };
  const feedback = { trial, result };
  if (result.mepReadout?.mepTriggered) return feedback;
  const silentMiss = Boolean(result.falseNegative && !result.baselineError);
  if (trial.taskId === 'pptt_semantic') {
    feedback.pointedChoice = result.deficitType === 'semantic_paraphasia' && !silentMiss
      ? trial.wrongChoice : trial.correctChoice;
  }
  if (result.baselineError && trial.taskId !== 'line_bisection') {
    feedback.line = {
      ...buildPatientResponse({ prompt: trial, deficitType: result.deficitType, fatigue, rng }),
      diagnosticHint: BASELINE_HINT,
    };
    return feedback;
  }
  if (trial.taskId === 'line_bisection') {
    const same = previous?.trial === trial && previous.line &&
      previous.result.deficitType === result.deficitType &&
      Boolean(previous.result.baselineError) === Boolean(result.baselineError) &&
      Boolean(previous.result.falseNegative) === Boolean(result.falseNegative);
    feedback.line = same ? previous.line : buildPatientResponse({
      prompt: trial, deficitType: result.deficitType, isFalseNegative: silentMiss, fatigue, rng,
    });
    if (result.baselineError) feedback.line = { ...feedback.line, diagnosticHint: BASELINE_HINT };
    feedback.lineBisectionOffsetPct = feedback.line.neglectOffsetPct;
  }
  return feedback;
}

export function previewLiveInterruption(trial, result, spoken) {
  // A baseline error looks like any other error; only repetition and the known baseline tell them apart.
  if (!(result?.deficitTriggered || result?.baselineError) || isExcludedTrial(result) || result.activeTaskId !== trial.taskId) return null;
  const { deficitType } = result;
  if (deficitType === 'mep_twitch' && result.mepReadout?.mepTriggered) {
    const part = motorPart(result.mepReadout);
    return { deficitType, text: `The ${part} jerks briefly with the pulse.`,
      recovery: `The ${part} relaxes.`, speech: '' };
  }
  if (result.falseNegative && !result.baselineError) return null;
  const dual = trial.taskId === 'double_task';
  if (trial.stimulusType === 'motor' && (deficitType === 'motor_arrest' || (dual && deficitType === 'neglect_shift'))) {
    const movement = deficitType === 'neglect_shift'
      ? 'The left arm drops. The patient seems unaware.'
      : 'The hand stops mid-movement.';
    return { deficitType, text: dual ? `${movement} “${trial.expectedResponse}.”` : movement,
      recovery: 'The movement resumes.', speech: dual ? trial.expectedResponse : '' };
  }
  if (trial.taskId === 'reading_aloud' && deficitType === 'reading_error') {
    return { deficitType, text: READING_BLOCK, speech: READING_BLOCK, recovery: `Now I can. “${trial.targetWord}.”` };
  }
  if (trial.taskId === 'visual_field_naming' && deficitType === 'visual_miss') {
    const speech = visualMissSpeech(trial);
    return { deficitType, text: speech, speech, recovery: `I can see both again. ${trial.expectedResponse}` };
  }
  if (trial.taskId === 'pptt_semantic' || trial.taskId === 'line_bisection') return null;
  const naming = trial.taskId === 'do80_naming';
  const target = trial.target?.toLowerCase() ?? trial.targetWord ?? trial.expectedResponse;
  const carrier = naming ? 'This is a… ' : '';
  let text;
  let speech = '';
  switch (deficitType) {
    case 'speech_arrest':
    case 'motor_arrest':
      text = `${spoken.replace(/[.…,\s]+$/u, '')}— [silent]`;
      break;
    case 'articulatory_slur': {
      const onset = target[0]?.toLowerCase() ?? 'h';
      speech = `${onset}-${onset}-${target.slice(0, 3)}…`;
      text = carrier + speech;
      break;
    }
    case 'semantic_paraphasia':
      speech = `${(trial.semanticFoil ?? 'table').toLowerCase()}.`;
      text = carrier + speech;
      break;
    case 'phonological_paraphasia':
      speech = `${(trial.phonologicalError ?? trial.phonologicalFoil ?? 'bra-ti-no').toLowerCase()}.`;
      text = carrier + speech;
      break;
    case 'anomia':
      speech = 'Uh… I know it, I can’t say it…';
      text = carrier + speech;
      break;
    default:
      return null;
  }
  const completedCount = trial.sequence
    ? spoken.replace(/…$/, '').split(', ').filter((word, index) => word === trial.sequence[index]).length
    : 0;
  const remaining = trial.sequence?.slice(completedCount).join(', ') || target;
  const resumed = `…${remaining.replace(/[.!?]$/, '')}. Sorry, it stopped for a second.`;
  return { text: dual ? `${text} The arm keeps moving.` : text, speech, recovery: resumed, deficitType };
}

export function motorPart(mep) {
  if (/leg/i.test(mep?.muscle)) return 'leg';
  if (/face/i.test(mep?.muscle)) return 'face';
  return 'hand';
}
