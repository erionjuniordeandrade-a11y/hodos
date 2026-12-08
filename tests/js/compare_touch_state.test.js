import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOUCH_LOCK_STATES,
  INITIAL_TOUCH_LOCK,
  touchLockTransition,
  touchShieldActive,
  COMPARE_MODES,
  INITIAL_COMPARE_VIEW,
  compareViewTransition,
  resolveCompareMode,
} from '../../viewer/compare_touch_state.js';

test('mobile touch lock: closed state list, toggle, and auto-relock on step change or lesson exit', () => {
  assert.deepEqual(TOUCH_LOCK_STATES, ['locked', 'interactive']);
  assert.equal(INITIAL_TOUCH_LOCK.mode, 'locked');
  assert.equal(touchShieldActive(INITIAL_TOUCH_LOCK, { lessonActive: true, isPhone: true }), true);
  assert.equal(touchShieldActive(INITIAL_TOUCH_LOCK, { lessonActive: true, isPhone: false }), false);
  assert.equal(touchShieldActive(INITIAL_TOUCH_LOCK, { lessonActive: false, isPhone: true }), false);

  const unlocked = touchLockTransition(INITIAL_TOUCH_LOCK, { type: 'TOGGLE' });
  assert.equal(unlocked.mode, 'interactive');
  assert.equal(touchShieldActive(unlocked, { lessonActive: true, isPhone: true }), false);

  assert.equal(touchLockTransition(unlocked, { type: 'STEP_CHANGE' }).mode, 'locked');
  assert.equal(touchLockTransition(unlocked, { type: 'EXIT_LESSON' }).mode, 'locked');
});

test('compare diptych: desktop activates diptych on compare+plate, phone switches atlas/plate tabs and resets on step change', () => {
  assert.deepEqual(COMPARE_MODES, ['off', 'diptych', 'atlas', 'plate']);
  assert.equal(resolveCompareMode(INITIAL_COMPARE_VIEW, { phase: 'orient', hasPlate: true, isPhone: false }), 'off');
  assert.equal(resolveCompareMode(INITIAL_COMPARE_VIEW, { phase: 'compare', hasPlate: false, isPhone: false }), 'off');
  assert.equal(resolveCompareMode(INITIAL_COMPARE_VIEW, { phase: 'compare', hasPlate: true, isPhone: false }), 'diptych');
  assert.equal(resolveCompareMode(INITIAL_COMPARE_VIEW, { phase: 'compare', hasPlate: true, isPhone: true }), 'atlas');

  const onPlate = compareViewTransition(INITIAL_COMPARE_VIEW, { type: 'TAB', tab: 'plate' });
  assert.equal(resolveCompareMode(onPlate, { phase: 'compare', hasPlate: true, isPhone: true }), 'plate');
  assert.equal(resolveCompareMode(onPlate, { phase: 'compare', hasPlate: true, isPhone: true, canvasToolActive: true }), 'atlas');
  assert.equal(resolveCompareMode(onPlate, { phase: 'compare', hasPlate: true, isPhone: false }), 'diptych');

  const reset = compareViewTransition(onPlate, { type: 'STEP_CHANGE' });
  assert.equal(reset.mobileTab, 'atlas');
});
