// Keep the coach controls mounted while checklist state and target highlights change.
import {
  createTutorialState,
  getTutorialStep,
  TUTORIAL_STEP_IDS,
  tutorialTransition,
} from './sim_tutorial.js';

const $ = (id) => document.getElementById(id);

function renderSignature(guide, sim) {
  const ischemia = sim?.perforatorIschemia;
  return JSON.stringify([
    guide.status, guide.stepId, guide.phase, sim?.stage, sim?.mode,
    sim?.activeTool ?? sim?.tool, sim?.deliveryMode, sim?.presetDuration,
    sim?.calibration?.calibrated, sim?.lastStimulation?.classified, sim?.lastStimulation?.deficitTriggered,
    sim?.lastStimulation?.point3, sim?.simState, sim?.hemostasis?.active,
    sim?.stimulator?.amplitudeMa, sim?.lastStimulation?.amplitudeMa,
    sim?.calibration?.postAdStepDownPending, ischemia?.active, ischemia?.mapBoostActive,
    sim?.stimHistory?.length, sim?.tags?.length, sim?.resectedVoxelIds?.length,
    sim?.selectedTaskIds?.length, sim?.batteryOverBudget, sim?.closeConfirmPending,
  ]);
}

function checklistRow(item, urgent) {
  const row = document.createElement('li');
  row.dataset.done = String(item.done);
  const marker = document.createElement('span');
  marker.className = 'sim-tutorial-marker';
  marker.setAttribute('aria-hidden', 'true');
  marker.textContent = item.done ? '✓' : item.active ? '→' : '·';
  if (item.active) {
    row.setAttribute('aria-current', 'step');
    row.dataset.urgent = String(urgent);
  }
  if (item.done) {
    const status = document.createElement('span');
    status.className = 'sr-only';
    status.textContent = 'Done. ';
    row.append(status);
  }
  const label = document.createElement('span');
  label.textContent = item.label;
  row.prepend(marker);
  row.append(label);
  return row;
}

export function createTutorialController({ onStartPractice, onHintPoint, onRevealDrawer, getControlState } = {}) {
  const startButtons = [$('startTutorialBtn'), ...document.querySelectorAll('.sim-guide-shortcut')].filter(Boolean);
  const coachCard = $('tutorialCoachCard');
  const checklist = $('tutorialCoachChecklist');
  const cue = $('tutorialCoachCue');
  const reference = coachCard.querySelector('details');
  const back = coachCard.querySelector('[data-tutorial-action="back"]');
  const next = coachCard.querySelector('[data-tutorial-action="next"]');
  let tutorialState = createTutorialState();
  let latestSimState = null;
  let focusTarget = null;
  let hintPoint = null;
  let returnFocus = null;
  let lastSignature = null;
  let lastAnnouncement = '';

  function updateTarget(step) {
    const target = step?.targetSelector ? document.querySelector(step.targetSelector) : null;
    if (focusTarget !== target) {
      focusTarget?.classList.remove('sim-tutorial-focus');
      focusTarget = target;
      target?.classList.add('sim-tutorial-focus');
      if (target?.closest('#simClinicalDrawer')) {
        onRevealDrawer?.();
        target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (target && window.matchMedia('(max-width: 860px)').matches) {
        const scrollTarget = target.id === 'simViewport' ? target.parentElement : target;
        scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
    const point = step?.hintWorldPoint3 ?? null;
    if (point?.join() !== hintPoint?.join()) {
      hintPoint = point;
      onHintPoint?.(point ? [...point] : null);
    }
  }

  function renderCoach(step) {
    coachCard.hidden = !step;
    if (!step) {
      reference.open = false;
      return;
    }
    const position = TUTORIAL_STEP_IDS.indexOf(step.id);
    $('tutorialCoachProgress').textContent = `Step ${position + 1} of ${TUTORIAL_STEP_IDS.length}`;
    $('tutorialCoachWhere').textContent = step.where;
    $('tutorialCoachTitle').textContent = step.title;
    $('tutorialCoachExplanation').textContent = step.explanation;
    const active = step.checklist.find((item) => item.active);
    cue.hidden = Boolean(active);
    cue.textContent = active ? '' : step.actionCue;
    checklist.replaceChildren(...step.checklist.map((item) => checklistRow(item, step.urgent)));
    back.setAttribute('aria-disabled', String(position === 0));
    next.textContent = step.id === 'debrief' ? 'Finish' : 'Next · Skip';
  }

  function update() {
    const sim = latestSimState ? { ...latestSimState, ...getControlState?.(latestSimState) } : null;
    const signature = renderSignature(tutorialState, sim);
    const changed = signature !== lastSignature;
    if (!changed && (!focusTarget || focusTarget.isConnected)) return;
    const visible = tutorialState.status === 'active' && sim?.mode === 'practice';
    const step = visible ? getTutorialStep(tutorialState, sim.stage, sim) : null;
    if (!changed) {
      // A panel can replace a control even when its simulation state stays the same.
      updateTarget(step);
      return;
    }
    lastSignature = signature;
    document.body.dataset.tutorialState = visible ? tutorialState.stepId : tutorialState.status;
    renderCoach(step);
    updateTarget(step);

    const active = step?.checklist.find((item) => item.active);
    const announcement = step
      ? `${step.title}. ${active?.label ?? step.actionCue}`
      : tutorialState.status === 'completed'
        ? 'Walkthrough complete. Compare your calls with the scripted responses. Explore the tracts and 3D replay.'
        : '';
    if (announcement && announcement !== lastAnnouncement) $('simAnnounce').textContent = announcement;
    lastAnnouncement = announcement;
  }

  function render(simState, simEvent = null) {
    if (simState) latestSimState = simState;
    if (tutorialState.status === 'active' && latestSimState) {
      tutorialState = tutorialTransition(tutorialState, {
        type: 'OBSERVE', simState: latestSimState, simEvent,
      }).state;
    }
    update();
  }

  function move(action) {
    tutorialState = tutorialTransition(tutorialState, { type: action }).state;
    update();
    return tutorialState;
  }

  function startTutorial(trigger = null) {
    if (tutorialState.status === 'active') {
      coachCard.focus({ preventScroll: true });
      return tutorialState;
    }
    returnFocus = trigger && trigger !== document.body ? trigger : startButtons[0];
    if (onStartPractice?.(latestSimState) === false) return tutorialState;
    move('START');
    coachCard.focus({ preventScroll: true });
    return tutorialState;
  }

  function exitTutorial({ restoreFocus = true } = {}) {
    move('EXIT');
    const target = returnFocus?.isConnected && returnFocus.getClientRects().length
      ? returnFocus
      : startButtons.find((button) => button.isConnected && button.getClientRects().length) || startButtons[0];
    if (restoreFocus) target?.focus({ preventScroll: true });
    return tutorialState;
  }

  function onStartClick(event) {
    const trigger = event.target instanceof Element
      ? event.target.closest('#startTutorialBtn, .sim-guide-shortcut')
      : null;
    if (trigger) startTutorial(trigger);
  }
  function onCoachClick(event) {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('[data-tutorial-action]');
    if (button?.getAttribute('aria-disabled') === 'true') return;
    if (button?.dataset.tutorialAction === 'back') move('BACK');
    if (button?.dataset.tutorialAction === 'next') move('NEXT');
    if (button?.dataset.tutorialAction === 'exit') exitTutorial();
  }
  function onKeyDown(event) {
    if (event.key === 'Escape' && tutorialState.status === 'active' && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      exitTutorial();
    }
  }

  document.addEventListener('click', onStartClick);
  coachCard.addEventListener('click', onCoachClick);
  document.addEventListener('keydown', onKeyDown);

  return {
    render,
    update,
    startTutorial,
    getTutorialState: () => tutorialState,
    getHintPoint: () => hintPoint ? [...hintPoint] : null,
    advanceTutorial: () => move('NEXT'),
    exitTutorial,
    destroy() {
      document.removeEventListener('click', onStartClick);
      coachCard.removeEventListener('click', onCoachClick);
      document.removeEventListener('keydown', onKeyDown);
      updateTarget(null);
    },
  };
}
