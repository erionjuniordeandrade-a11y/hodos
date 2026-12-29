// Stage 4 Post-Case Debrief Overlay UI module: 3D Timeline Replay Scrubber,
// 4+1 Scorecard (with Diagnostic Accuracy), False Negatives, HCP1065 Tract Integrity Audit,
// Timeline Audit, JSON Telemetry Export, and Print / Save Audit PDF.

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
      '<header class="sim-debrief-head"><div><p class="sim-kicker">Post-case debrief · HCP1065</p><h2 id="debriefTitle">Resection &amp; Mapping Audit</h2></div><div class="sim-debrief-head-actions"><button type="button" id="toggleDebriefCompact" class="sim-btn-ghost" aria-pressed="false">Inspect 3D X-Ray</button></div></header>' +
      '<div id="debriefBody" class="sim-debrief-body">' +
      '<p class="sim-print-watermark">Hodos Awake Mapping Simulator · Educational draft, not a clinical tool · Group HCP1065 reference (not patient navigation)</p>' +
      '<div id="debriefReplayBar" class="sim-replay-bar" aria-label="3D debrief timeline replay"><div class="sim-replay-controls"><button type="button" id="debriefPlayBtn" class="sim-btn-tiny" aria-pressed="false">Play Replay</button><input id="debriefScrubber" type="range" min="0" max="0" step="1" value="0" aria-label="Scrub 3D timeline replay"><output id="debriefReplayStep" class="hud-mono sim-replay-step">0 / 0</output></div><p id="debriefReplayCaption" class="sim-replay-caption">Scrub or press Play to step through 3D stimulation, resection, and ECoG events.</p></div>' +
      '<div class="sim-debrief-hero"><div class="sim-composite-score"><span class="hud-label">Composite Score</span><output id="debriefComposite" class="hud-mono sim-composite-val">0</output><span class="hud-sub">/ 100</span></div><p id="debriefSummary" class="sim-debrief-summary"></p></div>' +
      '<p id="debriefFinalResponse" class="sim-feed-text" hidden></p>' +
      '<div id="debriefScorecard" class="sim-score-grid" aria-label="Clinical scorecard"></div>' +
      '<div id="debriefDiagnosticScore" class="sim-diag-card" hidden></div>' +
      '<div id="debriefFalseNegatives" class="sim-fn-box" hidden><h3 class="sim-subhead">False-Negative Mapping Calls</h3><p class="sim-help">The selected task or mode could miss a response at a simulated cortical site or tract.</p><ul id="debriefFnList" class="sim-fn-list"></ul></div>' +
      '<div class="sim-debrief-section"><h3 class="sim-subhead">HCP1065 streamline overlap</h3><p class="sim-help">Each percentage counts sampled atlas streamlines touched by the simulated aspirator. It cannot measure axons lost or prove function is intact. Any overlap with a critical tract caps the exercise score at 79/100 (grade C).</p><ul id="debriefTracts" class="sim-tract-audit-list"></ul></div>' +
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
  const debriefComposite = $('debriefComposite');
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
    debriefReplayCaption.textContent = `[+${Math.round(f.timeSec)}s · ${f.stage}] ${f.summary}${flagStr}`;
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

    const d = state.debrief;
    debriefTitle.textContent = `${state.scenario.title} · Grade\u00a0${d.grade}`;
    debriefComposite.textContent = String(d.overall);
    debriefSummary.textContent = (d.summaryBullets || []).join(' ');

    renderReplayBar();

    const complications = d.complicationManagement.breakdown;
    const { bleedsTriggered, bleedsControlled, perforatorCauterized } = complications;
    const hemostasis = bleedsTriggered > 0
      ? ` · Bleeds ${bleedsControlled}/${bleedsTriggered} controlled · Deep perforator cautery ${perforatorCauterized}`
      : '';
    const dimensions = [
      {
        name: 'Onco-Functional Balance',
        score: d.oncoFunctionalBalance.score,
        detail: `EoR ${d.oncoFunctionalBalance.breakdown.eorPercent}% (${d.oncoFunctionalBalance.breakdown.resectedVoxels}/${d.oncoFunctionalBalance.breakdown.totalVoxels} voxels) · ${d.oncoFunctionalBalance.breakdown.criticalBreaches.length} critical overlap${d.oncoFunctionalBalance.breakdown.criticalBreaches.length === 1 ? '' : 's'}`,
      },
      {
        name: 'Mapping Efficiency',
        score: d.mappingEfficiency.score,
        detail: `${d.mappingEfficiency.breakdown.confirmedSites} confirmed site${d.mappingEfficiency.breakdown.confirmedSites === 1 ? '' : 's'} · ${d.mappingEfficiency.breakdown.tagsPlaced} tag${d.mappingEfficiency.breakdown.tagsPlaced === 1 ? '' : 's'} · ${d.mappingEfficiency.breakdown.totalStimulations} total stims`,
      },
      {
        name: 'Task Appropriateness',
        score: d.taskAppropriateness.score,
        detail: `Battery coverage ${d.taskAppropriateness.breakdown.batteryCoveragePct}% · ${d.taskAppropriateness.breakdown.falseNegativeCount} false negative${d.taskAppropriateness.breakdown.falseNegativeCount === 1 ? '' : 's'}`,
      },
      {
        name: 'Complication Management',
        score: d.complicationManagement.score,
        detail: `${d.complicationManagement.breakdown.afterdischargeCount} AD${d.complicationManagement.breakdown.afterdischargeCount === 1 ? '' : 's'} · ${d.complicationManagement.breakdown.irrigationCount} irrigation${d.complicationManagement.breakdown.irrigationCount === 1 ? '' : 's'} · ${d.complicationManagement.breakdown.seizureCount} seizure${d.complicationManagement.breakdown.seizureCount === 1 ? '' : 's'}${hemostasis}`,
      },
    ];

    debriefScorecard.replaceChildren();
    for (const dim of dimensions) {
      const card = document.createElement('div');
      card.className = 'sim-score-card';
      const head = document.createElement('div');
      head.className = 'sim-score-head';
      const name = document.createElement('span');
      name.className = 'sim-score-name';
      name.textContent = dim.name;
      const num = document.createElement('span');
      num.className = 'sim-score-num';
      num.textContent = `${dim.score}/100`;
      num.dataset.tier = dim.score >= 80 ? 'good' : dim.score >= 60 ? 'warn' : 'bad';
      head.append(name, num);
      const detail = document.createElement('p');
      detail.className = 'sim-score-detail';
      detail.textContent = dim.detail;
      card.append(head, detail);
      debriefScorecard.appendChild(card);
    }

    const diag = d.diagnosticAccuracy || { score: 100, correct: 0, total: 0, mistakes: [] };
    debriefDiagnosticScore.hidden = false;
    debriefDiagnosticScore.replaceChildren();
    const diagHead = document.createElement('div');
    diagHead.className = 'sim-score-head';
    const diagName = document.createElement('span');
    diagName.className = 'sim-score-name';
    diagName.textContent = 'Diagnostic Accuracy ("Call the Deficit")';
    const diagNum = document.createElement('span');
    diagNum.className = 'sim-score-num';
    diagNum.textContent = diag.total > 0 ? `${diag.score}/100` : 'N/A';
    diagNum.dataset.tier = diag.total === 0 ? 'warn' : diag.score >= 80 ? 'good' : diag.score >= 60 ? 'warn' : 'bad';
    diagHead.append(diagName, diagNum);
    const diagDetail = document.createElement('p');
    diagDetail.className = 'sim-score-detail';
    diagDetail.textContent = diag.total > 0
      ? `${diag.correct} of ${diag.total} blind bedside deficit classifications matched the simulated responses.`
      : 'No bedside deficit classifications were logged during mapping.';
    debriefDiagnosticScore.append(diagHead, diagDetail);
    if (diag.mistakes?.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'sim-diag-mistakes';
      for (const m of diag.mistakes) {
        const li = document.createElement('li');
        const expLbl = DEFICIT_OPTION_BY_ID[m.expected]?.label ?? m.expected;
        const callLbl = DEFICIT_OPTION_BY_ID[m.called]?.label ?? m.called;
        li.textContent = `[+${Math.round(m.timeSec)}s] Called "${callLbl}" — simulated response: "${expLbl}"${m.tractId ? ` (${m.tractId})` : ''}.`;
        ul.appendChild(li);
      }
      debriefDiagnosticScore.appendChild(ul);
    }

    const fns = d.taskAppropriateness.breakdown.falseNegatives || [];
    debriefFalseNegatives.hidden = fns.length === 0;
    debriefFnList.replaceChildren();
    for (const fn of fns) {
      const li = document.createElement('li');
      li.textContent = fn.clinicalNote ?? fn.reason;
      debriefFnList.appendChild(li);
    }

    debriefTracts.replaceChildren();
    const thresholds = state.scenario.tract_thresholds || {};
    const rawDmg = d.oncoFunctionalBalance.breakdown.tractDamage || {};
    const dmgById = Array.isArray(rawDmg)
      ? new Map(rawDmg.map((t) => [t.tractId, t]))
      : new Map(Object.entries(rawDmg));
    for (const [tractId, cfg] of Object.entries(thresholds)) {
      const entry = dmgById.get(tractId);
      const pct = entry ? entry.percent : 0;
      const status = pct > 0 ? 'risk' : 'clear';
      const row = document.createElement('li');
      row.className = 'sim-tract-audit-row';
      const left = document.createElement('span');
      left.textContent = `${cfg.label} (${tractId})`;
      const right = document.createElement('span');
      right.className = 'sim-tract-status';
      right.dataset.status = status;
      right.textContent = pct > 0 ? `${pct}% overlap` : 'No recorded overlap';
      row.append(left, right);
      debriefTracts.appendChild(row);
    }

    debriefEventCount.textContent = String(state.timeline.length);
    debriefTimeline.replaceChildren();
    for (const ev of state.timeline) {
      const li = document.createElement('li');
      li.textContent = `[+${Math.round(ev.timeSec)}s · ${ev.stage}] ${ev.summary}`;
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
    announce('Exported session JSON telemetry log.');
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
