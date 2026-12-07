import test from 'node:test';
import assert from 'node:assert/strict';
import { puzzleCountdown, PUZZLE_SECONDS } from '../../viewer/drills/drills_timer.js';

test('the puzzle clock counts down from 1:30 and stops at Time', () => {
  assert.equal(PUZZLE_SECONDS, 90);
  assert.deepEqual(puzzleCountdown(0, 0), { remaining: 90, over: false, text: '1:30' });
  assert.equal(puzzleCountdown(0, 400).text, '1:30', 'a partial second still shows the whole second');
  assert.equal(puzzleCountdown(0, 31_000).text, '0:59');
  assert.equal(puzzleCountdown(0, 89_100).text, '0:01');
  assert.deepEqual(puzzleCountdown(0, 90_000), { remaining: 0, over: true, text: 'Time' });
  assert.equal(puzzleCountdown(0, 500_000).remaining, 0);
  assert.equal(puzzleCountdown(5_000, 1_000).text, '1:30', 'a clock that runs backwards never goes above the limit');
  assert.equal(puzzleCountdown(NaN, 1_000).text, '1:30');
});
