import { createEcogStrip, createMepMonitor } from './sim_ecog.js';
import { createEmgScope, EMG_CHANNELS } from './sim_emg.js';
import { getPerforatorIschemia } from './sim_neurophys_resect.js';
import { getVitals, vitalsAdvice, HYPOTENSION_MAP_MMHG, HYPERCAPNIA_ETCO2_MMHG, SEVERE_PAIN_NRS } from './sim_anesthesia.js';

const $ = (id) => document.getElementById(id);

export function createMonitoringController(dispatch) {
  const ecogStatusBadge = $('ecogStatusBadge');
  const ecogBox = $('ecogBox');
  const ecogCanvas = $('ecogCanvas');
  const ecogAdBanner = $('ecogAdBanner');
  const ecogAdTitle = $('ecogAdTitle');
  const ecogAdText = $('ecogAdText');
  const mepBox = $('mepBox');
  const mepStatusVal = $('mepStatusVal');
  const mepCanvas = $('mepCanvas');
  const coldIrrigationBtn = $('coldIrrigationBtn');
  const raiseMapBtn = $('raiseMapBtn');
  const mapStatus = $('mapStatus');
  const hemostasisBanner = $('hemostasisBanner');
  const hemostasisText = $('hemostasisText');
  const applyCottonoidBtn = $('applyCottonoidBtn');
  const ecogStrip = createEcogStrip(ecogCanvas);
  const mepMonitor = createMepMonitor(mepCanvas);
  const emgScope = createEmgScope($('emgCanvas'), $('emgMode'), EMG_CHANNELS.map(({ id }) => $(`emg-${id}`)));

  raiseMapBtn.addEventListener('click', () => dispatch({ type: 'RAISE_MAP' }));

  const vitalsBox = $('vitalsBox');
  const vitalsNote = $('vitalsNote');
  const vitalsFields = {
    sedation: $('vitalsSedation'), map: $('vitalsMap'), hr: $('vitalsHr'), etco2: $('vitalsEtco2'), pain: $('vitalsPain'),
  };
  vitalsBox.addEventListener('click', (e) => {
    const request = e.target.closest('[data-anesthesia-request]')?.dataset.anesthesiaRequest;
    if (request) dispatch({ type: 'ANESTHESIA_REQUEST', request });
  });
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const setFlag = (el, low) => { el.dataset.alarm = String(Boolean(low)); };

  function renderVitals(state) {
    const v = getVitals(state);
    vitalsBox.dataset.sedation = v.sedationLevel;
    setText(vitalsFields.sedation, `${v.sedationLevel[0].toUpperCase()}${v.sedationLevel.slice(1)}`);
    const low = v.mapMmHg < HYPOTENSION_MAP_MMHG;
    const high = v.etco2MmHg >= HYPERCAPNIA_ETCO2_MMHG;
    const severe = v.painNrs >= SEVERE_PAIN_NRS;
    setText(vitalsFields.map, `${v.mapMmHg}${low ? ' ↓' : ''}`);
    setText(vitalsFields.hr, String(v.hrBpm));
    setText(vitalsFields.etco2, `${v.etco2MmHg}${high ? ' ↑' : ''}`);
    setText(vitalsFields.pain, `${Math.round(v.painNrs)}/10${severe ? ' ↑' : ''}`);
    setFlag(vitalsFields.map, low);
    setFlag(vitalsFields.etco2, high);
    setFlag(vitalsFields.pain, severe);
    const advice = vitalsAdvice(state);
    vitalsBox.dataset.advice = advice?.id ?? 'none';
    setText(vitalsNote, advice?.text.replace(/ Right panel · Anesthesia → /, ' ') ?? 'Awake, comfortable and breathing well.');
  }

  applyCottonoidBtn.addEventListener('click', () => dispatch({ type: 'APPLY_HEMOSTASIS', method: 'cottonoid' }));

  function render(state) {
    const mode = (state.pendingStimulation ?? state.stimulator).mode;
    ecogBox.dataset.simState = state.simState;
    ecogStatusBadge.dataset.simState = state.simState;
    const ecogLabels = {
      IDLE: 'Baseline Alpha/Beta',
      STIMULATING: mode === 'taniguchi_hf' ? 'HF Train-of-5 Artifact' : '60 Hz Stim Artifact',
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

    renderVitals(state);
    const ischemia = getPerforatorIschemia(state);
    const inResection = state.stage === 'SUBCORTICAL_RESECTION';
    raiseMapBtn.hidden = !inResection || !ischemia.active || (ischemia.resectionPaused && ischemia.mapBoostActive);
    mapStatus.hidden = !inResection || (!ischemia.active && !ischemia.mapBoostActive);
    const perfusionStatus = ischemia.resectionPaused ? ' · Resection paused' : '';
    const label = `MAP ${ischemia.mapMmHg} mmHg${perfusionStatus}`;
    if (mapStatus.textContent !== label) mapStatus.textContent = label;
  }

  function renderFieldAlert(state) {
    hemostasisBanner.hidden = state.stage !== 'SUBCORTICAL_RESECTION' || !state.hemostasis?.active;
    if (!hemostasisBanner.hidden) {
      const instructions = state.hemostasis.kind === 'pial'
        ? 'Active pial bleeder — coagulate with Bipolar Cautery or pack with Cottonoid.'
        : 'Active deep perforator ooze — pack with Cottonoid + Warm Irrigation; DO NOT cauterize!';
      if (hemostasisText.textContent !== instructions) hemostasisText.textContent = instructions;
    } else if (hemostasisText.textContent) {
      hemostasisText.textContent = '';
    }
  }

  function frame(state, dt) {
    emgScope.frame(dt);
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

  return {
    render,
    renderFieldAlert,
    frame,
    triggerEmg: emgScope.trigger,
    releaseEmg: emgScope.release,
    reset() { ecogStrip.reset(); emgScope.reset(); },
    destroy() { ecogStrip.destroy(); mepMonitor.destroy(); },
  };
}
