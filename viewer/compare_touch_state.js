// Pure ADR 0001 state machines for:
// 1. Mobile lesson canvas touch lock (Item 5: "Turn the brain")
// 2. Compare phase side-by-side Rhoton diptych & phone Fig. a / Fig. b tabs (Item 6)

export const TOUCH_LOCK_STATES = Object.freeze(['locked', 'interactive']);
export const INITIAL_TOUCH_LOCK = Object.freeze({ mode: 'locked' });

export function touchLockTransition(state = INITIAL_TOUCH_LOCK, event = {}) {
  const cur = state && TOUCH_LOCK_STATES.includes(state.mode) ? state : INITIAL_TOUCH_LOCK;
  switch (event.type) {
    case 'TOGGLE':
      return Object.freeze({ mode: cur.mode === 'locked' ? 'interactive' : 'locked' });
    case 'UNLOCK':
      return cur.mode === 'interactive' ? cur : Object.freeze({ mode: 'interactive' });
    case 'LOCK':
    case 'STEP_CHANGE':
    case 'EXIT_LESSON':
      return cur.mode === 'locked' ? cur : INITIAL_TOUCH_LOCK;
    default:
      return cur;
  }
}

export function touchShieldActive(state, { lessonActive = false, isPhone = false } = {}) {
  return Boolean(lessonActive && isPhone && state?.mode === 'locked');
}

export const COMPARE_MODES = Object.freeze(['off', 'diptych', 'atlas', 'plate']);
export const INITIAL_COMPARE_VIEW = Object.freeze({ mobileTab: 'atlas' });

export function compareViewTransition(state = INITIAL_COMPARE_VIEW, event = {}) {
  const cur = state && (state.mobileTab === 'atlas' || state.mobileTab === 'plate') ? state : INITIAL_COMPARE_VIEW;
  switch (event.type) {
    case 'TAB': {
      const next = event.tab === 'plate' ? 'plate' : 'atlas';
      return cur.mobileTab === next ? cur : Object.freeze({ mobileTab: next });
    }
    case 'STEP_CHANGE':
    case 'PHASE_CHANGE':
      return cur.mobileTab === 'atlas' ? cur : INITIAL_COMPARE_VIEW;
    default:
      return cur;
  }
}

export function resolveCompareMode(state, { phase = '', hasPlate = false, isPhone = false, canvasToolActive = false } = {}) {
  if (phase !== 'compare' || !hasPlate) return 'off';
  if (isPhone) return !canvasToolActive && state?.mobileTab === 'plate' ? 'plate' : 'atlas';
  return 'diptych';
}
