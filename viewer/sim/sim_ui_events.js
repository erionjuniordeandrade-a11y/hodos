// FSM event handler bridge for the Hodos Awake Mapping Simulator.
// Translates accepted and rejected FSM events into UI, audio, and 3D viewport side effects.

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
    if (event.reason === 'budget_exceeded') {
      announce(preopUi.showBudgetError(event.totalCostSec, event.budgetSec));
    } else if (event.reason === 'locked_in_graded_mode' || event.reason === 'xray_locked_in_graded_mode') {
      consoleUi.showAlert('X-Ray HCP1065 tracts are locked during active Graded stages. Switch to Practice Mode or complete Debrief.', 'info', 3500);
    } else if (event.reason === 'patient_in_ictal_or_recovery_state') {
      consoleUi.showAlert(`Stimulation blocked while patient is in ${event.simState} state.`, 'warn', 3000);
    } else if (event.reason === 'not_in_active_surgical_stage') {
      consoleUi.showAlert('Complete Pre-Op Battery selection before stimulating or resecting.', 'info', 3000);
    }
  }

  function handleAcceptedEvent(prevState, nextState, event) {
    const viewport = getViewport();
    switch (event.type) {
      case 'BATTERY_SELECTED':
        patientUi.resetTrial(nextState);
        viewport?.setAmplitudeMa(nextState.stimulator.amplitudeMa);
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
        viewport?.setAmplitudeMa(nextState.stimulator.amplitudeMa);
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
            text: 'Entering white-matter resection corridor. Watch Continuous MEP surveillance and progressive Brain Shift while mapping subcortical limits.',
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
            text: `Cavity closed at ${nextState.eorPercent}% EoR. X-Ray HCP1065 tracts revealed for ground-truth audit.`,
            statusLabel: `Grade ${nextState.debrief?.grade ?? '—'}`,
            statusKind: 'normal',
          });
          announce(`Case closed. Composite score ${nextState.debrief?.overall ?? 0} out of 100.`);
        }
        break;

      case 'MODE_CHANGED':
        viewport?.setXrayVisible(nextState.xrayVisible);
        break;

      case 'TOOL_CHANGED':
        viewport?.setTool(nextState.tool);
        viewport?.setAmplitudeMa(nextState.stimulator.amplitudeMa);
        break;

      case 'STIMULATOR_UPDATED':
        viewport?.setAmplitudeMa(nextState.stimulator.amplitudeMa);
        break;

      case 'TASK_CHANGED':
        patientUi.resetTrial(nextState);
        break;

      case 'STIMULATION_STARTED':
        viewport?.setStimVisualState('STIMULATING', event.point3);
        simAudio.playStimHum({ mode: event.mode, durationMs: 320 });
        break;

      case 'STIMULATION_COMPLETED': {
        const res = event.result;
        viewport?.setStimVisualState(nextState.simState, res.point3);
        if (res.seizureTriggered) {
          simAudio.playSeizureAlarm();
          consoleUi.flashSeizureDelta();
          consoleUi.showAlert('FOCAL SEIZURE! Stimulated through active afterdischarges (−10:00 awake window). Hold all instruments.', 'seizure', 0);
          patientUi.appendFeedEntry(nextState, {
            kind: 'deficit',
            meta: `SEIZURE · ${res.amplitudeMa.toFixed(1)} mA`,
            text: 'Focal motor/cortical seizure triggered! Awake window reduced by 10:00 and patient fatigue surged. Apply cold Ringer\'s and allow post-ictal recovery.',
            statusLabel: 'SEIZURE',
            statusKind: 'deficit',
          });
          announce('Focal seizure triggered. Ten minutes lost from awake window.');
          break;
        }
        if (res.afterdischargeTriggered) {
          simAudio.playAdAlarm();
          consoleUi.showAlert('ECoG AFTERDISCHARGE! Do NOT restimulate — click Cold Ringer\'s Irrigation immediately.', 'warn', 0);
          patientUi.appendFeedEntry(nextState, {
            kind: 'event',
            meta: `AD Alert · ${res.amplitudeMa.toFixed(1)} mA · ${res.durationSec.toFixed(1)}s`,
            text: 'Rhythmic 3 Hz spike-and-wave afterdischarges propagating on ECoG. Irrigate with ice-cold Ringer\'s before resuming mapping.',
            statusLabel: 'AD Active',
            statusKind: 'hesitation',
          });
          announce('ECoG afterdischarge detected. Apply cold Ringers irrigation.');
        }
        patientUi.handleStimulationResult(res, nextState);
        break;
      }

      case 'COLD_IRRIGATION_APPLIED': {
        viewport?.triggerIrrigationEffect(prevState.lastStimResult?.point3);
        viewport?.setStimVisualState(nextState.simState);
        simAudio.playIrrigationCue();
        consoleUi.showAlert('Cold Ringer\'s Irrigation applied — afterdischarges cleared, cortex cooling.', 'info', 3500);
        const irrVal = Math.round(event.corticalIrritability ?? nextState.corticalIrritability ?? 0);
        patientUi.appendFeedEntry(nextState, {
          kind: 'event',
          meta: 'Cold Ringer\'s Irrigation',
          text: event.clearedAfterdischarge
            ? `Afterdischarges aborted (${event.adRecognitionSec?.toFixed(1) ?? '0.0'}s response). Cortical irritability reduced to ${irrVal}%.`
            : `Preventive cortical cooling applied. Irritability reduced to ${irrVal}%.`,
          statusLabel: 'Cooling',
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
          text: `Marked "${event.tag.label}"${event.tag.confirmed ? ' (2/3 confirmed site)' : ''}.`,
        });
        announce(`Placed sterile tag ${event.tag.number}: ${event.tag.label}.`);
        break;

      case 'TAG_REMOVED':
        viewport?.syncTags(nextState.tags);
        break;

      case 'VOXELS_RESECTED':
        viewport?.updateResectedVoxels(nextState.resectedVoxelIds);
        viewport?.setBrainShift(nextState.brainShift?.vectorMm || [0, 0, 0]);
        if (event.removedCount > 0) {
          const breach = event.criticalBreaches?.length
            ? ` WARNING: ${event.criticalBreaches.map((b) => `${b.label} ${b.percent}%`).join(', ')} exposed.`
            : '';
          if (event.criticalBreaches?.length) {
            consoleUi.showAlert(`Eloquent tract warning: ${event.criticalBreaches.map((b) => b.label).join(', ')} margin breached!`, 'seizure', 4500);
          } else if (nextState.monitoring?.mepStatus === 'critical') {
            consoleUi.showAlert(`Continuous MEP drop to ${Math.round(nextState.monitoring.mepAmplitudePct)}% — halt resection and map CST!`, 'seizure', 4500);
          } else if (nextState.monitoring?.mepStatus === 'warning') {
            consoleUi.showAlert(`Continuous MEP warning (${Math.round(nextState.monitoring.mepAmplitudePct)}%) — approaching pyramidal tract.`, 'warn', 3500);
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

      case 'XRAY_TOGGLED':
        viewport?.setXrayVisible(nextState.xrayVisible);
        break;

      case 'TIME_TICKED':
        if (prevState.simState !== nextState.simState) {
          viewport?.setStimVisualState(nextState.simState);
        }
        break;

      default:
        break;
    }
  }

  return { handleRejectedEvent, handleAcceptedEvent };
}
