import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { buildTractSpatialIndex } from '../../viewer/sim/sim_spatial.js';
import { SURGICAL_PUZZLES, getPuzzleByNumber } from '../../viewer/drills/drills_data.js';
import {
  DRILL_MODES, DRILL_PHASES, createDrillsState, drillsTransition, evaluatePuzzleDecision, evaluateSculptedDepth,
  summarizeBenchmark, encodeChallengeUrl, decodeChallengeSearch, orderedChoices,
} from '../../viewer/drills/drills_engine.js';
import { generateQrMatrix, renderQrSvgMarkup, reedSolomonRemainder } from '../../viewer/drills/drills_qr.js';

const root = new URL('../../viewer/atlas/', import.meta.url);
const tractsJson = JSON.parse(await readFile(new URL('tracts.json', root), 'utf8'));
const tractsBin = await readFile(new URL('tracts.bin', root));
const index = buildTractSpatialIndex(tractsJson, tractsBin);
const realIds = new Set(tractsJson.bundles.map((b) => b.id));

describe('surgical puzzles are grounded in the real HCP1065 atlas', () => {
  test('six curated puzzles, one optimal choice each, real tract ids and shifts', () => {
    assert.equal(SURGICAL_PUZZLES.length, 6);
    assert.deepEqual(SURGICAL_PUZZLES.map((p) => p.number), [1, 2, 3, 4, 5, 6]);
    assert.ok(Object.isFrozen(SURGICAL_PUZZLES));
    for (const p of SURGICAL_PUZZLES) {
      assert.equal(p.choices.length, 4, p.id);
      assert.equal(p.choices.filter((c) => c.isOptimal).length, 1, p.id);
      for (const id of [...p.keyTracts, p.sculptor.tractId]) assert.ok(realIds.has(id), `${p.id}: ${id} must exist in tracts.json`);
      assert.ok(p.cavityRadiusMm >= 8 && p.cavityRadiusMm <= 12);
      for (const c of p.choices) {
        assert.ok(c.livedPatientSim.length > 20 && c.teachingTakeaway.length > 20 && c.day7Outcome && c.month6Outcome, `${p.id}/${c.id}`);
        assert.ok(Number.isFinite(c.utilityDelta) && c.permanentProbPct >= 0 && c.permanentProbPct <= 100);
      }
    }
    assert.equal(getPuzzleByNumber(3).id, 'p3-posterior-insula-cst');
    assert.equal(getPuzzleByNumber(9), null);
    const mag = (n) => Math.hypot(...getPuzzleByNumber(n).atlasShiftMm);
    assert.ok(Math.abs(mag(1) - 4.5) < 0.3 && Math.abs(mag(3) - 4.5) < 0.3 && Math.abs(mag(6) - 3.0) < 0.3);
  });

  test('probe points sit on real streamlines and the shifted tract is closer or comparable to the probe', () => {
    for (const p of SURGICAL_PUZZLES) {
      const ev = evaluatePuzzleDecision(p, p.choices.find((c) => c.isOptimal).id, p.seed, index);
      const primary = ev.tractShifts[p.keyTracts[0]];
      assert.equal(primary.source, 'curated');
      assert.ok(Number.isFinite(primary.atlasDistanceMm) && Number.isFinite(primary.patientDistanceMm), p.id);
      // Some key tract must pass within 8 mm of the probe in patient space (the puzzle is about that tract).
      const best = Math.min(...p.keyTracts.map((t) => ev.tractShifts[t].patientDistanceMm ?? Infinity));
      assert.ok(best <= 8, `${p.id}: nearest shifted key tract ${best} mm`);
      assert.ok(primary.atlasHitPct >= 0 && primary.patientHitPct >= 0 && primary.patientHitPct <= 100);
    }
    // Puzzle 1: IFOF fills the DES sphere in the atlas at the limen site but less of it in this patient.
    const e1 = evaluatePuzzleDecision(getPuzzleByNumber(1), 'A', 1101, index).tractShifts.IFOF_L;
    assert.equal(e1.atlasHitPct, 100);
    assert.ok(e1.patientHitPct < e1.atlasHitPct && e1.patientDistanceMm > e1.atlasDistanceMm, JSON.stringify(e1));
    // Puzzle 3: the shifted CST engages less of the probe sphere than the atlas, so the atlas misreads the margin.
    const e3 = evaluatePuzzleDecision(getPuzzleByNumber(3), 'A', 1103, index).tractShifts.CST_L;
    assert.ok(e3.patientHitPct < e3.atlasHitPct, JSON.stringify(e3));
  });
});

describe('decision evaluation', () => {
  test('the optimal choice beats every alternative; the atlas-only choice scores 0', () => {
    for (const p of SURGICAL_PUZZLES) {
      const opt = p.choices.find((c) => c.isOptimal);
      const evOpt = evaluatePuzzleDecision(p, opt.id, p.seed);
      assert.equal(evOpt.normalizedScore, 1, p.id);
      assert.equal(evOpt.regretDelta, 0);
      assert.equal(evOpt.chosenUtility, evOpt.oracleUtility);
      assert.equal(evaluatePuzzleDecision(p, p.atlasChoiceId, p.seed).normalizedScore, 0, `${p.id} atlas`);
      for (const c of p.choices.filter((x) => !x.isOptimal)) {
        const ev = evaluatePuzzleDecision(p, c.id, p.seed);
        assert.ok(ev.chosenUtility < evOpt.chosenUtility, `${p.id}/${c.id}`);
        assert.ok(ev.regretDelta > 0);
        assert.ok(ev.normalizedScore >= 0 && ev.normalizedScore < 1);
        assert.ok(ev.oracleUtility > ev.atlasOnlyUtility);
      }
    }
    assert.throws(() => evaluatePuzzleDecision(SURGICAL_PUZZLES[0], 'Z'), /Unknown choice/);
    const ev = evaluatePuzzleDecision(getPuzzleByNumber(3), 'B', 1103, index);
    assert.equal(ev.permanentProbPct, 60);
    assert.match(ev.livedPatientSim, /Day 7/);
  });

  test('Outcome Sculptor raises permanent deficit risk past the boundary and drops EoR when backing off', () => {
    for (const p of SURGICAL_PUZZLES) {
      let prevPerm = -1, prevEor = -1, prevTrans = -1;
      for (let mm = -5; mm <= 10; mm += 1) {
        const s = evaluateSculptedDepth(p, mm, index);
        assert.ok(s.permanentProbPct >= prevPerm, `${p.id} perm monotonic at ${mm}`);
        assert.ok(s.transientProbPct >= prevTrans);
        assert.ok(s.eorPct >= prevEor);
        prevPerm = s.permanentProbPct; prevEor = s.eorPct; prevTrans = s.transientProbPct;
        assert.equal(s.riskLevel, mm >= p.sculptor.boundaryMm ? 'critical' : mm >= p.sculptor.boundaryMm - 2 ? 'caution' : 'safe');
        assert.ok(s.cavityRadiusMm >= 4);
      }
      const safe = evaluateSculptedDepth(p, 0, index), crit = evaluateSculptedDepth(p, 10, index);
      assert.ok(crit.permanentProbPct > safe.permanentProbPct + 20, p.id);
      assert.equal(crit.threatenedTracts[0].status, 'transected');
      assert.equal(crit.threatenedTracts[0].tractId, p.sculptor.tractId);
      assert.ok(crit.livedSpeechOrVisionSample.startsWith('Day 7'));
      assert.ok(evaluateSculptedDepth(p, -5).eorPct < p.eorStartPct);
    }
    const s = evaluateSculptedDepth(getPuzzleByNumber(1), 4, index);
    assert.equal(s.riskLevel, 'critical');
    assert.ok(Number.isFinite(s.groundedMarginMm));
    assert.match(s.month6Summary, /Month 6/);
    assert.equal(evaluateSculptedDepth(getPuzzleByNumber(1), 99).extraDepthMm, 10);
  });
});

describe('drills FSM and Hodos-Bench', () => {
  test('practice mode reveals feedback, enables the sculptor, retries and advances', () => {
    assert.deepEqual([...DRILL_MODES], ['practice', 'benchmark', 'conference']);
    assert.deepEqual([...DRILL_PHASES], ['prompt', 'revealed', 'summary']);
    let s = createDrillsState({ puzzleIndex: 2, seed: 99, mode: 'practice' });
    assert.equal(s.phase, 'prompt');
    assert.equal(drillsTransition(s, { type: 'SET_SCULPT', mm: 3 }).event.ok, false);
    let out = drillsTransition(s, { type: 'CHOOSE', choiceId: 'B' }, index);
    assert.equal(out.event.type, 'ANSWER_REVEALED');
    s = out.state;
    assert.equal(s.phase, 'revealed');
    assert.equal(s.sculptDepthMm, 5);
    assert.equal(drillsTransition(s, { type: 'CHOOSE', choiceId: 'A' }).event.reason, 'already_answered');
    out = drillsTransition(s, { type: 'SET_SCULPT', mm: 12 }, index);
    assert.equal(out.state.sculptDepthMm, 10);
    assert.equal(out.event.sculpt.riskLevel, 'critical');
    s = drillsTransition(out.state, { type: 'RETRY' }).state;
    assert.equal(s.phase, 'prompt');
    assert.deepEqual(s.results, {});
    s = drillsTransition(s, { type: 'NEXT' }).state;
    assert.equal(s.puzzleIndex, 3);
    assert.equal(drillsTransition(s, { type: 'CHOOSE', choiceId: 'Q' }).event.reason, 'unknown_choice');
  });

  test('benchmark is blind, one attempt, sequential, and summarises against oracle and atlas-only', () => {
    let s = createDrillsState({ puzzleIndex: 4, seed: 7, mode: 'benchmark', trainingLevel: 'fellow' });
    assert.equal(s.puzzleIndex, 0, 'benchmark always starts at puzzle 1');
    assert.equal(drillsTransition(s, { type: 'NEXT' }).event.reason, 'answer_first');
    assert.equal(drillsTransition(s, { type: 'SELECT_PUZZLE', index: 4 }).event.reason, 'benchmark_is_sequential');
    assert.equal(drillsTransition(s, { type: 'SHOW_SUMMARY' }).event.reason, 'benchmark_is_incomplete');
    const seen = [];
    for (let i = 0; i < 6; i++) {
      const p = SURGICAL_PUZZLES[s.puzzleIndex];
      seen.push(p.number);
      const out = drillsTransition(s, { type: 'CHOOSE', choiceId: p.choices.find((c) => c.isOptimal).id }, index);
      assert.equal(out.event.blind, true);
      assert.equal(out.state.evaluation, null, 'no feedback leaks in benchmark mode');
      assert.equal(out.event.evaluation, undefined);
      s = out.state;
      if (i < 5) assert.equal(s.phase, 'prompt');
    }
    assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
    assert.equal(s.phase, 'summary');
    assert.equal(drillsTransition(s, { type: 'RETRY' }).event.reason, 'benchmark_one_attempt');
    const sum = summarizeBenchmark(s);
    assert.equal(sum.completedCount, 6);
    assert.equal(sum.totalPuzzles, 6);
    assert.equal(sum.meanNormalizedScore, 1);
    assert.equal(sum.oracleBenchmark, 1.0);
    assert.equal(sum.infoGainBenchmark, 0.76);
    assert.equal(sum.atlasOnlyBenchmark, 0.0);
    assert.equal(sum.trainingLevel, 'fellow');
    assert.equal(drillsTransition(s, { type: 'SELECT_PUZZLE', index: 0 }).event.reason, 'benchmark_is_sequential');
    const exported = JSON.parse(sum.exportableJsonText);
    assert.equal(exported.schema, 'hodos-bench-v1');
    assert.equal(exported.perPuzzle.length, 6);
    assert.equal(exported.perPuzzle.filter((row) => row.answered).length, 6);
    assert.equal(exported.benchmarkSource.includes('supplied teaching benchmark'), true);
    assert.deepEqual(exported, JSON.parse(JSON.stringify(sum.exportableJson)));

    // An agent that always trusts the atlas scores exactly 0.
    let a = createDrillsState({ puzzleIndex: 0, seed: 7, mode: 'benchmark' });
    for (let i = 0; i < 6; i++) a = drillsTransition(a, { type: 'CHOOSE', choiceId: SURGICAL_PUZZLES[a.puzzleIndex].atlasChoiceId }).state;
    assert.equal(summarizeBenchmark(a).meanNormalizedScore, 0);
    assert.equal(summarizeBenchmark(createDrillsState({ mode: 'benchmark' })).completedCount, 0);
  });

  test('choice order is seeded, stable, and covers every choice once', () => {
    const p = getPuzzleByNumber(2);
    const one = orderedChoices(p, 123).map((o) => o.choice.id);
    assert.deepEqual(one, orderedChoices(p, 123).map((o) => o.choice.id));
    assert.deepEqual([...one].sort(), ['A', 'B', 'C', 'D']);
    assert.deepEqual(orderedChoices(p, 1).map((o) => o.displayLetter), ['A', 'B', 'C', 'D']);
    const orders = new Set(Array.from({ length: 24 }, (_, i) => orderedChoices(p, i + 1).map((o) => o.choice.id).join('')));
    assert.ok(orders.size > 3, 'different seeds give different orders');
    assert.equal(createDrillsState({ mode: 'bogus', trainingLevel: 'x', puzzleIndex: 99 }).mode, 'practice');
    assert.equal(createDrillsState({ mode: 'benchmark' }).trainingLevel, 'unprovided');
    assert.equal(JSON.parse(summarizeBenchmark(createDrillsState({ mode: 'benchmark' })).exportableJsonText).trainingLevel, 'unprovided');
    assert.equal(createDrillsState({ mode: 'benchmark', trainingLevel: 'senior-resident' }).trainingLevel, 'senior-resident');
  });
});

describe('tumor board challenge URL and QR', () => {
  test('challenge URL round-trips and bad input falls back safely', () => {
    const url = encodeChallengeUrl('https://hodosatlas.com/labs/drills?old=1#x', { puzzleNumber: 3, seed: 1234567890, mode: 'conference' });
    assert.equal(url, 'https://hodosatlas.com/labs/drills?puzzle=3&seed=1234567890&mode=conference');
    const d = decodeChallengeSearch(new URL(url).search);
    assert.deepEqual([d.puzzleNumber, d.puzzleIndex, d.seed, d.mode, d.valid, d.hasChallenge], [3, 2, 1234567890, 'conference', true, true]);
    const bad = decodeChallengeSearch('?puzzle=9&seed=-4&mode=evil');
    assert.deepEqual([bad.puzzleNumber, bad.mode, bad.valid, bad.hasChallenge], [1, 'practice', false, false]);
    assert.equal(decodeChallengeSearch('').valid, false);
    assert.match(encodeChallengeUrl('/labs/drills', { puzzleNumber: 99 }), /puzzle=6/);
  });

  // Independent decoder: reads format info, unmasks, de-interleaves, checks Reed-Solomon, returns the text.
  function decodeQr(q) {
    const { size, modules, version } = q;
    const get = (x, y) => modules[y * size + x];
    const bitsA = [];
    for (let i = 0; i <= 5; i++) bitsA[i] = get(8, i);
    bitsA[6] = get(8, 7); bitsA[7] = get(8, 8); bitsA[8] = get(7, 8);
    for (let i = 9; i < 15; i++) bitsA[i] = get(14 - i, 8);
    const bitsB = [];
    for (let i = 0; i < 8; i++) bitsB[i] = get(size - 1 - i, 8);
    for (let i = 8; i < 15; i++) bitsB[i] = get(8, size - 15 + i);
    const val = (b) => b.reduce((a, bit, i) => a | (bit << i), 0);
    const fmt = val(bitsA);
    assert.equal(fmt, val(bitsB), 'both format copies agree');
    let rem = (fmt ^ 0x5412) >>> 10;
    const data5 = rem; rem = data5;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    assert.equal(((data5 << 10) | rem) ^ 0x5412, fmt, 'format BCH valid');
    const mask = data5 & 7, ecl = (data5 >>> 3) === 1 ? 'L' : 'M';
    const maskFn = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0][mask];
    // Rebuild the function-pattern map by drawing an empty symbol of the same version.
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const mark = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < size && y < size) fn[y][x] = true; };
    mark(0, 0, 9, 9); mark(size - 8, 0, 8, 9); mark(0, size - 8, 9, 8);
    for (let i = 0; i < size; i++) { fn[6][i] = true; fn[i][6] = true; }
    const pos = { 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] }[version];
    for (const cy of pos) for (const cx of pos) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
      mark(cx - 2, cy - 2, 5, 5);
    }
    const bits = [];
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fn[y][x]) bits.push(get(x, y) ^ (maskFn(x, y) ? 1 : 0));
      }
    }
    const SPEC = { 2: { L: [34, 10, 1], M: [28, 16, 1] }, 3: { L: [55, 15, 1], M: [44, 26, 1] }, 4: { L: [80, 20, 1], M: [64, 18, 2] },
      5: { L: [108, 26, 1], M: [86, 24, 2] }, 6: { L: [136, 18, 2], M: [108, 16, 4] } };
    const [dataCw, ecPer, blocks] = SPEC[version][ecl];
    const cw = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    const per = dataCw / blocks, dBlocks = Array.from({ length: blocks }, () => []), eBlocks = Array.from({ length: blocks }, () => []);
    let k = 0;
    for (let i = 0; i < per; i++) for (let b = 0; b < blocks; b++) dBlocks[b].push(cw[k++]);
    for (let i = 0; i < ecPer; i++) for (let b = 0; b < blocks; b++) eBlocks[b].push(cw[k++]);
    for (let b = 0; b < blocks; b++) assert.deepEqual(reedSolomonRemainder(dBlocks[b], ecPer), eBlocks[b], `RS block ${b}`);
    const stream = dBlocks.flat().flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >>> (7 - i)) & 1));
    const num = (from, len) => stream.slice(from, from + len).reduce((a, b) => (a << 1) | b, 0);
    assert.equal(num(0, 4), 0b0100, 'byte mode');
    const len = num(4, 8);
    const bytes = Uint8Array.from({ length: len }, (_, i) => num(12 + i * 8, 8));
    return new TextDecoder().decode(bytes);
  }

  test('QR matrix has valid structure and decodes back to the text (independent decoder)', () => {
    const texts = ['hi there!', 'https://hodosatlas.com/labs/drills?puzzle=3&seed=1234567890&mode=conference',
      'Hodos Ünïcode ✓ 脳', 'x'.repeat(40), 'y'.repeat(60), 'z'.repeat(100)];
    for (const text of texts) {
      for (const ecl of [undefined, 'L', 'M']) {
        let q;
        try { q = generateQrMatrix(text, { ecl }); } catch (e) { assert.match(e.message, /does not fit/); continue; }
        assert.equal(q.size, 17 + 4 * q.version);
        assert.ok(q.version >= 2 && q.version <= 6);
        assert.equal(q.modules.length, q.size * q.size);
        const at = (x, y) => q.modules[y * q.size + x];
        for (const [ox, oy] of [[0, 0], [q.size - 7, 0], [0, q.size - 7]]) {
          assert.equal(at(ox, oy), 1); assert.equal(at(ox + 3, oy + 3), 1); assert.equal(at(ox + 1, oy + 1), 0); assert.equal(at(ox + 6, oy + 6), 1);
        }
        for (let i = 8; i < q.size - 8; i++) assert.equal(at(i, 6), i % 2 === 0 ? 1 : 0, 'timing row');
        assert.equal(at(8, q.size - 8), 1, 'dark module');
        assert.equal(decodeQr(q), text, `${q.version}-${q.ecl}`);
      }
    }
    assert.deepEqual(Array.from(generateQrMatrix('same').modules), Array.from(generateQrMatrix('same').modules), 'deterministic');
    assert.throws(() => generateQrMatrix('q'.repeat(200)), /does not fit/);
  });

  test('QR SVG markup is style-free and renders crisp cells', () => {
    const svg = renderQrSvgMarkup('https://hodosatlas.com/labs/drills?puzzle=1&seed=7&mode=practice', { label: 'Tumor board "challenge" <1>' });
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+"/);
    assert.doesNotMatch(svg, /style=/);
    assert.match(svg, /shape-rendering="crispEdges"/);
    assert.match(svg, /aria-label="Tumor board &quot;challenge&quot; &lt;1&gt;"/);
    assert.match(svg, /<path d="M\d+ \d+h\d+v1h-\d+z/);
    assert.ok(svg.endsWith('</svg>'));
    assert.ok(svg.length < 12000);
  });
});
