// Real-time 4-channel intraoperative ECoG waveform synthesizer and clinical oscilloscope renderer.
// `generateEcogSamples` is pure, deterministic, and Node-testable with zero DOM dependencies.

import { normalizeHfIsiMs, STIM_CURRENT_LIMITS_MA } from './sim_neurophys_core.js';

export const ECOG_CHANNEL_LABELS = Object.freeze([
  'Ch1 (Ant)',
  'Ch2 (Mid)',
  'Ch3 (Post)',
  'Ch4 (Rim)',
]);

const TWO_PI = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Synthesize one time slice of multi-channel cortical ECoG activity (microvolts, µV).
 *
 * @param {object} params
 * @param {'IDLE'|'STIMULATING'|'RESPONSE_WINDOW'|'AFTERDISCHARGE'|'SEIZURE'|'RECOVERY'} [params.simState='IDLE']
 * @param {'penfield_60hz'|'taniguchi_hf'} [params.stimMode='penfield_60hz']
 * @param {number} [params.isiMs=4] Interstimulus interval for the HF train
 * @param {number} [params.pulseWidthUs=500] Individual HF pulse width
 * @param {number} [params.stimTimeSec] Time elapsed since the stimulation trigger
 * @param {number} [params.sampleWindowSec=0] Interval for peak capture on the strip
 * @param {number} [params.amplitudeMa=2.0]
 * @param {number} [params.irritability=0] Normalized 0..1 cortical irritability index
 * @param {number} [params.timeSec=0] Continuous simulation time in seconds
 * @param {number} [params.channels=4] Number of ECoG strip electrodes
 * @returns {Float32Array}
 */
export function generateEcogSamples({
  simState = 'IDLE',
  stimMode = 'penfield_60hz',
  amplitudeMa = 2.0,
  irritability = 0,
  timeSec = 0,
  stimTimeSec = timeSec,
  sampleWindowSec = 0,
  isiMs = 4,
  pulseWidthUs = 500,
  channels = 4,
} = {}) {
  const n = Math.max(1, Math.trunc(Number(channels) || 4));
  const out = new Float32Array(n);
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const isHf = stimMode === 'taniguchi_hf';
  const maxMa = isHf ? STIM_CURRENT_LIMITS_MA.taniguchi_hf.max : 12;
  const ma = clamp(Number.isFinite(amplitudeMa) ? amplitudeMa : 2.0, isHf ? 0 : 0.5, maxMa);
  const isiSec = normalizeHfIsiMs(isiMs) / 1000;
  const irr = clamp(Number.isFinite(irritability) ? irritability : 0, 0, 1);

  for (let ch = 0; ch < n; ch++) {
    const ph = ch * 1.17;
    // Physiological background cortical rhythms: alpha (9.5-11 Hz), beta (18-23 Hz), theta (5.5-6.5 Hz)
    const alpha = Math.sin(TWO_PI * (10.1 + ch * 0.27) * t + ph) * 14.0;
    const beta = Math.sin(TWO_PI * (19.3 + ch * 0.61) * t + ph * 1.9) * 6.5;
    const theta = Math.sin(TWO_PI * (5.8 + ch * 0.19) * t + ph * 0.6) * 7.5;
    const gammaRipple = Math.sin(TWO_PI * (31.7 + ch * 1.3) * t + ph * 2.3) * (2.5 + irr * 5.0);
    const baseline = alpha + beta + theta + gammaRipple;

    if (simState === 'RECOVERY') {
      // Post-ictal / cold-Ringer's voltage attenuation: low-amplitude slow delta returning toward baseline
      const slowDelta = Math.sin(TWO_PI * (1.8 + ch * 0.12) * t + ph) * 5.2;
      out[ch] = slowDelta + baseline * 0.22;
      continue;
    }

    if (simState === 'STIMULATING') {
      // Spatial falloff from active electrode (Ch2 / index 1 is closest to stimulation probe)
      const spatialGain = 1.0 - Math.min(0.45, Math.abs(ch - 1) * 0.16);
      if (isHf) {
        // The mapping trigger emits one train, with four intervals between five pulses.
        // Capture peaks between display samples so sub-millisecond pulses survive downsampling.
        const windowStartSec = stimTimeSec - sampleWindowSec;
        const pulseWidthSec = pulseWidthUs / 1e6;
        const firstPulse = Math.max(0, Math.floor((windowStartSec - pulseWidthSec) / isiSec) + 1);
        const activePulse = ma > 0 && firstPulse < 5 && firstPulse * isiSec <= stimTimeSec;
        out[ch] = baseline + (activePulse ? (38 + ma * 22) * spatialGain : 0);
      } else {
        // Low-frequency Penfield 60 Hz continuous biphasic pulse train
        const phase60 = ((t * 60 + ch * 0.04) % 1 + 1) % 1;
        const pulse = phase60 < 0.14 ? 1 : phase60 < 0.28 ? -0.92 : 0;
        const hum = Math.sin(TWO_PI * 60 * t + ch * 0.15) * 14;
        const artifact = (pulse * (36 + ma * 24) + hum * (0.4 + ma * 0.08)) * spatialGain;
        out[ch] = baseline + artifact;
      }
      continue;
    }

    if (simState === 'AFTERDISCHARGE') {
      // High-amplitude rhythmic ~3 Hz spike-and-wave afterdischarge propagating across contacts
      const lag = ch * 0.032;
      const adFreq = 2.9 + irr * 0.6;
      const cycle = (((t - lag) * adFreq) % 1 + 1) % 1;
      // Sharp narrow spike followed by high-voltage dome slow wave
      const spike = Math.exp(-Math.pow((cycle - 0.14) / 0.038, 2)) * 185
        - Math.exp(-Math.pow((cycle - 0.21) / 0.045, 2)) * 95;
      const slowWave = Math.sin(TWO_PI * Math.max(0, (cycle - 0.24) / 0.76)) * 68;
      const ampScale = (0.78 + irr * 0.42) * (1 - ch * 0.07);
      out[ch] = baseline * 0.5 + (spike + slowWave) * ampScale;
      continue;
    }

    if (simState === 'SEIZURE') {
      // Evolving high-frequency poly-spike ictal discharge recruiting all 4 channels
      const lag = ch * 0.018;
      const u = t - lag;
      const carrierFreq = 11.5 + 2.5 * Math.sin(TWO_PI * 0.35 * u);
      const polySpike =
        Math.pow(Math.sin(TWO_PI * carrierFreq * u + ph * 0.3), 3) * 260 +
        Math.sin(TWO_PI * 23.5 * u + ph) * 115 +
        Math.sin(TWO_PI * 4.2 * u + ch * 0.4) * 90;
      const envelope = 0.85 + 0.25 * Math.sin(TWO_PI * 0.8 * u);
      out[ch] = polySpike * envelope;
      continue;
    }

    // IDLE or RESPONSE_WINDOW
    out[ch] = baseline * (1 + irr * 0.25);
  }

  return out;
}

const STATE_PALETTES = Object.freeze({
  IDLE: {
    stroke: '#38d9a9',
    badgeBg: 'rgba(56, 217, 169, 0.14)',
    badgeText: '#6ee7b7',
    wash: null,
    label: 'ECoG BASELINE',
  },
  RESPONSE_WINDOW: {
    stroke: '#38d9a9',
    badgeBg: 'rgba(56, 217, 169, 0.16)',
    badgeText: '#6ee7b7',
    wash: null,
    label: 'RESPONSE WINDOW',
  },
  STIMULATING: {
    stroke: '#60a5fa',
    badgeBg: 'rgba(96, 165, 250, 0.18)',
    badgeText: '#93c5fd',
    wash: 'rgba(59, 130, 246, 0.06)',
    label: 'STIMULATING',
  },
  AFTERDISCHARGE: {
    stroke: '#f59e0b',
    badgeBg: 'rgba(245, 158, 11, 0.24)',
    badgeText: '#fcd34d',
    wash: 'rgba(245, 158, 11, 0.11)',
    label: 'AFTERDISCHARGE — IRRIGATE',
  },
  SEIZURE: {
    stroke: '#ef4444',
    badgeBg: 'rgba(239, 68, 68, 0.28)',
    badgeText: '#fca5a5',
    wash: 'rgba(239, 68, 68, 0.15)',
    label: 'FOCAL SEIZURE',
  },
  RECOVERY: {
    stroke: '#67e8f9',
    badgeBg: 'rgba(103, 232, 249, 0.16)',
    badgeText: '#a5f3fc',
    wash: 'rgba(34, 211, 238, 0.06)',
    label: 'POST-ICTAL RECOVERY',
  },
});

/**
 * Create a live 4-channel clinical oscilloscope strip rendered onto a 2D `<canvas>`.
 * Handles responsive DPR scaling and gracefully tolerates headless/mock canvas contexts.
 */
export function createEcogStrip(canvasEl, { bufferLength = 240, channels = 4, scaleUv = 260 } = {}) {
  if (!canvasEl || typeof canvasEl.getContext !== 'function') {
    throw new Error('createEcogStrip requires a canvas element with getContext()');
  }
  const ctx = canvasEl.getContext('2d');
  const chCount = Math.max(1, Math.trunc(channels));
  const bufLen = Math.max(32, Math.trunc(bufferLength));
  const rings = Array.from({ length: chCount }, () => new Float32Array(bufLen));
  let writeIdx = 0;
  let sampleCount = 0;
  let internalTime = 0;
  let destroyed = false;

  function syncCanvasSize() {
    const dpr = Math.max(1, Math.min(2, Number(globalThis.window?.devicePixelRatio) || 1));
    // A hidden canvas has no layout size. Its backing store already includes DPR.
    const cssW = Math.max(160, canvasEl.clientWidth || 480);
    const cssH = Math.max(96, canvasEl.clientHeight || 168);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvasEl.width !== targetW) canvasEl.width = targetW;
    if (canvasEl.height !== targetH) canvasEl.height = targetH;
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    return { width: cssW, height: cssH };
  }

  function pushSample(sample) {
    for (let ch = 0; ch < chCount; ch++) {
      rings[ch][writeIdx] = sample[ch] ?? 0;
    }
    writeIdx = (writeIdx + 1) % bufLen;
    sampleCount = Math.min(bufLen, sampleCount + 1);
  }

  let stimStartedAtSec = null;

  function render(frameState = {}) {
    if (destroyed || !ctx) return;
    const simState = frameState.simState ?? 'IDLE';
    const stimMode = frameState.stimMode ?? 'penfield_60hz';
    const amplitudeMa = frameState.amplitudeMa ?? 2.0;
    const irritability = frameState.irritability ?? 0;
    const dt = Number.isFinite(frameState.dt) ? clamp(frameState.dt, 0.004, 0.1) : 1 / 60;
    const timeSec = Number.isFinite(frameState.timeSec)
      ? frameState.timeSec
      : (internalTime += dt);

    if (simState === 'STIMULATING') stimStartedAtSec ??= timeSec;
    else stimStartedAtSec = null;

    // Push 2 sub-steps per frame for crisp 60 Hz & spike-and-wave fidelity
    const steps = frameState.samples ? 0 : 2;
    if (frameState.samples) {
      pushSample(frameState.samples);
    } else {
      for (let s = steps - 1; s >= 0; s--) {
        const sample = generateEcogSamples({
          simState,
          stimMode,
          amplitudeMa,
          isiMs: frameState.isiMs,
          pulseWidthUs: frameState.pulseWidthUs,
          stimTimeSec: timeSec - (stimStartedAtSec ?? timeSec) - s * (dt / steps),
          sampleWindowSec: dt / steps,
          irritability,
          timeSec: timeSec - s * (dt / steps),
          channels: chCount,
        });
        pushSample(sample);
      }
    }

    const { width, height } = syncCanvasSize();
    const palette = STATE_PALETTES[simState] ?? STATE_PALETTES.IDLE;

    // Background monitor plate
    ctx.fillStyle = '#07111a';
    ctx.fillRect(0, 0, width, height);

    if (palette.wash) {
      ctx.fillStyle = palette.wash;
      ctx.fillRect(0, 0, width, height);
    }

    const padLeft = 66;
    const padRight = 10;
    const padTop = 22;
    const padBottom = 8;
    const plotW = Math.max(40, width - padLeft - padRight);
    const plotH = Math.max(40, height - padTop - padBottom);
    const laneH = plotH / chCount;

    // Clinical paper-speed vertical grid (10 divisions ~ 0.4 s each)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const gx = padLeft + (plotW * i) / 10;
      ctx.moveTo(gx, padTop);
      ctx.lineTo(gx, height - padBottom);
    }
    for (let ch = 0; ch < chCount; ch++) {
      const cy = padTop + laneH * (ch + 0.5);
      ctx.moveTo(padLeft, cy);
      ctx.lineTo(width - padRight, cy);
    }
    ctx.stroke();

    // Header status bar
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = palette.badgeText;
    const modeTag = simState === 'STIMULATING'
      ? ` ${stimMode === 'taniguchi_hf' ? 'HF To5' : '60Hz'} ${amplitudeMa.toFixed(1)}mA`
      : '';
    ctx.fillText(`${palette.label}${modeTag}`, 8, 14);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.fillText(`IRR ${Math.round(clamp(irritability, 0, 1) * 100)}%`, Math.max(padLeft, width - 64), 14);

    // Channel traces & left labels
    const uvToPx = (laneH * 0.46) / scaleUv;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let ch = 0; ch < chCount; ch++) {
      const cy = padTop + laneH * (ch + 0.5);
      ctx.fillStyle = 'rgba(203, 213, 225, 0.84)';
      ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(ECOG_CHANNEL_LABELS[ch] ?? `Ch${ch + 1}`, 8, cy + 3);

      if (sampleCount < 2) continue;
      ctx.strokeStyle = palette.stroke;
      ctx.lineWidth = simState === 'AFTERDISCHARGE' || simState === 'SEIZURE' ? 1.8 : 1.35;
      ctx.beginPath();
      const ring = rings[ch];
      for (let i = 0; i < sampleCount; i++) {
        const ringIdx = (writeIdx - sampleCount + i + bufLen) % bufLen;
        const x = padLeft + (plotW * i) / (bufLen - 1);
        const y = clamp(cy - ring[ringIdx] * uvToPx, padTop + ch * laneH + 2, padTop + (ch + 1) * laneH - 2);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  return {
    render,
    reset() {
      for (const r of rings) r.fill(0);
      writeIdx = 0;
      sampleCount = 0;
      internalTime = 0;
    },
    destroy() {
      destroyed = true;
      for (const r of rings) r.fill(0);
    },
  };
}

/**
 * Synthesize baseline and live continuous Motor Evoked Potential (MEP) CMAP waveforms
 * across a 0..50 ms sweep window. Pure, deterministic, and Node-testable.
 *
 * @param {object} [params]
 * @param {number} [params.mepAmplitudePct=100] Live CMAP amplitude as % of baseline (0..150)
 * @param {number} [params.baselineLatencyMs=22] Baseline primary CMAP peak latency in ms
 * @param {number} [params.sampleCount=64] Number of samples across 0..50 ms sweep
 * @returns {{ baseline: Float32Array, live: Float32Array }}
 */
export function generateMepTrace({
  mepAmplitudePct = 100,
  baselineLatencyMs = 22,
  sampleCount = 64,
} = {}) {
  const n = Math.max(16, Math.trunc(Number(sampleCount) || 64));
  const pct = clamp(Number.isFinite(mepAmplitudePct) ? mepAmplitudePct : 100, 0, 150);
  const baseLat = clamp(Number.isFinite(baselineLatencyMs) ? baselineLatencyMs : 22, 14, 34);
  const scale = pct / 100;
  // Physiological latency prolongation & slight temporal dispersion when CMAP drops below 70%
  const latencyDelayMs = pct < 70 ? ((70 - pct) / 70) * 5.2 : 0;
  const liveLat = baseLat + latencyDelayMs;
  const dispersion = pct < 70 ? 1 + ((70 - pct) / 70) * 0.25 : 1;

  const baseline = new Float32Array(n);
  const live = new Float32Array(n);

  function cmapAt(tMs, latMs, sigmaScale) {
    // Small stimulus artifact near t = 1.5 ms
    const stimArt = Math.exp(-Math.pow((tMs - 1.5) / 0.55, 2)) * 0.14;
    // Biphasic compound muscle action potential (primary positive/upward peak at latMs, rebound trough at latMs + 4.4 ms)
    const s1 = 2.0 * sigmaScale;
    const s2 = 2.5 * sigmaScale;
    const s3 = 3.2 * sigmaScale;
    const peak1 = Math.exp(-Math.pow((tMs - latMs) / s1, 2)) * 1.0;
    const trough = -Math.exp(-Math.pow((tMs - (latMs + 4.4 * sigmaScale)) / s2, 2)) * 0.78;
    const tail = Math.exp(-Math.pow((tMs - (latMs + 9.2 * sigmaScale)) / s3, 2)) * 0.22;
    return stimArt + peak1 + trough + tail;
  }

  for (let i = 0; i < n; i++) {
    const tMs = (i / (n - 1)) * 50;
    baseline[i] = cmapAt(tMs, baseLat, 1);
    // Keep tiny stimulus artifact intact even if motor response drops severely
    const stimOnly = Math.exp(-Math.pow((tMs - 1.5) / 0.55, 2)) * 0.14;
    const responseOnly = cmapAt(tMs, liveLat, dispersion) - stimOnly;
    live[i] = stimOnly + responseOnly * scale;
  }

  return { baseline, live };
}

const MEP_STATUS_COLORS = Object.freeze({
  stable: { stroke: '#38bdf8', text: '#7dd3fc', label: 'STABLE' },
  warning: { stroke: '#f59e0b', text: '#fcd34d', label: 'WARNING' },
  critical: { stroke: '#ef4444', text: '#fca5a5', label: 'CRITICAL' },
});

/**
 * Mini continuous MEP surveillance oscilloscope (dashed baseline green curve + solid live
 * cyan/amber/red CMAP curve + 50% alarm threshold line + % readout).
 */
export function createMepMonitor(canvasEl, { baselineLatencyMs = 22, sampleCount = 64 } = {}) {
  if (!canvasEl || typeof canvasEl.getContext !== 'function') {
    throw new Error('createMepMonitor requires a canvas element with getContext()');
  }
  const ctx = canvasEl.getContext('2d');
  let destroyed = false;

  function syncSize() {
    const dpr = Math.max(1, Math.min(2, Number(globalThis.window?.devicePixelRatio) || 1));
    const cssW = Math.max(140, canvasEl.clientWidth || 320);
    const cssH = Math.max(54, canvasEl.clientHeight || 74);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvasEl.width !== targetW) canvasEl.width = targetW;
    if (canvasEl.height !== targetH) canvasEl.height = targetH;
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    return { width: cssW, height: cssH };
  }

  function render({ mepAmplitudePct = 100, mepStatus } = {}) {
    if (destroyed || !ctx) return;
    const pct = clamp(Number.isFinite(mepAmplitudePct) ? mepAmplitudePct : 100, 0, 150);
    const statusKey = mepStatus && MEP_STATUS_COLORS[mepStatus]
      ? mepStatus
      : pct < 50
        ? 'critical'
        : pct < 80
          ? 'warning'
          : 'stable';
    const theme = MEP_STATUS_COLORS[statusKey];
    const { baseline, live } = generateMepTrace({
      mepAmplitudePct: pct,
      baselineLatencyMs,
      sampleCount,
    });

    const { width, height } = syncSize();

    // Background plate
    ctx.fillStyle = '#07111a';
    ctx.fillRect(0, 0, width, height);
    if (statusKey === 'critical') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.13)';
      ctx.fillRect(0, 0, width, height);
    } else if (statusKey === 'warning') {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.09)';
      ctx.fillRect(0, 0, width, height);
    }

    const padLeft = 8;
    const padRight = 8;
    const padTop = 18;
    const padBottom = 8;
    const plotW = Math.max(40, width - padLeft - padRight);
    const plotH = Math.max(24, height - padTop - padBottom);
    const midY = padTop + plotH * 0.56;
    const ampScale = plotH * 0.44;

    // 10 ms vertical divisions + horizontal baseline
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) {
      const gx = padLeft + (plotW * i) / 5;
      ctx.moveTo(gx, padTop);
      ctx.lineTo(gx, height - padBottom);
    }
    ctx.moveTo(padLeft, midY);
    ctx.lineTo(width - padRight, midY);
    ctx.stroke();

    // 50% warning threshold dashed line
    const warnY = midY - 0.5 * ampScale;
    ctx.save?.();
    ctx.setLineDash?.([4, 3]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, warnY);
    ctx.lineTo(width - padRight, warnY);
    ctx.stroke();
    ctx.restore?.();

    // Dashed green baseline CMAP
    ctx.save?.();
    ctx.setLineDash?.([3, 3]);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < baseline.length; i++) {
      const x = padLeft + (plotW * i) / (baseline.length - 1);
      const y = clamp(midY - baseline[i] * ampScale, padTop + 1, height - padBottom - 1);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore?.();

    // Solid live CMAP curve
    ctx.strokeStyle = theme.stroke;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < live.length; i++) {
      const x = padLeft + (plotW * i) / (live.length - 1);
      const y = clamp(midY - live[i] * ampScale, padTop + 1, height - padBottom - 1);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Header & % readout
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
    ctx.fillText('dMEP Strip (50 ms)', padLeft, 12);
    ctx.fillStyle = theme.text;
    const readout = `${Math.round(pct)}% ${theme.label}`;
    ctx.fillText(readout, Math.max(padLeft + 114, width - readout.length * 6.2 - padRight), 12);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.78)';
    ctx.font = '500 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('>50% drop', Math.max(padLeft, width - padRight - 48), Math.max(padTop + 8, warnY - 2));
  }

  return {
    render,
    destroy() {
      destroyed = true;
    },
  };
}
