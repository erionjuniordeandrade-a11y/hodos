import { mountDrillsViewport } from './drills/drills_viewport.js';
import { SURGICAL_PUZZLES } from './drills/drills_data.js';
import {
  createDrillsState, drillsTransition, orderedChoices, evaluateSculptedDepth,
  summarizeBenchmark, encodeChallengeUrl, decodeChallengeSearch,
} from './drills/drills_engine.js';
import { renderQrSvgMarkup } from './drills/drills_qr.js';
import { puzzleCountdown } from './drills/drills_timer.js';
import { DULIP_TASKS } from './sim/sim_dulip.js';
import { buildTractSpatialIndex } from './sim/sim_spatial.js';

const TASK_LABELS = new Map(DULIP_TASKS.map((t) => [t.id, t.shortName || t.name]));

// Display names for the depth bands; the keys stay critical/caution/safe for CSS and tests.
const RISK_LABELS = { critical: 'Close', caution: 'Intermediate', safe: 'Distant' };
const byId = (id) => document.getElementById(id);
const ui = {
  prompt: byId('promptPanel'), reveal: byId('revealPanel'), benchmark: byId('benchmarkPanel'),
  switcher: byId('puzzleSwitch'), mode: byId('benchmarkModeBtn'), level: byId('trainingLevelSelect'),
  title: byId('promptTitle'), kicker: byId('promptKicker'), timer: byId('promptTimer'), stem: byId('promptStem'),
  task: byId('promptTask'), ecog: byId('promptEcog'), eor: byId('promptEor'), utterance: byId('promptUtterance'),
  choices: byId('choiceList'), ask: byId('promptAsk'), stageTitle: byId('drillsStageTitle'),
  ecogChip: byId('drillsEcogChip'), legend: byId('drillsLegend'), status: byId('drillsViewStatus'),
  statusText: byId('drillsViewStatusText'), retry: byId('drillsRetryBtn'), reset: byId('drillsResetView'),
  revealTitle: byId('revealTitle'), verdict: byId('revealVerdict'), shift: byId('revealShift'), you: byId('scoreYou'), oracle: byId('scoreOracle'),
  atlas: byId('scoreAtlas'), youBar: byId('scoreYouBar'), oracleBar: byId('scoreOracleBar'), atlasBar: byId('scoreAtlasBar'),
  scoreNote: byId('scoreNote'), day7: byId('day7Text'), month6: byId('month6Text'), probability: byId('outcomeProb'),
  lived: byId('livedSim'), sculpt: byId('sculptDepthRange'), sculptValue: byId('sculptDepthValue'),
  sculptRisk: byId('sculptRisk'), sculptEor: byId('sculptEor'), sculptDay7: byId('sculptDay7'),
  sculptMonth6: byId('sculptMonth6'), sculptThreatened: byId('sculptThreatened'), takeaway: byId('takeaway'),
  next: byId('nextPuzzleBtn'), benchmarkMean: byId('benchmarkMean'), benchYou: byId('benchYou'),
  benchYouBar: byId('benchYouBar'), benchRows: byId('benchmarkRows'), export: byId('exportBenchmarkBtn'),
  restart: byId('restartBenchmarkBtn'), announce: byId('drillsAnnounce'), dialog: byId('qrDialog'),
  qrHost: byId('qrSvgHost'), qrUrl: byId('qrUrlText'), qrOpen: byId('openQrBtn'), qrClose: byId('closeQrBtn'),
  qrCopy: byId('copyQrLinkBtn'), qrCopyStatus: byId('qrCopyStatus'),
};

const decoded = decodeChallengeSearch(location.search);
let state = createDrillsState({
  puzzleIndex: decoded.puzzleIndex,
  seed: decoded.seed,
  mode: decoded.hasChallenge ? decoded.mode : 'practice',
  trainingLevel: 'unprovided',
});
let viewport = null;
let spatialIndex = null;
let qrUrl = '';
let mountAttempt = 0;

function transition(action) {
  const result = drillsTransition(state, action, spatialIndex);
  if (!result.event.ok) {
    ui.announce.textContent = `Action unavailable: ${result.event.reason.replaceAll('_', ' ')}.`;
    return result.event;
  }
  state = result.state;
  render(result.event);
  return result.event;
}

function setMeter(meter, value) {
  meter.setAttribute('width', String(Math.max(0, Math.min(1, Number(value) || 0)) * 100));
}

function setOutput(output, value) {
  const text = String(value);
  output.value = text;
  output.textContent = text;
}

function renderChoices(puzzle) {
  ui.choices.replaceChildren();
  orderedChoices(puzzle, state.seed).forEach(({ choice, displayLetter }, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'drills-choice';
    button.disabled = !viewport || !spatialIndex;
    button.dataset.choice = choice.id;
    button.setAttribute('aria-keyshortcuts', String(index + 1));
    const key = document.createElement('span');
    key.className = 'drills-choice-key';
    key.textContent = `${displayLetter} · ${index + 1}`;
    const body = document.createElement('span');
    const label = document.createElement('span');
    label.className = 'drills-choice-label';
    label.textContent = choice.label;
    // No per-option rationale before the answer: only the optimal option argued its case, which gave it away (QA 2026-12-07).
    body.append(label);
    button.append(key, body);
    button.addEventListener('click', () => choose(choice.id));
    ui.choices.append(button);
  });
}

let promptKey = null;
let promptStartedAt = 0;
let promptExpiredAnnounced = false;
function tickTimer() {
  if (!ui.timer || promptKey === null || state.phase !== 'prompt') return;
  const clock = puzzleCountdown(promptStartedAt, performance.now());
  if (ui.timer.textContent !== clock.text) ui.timer.textContent = clock.text;
  ui.timer.dataset.over = String(clock.over);
  if (clock.over && !promptExpiredAnnounced) {
    promptExpiredAnnounced = true;
    ui.announce.textContent = '90 seconds elapsed.';
  }
}
setInterval(tickTimer, 250);

function renderPrompt(puzzle) {
  const ready = Boolean(viewport && spatialIndex);
  const key = `${state.mode}:${state.puzzleIndex}`;
  if (!ready) {
    promptKey = null;
    promptExpiredAnnounced = false;
    if (ui.timer) { ui.timer.textContent = '1:30'; ui.timer.dataset.over = 'false'; }
  } else if (key !== promptKey) {
    promptKey = key;
    promptStartedAt = performance.now();
    promptExpiredAnnounced = false;
  }
  tickTimer();
  ui.kicker.textContent = `${state.mode === 'benchmark' ? 'Hodos-Bench · blind' : '90-Second Puzzle'} · ${puzzle.number} of 6`;
  ui.title.textContent = state.mode === 'benchmark' ? puzzle.corridor : puzzle.title;
  ui.stem.textContent = puzzle.clinicalPrompt;
  ui.task.textContent = TASK_LABELS.get(puzzle.activeTask) ?? puzzle.activeTask;
  ui.ecog.textContent = puzzle.ecogState === 'AFTERDISCHARGE' ? '3 Hz afterdischarge' : 'No afterdischarge';
  ui.eor.textContent = `${puzzle.eorStartPct}%`;
  ui.utterance.textContent = `Patient: “${puzzle.patientUtterance}”`;
  ui.ask.textContent = state.mode === 'benchmark'
    ? 'Choose the next move with 1–4. Feedback stays hidden until all six decisions are complete.'
    : 'What is your next move? Press 1–4 on the corresponding choices.';
  renderChoices(puzzle);
  ui.stageTitle.textContent = `${puzzle.corridor} · ${puzzle.eorStartPct}% EoR`;
  ui.ecogChip.hidden = puzzle.ecogState !== 'AFTERDISCHARGE';
  ui.ecogChip.textContent = puzzle.ecogState === 'AFTERDISCHARGE' ? 'ECoG · AFTERDISCHARGE' : '';
  ui.ecogChip.dataset.state = puzzle.ecogState;
  if (viewport) viewport.loadPuzzle(puzzle);
}

function renderReveal(puzzle) {
  const evaluation = state.evaluation;
  const choice = evaluation.choice;
  ui.revealTitle.textContent = `Puzzle ${puzzle.number} · decision reveal`;
  ui.verdict.textContent = choice.isOptimal
    ? `Your choice matched the exact oracle. ${choice.label}`
    : `Your choice differed from the exact oracle. ${choice.label}`;
  const primaryTract = puzzle.keyTracts[0];
  const shiftMm = evaluation.tractShifts[primaryTract]?.magnitudeMm ?? Math.hypot(...puzzle.atlasShiftMm);
  ui.shift.textContent = `Modeled ${primaryTract} offset from the group atlas · ${shiftMm.toFixed(1)} mm. Synthetic teaching shift, not a patient-specific measurement.`;
  setOutput(ui.you, evaluation.normalizedScore.toFixed(2));
  setOutput(ui.oracle, '1.00');
  setOutput(ui.atlas, '0.00');
  setMeter(ui.youBar, evaluation.normalizedScore);
  setMeter(ui.oracleBar, 1);
  setMeter(ui.atlasBar, 0);
  ui.scoreNote.textContent = `Oracle Normalized Score ${evaluation.normalizedScore.toFixed(2)} on a teaching scale from the atlas-only baseline (0.00) to the exact oracle (1.00). The utility weights are authored synthetic priors, not clinical outcome rates.`;
  ui.day7.textContent = choice.day7Outcome;
  ui.month6.textContent = choice.month6Outcome;
  ui.probability.textContent = `Synthetic teaching estimates · Day 7 transient deficit ${choice.transientProbPct}% · Month 6 persistent deficit ${choice.permanentProbPct}%. Herbet-style plasticity gradient.`;
  ui.lived.textContent = choice.livedPatientSim;
  ui.takeaway.textContent = choice.teachingTakeaway;
  ui.sculpt.value = String(state.sculptDepthMm);
  if (viewport) viewport.setRevealed(true, evaluation);
  updateSculptor(puzzle);
  ui.legend.hidden = false;
}

/** Geometric readout measured from the drawn sphere's wall, never from its centre (QA 2026-12-07). */
function describeProximity(t, radiusMm) {
  const wall = Math.round((t.minDistanceMm - radiusMm) * 10) / 10;
  if (wall <= 0) return `${t.tractId} streamlines reach ${Math.abs(wall).toFixed(1)} mm inside the drawn sphere`;
  return `${t.tractId} streamlines ${wall.toFixed(1)} mm outside the drawn sphere wall`;
}

function updateSculptor(puzzle, result = evaluateSculptedDepth(puzzle, Number(ui.sculpt.value), spatialIndex)) {
  setOutput(ui.sculptValue, `${result.extraDepthMm > 0 ? '+' : ''}${result.extraDepthMm} mm`);
  ui.sculptRisk.textContent = `Synthetic outcome curve · ${RISK_LABELS[result.riskLevel]||result.riskLevel} · ${result.livedSpeechOrVisionSample}`;
  ui.sculptRisk.dataset.level = result.riskLevel;
  ui.sculptEor.textContent = `${result.eorPct}%`;
  ui.sculptDay7.textContent = `${result.transientProbPct}% synthetic transient-deficit estimate`;
  ui.sculptMonth6.textContent = `${result.permanentProbPct}% synthetic persistent-deficit estimate`;
  const view = viewport?.setSculptDepthMm(result.extraDepthMm);
  const outcomeBoundary = result.threatenedTracts.length
    ? `Authored risk boundary · ${result.threatenedTracts.map((t) => `${t.tractId} ${t.status}`).join(', ')}`
    : 'Authored risk curve remains below its boundary';
  const nearby = view?.threatenedTracts ?? [];
  const radius = Number(view?.cavityRadiusMm) || 0;
  const proximity = nearby.length
    ? nearby.map((t) => describeProximity(t, radius)).join(', ')
    : 'no loaded bundle within the rendered cavity margin';
  ui.sculptThreatened.textContent = `${outcomeBoundary}. Schematic sphere against group-atlas HCP1065 streamlines · ${proximity}.`;
}

function renderBenchmark() {
  const summary = summarizeBenchmark(state);
  ui.benchmarkMean.textContent = `Normalized score ${summary.meanNormalizedScore.toFixed(2)} across ${summary.completedCount} decisions. Exact oracle 1.00 · supplied Bayesian information-gain teaching benchmark 0.76 · atlas-only baseline 0.00.`;
  setOutput(ui.benchYou, summary.meanNormalizedScore.toFixed(2));
  setMeter(ui.benchYouBar, summary.meanNormalizedScore);
  ui.benchRows.replaceChildren();
  for (const row of summary.perPuzzle) {
    const item = document.createElement('li');
    const number = document.createElement('span');
    const verdict = document.createElement('span');
    const score = document.createElement('output');
    number.textContent = `Puzzle ${row.puzzleNumber}`;
    verdict.textContent = row.answered ? (row.isOptimal ? 'Exact-oracle choice' : 'Other choice') : 'Not answered';
    setOutput(score, row.answered ? row.normalizedScore.toFixed(2) : '—');
    item.append(number, verdict, score);
    ui.benchRows.append(item);
  }
  ui.announce.textContent = `Blind benchmark complete. Normalized score ${summary.meanNormalizedScore.toFixed(2)}.`;
}

function render(event = null) {
  const puzzle = SURGICAL_PUZZLES[state.puzzleIndex];
  const isPrompt = state.phase === 'prompt';
  const isReveal = state.phase === 'revealed' && state.mode !== 'benchmark';
  const isSummary = state.phase === 'summary' && state.mode === 'benchmark';
  document.body.dataset.phase = state.phase;
  document.body.dataset.mode = state.mode;
  ui.prompt.hidden = !isPrompt;
  ui.reveal.hidden = !isReveal;
  ui.benchmark.hidden = !isSummary;
  ui.legend.hidden = !isReveal;
  ui.switcher.hidden = state.mode === 'benchmark';
  ui.mode.setAttribute('aria-pressed', String(state.mode === 'benchmark'));
  ui.mode.textContent = state.mode === 'benchmark' ? 'Practice mode' : '6-Puzzle Benchmark';
  ui.level.disabled = state.mode === 'benchmark' && Object.keys(state.results).length > 0;
  document.querySelectorAll('#puzzleSwitch [data-puzzle]').forEach((button) => {
    const active = Number(button.dataset.puzzle) === puzzle.number;
    button.setAttribute('aria-pressed', String(active));
    button.toggleAttribute('data-done', Boolean(state.results[Number(button.dataset.puzzle)]));
  });
  ui.next.textContent = Object.keys(state.results).length === 6 ? 'Review puzzles' : 'Next puzzle →';
  if (isPrompt) renderPrompt(puzzle); else promptKey = null;
  if (isReveal) renderReveal(puzzle);
  if (isSummary) renderBenchmark();
  if (event?.blind && !event.complete) ui.announce.textContent = `Puzzle recorded. Next is puzzle ${puzzle.number}.`;
  if (event?.type === 'PUZZLE_SELECTED') ui.title.focus({ preventScroll: true });
}

function choose(choiceId) {
  if (!viewport || !spatialIndex) {
    ui.announce.textContent = 'The 3D atlas is still loading. Choices will unlock when it is ready.';
    return { ok: false, reason: 'viewport_not_ready' };
  }
  const event = transition({ type: 'CHOOSE', choiceId });
  if (event.ok && event.blind && !event.complete) ui.title.focus({ preventScroll: true });
  if (event.ok && !event.blind) ui.revealTitle.focus({ preventScroll: true });
  return event;
}

function startBenchmark() {
  const trainingLevel = ui.level.value || 'unprovided';
  state = createDrillsState({ mode: 'benchmark', trainingLevel, seed: state.seed, puzzleIndex: 0 });
  render();
  ui.title.focus({ preventScroll: true });
}

function usePracticeMode() {
  state = createDrillsState({ mode: 'practice', trainingLevel: state.trainingLevel, seed: state.seed, puzzleIndex: 0 });
  render();
  ui.title.focus({ preventScroll: true });
}

function challengeUrl() {
  const canonical = document.querySelector('link[rel="canonical"]')?.href || 'https://hodosatlas.com/labs/drills';
  return encodeChallengeUrl(canonical, {
    puzzleNumber: SURGICAL_PUZZLES[state.puzzleIndex].number,
    seed: state.seed,
    mode: 'conference',
  });
}

function openQr() {
  qrUrl = challengeUrl();
  ui.qrHost.innerHTML = renderQrSvgMarkup(qrUrl, { label: `Puzzle ${state.puzzleIndex + 1} tumor board challenge QR` });
  ui.qrUrl.textContent = qrUrl;
  ui.qrCopyStatus.textContent = '';
  ui.dialog.showModal();
}

async function copyQrLink() {
  try {
    await navigator.clipboard.writeText(qrUrl);
  } catch {
    const input = document.createElement('input');
    input.className = 'sr-only';
    input.value = qrUrl;
    input.readOnly = true;
    document.body.append(input);
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    if (!copied) {
      ui.qrCopyStatus.textContent = 'Copy is unavailable here. Select the link above to copy it.';
      return;
    }
  }
  ui.qrCopyStatus.textContent = 'Challenge link copied.';
}

function loopbackHost() {
  return ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(location.hostname);
}

if (loopbackHost()) {
  window.__drillsTest = {
    ready: false,
    state: () => ({ ...state, puzzleNumber: state.puzzleIndex + 1 }),
    choose,
    sculpt: (mm) => {
      ui.sculpt.value = String(mm);
      const result = drillsTransition(state, { type: 'SET_SCULPT', mm }, spatialIndex);
      if (result.event.ok) {
        state = result.state;
        updateSculptor(SURGICAL_PUZZLES[state.puzzleIndex], result.event.sculpt);
      }
      return state;
    },
    openQr,
    startBenchmark,
    viewportDebug: () => {
      const debug = viewport?.getDebugState() ?? { ready: false };
      return { ...debug, visiblePatientTracts: debug.patientVisible ? debug.tractIds : [] };
    },
  };
}

ui.switcher.addEventListener('click', (event) => {
  const button = event.target.closest('[data-puzzle]');
  if (button) transition({ type: 'SELECT_PUZZLE', index: Number(button.dataset.puzzle) - 1 });
});
ui.mode.addEventListener('click', () => state.mode === 'benchmark' ? usePracticeMode() : startBenchmark());
ui.level.addEventListener('change', () => {
  if (state.mode === 'benchmark' && Object.keys(state.results).length === 0) {
    state = { ...state, trainingLevel: ui.level.value || 'unprovided' };
  }
});
ui.next.addEventListener('click', () => {
  if (Object.keys(state.results).length === 6) transition({ type: 'SELECT_PUZZLE', index: 0 });
  else transition({ type: 'NEXT' });
});
ui.sculpt.addEventListener('input', () => {
  const puzzle = SURGICAL_PUZZLES[state.puzzleIndex];
  const result = drillsTransition(state, { type: 'SET_SCULPT', mm: Number(ui.sculpt.value) }, spatialIndex);
  if (result.event.ok) {
    state = result.state;
    updateSculptor(puzzle, result.event.sculpt);
  }
});
ui.qrOpen.addEventListener('click', openQr);
ui.qrClose.addEventListener('click', () => ui.dialog.close());
ui.dialog.addEventListener('close', () => ui.qrOpen.focus());
ui.dialog.addEventListener('click', (event) => { if (event.target === ui.dialog) ui.dialog.close(); });
ui.qrCopy.addEventListener('click', copyQrLink);
ui.restart.addEventListener('click', startBenchmark);
ui.export.addEventListener('click', () => {
  const text = summarizeBenchmark(state).exportableJsonText;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'hodos-bench.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
ui.reset.addEventListener('click', () => viewport?.resetCamera());
ui.retry.addEventListener('click', mountViewport);
window.addEventListener('keydown', (event) => {
  if (!viewport || !spatialIndex || ui.dialog.open || state.phase !== 'prompt' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || !/^[1-4]$/.test(event.key)) return;
  const target = event.target;
  const inChoice = target.closest?.('#choiceList');
  if (!inChoice && target.closest?.('button,input,select,textarea,[contenteditable="true"]')) return;
  const id = state.choiceOrder[Number(event.key) - 1];
  if (id) { event.preventDefault(); choose(id); }
});

function mountViewport() {
  const attempt = ++mountAttempt;
  ui.retry.hidden = true;
  ui.status.hidden = false;
  ui.statusText.textContent = 'Loading HCP S1200 cortex and HCP1065 tractography…';
  if (viewport) viewport.dispose();
  return mountDrillsViewport(byId('drillsCanvas'), {
    onError(error) {
      if (attempt !== mountAttempt) return;
      ui.statusText.textContent = `The 3D reference scene could not load. ${error.message}`;
      ui.retry.hidden = false;
    },
  }).then((controller) => {
    if (attempt !== mountAttempt) { controller.dispose(); return; }
    viewport = controller;
    const data = viewport.getTractData();
    const ids = new Set(SURGICAL_PUZZLES.flatMap((p) => [...p.keyTracts, p.sculptor.tractId]));
    spatialIndex = buildTractSpatialIndex(data.tractsJson, data.tractsBinBuffer, ids);
    ui.status.hidden = true;
    render();
    if (loopbackHost()) window.__drillsTest.ready = true;
  }).catch((error) => {
    if (attempt !== mountAttempt) return;
    ui.statusText.textContent = `The 3D reference scene could not load. ${error.message}`;
    ui.retry.hidden = false;
  });
}

render();
mountViewport();
