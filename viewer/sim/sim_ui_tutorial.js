// Minimal canvas coach. The DOM renders the pure lifecycle in sim_tutorial.js.

import {
  createTutorialState,
  getTutorialStep,
  TUTORIAL_STEP_IDS,
  tutorialTransition,
} from './sim_tutorial.js';

const $ = (id) => document.getElementById(id);
function makeButton(label, action, primary = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = primary
    ? 'sim-tutorial-btn sim-tutorial-btn-primary'
    : 'sim-tutorial-btn';
  button.dataset.tutorialAction = action;
  button.textContent = label;
  return button;
}

export function createTutorialController({ onStartPractice, onHintPoint } = {}) {
  const startButtons = [
    $('startTutorialBtn'),
    ...document.querySelectorAll('.sim-guide-shortcut'),
  ].filter(Boolean);
  const coachCard = $('tutorialCoachCard');
  let tutorialState = createTutorialState();
  let latestSimState = null;
  let focusTarget = null;
  let returnFocus = null;
  let lastRenderedState = null;
  let lastRenderedStage = null;

  if (coachCard) {
    coachCard.tabIndex = -1;
    coachCard.setAttribute('aria-label', 'Guided walkthrough');
    coachCard.classList.add('sim-tutorial-card');
  }

  function clearFocusAndHint() {
    focusTarget?.classList.remove('sim-tutorial-focus');
    focusTarget = null;
    onHintPoint?.(null);
  }

  function setFocusAndHint(step) {
    focusTarget?.classList.remove('sim-tutorial-focus');
    focusTarget = step?.targetSelector ? document.querySelector(step.targetSelector) : null;
    focusTarget?.classList.add('sim-tutorial-focus');
    onHintPoint?.(step?.hintWorldPoint3 ? [...step.hintWorldPoint3] : null);
  }

  function renderCoach() {
    const stage = latestSimState?.stage;
    const step = getTutorialStep(tutorialState, stage, latestSimState);
    const visible = tutorialState.status === 'active' && latestSimState?.mode === 'practice';
    document.body.dataset.tutorialState = visible ? tutorialState.stepId : tutorialState.status;
    if (!coachCard) return;
    coachCard.hidden = !visible;
    if (!step || !visible) {
      clearFocusAndHint();
      coachCard.replaceChildren();
      return;
    }

    setFocusAndHint(step);
    const progress = document.createElement('span');
    progress.className = 'sim-tutorial-progress';
    progress.textContent = `${TUTORIAL_STEP_IDS.indexOf(step.id) + 1} / ${TUTORIAL_STEP_IDS.length}`;

    const header = document.createElement('div');
    header.className = 'sim-tutorial-head';
    const label = document.createElement('p');
    label.className = 'sim-tutorial-kicker';
    label.textContent = 'Guided walkthrough';
    header.append(label, progress);

    const title = document.createElement('h2');
    title.className = 'sim-tutorial-title';
    title.id = 'tutorialCoachTitle';
    title.textContent = step.title;
    const explanation = document.createElement('p');
    explanation.className = 'sim-tutorial-copy';
    explanation.textContent = step.explanation;
    const cue = document.createElement('p');
    cue.className = 'sim-tutorial-cue';
    cue.textContent = step.actionCue;
    const content = document.createElement('div');
    content.className = 'sim-tutorial-content';
    content.append(title, explanation, cue);

    const actions = document.createElement('div');
    actions.className = 'sim-tutorial-actions';
    actions.append(
      makeButton('Back', 'back'),
      makeButton(step.id === 'debrief' ? 'Finish' : 'Next · Skip', 'next', true),
      makeButton('Exit', 'exit'),
    );
    actions.firstElementChild.disabled = step.id === TUTORIAL_STEP_IDS[0];
    coachCard.setAttribute('aria-labelledby', title.id);
    coachCard.replaceChildren(header, content, actions);
  }

  function render(simState, simEvent = null) {
    if (simState) latestSimState = simState;
    if (tutorialState.status === 'active' && latestSimState) {
      tutorialState = tutorialTransition(tutorialState, {
        type: 'OBSERVE', simState: latestSimState, simEvent,
      }).state;
    }

    if (tutorialState !== lastRenderedState || lastRenderedStage !== latestSimState?.stage) {
      const focusedAction = coachCard?.contains(document.activeElement)
        ? document.activeElement.dataset?.tutorialAction
        : null;
      renderCoach();
      const step = getTutorialStep(tutorialState, latestSimState?.stage, latestSimState);
      if (step) $('simAnnounce')?.replaceChildren(document.createTextNode(`${step.title}. ${step.actionCue}`));
      else if (tutorialState.status === 'completed') {
        $('simAnnounce')?.replaceChildren(document.createTextNode('Walkthrough complete. Review the debrief and replay.'));
      }
      if (focusedAction) {
        coachCard?.querySelector(`[data-tutorial-action="${focusedAction}"]`)?.focus({ preventScroll: true });
      }
      lastRenderedState = tutorialState;
      lastRenderedStage = latestSimState?.stage;
    }
  }

  function move(action) {
    tutorialState = tutorialTransition(tutorialState, { type: action }).state;
    render(latestSimState);
  }

  function startTutorial(trigger = null) {
    if (tutorialState.status === 'active') {
      coachCard?.focus({ preventScroll: true });
      return tutorialState;
    }
    returnFocus = trigger && trigger !== document.body ? trigger : startButtons[0];
    if (onStartPractice?.(latestSimState) === false) return tutorialState;
    tutorialState = tutorialTransition(tutorialState, { type: 'START' }).state;
    render(latestSimState);
    coachCard?.focus({ preventScroll: true });
    return tutorialState;
  }

  function exitTutorial({ restoreFocus = true } = {}) {
    tutorialState = tutorialTransition(tutorialState, { type: 'EXIT' }).state;
    render(latestSimState);
    const target = returnFocus?.isConnected && returnFocus.getClientRects().length
      ? returnFocus
      : startButtons.find((button) => button.isConnected && button.getClientRects().length) || startButtons[0];
    if (restoreFocus) target?.focus?.({ preventScroll: true });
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
    const action = event.target.closest('[data-tutorial-action]')?.dataset.tutorialAction;
    if (action === 'back') move('BACK');
    if (action === 'next') move('NEXT');
    if (action === 'exit') exitTutorial();
  }
  function onKeyDown(event) {
    if (event.key === 'Escape' && tutorialState.status === 'active' && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      exitTutorial();
    }
  }

  document.addEventListener('click', onStartClick);
  coachCard?.addEventListener('click', onCoachClick);
  document.addEventListener('keydown', onKeyDown);

  return {
    render,
    startTutorial,
    getTutorialState: () => tutorialState,
    getHintPoint: () => {
      const step = getTutorialStep(tutorialState, latestSimState?.stage, latestSimState);
      return tutorialState.status === 'active' && latestSimState?.mode === 'practice' && step?.hintWorldPoint3
        ? [...step.hintWorldPoint3]
        : null;
    },
    advanceTutorial: () => {
      tutorialState = tutorialTransition(tutorialState, { type: 'NEXT' }).state;
      render(latestSimState);
      return tutorialState;
    },
    exitTutorial,
    destroy() {
      document.removeEventListener('click', onStartClick);
      coachCard?.removeEventListener('click', onCoachClick);
      document.removeEventListener('keydown', onKeyDown);
      clearFocusAndHint();
    },
  };
}
