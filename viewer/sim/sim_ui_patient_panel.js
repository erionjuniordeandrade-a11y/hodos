// Mount one patient card and keep its controls in keyboard order on phones.
const $ = (id) => document.getElementById(id);

export function mountPatientPanel() {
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
  // Keep a single control and a single live region across breakpoints.
  // On phones, put both directly below the field in keyboard order.
  const compact = window.matchMedia('(max-width: 860px)');
  const current = $('stimAmplitude').closest('.sim-control-block');
  const response = patientPanel.querySelector('.sim-feed-section');
  function arrangePatientPanel() {
    if (compact.matches) patientPanel.querySelector('.sim-patient-card').prepend(current, response);
    else {
      $('stimulusCard').after(current, response);
    }
  }
  compact.addEventListener('change', arrangePatientPanel);
  arrangePatientPanel();
  return patientPanel;
}
