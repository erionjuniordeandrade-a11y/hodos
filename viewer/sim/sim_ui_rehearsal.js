import { createRehearsal, rehearsalTransition, sampleTrial, teamCall, readback, needsCall } from './sim_rehearsal.js';
import { showExchange, showTeamRecord, speechReply } from './sim_rehearsal_view.js';
import { createEcogStrip, createMepMonitor } from './sim_ecog.js';

const $ = id => document.getElementById(id);
const text = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value;
};

export function createRehearsalController({
  getState, dispatch, preopUi, consoleUi, formatClock, simAudio, isReady, isGuided,
}) {
  let flow = createRehearsal();
  let timer;
  const dialog = $('orDialog');
  const ecog = createEcogStrip($('orEcog'));
  const mep = createMepMonitor($('orMep'));

  function audioLabel() {
    const enabled = simAudio.isSpeechEnabled();
    $('orAudio').setAttribute('aria-pressed', String(enabled));
    text('orAudio', enabled ? 'Audio on' : 'Audio off');
  }

  function refreshMri() {
    if (!dialog.open || $('orImages').hidden) return;
    const { rendered } = preopUi.renderTeamMri({
      axialCanvas: $('orAxial'), coronalCanvas: $('orCoronal'), sagittalCanvas: $('orSagittal'), highRes: true,
    });
    text('orCaption', rendered
      ? 'MNI152 T1 · Illustrative lesion · Patient right on image left (AX, COR)'
      : 'Reference images unavailable. Check the case title for laterality.');
  }

  function renderField() {
    const sim = getState();
    $('orTeam').hidden = flow.phase !== 'field';
    if (flow.phase !== 'field') return;
    const call = teamCall(sim);
    const s = readback(sim);
    text('orStep', sim.stage === 'CORTICAL_MAPPING' ? '05 / 07  Cortical mapping' : '06 / 07  Resection');
    text('orSignals', `dMEP ${s.mepPct}% · Speech ${s.speech}`);
    text('orSpeaker', call.role);
    text('orCall', call.message);
    const labels = {
      ecogBox: 'ECoG', mepBox: 'Motor trace', activeTaskSelect: 'Change task',
      deficitClassifier: 'Classify', hemostasisBanner: 'Field alert',
      tagsHint: 'View tags', adStepDownBanner: 'Settings', patientPanel: 'Patient',
    };
    text('orLocate', labels[call.target]);
    $('orTeam').dataset.urgent = String(Boolean(call.urgent || s.mepStatus !== 'stable'));
    $('orCheck').disabled = Boolean(call.urgent);
  }

  function renderDialog() {
    const sim = getState();
    if (!dialog.open) dialog.showModal();
    showExchange(flow, sim, formatClock, isReady());
    refreshMri();
    audioLabel();
    if (!$('orTraces').hidden) {
      mep.render(sim.monitoring);
      if (flow.observation) {
        // Freeze the actual recent surgical strip while the teaching clock is paused.
        const strip = $('orEcog');
        const ctx = strip.getContext('2d');
        ctx.resetTransform(); // Width and height are already physical pixels.
        ctx.drawImage($('ecogCanvas'), 0, 0, strip.width, strip.height);
      }
    }
    dialog.scrollTop = 0;
    $('orTitle').focus({ preventScroll: true });
  }

  function send(type, value) {
    const sim = getState();
    const previous = flow;
    flow = rehearsalTransition(flow, { type, value }, sim);
    if (type !== 'RESET' && flow === previous) return;
    clearTimeout(timer);
    document.body.dataset.rehearsal = flow.phase;
    if (type === 'REASON') {
      // Keep the native select and its focus. Rebuilding the dialog scrolls short screens back to the traces.
      const choices = $('orChoices');
      $('orReason').value = flow.reason;
      choices.querySelector('[data-action="CLOSE"]').disabled = !flow.reason;
      choices.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (['off', 'field', 'debrief'].includes(flow.phase)) {
      if (dialog.open) {
        dialog.close();
        if (simAudio.isSpeechEnabled()) simAudio.cancelSpeech();
      }
      if (flow.phase !== 'field') showTeamRecord(flow, formatClock);
      if (type === 'RESET') ecog.reset();
      renderField();
      if (flow.phase === 'debrief') $('toggleDebriefCompact').focus();
      if (flow.phase === 'field' && previous.phase === 'reference') {
        $('simClinicalDrawer').scrollTop = 0;
        $('orCheck').focus({ preventScroll: true });
        $('orTeam').scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (flow.feedback && flow.phase === previous.phase) {
      text('orFeedback', flow.feedback);
      $('orFeedback').scrollIntoView({ block: 'nearest' });
    } else {
      renderDialog();
    }
    if (flow.phase === 'contact' && simAudio.isSpeechEnabled()) simAudio.speak(speechReply.fluent);
    if (flow.compared && !flow.speechChecked && simAudio.isSpeechEnabled()) {
      simAudio.speak(speechReply[flow.observation.speech]);
    }
    if (flow.phase === 'waiting') {
      // Only role-play response pacing uses wall time. Cancel on exit or a new case.
      timer = window.setTimeout(() => send('ANSWER'), sim.scenario.patient_profile.baselineLatencyMs + 500);
    } else if (type === 'ANSWER' && simAudio.isSpeechEnabled()) {
      const { speech } = sampleTrial(flow, sim);
      if (speech) simAudio.speak(speech);
    }
  }

  function start() {
    const draft = preopUi.getBatteryDraft();
    if (!isGuided() && !draft.batteryOverBudget) send('START', draft.selectedTaskIds);
  }

  function review(kind) {
    if (flow.phase !== 'field') return false;
    const call = teamCall(getState());
    if (kind === 'signout' && !call.urgent && needsCall(getState())) {
      consoleUi.setDrawerCollapsed(false);
      $('deficitClassifier').scrollIntoView({ block: 'center' });
      $('deficitClassifier').querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
      consoleUi.showAlert('Classify the pending response before sign-out.', 'warn', 3200);
      return true;
    }
    if (call.urgent) {
      consoleUi.showAlert(call.message, 'warn', 3200);
      return true;
    }
    send('REVIEW', kind);
    return true;
  }

  function render(event) {
    const sim = getState();
    if (event?.type === 'MODE_SWITCH_RESET') return send('RESET');
    if (flow.phase === 'off' || flow.phase === 'field') renderField();
    if (flow.phase === 'off' || flow.phase === 'debrief') return;
    if (event?.ok && sim.stage === 'DEBRIEF') {
      send(event.type === 'CAVITY_CLOSED' ? 'CLOSED' : 'EXPIRED');
    } else if (event?.ok && ['BATTERY_SELECTED', 'STAGE_ADVANCED'].includes(event.type)) {
      send('FIELD');
    } else if (flow.phase === 'handoff' && event?.reason === 'mapping_incomplete_in_graded') {
      renderDialog();
    } else if (flow.phase === 'reference' && isReady()) {
      renderDialog();
    }
  }

  $('startRehearsalBtn').addEventListener('click', start);
  $('orCheck').addEventListener('click', () => review('check'));
  $('orLocate').addEventListener('click', () => {
    const target = $(teamCall(getState()).target);
    if (!target) return;
    consoleUi.setDrawerCollapsed(false);
    const details = target.closest('details');
    if (details) details.open = true;
    target.scrollIntoView({ block: 'center' });
    if (!target.matches('button, select, input')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  });
  $('orAudio').addEventListener('click', () => {
    const enabled = simAudio.isMuted();
    simAudio.setMuted(!enabled);
    simAudio.setSpeechEnabled(enabled);
    audioLabel();
  });
  $('orBack').addEventListener('click', () => send('BACK'));
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    send('BACK');
  });
  $('orChoices').addEventListener('change', event => {
    if (event.target.id === 'orReason') send('REASON', event.target.value);
  });
  $('orChoices').addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    const { action, value } = button.dataset;
    if (action === 'BEGIN') dispatch({ type: 'SELECT_BATTERY', taskIds: flow.taskIds });
    else if (action === 'ADVANCE') dispatch({ type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' });
    else if (action === 'CLOSE') dispatch({ type: 'CLOSE_CAVITY' });
    else if (action === 'RESUME') send('FIELD');
    else send(action, value);
  });

  return {
    start, render, review, refreshMri, reset: () => send('RESET'),
    paused: () => dialog.open,
    frame(dt) {
      if (dialog.open && flow.phase === 'reference') {
        const sim = getState();
        ecog.render({ simState: sim.simState, irritability: sim.corticalIrritability / 100, dt });
      }
    },
    record() {
      if (flow.phase !== 'debrief') return null;
      const { reference, samples, notes, reason, expired } = flow;
      return { reference, samples, notes, reason, expired };
    },
    destroy() { clearTimeout(timer); ecog.destroy(); mep.destroy(); },
  };
}
