import { appendEvidence, renderReviewRows } from './drills/drills_review.js';
import { mountDrillsViewport } from './drills/drills_viewport.js';
import { SURGICAL_PUZZLES } from './drills/drills_data.js';
import {
  createDrillsState, drillsTransition, orderedChoices, evaluateSculptedDepth,
  summarizeBenchmark, encodeChallengeUrl, decodeChallengeSearch,
} from './drills/drills_engine.js';
import { renderQrSvgMarkup } from './drills/drills_qr.js';
import { puzzleCountdown } from './drills/drills_timer.js';
import { DULIP_TASKS } from './sim/sim_dulip.js';
const TASK_LABELS = new Map(DULIP_TASKS.map((t) => [t.id, t.shortName || t.name]));

const byId = (id) => document.getElementById(id);
const ui = {
  prompt: byId('promptPanel'), reveal: byId('revealPanel'), benchmark: byId('benchmarkPanel'),
  switcher: byId('puzzleSwitch'), mode: byId('benchmarkModeBtn'), level: byId('trainingLevelSelect'),
  title: byId('promptTitle'), kicker: byId('promptKicker'), timer: byId('promptTimer'), stem: byId('promptStem'),
  task: byId('promptTask'), ecog: byId('promptEcog'), utterance: byId('promptUtterance'),
  choices: byId('choiceList'), ask: byId('promptAsk'), stageTitle: byId('drillsStageTitle'),
  ecogChip: byId('drillsEcogChip'), legend: byId('drillsLegend'), status: byId('drillsViewStatus'),
  statusText: byId('drillsViewStatusText'), retry: byId('drillsRetryBtn'), reset: byId('drillsResetView'),
  revealTitle: byId('revealTitle'), verdict: byId('revealVerdict'), shift: byId('revealShift'),
  reason: byId('choiceReason'),
  tractLink: byId('tractLink'), evidence: byId('studyEvidence'), geometry: byId('geometryPanel'),
  sculpt: byId('sculptDepthRange'), sculptValue: byId('sculptDepthValue'),
  sculptRisk: byId('sculptRisk'), sculptThreatened: byId('sculptThreatened'), takeaway: byId('takeaway'),
  next: byId('nextPuzzleBtn'), benchmarkMean: byId('benchmarkMean'),
  benchRows: byId('benchmarkRows'), export: byId('exportBenchmarkBtn'),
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
let qrUrl = '';
let mountAttempt = 0;

function transition(action) {
  const result = drillsTransition(state, action);
  if (!result.event.ok) {
    ui.announce.textContent = `Action unavailable: ${result.event.reason.replaceAll('_', ' ')}.`;
    return result.event;
  }
  state = result.state;
  render(result.event);
  return result.event;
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
    button.disabled = !viewport;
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
let promptStartedAt = null;
let promptExpiredAnnounced = false;
function tickTimer() {
  if (!ui.timer || promptKey === null || state.phase !== 'prompt') return;
  if (promptStartedAt === null) {
    // Wait for a readable question, even when the atlas finishes loading off screen.
    const stem = ui.stem.getBoundingClientRect();
    const drawer = byId('drillsDrawer').getBoundingClientRect();
    const top = Math.max(0, drawer.top);
    // On phones the drawer uses display:contents and has no clipping box.
    const bottom = drawer.height ? Math.min(innerHeight, drawer.bottom) : innerHeight;
    const visible = Math.min(stem.bottom, bottom) - Math.max(stem.top, top);
    if (document.hidden || ui.dialog.open || !stem.height || visible < Math.min(stem.height * 0.9, innerHeight / 2)) return;
    promptStartedAt = performance.now();
    ui.timer.dataset.running = 'true';
  }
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
  const ready = Boolean(viewport);
  const key = `${state.mode}:${state.puzzleIndex}`;
  if (!ready || key !== promptKey) {
    promptKey = ready ? key : null;
    promptStartedAt = null;
    promptExpiredAnnounced = false;
    ui.timer.textContent = '1:30';
    ui.timer.dataset.over = 'false';
    ui.timer.dataset.running = 'false';
  }
  ui.kicker.textContent = `${state.mode === 'benchmark' ? 'Hodos-Bench · blind' : '90-Second Puzzle'} · ${puzzle.number} of 6`;
  ui.title.textContent = state.mode === 'benchmark' ? puzzle.corridor : puzzle.title;
  ui.stem.textContent = puzzle.clinicalPrompt;
  ui.task.textContent = TASK_LABELS.get(puzzle.activeTask) ?? puzzle.activeTask;
  ui.ecog.textContent = puzzle.ecogState === 'AFTERDISCHARGE' ? 'Afterdischarge' : 'No afterdischarge';
  ui.utterance.textContent = `Fictional patient · “${puzzle.patientUtterance}”`;
  ui.ask.textContent = state.mode === 'benchmark'
    ? 'Choose a response. Review follows all six decisions.'
    : 'Choose your next move or press 1–4.';
  renderChoices(puzzle);
  ui.stageTitle.textContent = puzzle.corridor;
  ui.ecogChip.hidden = puzzle.ecogState !== 'AFTERDISCHARGE';
  ui.ecogChip.textContent = puzzle.ecogState === 'AFTERDISCHARGE' ? 'ECoG · AFTERDISCHARGE' : '';
  ui.ecogChip.dataset.state = puzzle.ecogState;
  if (viewport) viewport.loadPuzzle(puzzle);
}

function renderReveal(puzzle) {
  const evaluation = state.evaluation;
  const choice = evaluation.choice;
  const best = evaluation.preferredChoice;
  ui.revealTitle.textContent = `Puzzle ${puzzle.number} · ${choice.isOptimal ? 'You chose the preferred response' : 'Reconsider this choice'}`;
  ui.verdict.textContent = `Your choice · ${choice.label}`;
  ui.takeaway.textContent = choice.isOptimal ? best.detail : `Preferred response · ${best.label}. ${best.detail}`;
  ui.reason.textContent = choice.teachingTakeaway;
  ui.tractLink.href = `/tracts/${puzzle.tractPage}`;
  ui.tractLink.textContent = `Explore ${puzzle.tractPage.toUpperCase()} anatomy ↗`;
  ui.evidence.replaceChildren();
  appendEvidence(ui.evidence, puzzle, true);
  ui.shift.textContent = 'HCP1065 group atlas with a fictional cavity and probe.';
  ui.sculpt.value = String(state.sculptDepthMm);
  if (viewport) viewport.setRevealed(true);
  updateSculptor(puzzle);
  ui.legend.hidden = false;
}

function updateSculptor(puzzle, result = evaluateSculptedDepth(puzzle, Number(ui.sculpt.value))) {
  const size = result.extraDepthMm > 0 ? 'Larger' : result.extraDepthMm < 0 ? 'Smaller' : 'Initial';
  setOutput(ui.sculptValue, size);
  ui.sculpt.setAttribute('aria-valuetext', size);
  const {intersections} = viewport.setSculptDepthMm(result.extraDepthMm);
  ui.sculptRisk.textContent = intersections.length ? 'Atlas bundles overlapping the sphere' : 'No overlap with the displayed bundles';
  ui.sculptThreatened.textContent = intersections.map(t => t.tractId).join(' · ');
}

function renderBenchmark() {
  const summary = summarizeBenchmark(state);
  byId('reviewKicker').textContent = state.mode === 'benchmark' ? 'Blind benchmark' : 'Practice review';
  ui.benchmarkMean.textContent = 'Fictional cases · Compare each choice with the teaching response and the published findings.';
  renderReviewRows(ui.benchRows, summary, state.seed);
  ui.announce.textContent = ui.benchmarkMean.textContent;
}

function focusPanel(title) {
  title.focus({ preventScroll: true });
  if (matchMedia('(max-width: 860px)').matches) {
    title.closest('.drills-question, .drills-panel').scrollIntoView({ block: 'start' });
  } else {
    byId('drillsDrawer').scrollTop = 0;
  }
}

function render(event = null) {
  const puzzle = SURGICAL_PUZZLES[state.puzzleIndex];
  const isPrompt = state.phase === 'prompt';
  const isReveal = state.phase === 'revealed' && state.mode !== 'benchmark';
  const isSummary = state.phase === 'summary';
  document.body.dataset.phase = state.phase;
  document.body.dataset.mode = state.mode;
  ui.prompt.hidden = !isPrompt;
  ui.reveal.hidden = !isReveal;
  ui.geometry.hidden = !isReveal;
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
  if (isPrompt) renderPrompt(puzzle);
  else {
    promptKey = null;
    ui.timer.dataset.running = 'false';
  }
  if (isReveal) renderReveal(puzzle);
  if (isSummary) {
    renderBenchmark();
    focusPanel(byId('benchmarkTitle'));
  }
  if (event?.blind && !event.complete) ui.announce.textContent = `Puzzle recorded. Next is puzzle ${puzzle.number}.`;
  if (event?.type === 'PUZZLE_SELECTED') focusPanel(ui.title);
}

function choose(choiceId) {
  if (!viewport) {
    ui.announce.textContent = 'The 3D atlas is still loading. Choices will unlock when it is ready.';
    return { ok: false, reason: 'viewport_not_ready' };
  }
  const event = transition({ type: 'CHOOSE', choiceId });
  if (event.ok && event.blind && !event.complete) focusPanel(ui.title);
  if (event.ok && !event.blind) focusPanel(ui.revealTitle);
  return event;
}

function startBenchmark() {
  const trainingLevel = ui.level.value || 'unprovided';
  state = createDrillsState({ mode: 'benchmark', trainingLevel, seed: state.seed, puzzleIndex: 0 });
  render();
  focusPanel(ui.title);
}

function usePracticeMode() {
  state = createDrillsState({ mode: 'practice', trainingLevel: state.trainingLevel, seed: state.seed, puzzleIndex: 0 });
  render();
  focusPanel(ui.title);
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
      const result = drillsTransition(state, { type: 'SET_SCULPT', mm });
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
      return { ...debug, visibleAtlasTracts: debug.atlasVisible ? debug.tractIds : [] };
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
  transition({ type: 'NEXT' });
});
ui.sculpt.addEventListener('input', () => {
  const puzzle = SURGICAL_PUZZLES[state.puzzleIndex];
  const result = drillsTransition(state, { type: 'SET_SCULPT', mm: Number(ui.sculpt.value) });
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
ui.restart.addEventListener('click', () => state.mode === 'benchmark' ? startBenchmark() : usePracticeMode());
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
  if (!viewport || ui.dialog.open || state.phase !== 'prompt' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || !/^[1-4]$/.test(event.key)) return;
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
