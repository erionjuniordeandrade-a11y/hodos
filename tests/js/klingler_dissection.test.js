import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  KLINGLER_STRATA,
  INITIAL_KLINGLER,
  klinglerLayer,
  klinglerTransition,
} from '../../viewer/klingler_dissection.js';

const tractsJson = JSON.parse(
  await readFile(new URL('../../viewer/atlas/tracts.json', import.meta.url), 'utf8'),
);
const installedIds = new Set(tractsJson.bundles.map(b => b.id));

test('Klingler strata resolve only to installed HCP1065 bundle IDs in both L and R', () => {
  assert.equal(KLINGLER_STRATA.length, 6);
  for (const hemi of ['L', 'R']) {
    for (let step = 0; step < KLINGLER_STRATA.length; step++) {
      const layer = klinglerLayer({ active: true, step, hemi, dec: false });
      assert.equal(layer.view, hemi === 'R' ? 'right' : 'left');
      for (const id of [...layer.bundles, ...layer.ghost]) {
        assert(installedIds.has(id), `Unknown bundle ${id} at step ${step} (${hemi})`);
      }
    }
  }
});

test('Klingler peel increases monotonically from 0% to 100% and copy has no em/en dashes', () => {
  let prev = -1;
  for (const stratum of KLINGLER_STRATA) {
    assert(stratum.peel > prev, `Peel must increase at ${stratum.id}`);
    prev = stratum.peel;
    assert.doesNotMatch(`${stratum.title} ${stratum.depth} ${stratum.note}`, /[—–]/);
  }
  assert.equal(KLINGLER_STRATA[0].peel, 0);
  assert.equal(KLINGLER_STRATA.at(-1).peel, 100);
});

test('Klingler state machine clamps steps and preserves hemisphere and DEC toggle', () => {
  let s = klinglerTransition(INITIAL_KLINGLER, { type: 'enter', step: 1, hemi: 'L' });
  assert.equal(s.active, true);
  assert.equal(s.step, 1);

  s = klinglerTransition(s, { type: 'prev' });
  assert.equal(s.step, 0);
  s = klinglerTransition(s, { type: 'prev' });
  assert.equal(s.step, 0);

  s = klinglerTransition(s, { type: 'step', step: 99 });
  assert.equal(s.step, KLINGLER_STRATA.length - 1);
  s = klinglerTransition(s, { type: 'next' });
  assert.equal(s.step, KLINGLER_STRATA.length - 1);

  s = klinglerTransition(s, { type: 'hemi', hemi: 'R' });
  assert.equal(s.hemi, 'R');
  s = klinglerTransition(s, { type: 'dec' });
  assert.equal(s.dec, true);

  s = klinglerTransition(s, { type: 'exit' });
  assert.equal(s.active, false);
});
