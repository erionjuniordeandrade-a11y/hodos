// Pure FSM for the Hodos surgical drills: practice, blind benchmark (Hodos-Bench), and a
// stateless tumor-board challenge link. Zero DOM, deterministic given (puzzleIndex, seed, mode).
import { SURGICAL_PUZZLES } from './drills_data.js';
import {
  DRILL_MODES, DRILL_PHASES, TRAINING_LEVELS, TOTAL_PUZZLES, CHOICE_IDS,
} from './drills_model.js';
import {
  evaluatePuzzleDecision, evaluateSculptedDepth, buildTractShifts, SCULPT_MIN_MM, SCULPT_MAX_MM,
} from './drills_eval.js';

export { DRILL_MODES, DRILL_PHASES, TRAINING_LEVELS, TOTAL_PUZZLES, CHOICE_IDS };
export { evaluatePuzzleDecision, evaluateSculptedDepth, buildTractShifts, SCULPT_MIN_MM, SCULPT_MAX_MM };

export const INFO_GAIN_BENCHMARK = 0.76;
export const ORACLE_BENCHMARK = 1.0;
export const ATLAS_ONLY_BENCHMARK = 0.0;
export const DEFAULT_SEED = 20261205;

function mulberry32(a) {
  let t = a >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded choice order so letters cannot be memorised. Ids stay stable; the UI labels by position. */
export function orderedChoices(puzzle, seed) {
  const rand = mulberry32(((seed >>> 0) + puzzle.number * 7919) >>> 0);
  const list = [...puzzle.choices];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list.map((choice, i) => ({ displayLetter: CHOICE_IDS[i], choice }));
}

export function createDrillsState({ puzzleIndex = 0, seed = DEFAULT_SEED, mode = 'practice', trainingLevel = 'unprovided' } = {}) {
  const safeMode = DRILL_MODES.includes(mode) ? mode : 'practice';
  let index = 0;
  if (safeMode !== 'benchmark' && Number.isInteger(puzzleIndex)) index = clampIndex(puzzleIndex);
  const level = TRAINING_LEVELS.includes(trainingLevel) ? trainingLevel : 'unprovided';
  const s = (Number(seed) >>> 0) || DEFAULT_SEED;
  return {
    mode: safeMode, trainingLevel: level, seed: s, puzzleIndex: index, phase: 'prompt',
    results: {}, chosenChoiceId: null, evaluation: null, sculptDepthMm: 0,
    choiceOrder: orderedChoices(SURGICAL_PUZZLES[index], s).map((o) => o.choice.id), lastError: null,
  };
}

function clampIndex(i) { return Math.max(0, Math.min(TOTAL_PUZZLES - 1, i)); }
function reject(state, reason) { return { state: { ...state, lastError: reason }, event: { type: 'REJECTED', ok: false, reason } }; }
function atPuzzle(state, index) {
  return { ...state, puzzleIndex: index, phase: 'prompt', chosenChoiceId: null, evaluation: null, sculptDepthMm: 0,
    choiceOrder: orderedChoices(SURGICAL_PUZZLES[index], state.seed).map((o) => o.choice.id), lastError: null };
}

export function drillsTransition(state, action, spatialIndex = null) {
  if (!action || typeof action.type !== 'string') return reject(state, 'invalid_action');
  const puzzle = SURGICAL_PUZZLES[state.puzzleIndex];
  switch (action.type) {
    case 'CHOOSE': {
      if (state.phase !== 'prompt') return reject(state, 'already_answered');
      if (!puzzle.choices.some((c) => c.id === action.choiceId)) return reject(state, 'unknown_choice');
      const evaluation = evaluatePuzzleDecision(puzzle, action.choiceId, state.seed, spatialIndex);
      const results = { ...state.results, [puzzle.number]: { choiceId: action.choiceId, evaluation: slim(evaluation) } };
      if (state.mode === 'benchmark') {
        // Blind: no feedback until the summary. Advance straight to the next prompt.
        const done = Object.keys(results).length >= TOTAL_PUZZLES;
        const next = done ? { ...state, results, phase: 'summary', chosenChoiceId: null, evaluation: null, lastError: null }
          : atPuzzle({ ...state, results }, nextOpenIndex(results, state.puzzleIndex));
        return { state: next, event: { type: 'ANSWER_RECORDED', ok: true, blind: true, puzzleNumber: puzzle.number, complete: done } };
      }
      return { state: { ...state, results, phase: 'revealed', chosenChoiceId: action.choiceId, evaluation, sculptDepthMm: choiceSculpt(puzzle, action.choiceId), lastError: null },
        event: { type: 'ANSWER_REVEALED', ok: true, blind: false, puzzleNumber: puzzle.number, evaluation } };
    }
    case 'SET_SCULPT': {
      if (state.phase !== 'revealed') return reject(state, 'sculptor_needs_reveal');
      const mm = Math.max(SCULPT_MIN_MM, Math.min(SCULPT_MAX_MM, Number(action.mm) || 0));
      return { state: { ...state, sculptDepthMm: mm, lastError: null },
        event: { type: 'SCULPT_UPDATED', ok: true, sculpt: evaluateSculptedDepth(puzzle, mm, spatialIndex) } };
    }
    case 'NEXT': {
      if (state.phase === 'prompt' && state.mode === 'benchmark') return reject(state, 'answer_first');
      const open = nextOpenIndex(state.results, state.puzzleIndex);
      if (Object.keys(state.results).length >= TOTAL_PUZZLES) return { state: { ...state, phase: 'summary', lastError: null }, event: { type: 'SUMMARY', ok: true } };
      return { state: atPuzzle(state, open), event: { type: 'PUZZLE_SELECTED', ok: true, puzzleIndex: open } };
    }
    case 'SELECT_PUZZLE': {
      if (state.mode === 'benchmark') return reject(state, 'benchmark_is_sequential');
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= TOTAL_PUZZLES) return reject(state, 'invalid_index');
      return { state: atPuzzle(state, action.index), event: { type: 'PUZZLE_SELECTED', ok: true, puzzleIndex: action.index } };
    }
    case 'RETRY': {
      if (state.mode === 'benchmark') return reject(state, 'benchmark_one_attempt');
      const results = { ...state.results }; delete results[puzzle.number];
      return { state: atPuzzle({ ...state, results }, state.puzzleIndex), event: { type: 'RETRIED', ok: true } };
    }
    case 'SHOW_SUMMARY':
      if (state.mode === 'benchmark' && Object.keys(state.results).length < TOTAL_PUZZLES) return reject(state, 'benchmark_is_incomplete');
      return { state: { ...state, phase: 'summary', lastError: null }, event: { type: 'SUMMARY', ok: true, benchmark: summarizeBenchmark(state) } };
    case 'RESTART': return { state: createDrillsState({ mode: state.mode, trainingLevel: state.trainingLevel, seed: action.seed ?? state.seed }), event: { type: 'RESTARTED', ok: true } };
    default: return reject(state, 'unknown_action');
  }
}

function choiceSculpt(puzzle, choiceId) { return puzzle.choices.find((c) => c.id === choiceId)?.sculptDeltaMm ?? 0; }
function nextOpenIndex(results, from) {
  for (let step = 1; step <= TOTAL_PUZZLES; step++) {
    const i = (from + step) % TOTAL_PUZZLES;
    if (!results[SURGICAL_PUZZLES[i].number]) return i;
  }
  return from;
}
function slim(e) {
  return { puzzleNumber: e.puzzleNumber, choiceId: e.choiceId, normalizedScore: e.normalizedScore, rawNormalizedScore: e.rawNormalizedScore,
    regretDelta: e.regretDelta, isOptimal: e.isOptimal, oracleUtility: e.oracleUtility, atlasOnlyUtility: e.atlasOnlyUtility,
    chosenUtility: e.chosenUtility, permanentProbPct: e.permanentProbPct, transientProbPct: e.transientProbPct };
}

/** Hodos-Bench: oracle = 1.0, atlas-only = 0.0, info-gain agent = 0.76. */
export function summarizeBenchmark(state) {
  const perPuzzle = SURGICAL_PUZZLES.map((p) => {
    const r = state.results?.[p.number];
    return { puzzleNumber: p.number, id: p.id, answered: Boolean(r), choiceId: r?.choiceId ?? null,
      normalizedScore: r?.evaluation.normalizedScore ?? null, regretDelta: r?.evaluation.regretDelta ?? null, isOptimal: r?.evaluation.isOptimal ?? null };
  });
  const done = perPuzzle.filter((p) => p.answered);
  const mean = done.length ? done.reduce((a, p) => a + p.normalizedScore, 0) / done.length : 0;
  const out = {
    completedCount: done.length, totalPuzzles: TOTAL_PUZZLES, meanNormalizedScore: Math.round(mean * 1000) / 1000,
    oracleBenchmark: ORACLE_BENCHMARK, infoGainBenchmark: INFO_GAIN_BENCHMARK, atlasOnlyBenchmark: ATLAS_ONLY_BENCHMARK,
    trainingLevel: state.trainingLevel, mode: state.mode, seed: state.seed, perPuzzle,
  };
  out.exportableJson = {
    schema: 'hodos-bench-v1',
    notice: 'Educational draft, not a clinical tool. Fictional teaching cases. Scores and outcome percentages are synthetic teaching priors and do not estimate clinical outcomes.',
    benchmarkSource: 'Bayesian information-gain reference score 0.76 is a supplied teaching benchmark, not a measured clinical result.',
    ...out,
  };
  delete out.exportableJson.exportableJson;
  out.exportableJsonText = JSON.stringify(out.exportableJson, null, 2);
  return out;
}

/** Stateless tumor-board challenge link: puzzle number, seed and mode only. */
export function encodeChallengeUrl(baseHref, { puzzleNumber = 1, seed = DEFAULT_SEED, mode = 'conference' } = {}) {
  const url = new URL(baseHref, 'https://hodosatlas.com/');
  url.search = '';
  url.hash = '';
  url.searchParams.set('puzzle', String(clampIndex(Number(puzzleNumber) - 1) + 1));
  url.searchParams.set('seed', String((Number(seed) >>> 0) || DEFAULT_SEED));
  url.searchParams.set('mode', DRILL_MODES.includes(mode) ? mode : 'conference');
  return url.toString();
}

export function decodeChallengeSearch(searchStr = '') {
  const p = new URLSearchParams(searchStr);
  const n = Number(p.get('puzzle'));
  const seedRaw = p.get('seed');
  const mode = p.get('mode');
  const validPuzzle = Number.isInteger(n) && n >= 1 && n <= TOTAL_PUZZLES;
  const validSeed = seedRaw !== null && /^\d{1,10}$/.test(seedRaw) && Number(seedRaw) <= 4294967295 && Number(seedRaw) > 0;
  return {
    puzzleNumber: validPuzzle ? n : 1, puzzleIndex: validPuzzle ? n - 1 : 0,
    seed: validSeed ? Number(seedRaw) : DEFAULT_SEED, mode: DRILL_MODES.includes(mode) ? mode : 'practice',
    hasChallenge: validPuzzle, valid: validPuzzle && validSeed && DRILL_MODES.includes(mode),
  };
}
