// Stage 1 Pre-Op Panel UI module: real MNI152 T1 MRI tri-planar preview + click-to-expand
// high-res lightbox, compact above-the-fold Multimodal Awake Mapping Battery checklist,
// Double-Task auto-swap synergy, and Practice Mode optimal-loadout sync.

import {
  AWAKE_BATTERY_TASKS,
  tasksForScenario,
  BATTERY_FRAMEWORK_LABEL,
  applyDoubleTaskSwap,
  computeBatteryBudgetCost,
  getDulipTaskById,
} from './sim_dulip.js';
import { loadT1Template, renderTumorMriSlices, MRI_PREVIEW_LEGEND } from './sim_mri_preview.js';
import { CASE_VARIANTS } from './sim_case_variants.js';

const $ = (id) => document.getElementById(id);

export const BATTERY_TASK_COSTS = Object.freeze(
  Object.fromEntries(AWAKE_BATTERY_TASKS.map((t) => [t.id, t.timeCostSec])),
);

export function createPreopController({ scenarios, formatClock, onStartMapping, onGuidanceChange, onVariantChange }) {
  const scenarioSelect = $('scenarioSelect');
  const preopPanel = $('preopPanel');
  if (preopPanel && !$('preopMriStrip')) {
    preopPanel.insertAdjacentHTML(
      'beforeend',
      '<p id="casePatientMeta" class="sim-patient-meta"></p>' +
      '<div class="sim-mri-header"><span class="sim-subhead">Pre-Op T1 MRI (MNI152)</span><button type="button" id="expandMriBtn" class="sim-btn-tiny" data-mri-expand>Expand MRI</button></div>' +
      '<div id="preopMriStrip" class="sim-mri-strip" role="button" tabindex="0" data-mri-expand aria-label="Expand pre-operative T1 MRI tri-planar lightbox">' +
      '<figure class="sim-mri-pane"><canvas id="mriAxial" width="120" height="120" aria-label="Axial T1 MRI slice"></canvas><figcaption>AX</figcaption></figure>' +
      '<figure class="sim-mri-pane"><canvas id="mriCoronal" width="120" height="120" aria-label="Coronal T1 MRI slice"></canvas><figcaption>COR</figcaption></figure>' +
      '<figure class="sim-mri-pane"><canvas id="mriSagittal" width="120" height="120" aria-label="Sagittal T1 MRI slice"></canvas><figcaption>SAG</figcaption></figure></div>' +
      '<p id="caseVignette" class="sim-vignette"></p>' +
      '<div class="sim-budget-box"><div class="sim-budget-head"><h2 id="batteryBudgetHeading" class="sim-subhead">Intraoperative Mapping Battery</h2><output id="batteryBudgetText" class="hud-mono">0 / 360 s</output></div>' +
      '<progress id="batteryBudgetMeter" class="sim-budget-meter" max="100" value="0" aria-label="Intraoperative mapping battery budget"></progress><span id="batteryBudgetBar" hidden aria-hidden="true"></span>' +
      '<p class="sim-budget-note" id="batteryBudgetNote">Double-Task replaces #2 + #5 · saves 30 s.</p>' +
      '<div id="batterySynergyRow" hidden><span id="batterySynergyPill" class="sim-synergy-pill">Replaces #2 + #5 · saves 30 s</span></div>' +
      '<p id="batteryValidation" class="sim-help" role="status" aria-live="polite">Select tasks tailored to the eloquent corridor within the awake budget.</p></div>' +
      '<p class="sim-task-legend">★ Recommended</p><div id="batteryTaskList" class="sim-task-checklist" role="group" aria-label="Multimodal awake mapping tasks"></div>' +
      '<div class="sim-preop-actions"><button type="button" id="startMappingBtn" class="sim-btn-primary" disabled>Start Cortical Mapping</button><button type="button" id="startRehearsalBtn" class="sim-btn-secondary" aria-haspopup="dialog" disabled>Rehearse surgery</button><button type="button" id="selectRecommendedBtn" class="sim-btn-ghost">Load Optimal</button></div>' +
      '<details class="sim-risk-details"><summary>Corridor &amp; Eloquent Risk Brief &amp; Objectives</summary><div class="sim-risk-box"><p id="caseRiskBrief" class="sim-risk-text"></p><ul id="caseObjectives" class="sim-objectives"></ul></div></details>',
    );
  }

  let mriDialog = $('mriLightboxDialog');
  if (!mriDialog) {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<dialog id="mriLightboxDialog" class="sim-mri-dialog" aria-labelledby="mriLightboxTitle">' +
      '<div class="sim-mri-dialog-card">' +
      '<header class="sim-mri-dialog-head"><h2 id="mriLightboxTitle">Pre-Op T1 MRI · Tri-Planar View</h2><button type="button" id="closeMriLightboxBtn" class="sim-btn-ghost">Close</button></header>' +
      '<div class="sim-mri-dialog-grid">' +
      '<figure class="sim-mri-dialog-pane"><canvas id="mriLargeAxial" width="320" height="320" aria-label="High-resolution axial T1 MRI slice"></canvas><figcaption>Axial (AX)</figcaption></figure>' +
      '<figure class="sim-mri-dialog-pane"><canvas id="mriLargeCoronal" width="320" height="320" aria-label="High-resolution coronal T1 MRI slice"></canvas><figcaption>Coronal (COR)</figcaption></figure>' +
      '<figure class="sim-mri-dialog-pane"><canvas id="mriLargeSagittal" width="320" height="320" aria-label="High-resolution sagittal T1 MRI slice"></canvas><figcaption>Sagittal (SAG)</figcaption></figure>' +
      '</div>' +
      '<p id="mriLightboxLegend" class="sim-mri-dialog-legend"></p>' +
      '</div></dialog>',
    );
    mriDialog = $('mriLightboxDialog');
  }

  const caseHemisphereBadge = $('caseHemisphereBadge');
  const preopTitle = $('preopTitle');
  const casePatientMeta = $('casePatientMeta');
  const expandMriBtn = $('expandMriBtn');
  const preopMriStrip = $('preopMriStrip');
  const mriAxialCanvas = $('mriAxial');
  const mriCoronalCanvas = $('mriCoronal');
  const mriSagittalCanvas = $('mriSagittal');
  const mriLightboxTitle = $('mriLightboxTitle');
  const mriLightboxLegend = $('mriLightboxLegend');
  const closeMriLightboxBtn = $('closeMriLightboxBtn');
  const mriLargeAxial = $('mriLargeAxial');
  const mriLargeCoronal = $('mriLargeCoronal');
  const mriLargeSagittal = $('mriLargeSagittal');
  const caseVignette = $('caseVignette');
  const caseRiskBrief = $('caseRiskBrief');
  const caseObjectives = $('caseObjectives');
  const batteryBudgetHeading = $('batteryBudgetHeading');
  const batteryBudgetText = $('batteryBudgetText');
  const batteryBudgetMeter = $('batteryBudgetMeter');
  const batteryBudgetBar = $('batteryBudgetBar');
  const batteryBudgetNote = $('batteryBudgetNote');
  const batterySynergyRow = $('batterySynergyRow');
  const batterySynergyPill = $('batterySynergyPill');
  const batteryValidation = $('batteryValidation');
  const batteryTaskList = $('batteryTaskList');
  const startMappingBtn = $('startMappingBtn');
  const selectRecommendedBtn = $('selectRecommendedBtn');

  if (batteryBudgetNote) {
    batteryBudgetNote.title = BATTERY_FRAMEWORK_LABEL;
  }
  if (mriLightboxLegend) {
    mriLightboxLegend.textContent = MRI_PREVIEW_LEGEND;
  }

  let draftTaskIds = null;
  let t1TemplateData = null;
  let lastState = null;

  if (scenarioSelect && scenarioSelect.options.length === 0) {
    for (const sc of scenarios) {
      const opt = document.createElement('option');
      opt.value = sc.id;
      // The anatomy only: the variant picker beside it names the pathology.
      opt.textContent = sc.title.replace(/ (LGG|Glioma)$/, '');
      scenarioSelect.appendChild(opt);
    }
  }

  // Pathology variant of the chosen anatomy; it can change only before the case starts.
  const variantSelect = document.createElement('select');
  variantSelect.id = 'variantSelect';
  variantSelect.className = 'sim-select';
  variantSelect.setAttribute('aria-label', 'Select case variant');
  for (const { id, label } of CASE_VARIANTS) variantSelect.append(new Option(label, id));
  scenarioSelect?.after(variantSelect);
  variantSelect.addEventListener('change', () => onVariantChange?.(variantSelect.value));

  function baselineNote(sc) {
    const [taskId, cfg] = Object.entries(sc.patient_profile.baselineDeficits ?? {})[0] ?? [];
    if (!cfg) return '';
    const task = getDulipTaskById(taskId)?.name ?? taskId;
    return ` Baseline deficit: errors on about ${Math.round(cfg.errorRate * 100)}% of ${task} items before any stimulation.`;
  }

  function renderMri(scenario) {
    if (!mriAxialCanvas || !mriCoronalCanvas || !mriSagittalCanvas || !scenario) return;
    renderTumorMriSlices(t1TemplateData, scenario, {
      axialCanvas: mriAxialCanvas,
      coronalCanvas: mriCoronalCanvas,
      sagittalCanvas: mriSagittalCanvas,
    });
    if (mriDialog?.open) {
      renderLightboxSlices(scenario);
    }
  }

  function renderLightboxSlices(scenario) {
    if (!scenario) return;
    if (mriLightboxTitle) {
      mriLightboxTitle.textContent = `Pre-Op T1 MRI · ${scenario.title}`;
    }
    renderTumorMriSlices(t1TemplateData, scenario, {
      axialCanvas: mriLargeAxial,
      coronalCanvas: mriLargeCoronal,
      sagittalCanvas: mriLargeSagittal,
      highRes: true,
    });
  }

  function openMriLightbox() {
    if (!mriDialog) return;
    if (!mriDialog.open) mriDialog.showModal();
    renderLightboxSlices(lastState?.scenario || scenarios[0]);
  }

  async function initT1(scenario) {
    t1TemplateData = await loadT1Template('./atlas/');
    renderMri(lastState?.scenario || scenario);
  }

  function render(state) {
    const enteringPractice = lastState?.mode !== 'practice' && state.mode === 'practice';
    lastState = state;
    const inPreop = state.stage === 'PREOP_BATTERY';
    preopPanel.hidden = !inPreop;
    variantSelect.disabled = !inPreop;
    variantSelect.value = state.scenario.variant ?? 'primary_lgg';
    if (!inPreop) return;

    const sc = state.scenario;
    const isPractice = state.mode === 'practice';

    // In Practice Mode, auto-sync checkboxes to the optimal 4-task loadout (275/360 s)
    if (!draftTaskIds || (enteringPractice && draftTaskIds.size === 0)) {
      const preset = isPractice
        ? (state.selectedTaskIds?.length ? state.selectedTaskIds : sc.optimal_loadout || sc.recommended_tasks || [])
        : [];
      draftTaskIds = new Set(preset);
    }

    caseHemisphereBadge.textContent = `${sc.hemisphere === 'L' ? 'Left' : 'Right'} Hemisphere · Awake Craniotomy`;
    preopTitle.textContent = sc.title;
    const pp = sc.patient_profile;
    casePatientMeta.textContent = `Simulated patient · ${pp.age}y (${pp.handedness}) · Baseline ${pp.baselineLatencyMs} ms · Awake ${formatClock(sc.awake_budget_sec)}`;
    caseVignette.textContent = sc.clinical_vignette + baselineNote(sc);
    caseVignette.title = caseVignette.textContent;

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
    const costInfo = computeBatteryBudgetCost([...draftTaskIds], BATTERY_TASK_COSTS);
    const used = costInfo.effectiveCostSec;
    const pct = Math.min(100, Math.round((used / Math.max(1, budget)) * 100));
    const over = !isPractice && used > budget;

    if (batteryBudgetHeading) {
      batteryBudgetHeading.textContent = 'Intraoperative Mapping Battery';
    }
    batteryBudgetText.textContent = isPractice ? `Unlocked (${used} s)` : `${used} / ${budget} s`;
    batteryBudgetMeter.value = pct;
    batteryBudgetMeter.setAttribute('aria-valuenow', String(pct));
    const budgetLevel = over ? 'danger' : (!isPractice && pct >= 85) ? 'warn' : 'ok';
    batteryBudgetMeter.dataset.level = budgetLevel;
    batteryBudgetBar.dataset.level = budgetLevel;

    const hasDoubleTask = draftTaskIds.has('double_task');
    if (batterySynergyRow && batterySynergyPill) {
      batterySynergyRow.hidden = !hasDoubleTask;
      batteryBudgetNote.hidden = hasDoubleTask;
      if (hasDoubleTask) {
        batterySynergyPill.textContent = 'Double-Task replaces #2 + #5 · saves 30 s.';
      }
    }

    if (isPractice) {
      batteryValidation.textContent = draftTaskIds.size === 0
        ? 'Select at least one mapping task.'
        : `${draftTaskIds.size} tasks selected · ${used} s`;
      batteryValidation.dataset.error = 'false';
    } else if (over) {
      batteryValidation.textContent = `Over awake budget by ${used - budget} s. Deselect a task or swap to Double-Task (saves 30 s).`;
      batteryValidation.dataset.error = 'true';
    } else if (draftTaskIds.size === 0) {
      batteryValidation.textContent = 'Choose mapping tasks.';
      batteryValidation.dataset.error = 'false';
    } else {
      batteryValidation.textContent = `${draftTaskIds.size} tasks · ${budget - used} s remaining`;
      batteryValidation.dataset.error = 'false';
    }

    startMappingBtn.disabled = draftTaskIds.size === 0 || over;
    $('startRehearsalBtn').disabled = startMappingBtn.disabled;
    selectRecommendedBtn.hidden = !isPractice;
    const legendEl = preopPanel?.querySelector('.sim-task-legend');
    if (legendEl) legendEl.hidden = !isPractice;

    const renderKey = `${sc.id}:${state.mode}`;
    if (batteryTaskList.dataset.renderedScenario !== renderKey) {
      batteryTaskList.dataset.renderedScenario = renderKey;
      batteryTaskList.replaceChildren();
      for (const task of tasksForScenario(sc)) {
        const label = document.createElement('label');
        label.className = 'sim-task-item';
        label.dataset.taskId = task.id;
        label.title = `${task.name} (${task.timeCostSec} s): ${task.clinicalNote || task.carrierPhrase}`;

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = task.id;
        cb.setAttribute('aria-label', `${task.name} (${task.timeCostSec} s)`);
        cb.checked = draftTaskIds.has(task.id);
        cb.addEventListener('change', () => {
          const nextIds = applyDoubleTaskSwap([...draftTaskIds], task.id, cb.checked);
          draftTaskIds = new Set(nextIds);
          if (lastState) render(lastState);
          onGuidanceChange?.();
        });

        const info = document.createElement('span');
        const nameSpan = document.createElement('span');
        nameSpan.className = 'sim-task-item-name';
        const isRec = isPractice && (sc.recommended_tasks || []).includes(task.id);
        const taskNumber = AWAKE_BATTERY_TASKS.indexOf(task) + 1;
        nameSpan.textContent = isRec ? `#${taskNumber} ${task.shortName} ★` : `#${taskNumber} ${task.shortName}`;
        if (task.badge) {
          const badge = document.createElement('span');
          badge.className = 'sim-task-badge';
          badge.textContent = task.badge;
          nameSpan.appendChild(badge);
        }
        const metaSpan = document.createElement('span');
        metaSpan.className = 'sim-task-item-meta';
        metaSpan.textContent = `${task.domain} · ${task.timeCostSec} s`;
        info.append(nameSpan, metaSpan);

        label.append(cb, info);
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
    batteryValidation.textContent = `Over budget: ${totalCostSec} s exceeds ${budgetSec} s awake budget.`;
    batteryValidation.dataset.error = 'true';
    return batteryValidation.textContent;
  }

  function reset(scenario) {
    draftTaskIds = null;
    batteryTaskList.dataset.renderedScenario = '';
    if (mriDialog?.open) mriDialog.close();
    renderMri(scenario);
  }

  expandMriBtn?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openMriLightbox();
  });
  preopMriStrip?.addEventListener('click', openMriLightbox);
  preopMriStrip?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      openMriLightbox();
    }
  });
  closeMriLightboxBtn?.addEventListener('click', () => mriDialog?.close());
  mriDialog?.addEventListener('click', (ev) => {
    if (ev.target === mriDialog) mriDialog.close();
  });

  startMappingBtn.addEventListener('click', () => {
    onStartMapping([...draftTaskIds], BATTERY_TASK_COSTS);
  });

  selectRecommendedBtn.addEventListener('click', () => {
    const preset = lastState?.scenario?.optimal_loadout || lastState?.scenario?.recommended_tasks || [];
    draftTaskIds = new Set(preset);
    if (lastState) render(lastState);
    onGuidanceChange?.();
  });

  return {
    initT1,
    render,
    renderMri,
    renderTeamMri: (canvases) => renderTumorMriSlices(t1TemplateData, lastState.scenario, canvases),
    openMriLightbox,
    reset,
    showBudgetError,
    getBatteryDraft: () => ({
      selectedTaskIds: [...(draftTaskIds ?? [])],
      batteryOverBudget: Boolean(draftTaskIds?.size && startMappingBtn.disabled),
    }),
    isT1Ready: () => Boolean(t1TemplateData?.ok),
  };
}
