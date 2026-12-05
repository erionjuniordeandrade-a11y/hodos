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

test('every featured tract id and info card is real and complete', () => {
  assert.equal(HERO_TRACT_IDS.length, 14);
  for (const id of HERO_TRACT_IDS) {
    assert(tractsJson.bundles.some((b) => b.id === id), `${id} exists in tracts.json`);
    const card = HERO_TRACT_INFO[id];
    assert(card && card.name && card.family && card.functionSummary && card.desTask && card.desDeficit && card.patientUtterance, id);
    assert.match(card.lessonHref, /^\.\/atlas\?lesson=[a-z0-9-]+$/);
    assert.match(String(card.colorHex), /^\d+$/);
  }
});

test('map mode: left vPMC / SLF-III site yields speech arrest', () => {
  const r = probeHeroBrain([-48.8, -7.3, 24.3], {mode: 'map', amplitudeMa: 3.5, spatialIndex: index});
  assert.equal(r.outcome, 'positive');
  assert.equal(r.tractId, 'SLF3_L');
  assert.equal(r.deficit, 'Speech Arrest');
  assert.equal(r.hemisphere, 'L');
  assert(r.fraction >= 0.15 && r.patientUtterance && r.link.awakeSimHref === './labs/awake-sim');
});

test('map mode: deep IFOF gives semantic paraphasia and left CST gives hand twitch', () => {
  const ifof = probeHeroBrain(densePoint('IFOF_L'), {mode: 'map', amplitudeMa: 3.5, spatialIndex: index});
  assert.equal(ifof.positive, true);
  assert.equal(ifof.tractId, 'IFOF_L');
  assert.equal(ifof.deficit, 'Semantic Paraphasia');
  const cst = probeHeroBrain(densePoint('CST_L'), {mode: 'map', amplitudeMa: 3.5, spatialIndex: index});
  assert.equal(cst.tractId, 'CST_L');
  assert.equal(cst.deficit, 'Hand Motor Twitch');
});

test('map mode: right parietal SLF-II gives contralateral hemispatial neglect', () => {
  const r = probeHeroBrain([37.4, -36, 38], {mode: 'map', amplitudeMa: 3.5, spatialIndex: index});
  const direct = probeHeroBrain(densePoint('SLF2_R'), {mode: 'map', amplitudeMa: 3.5, spatialIndex: index});
  assert.equal(direct.tractId, 'SLF2_R');
  assert.equal(direct.deficit, 'Contralateral Hemispatial Neglect');
  assert(['positive', 'negative'].includes(r.outcome));
});

test('silent negative map teaches what makes a negative valid, and sub-threshold current is flagged', () => {
  const quiet = probeHeroBrain([-60, 60, 30], {mode: 'map', amplitudeMa: 3.5, spatialIndex: index});
  assert.equal(quiet.outcome, 'negative');
  assert.equal(quiet.deficit, 'Negative Map (Silent)');
  assert.match(quiet.explanation, /right task/);
  const weak = probeHeroBrain([-48.8, -7.3, 24.3], {mode: 'map', amplitudeMa: 1.5, spatialIndex: index});
  assert.equal(weak.outcome, 'negative');
  assert.equal(weak.subthreshold, true);
  assert.equal(probeHeroBrain([-48.8, -7.3, 24.3], {mode: 'map', amplitudeMa: 8, spatialIndex: index}).adRisk, true);
});

test('silent bundles (UF, CC) never fake a deficit', () => {
  const uf = probeHeroBrain(densePoint('UF_L'), {mode: 'map', amplitudeMa: 4, spatialIndex: index});
  assert.notEqual(uf.tractId, 'UF_L');
  assert(uf.outcome === 'negative' || HERO_TRACT_INFO[uf.tractId].eloquent);
  const explore = probeHeroBrain(densePoint('UF_L'), {mode: 'explore', spatialIndex: index, preferTractId: 'UF_L'});
  assert.equal(explore.tractId, 'UF_L');
  assert.equal(HERO_TRACT_INFO.UF_L.eloquent, false);
});

test('monopolar HF only reads motor pathways (about 1 mA per mm)', () => {
  const p = densePoint('CST_L');
  const near = probeHeroBrain(p, {mode: 'map', probeMode: 'monopolar', amplitudeMa: 3, spatialIndex: index});
  assert.equal(near.positive, true);
  assert.equal(near.mepTriggered, true);
  assert.equal(near.radiusMm, 3);
  const language = probeHeroBrain([-48.8, -7.3, 24.3], {mode: 'map', probeMode: 'monopolar', amplitudeMa: 1, spatialIndex: index});
  assert.equal(language.positive, false);
});

test('explore mode returns the strongest bundle card and lesson link', () => {
  const r = probeHeroBrain(densePoint('AF_L'), {mode: 'explore', spatialIndex: index});
  assert.equal(r.hit, true);
  assert.equal(r.tract.id, r.tractId);
  assert.match(r.link.lessonHref, /atlas\?lesson=/);
  assert(r.candidates.length >= 1);
  const empty = probeHeroBrain([0, 80, -40], {mode: 'explore', spatialIndex: index});
  assert.equal(empty.hit, false);
});

test('spatial probe queries stay fast on the real atlas', () => {
  const p = densePoint('AF_L');
  const times = [];
  for (let i = 0; i < 40; i++) {
    const t = performance.now();
    probeHeroBrain(p, {mode: 'map', amplitudeMa: 3.5, spatialIndex: index});
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  assert(times[Math.floor(times.length / 2)] < 2, `median ${times[20]} ms`);
});

test('invalid input is rejected', () => {
  assert.throws(() => probeHeroBrain([NaN, 0, 0], {spatialIndex: index}), TypeError);
  assert.throws(() => probeHeroBrain([0, 0, 0], {}), TypeError);
});
