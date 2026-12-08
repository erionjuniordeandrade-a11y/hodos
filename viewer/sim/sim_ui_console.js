import { createEcogStrip, createMepMonitor } from './sim_ecog.js';
import { normalizeHfIsiMs, STIM_CURRENT_LIMITS_MA } from './sim_neurophys_core.js';
import { createHudRenderer } from './sim_ui_hud.js';

const $ = (id) => document.getElementById(id);

export const TAG_LABEL_PRESETS = Object.freeze([
  'Speech Arrest',
  'Anomia / Lexical Access',
  'Semantic Paraphasia',
  'Phonological Paraphasia',
  'Articulatory Slur',
  'Motor / MEP',
  'Sensory Paresthesia',
  'Neglect Shift',
  'Visual Field Cut',
  'Initiation Arrest',
  'Negative Site',
]);

export function createConsoleController({ dispatch, formatClock, onScenarioChange, onResetView }) {
  const hud = createHudRenderer({ formatClock });

  const scenarioSelect = $('scenarioSelect');
  const modeGradedBtn = $('modeGraded');
  const modePracticeBtn = $('modePractice');
  const xrayToggleBtn = $('xrayToggle');
  const hudTimerDelta = $('hudTimerDelta');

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
  const adStepDownBanner = $('adStepDownBanner');
  const adStepDownText = $('adStepDownText');
  const stepDownBtn = $('stepDownBtn');
  const coldIrrigationBtn = $('coldIrrigationBtn');
  const mepBox = $('mepBox');
  const mepStatusVal = $('mepStatusVal');
  const mepCanvas = $('mepCanvas');
  const stimAmplitude = $('stimAmplitude');
  const stimAmplitudeVal = $('stimAmplitudeVal');
  const stimRangeTicks = $('stimRangeTicks');
  const stimPulseWidth = $('stimPulseWidth');
  const stimModePenfield = $('stimModePenfield');
  const stimModeTaniguchi = $('stimModeTaniguchi');
  const stimIsi = $('stimIsi');
  const stimPolarityRow = $('stimPolarityRow');
  const stimPolarityAnodal = $('stimPolarityAnodal');
  const stimPolarityCathodal = $('stimPolarityCathodal');
  const stimModeHint = $('stimModeHint');
  const advanceStageBtn = $('advanceStageBtn');
  const closeCavityBtn = $('closeCavityBtn');
  let confirmCloseCavityBtn = $('confirmCloseCavityBtn');
  const cancelCloseCavityBtn = $('cancelCloseCavityBtn');
  const stimAmplitudeDown = $('stimAmplitudeDown');
  const stimAmplitudeUp = $('stimAmplitudeUp');
  const simDrawerToggle = $('simDrawerToggle');
  const simWorkspace = $('simWorkspace');

  const viewportHoverReadout = $('viewportHoverReadout');
  const resetViewBtn = $('resetViewBtn');
  const simAlertBanner = $('simAlertBanner');
  const simToolPalette = $('simToolPalette');
  const toolButtons = [...document.querySelectorAll('.sim-tool-btn[data-tool]')];
  const aspiratorButton = toolButtons.find((button) => button.dataset.tool === 'aspirator');
  let aspiratorStageBadge = $('aspiratorStageBadge') || aspiratorButton?.querySelector('.tool-stage-badge');
  if (aspiratorButton && !aspiratorStageBadge) {
    aspiratorStageBadge = document.createElement('span');
    aspiratorStageBadge.className = 'tool-stage-badge';
    aspiratorStageBadge.textContent = 'Stage 3';
    aspiratorButton.appendChild(aspiratorStageBadge);
  }
  const stimDeliveryControls = $('stimDeliveryControls');
  const deliveryClickBtn = $('deliveryClickBtn');
  const deliveryHoldBtn = $('deliveryHoldBtn');
  const stimDurationSelect = $('stimDurationSelect');
  const stimHoldTimer = $('stimHoldTimer');
  const tagLabelControls = $('tagLabelControls');
  const tagLabelSelect = $('tagLabelSelect');
  const tagLabelCustom = $('tagLabelCustom');

  if (!confirmCloseCavityBtn && closeCavityBtn) {
    confirmCloseCavityBtn = document.createElement('button');
    confirmCloseCavityBtn.type = 'button';
    confirmCloseCavityBtn.id = 'confirmCloseCavityBtn';
    confirmCloseCavityBtn.className = 'sim-btn-primary';
    confirmCloseCavityBtn.textContent = 'Confirm Close';
    confirmCloseCavityBtn.hidden = true;
    closeCavityBtn.after(confirmCloseCavityBtn);
  }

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
  let closeConfirmPending = false;
  let closeConfirmStage = null;

  function resetCloseConfirm() {
    closeConfirmPending = false;
    if (closeCavityBtn) {
      closeCavityBtn.textContent = 'Close Cavity';
      closeCavityBtn.dataset.confirm = 'false';
    }
    if (confirmCloseCavityBtn) confirmCloseCavityBtn.hidden = true;
    if (cancelCloseCavityBtn) cancelCloseCavityBtn.hidden = true;
  }

  function adjustAmplitude(deltaMa) {
    const minMa = Number(stimAmplitude.min);
    const maxMa = Number(stimAmplitude.max) || 6.0;
    const nextMa = Math.max(minMa, Math.min(maxMa, latestState.stimulator.amplitudeMa + deltaMa));
    dispatch({ type: 'SET_STIMULATOR', amplitudeMa: nextMa });
  }

  function setDrawerCollapsed(collapsed) {
    if (!simWorkspace || !simDrawerToggle) return;
    simWorkspace.dataset.drawerCollapsed = String(collapsed);
    $('simClinicalDrawer').inert = collapsed;
    simDrawerToggle.setAttribute('aria-expanded', String(!collapsed));
    simDrawerToggle.textContent = collapsed ? 'Show panel' : 'Hide panel';
  }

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

  function renderStimEcogPanel(state) {
    const inPreop = state.stage === 'PREOP_BATTERY';
    stimEcogPanel.hidden = inPreop || state.stage === 'DEBRIEF';
    if (stimEcogPanel.hidden) return;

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
      calibrationStatus.textContent = 'Uncalibrated';
    }
    lockThresholdBtn.disabled = state.stage === 'DEBRIEF';

    const isHf = state.stimulator.mode === 'taniguchi_hf';
    const { min, max } = STIM_CURRENT_LIMITS_MA[state.stimulator.mode];
    const amp = Math.min(max, state.stimulator.amplitudeMa);
    stimAmplitude.min = String(min);
    stimAmplitude.max = String(max);
    stimAmplitude.value = String(amp);
    stimAmplitudeVal.textContent = `${amp.toFixed(1)} mA`;
    if (stimRangeTicks) {
      const spans = stimRangeTicks.querySelectorAll('span');
      if (spans.length === 3) {
        spans[0].textContent = '1.0 mA';
        spans[1].textContent = isHf ? '10.0 mA' : '3.5 mA';
        spans[2].textContent = `${max.toFixed(1)} mA`;
      }
    }
    stimPulseWidth.value = String(state.stimulator.pulseWidthUs);
    stimPulseWidth.disabled = isHf;

    stimModePenfield.setAttribute('aria-pressed', String(!isHf));
    stimModeTaniguchi.setAttribute('aria-pressed', String(isHf));
    if (stimPolarityRow) stimPolarityRow.hidden = !isHf;
    const polarity = state.stimulator.polarity || (state.stage === 'SUBCORTICAL_RESECTION' ? 'cathodal' : 'anodal');
    stimPolarityAnodal?.setAttribute('aria-pressed', String(polarity === 'anodal'));
    stimPolarityCathodal?.setAttribute('aria-pressed', String(polarity === 'cathodal'));

    const isi = normalizeHfIsiMs(state.stimulator.isiMs);
    stimIsi.value = String(isi);
    stimModeHint.textContent = isHf
      ? `HF To5 · ${polarity} · ${state.stimulator.pulseWidthUs / 1000} ms · ISI ${isi} ms (${1000 / isi} Hz) · 1–20 mA (0 mA off). Cathodal subcortical / Anodal cortical. CST proximity is approximate. Use LF-DES for language mapping.`
      : '60 Hz Bipolar (1.0 ms biphasic, zero-to-peak; Ojemann p-p = 2× · awake 1.5–4.0 mA, cap 6.0 mA) · Train ≤ 4.0 s';

    const showStepDown = Boolean(cal.postAdStepDownPending && state.simState !== 'AFTERDISCHARGE' && state.simState !== 'SEIZURE');
    if (adStepDownBanner) {
      adStepDownBanner.hidden = !showStepDown;
      if (showStepDown && adStepDownText) {
        const rec = Number(cal.recommendedStepDownMa ?? Math.max(1.0, amp - 0.5));
        adStepDownText.textContent = `AD cleared · Post-AD setting ${rec.toFixed(1)} mA.`;
      }
    }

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
      ecogAdText.textContent = 'Ictal activity on the cortical strip.';
    } else if (isAd) {
      ecogAdBanner.dataset.severity = 'ad';
      ecogAdTitle.textContent = 'Afterdischarges Detected on ECoG';
      ecogAdText.textContent = 'Rhythmic 3 Hz spike-and-wave activity.';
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
    const confirmedCount = Object.values(state.siteTrials ?? {}).filter((s) => s.confirmed).length;
    const mappingReady = Boolean(state.calibration?.calibrated) && (confirmedCount > 0 || (state.tags?.length ?? 0) > 0);
    const gateBlocked = state.mode === 'graded' && state.stage === 'CORTICAL_MAPPING' && !mappingReady;
    advanceStageBtn.disabled = gateBlocked;
    advanceStageBtn.title = gateBlocked
      ? 'Calibrate cortical threshold and confirm or tag at least one site before subcortical resection in Graded mode.'
      : 'Advance to subcortical resection and mapping.';
    if (state.stage !== closeConfirmStage) {
      resetCloseConfirm();
      closeConfirmStage = state.stage;
    }
    const canCloseCavity = state.stage === 'CORTICAL_MAPPING' || state.stage === 'SUBCORTICAL_RESECTION';
    closeCavityBtn.hidden = !canCloseCavity || closeConfirmPending;
    if (confirmCloseCavityBtn) confirmCloseCavityBtn.hidden = !canCloseCavity || !closeConfirmPending;
    if (cancelCloseCavityBtn) cancelCloseCavityBtn.hidden = !canCloseCavity || !closeConfirmPending;
  }

  function renderToolPalette(state) {
    const activeStage = state.stage === 'CORTICAL_MAPPING' || state.stage === 'SUBCORTICAL_RESECTION';
    simToolPalette.hidden = !activeStage;
    if (aspiratorStageBadge) aspiratorStageBadge.hidden = state.stage !== 'CORTICAL_MAPPING';
    for (const btn of toolButtons) {
      const t = btn.dataset.tool;
      btn.setAttribute('aria-pressed', String(state.tool === t));
      btn.disabled = !activeStage || (t === 'aspirator' && state.stage !== 'SUBCORTICAL_RESECTION');
    }
    const isStimTool = state.tool === 'bipolar' || state.tool === 'monopolar';
    stimDeliveryControls.hidden = !isStimTool;
    tagLabelControls.hidden = state.tool !== 'tag';
    deliveryClickBtn.setAttribute('aria-pressed', String(deliveryMode === 'click'));
    deliveryHoldBtn.setAttribute('aria-pressed', String(deliveryMode === 'hold'));
    stimDurationSelect.disabled = deliveryMode === 'hold';
  }

  function render(state) {
    latestState = state;
    hud.renderModeBar(state);
    hud.renderHud(state);
    renderStimEcogPanel(state);
    renderToolPalette(state);
  }

  function renderEcogFrame(state, dt) {
    const stim = state.pendingStimulation ?? state.stimulator;
    ecogStrip.render({
      simState: state.simState,
      stimMode: stim.mode,
      amplitudeMa: stim.amplitudeMa,
      isiMs: stim.isiMs,
      pulseWidthUs: stim.pulseWidthUs,
      irritability: state.corticalIrritability / 100,
      dt,
    });
  }

  scenarioSelect.addEventListener('change', () => {
    const active = latestState?.stage === 'CORTICAL_MAPPING' || latestState?.stage === 'SUBCORTICAL_RESECTION';
    if (active && !window.confirm('Switch surgical case and discard current intraoperative progress?')) {
      scenarioSelect.value = latestState.scenario.id;
      return;
    }
    resetCloseConfirm();
    onScenarioChange(scenarioSelect.value);
  });
  modeGradedBtn.addEventListener('click', () => dispatch({ type: 'SET_MODE', mode: 'graded' }));
  modePracticeBtn.addEventListener('click', () => dispatch({ type: 'SET_MODE', mode: 'practice' }));
  xrayToggleBtn.addEventListener('click', () => dispatch({ type: 'TOGGLE_XRAY', enabled: !latestState?.xrayVisible }));
  lockThresholdBtn.addEventListener('click', () => dispatch({ type: 'LOCK_THRESHOLD', amplitudeMa: latestState?.stimulator.amplitudeMa }));
  stimAmplitude.addEventListener('input', () => dispatch({ type: 'SET_STIMULATOR', amplitudeMa: Number(stimAmplitude.value) }));
  stimAmplitudeDown?.addEventListener('click', () => adjustAmplitude(-0.5));
  stimAmplitudeUp?.addEventListener('click', () => adjustAmplitude(0.5));
  stimPulseWidth.addEventListener('change', () => dispatch({ type: 'SET_STIMULATOR', pulseWidthUs: Number(stimPulseWidth.value) }));
  stimModePenfield.addEventListener('click', () => dispatch({ type: 'SET_STIMULATOR', mode: 'penfield_60hz', pulseWidthUs: 1000, polarity: 'biphasic' }));
  stimModeTaniguchi.addEventListener('click', () => dispatch({ type: 'SET_STIMULATOR', mode: 'taniguchi_hf', pulseWidthUs: 500 }));
  stimIsi.addEventListener('change', () => dispatch({ type: 'SET_STIMULATOR', isiMs: Number(stimIsi.value) }));
  stimPolarityAnodal?.addEventListener('click', () => dispatch({ type: 'SET_STIMULATOR', polarity: 'anodal' }));
  stimPolarityCathodal?.addEventListener('click', () => dispatch({ type: 'SET_STIMULATOR', polarity: 'cathodal' }));
  stepDownBtn?.addEventListener('click', () => {
    const rec = latestState?.calibration?.recommendedStepDownMa ?? Math.max(1.0, (latestState?.stimulator?.amplitudeMa ?? 2.0) - 0.5);
    dispatch({ type: 'SET_STIMULATOR', amplitudeMa: rec });
  });
  coldIrrigationBtn.addEventListener('click', () => dispatch({ type: 'APPLY_COLD_IRRIGATION' }));
  advanceStageBtn.addEventListener('click', () => { resetCloseConfirm(); dispatch({ type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }); });
  closeCavityBtn.addEventListener('click', () => {
    closeConfirmPending = true;
    closeCavityBtn.dataset.confirm = 'true';
    if (confirmCloseCavityBtn) confirmCloseCavityBtn.hidden = false;
    if (cancelCloseCavityBtn) cancelCloseCavityBtn.hidden = false;
    closeCavityBtn.hidden = true;
    confirmCloseCavityBtn?.focus();
  });
  confirmCloseCavityBtn?.addEventListener('click', () => {
    resetCloseConfirm();
    dispatch({ type: 'CLOSE_CAVITY' });
  });
  cancelCloseCavityBtn?.addEventListener('click', resetCloseConfirm);
  resetViewBtn?.addEventListener('click', () => onResetView?.());
  for (const btn of toolButtons) {
    btn.addEventListener('click', () => dispatch({ type: 'SET_TOOL', tool: btn.dataset.tool }));
  }
  deliveryClickBtn.addEventListener('click', () => { deliveryMode = 'click'; if (latestState) renderToolPalette(latestState); });
  deliveryHoldBtn.addEventListener('click', () => { deliveryMode = 'hold'; if (latestState) renderToolPalette(latestState); });
  simDrawerToggle?.addEventListener('click', () => {
    setDrawerCollapsed(simWorkspace?.dataset.drawerCollapsed !== 'true');
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const st = latestState?.stage;
    const active = st === 'CORTICAL_MAPPING' || st === 'SUBCORTICAL_RESECTION';
    const k = ev.key.toLowerCase();
    if (k === 'r') { onResetView?.(); return; }
    if (!active) return;
    if (k === '1') dispatch({ type: 'SET_TOOL', tool: 'bipolar' });
    else if (k === '2') dispatch({ type: 'SET_TOOL', tool: 'monopolar' });
    else if (k === '3' && st === 'SUBCORTICAL_RESECTION') dispatch({ type: 'SET_TOOL', tool: 'aspirator' });
    else if (k === '4') dispatch({ type: 'SET_TOOL', tool: 'tag' });
    else if (k === 'i') dispatch({ type: 'APPLY_COLD_IRRIGATION' });
  });

  return {
    render,
    renderEcogFrame,
    setDrawerCollapsed,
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
