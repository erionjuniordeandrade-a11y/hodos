import { createSeededRng } from './sim_neurophys.js';
import {
  DULIP_TASKS,
  getDulipTaskById,
  createTrialPrompt,
  generatePatientResponse,
} from './sim_dulip.js';
import { createDeficitClassifier, renderSterileTags, DEFICIT_OPTION_BY_ID, DEFICIT_TAG_SUGGESTIONS } from './sim_ui_classifier.js';
import { createLivePatientSpeech, renderDulipStimulusVisual } from './sim_ui_stimulus.js';
import { updateMovement } from './sim_task_visuals.js';
import { observeTask } from './sim_dulip_responses.js';

export { DEFICIT_OPTION_BY_ID } from './sim_ui_classifier.js';
export { DEFICIT_TAG_SUGGESTIONS } from './sim_ui_classifier.js';

const $ = (id) => document.getElementById(id);

export function createPatientController({
  dispatch,
  simAudio,
  formatClock,
  formatCoords,
  onSuggestTagLabel,
  seed = 1337,
}) {
  const patientPanel = $('patientPanel');
  if (patientPanel && !patientPanel.firstElementChild) {
    patientPanel.innerHTML =
      '<section class="sim-card sim-patient-card">' +
      '<header class="sim-card-head"><h2 class="sim-card-title">Patient &amp; Neuropsychologist</h2><button type="button" id="audioToggle" class="sim-audio-btn" aria-pressed="false" title="Toggle patient speech and OR monitor audio">Audio: Off</button></header>' +
      '<div class="sim-control-block"><div class="sim-control-head"><label for="activeTaskSelect">Active Mapping Task</label><span id="taskScopeNote" class="hud-sub">Selected battery</span></div><select id="activeTaskSelect" class="sim-select" aria-label="Active intraoperative mapping task"></select></div>' +
      '<div id="stimulusCard" class="sim-stimulus-card" aria-live="polite"><div class="sim-stimulus-head"><span id="stimulusTaskName" class="sim-stimulus-task">Pre-Op Battery Pending</span><button type="button" id="nextTrialBtn" class="sim-btn-tiny">Next Item <kbd>Space</kbd></button></div><div id="stimulusVisual" class="sim-stimulus-visual"><p class="sim-help">Confirm your pre-operative mapping battery to begin live patient presentation.</p></div><div class="sim-pacing-wrap"><div class="sim-pacing-head"><span class="hud-sub">4-Second DES Pacing Metronome</span><output id="pacingLabel" class="hud-mono">0.0 / 4.0 s</output></div><progress id="pacingBarFill" class="sim-pacing-fill" max="100" value="0" aria-label="Four-second stimulation pacing"></progress></div></div>' +
      '<div class="sim-feed-section"><div class="sim-feed-head"><h3 class="sim-subhead">Patient response</h3><span id="lastResponseBadge" class="sim-resp-badge" data-status="normal">Ready</span></div><p id="livePatientUtterance" class="sim-live-utterance" aria-label="Live patient utterance" aria-live="off" hidden></p><ol id="responseFeed" class="sim-response-feed" aria-live="polite" aria-label="Simulated patient responses"></ol></div>' +
      '<div id="deficitClassifier" class="sim-classifier-box" hidden><div class="sim-feed-head"><h3 class="sim-subhead">Call the Deficit</h3><span id="classifierPromptNote" class="hud-sub">Classify patient response</span></div><div id="deficitClassifierChips" class="sim-classifier-chips" role="group" aria-label="Classify observed intraoperative deficit"></div><p id="classifierFeedback" class="sim-help" role="status" aria-live="polite" hidden></p></div>' +
      '<details class="sim-tags-section"><summary>Sterile tags <span id="tagsHint"></span></summary><ul id="tagsList" class="sim-tags-list" aria-label="Sterile surgical tags placed on cortex"><li class="sim-tags-empty">No sterile tags placed yet.</li></ul></details>' +
      '</section>';
  }
  const audioToggleBtn = $('audioToggle');
  const activeTaskSelect = $('activeTaskSelect');
  const taskScopeNote = $('taskScopeNote');
  const stimulusTaskName = $('stimulusTaskName');
  const nextTrialBtn = $('nextTrialBtn');
  const stimulusVisual = $('stimulusVisual');
  const pacingLabel = $('pacingLabel');
  const pacingBarFill = $('pacingBarFill');
  const classifierFeedback = $('classifierFeedback');
  const lastResponseBadge = $('lastResponseBadge');
  const responseFeed = $('responseFeed');
  const tagsList = $('tagsList');
  const liveSpeech = createLivePatientSpeech($('livePatientUtterance'), simAudio);

  let responseRng = createSeededRng(seed + 97);
  let currentTrialIndex = 0;
  let currentTrial = null;
  let pendingAdvance = null;
  let trialFeedback = null;
  let lastDiagnosticHint = '';
  let feedEntries = [];
  let lastPatientResponse = null;
  let pacingSec = 0;
  let motorBeatPhase = 0;
  let latestState = null;

  const classifier = createDeficitClassifier({
    dispatch,
    onSuggestTagLabel: (id) => {
      const label = DEFICIT_TAG_SUGGESTIONS[id];
      onSuggestTagLabel?.(label);
      return label;
    },
    onDropTag: (point3, id, label) => dispatch({
      type: 'PLACE_TAG',
      point3,
      label,
      classifiedDeficit: id,
    }),
  });

  function appendFeedEntry(state, { kind = 'normal', meta, text, statusLabel, statusKind, patient = false }) {
    const entry = {
      id: feedEntries.length + 1,
      clock: formatClock(state.awakeTimeRemainingSec),
      kind,
      meta,
      text,
    };
    feedEntries = [entry, ...feedEntries].slice(0, 40);
    if (!patient) return;
    lastPatientResponse = entry;
    renderFeed();
    if (statusLabel && lastResponseBadge) {
      lastResponseBadge.textContent = statusLabel;
      lastResponseBadge.dataset.status = statusKind || kind;
    }
  }

  function renderFeed() {
    responseFeed.replaceChildren();
    const item = lastPatientResponse;
    if (!item) return;
    const li = document.createElement('li');
    li.className = 'sim-feed-item';
    li.dataset.kind = item.kind;
    const meta = document.createElement('div');
    meta.className = 'sim-feed-meta';
    const left = document.createElement('span');
    left.textContent = item.meta;
    const right = document.createElement('span');
    right.textContent = item.clock;
    meta.append(left, right);
    const p = document.createElement('p');
    p.className = 'sim-feed-text';
    p.textContent = item.text;
    li.append(meta, p);
    responseFeed.appendChild(li);
  }

  function makeTrial(state, taskId, idx) {
    return createTrialPrompt(taskId, idx, {
      targetQuadrant: state?.scenario?.visual_field_target_quadrant,
    });
  }

  function loadCurrentTrial(state) {
    const s = state || latestState;
    if (!s) return;
    const taskId = s.activeTaskId || s.selectedTaskIds[0] || DULIP_TASKS[0].id;
    currentTrial = makeTrial(s, taskId, currentTrialIndex);
    pendingAdvance = null; // a manual Next Item consumes the held advance, so the item moves once
    pacingSec = 0;
    liveSpeech.reset();
    renderStimulusCard(s);
  }

  function renderStimulusCard(state) {
    if (state.stage === 'PREOP_BATTERY') {
      stimulusTaskName.textContent = 'Pre-Op Battery Pending';
      stimulusVisual.replaceChildren();
      return;
    }
    const taskId = state.activeTaskId || state.selectedTaskIds[0] || DULIP_TASKS[0].id;
    const task = getDulipTaskById(taskId) || DULIP_TASKS[0];
    if (!currentTrial || currentTrial.taskId !== task.id) {
      currentTrial = makeTrial(state, task.id, currentTrialIndex);
    }
    stimulusTaskName.textContent = task.name;
    renderDulipStimulusVisual(stimulusVisual, {
      trial: currentTrial,
      state,
      observation: trialFeedback?.trial === currentTrial ? trialFeedback : null,
      motorBeatPhase,
    });
  }

  function previewStimulation(result, state) {
    advanceTrialIfPending(state);
    if (!currentTrial) return;
    // The preceding call or console adjustment can leave the patient offscreen.
    // Move the drawer only, so the cortical contact stays under the pointer.
    const drawer = $('simClinicalDrawer');
    if (drawer.scrollTop && stimulusVisual.getBoundingClientRect().top < drawer.getBoundingClientRect().top) {
      drawer.scrollTop = 0;
    }
    trialFeedback = observeTask(currentTrial, result, state.fatigue / 100, responseRng);
    if (trialFeedback.invalid) return liveSpeech.reset();
    trialFeedback.onset = motorBeatPhase;
    liveSpeech.interrupt(currentTrial, pacingSec, result);
  }

  function handleStimulationResult(res, nextState) {
    if (classifierFeedback) classifierFeedback.hidden = true;
    advanceTrialIfPending(nextState);

    const taskId = res.activeTaskId || nextState.activeTaskId || 'do80_naming';
    const trial = currentTrial || createTrialPrompt(taskId, currentTrialIndex);
    trialFeedback = observeTask(trial, res, nextState.fatigue / 100, responseRng, trialFeedback);
    if (trialFeedback.invalid) {
      liveSpeech.reset();
      lastDiagnosticHint = '';
      const text = res.stateConfound ? res.symptom : 'Trial interrupted. No reliable task response.';
      appendFeedEntry(nextState, {
        patient: true, kind: 'event', meta: 'Trial excluded', text,
        statusLabel: 'Excluded', statusKind: 'hesitation',
      });
      return text;
    }
    const mep = res.mepReadout;
    const mepPos = Boolean(mep?.mepTriggered ?? mep?.positive);
    const timeLockedMep = mepPos && Number.isFinite(mep.latencyMs);
    const resp = trialFeedback.line ?? generatePatientResponse({
      taskId,
      trial,
      deficitType: res.deficitTriggered ? res.deficitType : null,
      fatigue: nextState.fatigue / 100,
      isFalseNegative: Boolean(res.falseNegative) && !timeLockedMep,
      rng: responseRng,
    });
    const corticalNote = res.corticalSiteId && !res.hitTractId
      ? res.falseNegative?.reason ?? (res.probabilisticMiss
        ? 'The simulated cortical response can vary between trials.'
        : res.symptom)
      : null;
    const clinicalNote = corticalNote ?? res.falseNegative?.clinicalNote ?? mep?.polarityCaution;
    lastDiagnosticHint = clinicalNote || (timeLockedMep ? 'Stimulus-locked motor response on EMG.' : resp.diagnosticHint) || '';
    const interruption = liveSpeech.finish(res);
    const observation = interruption
      ? `During stimulation · ${interruption.text}\nAfter release · ${interruption.recovery}`
      : resp.blindDisplayText || resp.text;
    const practiceObservation = lastDiagnosticHint ? `${observation} — ${lastDiagnosticHint}` : observation;

    const speech = interruption
      ? (['motor_arrest', 'neglect_shift', 'mep_twitch'].includes(interruption.deficitType) ? '' : interruption.recovery)
      : resp.speechText;
    if (speech && simAudio.isSpeechEnabled()) simAudio.speak(speech);

    const modeTag = res.mode === 'taniguchi_hf' ? 'HF To5' : '60 Hz';
    const mepDist = res.mepReadout?.minDistanceMm ?? res.mepReadout?.estimatedDistanceMm;
    const mepDistText = Number.isFinite(Number(mepDist)) ? `${Number(mepDist).toFixed(1)} mm` : `≤${res.amplitudeMa.toFixed(1)} mm`;
    const gradedMep = mep?.blindSummary
      ? ` · ${mep.blindSummary}`
      : (res.mepReadout ? ` · ${mepPos ? `MEP + at ${res.amplitudeMa.toFixed(1)} mA (est. ≤${res.amplitudeMa.toFixed(1)} mm)` : `No MEP at ${res.amplitudeMa.toFixed(1)} mA`}` : '');
    const practiceMep = timeLockedMep
      ? ` · ${mep.gradedSummary ?? mep.blindSummary} · Probe to CST ${mepDistText}`
      : (mep ? ` · CST ${mepPos ? `MEP + (${mepDistText})` : 'no MEP'}` : '');
    const taskLatency = timeLockedMep ? '' : ` · ${resp.latencyMs} ms`;

    if (nextState.mode === 'graded') {
      appendFeedEntry(nextState, {
        patient: true,
        kind: 'event',
        meta: `${modeTag} ${res.amplitudeMa.toFixed(1)} mA${taskLatency}${res.mode === 'taniguchi_hf' ? gradedMep : ''}`,
        text: observation,
        statusLabel: 'Observe & Call',
        statusKind: 'pending',
      });
    } else {
      const trialBadge = res.siteTrialUpdate?.confirmed
        ? ` · Confirmed (${res.siteTrialUpdate.positiveTrials}/${res.siteTrialUpdate.totalTrials})`
        : '';
      if (res.deficitTriggered) {
        onSuggestTagLabel?.(DEFICIT_TAG_SUGGESTIONS[res.deficitType]);
        const isMep = res.deficitType === 'mep_twitch';
        appendFeedEntry(nextState, {
          patient: true,
          kind: isMep ? 'mep' : 'deficit',
          meta: `${modeTag} ${res.amplitudeMa.toFixed(1)} mA${taskLatency}${practiceMep}${trialBadge}`,
          text: practiceObservation,
          statusLabel: isMep ? 'MEP +' : res.deficitType.replaceAll('_', ' '),
          statusKind: isMep ? 'mep' : 'deficit',
        });
      } else {
        appendFeedEntry(nextState, {
          patient: true,
          kind: 'normal',
          meta: `${modeTag} ${res.amplitudeMa.toFixed(1)} mA${taskLatency}${practiceMep}`,
          text: practiceObservation,
          statusLabel: res.baselineError ? 'Baseline error' : resp.status === 'hesitation' ? 'Hesitation' : 'Normal',
          statusKind: resp.status === 'hesitation' ? 'hesitation' : 'normal',
        });
      }
    }

    // Hold the picture until the response is called, so the answer never sits beside the next item (QA 2026-12-07).
    pendingAdvance = { taskId };
    return observation;
  }

  function advanceTrialIfPending(state) {
    if (!pendingAdvance || !state) return;
    const { taskId } = pendingAdvance;
    pendingAdvance = null;
    currentTrialIndex += 1;
    currentTrial = makeTrial(state, taskId, currentTrialIndex);
    pacingSec = 0;
    liveSpeech.reset();
    renderStimulusCard(state);
  }

  function handleClassificationEvent(nextState, classification) {
    advanceTrialIfPending(nextState);
    const opt = DEFICIT_OPTION_BY_ID[classification.classifiedDeficit];
    onSuggestTagLabel?.(DEFICIT_TAG_SUGGESTIONS[classification.classifiedDeficit]);

    if (classifierFeedback) {
      if (nextState.mode === 'graded') {
        classifierFeedback.hidden = true;
        if (lastResponseBadge) {
          lastResponseBadge.textContent = `Called: ${opt?.shortLabel ?? classification.classifiedDeficit}`;
          lastResponseBadge.dataset.status = classification.classifiedDeficit === 'normal' ? 'normal' : 'deficit';
        }
      } else {
        classifierFeedback.hidden = false;
        const expOpt = DEFICIT_OPTION_BY_ID[classification.trueDeficit];
        const verdict = classification.correct
          ? `Correct (${opt?.label ?? classification.classifiedDeficit}).`
          : `Expected: ${expOpt?.label ?? classification.trueDeficit}.`;
        classifierFeedback.textContent = `${verdict}${lastDiagnosticHint ? ` ${lastDiagnosticHint}` : ''}`;
        classifierFeedback.dataset.error = String(!classification.correct);
      }
    }
    return opt?.label ?? classification.classifiedDeficit;
  }

  function syncActiveTaskOptions(state) {
    const allowedTasks = state.mode === 'practice' || state.selectedTaskIds.length === 0
      ? DULIP_TASKS
      : DULIP_TASKS.filter((t) => state.selectedTaskIds.includes(t.id));
    const sig = `${state.mode}:${allowedTasks.map((t) => t.id).join(',')}`;
    if (activeTaskSelect.dataset.sig !== sig) {
      activeTaskSelect.dataset.sig = sig;
      activeTaskSelect.replaceChildren();
      for (const task of allowedTasks) {
        const opt = document.createElement('option');
        opt.value = task.id;
        opt.textContent = `${task.shortName} (${task.domain})`;
        activeTaskSelect.appendChild(opt);
      }
    }
    if (state.activeTaskId && [...activeTaskSelect.options].some((o) => o.value === state.activeTaskId)) {
      activeTaskSelect.value = state.activeTaskId;
    }
    taskScopeNote.textContent = state.mode === 'practice'
      ? 'All tasks'
      : `${state.selectedTaskIds.length} selected`;
  }

  function render(state) {
    latestState = state;
    // An excluded trial has no classification. Restore the prompt on recovery.
    if (trialFeedback?.invalid && state.simState === 'IDLE') {
      trialFeedback = null;
      pacingSec = 0;
    }
    patientPanel.hidden = state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION';
    if (patientPanel.hidden || ['SEIZURE', 'RECOVERY'].includes(state.simState)) liveSpeech.reset();
    if (patientPanel.hidden) return;
    const delivering = state.simState === 'STIMULATING';
    nextTrialBtn.disabled = delivering;
    activeTaskSelect.disabled = delivering;
    $('tagsHint').textContent = `(${state.tags.length})`;
    syncActiveTaskOptions(state);
    audioToggleBtn.setAttribute('aria-pressed', String(!simAudio.isMuted()));
    audioToggleBtn.textContent = simAudio.isMuted() ? 'Audio: Off' : 'Audio: On';
    renderStimulusCard(state);
    classifier.render(state);
    renderSterileTags(tagsList, state, { dispatch, formatCoords });
  }

  function tickPacing(dt) {
    const prevPacing = pacingSec;
    pacingSec += dt;
    motorBeatPhase += dt * (currentTrial?.cadenceBpm || 84) / 60;
    if (pacingSec >= 4.0) {
      pacingSec -= 4.0;
      if (!simAudio.isMuted()) simAudio.playPacingTick(true);
    }
    if (!pendingAdvance && currentTrial && !(trialFeedback?.trial === currentTrial && trialFeedback.invalid)
      && !['SEIZURE', 'RECOVERY'].includes(latestState?.simState)) {
      liveSpeech.frame(currentTrial, pacingSec, pacingSec < prevPacing);
    }
    pacingBarFill.value = Math.min(100, (pacingSec / 4.0) * 100);
    pacingBarFill.setAttribute('aria-valuenow', String(Math.round(pacingBarFill.value)));
    pacingBarFill.dataset.over = pacingSec > 3.5 ? 'true' : 'false';
    pacingLabel.textContent = `${pacingSec.toFixed(1)} / 4.0 s`;
    if (currentTrial?.stimulusType === 'motor') {
      updateMovement(stimulusVisual, currentTrial, motorBeatPhase, trialFeedback?.onset);
    }
  }

  function reset(newSeed = seed) {
    liveSpeech.reset();
    currentTrialIndex = 0; pendingAdvance = null;
    currentTrial = null;
    trialFeedback = null;
    lastDiagnosticHint = '';
    feedEntries = [];
    lastPatientResponse = null;
    lastResponseBadge.textContent = 'Ready';
    lastResponseBadge.dataset.status = 'normal';
    pacingSec = 0;
    responseRng = createSeededRng(newSeed + 97);
    if (classifierFeedback) classifierFeedback.hidden = true;
    renderFeed();
  }

  activeTaskSelect.addEventListener('change', () => {
    pendingAdvance = null; // a new task starts on its own first item
    dispatch({ type: 'SET_ACTIVE_TASK', taskId: activeTaskSelect.value });
  });
  nextTrialBtn.addEventListener('click', () => {
    currentTrialIndex += 1;
    loadCurrentTrial(latestState);
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const tag = document.activeElement?.tagName;
      const inSurgicalStage = latestState?.stage === 'CORTICAL_MAPPING'
        || latestState?.stage === 'SUBCORTICAL_RESECTION';
      const normalControlFocused = ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A', 'SUMMARY'].includes(tag);
      if (!event.repeat && !normalControlFocused && !document.activeElement?.isContentEditable
        && !document.querySelector('dialog[open]') && inSurgicalStage && !nextTrialBtn.disabled) {
        event.preventDefault();
        currentTrialIndex += 1;
        loadCurrentTrial(latestState);
      }
      return;
    }
    if (!document.querySelector('dialog[open]')) classifier.handleShortcut(event);
  });
  audioToggleBtn.addEventListener('click', () => {
    const nextMuted = !simAudio.isMuted();
    simAudio.setMuted(nextMuted);
    simAudio.setSpeechEnabled(!nextMuted);
    if (latestState) render(latestState);
  });

  return {
    render,
    renderFeed,
    appendFeedEntry,
    loadCurrentTrial,
    previewStimulation,
    cancelLiveSpeech: liveSpeech.reset,
    handleStimulationResult,
    handleClassificationEvent,
    tickPacing,
    reset,
    resetTrial: (state) => {
      currentTrialIndex = 0; pendingAdvance = null;
      trialFeedback = null;
      lastDiagnosticHint = '';
      if (classifierFeedback) classifierFeedback.hidden = true;
      loadCurrentTrial(state);
    },
    getFeed: () => feedEntries,
    getLastClassifiedId: () => latestState?.lastStimulation?.classifiedDeficit ?? null,
  };
}
