// Hodos Awake Craniotomy & Direct Electrical Stimulation (DES) Mapping Simulator.
// Thin orchestrator connecting the explicit FSM (sim_fsm.js), HCP1065 spatial index,
// 3D surgical viewport, and modular stage UI controllers.

import { buildTractSpatialIndex } from './sim/sim_spatial.js';
import { dist3 } from './sim/sim_neurophys_core.js';
import { createInitialState, simTransition, exportSessionLog } from './sim/sim_fsm.js';
import { SCENARIOS, getScenarioById } from './sim/sim_scenarios.js';
import { applyCaseVariant } from './sim/sim_case_variants.js';
import { DULIP_TASKS, createSimAudio } from './sim/sim_dulip.js';
import { mountSurgicalViewport } from './sim/sim_viewport.js';
import { BATTERY_TASK_COSTS, createPreopController } from './sim/sim_ui_preop.js';
import { createConsoleController } from './sim/sim_ui_console.js';
import { createPatientController } from './sim/sim_ui_patient.js';
import { createDebriefController } from './sim/sim_ui_debrief.js';
import { createTutorialController } from './sim/sim_ui_tutorial.js';
import { createRehearsalController } from './sim/sim_ui_rehearsal.js';
import { createEventHandlers } from './sim/sim_ui_events.js';

const $ = (id) => document.getElementById(id);

const body = document.body;
const simViewportEl = $('simViewport');
const simViewportStatus = $('simViewportStatus');
const simViewportStatusText = $('simViewportStatusText');
const simRetryBtn = $('simRetryBtn');
const simAnnounce = $('simAnnounce');

const params = new URLSearchParams(location.search);
const initialScenario = applyCaseVariant(getScenarioById(params.get('case')) || SCENARIOS[0], params.get('variant'));
const startInOr = params.get('rehearsal') === '1';
const initialMode = params.get('mode') === 'practice' || (startInOr && !params.has('mode'))
  ? 'practice' : 'graded';
const explicitSeed = params.get('seed') && Number.isFinite(Number(params.get('seed')))
  ? Number(params.get('seed'))
  : undefined;

let state = createInitialState(initialScenario, {
  ...(explicitSeed !== undefined ? { seed: explicitSeed } : {}),
  mode: initialMode,
  selectedTaskIds: [],
  batteryTaskCosts: BATTERY_TASK_COSTS,
});

let spatialIndex = null;
let viewport = null;
let viewportReady = false;
let activeDelivery = null;
let programmaticDelivery = null;
let lastTickMs = performance.now();
let tickAccumSec = 0;
let rafHandle = 0;
let tutorialUi = null;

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
  onGuidanceChange: () => tutorialUi?.update(),
  onVariantChange: (variant) => loadCase(state.scenario.id, { variant }),
});

const consoleUi = createConsoleController({
  dispatch: (action) => dispatch(action),
  formatClock,
  onScenarioChange: (scenarioId) => loadCase(scenarioId),
  onResetView: () => viewport?.resetCamera?.(),
  onReview: kind => rehearsalUi.review(kind),
  onGuidanceChange: () => tutorialUi?.update(),
});

const patientUi = createPatientController({
  dispatch: (action) => dispatch(action),
  simAudio,
  formatClock,
  formatCoords,
  onSuggestTagLabel: (label) => consoleUi.setSuggestedTagLabel(label),
  seed: state.seed,
});

const rehearsalUi = createRehearsalController({
  getState: () => state, dispatch, preopUi, consoleUi, formatClock, simAudio,
  isReady: () => viewportReady,
  isGuided: () => tutorialUi?.getTutorialState().status === 'active',
});

function getSessionLog() {
  const log = exportSessionLog(state);
  const rehearsal = rehearsalUi.record();
  return rehearsal ? { ...log, rehearsal } : log;
}

const debriefUi = createDebriefController({
  getSessionLog,
  getState: () => state,
  getViewport: () => viewport,
  onRetryCase: () => loadCase(state.scenario.id, { mode: state.mode, seed: explicitSeed }),
  onNextCase: () => {
    const idx = SCENARIOS.findIndex((s) => s.id === state.scenario.id);
    const next = SCENARIOS[(idx + 1) % SCENARIOS.length];
    loadCase(next.id, { mode: state.mode, seed: explicitSeed });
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

tutorialUi = createTutorialController({
  getControlState(sim) {
    return {
      ...(sim.stage === 'PREOP_BATTERY' ? preopUi.getBatteryDraft() : {}),
      deliveryMode: consoleUi.getDeliveryMode(),
      presetDuration: consoleUi.getPresetDuration(),
      closeConfirmPending: consoleUi.isCloseConfirmPending(),
    };
  },
  onRevealDrawer: () => consoleUi.setDrawerCollapsed(false),
  onStartPractice() {
    const inSurgery = state.stage === 'CORTICAL_MAPPING' || state.stage === 'SUBCORTICAL_RESECTION';
    if (inSurgery && !window.confirm('Start a fresh guided practice case and discard the current mapping session?')) return false;
    loadCase('left-insular-opercular', { mode: 'practice', seed: 1337, variant: 'primary_lgg' });
    return true;
  },
  onHintPoint(point3) {
    viewport?.setTutorialHintPoint?.(point3);
  },
});

function renderAll(event = null) {
  body.dataset.stage = state.stage;
  body.dataset.simState = state.simState;
  body.dataset.mode = state.mode;
  body.dataset.tool = state.tool;

  consoleUi.render(state);
  preopUi.render(state);
  patientUi.render(state);
  debriefUi.render(state);
  tutorialUi.render(state, event);
  rehearsalUi.render(event);
}

function dispatch(action) {
  const prevState = state;
  const { state: nextState, event } = simTransition(prevState, action, spatialIndex);
  state = nextState;
  if (event.type === 'MODE_SWITCH_RESET') tickAccumSec = 0;
  if (prevState.stage !== state.stage) lastTickMs = performance.now();
  if (prevState.hemostasis !== state.hemostasis) viewport?.setHemostasis(state.hemostasis);
  if (activeDelivery && state.simState !== 'STIMULATING') {
    activeDelivery = null;
    consoleUi.setHoldTimer(false);
  }
  if (!event.ok) handleRejectedEvent(event);
  else handleAcceptedEvent(prevState, nextState, event);
  renderAll(event);
  if (event.type === 'BATTERY_SELECTED' && window.matchMedia('(max-width: 860px)').matches
    && !rehearsalUi.paused() && tutorialUi?.getTutorialState().status !== 'active') {
    simViewportEl.parentElement.scrollIntoView({ block: 'start' });
  }
  return { state, event };
}

function loadCase(scenarioId, { mode = state.mode, seed = explicitSeed, variant = state.scenario.variant } = {}) {
  const base = getScenarioById(scenarioId);
  if (!base) return;
  const sc = applyCaseVariant(base, variant);

  if (tutorialUi?.getTutorialState().status === 'active') {
    tutorialUi.exitTutorial({ restoreFocus: false });
  }
  rehearsalUi.reset();
  tickAccumSec = 0;
  debriefUi.reset();
  activeDelivery = null;
  consoleUi.setHoldTimer(false);
  consoleUi.setDrawerCollapsed(false);
  state = createInitialState(sc, {
    ...(seed !== undefined ? { seed } : {}),
    mode,
    selectedTaskIds: [],
    batteryTaskCosts: BATTERY_TASK_COSTS,
  });
  preopUi.reset(sc);
  patientUi.reset(state.seed);
  simAudio.stopStimMonitor();
  consoleUi.hideAlert();
  consoleUi.resetEcog();

  if (viewport) {
    viewport.setReplayFrame(null);
    viewport.setBrainShift([0, 0, 0]);
    viewport.setDebriefReveal(false);
    viewport.setGradedMode?.(state.mode === 'graded');
    viewport.loadScenario(sc);
    viewport.setTool(state.tool);
    viewport.setAmplitudeMa(state.stimulator.amplitudeMa, state.stimulator.pulseWidthUs);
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
      isPaused: rehearsalUi.paused,
      onSurfaceHover(hitInfo) {
        if (!hitInfo) {
          consoleUi.setHoverReadout('Hover cortex or cavity · Ctrl+scroll to zoom · 1–5 tools · I irrigate · R reset');
          return;
        }
        if (hitInfo.surface === 'bleeder') {
          consoleUi.setHoverReadout('Bleeding vessel · Click to apply Bipolar Cautery');
          return;
        }
        const surfaceName = hitInfo.surface === 'tumor' ? 'Lesion' : hitInfo.surface === 'subcortical' ? 'Subcortical bed' : 'Exposed cortex';
        if (state.mode === 'graded') {
          consoleUi.setHoverReadout(`${surfaceName} · ${formatCoords(hitInfo.point3)}`);
          return;
        }
        let extra = '';
        if (spatialIndex) {
          const nearest = spatialIndex.queryAllDistances(hitInfo.point3, 12)[0];
          if (nearest) extra = ` · Nearest: ${nearest.tractId} (${nearest.minDistanceMm.toFixed(1)} mm)`;
        }
        const siteLabel = hitInfo.siteLabel || hitInfo.gyrusLabel || '';
        const siteText = siteLabel && !/^g_-?\d+/.test(siteLabel) ? ` · ${siteLabel}` : '';
        consoleUi.setHoverReadout(`${surfaceName}${siteText} · ${formatCoords(hitInfo.point3)}${extra}`);
      },
      onStimHoldStart(hitInfo) {
        if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') return;
        const mode = consoleUi.getDeliveryMode();
        const durationSec = mode === 'hold' ? 0.5 : consoleUi.getPresetDuration();
        const { event } = dispatch({
          type: 'START_STIMULATION',
          readingIndex: patientUi.getReadingIndex(),
          point3: hitInfo.point3,
          durationSec,
          surface: getEffectiveSurface(hitInfo),
          corticalContact: hitInfo.surface === 'cortical',
          gyrusId: hitInfo.gyrusKey || hitInfo.gyrusId || null,
        });
        if (!event.ok) return;
        activeDelivery = { mode, durationSec, startedAtMs: performance.now(), programmatic: Boolean(programmaticDelivery) };
        if (mode === 'hold') consoleUi.setHoldTimer(true, 0);
      },
      onStimHoldEnd(hitInfo) {
        if (state.simState !== 'STIMULATING' || !activeDelivery
          || activeDelivery.programmatic !== Boolean(programmaticDelivery)) return;
        // Preset delivery continues after pointer-up. Test clicks still complete synchronously.
        if (activeDelivery.mode === 'click' && !programmaticDelivery) return;
        const durationSec = programmaticDelivery?.durationSec ??
          (activeDelivery.mode === 'hold' ? hitInfo?.durationSec : activeDelivery.durationSec);
        dispatch({ type: 'COMPLETE_STIMULATION', durationSec });
      },
      onResectStep(hitInfo) {
        if (state.stage !== 'SUBCORTICAL_RESECTION') {
          dispatch({ type: 'RESECT_VOXELS', point3: hitInfo.point3, radiusMm: 5 });
          return;
        }
        dispatch({ type: 'RESECT_VOXELS', point3: hitInfo.point3, radiusMm: 5 });
      },
      onOutsideWindowClick() {
        if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') return;
        consoleUi.showAlert('Outside the craniotomy. Stimulate inside the exposed window.', 'info', 2500);
      },
      onMissSurfaceClick() {
        if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') return;
        consoleUi.showAlert('Click directly on exposed cortex inside the craniotomy window.', 'info', 2500);
      },
      onSurfaceClick(hitInfo) {
        if (state.tool === 'cautery') {
          if (hitInfo.surface === 'bleeder') dispatch({ type: 'APPLY_HEMOSTASIS', method: 'cautery' });
          else consoleUi.showAlert(state.hemostasis.active ? 'Place the cautery tips on the bleeding site.' : 'No active bleeding.', 'info', 2500);
          return;
        }
        if (state.tool !== 'tag') return;
        if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') return;
        // The guide's pulsing ring extends to 6.5 mm from the sampled site.
        const guidedSite = tutorialUi.getTutorialState().stepId === 'classify_tag' && state.lastStimulation?.classified
          ? tutorialUi.getHintPoint()
          : null;
        const point3 = guidedSite && hitInfo.surface === 'cortical' && dist3(guidedSite, hitInfo.point3) <= 6.5
          ? guidedSite
          : hitInfo.point3;
        dispatch({
          type: 'PLACE_TAG',
          point3,
          label: consoleUi.getCurrentTagLabel(),
          classifiedDeficit: patientUi.getLastClassifiedId() || undefined,
        });
      },
      onTagClick(tag) {
        const showConf = state.mode === 'practice' || state.stage === 'DEBRIEF';
        consoleUi.showAlert(`Tag #${tag.number}: ${tag.label}${showConf && tag.confirmed ? ' (Confirmed 2/3)' : ''}`, 'info', 3000);
      },
      onReady({ tractsJson, tractsBinBuffer, controller }) {
        viewport = controller;
        spatialIndex = buildTractSpatialIndex(tractsJson, tractsBinBuffer);
        viewportReady = true;
        viewport.setGradedMode?.(state.mode === 'graded');
        viewport.loadScenario(state.scenario);
        viewport.updateResectedVoxels(state.resectedVoxelIds);
        viewport.setHemostasis(state.hemostasis);
        viewport.setTool(state.tool);
        viewport.setAmplitudeMa(state.stimulator.amplitudeMa, state.stimulator.pulseWidthUs);
        viewport.setXrayVisible(state.xrayVisible);
        viewport.setBrainShift(state.brainShift?.vectorMm || [0, 0, 0]);
        viewport.setTutorialHintPoint?.(tutorialUi.getHintPoint());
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

document.addEventListener('visibilitychange', () => { lastTickMs = performance.now(); });

function startAnimationLoop() {
  lastTickMs = performance.now();
  function frame(now) {
    // Cap animation steps for the trace and sound. The case clock must
    // count visible time even when WebGL paints fewer than ten frames/s.
    // Bound catch-up after a system sleep and never charge a hidden tab.
    const visibleSec = document.hidden ? 0 : Math.min(5, Math.max(0, (now - lastTickMs) / 1000));
    const dt = Math.min(0.1, Math.max(0.004, visibleSec));
    lastTickMs = Math.max(now, lastTickMs);
    if (activeDelivery && state.simState === 'STIMULATING') {
      const elapsedSec = (now - activeDelivery.startedAtMs) / 1000;
      if (activeDelivery.mode === 'hold') consoleUi.setHoldTimer(true, elapsedSec);
      else if (elapsedSec >= activeDelivery.durationSec) {
        dispatch({ type: 'COMPLETE_STIMULATION', durationSec: activeDelivery.durationSec });
      }
    }

    if (rehearsalUi.paused()) {
      rehearsalUi.frame(dt);
      rafHandle = requestAnimationFrame(frame);
      return;
    }
    consoleUi.renderEcogFrame(state, dt);
    simAudio.tickStimMonitor(dt);

    if (state.stage === 'CORTICAL_MAPPING' || state.stage === 'SUBCORTICAL_RESECTION') {
      patientUi.tickPacing(visibleSec);
      tickAccumSec += visibleSec;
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

const isTestHarnessAllowed =
  location.hostname === '127.0.0.1' ||
  location.hostname === 'localhost' ||
  location.hostname === '::1' ||
  location.hostname === '[::1]';

function clickWorldPointForTest(point3, opts) {
  if (!viewport) return null;
  programmaticDelivery = { durationSec: opts?.durationSec ?? null };
  try { return viewport.simulateClickAtWorldPoint(point3, opts); }
  finally { programmaticDelivery = null; }
}

if (isTestHarnessAllowed) {
  window.__awakeSimTest = {
    get ready() { return Boolean(viewportReady && spatialIndex); },
    get t1Ready() { return preopUi.isT1Ready(); },
    get scenarioId() { return state.scenario.id; },
    get mode() { return state.mode; },
    get stage() { return state.stage; },
    get simState() { return state.simState; },
    startTutorial: tutorialUi.startTutorial,
    getTutorialState: tutorialUi.getTutorialState,
    advanceTutorial: tutorialUi.advanceTutorial,
    exitTutorial: tutorialUi.exitTutorial,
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
    clickWorldPoint: clickWorldPointForTest,
    simulateClickAtWorldPoint: clickWorldPointForTest,
    projectWorldPointToClient: (point3) => viewport?.projectWorldPoint?.(point3) ?? null,
    getViewportDebug: () => viewport?.getDebugState() ?? null,
    getSpatialIndexStats: () => ({
      ready: Boolean(spatialIndex),
      bundleCount: spatialIndex?.bundleCount ?? 0,
      buildMs: spatialIndex?.buildMs ?? 0,
    }),
    getExportLog: getSessionLog,
    loadScenario: (scenarioId, opts) => { loadCase(scenarioId, opts); return state; },
  };
}

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafHandle);
  debriefUi.stopReplayPlayback();
  consoleUi.destroy();
  rehearsalUi.destroy();
  tutorialUi.destroy();
  simAudio.dispose();
  viewport?.dispose();
});

patientUi.renderFeed();
renderAll();
startAnimationLoop();
preopUi.initT1(state.scenario).then(rehearsalUi.refreshMri);
if (startInOr) rehearsalUi.start();
initViewport();
