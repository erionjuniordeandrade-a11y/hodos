// Hodos Awake Craniotomy & Direct Electrical Stimulation (DES) Mapping Simulator.
// Thin orchestrator connecting the explicit FSM (sim_fsm.js), HCP1065 spatial index,
// 3D surgical viewport, and modular stage UI controllers.

import { buildTractSpatialIndex } from './sim/sim_spatial.js';
import { createInitialState, simTransition, exportSessionLog } from './sim/sim_fsm.js';
import { SCENARIOS, getScenarioById } from './sim/sim_scenarios.js';
import { DULIP_TASKS, createSimAudio } from './sim/sim_dulip.js';
import { mountSurgicalViewport } from './sim/sim_viewport.js';
import { BATTERY_TASK_COSTS, createPreopController } from './sim/sim_ui_preop.js';
import { createConsoleController } from './sim/sim_ui_console.js';
import { createPatientController } from './sim/sim_ui_patient.js';
import { createDebriefController } from './sim/sim_ui_debrief.js';
import { createEventHandlers } from './sim/sim_ui_events.js';

const $ = (id) => document.getElementById(id);

const body = document.body;
const simViewportEl = $('simViewport');
const simViewportStatus = $('simViewportStatus');
const simViewportStatusText = $('simViewportStatusText');
const simRetryBtn = $('simRetryBtn');
const simAnnounce = $('simAnnounce');

const params = new URLSearchParams(location.search);
const initialScenario = getScenarioById(params.get('case')) || SCENARIOS[0];
const initialMode = params.get('mode') === 'practice' ? 'practice' : 'graded';
const initialSeed = Number.isFinite(Number(params.get('seed'))) && params.get('seed')
  ? Number(params.get('seed'))
  : 1337;

let state = createInitialState(initialScenario, {
  seed: initialSeed,
  mode: initialMode,
  selectedTaskIds: [],
  batteryTaskCosts: BATTERY_TASK_COSTS,
});

let spatialIndex = null;
let viewport = null;
let viewportReady = false;
let activeHoldStartMs = null;
let lastTickMs = performance.now();
let tickAccumSec = 0;
let rafHandle = 0;

const simAudio = createSimAudio({ muted: true, speechEnabled: false });

function formatClock(sec) {
  const clamped = Math.max(0, Math.floor(Number(sec) || 0));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

function formatCoords(pt) {
  if (!Array.isArray(pt) || pt.length < 3) return 'MNI —';
  return `MNI (${pt[0].toFixed(1)}, ${pt[1].toFixed(1)}, ${pt[2].toFixed(1)}) mm`;
}

function announce(text) {
  if (simAnnounce) simAnnounce.textContent = text;
}

function getEffectiveSurface(hitInfo) {
  if (hitInfo?.surface === 'subcortical') return 'subcortical';
  if (hitInfo?.surface === 'tumor' && state.stage === 'SUBCORTICAL_RESECTION') return 'subcortical';
  return state.stage === 'SUBCORTICAL_RESECTION' ? 'subcortical' : 'cortical';
}

const preopUi = createPreopController({
  scenarios: SCENARIOS,
  formatClock,
  onStartMapping: (taskIds, taskCosts) => dispatch({ type: 'SELECT_BATTERY', taskIds, taskCosts }),
});

const consoleUi = createConsoleController({
  dispatch: (action) => dispatch(action),
  formatClock,
  onScenarioChange: (scenarioId) => loadCase(scenarioId),
});

const patientUi = createPatientController({
  dispatch: (action) => dispatch(action),
  simAudio,
  formatClock,
  formatCoords,
  onSuggestTagLabel: (label) => consoleUi.setSuggestedTagLabel(label),
  seed: initialSeed,
});

const debriefUi = createDebriefController({
  getState: () => state,
  getViewport: () => viewport,
  onRetryCase: () => loadCase(state.scenario.id, { mode: state.mode, seed: state.seed }),
  onNextCase: () => {
    const idx = SCENARIOS.findIndex((s) => s.id === state.scenario.id);
    const next = SCENARIOS[(idx + 1) % SCENARIOS.length];
    loadCase(next.id, { mode: state.mode, seed: state.seed });
  },
  announce,
});

const { handleRejectedEvent, handleAcceptedEvent } = createEventHandlers({
  preopUi,
  consoleUi,
  patientUi,
  debriefUi,
  simAudio,
  getViewport: () => viewport,
  announce,
});

function renderAll() {
  body.dataset.stage = state.stage;
  body.dataset.simState = state.simState;
  body.dataset.mode = state.mode;
  body.dataset.tool = state.tool;

  consoleUi.render(state);
  preopUi.render(state);
  patientUi.render(state);
  debriefUi.render(state);
}

function dispatch(action) {
  const prevState = state;
  const { state: nextState, event } = simTransition(prevState, action, spatialIndex);
  state = nextState;
  if (!event.ok) handleRejectedEvent(event);
  else handleAcceptedEvent(prevState, nextState, event);
  renderAll();
  return { state, event };
}

function loadCase(scenarioId, { mode = state.mode, seed = initialSeed } = {}) {
  const sc = getScenarioById(scenarioId);
  if (!sc) return;

  debriefUi.reset();
  state = createInitialState(sc, {
    seed,
    mode,
    selectedTaskIds: [],
    batteryTaskCosts: BATTERY_TASK_COSTS,
  });
  preopUi.reset(sc);
  patientUi.reset(seed);
  consoleUi.hideAlert();
  consoleUi.resetEcog();

  if (viewport) {
    viewport.setReplayFrame(null);
    viewport.setBrainShift([0, 0, 0]);
    viewport.setDebriefReveal(false);
    viewport.loadScenario(sc);
    viewport.setTool(state.tool);
    viewport.setAmplitudeMa(state.stimulator.amplitudeMa);
    viewport.setXrayVisible(false);
    viewport.updateResectedVoxels([]);
    viewport.syncTags([]);
    viewport.setStimVisualState('IDLE');
  }
  renderAll();
  announce(`Loaded case: ${sc.title}.`);
}

async function initViewport() {
  simViewportStatus.hidden = false;
  simRetryBtn.hidden = true;
  simViewportStatusText.textContent = 'Loading HCP S1200 cortex and HCP1065 tractography…';

  try {
    viewport = await mountSurgicalViewport(simViewportEl, {
      assetBaseUrl: './atlas/',
      onSurfaceHover(hitInfo) {
        if (!hitInfo) {
          consoleUi.setHoverReadout('Hover cortex or cavity to inspect');
          return;
        }
        let extra = '';
        if (state.mode === 'practice' && spatialIndex) {
          const nearest = spatialIndex.queryAllDistances(hitInfo.point3, 12)[0];
          if (nearest) extra = ` · Nearest: ${nearest.tractId} (${nearest.minDistanceMm.toFixed(1)} mm)`;
        }
        const siteLabel = hitInfo.gyrusId ? ` · ${hitInfo.gyrusId}` : '';
        consoleUi.setHoverReadout(`${hitInfo.surface}${siteLabel} · ${formatCoords(hitInfo.point3)}${extra}`);
      },
      onStimHoldStart(hitInfo) {
        if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') return;
        activeHoldStartMs = performance.now();
        const mode = consoleUi.getDeliveryMode();
        dispatch({
          type: 'START_STIMULATION',
          point3: hitInfo.point3,
          durationSec: mode === 'hold' ? 0.5 : consoleUi.getPresetDuration(),
          surface: getEffectiveSurface(hitInfo),
          gyrusId: hitInfo.gyrusId || null,
        });
        if (mode === 'hold') consoleUi.setHoldTimer(true, 0);
      },
      onStimHoldEnd(hitInfo) {
        consoleUi.setHoldTimer(false);
        activeHoldStartMs = null;
        if (state.simState !== 'STIMULATING') return;
        const rawDur = Number(hitInfo?.durationSec);
        const presetDur = consoleUi.getPresetDuration();
        const effectiveDur = consoleUi.getDeliveryMode() === 'click' && (!Number.isFinite(rawDur) || rawDur <= 0.45)
          ? presetDur
          : Math.max(0.5, Number.isFinite(rawDur) ? rawDur : presetDur);
        dispatch({ type: 'COMPLETE_STIMULATION', durationSec: effectiveDur });
      },
      onResectStep(hitInfo) {
        if (state.stage !== 'SUBCORTICAL_RESECTION' && state.stage !== 'CORTICAL_MAPPING') return;
        dispatch({ type: 'RESECT_VOXELS', point3: hitInfo.point3, radiusMm: 5 });
      },
      onSurfaceClick(hitInfo) {
        if (state.tool !== 'tag') return;
        if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') return;
        dispatch({
          type: 'PLACE_TAG',
          point3: hitInfo.point3,
          label: consoleUi.getCurrentTagLabel(),
          classifiedDeficit: patientUi.getLastClassifiedId() || undefined,
        });
      },
      onTagClick(tag) {
        consoleUi.showAlert(`Tag #${tag.number}: ${tag.label}${tag.confirmed ? ' (Confirmed 2/3)' : ''}`, 'info', 3000);
      },
      onReady({ tractsJson, tractsBinBuffer, controller }) {
        viewport = controller;
        spatialIndex = buildTractSpatialIndex(tractsJson, tractsBinBuffer);
        viewportReady = true;
        viewport.loadScenario(state.scenario);
        viewport.setTool(state.tool);
        viewport.setAmplitudeMa(state.stimulator.amplitudeMa);
        viewport.setXrayVisible(state.xrayVisible);
        viewport.setBrainShift(state.brainShift?.vectorMm || [0, 0, 0]);
        simViewportStatus.hidden = true;
        renderAll();
      },
      onError(err) {
        console.error('Awake simulator viewport error:', err);
        simViewportStatus.hidden = false;
        simViewportStatusText.textContent = '3D surgical viewport failed to initialize. Verify WebGL support and retry.';
        simRetryBtn.hidden = false;
      },
    });
  } catch (err) {
    console.error('Awake simulator viewport mount error:', err);
    simViewportStatus.hidden = false;
    simViewportStatusText.textContent = '3D surgical viewport could not load. Retry or check WebGL availability.';
    simRetryBtn.hidden = false;
  }
}

function startAnimationLoop() {
  lastTickMs = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, Math.max(0.004, (now - lastTickMs) / 1000));
    lastTickMs = now;
    consoleUi.renderEcogFrame(state, dt);

    if (activeHoldStartMs != null && state.simState === 'STIMULATING' && consoleUi.getDeliveryMode() === 'hold') {
      consoleUi.setHoldTimer(true, (now - activeHoldStartMs) / 1000);
    }

    if (state.stage === 'CORTICAL_MAPPING' || state.stage === 'SUBCORTICAL_RESECTION') {
      patientUi.tickPacing(dt);
      tickAccumSec += dt;
      if (tickAccumSec >= 1.0) {
        const wholeSec = Math.floor(tickAccumSec);
        tickAccumSec -= wholeSec;
        dispatch({ type: 'TICK_TIME', deltaSec: wholeSec });
      }
    }
    rafHandle = requestAnimationFrame(frame);
  }
  rafHandle = requestAnimationFrame(frame);
}

simRetryBtn.addEventListener('click', () => {
  viewport?.dispose();
  viewport = null;
  viewportReady = false;
  initViewport();
});

window.__awakeSimTest = {
  get ready() { return Boolean(viewportReady && spatialIndex); },
  get t1Ready() { return preopUi.isT1Ready(); },
  get scenarioId() { return state.scenario.id; },
  get mode() { return state.mode; },
  get stage() { return state.stage; },
  get simState() { return state.simState; },
  getState: () => state,
  getScenario: () => state.scenario,
  getScenarios: () => SCENARIOS,
  getTasks: () => DULIP_TASKS,
  getFeed: () => patientUi.getFeed(),
  dispatch: (action) => dispatch(action),
  classifyDeficit: (id) => dispatch({ type: 'CLASSIFY_RESPONSE', classifiedDeficit: id }),
  lockThreshold: (ma) => dispatch({ type: 'LOCK_THRESHOLD', amplitudeMa: ma }),
  getReplayFrames: () => debriefUi.getReplayFrames(),
  scrubReplay: (index) => debriefUi.scrubReplay(index),
  clickWorldPoint: (point3, opts) => (viewport ? viewport.simulateClickAtWorldPoint(point3, opts) : null),
  simulateClickAtWorldPoint: (point3, opts) => (viewport ? viewport.simulateClickAtWorldPoint(point3, opts) : null),
  getViewportDebug: () => viewport?.getDebugState() ?? null,
  getSpatialIndexStats: () => ({
    ready: Boolean(spatialIndex),
    bundleCount: spatialIndex?.bundleCount ?? 0,
    buildMs: spatialIndex?.buildMs ?? 0,
  }),
  getExportLog: () => exportSessionLog(state),
  loadScenario: (scenarioId, opts) => { loadCase(scenarioId, opts); return state; },
};

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafHandle);
  debriefUi.stopReplayPlayback();
  consoleUi.destroy();
  simAudio.dispose();
  viewport?.dispose();
});

patientUi.renderFeed();
renderAll();
startAnimationLoop();
preopUi.initT1(state.scenario);
initViewport();
