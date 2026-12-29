// Top Mode Bar, Stage Progress Strip, and 8-Tile Physiological Telemetry HUD renderer.

import { CLINICAL_STAGES } from './sim_fsm.js';
import { getVitals, BULGING_SWELLING_MM } from './sim_anesthesia.js';

const $ = (id) => document.getElementById(id);

export function createHudRenderer({ formatClock }) {
  const scenarioSelect = $('scenarioSelect');
  const modeGradedBtn = $('modeGraded');
  const modePracticeBtn = $('modePractice');
  const xrayToggleBtn = $('xrayToggle');
  const xrayLabelEl = $('xrayLabel');
  const simHud = $('simHud');
  const stageStrip = $('stageStrip');
  const viewportCaseLabel = $('viewportCaseLabel');

  const hudTimer = $('hudTimer');
  const hudAmplitudeVal = $('hudAmplitudeVal');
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
  const hudThresholdVal = $('hudThresholdVal');
  const hudThresholdNote = $('hudThresholdNote');
  const hudSimState = $('hudSimState');

  function renderModeBar(state) {
    if (scenarioSelect && scenarioSelect.value !== state.scenario.id) {
      scenarioSelect.value = state.scenario.id;
    }
    modeGradedBtn?.setAttribute('aria-pressed', String(state.mode === 'graded'));
    modePracticeBtn?.setAttribute('aria-pressed', String(state.mode === 'practice'));

    const xrayLocked = state.mode === 'graded' && state.stage !== 'DEBRIEF';
    if (xrayToggleBtn) {
      xrayToggleBtn.disabled = xrayLocked;
      xrayToggleBtn.setAttribute('aria-pressed', String(Boolean(state.xrayVisible)));
      xrayToggleBtn.title = xrayLocked
      ? 'X-ray HCP1065 tracts are locked off during active Graded stages'
      : 'Toggle HCP1065 X-Ray tract overlay';
    }
    if (xrayLabelEl) xrayLabelEl.textContent = state.xrayVisible ? 'X-Ray On' : 'X-Ray';

    const curIdx = CLINICAL_STAGES.indexOf(state.stage);
    for (const li of stageStrip?.querySelectorAll('.sim-stage-step') || []) {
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
    if (viewportCaseLabel) viewportCaseLabel.textContent = `${state.scenario.hemisphere === 'L' ? 'Left' : 'Right'} Craniotomy · ${state.scenario.title}`;
  }

  function renderHud(state) {
    if (hudTimer) {
      hudTimer.textContent = formatClock(state.awakeTimeRemainingSec);
      hudTimer.dataset.low = state.awakeTimeRemainingSec <= 600 ? 'true' : 'false';
    }
    if (hudAmplitudeVal) hudAmplitudeVal.textContent = `${state.stimulator.amplitudeMa.toFixed(1)} mA`;
    if (simHud) {
      simHud.title = `Fatigue ${Math.round(state.fatigue)}% · Brain shift ${(state.brainShift?.magnitudeMm ?? 0).toFixed(1)} mm`;
    }

    const fatiguePct = Math.round(state.fatigue);
    if (hudFatigueVal) hudFatigueVal.textContent = `${fatiguePct}%`;
    hudFatigueMeter?.setAttribute('aria-valuenow', String(fatiguePct));
    if (hudFatigueBar) hudFatigueBar.value = Math.min(100, fatiguePct);
    if (hudFatigueBar) hudFatigueBar.dataset.level = fatiguePct >= 65 ? 'danger' : fatiguePct >= 35 ? 'warn' : 'ok';
    if (hudFatigueNote) hudFatigueNote.textContent = fatiguePct >= 65
      ? 'High fatigue · delayed latency'
      : fatiguePct >= 35
        ? 'Moderate fatigue · mild slowing'
        : 'Baseline accuracy';

    const irrPct = Math.round(state.corticalIrritability);
    hudIrritabilityMeter?.setAttribute('aria-valuenow', String(irrPct));
    if (hudIrritabilityBar) hudIrritabilityBar.value = Math.min(100, irrPct);
    if (hudIrritabilityBar) hudIrritabilityBar.dataset.level = irrPct >= 65 ? 'danger' : irrPct >= 35 ? 'warn' : 'ok';
    if (hudIrritabilityVal) hudIrritabilityVal.textContent = irrPct >= 65 ? `High (${irrPct}%)` : irrPct >= 35 ? `Elevated (${irrPct}%)` : `Low (${irrPct}%)`;
    if (hudIrritabilityNote) hudIrritabilityNote.textContent = state.simState === 'SEIZURE'
      ? 'Active ictal discharge'
      : state.simState === 'AFTERDISCHARGE'
        ? 'Afterdischarges — irrigate'
        : irrPct >= 45
          ? 'Approaching AD threshold'
          : 'Baseline ECoG quiet';

    if (hudEorVal) hudEorVal.textContent = `${state.eorPercent}%`;
    if (hudEorDetail) hudEorDetail.textContent = `${state.resectedVoxelIds.length} / ${state.voxels.length} voxels`;

    const shiftMm = Number(state.brainShift?.magnitudeMm ?? 0);
    if (hudBrainShiftVal) hudBrainShiftVal.textContent = `${shiftMm.toFixed(1)} mm`;
    if (hudBrainShiftNote) hudBrainShiftNote.textContent = getVitals(state).swellingMm >= BULGING_SWELLING_MM
      ? (state.scenario.pathology?.edemaSwellingMm ? 'Brain bulging · edema and EtCO₂' : 'Brain bulging · high EtCO₂')
      : shiftMm >= 1.5
      ? 'Subcortical drift'
      : shiftMm > 0
        ? 'Mild cavity shift'
        : 'Pre-op aligned';

    const confirmedCount = state.tags.filter((t) => t.confirmed).length;
    if (hudTagCount) hudTagCount.textContent = String(state.tags.length);
    if (hudTagConfirmed) hudTagConfirmed.textContent = state.mode === 'practice' || state.stage === 'DEBRIEF'
      ? `${confirmedCount} confirmed`
      : 'Placed sites';

    const cal = state.calibration || {};
    if (hudThresholdVal) {
      const ma = cal.calibrated && cal.workingThresholdMa != null ? cal.workingThresholdMa : state.stimulator.amplitudeMa;
      hudThresholdVal.textContent = `${Number(ma).toFixed(1)} mA`;
    }
    if (hudThresholdNote) {
      hudThresholdNote.textContent = cal.calibrated
        ? (cal.calibrationMethod === 'manual_lock' ? 'Locked' : cal.calibrationMethod === 'ad_ceiling' ? 'AD ceiling' : 'Confirmed')
        : 'Uncalibrated';
    }

    const ecogStatus = {
      IDLE: 'ECoG Quiet',
      STIMULATING: 'ECoG Active',
      RESPONSE_WINDOW: 'Response Window',
      AFTERDISCHARGE: 'AD!',
      SEIZURE: 'SEIZURE!',
      RECOVERY: 'Recovery',
    }[state.simState] || 'ECoG Monitoring';
    if (hudSimState) {
      hudSimState.textContent = ecogStatus;
      hudSimState.dataset.simState = state.simState;
    }
  }

  return { renderModeBar, renderHud };
}
