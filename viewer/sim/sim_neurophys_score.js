// Post-Case Debrief Scorecard: Onco-Functional Balance, Mapping Efficiency,
// Task Appropriateness, Complication Management, and Blind Diagnostic Accuracy.
// Pure browser-native ESM; zero DOM dependencies.

import { isExcludedTrial } from './sim_dulip_responses.js';
import { summarizeAnesthesia } from './sim_anesthesia.js';
import { summarizeBaseline } from './sim_baseline.js';
import {
  CRITICAL_TRANSECTION_LIMIT,
  SEIZURE_TIME_PENALTY_SEC,
  clamp,
} from './sim_neurophys_core.js';

/**
 * Compute the Post-Case Debrief Scorecard (0-100 each + rich breakdown).
 */
export function computeDebriefScore(state) {
  const scenario = state.scenario ?? {};
  const tractThresholds = scenario.tract_thresholds ?? {};
  const voxels = state.voxels ?? [];
  const resectedCount = (state.resectedVoxelIds ?? []).length;
  const totalVoxels = voxels.length;
  const eorPercent = totalVoxels > 0 ? Number(((resectedCount / totalVoxels) * 100).toFixed(1)) : 0;

  // ---- 1. Onco-Functional Balance (0-100) ----
  const tractDamageSummary = {};
  const criticalBreaches = [];
  let transectionPenalty = 0;

  // Streamline intersections are a property of this exercise, not an
  // estimate of patient axon loss. Keep the old >20% field for log readers
  // only. There is no unpenalized interval or step at that fraction.
  const tractIds = new Set([...Object.keys(tractThresholds), ...Object.keys(state.tractDamage ?? {})]);
  for (const tractId of tractIds) {
    const dmg = state.tractDamage?.[tractId];
    const cfg = tractThresholds[tractId] ?? dmg ?? {};
    const fraction = dmg?.fraction ?? 0;
    const percent = Number((fraction * 100).toFixed(2));
    const critical = cfg.critical !== false;
    const label = cfg.label ?? tractId;
    tractDamageSummary[tractId] = {
      tractId, label, critical, fraction, percent,
      breached20Pct: fraction > CRITICAL_TRANSECTION_LIMIT,
    };
    if (fraction <= 0) continue;
    // Fictional teaching points. A critical overlap incurs a fixed cost
    // plus a graded cost that increases with the sampled fraction.
    transectionPenalty += critical ? 20 + 125 * fraction : 5 + 35 * fraction;
    if (critical) criticalBreaches.push({ tractId, label, percent });
  }

  // The game rewards stopping short of complete removal. This is not a clinical EoR target.
  const oncoBase = eorPercent >= 75
    ? Math.min(100, 95 + ((eorPercent - 75) / 10) * 5)
    : (eorPercent / 75) * 95;
  const oncoFunctionalScore = Math.round(clamp(oncoBase - transectionPenalty, 0, 100));

  // ---- 2. Mapping Efficiency (0-100) ----
  const stimHistory = state.stimHistory ?? [];
  const totalStimulations = stimHistory.length;
  const siteTrials = Object.values(state.siteTrials ?? {});
  const confirmedSites = siteTrials.filter((s) => s.confirmed).length;
  const positiveHits = stimHistory.filter((s) => s.deficitTriggered && !isExcludedTrial(s)).length;
  const meaningfulNegatives = stimHistory.filter((s) => s.meaningfulNegative && !isExcludedTrial(s)).length;
  const tagsPlaced = (state.tags ?? []).length;
  const baseline = summarizeBaseline(state);
  // A normal observation describes one task, never blanket clearance.
  // Count a matching useful trial once even if several tags point to it.
  const creditedTrials = new Set();
  const creditedTags = (state.tags ?? []).filter(tag => {
    if (baseline.baselineTags.includes(tag)) return false;
    if (!tag.observationOnly && tag.classifiedDeficit !== 'normal') return true;
    const trial = stimHistory[tag.stimIndex];
    if (!trial?.meaningfulNegative || isExcludedTrial(trial) || trial.activeTaskId !== tag.taskId
        || creditedTrials.has(tag.stimIndex)) return false;
    creditedTrials.add(tag.stimIndex);
    return true;
  }).length;

  let redundantStimulations = 0;
  for (const site of siteTrials) {
    if (site.totalTrials > 3) {
      redundantStimulations += site.totalTrials - 3;
    }
  }

  let mappingEfficiencyScore = 0;
  let carpetBombingPenalty = 0;
  const skippedRampPenalty = Boolean(state.calibration?.skippedRampPenalty);
  const rampPenaltyPts = skippedRampPenalty ? 8 : 0;
  if (totalStimulations > 0) {
    const usefulStimulations = Math.min(totalStimulations, positiveHits + meaningfulNegatives);
    const usefulRatio = usefulStimulations / totalStimulations;
    const confirmBonus = confirmedSites > 0 ? Math.min(15, confirmedSites * 7.5) : 0;
    const tagBonus = Math.min(10, creditedTags * 5);
    carpetBombingPenalty =
      (totalStimulations > 25 ? (totalStimulations - 25) * 3 : 0) +
      redundantStimulations * 4;
    mappingEfficiencyScore = Math.round(
      clamp(usefulRatio * 75 + confirmBonus + tagBonus - carpetBombingPenalty - rampPenaltyPts - baseline.penalty, 0, 100)
    );
  }

  const didNothing = resectedCount === 0 && confirmedSites === 0;
  const unmappedResection = resectedCount > 0 && (!state.calibration?.calibrated || (confirmedSites === 0 && creditedTags === 0));
  if (didNothing || unmappedResection) {
    mappingEfficiencyScore = Math.min(mappingEfficiencyScore, 15);
  }

  // ---- 3. Task Appropriateness (0-100) ----
  const resectionHistory = state.resectionHistory ?? [];
  const falseNegatives = state.falseNegatives ?? [];
  const evaluatedActions = [
    ...stimHistory.filter((s) => !s.stateConfound).map((s) => s.taskAppropriate !== false),
    ...resectionHistory.map((r) => r.taskAppropriate !== false),
  ];
  const totalEvaluatedActions = evaluatedActions.length;
  const appropriateActions = evaluatedActions.filter(Boolean).length;

  const recommendedTasks = scenario.recommended_tasks ?? [];
  const selectedSet = new Set(state.selectedTaskIds ?? []);
  const batteryCoveragePct = recommendedTasks.length > 0
    ? Number(((recommendedTasks.filter((t) => selectedSet.has(t)).length / recommendedTasks.length) * 100).toFixed(1))
    : 100;

  let taskAppropriatenessScore;
  if (totalEvaluatedActions === 0) {
    taskAppropriatenessScore = Math.round(batteryCoveragePct);
  } else {
    const actionRatio = (appropriateActions / totalEvaluatedActions) * 100;
    const fnPenalty = falseNegatives.length * 12;
    taskAppropriatenessScore = Math.round(
      clamp(actionRatio * 0.8 + batteryCoveragePct * 0.2 - fnPenalty, 0, 100)
    );
  }

  // ---- 4. Complication Management (0-100) ----
  const comp = state.complications ?? {};
  const afterdischarges = comp.afterdischarges ?? [];
  const seizures = comp.seizures ?? [];
  const irrigations = comp.irrigations ?? [];
  const peakIrritability = Number(comp.peakIrritability ?? state.corticalIrritability ?? 0);

  const adResponses = irrigations
    .filter((i) => Number.isFinite(i.adRecognitionSec))
    .map((i) => i.adRecognitionSec);
  const avgAdRecognitionSec = adResponses.length > 0
    ? Number((adResponses.reduce((a, b) => a + b, 0) / adResponses.length).toFixed(1))
    : null;

  const { bleedsTriggered = 0, bleedsControlled = 0, perforatorCauterized = 0 } = state.hemostasis ?? {};
  const uncontrolledBleeds = Math.max(0, bleedsTriggered - bleedsControlled);
  let compScore = 100;
  if (bleedsTriggered > 0) compScore -= perforatorCauterized * 30 + uncontrolledBleeds * 15;
  compScore -= seizures.length * 35;
  const unresolvedAd = comp.activeAdStartedAtSec != null;
  if (unresolvedAd) compScore -= 15;
  const irrigatedAdCount = adResponses.length;
  const fastIrrigations = adResponses.filter((sec) => sec <= 5).length;
  const slowIrrigations = adResponses.filter((sec) => sec > 10).length;
  compScore -= Math.max(0, afterdischarges.length - fastIrrigations) * 5;
  compScore -= slowIrrigations * 6;
  if (peakIrritability > 85 && seizures.length === 0) compScore -= 5;
  if (skippedRampPenalty) compScore -= 8;
  const highFatigue = Number(state.fatigue ?? 0) > 70;
  const awakeExpired = Number(state.awakeTimeRemainingSec ?? 1) <= 0;
  if (highFatigue) compScore -= 10;
  if (awakeExpired) compScore -= 15;
  const anesthesia = summarizeAnesthesia(state);
  compScore -= anesthesia.penalty;

  const complicationManagementScore = Math.round(clamp(compScore, 0, 100));

  // ---- 5. Blind Diagnostic Accuracy ("Call the Deficit") ----
  const rawClassifications = Array.isArray(state.classifications) ? state.classifications : [];
  const classifications = rawClassifications.filter((c) => {
    const stim = Number.isInteger(c.stimIndex) ? stimHistory[c.stimIndex] : null;
    return !isExcludedTrial(stim);
  });
  const positiveValidTrials = positiveHits;
  const diagTotal = classifications.length;
  const diagCorrect = classifications.filter((c) => Boolean(c.correct)).length;
  const diagMistakes = classifications
    .filter((c) => !c.correct)
    .map((c) => ({
      timeSec: c.timeSec,
      expected: c.trueDeficit,
      called: c.classifiedDeficit,
      tractId: c.tractId ?? null,
    }));
  const diagnosticAccuracyScore = diagTotal > 0 ? Math.round((diagCorrect / diagTotal) * 100) : 0;
  const includeDiagnostic = diagTotal > 0 || positiveValidTrials > 0;

  // ---- Overall weighted score ----
  let overall = includeDiagnostic
    ? Math.round(
        oncoFunctionalScore * 0.30 +
        mappingEfficiencyScore * 0.15 +
        taskAppropriatenessScore * 0.20 +
        complicationManagementScore * 0.20 +
        diagnosticAccuracyScore * 0.15
      )
    : Math.round(
        oncoFunctionalScore * 0.35 +
        mappingEfficiencyScore * 0.20 +
        taskAppropriatenessScore * 0.25 +
        complicationManagementScore * 0.20
      );
  if (criticalBreaches.length) overall = Math.min(overall, 79);
  if (didNothing) overall = Math.min(overall, 25);
  if (unmappedResection) overall = Math.min(overall, 45);

  const grade =
    overall >= 90 ? 'A' :
    overall >= 80 ? 'B' :
    overall >= 70 ? 'C' :
    overall >= 60 ? 'D' : 'F';

  const summaryBullets = [];
  if (bleedsTriggered > 0) {
    const injury = perforatorCauterized === 1 ? '1 deep perforator cauterized' : `${perforatorCauterized} deep perforators cauterized`;
    summaryBullets.push(`Hemostasis. ${bleedsControlled} of ${bleedsTriggered} bleeds controlled. ${injury}.`);
  }
  if (unmappedResection) {
    summaryBullets.push(
      'Unmapped resection (failed safety gate): tumor was aspirated without a calibrated cortical threshold and mapped sites. Resection without mapping scores as a failure regardless of extent.'
    );
  }
  const overlap = Object.values(tractDamageSummary).filter(t => t.fraction > 0);
  summaryBullets.push(
    `Extent of resection: ${eorPercent}% (${resectedCount}/${totalVoxels} voxels). ` +
    (overlap.length
      ? `Atlas streamline overlap: ${overlap.map(t => `${t.tractId} ${t.percent}%`).join(', ')}.`
      : 'No sampled streamline overlap recorded.')
  );
  if (criticalBreaches.length) summaryBullets.push('Critical overlap limits this exercise score to 79. Review the first contact in replay.');
  if (tractThresholds.ILF_L?.validTasks?.includes('reading_aloud')) {
    const trials = stimHistory.filter(t => t.activeTaskId === 'reading_aloud' && t.mode === 'penfield_60hz'
      && t.amplitudeMa > 0 && !isExcludedTrial(t) && !t.baselineError && !t.falseNegative);
    const kinds = new Set(trials.map(t => t.readingKind));
    const missing = ['word', 'pseudoword'].filter(kind => !kinds.has(kind));
    const changes = trials.filter(t => t.deficitTriggered && t.deficitType === 'reading_error').length;
    summaryBullets.push(trials.length
      ? `${trials.length} valid reading trial${trials.length === 1 ? '' : 's'} with ${changes} disruption${changes === 1 ? '' : 's'}. ` +
        (missing.length ? `Add ${missing.join(' and ')} reading. ` : '') +
        'Compare with baseline, fields and naming. These samples cannot localize a single tract or rule out a deficit.'
      : 'Reading remains untested. Compare printed words and pseudowords with baseline. Naming and visual field tasks alone cannot assess reading.');
  }
  const ischemia = state.perforatorIschemia;
  if (ischemia?.nadirPct <= 50) {
    const lastPct = Math.round(state.monitoring?.mepAmplitudePct ?? ischemia.nadirPct);
    const continued = ischemia.unaddressedSteps
      ? ` Resection continued during the alarm (${ischemia.unaddressedSteps} aspiration steps).`
      : '';
    summaryBullets.push(`dMEP nadir ${Math.round(ischemia.nadirPct)}%. At closure: ${lastPct}%.${continued}`);
  }
  if (anesthesia.bullet) summaryBullets.push(anesthesia.bullet);
  if (baseline.bullet) summaryBullets.push(baseline.bullet);
  if (skippedRampPenalty) {
    summaryBullets.push(
      'Skipped cortical threshold calibration ramp (initial cortical stimulation >= 5.0 mA without ramping from <= 2.5 mA).'
    );
  } else if (state.calibration?.calibrated) {
    summaryBullets.push(
      `Cortical threshold calibrated at ${Number(state.calibration.workingThresholdMa).toFixed(1)} mA (${state.calibration.calibrationMethod}).`
    );
  }
  if (diagTotal > 0) {
    summaryBullets.push(
      `Blind deficit diagnostic accuracy: ${diagnosticAccuracyScore}% (${diagCorrect}/${diagTotal} responses called accurately).`
    );
  }
  if (falseNegatives.length > 0) {
    summaryBullets.push(
      `Detected ${falseNegatives.length} false negative mapping event${falseNegatives.length > 1 ? 's' : ''}. Match the stimulation mode and DuLIP task to the pathway being tested.`
    );
  }
  if (seizures.length > 0) {
    summaryBullets.push(
      `${seizures.length} preventable focal seizure${seizures.length > 1 ? 's' : ''} occurred (−${seizures.length * 10} min awake window). Apply Cold Ringer's Irrigation immediately upon ECoG afterdischarges.`
    );
  } else if (irrigatedAdCount > 0) {
    summaryBullets.push(
      `Recognized ECoG afterdischarges and applied Cold Ringer's Irrigation (avg response ${avgAdRecognitionSec}s), preventing intraoperative seizure.`
    );
  }

  return {
    overall,
    grade,
    oncoFunctionalBalance: {
      score: oncoFunctionalScore,
      breakdown: {
        eorPercent,
        resectedVoxels: resectedCount,
        totalVoxels,
        tractDamage: tractDamageSummary,
        criticalBreaches,
        transectionPenalty: Number(transectionPenalty.toFixed(1)),
      },
    },
    mappingEfficiency: {
      score: mappingEfficiencyScore,
      breakdown: {
        totalStimulations,
        positiveHits,
        confirmedSites,
        meaningfulNegatives,
        redundantStimulations,
        tagsPlaced,
        creditedTags,
        baseline: baseline.breakdown,
        carpetBombingPenalty,
        skippedRampPenalty,
        calibrated: Boolean(state.calibration?.calibrated),
        workingThresholdMa: state.calibration?.workingThresholdMa ?? null,
      },
    },
    taskAppropriateness: {
      score: taskAppropriatenessScore,
      breakdown: {
        appropriateActions,
        totalEvaluatedActions,
        batteryCoveragePct,
        falseNegativeCount: falseNegatives.length,
        falseNegatives: falseNegatives.map((fn) => ({ ...fn })),
      },
    },
    complicationManagement: {
      score: complicationManagementScore,
      breakdown: {
        afterdischargeCount: afterdischarges.length,
        irrigationCount: irrigations.length,
        seizureCount: seizures.length,
        bleedsTriggered,
        bleedsControlled,
        perforatorCauterized,
        unresolvedAd,
        avgAdRecognitionSec,
        peakIrritability: Number(peakIrritability.toFixed(1)),
        awakeTimeLostToSeizuresSec: seizures.length * SEIZURE_TIME_PENALTY_SEC,
        skippedRampPenalty,
        anesthesia: anesthesia.breakdown,
      },
    },
    diagnosticAccuracy: {
      score: diagnosticAccuracyScore,
      correct: diagCorrect,
      total: diagTotal,
      mistakes: diagMistakes,
    },
    summaryBullets,
  };
}
