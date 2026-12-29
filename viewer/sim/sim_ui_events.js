// FSM event handler bridge for the Hodos Awake Mapping Simulator.
// Translates accepted and rejected FSM events into UI, audio, and 3D viewport side effects.

import { vitalsAdvice } from './sim_anesthesia.js';
import { getEmgRecruitment } from './sim_emg.js';
import { getDulipTaskById } from './sim_dulip.js';

export function createEventHandlers({
  preopUi,
  consoleUi,
  patientUi,
  debriefUi,
  simAudio,
  getViewport,
  announce,
}) {
  function handleRejectedEvent(event) {
    if (event.type === 'ANESTHESIA_REQUEST_REJECTED') {
      if (event.message) consoleUi.showAlert(event.message, 'warn', 4000);
    } else if (event.reason === 'resection_paused_for_perfusion') {
      consoleUi.showAlert(event.message, 'info', 2200);
    } else if (event.reason === 'budget_exceeded') {
      announce(preopUi.showBudgetError(event.totalCostSec, event.budgetSec));
    } else if (event.reason === 'locked_in_graded_mode' || event.reason === 'xray_locked_in_graded_mode') {
      consoleUi.showAlert('X-Ray HCP1065 tracts are locked during active Graded stages. Switch to Practice Mode or complete Debrief.', 'info', 3500);
    } else if (event.reason === 'patient_in_ictal_or_recovery_state' || event.reason === 'blocked_during_seizure' || event.reason === 'blocked_during_afterdischarge') {
      consoleUi.showAlert(`Action blocked while patient is in ${event.simState || 'AD/Seizure'} state. Apply Cold Ringer's Irrigation first.`, 'warn', 3500);
    } else if (event.reason === 'case_already_closed' || event.stage === 'DEBRIEF') {
      consoleUi.showAlert('Case closed in Debrief — start a new case or retry to map.', 'info', 3500);
    } else if (event.reason === 'resection_requires_stage_3' || event.reason === 'not_in_subcortical_resection' || event.stage === 'CORTICAL_MAPPING') {
      consoleUi.showAlert('Resection aspirator is locked during Cortical Mapping — advance to Stage 3 (Subcortical Resection) first.', 'info', 3500);
    } else if (event.reason === 'already_stimulating') {
      consoleUi.showAlert('Stimulation in progress. Wait for the response window.', 'info', 2000);
    } else if (event.reason === 'invalid_point3') {
      consoleUi.showAlert('That point is off the cortical surface. Click the exposed cortex.', 'info', 2500);
    } else if (event.reason === 'not_in_active_surgical_stage') {
      consoleUi.showAlert('Complete Pre-Op Battery selection before stimulating or resecting.', 'info', 3000);
    } else if (event.type === 'TAG_BLOCKED_AD' || event.reason === 'invalid_during_afterdischarge') {
      const msg = event.message || 'Afterdischarges can spread beyond the stimulation site. This response cannot be logged as a sterile tag.';
      consoleUi.showAlert(msg, 'warn', 5000);
      announce(msg);
    }
  }

  let alertedAdviceId = null;

  function handleAcceptedEvent(prevState, nextState, event) {
    const viewport = getViewport();
    const lastTrial = event.type === 'AWAKE_WINDOW_EXPIRED' && prevState.simState === 'STIMULATING'
      && event.result?.trueDeficit;
    if (prevState.simState === 'STIMULATING' && nextState.simState !== 'STIMULATING') {
      simAudio.stopStimMonitor();
      consoleUi.releaseEmg();
      if (event.type !== 'STIMULATION_COMPLETED' && !lastTrial) patientUi.cancelLiveSpeech();
    }
    const advice = nextState.stage === 'DEBRIEF' ? null : vitalsAdvice(nextState);
    const alarmShown = nextState.simState === 'AFTERDISCHARGE' || nextState.simState === 'SEIZURE';
    // Advice that first appears under a seizure or afterdischarge banner waits for it to clear.
    if (!advice) alertedAdviceId = null;
    else if (!alarmShown && advice.id !== alertedAdviceId) {
      alertedAdviceId = advice.id;
      if (event.type !== 'ANESTHESIA_REQUESTED') consoleUi.showAlert(advice.text, 'warn', 6000);
    }
    switch (event.type) {
      case 'BATTERY_SELECTED':
        patientUi.resetTrial(nextState);
        viewport?.setAmplitudeMa(nextState.stimulator.amplitudeMa, nextState.stimulator.pulseWidthUs);
        patientUi.appendFeedEntry(nextState, {
          kind: 'event',
          meta: `Battery confirmed (${event.totalCostSec}s / ${event.budgetSec}s)`,
          text: `Patient awake and comfortable. Starting Cortical Mapping at ${nextState.stimulator.amplitudeMa.toFixed(1)} mA with ${getDulipTaskById(nextState.activeTaskId)?.name ?? nextState.activeTaskId}.`,
          statusLabel: 'Awake',
          statusKind: 'normal',
        });
        announce('Cortical mapping started.');
        break;

      case 'THRESHOLD_LOCKED':
        viewport?.setAmplitudeMa(nextState.stimulator.amplitudeMa, nextState.stimulator.pulseWidthUs);
        patientUi.appendFeedEntry(nextState, {
          kind: 'event',
          meta: 'Threshold Calibration',
          text: `Working cortical mapping threshold locked at ${nextState.calibration.workingThresholdMa.toFixed(1)} mA.`,
        });
        announce(`Working threshold locked at ${nextState.calibration.workingThresholdMa.toFixed(1)} milliamps.`);
        break;

      case 'RESPONSE_CLASSIFIED': {
        const label = patientUi.handleClassificationEvent(nextState, event.classification);
        announce(`Classified response as ${label}.`);
        break;
      }

      case 'STAGE_ADVANCED':
      case 'CAVITY_CLOSED':
        if (nextState.stage === 'SUBCORTICAL_RESECTION') {
          patientUi.appendFeedEntry(nextState, {
            kind: 'event',
            meta: 'Stage 3 · Subcortical Resection',
            text: 'Entering white-matter resection corridor. Watch for a dMEP drop to ≤50% of baseline and progressive Brain Shift while mapping subcortical limits.',
            statusLabel: 'Resecting',
            statusKind: 'normal',
          });
          announce('Entered Subcortical Resection stage.');
        } else if (nextState.stage === 'DEBRIEF') {
          debriefUi.enterDebrief(nextState);
          viewport?.setReplayFrame(null);
          viewport?.setBrainShift(nextState.brainShift?.vectorMm || [0, 0, 0]);
          viewport?.setDebriefReveal(true, nextState.tractDamage);
          viewport?.setXrayVisible(true);
          patientUi.appendFeedEntry(nextState, {
            kind: 'event',
            meta: 'Stage 4 · Debrief',
            text: `Cavity closed at ${nextState.eorPercent}% EoR. Inspect the resection against HCP1065 atlas streamlines.`,
            statusLabel: `Grade ${nextState.debrief?.grade ?? '—'}`,
            statusKind: 'normal',
          });
          announce(`Case closed. Composite score ${nextState.debrief?.overall ?? 0} out of 100.`);
        }
        break;

      case 'MODE_CHANGED':
        viewport?.setXrayVisible(nextState.xrayVisible);
        viewport?.setGradedMode?.(nextState.mode === 'graded');
        break;

      case 'MODE_SWITCH_RESET':
        debriefUi.reset();
        preopUi.reset(nextState.scenario);
        patientUi.reset(nextState.seed);
        consoleUi.hideAlert();
        consoleUi.resetEcog();
        viewport?.setReplayFrame(null);
        viewport?.setBrainShift([0, 0, 0]);
        viewport?.setDebriefReveal(false);
        viewport?.setGradedMode?.(nextState.mode === 'graded');
        viewport?.setXrayVisible(false);
        viewport?.updateResectedVoxels([]);
        viewport?.syncTags([]);
        viewport?.setStimVisualState('IDLE');
        consoleUi.showAlert('Switched to Graded Mode mid-case — restarted at Stage 1 with a fresh session.', 'info', 4000);
        break;

      case 'TOOL_CHANGED':
      case 'STIMULATOR_UPDATED':
        viewport?.setTool(nextState.tool);
        viewport?.setAmplitudeMa(nextState.stimulator.amplitudeMa, nextState.stimulator.pulseWidthUs);
        break;

      case 'TASK_CHANGED':
        patientUi.resetTrial(nextState);
        break;

      case 'STIMULATION_STARTED': {
        viewport?.setStimVisualState('STIMULATING', event.point3);
        patientUi.previewStimulation(event.preview, nextState);
        if (event.amplitudeMa > 0) {
          const recruitment = getEmgRecruitment(event.preview, nextState.scenario);
          consoleUi.triggerEmg(recruitment);
          simAudio.startStimMonitor(event, recruitment);
        }
        break;
      }

      case 'PERFUSION_INTERVENTION':
        consoleUi.showAlert(event.message, 'info', 3500);
        announce(event.message);
        break;

      case 'STIMULATION_COMPLETED': {
        const res = event.result;
        viewport?.setStimVisualState(nextState.simState, res.point3);
        if (res.seizureTriggered) {
          simAudio.playSeizureAlarm();
          consoleUi.flashSeizureDelta();
          consoleUi.showAlert('FOCAL SEIZURE! Stimulated through active afterdischarges (−10:00 awake window).', 'seizure', 0);
          patientUi.appendFeedEntry(nextState, {
            kind: 'deficit',
            meta: `SEIZURE · ${res.amplitudeMa.toFixed(1)} mA`,
            text: 'Focal motor/cortical seizure triggered! Awake window reduced by 10:00 and patient fatigue surged.',
            statusLabel: 'SEIZURE',
            statusKind: 'deficit',
          });
          patientUi.handleStimulationResult(res, nextState);
          announce('Focal seizure triggered. Ten minutes lost from awake window.');
          break;
        }
        if (res.afterdischargeTriggered) {
          simAudio.playAdAlarm();
          consoleUi.showAlert('ECoG afterdischarge · 3 Hz spike-and-wave activity.', 'warn', 0);
          patientUi.appendFeedEntry(nextState, {
            kind: 'event',
            meta: `AD Alert · ${res.amplitudeMa.toFixed(1)} mA · ${res.durationSec.toFixed(1)}s`,
            text: 'Rhythmic 3 Hz spike-and-wave afterdischarges propagating on ECoG.',
            statusLabel: 'AD Active',
            statusKind: 'hesitation',
          });
          announce('ECoG afterdischarge detected.');
        }
        patientUi.handleStimulationResult(res, nextState);
        break;
      }

      case 'COLD_IRRIGATION_APPLIED': {
        viewport?.triggerIrrigationEffect(prevState.lastStimResult?.point3);
        viewport?.setStimVisualState(nextState.simState);
        simAudio.playIrrigationCue();
        const hadAd = Boolean(event.hadActiveAd ?? event.clearedAfterdischarge);
        consoleUi.showAlert(
          hadAd
            ? 'Cold Ringer\'s Irrigation applied — afterdischarges cleared, step down current by −0.5 mA.'
            : 'Prophylactic cold irrigation applied (no active AD).',
          'info',
          3500,
        );
        const irrVal = Math.round(event.corticalIrritability ?? nextState.corticalIrritability ?? 0);
        patientUi.appendFeedEntry(nextState, {
          kind: 'event',
          meta: 'Cold Ringer\'s Irrigation',
          text: hadAd
            ? `Afterdischarges aborted (${event.adRecognitionSec?.toFixed(1) ?? '0.0'}s response). Cortical irritability reduced to ${irrVal}%.`
            : `Prophylactic cold irrigation (no active AD). Cortical irritability ${irrVal}%.`,
          statusLabel: hadAd ? 'Cooling' : 'Prophylactic',
          statusKind: 'normal',
        });
        announce('Cold Ringers irrigation applied.');
        break;
      }

      case 'TAG_PLACED':
        viewport?.syncTags(nextState.tags);
        patientUi.appendFeedEntry(nextState, {
          kind: 'event',
          meta: `Sterile Tag #${event.tag.number}`,
          text: `Marked "${event.tag.label}"${(nextState.mode === 'practice' && event.tag.confirmed) ? ' (2/3 confirmed site)' : ''}.`,
        });
        announce(`Placed sterile tag ${event.tag.number}: ${event.tag.label}.`);
        break;

      case 'TAG_REMOVED':
        viewport?.syncTags(nextState.tags);
        break;

      case 'VOXELS_RESECTED':
        viewport?.updateResectedVoxels(nextState.resectedVoxelIds);
        viewport?.setBrainShift(nextState.brainShift?.vectorMm || [0, 0, 0]);
        if (event.noTumorHit || event.removedCount === 0) {
          consoleUi.showAlert(event.message || 'No tumor voxels at this site — position aspirator inside the lesion cavity.', 'info', 2800);
        } else if (event.removedCount > 0) {
          const breach = event.criticalBreaches?.length
            ? nextState.mode === 'graded'
              ? ' First contact with a simulated critical pathway.'
              : ` WARNING: ${event.criticalBreaches.map((b) => `${b.label} ${b.percent}%`).join(', ')} atlas streamline overlap.`
            : '';
          if (nextState.monitoring?.ischemiaAlarm) {
            consoleUi.showAlert(`Direct Cortical MEP (Strip) drop to ${Math.round(nextState.monitoring.mepAmplitudePct)}% (≤50% of baseline). Pause and assess the cause. Review the MAP control.${breach}`, 'seizure', 4500);
          } else if (event.criticalBreaches?.length) {
            consoleUi.showAlert(breach.trim(), 'seizure', 4500);
          } else if (nextState.monitoring?.mepStatus === 'warning') {
            consoleUi.showAlert(`Direct Cortical MEP (Strip) warning (${Math.round(nextState.monitoring.mepAmplitudePct)}% of baseline).`, 'warn', 3500);
          }
          patientUi.appendFeedEntry(nextState, {
            kind: event.criticalBreaches?.length || nextState.monitoring?.mepStatus === 'critical' ? 'deficit' : 'normal',
            meta: `Aspirator · EoR ${event.eorPercent}% · Shift ${(nextState.brainShift?.magnitudeMm ?? 0).toFixed(1)} mm`,
            text: `Resected ${event.removedCount} tumor voxel${event.removedCount === 1 ? '' : 's'} (${nextState.resectedVoxelIds.length}/${nextState.voxels.length}).${breach}`,
            statusLabel: `EoR ${event.eorPercent}%`,
            statusKind: event.criticalBreaches?.length ? 'deficit' : 'normal',
          });
        }
        break;

      case 'HEMOSTASIS_APPLIED':
        consoleUi.showAlert(event.message, event.perforatorInjury ? 'seizure' : 'info', event.perforatorInjury ? 6500 : 3000);
        patientUi.appendFeedEntry(nextState, {
          kind: event.perforatorInjury ? 'deficit' : 'event',
          meta: 'Hemostasis',
          text: event.message,
        });
        break;

      case 'ANESTHESIA_REQUESTED':
        consoleUi.showAlert(event.message, 'info', 3500);
        patientUi.appendFeedEntry(nextState, { kind: 'event', meta: 'Anesthesia', text: event.message });
        announce(event.message);
        break;

      case 'XRAY_TOGGLED':
        viewport?.setXrayVisible(nextState.xrayVisible);
        break;

      case 'TIME_TICKED':
      case 'AWAKE_WINDOW_EXPIRED':
        if (prevState.simState !== nextState.simState) {
          viewport?.setStimVisualState(nextState.simState);
          if (nextState.simState === 'SEIZURE') {
            simAudio.playSeizureAlarm();
            consoleUi.flashSeizureDelta();
            consoleUi.showAlert('Un-irrigated afterdischarges evolved into a FOCAL SEIZURE (−10:00 awake window)!', 'seizure', 0);
          }
        }
        if (nextState.stage === 'DEBRIEF' && prevState.stage !== 'DEBRIEF') {
          const observation = lastTrial ? patientUi.handleStimulationResult(event.result, nextState) : null;
          debriefUi.enterDebrief(nextState, observation);
          viewport?.setReplayFrame(null);
          viewport?.setBrainShift(nextState.brainShift?.vectorMm || [0, 0, 0]);
          viewport?.setDebriefReveal(true, nextState.tractDamage);
          viewport?.setXrayVisible(true);
          consoleUi.showAlert('Awake window expired — case automatically closed for Debrief.', 'warn', 5000);
        }
        break;

      default:
        break;
    }
  }

  return { handleRejectedEvent, handleAcceptedEvent };
}
