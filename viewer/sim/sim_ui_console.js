// Mode bar, physiological HUD, cortical threshold calibration, stimulator controls,
// live 4-channel ECoG + continuous MEP monitor, and floating surgical tool palette.

import { CLINICAL_STAGES } from './sim_fsm.js';
import { createEcogStrip, createMepMonitor } from './sim_ecog.js';

const $ = (id) => document.getElementById(id);

export const TAG_LABEL_PRESETS = Object.freeze([
  'Speech Arrest',
  'Semantic Paraphasia',
  'Phonological Paraphasia',
  'Articulatory Slur',
  'Motor / MEP',
  'Neglect Shift',
  'Visual Field Cut',
  'Initiation Arrest',
  'Negative Site',
]);

export function createConsoleController({ dispatch, formatClock, onScenarioChange }) {
  const scenarioSelect = $('scenarioSelect');
  const modeGradedBtn = $('modeGraded');
  const modePracticeBtn = $('modePractice');
  const xrayToggleBtn = $('xrayToggle');
  const xrayLabelEl = $('xrayLabel');
  const stageStrip = $('stageStrip');

  const hudTimer = $('hudTimer');
  const hudTimerDelta = $('hudTimerDelta');
  const hudFatigueVal = $('hudFatigueVal');
  const hudFatigueMeter = $('hudFatigueMeter');
  const hudFatigueBar = $('hudFatigueBar');
  const hudFatigueNote = $('hudFatigueNote');
  const hudIrritabilityVal = $('hudIrritabilityVal');
  const hudIrritabilityMeter = $('hudIrritabilityMeter');
  const hudIrritabilityBar = $('hudIrritabilityBar');
  const hudIrritabilityNote = $('hudIrritabilityNote');
  const hudEorVal = $('hudEorVal');
  const hudEorDetail = $('hudEorDetail');
  const hudBrainShiftVal = $('hudBrainShiftVal');
  const hudBrainShiftNote = $('hudBrainShiftNote');
  const hudTagCount = $('hudTagCount');
  const hudTagConfirmed = $('hudTagConfirmed');
  const hudSimState = $('hudSimState');

  const stimEcogPanel = $('stimEcogPanel');
  const calibrationStrip = $('calibrationStrip');
  const calibrationStatus = $('calibrationStatus');
  const lockThresholdBtn = $('lockThresholdBtn');
  const ecogStatusBadge = $('ecogStatusBadge');
  const ecogBox = $('ecogBox');
  const ecogCanvas = $('ecogCanvas');
  const ecogAdBanner = $('ecogAdBanner');
  const ecogAdTitle = $('ecogAdTitle');
  const ecogAdText = $('ecogAdText');
  const coldIrrigationBtn = $('coldIrrigationBtn');
  const mepBox = $('mepBox');
  const mepStatusVal = $('mepStatusVal');
  const mepCanvas = $('mepCanvas');
  const stimAmplitude = $('stimAmplitude');
  const stimAmplitudeVal = $('stimAmplitudeVal');
  const stimPulseWidth = $('stimPulseWidth');
  const stimModePenfield = $('stimModePenfield');
  const stimModeTaniguchi = $('stimModeTaniguchi');
  const stimModeHint = $('stimModeHint');
  const advanceStageBtn = $('advanceStageBtn');
  const closeCavityBtn = $('closeCavityBtn');

  const viewportCaseLabel = $('viewportCaseLabel');
  const viewportHoverReadout = $('viewportHoverReadout');
  const simAlertBanner = $('simAlertBanner');
  const simToolPalette = $('simToolPalette');
  const toolButtons = [...document.querySelectorAll('.sim-tool-btn[data-tool]')];
  const stimDeliveryControls = $('stimDeliveryControls');
  const deliveryClickBtn = $('deliveryClickBtn');
  const deliveryHoldBtn = $('deliveryHoldBtn');
  const stimDurationSelect = $('stimDurationSelect');
  const stimHoldTimer = $('stimHoldTimer');
  const tagLabelControls = $('tagLabelControls');
  const tagLabelSelect = $('tagLabelSelect');
  const tagLabelCustom = $('tagLabelCustom');
  const quickDebriefBtn = $('quickDebriefBtn');

  if (tagLabelSelect && tagLabelSelect.options.length === 0) {
    for (const label of TAG_LABEL_PRESETS) {
      const opt = document.createElement('option');
      opt.value = label;
      opt.textContent = label;
      tagLabelSelect.appendChild(opt);
    }
  }

  const ecogStrip = createEcogStrip(ecogCanvas);
  const mepMonitor = createMepMonitor(mepCanvas);

  let deliveryMode = 'click';
  let latestState = null;
  let seizureDeltaTimeout = 0;
  let alertBannerTimeout = 0;

  function showAlert(text, severity = 'warn', durationMs = 4500) {
    if (!simAlertBanner) return;
    clearTimeout(alertBannerTimeout);
    simAlertBanner.textContent = text;
    simAlertBanner.dataset.severity = severity;
    simAlertBanner.hidden = false;
    if (durationMs > 0) {
      alertBannerTimeout = window.setTimeout(() => {
        if (latestState?.simState !== 'AFTERDISCHARGE' && latestState?.simState !== 'SEIZURE') {
          simAlertBanner.hidden = true;
        }
      }, durationMs);
    }
  }

  function hideAlert() {
    clearTimeout(alertBannerTimeout);
    if (simAlertBanner) simAlertBanner.hidden = true;
    clearTimeout(seizureDeltaTimeout);
    if (hudTimerDelta) hudTimerDelta.hidden = true;
  }

  function flashSeizureDelta() {
    if (!hudTimerDelta) return;
    clearTimeout(seizureDeltaTimeout);
    hudTimerDelta.hidden = false;
    seizureDeltaTimeout = window.setTimeout(() => {
      hudTimerDelta.hidden = true;
    }, 6000);
  }

  function setHoverReadout(text) {
    if (viewportHoverReadout) viewportHoverReadout.textContent = text;
  }

  function setHoldTimer(visible, sec = 0) {
    if (!stimHoldTimer) return;
    stimHoldTimer.hidden = !visible;
    if (visible) {
      stimHoldTimer.textContent = `${sec.toFixed(1)} s`;
      stimHoldTimer.dataset.over = sec > 4.0 ? 'true' : 'false';
    }
  }

  function setSuggestedTagLabel(label) {
    if (!label || !tagLabelSelect) return;
    const match = [...tagLabelSelect.options].find((o) => o.value === label);
    if (match) tagLabelSelect.value = label;
  }

  function getCurrentTagLabel() {
    const custom = tagLabelCustom?.value?.trim();
    if (custom) return custom;
    return tagLabelSelect?.value || 'Speech Arrest';
  }

  function render(state) {
    latestState = state;
    renderModeBar(state);
    renderHud(state);
    renderStimEcogPanel(state);
    renderToolPalette(state);
  }

  function renderModeBar(state) {
    if (scenarioSelect.value !== state.scenario.id) {
      scenarioSelect.value = state.scenario.id;
    }
    modeGradedBtn.setAttribute('aria-pressed', String(state.mode === 'graded'));
    modePracticeBtn.setAttribute('aria-pressed', String(state.mode === 'practice'));

    const xrayLocked = state.mode === 'graded' && state.stage !== 'DEBRIEF';
    xrayToggleBtn.disabled = xrayLocked;
    xrayToggleBtn.setAttribute('aria-pressed', String(Boolean(state.xrayVisible)));
    xrayLabelEl.textContent = xrayLocked
      ? 'X-Ray Tracts: Locked'
      : state.xrayVisible
        ? 'X-Ray Tracts: On'
        : 'X-Ray Tracts: Off';

    const curIdx = CLINICAL_STAGES.indexOf(state.stage);
    for (const li of stageStrip.querySelectorAll('.sim-stage-step')) {
      const stepStage = li.dataset.stageStep;
      const stepIdx = CLINICAL_STAGES.indexOf(stepStage);
      if (stepStage === state.stage) {
        li.setAttribute('aria-current', 'step');
        li.removeAttribute('data-complete');
      } else {
        li.removeAttribute('aria-current');
        li.dataset.complete = stepIdx < curIdx ? 'true' : 'false';
      }
    }
    viewportCaseLabel.textContent = `${state.scenario.hemisphere === 'L' ? 'Left' : 'Right'} Craniotomy · ${state.scenario.title}`;
  }

  function renderHud(state) {
    hudTimer.textContent = formatClock(state.awakeTimeRemainingSec);
    hudTimer.dataset.low = state.awakeTimeRemainingSec <= 600 ? 'true' : 'false';

    const fatiguePct = Math.round(state.fatigue);
    hudFatigueVal.textContent = `${fatiguePct}%`;
    hudFatigueMeter.setAttribute('aria-valuenow', String(fatiguePct));
    hudFatigueBar.style.width = `${Math.min(100, fatiguePct)}%`;
    hudFatigueBar.dataset.level = fatiguePct >= 65 ? 'danger' : fatiguePct >= 35 ? 'warn' : 'ok';
    hudFatigueNote.textContent = fatiguePct >= 65
      ? 'High fatigue · delayed latency'
      : fatiguePct >= 35
        ? 'Moderate fatigue · mild slowing'
        : 'Baseline accuracy';

    const irrPct = Math.round(state.corticalIrritability);
    hudIrritabilityMeter.setAttribute('aria-valuenow', String(irrPct));
    hudIrritabilityBar.style.width = `${Math.min(100, irrPct)}%`;
    hudIrritabilityBar.dataset.level = irrPct >= 65 ? 'danger' : irrPct >= 35 ? 'warn' : 'ok';
    hudIrritabilityVal.textContent = irrPct >= 65 ? `High (${irrPct}%)` : irrPct >= 35 ? `Elevated (${irrPct}%)` : `Low (${irrPct}%)`;
    hudIrritabilityNote.textContent = state.simState === 'SEIZURE'
      ? 'Active ictal discharge'
      : state.simState === 'AFTERDISCHARGE'
        ? 'Afterdischarges — irrigate'
        : irrPct >= 45
          ? 'Approaching AD threshold'
          : 'Baseline ECoG quiet';

    hudEorVal.textContent = `${state.eorPercent}%`;
    hudEorDetail.textContent = `${state.resectedVoxelIds.length} / ${state.voxels.length} voxels`;

    const shiftMm = Number(state.brainShift?.magnitudeMm ?? 0);
    hudBrainShiftVal.textContent = `${shiftMm.toFixed(1)} mm`;
    hudBrainShiftNote.textContent = shiftMm >= 1.5
      ? 'Subcortical drift'
      : shiftMm > 0
        ? 'Mild cavity shift'
        : 'Pre-op aligned';

    const confirmedCount = state.tags.filter((t) => t.confirmed).length;
    hudTagCount.textContent = String(state.tags.length);
    hudTagConfirmed.textContent = `${confirmedCount} confirmed`;

    hudSimState.textContent = state.simState.replaceAll('_', ' ');
    hudSimState.dataset.simState = state.simState;
  }

  function renderStimEcogPanel(state) {
    const inPreop = state.stage === 'PREOP_BATTERY';
    stimEcogPanel.hidden = inPreop;
    if (inPreop) return;

    const cal = state.calibration || { calibrated: false, workingThresholdMa: null, rampHistory: [], skippedRampPenalty: false };
    calibrationStrip.dataset.calibrated = String(Boolean(cal.calibrated));
    calibrationStrip.dataset.penalty = String(Boolean(cal.skippedRampPenalty));
    if (cal.calibrated && cal.workingThresholdMa != null) {
      const method = cal.calibrationMethod === 'manual_lock'
        ? 'Locked'
        : cal.calibrationMethod === 'ad_ceiling'
          ? 'AD Ceiling'
          : 'Confirmed';
      calibrationStatus.textContent = `Working Threshold: ${cal.workingThresholdMa.toFixed(1)} mA (${method})`;
    } else if (cal.skippedRampPenalty) {
      calibrationStatus.textContent = 'Uncalibrated · Skipped Ramp (≥5.0 mA)';
    } else if ((cal.rampHistory?.length ?? 0) > 0) {
      calibrationStatus.textContent = `Ramping (${cal.rampHistory.length} stim) · ${state.stimulator.amplitudeMa.toFixed(1)} mA`;
    } else {
      calibrationStatus.textContent = 'Uncalibrated · Ramp from 1.5 mA';
    }
    lockThresholdBtn.disabled = state.stage === 'DEBRIEF';

    const amp = state.stimulator.amplitudeMa;
    stimAmplitude.value = String(amp);
    stimAmplitudeVal.textContent = `${amp.toFixed(1)} mA`;
    stimPulseWidth.value = String(state.stimulator.pulseWidthUs);

    const isHf = state.stimulator.mode === 'taniguchi_hf';
    stimModePenfield.setAttribute('aria-pressed', String(!isHf));
    stimModeTaniguchi.setAttribute('aria-pressed', String(isHf));
    stimModeHint.textContent = isHf
      ? `Monopolar HF Train-of-5 · 1 mA ≈ 1 mm CST rule (halo: ${amp.toFixed(1)} mm)`
      : 'Bipolar Penfield 60 Hz · 5 mm disruption sphere · Keep trains ≤ 4.0 s';

    ecogBox.dataset.simState = state.simState;
    ecogStatusBadge.dataset.simState = state.simState;
    const ecogLabels = {
      IDLE: 'Baseline Alpha/Beta',
      STIMULATING: isHf ? 'HF Train-of-5 Artifact' : '60 Hz Stim Artifact',
      RESPONSE_WINDOW: 'Response Window',
      AFTERDISCHARGE: 'AFTERDISCHARGE (3 Hz)',
      SEIZURE: 'ICTAL SEIZURE',
      RECOVERY: 'Post-Ictal Attenuation',
    };
    ecogStatusBadge.textContent = ecogLabels[state.simState] || state.simState;

    const isAd = state.simState === 'AFTERDISCHARGE';
    const isSeizure = state.simState === 'SEIZURE';
    ecogAdBanner.hidden = !(isAd || isSeizure);
    if (isSeizure) {
      ecogAdBanner.dataset.severity = 'seizure';
      ecogAdTitle.textContent = 'Focal Seizure Active (−10:00 Awake Penalty)';
      ecogAdText.textContent = 'Cease stimulation immediately. Apply Cold Ringer\'s Irrigation and wait for post-ictal recovery.';
    } else if (isAd) {
      ecogAdBanner.dataset.severity = 'ad';
      ecogAdTitle.textContent = 'Afterdischarges Detected on ECoG';
      ecogAdText.textContent = 'Do NOT restimulate — apply Cold Ringer\'s Irrigation immediately to abort ADs.';
    }
    coldIrrigationBtn.dataset.urgent = isAd || isSeizure ? 'true' : 'false';

    const mon = state.monitoring || { mepAmplitudePct: 100, mepStatus: 'stable' };
    const mepPct = Math.round(Number(mon.mepAmplitudePct ?? 100));
    const mepSt = mon.mepStatus || 'stable';
    mepBox.dataset.mepStatus = mepSt;
    mepStatusVal.dataset.mepStatus = mepSt;
    mepStatusVal.textContent = `${mepPct}% · ${mepSt[0].toUpperCase()}${mepSt.slice(1)}`;
    mepMonitor.render({ mepAmplitudePct: mepPct, mepStatus: mepSt });

    advanceStageBtn.hidden = state.stage !== 'CORTICAL_MAPPING';
    closeCavityBtn.hidden = state.stage === 'DEBRIEF';
  }

  function renderToolPalette(state) {
    const activeStage = state.stage === 'CORTICAL_MAPPING' || state.stage === 'SUBCORTICAL_RESECTION';
    simToolPalette.hidden = state.stage === 'DEBRIEF';
    for (const btn of toolButtons) {
      btn.setAttribute('aria-pressed', String(state.tool === btn.dataset.tool));
      btn.disabled = !activeStage;
    }
    const isStimTool = state.tool === 'bipolar' || state.tool === 'monopolar';
    stimDeliveryControls.hidden = !isStimTool;
    tagLabelControls.hidden = state.tool !== 'tag';
    deliveryClickBtn.setAttribute('aria-pressed', String(deliveryMode === 'click'));
    deliveryHoldBtn.setAttribute('aria-pressed', String(deliveryMode === 'hold'));
    stimDurationSelect.disabled = deliveryMode === 'hold';
    quickDebriefBtn.disabled = state.stage === 'PREOP_BATTERY';
  }

  function renderEcogFrame(state, dt) {
    ecogStrip.render({
      simState: state.simState,
      stimMode: state.stimulator.mode,
      amplitudeMa: state.stimulator.amplitudeMa,
      irritability: state.corticalIrritability / 100,
      dt,
    });
  }

  scenarioSelect.addEventListener('change', () => onScenarioChange(scenarioSelect.value));
  modeGradedBtn.addEventListener('click', () => dispatch({ type: 'SET_MODE', mode: 'graded' }));
  modePracticeBtn.addEventListener('click', () => dispatch({ type: 'SET_MODE', mode: 'practice' }));
  xrayToggleBtn.addEventListener('click', () => dispatch({ type: 'TOGGLE_XRAY', enabled: !latestState?.xrayVisible }));
  lockThresholdBtn.addEventListener('click', () => dispatch({ type: 'LOCK_THRESHOLD', amplitudeMa: latestState?.stimulator.amplitudeMa }));
  stimAmplitude.addEventListener('input', () => dispatch({ type: 'SET_STIMULATOR', amplitudeMa: Number(stimAmplitude.value) }));
  stimPulseWidth.addEventListener('change', () => dispatch({ type: 'SET_STIMULATOR', pulseWidthUs: Number(stimPulseWidth.value) }));
  stimModePenfield.addEventListener('click', () => dispatch({ type: 'SET_STIMULATOR', mode: 'penfield_60hz', pulseWidthUs: 1000 }));
  stimModeTaniguchi.addEventListener('click', () => dispatch({ type: 'SET_STIMULATOR', mode: 'taniguchi_hf', pulseWidthUs: 500 }));
  coldIrrigationBtn.addEventListener('click', () => dispatch({ type: 'APPLY_COLD_IRRIGATION' }));
  advanceStageBtn.addEventListener('click', () => dispatch({ type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }));
  closeCavityBtn.addEventListener('click', () => dispatch({ type: 'CLOSE_CAVITY' }));
  quickDebriefBtn.addEventListener('click', () => dispatch({ type: 'CLOSE_CAVITY' }));
  for (const btn of toolButtons) {
    btn.addEventListener('click', () => dispatch({ type: 'SET_TOOL', tool: btn.dataset.tool }));
  }
  deliveryClickBtn.addEventListener('click', () => { deliveryMode = 'click'; if (latestState) renderToolPalette(latestState); });
  deliveryHoldBtn.addEventListener('click', () => { deliveryMode = 'hold'; if (latestState) renderToolPalette(latestState); });

  return {
    render,
    renderEcogFrame,
    resetEcog: () => ecogStrip.reset(),
    destroy: () => { ecogStrip.destroy(); mepMonitor.destroy(); },
    showAlert,
    hideAlert,
    flashSeizureDelta,
    setHoverReadout,
    setHoldTimer,
    setSuggestedTagLabel,
    getCurrentTagLabel,
    getDeliveryMode: () => deliveryMode,
    getPresetDuration: () => Number(stimDurationSelect.value) || 3.5,
  };
}
