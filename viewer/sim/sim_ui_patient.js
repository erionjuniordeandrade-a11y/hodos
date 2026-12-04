// Right-rail Patient & Neuropsychologist UI module: DuLIP task selector,
// 4-second pacing metronome, Blind Deficit Classifier, simulated patient response feed,
// and placed sterile tags list.

import { createSeededRng } from './sim_neurophys.js';
import {
  DULIP_TASKS,
  DEFICIT_CLASSIFICATION_OPTIONS,
  getDulipTaskById,
  createTrialPrompt,
  generatePatientResponse,
} from './sim_dulip.js';
import { renderDulipStimulusVisual } from './sim_ui_stimulus.js';

const $ = (id) => document.getElementById(id);

export const DEFICIT_OPTION_BY_ID = Object.freeze(
  Object.fromEntries(DEFICIT_CLASSIFICATION_OPTIONS.map((o) => [o.id, o])),
);

export const DEFICIT_TAG_SUGGESTIONS = Object.freeze({
  speech_arrest: 'Speech Arrest',
  anomia: 'Anomia / Lexical Access',
  semantic_paraphasia: 'Semantic Paraphasia',
  phonological_paraphasia: 'Phonological Paraphasia',
  articulatory_slur: 'Articulatory Slur',
  motor_arrest: 'Initiation Arrest',
  motor_clonic: 'Motor / MEP',
  mep_twitch: 'Motor / MEP',
  sensory_paresthesia: 'Sensory Paresthesia',
  neglect_shift: 'Neglect Shift',
  visual_miss: 'Visual Field Cut',
  hesitation: 'Anomia / Lexical Access',
  normal: 'Negative Site',
});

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
      '<header class="sim-card-head"><h2 class="sim-card-title">Patient &amp; Neuropsychologist</h2><button type="button" id="audioToggle" class="sim-audio-btn" aria-pressed="false" title="Toggle Web Audio metronome and simulated patient speech">Audio: Off</button></header>' +
      '<div class="sim-control-block"><div class="sim-control-head"><label for="activeTaskSelect">Active Mapping Task</label><span id="taskScopeNote" class="hud-sub">Selected battery</span></div><select id="activeTaskSelect" class="sim-select" aria-label="Active intraoperative mapping task"></select></div>' +
      '<div id="stimulusCard" class="sim-stimulus-card" aria-live="polite"><div class="sim-stimulus-head"><span id="stimulusTaskName" class="sim-stimulus-task">Pre-Op Battery Pending</span><button type="button" id="nextTrialBtn" class="sim-btn-tiny">Next Item</button></div><div id="stimulusVisual" class="sim-stimulus-visual"><p class="sim-help">Confirm your pre-operative mapping battery to begin live patient presentation.</p></div><div class="sim-pacing-wrap"><div class="sim-pacing-head"><span class="hud-sub">4-Second DES Pacing Metronome</span><output id="pacingLabel" class="hud-mono">0.0 / 4.0 s</output></div><div class="sim-pacing-track" aria-hidden="true"><span id="pacingBarFill" class="sim-pacing-fill"></span></div></div></div>' +
      '<div id="deficitClassifier" class="sim-classifier-box" hidden><div class="sim-feed-head"><h3 class="sim-subhead">Call the Deficit</h3><span id="classifierPromptNote" class="hud-sub">Classify patient response</span></div><div id="deficitClassifierChips" class="sim-classifier-chips" role="group" aria-label="Classify observed intraoperative deficit"></div><p id="classifierFeedback" class="sim-help" role="status" aria-live="polite" hidden></p></div>' +
      '<div class="sim-feed-section"><div class="sim-feed-head"><h3 class="sim-subhead">Patient Response Transcript</h3><span id="lastResponseBadge" class="sim-resp-badge" data-status="normal">Ready</span></div><ol id="responseFeed" class="sim-response-feed" aria-live="polite" aria-label="Simulated patient responses"></ol></div>' +
      '<div class="sim-tags-section"><div class="sim-feed-head"><h3 class="sim-subhead">Placed Sterile Tags</h3><span id="tagsHint" class="hud-sub">2/3 positive confirms site</span></div><ul id="tagsList" class="sim-tags-list" aria-label="Sterile surgical tags placed on cortex"><li class="sim-tags-empty">No sterile tags placed yet.</li></ul></div>' +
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
  const deficitClassifier = $('deficitClassifier');
  const classifierPromptNote = $('classifierPromptNote');
  const deficitClassifierChips = $('deficitClassifierChips');
  const classifierFeedback = $('classifierFeedback');
  const lastResponseBadge = $('lastResponseBadge');
  const responseFeed = $('responseFeed');
  const tagsList = $('tagsList');

  let responseRng = createSeededRng(seed + 97);
  let currentTrialIndex = 0;
  let currentTrial = null;
  let lastLineBisectionOffsetPct = 0;
  let lastDiagnosticHint = '';
  let lastClassifiedOptionId = null;
  let feedEntries = [];
  let pacingSec = 0;
  let motorBeatPhase = 0;
  let latestState = null;

  function ensureClassifierChips() {
    if (deficitClassifierChips.childElementCount > 0) return;
    for (const opt of DEFICIT_CLASSIFICATION_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sim-classify-chip';
      btn.dataset.classifyDeficit = opt.id;
      btn.title = opt.cue;
      btn.textContent = opt.shortLabel;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        dispatch({ type: 'CLASSIFY_RESPONSE', classifiedDeficit: opt.id });
      });
      deficitClassifierChips.appendChild(btn);
    }
  }

  function appendFeedEntry(state, { kind = 'normal', meta, text, statusLabel, statusKind }) {
    const entry = {
      id: feedEntries.length + 1,
      clock: formatClock(state.awakeTimeRemainingSec),
      kind,
      meta,
      text,
    };
    feedEntries = [entry, ...feedEntries].slice(0, 40);
    renderFeed();
    if (statusLabel && lastResponseBadge) {
      lastResponseBadge.textContent = statusLabel;
      lastResponseBadge.dataset.status = statusKind || kind;
    }
  }

  function renderFeed() {
    responseFeed.replaceChildren();
    if (feedEntries.length === 0) {
      const li = document.createElement('li');
      li.className = 'sim-tags-empty';
      li.textContent = 'Patient awake and ready for baseline testing.';
      responseFeed.appendChild(li);
      return;
    }
    for (const item of feedEntries) {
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
    pacingSec = 0;
    renderStimulusCard(s);
  }

  function renderStimulusCard(state) {
    if (state.stage === 'PREOP_BATTERY') {
      stimulusTaskName.textContent = 'Pre-Op Battery Pending';
      stimulusVisual.replaceChildren();
      const p = document.createElement('p');
      p.className = 'sim-help';
      p.textContent = 'Select your pre-op mapping tasks on the left and click "Start Cortical Mapping" to present live stimuli.';
      stimulusVisual.appendChild(p);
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
      lineBisectionOffsetPct: lastLineBisectionOffsetPct,
      motorBeatPhase,
    });
  }

  function handleStimulationResult(res, nextState) {
    lastClassifiedOptionId = null;
    if (classifierFeedback) classifierFeedback.hidden = true;

    const taskId = res.activeTaskId || nextState.activeTaskId || 'do80_naming';
    const trial = currentTrial || createTrialPrompt(taskId, currentTrialIndex);
    const resp = generatePatientResponse({
      taskId,
      trial,
      deficitType: res.deficitTriggered ? res.deficitType : null,
      fatigue: nextState.fatigue / 100,
      isFalseNegative: Boolean(res.falseNegative),
      rng: responseRng,
    });
    lastDiagnosticHint = resp.diagnosticHint || '';

    if (typeof resp.neglectOffsetPct === 'number') {
      lastLineBisectionOffsetPct = resp.neglectOffsetPct;
      renderStimulusCard(nextState);
    }
    if (resp.speechText && simAudio.isSpeechEnabled()) {
      simAudio.speak(resp.speechText);
    }

    const modeTag = res.mode === 'taniguchi_hf' ? 'HF To5' : '60 Hz';
    const mepPos = Boolean(res.mepReadout?.mepTriggered ?? res.mepReadout?.positive);
    const mepDist = res.mepReadout?.minDistanceMm ?? res.mepReadout?.estimatedDistanceMm;
    const mepDistText = Number.isFinite(Number(mepDist)) ? `${Number(mepDist).toFixed(1)} mm` : `≤${res.amplitudeMa.toFixed(1)} mm`;
    const gradedMep = res.mepReadout?.gradedSummary
      ? ` · ${res.mepReadout.gradedSummary}`
      : (res.mepReadout ? ` · ${mepPos ? `MEP + at ${res.amplitudeMa.toFixed(1)} mA (est. ≤${res.amplitudeMa.toFixed(1)} mm)` : `No MEP at ${res.amplitudeMa.toFixed(1)} mA`}` : '');
    const practiceMep = res.mepReadout ? ` · CST ${mepPos ? `MEP + (${mepDistText})` : 'no MEP'}` : '';

    if (nextState.mode === 'graded') {
      appendFeedEntry(nextState, {
        kind: 'event',
        meta: `${modeTag} ${res.amplitudeMa.toFixed(1)} mA · ${resp.latencyMs} ms${res.mode === 'taniguchi_hf' ? gradedMep : ''}`,
        text: resp.blindDisplayText || resp.text,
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
          kind: isMep ? 'mep' : 'deficit',
          meta: `${modeTag} ${res.amplitudeMa.toFixed(1)} mA · ${resp.latencyMs} ms${practiceMep}${trialBadge}`,
          text: `${resp.blindDisplayText || resp.text}${resp.diagnosticHint ? ` — ${resp.diagnosticHint}` : ''}`,
          statusLabel: isMep ? 'MEP +' : res.deficitType.replaceAll('_', ' '),
          statusKind: isMep ? 'mep' : 'deficit',
        });
      } else {
        appendFeedEntry(nextState, {
          kind: 'normal',
          meta: `${modeTag} ${res.amplitudeMa.toFixed(1)} mA · ${resp.latencyMs} ms${practiceMep}`,
          text: `${resp.blindDisplayText || resp.text}${resp.diagnosticHint ? ` — ${resp.diagnosticHint}` : ''}`,
          statusLabel: resp.status === 'hesitation' ? 'Hesitation' : 'Normal',
          statusKind: resp.status === 'hesitation' ? 'hesitation' : 'normal',
        });
      }
    }

    currentTrialIndex += 1;
    currentTrial = makeTrial(nextState, taskId, currentTrialIndex);
    renderStimulusCard(nextState);
  }

  function handleClassificationEvent(nextState, classification) {
    const opt = DEFICIT_OPTION_BY_ID[classification.classifiedDeficit];
    lastClassifiedOptionId = classification.classifiedDeficit;
    onSuggestTagLabel?.(DEFICIT_TAG_SUGGESTIONS[classification.classifiedDeficit]);

    if (classifierFeedback) {
      classifierFeedback.hidden = false;
      if (nextState.mode === 'graded') {
        classifierFeedback.textContent = `Logged as "${opt?.label ?? classification.classifiedDeficit}". Accuracy graded in Debrief.`;
        classifierFeedback.dataset.error = 'false';
        if (lastResponseBadge) {
          lastResponseBadge.textContent = `Called: ${opt?.shortLabel ?? classification.classifiedDeficit}`;
          lastResponseBadge.dataset.status = classification.classifiedDeficit === 'normal' ? 'normal' : 'deficit';
        }
      } else {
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
      ? 'Practice: all 8 mapping tasks'
      : `Selected battery (${state.selectedTaskIds.length})`;
  }

  function renderClassifier(state) {
    ensureClassifierChips();
    const activeStage = state.stage === 'CORTICAL_MAPPING' || state.stage === 'SUBCORTICAL_RESECTION';
    deficitClassifier.hidden = !activeStage;
    if (!activeStage) return;

    const hasStim = Boolean(state.lastStimulation);
    const awaiting = Boolean(state.lastStimulation && !state.lastStimulation.classified);
    deficitClassifier.dataset.awaiting = String(awaiting);
    classifierPromptNote.textContent = awaiting
      ? 'Stimulation complete — call what you observed'
      : hasStim
        ? `Classified (${state.classifications.length} total)`
        : 'Stimulate cortex to classify response';

    for (const btn of deficitClassifierChips.querySelectorAll('.sim-classify-chip')) {
      btn.disabled = !hasStim;
      btn.setAttribute('aria-pressed', String(lastClassifiedOptionId === btn.dataset.classifyDeficit));
    }
  }

  function renderTagsList(state) {
    tagsList.replaceChildren();
    if (state.tags.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'sim-tags-empty';
      empty.textContent = 'No sterile tags placed yet.';
      tagsList.appendChild(empty);
      return;
    }
    for (const tag of state.tags) {
      const li = document.createElement('li');
      li.className = 'sim-tag-row';
      const num = document.createElement('span');
      num.className = 'sim-tag-badge';
      num.textContent = String(tag.number);
      const info = document.createElement('div');
      info.className = 'sim-tag-info';
      const lbl = document.createElement('span');
      lbl.className = 'sim-tag-label';
      const showVerify = state.mode === 'practice' || state.stage === 'DEBRIEF';
      lbl.textContent = `${tag.label}${showVerify && tag.confirmed ? ' ✓' : ''}`;
      const sub = document.createElement('span');
      sub.className = 'sim-tag-sub';
      sub.textContent = `${state.mode === 'practice' || state.stage === 'DEBRIEF' ? (tag.tractId || tag.stage) : tag.stage} · ${formatCoords(tag.point3)}`;
      info.append(lbl, sub);
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'sim-tag-remove';
      rmBtn.setAttribute('aria-label', `Remove sterile tag ${tag.number}`);
      rmBtn.textContent = '×';
      rmBtn.addEventListener('click', () => dispatch({ type: 'REMOVE_TAG', tagId: tag.id }));
      li.append(num, info, rmBtn);
      tagsList.appendChild(li);
    }
  }

  function render(state) {
    latestState = state;
    syncActiveTaskOptions(state);
    audioToggleBtn.setAttribute('aria-pressed', String(!simAudio.isMuted()));
    audioToggleBtn.textContent = simAudio.isMuted() ? 'Audio: Off' : 'Audio: On';
    renderStimulusCard(state);
    renderClassifier(state);
    renderTagsList(state);
  }

  function tickPacing(dt) {
    pacingSec += dt;
    motorBeatPhase += dt * 2.5;
    if (pacingSec >= 4.0) {
      pacingSec -= 4.0;
      if (!simAudio.isMuted()) simAudio.playPacingTick(true);
    }
    pacingBarFill.style.width = `${Math.min(100, (pacingSec / 4.0) * 100)}%`;
    pacingBarFill.dataset.over = pacingSec > 3.5 ? 'true' : 'false';
    pacingLabel.textContent = `${pacingSec.toFixed(1)} / 4.0 s`;
    if (currentTrial?.stimulusType === 'motor') {
      const beat = Math.floor(motorBeatPhase) % 4;
      stimulusVisual.querySelectorAll('.stim-motor-dot').forEach((d, i) => {
        d.dataset.beat = String(i === beat);
      });
    }
  }

  function reset(newSeed = seed) {
    currentTrialIndex = 0;
    currentTrial = null;
    lastLineBisectionOffsetPct = 0;
    lastDiagnosticHint = '';
    lastClassifiedOptionId = null;
    feedEntries = [];
    pacingSec = 0;
    responseRng = createSeededRng(newSeed + 97);
    if (classifierFeedback) classifierFeedback.hidden = true;
    renderFeed();
  }

  activeTaskSelect.addEventListener('change', () => {
    dispatch({ type: 'SET_ACTIVE_TASK', taskId: activeTaskSelect.value });
  });
  nextTrialBtn.addEventListener('click', () => {
    currentTrialIndex += 1;
    loadCurrentTrial(latestState);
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
    handleStimulationResult,
    handleClassificationEvent,
    tickPacing,
    reset,
    resetTrial: (state) => {
      currentTrialIndex = 0;
      lastLineBisectionOffsetPct = 0;
      lastClassifiedOptionId = null;
      lastDiagnosticHint = '';
      if (classifierFeedback) classifierFeedback.hidden = true;
      loadCurrentTrial(state);
    },
    getFeed: () => feedEntries,
    getLastClassifiedId: () => lastClassifiedOptionId,
  };
}
