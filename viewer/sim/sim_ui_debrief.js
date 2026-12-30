// Learner-facing debrief and printable practice record.
import { appendEvidence, notice } from './sim_evidence.js';
import { practiceSummary, describeEvent } from './sim_practice_record.js';
import { buildReplayFrames, exportSessionLog } from './sim_fsm.js';
import { DEFICIT_OPTION_BY_ID } from './sim_ui_classifier.js';

const $ = (id) => document.getElementById(id);

export function createDebriefController({
  getState,
  getViewport,
  getSessionLog,
  onRetryCase,
  onNextCase,
  announce,
}) {
  const debriefOverlay = $('debriefOverlay');
  if (debriefOverlay && !debriefOverlay.firstElementChild) {
    debriefOverlay.innerHTML =
      '<div class="sim-debrief-panel">' +
      '<header class="sim-debrief-head"><div><p class="sim-kicker">Fictional practice case · HCP1065</p><h2 id="debriefTitle">Mapping review</h2></div><div class="sim-debrief-head-actions"><button type="button" id="toggleDebriefCompact" class="sim-btn-ghost" aria-pressed="false">Inspect 3D X-Ray</button></div></header>' +
      '<div id="debriefBody" class="sim-debrief-body">' +
      '<p class="sim-print-watermark">Hodos Awake Mapping Simulator · Educational draft, not a clinical tool · Group HCP1065 reference (not patient navigation)</p>' +
      '<div id="debriefReplayBar" class="sim-replay-bar" aria-label="3D debrief timeline replay"><div class="sim-replay-controls"><button type="button" id="debriefPlayBtn" class="sim-btn-tiny" aria-pressed="false">Play Replay</button><input id="debriefScrubber" type="range" min="0" max="0" step="1" value="0" aria-label="Scrub 3D timeline replay"><output id="debriefReplayStep" class="hud-mono sim-replay-step">0 / 0</output></div><p id="debriefReplayCaption" class="sim-replay-caption">Scrub or press Play to step through 3D stimulation, resection, and ECoG events.</p></div>' +
      '<p id="debriefScope" class="sim-help"></p><p id="debriefSummary" class="sim-debrief-summary"></p><div id="debriefEvidence"></div>' +
      '<p id="debriefFinalResponse" class="sim-feed-text" hidden></p>' +
      '<div id="debriefScorecard" class="sim-score-grid" aria-label="Practice observations"></div>' +
      '<div id="debriefDiagnosticScore" class="sim-diag-card" hidden></div>' +
      '<div id="debriefFalseNegatives" class="sim-fn-box" hidden><h3 class="sim-subhead">Unobserved scripted responses</h3><p class="sim-help">The selected task or mode could miss a response at a simulated cortical site or tract.</p><ul id="debriefFnList" class="sim-fn-list"></ul></div>' +
      '<div class="sim-debrief-section"><h3 class="sim-subhead">HCP1065 streamline overlap</h3><p class="sim-help">Contact describes sampled atlas streamlines touched by the virtual aspirator. Neither contact nor its absence establishes function.</p><ul id="debriefTracts" class="sim-tract-audit-list"></ul></div>' +
      '<details class="sim-debrief-details" open><summary>Session Timeline Audit (<span id="debriefEventCount">0</span> events)</summary><ol id="debriefTimeline" class="sim-timeline-list"></ol></details>' +
      '<footer class="sim-debrief-actions"><button type="button" id="exportJsonBtn" class="sim-btn-primary">Export Session JSON</button><button type="button" id="printAuditBtn" class="sim-btn-secondary">Print / Save Audit PDF</button><button type="button" id="retryCaseBtn" class="sim-btn-secondary">Retry Case</button><button type="button" id="nextCaseBtn" class="sim-btn-secondary">Next Case</button></footer>' +
      '</div></div>';
  }
  const debriefTitle = $('debriefTitle');
  const toggleDebriefCompact = $('toggleDebriefCompact');
  const simWorkspace = $('simWorkspace');
  const simDrawerToggle = $('simDrawerToggle');
  const debriefPlayBtn = $('debriefPlayBtn');
  const debriefScrubber = $('debriefScrubber');
  const debriefReplayStep = $('debriefReplayStep');
  const debriefReplayCaption = $('debriefReplayCaption');
  $('debriefScope').textContent = notice;
  const debriefSummary = $('debriefSummary');
  const debriefScorecard = $('debriefScorecard');
  const debriefDiagnosticScore = $('debriefDiagnosticScore');
  const debriefFalseNegatives = $('debriefFalseNegatives');
  const debriefFnList = $('debriefFnList');
  const debriefTracts = $('debriefTracts');
  const debriefEventCount = $('debriefEventCount');
  const debriefTimeline = $('debriefTimeline');
  const exportJsonBtn = $('exportJsonBtn');
  const printAuditBtn = $('printAuditBtn');
  const retryCaseBtn = $('retryCaseBtn');
  const nextCaseBtn = $('nextCaseBtn');

  let replayFrames = [];
  let replayIndex = -1;
  let replayPlayTimer = 0;

  function stopReplayPlayback() {
    if (replayPlayTimer) {
      clearInterval(replayPlayTimer);
      replayPlayTimer = 0;
    }
    if (debriefPlayBtn) {
      debriefPlayBtn.setAttribute('aria-pressed', 'false');
      debriefPlayBtn.textContent = 'Play Replay';
    }
  }

  function renderReplayBar() {
    const total = replayFrames.length;
    debriefScrubber.min = '0';
    debriefScrubber.max = String(Math.max(0, total - 1));
    debriefScrubber.disabled = total === 0;
    if (total === 0) {
      debriefScrubber.value = '0';
      debriefReplayStep.textContent = '0 / 0';
      debriefReplayCaption.textContent = 'No surgical timeline events recorded in this session.';
      return;
    }
    const activeIdx = replayIndex >= 0 ? replayIndex : total - 1;
    debriefScrubber.value = String(activeIdx);
    debriefReplayStep.textContent = `${activeIdx + 1} / ${total}`;
    const f = replayFrames[activeIdx];
    const flags = [];
    if (f.isSeizure) flags.push('SEIZURE');
    else if (f.isAd) flags.push('AD');
    if (f.isFalseNegative) flags.push('FALSE NEGATIVE');
    const flagStr = flags.length ? ` [${flags.join(' · ')}]` : '';
    debriefReplayCaption.textContent = describeEvent(getState().timeline[activeIdx]) + flagStr;
  }

  function scrubReplay(index) {
    const viewport = getViewport();
    if (index === null || index === undefined) {
      stopReplayPlayback();
      replayIndex = -1;
      viewport?.setReplayFrame(null);
      renderReplayBar();
      return null;
    }
    if (replayFrames.length === 0) {
      replayFrames = buildReplayFrames(getState());
    }
    if (replayFrames.length === 0) return null;
    const clamped = Math.max(0, Math.min(replayFrames.length - 1, Math.trunc(Number(index) || 0)));
    replayIndex = clamped;
    const frame = replayFrames[clamped];
    viewport?.setReplayFrame(frame);
    renderReplayBar();
    return frame;
  }

  function enterDebrief(state, finalAnswer = null) {
    stopReplayPlayback();
    const finalResponse = $('debriefFinalResponse');
    finalResponse.hidden = !finalAnswer;
    finalResponse.textContent = finalAnswer ? `Last patient response\n${finalAnswer}` : '';
    replayFrames = buildReplayFrames(state);
    replayIndex = replayFrames.length > 0 ? replayFrames.length - 1 : -1;
    debriefOverlay.dataset.compact = 'false';
    debriefOverlay.tabIndex = -1;
    simWorkspace?.setAttribute('data-drawer-collapsed', 'false');
    $('simClinicalDrawer').inert = false;
    simDrawerToggle?.setAttribute('aria-expanded', 'true');
    if (simDrawerToggle) simDrawerToggle.textContent = 'Hide panel';
    toggleDebriefCompact.setAttribute('aria-pressed', 'false');
    toggleDebriefCompact.textContent = 'Inspect 3D X-Ray';
    window.requestAnimationFrame(() => {
      const title = $('debriefTitle');
      if (!title) return;
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }

  function reset() {
    stopReplayPlayback();
    replayFrames = [];
    replayIndex = -1;
  }

  function render(state) {
    const inDebrief = state.stage === 'DEBRIEF' && state.debrief;
    debriefOverlay.hidden = !inDebrief;
    if (!inDebrief) return;

    debriefTitle.textContent = state.scenario.title + ' · Review';
    debriefSummary.textContent = practiceSummary(state);
    const evidence = $('debriefEvidence');
    if(evidence.dataset.case !== state.scenario.id) {
      evidence.dataset.case = state.scenario.id;
      appendEvidence(evidence,state.scenario.id);
    }
    renderReplayBar();

    const dimensions = [
      ['Exploration', state.resectedVoxelIds.length ? 'You used the aspirator. Inspect the highlighted streamlines.' : 'Mapping only. No aspiration recorded.'],
      ['Mapping', state.stimHistory.length+' trials · '+state.tags.length+' tags'],
      ['Tasks', state.selectedTaskIds.map(id=>id.replaceAll('_',' ')).join(', ') || 'No task selected'],
      ['Monitoring', state.complications.afterdischarges.length+' afterdischarges · '+state.complications.seizures.length+' seizures in this exercise'],
    ];
    debriefScorecard.replaceChildren();
    for(const [name,text] of dimensions) {
      const card=document.createElement('div');
      card.className='sim-score-card';
      const head=document.createElement('div');
      head.className='sim-score-head';
      const label=document.createElement('span');
      label.className='sim-score-name';
      label.textContent=name;
      head.append(label);
      const detail=document.createElement('p');
      detail.className='sim-score-detail';
      detail.textContent=text;
      card.append(head,detail);
      debriefScorecard.append(card);
    }
    debriefDiagnosticScore.hidden=false;
    const header=document.createElement('div');
    header.className='sim-score-head';
    const title=document.createElement('span');
    title.textContent='Your calls and the scripted responses';
    header.append(title);
    debriefDiagnosticScore.replaceChildren(header);
    const list=document.createElement('ul');
    list.className='sim-diag-mistakes';
    for(const c of state.classifications) {
      const li=document.createElement('li');
      const trial=state.stimHistory[c.stimIndex];
      const response=trial?.baselineError ? 'baseline error' : DEFICIT_OPTION_BY_ID[c.trueDeficit]?.label ?? c.trueDeficit;
      li.textContent=(trial?.activeTaskId || 'No task').replaceAll('_',' ')+' · You called “'+
        (DEFICIT_OPTION_BY_ID[c.classifiedDeficit]?.label ?? c.classifiedDeficit)+'”. Scripted response — '+response+'.';
      list.append(li);
    }
    debriefDiagnosticScore.append(list.childElementCount ? list : 'No calls recorded.');
    debriefFalseNegatives.hidden=!state.falseNegatives.length;
    debriefFnList.replaceChildren();
    for(const fn of state.falseNegatives) {
      const li=document.createElement('li');
      const tasks=(fn.validTasks||[]).map(id=>id.replaceAll('_',' '));
      li.textContent='The selected task or mode did not elicit a scripted response.'+
        (tasks.length ? ' Compare with '+tasks.join(' or ')+'.' : '');
      debriefFnList.append(li);
    }

    debriefTracts.replaceChildren();
    const thresholds = state.scenario.tract_thresholds || {};
    const ids = new Set([...Object.keys(thresholds),...Object.keys(state.tractDamage || {})]);
    for (const tractId of ids) {
      const cfg=thresholds[tractId] ?? state.tractDamage[tractId];
      const contact=(state.tractDamage?.[tractId]?.fraction || 0)>0;
      const status = contact ? 'risk' : 'clear';
      const row = document.createElement('li');
      row.className = 'sim-tract-audit-row';
      const left = document.createElement('span');
      left.textContent = `${cfg.label} (${tractId})`;
      const right = document.createElement('span');
      right.className = 'sim-tract-status';
      right.dataset.status = status;
      right.textContent = contact ? 'Recorded overlap' : 'No recorded overlap';
      row.append(left, right);
      debriefTracts.appendChild(row);
    }

    debriefEventCount.textContent = String(state.timeline.length);
    debriefTimeline.replaceChildren();
    for (const ev of state.timeline) {
      const li = document.createElement('li');
      li.textContent = describeEvent(ev);
      debriefTimeline.appendChild(li);
    }
  }

  toggleDebriefCompact.addEventListener('click', () => {
    const compact = debriefOverlay.dataset.compact !== 'true';
    debriefOverlay.dataset.compact = String(compact);
    simWorkspace?.setAttribute('data-drawer-collapsed', String(compact));
    if (compact) simDrawerToggle?.focus();
    $('simClinicalDrawer').inert = compact;
    simDrawerToggle?.setAttribute('aria-expanded', String(!compact));
    if (simDrawerToggle) simDrawerToggle.textContent = compact ? 'Show panel' : 'Hide panel';
    toggleDebriefCompact.setAttribute('aria-pressed', String(compact));
    toggleDebriefCompact.textContent = compact ? 'Show Debrief' : 'Inspect 3D X-Ray';
  });

  simDrawerToggle?.addEventListener('click', () => {
    const collapsed = simWorkspace?.dataset.drawerCollapsed === 'true';
    debriefOverlay.dataset.compact = String(collapsed);
    toggleDebriefCompact.setAttribute('aria-pressed', String(collapsed));
    toggleDebriefCompact.textContent = collapsed ? 'Show Debrief' : 'Inspect 3D X-Ray';
  });

  debriefScrubber.addEventListener('input', () => {
    stopReplayPlayback();
    scrubReplay(Number(debriefScrubber.value));
  });

  debriefPlayBtn.addEventListener('click', () => {
    if (replayPlayTimer) {
      stopReplayPlayback();
      return;
    }
    if (replayFrames.length === 0) {
      replayFrames = buildReplayFrames(getState());
    }
    if (replayFrames.length === 0) return;
    let nextIdx = replayIndex < 0 || replayIndex >= replayFrames.length - 1 ? 0 : replayIndex + 1;
    scrubReplay(nextIdx);
    debriefPlayBtn.setAttribute('aria-pressed', 'true');
    debriefPlayBtn.textContent = 'Pause';
    replayPlayTimer = window.setInterval(() => {
      nextIdx += 1;
      if (nextIdx >= replayFrames.length) {
        stopReplayPlayback();
        return;
      }
      scrubReplay(nextIdx);
    }, 1100);
  });

  exportJsonBtn.addEventListener('click', () => {
    const state = getState();
    const log = getSessionLog?.() ?? exportSessionLog(state);
    const blob = new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hodos-awake-sim-${state.scenario.id}-seed-${state.seed}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('Exported fictional practice record.');
  });

  // Native Print (including keyboard shortcuts) snapshots collapsed details.
  // Restore the reader's previous state once the dialog has closed.
  let expandedForPrint = null;
  window.addEventListener('beforeprint', () => {
    if (debriefOverlay.hidden || expandedForPrint) return;
    expandedForPrint = debriefOverlay.querySelector('details.sim-evidence:not([open])');
    if (expandedForPrint) expandedForPrint.open = true;
  });
  window.addEventListener('afterprint', () => {
    if (expandedForPrint) expandedForPrint.open = false;
    expandedForPrint = null;
  });
  printAuditBtn.addEventListener('click', () => window.print());
  retryCaseBtn.addEventListener('click', onRetryCase);
  nextCaseBtn.addEventListener('click', onNextCase);

  return {
    enterDebrief,
    render,
    scrubReplay,
    stopReplayPlayback,
    reset,
    getReplayFrames: () => (replayFrames.length > 0 ? replayFrames : buildReplayFrames(getState())),
  };
}
