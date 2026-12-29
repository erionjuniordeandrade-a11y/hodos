import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ECOG_CHANNEL_LABELS,
  generateEcogSamples,
  createEcogStrip,
  generateMepTrace,
  createMepMonitor,
} from '../../viewer/sim/sim_ecog.js';

test('generateEcogSamples produces realistic physiological amplitude hierarchy across all FSM states', () => {
  assert.equal(ECOG_CHANNEL_LABELS.length, 4);

  function measureRms(params) {
    let sumSq = 0;
    let count = 0;
    for (let i = 0; i < 400; i++) {
      const sample = generateEcogSamples({ ...params, timeSec: i * 0.005, channels: 4 });
      assert.ok(sample instanceof Float32Array);
      assert.equal(sample.length, 4);
      for (let ch = 0; ch < 4; ch++) {
        assert.ok(Number.isFinite(sample[ch]));
        sumSq += sample[ch] * sample[ch];
        count += 1;
      }
    }
    return Math.sqrt(sumSq / count);
  }

  const rmsRecovery = measureRms({ simState: 'RECOVERY', irritability: 0.1 });
  const rmsIdle = measureRms({ simState: 'IDLE', irritability: 0.1 });
  const rmsResponse = measureRms({ simState: 'RESPONSE_WINDOW', irritability: 0.1 });
  const rmsStimLow = measureRms({ simState: 'STIMULATING', stimMode: 'penfield_60hz', amplitudeMa: 2.0 });
  const rmsStimHigh = measureRms({ simState: 'STIMULATING', stimMode: 'penfield_60hz', amplitudeMa: 8.0 });
  const rmsStimHf = measureRms({ simState: 'STIMULATING', stimMode: 'taniguchi_hf', amplitudeMa: 5.0 });
  const rmsAd = measureRms({ simState: 'AFTERDISCHARGE', irritability: 0.6 });
  const rmsSeizure = measureRms({ simState: 'SEIZURE', irritability: 0.9 });

  assert.ok(rmsRecovery < rmsIdle, `RECOVERY (${rmsRecovery.toFixed(1)}) should be attenuated vs IDLE (${rmsIdle.toFixed(1)})`);
  assert.ok(Math.abs(rmsIdle - rmsResponse) < 1e-6, 'IDLE and RESPONSE_WINDOW share baseline rhythms');
  assert.ok(rmsStimHigh > rmsStimLow, `8 mA stim (${rmsStimHigh.toFixed(1)}) must exceed 2 mA stim (${rmsStimLow.toFixed(1)})`);
  assert.ok(rmsStimHf > rmsIdle, `HF train-of-5 (${rmsStimHf.toFixed(1)}) must exceed IDLE (${rmsIdle.toFixed(1)})`);
  assert.ok(rmsAd > rmsIdle * 2.5, `AFTERDISCHARGE (${rmsAd.toFixed(1)}) must spike well above IDLE (${rmsIdle.toFixed(1)})`);
  assert.ok(rmsSeizure > rmsAd, `SEIZURE (${rmsSeizure.toFixed(1)}) must exceed AFTERDISCHARGE (${rmsAd.toFixed(1)})`);
});

test('ECoG HF artifact uses one five-pulse train at either selectable ISI', () => {
  const baseline = generateEcogSamples();
  for (const isiMs of [2, 4]) {
    const sample = (stimTimeSec, options = {}) => generateEcogSamples({
      simState: 'STIMULATING', stimMode: 'taniguchi_hf', amplitudeMa: 20, isiMs,
      stimTimeSec, ...options,
    });
    for (let pulse = 0; pulse < 5; pulse++) {
      assert.ok(sample((pulse * isiMs + 0.25) / 1000)[1] > baseline[1] + 400);
      assert.deepEqual(sample((pulse * isiMs + 1) / 1000), baseline);
    }
    assert.deepEqual(sample(0.501), baseline);
    assert.deepEqual(sample(0, { amplitudeMa: 0 }), baseline);
    assert.ok(sample(0.001, { sampleWindowSec: 0.001 })[1] > baseline[1] + 400);
  }
});

test('createEcogStrip renders cleanly onto a 2D canvas context across state transitions', () => {
  let strokes = 0;
  let fills = 0;
  const mockCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: '',
    lineCap: '',
    font: '',
    setTransform() {},
    fillRect() { fills += 1; },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() { strokes += 1; },
    fillText() {},
  };
  const mockCanvas = {
    width: 480,
    height: 168,
    clientWidth: 480,
    clientHeight: 168,
    getContext: (kind) => (kind === '2d' ? mockCtx : null),
  };

  const strip = createEcogStrip(mockCanvas);
  for (const simState of ['IDLE', 'STIMULATING', 'AFTERDISCHARGE', 'SEIZURE', 'RECOVERY']) {
    strip.render({ simState, stimMode: 'penfield_60hz', amplitudeMa: 4.5, irritability: 0.5, dt: 1 / 60 });
  }
  assert.ok(fills >= 5);
  assert.ok(strokes >= 5);
  strip.reset();
  strip.destroy();
});

test('generateMepTrace scales CMAP amplitude, prolongs latency below 70%, and createMepMonitor renders cleanly', () => {
  const full = generateMepTrace({ mepAmplitudePct: 100, baselineLatencyMs: 22, sampleCount: 64 });
  const warn = generateMepTrace({ mepAmplitudePct: 55, baselineLatencyMs: 22, sampleCount: 64 });
  const crit = generateMepTrace({ mepAmplitudePct: 25, baselineLatencyMs: 22, sampleCount: 64 });

  assert.ok(full.baseline instanceof Float32Array && full.baseline.length === 64);
  assert.ok(full.live instanceof Float32Array && full.live.length === 64);

  const peakInfo = (arr) => {
    let maxVal = -Infinity;
    let maxIdx = 0;
    for (let i = 8; i < arr.length; i++) {
      assert.ok(Number.isFinite(arr[i]));
      if (arr[i] > maxVal) {
        maxVal = arr[i];
        maxIdx = i;
      }
    }
    return { maxVal, peakMs: (maxIdx / (arr.length - 1)) * 50 };
  };

  const pBase = peakInfo(full.baseline);
  const pFull = peakInfo(full.live);
  const pWarn = peakInfo(warn.live);
  const pCrit = peakInfo(crit.live);

  assert.ok(Math.abs(pBase.maxVal - pFull.maxVal) < 0.01, '100% live CMAP matches baseline peak');
  assert.ok(pBase.peakMs >= 20 && pBase.peakMs <= 24, `baseline CMAP peak ~22 ms, got ${pBase.peakMs}`);
  assert.ok(pFull.maxVal > pWarn.maxVal && pWarn.maxVal > pCrit.maxVal, 'CMAP peak drops with mepAmplitudePct');
  assert.ok(pCrit.peakMs > pBase.peakMs, `critical CMAP latency (${pCrit.peakMs.toFixed(1)}ms) should prolong vs baseline (${pBase.peakMs.toFixed(1)}ms)`);

  let strokes = 0;
  const drawnLabels = [];
  const mockCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: '',
    lineCap: '',
    font: '',
    setTransform() {},
    save() {},
    restore() {},
    setLineDash() {},
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() { strokes += 1; },
    fillText(txt) { drawnLabels.push(String(txt)); },
  };
  const mockCanvas = {
    width: 320,
    height: 74,
    clientWidth: 320,
    clientHeight: 74,
    getContext: (k) => (k === '2d' ? mockCtx : null),
  };

  const mon = createMepMonitor(mockCanvas);
  mon.render({ mepAmplitudePct: 100, mepStatus: 'stable' });
  mon.render({ mepAmplitudePct: 62, mepStatus: 'warning' });
  mon.render({ mepAmplitudePct: 32, mepStatus: 'critical' });
  assert.equal(strokes, 9, 'draw grid, reference and live trace for each rendering');
  assert.ok(drawnLabels.includes('Scripted dMEP'));
  assert.doesNotMatch(drawnLabels.join(' '), /%|\bms\b/);
  mon.destroy();
});

test('Hidden IOM panels never rescale their own backing pixels on high-DPI displays', () => {
  const mock = new Proxy({}, { get: () => () => {} });
  const previous = globalThis.window;
  try {
    globalThis.window = { devicePixelRatio: 2 };
    for (const createDisplay of [createEcogStrip, createMepMonitor]) {
      const canvas = { width: 360, height: 128, clientWidth: 0, clientHeight: 0, getContext: () => mock };
      const display = createDisplay(canvas);
      display.render();
      const size = [canvas.width, canvas.height];
      display.render();
      assert.deepEqual([canvas.width, canvas.height], size);
      canvas.clientWidth = 400;
      canvas.clientHeight = 148;
      display.render();
      assert.deepEqual([canvas.width, canvas.height], [800, 296]);
    }
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
