import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildTractSpatialIndex} from '../../viewer/sim/sim_spatial.js';
import {decodeAtlasBundle} from '../../viewer/atlas_data.js';
import {HERO_TRACT_IDS, HERO_TRACT_INFO, probeHeroBrain} from '../../viewer/hero_map_probe.js';

const atlas = new URL('../../viewer/atlas/', import.meta.url);
const tractsJson = JSON.parse(await readFile(new URL('tracts.json', atlas), 'utf8'));
const node = await readFile(new URL('tracts.bin', atlas));
const buffer = node.buffer.slice(node.byteOffset, node.byteOffset + node.byteLength);
const index = buildTractSpatialIndex(tractsJson, buffer, HERO_TRACT_IDS);

// Densest sampled point of a bundle: guarantees a real streamline sits inside the 5 mm probe sphere.
function densePoint(id) {
  const meta = tractsJson.bundles.find((b) => b.id === id);
  const lines = decodeAtlasBundle(meta, buffer);
  let best = {point: null, fraction: -1};
  for (let i = 0; i < lines.length; i += 8) {
    for (const p of [8, 12, 16, 20]) {
      const f = index.querySphere(lines[i][p], 5).tracts[id]?.fraction ?? 0;
      if (f > best.fraction) best = {point: lines[i][p], fraction: f};
    }
  }
  return best.point;
}

test('all featured bundles resolve to published studies on real sampled geometry', () => {
  assert.equal(HERO_TRACT_IDS.length, 14);
  for (const id of HERO_TRACT_IDS) {
    const point = densePoint(id);
    for (const mode of ['explore', 'map']) {
      const r = probeHeroBrain(point, {mode, spatialIndex: index, preferTractId: id});
      assert.equal(r.tractId, id);
      assert.equal(r.tract, HERO_TRACT_INFO[id]);
      assert.ok(r.fraction > 0 && r.fraction <= 1);
      assert.ok(r.elapsedMs >= 0 && r.tract.colorHex && r.tract.name && r.link.lessonHref);
      assert.equal(r.outcome, mode === 'map' ? 'study' : 'explore');
      if (mode === 'map') {
        assert.match(r.link.href, /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/);
        assert(r.explanation.includes(r.tract.summary));
      } else assert.match(r.explanation, /streamlines/);
      for (const k of ['positive','deficit','patientUtterance','amplitudeMa','score']) assert(!(k in r));
    }
  }
});

test('a preferred tract cannot manufacture a hit or a negative mapping result', () => {
  const r = probeHeroBrain([900, 900, 900], {mode: 'map', spatialIndex: index, preferTractId: 'CST_L'});
  assert.equal(r.hit, false);
  assert.equal(r.outcome, 'empty');
  assert.equal(r.tractId, null);
  assert.match(r.explanation, /cannot establish/);
  assert.throws(() => probeHeroBrain([NaN, 0, 0]), /finite/);
  assert.throws(() => probeHeroBrain([0, 0, 0]), /spatialIndex/);
});
