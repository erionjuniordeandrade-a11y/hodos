import test from 'node:test';
import assert from 'node:assert/strict';
import {createHeroState, HERO_STATES, heroTransition} from '../../viewer/hero_atlas_state.js';

const send = (state, type, values = {}) => heroTransition(state, {type, ...values});

test('homepage atlas uses a frozen, closed state list and a frozen initial state', () => {
  assert.deepEqual(HERO_STATES, ['poster', 'loading', 'explore', 'map', 'error']);
  assert.equal(Object.isFrozen(HERO_STATES), true);
  assert.equal(Object.isFrozen(createHeroState()), true);
});

test('poster opens to Explore, mode changes clear stale readouts, and controls clamp safely', () => {
  const poster = createHeroState();
  const loading = send(poster, 'LOAD');
  assert.equal(poster.status, 'poster');
  assert.equal(send(loading, 'READY').status, 'explore');
  assert.equal(send(send(poster, 'LOAD', {mode: 'map'}), 'READY').status, 'map');
  const queuedMap = send(loading, 'SELECT_MODE', {mode: 'map'});
  assert.equal(queuedMap.status, 'loading');
  assert.equal(send(queuedMap, 'READY').status, 'map');

  let state = send(loading, 'READY');
  state = send(state, 'SET_PEEL', {value: 85.4});
  assert.throws(() => send(state, 'SET_AMPLITUDE', {value: 18}), /Unknown hero event/);
  assert.equal(state.peelPercent, 85);
  assert(!('amplitudeMa' in state));
  const result = {outcome: 'study'};
  state = send(state, 'PROBE', {result});
  assert.equal(state.probeResult, result);
  state = send(state, 'SELECT_MODE', {mode: 'map'});
  assert.equal(state.status, 'map');
  assert.equal(state.probeResult, null);
  assert.equal(send(state, 'SET_PEEL', {value: -5}).peelPercent, 0);
  assert.throws(() => send(state, 'SET_AMPLITUDE', {value: 0}), /Unknown hero event/);
  assert.equal(send(state, 'SET_PEEL', {value: NaN}), state);
});

test('load failures return to the poster on retry and malformed events are rejected', () => {
  let state = send(createHeroState(), 'LOAD');
  state = send(state, 'ERROR', {message: 'network failed'});
  assert.equal(state.status, 'error');
  assert.equal(state.error, 'network failed');
  state = send(state, 'LOAD');
  assert.equal(state.status, 'loading');
  assert.equal(send(state, 'READY').status, 'explore');
  assert.throws(() => send(state, 'UNKNOWN'), /Unknown hero event/);
  assert.throws(() => heroTransition({status: 'impossible'}, {type: 'LOAD'}), /Unknown hero state/);
});
