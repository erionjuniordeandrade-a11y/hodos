// Pain, sedation, ventilation and blood pressure for the awake mapping simulator.
// Fictional cases for teaching, not a dose table or a clinical tool. The alarm
// thresholds follow published values (PMIDs checked against PubMed 2026-12-28):
//   MAP < 65 mmHg      Salmasi 2017, PMID 27792044; POQI consensus (Sessler 2019), PMID 30916004
//   pain NRS 7 to 10   severe pain, Serlin 1995, PMID 7659438
//   dMEP <= 50%        major warning criterion, ASNM (Macdonald 2013), PMID 24055297
//   awake technique    scalp block and titrated sedation, Kim & Choi 2020, PMID 33329824
// The EtCO2 alarm (50 mmHg) sits above the normal 35 to 45 mmHg range. Baselines, rates,
// effect sizes and the sedation scale are simulation dynamics with no clinical source.
// Pure browser-native ESM; zero DOM dependencies.

import { isMotorCstTract } from './sim_neurophys_core.js';

export const SEDATION_LEVELS = Object.freeze(['cooperative', 'drowsy', 'oversedated']);

export const ANESTHESIA_REQUESTS = Object.freeze([
  'local_anesthetic',
  'opioid_bolus',
  'lighten_sedation',
  'coach_breathing',
  'vasopressor',
]);

const BASE_MAP_MMHG = 75;
const BASE_HR_BPM = 72;
const BASE_ETCO2_MMHG = 38;
const BASE_SEDATION_PCT = 15;
const SEDATION_FLOOR_PCT = 10;
const DROWSY_PCT = 45;
const OVERSEDATED_PCT = 70;
export const SEVERE_PAIN_NRS = 7;
export const HYPOTENSION_MAP_MMHG = 65;
export const HYPERCAPNIA_ETCO2_MMHG = 50;
export const BULGING_SWELLING_MM = 1.5;
const HYPOTENSION_MEP_FLOOR_PCT = 55;
// An aspiration step at least MOTOR_TRACT_RANGE_MM from the motor tracts reports at least this dMEP.
const CLEAR_OF_TRACTS_MEP_PCT = 92;
const MOTOR_TRACT_RANGE_MM = 8;
const LOCAL_ANESTHETIC_SEC = 45;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const round1 = (v) => Number(v.toFixed(1));

export function createAnesthesia() {
  return {
    painNrs: 0,
    sedationPct: BASE_SEDATION_PCT,
    etco2MmHg: BASE_ETCO2_MMHG,
    pressorSec: 0,
    localBlockSec: 0,
    hypotensionMepDrop: false,
    mepBeforeDropPct: null,
    severePainSec: 0,
    oversedatedSec: 0,
    hypercapniaSec: 0,
    hypotensionSec: 0,
    resectionsWhileBulging: 0,
    peakPainNrs: 0,
    peakSedationPct: BASE_SEDATION_PCT,
    peakEtco2MmHg: BASE_ETCO2_MMHG,
    nadirMapMmHg: BASE_MAP_MMHG,
    requests: [],
  };
}

const anesthesiaOf = (state) => state.anesthesia ?? createAnesthesia();

export function sedationLevel(anesthesia) {
  const pct = anesthesia?.sedationPct ?? BASE_SEDATION_PCT;
  return pct >= OVERSEDATED_PCT ? 'oversedated' : pct >= DROWSY_PCT ? 'drowsy' : 'cooperative';
}

function mapOf(a, mapBoostActive) {
  return BASE_MAP_MMHG + a.painNrs * 1.5 - Math.max(0, a.sedationPct - 40) * 0.45
    + (a.pressorSec > 0 ? 18 : 0) + (mapBoostActive ? 20 : 0);
}

// Hypercapnia swells the brain; vasogenic edema (a high-grade case) adds to it.
const swellingOf = (a, state) =>
  clamp((a.etco2MmHg - 45) * 0.25, 0, 4) + (state?.scenario?.pathology?.edemaSwellingMm ?? 0);

export function getVitals(state) {
  const a = anesthesiaOf(state);
  return {
    // Floored, so a reading never shows an alarm value before the model reaches it.
    mapMmHg: Math.floor(mapOf(a, state.perforatorIschemia?.mapBoostActive)),
    hrBpm: Math.round(BASE_HR_BPM + a.painNrs * 4 - Math.max(0, a.sedationPct - 40) * 0.2),
    etco2MmHg: Math.floor(a.etco2MmHg),
    painNrs: Math.floor(a.painNrs * 10) / 10,
    sedationLevel: sedationLevel(a),
    swellingMm: round1(swellingOf(a, state)),
  };
}

function withPeaks(a, mapMmHg) {
  return {
    ...a,
    peakPainNrs: Math.max(a.peakPainNrs, round1(a.painNrs)),
    peakSedationPct: Math.max(a.peakSedationPct, Math.round(a.sedationPct)),
    peakEtco2MmHg: Math.max(a.peakEtco2MmHg, Math.floor(a.etco2MmHg)),
    nadirMapMmHg: Math.min(a.nadirMapMmHg, Math.floor(mapMmHg)),
  };
}

/**
 * Advance pain, sedation, CO2 and the blood-pressure effect on the dMEP by deltaSec.
 * Returns the next anesthesia record and, when hypotension moved it, the next monitoring.
 */
export function advanceAnesthesia(state, deltaSec, timeSec = state.elapsedSec) {
  let a = { ...anesthesiaOf(state) };
  const boost = Boolean(state.perforatorIschemia?.mapBoostActive);
  const perforatorActive = Boolean(state.perforatorIschemia?.active);
  const ceiling = state.perforatorIschemia?.recoveryCeilingPct ?? 100;
  const startPct = state.monitoring?.mepAmplitudePct ?? 100;
  let pct = startPct;
  let map = mapOf(a, boost);

  for (let left = deltaSec; left > 1e-9; left -= 1) {
    const dt = Math.min(1, left);
    a.painNrs = Math.max(0, a.painNrs - 0.01 * dt);
    a.sedationPct = Math.max(SEDATION_FLOOR_PCT, a.sedationPct - 0.05 * dt);
    a.pressorSec = Math.max(0, a.pressorSec - dt);
    a.localBlockSec = Math.max(0, a.localBlockSec - dt);
    const target = BASE_ETCO2_MMHG + Math.max(0, a.sedationPct - 30) * 0.4;
    a.etco2MmHg += clamp(target - a.etco2MmHg, -0.2 * dt, 0.2 * dt);
    map = mapOf(a, boost);

    if (a.painNrs >= SEVERE_PAIN_NRS) a.severePainSec += dt;
    if (a.sedationPct >= OVERSEDATED_PCT) a.oversedatedSec += dt;
    if (a.etco2MmHg >= HYPERCAPNIA_ETCO2_MMHG) a.hypercapniaSec += dt;
    if (map < HYPOTENSION_MAP_MMHG) a.hypotensionSec += dt;

    // The perforator loop owns the dMEP while its alarm is active.
    if (!perforatorActive) {
      if (map < HYPOTENSION_MAP_MMHG) {
        if (pct > HYPOTENSION_MEP_FLOOR_PCT) {
          if (!a.hypotensionMepDrop) a.mepBeforeDropPct = pct;
          pct = Math.max(HYPOTENSION_MEP_FLOOR_PCT, pct - 0.4 * dt);
          a.hypotensionMepDrop = true;
        }
      } else if (a.hypotensionMepDrop) {
        // Recovery returns to the amplitude the tracts allowed before the drop.
        const target = Math.min(ceiling, a.mepBeforeDropPct ?? ceiling);
        pct = Math.max(pct, Math.min(target, pct + 2 * dt));
        if (pct >= target) Object.assign(a, { hypotensionMepDrop: false, mepBeforeDropPct: null });
      }
    }
    a = withPeaks(a, map);
  }

  for (const key of ['painNrs', 'sedationPct', 'etco2MmHg', 'severePainSec', 'oversedatedSec', 'hypercapniaSec', 'hypotensionSec']) {
    a[key] = Number(a[key].toFixed(3));
  }
  pct = Number(pct.toFixed(2));
  const monitoring = pct === startPct || !state.monitoring ? null : {
    ...state.monitoring,
    mepAmplitudePct: pct,
    mepStatus: pct <= 50 ? 'critical' : pct < 80 ? 'warning' : 'stable',
    mepHistory: [...(state.monitoring.mepHistory ?? []), { timeSec, pct }],
  };
  return { anesthesia: a, monitoring };
}

/**
 * Pain from one aspiration step. Brain tissue is insensate; the simulated pain comes
 * from traction near the pial surface and from a vessel that starts to bleed.
 */
export function afterResectionStep(state, step, bleedStarted) {
  const a = anesthesiaOf(state);
  const pial = state.hemostasis?.vessels?.find((v) => v.kind === 'pial');
  const nearSurface = pial && Math.hypot(...pial.point3.map((x, i) => x - step.point3[i])) <= 8;
  // Scar from an earlier operation makes traction hurt more where the scar is.
  const { scarVoxelIds = [], tractionPainFactor = 1 } = state.scenario?.pathology ?? {};
  const inScar = scarVoxelIds.length > 0 && (state.voxels ?? []).some((v) =>
    scarVoxelIds.includes(v.id) && Math.hypot(v.x - step.point3[0], v.y - step.point3[1], v.z - step.point3[2]) <= 6);
  const traction = inScar ? 2.5 * tractionPainFactor : nearSurface ? 2.5 : 0.3;
  const raw = traction + (bleedStarted ? 1.5 : 0);
  const painNrs = clamp(a.painNrs + raw * (a.localBlockSec > 0 ? 0.3 : 1), 0, 10);
  const bulging = swellingOf(a, state) >= BULGING_SWELLING_MM;
  // During a low-pressure drop the step still says what the tracts allow. Within
  // MOTOR_TRACT_RANGE_MM, or after new damage, that value stands; clear of the tracts
  // the step only echoes the held amplitude, so the earlier value stands.
  const allowed = step.nextMonitoring?.mepAmplitudePct;
  const distMm = step.nextMonitoring?.nearestMotorDistMm;
  const clear = allowed >= CLEAR_OF_TRACTS_MEP_PCT && (distMm == null || distMm >= MOTOR_TRACT_RANGE_MM);
  const mepBeforeDropPct = !a.hypotensionMepDrop || allowed == null ? a.mepBeforeDropPct
    : clear ? Math.max(allowed, a.mepBeforeDropPct ?? allowed) : allowed;
  return withPeaks({
    ...a,
    mepBeforeDropPct,
    painNrs: Number(painNrs.toFixed(3)),
    resectionsWhileBulging: a.resectionsWhileBulging + Number(bulging),
  }, mapOf({ ...a, painNrs }, state.perforatorIschemia?.mapBoostActive));
}

const REQUESTS = {
  local_anesthetic: (a) => ({
    next: { ...a, painNrs: Math.max(0, a.painNrs - 5), localBlockSec: 600 },
    costSec: LOCAL_ANESTHETIC_SEC,
    message: `Local anesthetic to the dura and wound edge (${LOCAL_ANESTHETIC_SEC} s). Pain eases without added sedation.`,
  }),
  opioid_bolus: (a) => ({
    next: { ...a, painNrs: Math.max(0, a.painNrs - 4), sedationPct: Math.min(100, a.sedationPct + 22) },
    message: 'Opioid bolus given. Pain eases; sedation deepens and breathing slows.',
  }),
  lighten_sedation: (a) => ({
    next: { ...a, sedationPct: Math.max(SEDATION_FLOOR_PCT, a.sedationPct - 30) },
    message: 'Sedation lightened.',
  }),
  coach_breathing: (a) => (sedationLevel(a) === 'oversedated'
    ? { reason: 'patient_too_sedated', message: 'The patient is too sedated to follow breathing instructions. Lighten sedation first.' }
    : {
        next: { ...a, etco2MmHg: Math.max(34, a.etco2MmHg - 8) },
        message: 'Patient coached to take slow deep breaths. EtCO₂ falls.',
      }),
  vasopressor: (a) => (a.pressorSec > 0
    ? { reason: 'vasopressor_already_running', message: 'Vasopressor support is already running.' }
    : { next: { ...a, pressorSec: 180 }, message: 'Vasopressor support started. MAP rises.' }),
};

/** Apply one request to the anesthesiologist. Returns { anesthesia, costSec, message } or { reason, message }. */
export function applyAnesthesiaRequest(state, request) {
  if (!ANESTHESIA_REQUESTS.includes(request)) return { reason: 'unknown_request' };
  const a = anesthesiaOf(state);
  const outcome = REQUESTS[request](a);
  if (!outcome.next) return outcome;
  const next = {
    ...outcome.next,
    requests: [...a.requests, { timeSec: state.elapsedSec, request }],
  };
  return {
    anesthesia: withPeaks(next, mapOf(next, state.perforatorIschemia?.mapBoostActive)),
    costSec: outcome.costSec ?? 0,
    message: outcome.message,
  };
}

export const CONFOUND_MESSAGES = Object.freeze({
  pain: 'The patient is in severe pain and cannot attend to the task. This response cannot be attributed to the stimulation site.',
  sedation: 'The patient is drowsy from sedation; slow or slurred answers are not time-locked to the stimulation. This response cannot be attributed to the site.',
});

/** Why an excluded trial cannot be used: the patient's state, else the afterdischarge. */
export function excludedTrialMessage(trial, use) {
  return CONFOUND_MESSAGES[trial?.stateConfound]
    ?? `Afterdischarges can spread beyond the stimulation site. This response cannot be ${use}.`;
}

/** While low pressure holds the dMEP down, an aspiration step cannot raise it. */
export function holdHypotensionMep(state, monitoring) {
  const held = state.monitoring?.mepAmplitudePct;
  if (!state.anesthesia?.hypotensionMepDrop || !(monitoring.mepAmplitudePct > held)) return monitoring;
  return {
    ...monitoring,
    mepAmplitudePct: held,
    mepStatus: held <= 50 ? 'critical' : held < 80 ? 'warning' : 'stable',
    mepHistory: [...monitoring.mepHistory.slice(0, -1), { ...monitoring.mepHistory.at(-1), pct: held }],
  };
}

/** Why an awake task trial cannot be read right now: 'pain', 'sedation' or null. */
export function patientStateConfound(state) {
  const a = anesthesiaOf(state);
  if (a.painNrs >= SEVERE_PAIN_NRS) return 'pain';
  return sedationLevel(a) === 'cooperative' ? null : 'sedation';
}

/**
 * An awake task needs a cooperative patient. HF motor mapping reads muscle responses
 * and stays valid; a seizure or afterdischarge keeps its own exclusion.
 */
export function applyPatientState(state, result) {
  const confound = patientStateConfound(state);
  if (!confound || result.mode !== 'penfield_60hz' || result.amplitudeMa <= 0) return result;
  // A seizure or afterdischarge keeps its own exclusion and message.
  if (result.seizureTriggered || result.afterdischargeTriggered) return result;
  // A twitch from the corticospinal tract is involuntary and needs no cooperation.
  const tractId = result.hitTractId;
  if (result.deficitTriggered && tractId && isMotorCstTract(tractId, state.scenario?.tract_thresholds?.[tractId])) return result;
  return {
    ...result,
    stateConfound: confound,
    deficitTriggered: false,
    deficitType: null,
    trueDeficit: 'normal',
    responseStatus: confound === 'pain' ? 'pain_distracted' : 'sedation_slowing',
    symptom: CONFOUND_MESSAGES[confound],
    timelineSummary: `Unreadable task trial (${confound === 'pain' ? 'severe pain' : 'patient drowsy from sedation'}, ${result.amplitudeMa.toFixed(1)} mA).`,
    hitTractId: null,
    corticalSiteId: null,
    falseNegative: null,
    probabilisticMiss: false,
    siteTrialUpdate: null,
    meaningfulNegative: false,
    taskAppropriate: true,
  };
}

/** Counters for the debrief, the penalty they cost and one summary sentence (or null). */
export function summarizeAnesthesia(state) {
  const a = anesthesiaOf(state);
  const confoundedTrials = (state.stimHistory ?? []).filter((s) => s.stateConfound).length;
  const clock = (sec) => `${Math.floor(Math.round(sec) / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;
  const findings = [
    [a.severePainSec > 60, 8, `severe untreated pain for ${clock(a.severePainSec)}`],
    [a.oversedatedSec > 60, 6, `oversedated for ${clock(a.oversedatedSec)}`],
    [a.hypercapniaSec > 60, 6, `EtCO₂ at or above ${HYPERCAPNIA_ETCO2_MMHG} mmHg for ${clock(a.hypercapniaSec)} (peak ${a.peakEtco2MmHg})`],
    [a.hypotensionSec > 45, 8, `MAP below ${HYPOTENSION_MAP_MMHG} mmHg for ${clock(a.hypotensionSec)} (nadir ${a.nadirMapMmHg})`],
    [a.resectionsWhileBulging > 0, Math.min(9, a.resectionsWhileBulging * 3), `${a.resectionsWhileBulging} aspiration step${a.resectionsWhileBulging === 1 ? '' : 's'} into a bulging brain`],
    [confoundedTrials > 0, 0, `${confoundedTrials} task trial${confoundedTrials === 1 ? '' : 's'} unreadable because of pain or sedation`],
  ].filter(([hit]) => hit);
  return {
    penalty: findings.reduce((sum, [, pts]) => sum + pts, 0),
    bullet: findings.length ? `Anesthesia. ${findings.map(([, , text]) => text).join('; ')}.` : null,
    breakdown: {
      severePainSec: Math.round(a.severePainSec),
      oversedatedSec: Math.round(a.oversedatedSec),
      hypercapniaSec: Math.round(a.hypercapniaSec),
      hypotensionSec: Math.round(a.hypotensionSec),
      confoundedTrials,
      resectionsWhileBulging: a.resectionsWhileBulging,
      requestCount: a.requests.length,
    },
  };
}

export function exportAnesthesia(state) {
  const a = anesthesiaOf(state);
  return {
    vitalsAtEnd: getVitals(state),
    peakPainNrs: a.peakPainNrs,
    peakSedationPct: a.peakSedationPct,
    peakEtco2MmHg: a.peakEtco2MmHg,
    nadirMapMmHg: a.nadirMapMmHg,
    ...summarizeAnesthesia(state).breakdown,
    requests: a.requests.map((r) => ({ ...r })),
  };
}

const requestTarget = (name) => `[data-anesthesia-request="${name}"]`;

/** The most urgent anesthesia problem and its remedy: { id, text, target }, or null when calm. */
export function vitalsAdvice(state) {
  const a = anesthesiaOf(state);
  const level = sedationLevel(a);
  const lighten = requestTarget('lighten_sedation');
  if (mapOf(a, state.perforatorIschemia?.mapBoostActive) < HYPOTENSION_MAP_MMHG) {
    return { id: 'raise_pressure', target: requestTarget('vasopressor'),
      text: 'MAP is low. Right panel · Anesthesia → Vasopressor, then lighten sedation.' };
  }
  if (level === 'oversedated') {
    return { id: 'lighten_sedation', target: lighten,
      text: 'The patient is oversedated and cannot follow tasks or breathing instructions. Right panel · Anesthesia → Lighten sedation.' };
  }
  if (swellingOf(a, state) >= BULGING_SWELLING_MM) {
    return { id: 'coach_breathing', target: requestTarget('coach_breathing'),
      text: 'EtCO₂ is high and the brain is bulging. Right panel · Anesthesia → Coach breathing before aspirating.' };
  }
  if (a.painNrs >= SEVERE_PAIN_NRS) {
    return { id: 'treat_pain', target: requestTarget('local_anesthetic'),
      text: 'Severe pain: task trials are unreadable. Right panel · Anesthesia → Local anesthetic (costs awake time) or Opioid bolus (sedates).' };
  }
  if (level === 'drowsy') {
    return { id: 'lighten_sedation', target: lighten,
      text: 'The patient is drowsy; slowed answers are not site-specific. Right panel · Anesthesia → Lighten sedation.' };
  }
  return null;
}
