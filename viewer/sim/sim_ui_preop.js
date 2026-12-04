// Stage 1 Pre-Op Panel UI module: real MNI152 T1 MRI tri-planar preview,
// clinical vignette, corridor risk brief, and budgeted DuLIP battery checklist.

import { DULIP_TASKS } from './sim_dulip.js';
import { loadT1Template, renderTumorMriSlices } from './sim_mri_preview.js';

const $ = (id) => document.getElementById(id);

export const BATTERY_TASK_COSTS = Object.freeze(
  Object.fromEntries(DULIP_TASKS.map((t) => [t.id, t.timeCostSec])),
);

export function createPreopController({ scenarios, formatClock, onStartMapping }) {
  const scenarioSelect = $('scenarioSelect');
  const preopPanel = $('preopPanel');
  if (preopPanel && !$('preopMriStrip')) {
    preopPanel.insertAdjacentHTML(
      'beforeend',
      '<p id="casePatientMeta" class="sim-patient-meta"></p>' +
      '<div id="preopMriStrip" class="sim-mri-strip" aria-label="Pre-operative T1 MRI tri-planar preview">' +
      '<figure class="sim-mri-pane"><canvas id="mriAxial" width="96" height="96" aria-label="Axial T1 MRI slice"></canvas><figcaption>AX</figcaption></figure>' +
      '<figure class="sim-mri-pane"><canvas id="mriCoronal" width="96" height="96" aria-label="Coronal T1 MRI slice"></canvas><figcaption>COR</figcaption></figure>' +
      '<figure class="sim-mri-pane"><canvas id="mriSagittal" width="96" height="96" aria-label="Sagittal T1 MRI slice"></canvas><figcaption>SAG</figcaption></figure></div>' +
      '<p id="caseVignette" class="sim-vignette"></p>' +
      '<div class="sim-risk-box"><h2 class="sim-subhead">Corridor &amp; Eloquent Risk Brief</h2><p id="caseRiskBrief" class="sim-risk-text"></p><ul id="caseObjectives" class="sim-objectives"></ul></div>' +
      '<div class="sim-budget-box"><div class="sim-budget-head"><h2 class="sim-subhead">Pre-Op DuLIP Battery Budget</h2><output id="batteryBudgetText" class="hud-mono">0 / 240 s</output></div>' +
      '<div class="hud-meter sim-budget-meter" role="progressbar" aria-label="Battery time budget" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="batteryBudgetMeter"><span id="batteryBudgetBar" class="hud-meter-fill"></span></div>' +
      '<p id="batteryValidation" class="sim-help" role="status" aria-live="polite">Select tasks tailored to the eloquent corridor within the awake time budget.</p></div>' +
      '<div id="batteryTaskList" class="sim-task-checklist" role="group" aria-label="DuLIP intraoperative tasks"></div>' +
      '<div class="sim-preop-actions"><button type="button" id="startMappingBtn" class="sim-btn-primary" disabled>Start Cortical Mapping</button><button type="button" id="selectRecommendedBtn" class="sim-btn-ghost" hidden>Load Practice Suggested Battery</button></div>',
    );
  }
  const caseHemisphereBadge = $('caseHemisphereBadge');
  const preopTitle = $('preopTitle');
  const casePatientMeta = $('casePatientMeta');
  const mriAxialCanvas = $('mriAxial');
  const mriCoronalCanvas = $('mriCoronal');
  const mriSagittalCanvas = $('mriSagittal');
  const caseVignette = $('caseVignette');
  const caseRiskBrief = $('caseRiskBrief');
  const caseObjectives = $('caseObjectives');
  const batteryBudgetText = $('batteryBudgetText');
  const batteryBudgetMeter = $('batteryBudgetMeter');
  const batteryBudgetBar = $('batteryBudgetBar');
  const batteryValidation = $('batteryValidation');
  const batteryTaskList = $('batteryTaskList');
  const startMappingBtn = $('startMappingBtn');
  const selectRecommendedBtn = $('selectRecommendedBtn');

  let draftTaskIds = new Set();
  let t1TemplateData = null;
  let lastState = null;

  // Populate scenario picker options from canonical SCENARIOS list
  if (scenarioSelect && scenarioSelect.options.length === 0) {
    for (const sc of scenarios) {
      const opt = document.createElement('option');
      opt.value = sc.id;
      opt.textContent = sc.title;
      scenarioSelect.appendChild(opt);
    }
  }

  function getDraftCost() {
    let total = 0;
    for (const id of draftTaskIds) {
      total += BATTERY_TASK_COSTS[id] || 0;
    }
    return total;
  }

  function renderMri(scenario) {
    if (!mriAxialCanvas || !mriCoronalCanvas || !mriSagittalCanvas || !scenario) return;
    renderTumorMriSlices(t1TemplateData, scenario, {
      axialCanvas: mriAxialCanvas,
      coronalCanvas: mriCoronalCanvas,
      sagittalCanvas: mriSagittalCanvas,
    });
  }

  async function initT1(scenario) {
    t1TemplateData = await loadT1Template('./atlas/');
    renderMri(lastState?.scenario || scenario);
  }

  function render(state) {
    lastState = state;
    const inPreop = state.stage === 'PREOP_BATTERY';
    preopPanel.hidden = !inPreop;
    if (!inPreop) return;

    const sc = state.scenario;
    caseHemisphereBadge.textContent = `${sc.hemisphere === 'L' ? 'Left' : 'Right'} Hemisphere · Awake Craniotomy`;
    preopTitle.textContent = sc.title;
    const pp = sc.patient_profile;
    casePatientMeta.textContent = `${pp.name}, ${pp.age}y (${pp.handedness}-handed) · Baseline latency ${pp.baselineLatencyMs} ms · Awake window ${formatClock(sc.awake_budget_sec)}`;
    caseVignette.textContent = sc.clinical_vignette;

    const tractSummary = Object.entries(sc.tract_thresholds || {})
      .map(([id, cfg]) => `${cfg.label} (${id})`)
      .join(' · ');
    caseRiskBrief.textContent = `${sc.subtitle}. Key corridor structures: ${tractSummary}.`;

    caseObjectives.replaceChildren();
    for (const obj of sc.learning_objectives || []) {
      const li = document.createElement('li');
      li.textContent = obj;
      caseObjectives.appendChild(li);
    }

    const budget = state.batteryBudgetSec;
    const used = getDraftCost();
    const pct = Math.min(100, Math.round((used / Math.max(1, budget)) * 100));
    const over = used > budget;
    batteryBudgetText.textContent = `${used} / ${budget} s`;
    batteryBudgetMeter.setAttribute('aria-valuenow', String(pct));
    batteryBudgetBar.style.width = `${pct}%`;
    batteryBudgetBar.dataset.level = over ? 'danger' : pct >= 85 ? 'warn' : 'ok';

    if (over) {
      batteryValidation.textContent = `Over budget by ${used - budget} s. Deselect at least one task before starting cortical mapping.`;
      batteryValidation.dataset.error = 'true';
    } else if (draftTaskIds.size === 0) {
      batteryValidation.textContent = 'Select at least 1 DuLIP task within the time budget to begin mapping.';
      batteryValidation.dataset.error = 'false';
    } else {
      batteryValidation.textContent = `${draftTaskIds.size} task${draftTaskIds.size === 1 ? '' : 's'} selected (${budget - used} s remaining). Ready to open craniotomy mapping.`;
      batteryValidation.dataset.error = 'false';
    }

    startMappingBtn.disabled = draftTaskIds.size === 0 || over;
    selectRecommendedBtn.hidden = state.mode !== 'practice';

    const renderKey = `${sc.id}:${state.mode}`;
    if (batteryTaskList.dataset.renderedScenario !== renderKey) {
      batteryTaskList.dataset.renderedScenario = renderKey;
      batteryTaskList.replaceChildren();
      for (const task of DULIP_TASKS) {
        const label = document.createElement('label');
        label.className = 'sim-task-item';
        label.dataset.taskId = task.id;

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = task.id;
        cb.checked = draftTaskIds.has(task.id);
        cb.addEventListener('change', () => {
          if (cb.checked) draftTaskIds.add(task.id);
          else draftTaskIds.delete(task.id);
          if (lastState) render(lastState);
        });

        const info = document.createElement('span');
        const nameSpan = document.createElement('span');
        nameSpan.className = 'sim-task-item-name';
        const isRec = state.mode === 'practice' && sc.recommended_tasks.includes(task.id);
        nameSpan.textContent = isRec ? `${task.name} ★` : task.name;
        const metaSpan = document.createElement('span');
        metaSpan.className = 'sim-task-item-meta';
        metaSpan.textContent = `${task.domain} — ${task.carrierPhrase}`;
        info.append(nameSpan, metaSpan);

        const cost = document.createElement('span');
        cost.className = 'sim-task-cost';
        cost.textContent = `${task.timeCostSec} s`;

        label.append(cb, info, cost);
        batteryTaskList.appendChild(label);
      }
    }

    for (const item of batteryTaskList.querySelectorAll('.sim-task-item')) {
      const checked = draftTaskIds.has(item.dataset.taskId);
      item.dataset.checked = String(checked);
      const input = item.querySelector('input');
      if (input) input.checked = checked;
    }
  }

  function showBudgetError(totalCostSec, budgetSec) {
    batteryValidation.textContent = `Over budget: ${totalCostSec} s exceeds ${budgetSec} s awake pre-op allowance.`;
    batteryValidation.dataset.error = 'true';
    return batteryValidation.textContent;
  }

  function reset(scenario) {
    draftTaskIds = new Set();
    batteryTaskList.dataset.renderedScenario = '';
    renderMri(scenario);
  }

  startMappingBtn.addEventListener('click', () => {
    onStartMapping([...draftTaskIds], BATTERY_TASK_COSTS);
  });

  selectRecommendedBtn.addEventListener('click', () => {
    draftTaskIds = new Set(lastState?.scenario?.recommended_tasks || []);
    if (lastState) render(lastState);
  });

  return {
    initT1,
    render,
    renderMri,
    reset,
    showBudgetError,
    isT1Ready: () => Boolean(t1TemplateData?.ok),
  };
}
