// Top Mode Bar, Stage Progress Strip, and 8-Tile Physiological Telemetry HUD renderer.

import { CLINICAL_STAGES } from './sim_fsm.js';
import { getVitals, BULGING_SWELLING_MM } from './sim_anesthesia.js';

const $ = (id) => document.getElementById(id);

export function createHudRenderer() {
  const scenarioSelect = $('scenarioSelect');
  const modeGradedBtn = $('modeGraded');
  const modePracticeBtn = $('modePractice');
  const xrayToggleBtn = $('xrayToggle');
  const xrayLabelEl = $('xrayLabel');
  const stageStrip = $('stageStrip');
  const viewportCaseLabel = $('viewportCaseLabel');

  const hudTimer = $('hudTimer');
  const hudAmplitudeVal = $('hudAmplitudeVal');
  const hudEorVal = $('hudEorVal');
  const hudEorDetail = $('hudEorDetail');
  const hudBrainShiftVal = $('hudBrainShiftVal');
  const hudBrainShiftNote = $('hudBrainShiftNote');
  const hudTagCount = $('hudTagCount');
  const hudTagConfirmed = $('hudTagConfirmed');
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
      ? 'X-ray HCP1065 tracts are locked off during active blind stages'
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
    if (viewportCaseLabel) viewportCaseLabel.textContent = `Fictional · ${state.scenario.hemisphere === 'L' ? 'Left' : 'Right'} Craniotomy · ${state.scenario.title}`;
  }

  function renderHud(state) {

    if (hudTimer) hudTimer.textContent = String(state.stimHistory.length);
    if (hudAmplitudeVal) hudAmplitudeVal.textContent = state.stimulator.amplitudeMa.toFixed(1) + ' mA';
    if (hudEorVal) hudEorVal.textContent = state.resectedVoxelIds.length ? 'Open' : 'Intact';
    if (hudEorDetail) hudEorDetail.textContent = 'Virtual lesion';
    const shifted = state.brainShift?.magnitudeMm > 0;
    if (hudBrainShiftVal) hudBrainShiftVal.textContent = shifted ? 'Shifted' : 'Aligned';
    if (hudBrainShiftNote) hudBrainShiftNote.textContent = getVitals(state).swellingMm >= BULGING_SWELLING_MM
      ? (state.scenario.pathology?.edemaSwellingMm ? 'Bulging · edema' : 'Bulging')
      : shifted ? 'Cavity drift' : 'Reference view';
    if (hudTagCount) hudTagCount.textContent = String(state.tags.length);
    if (hudTagConfirmed) hudTagConfirmed.textContent = 'Placed sites';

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
