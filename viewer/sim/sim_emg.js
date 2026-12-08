// Triggered EMG is a 50 ms sweep referenced to the start of the stimulus.
import { isMotorCstTract, recruitMep } from './sim_neurophys_core.js';

export const EMG_CHANNELS = Object.freeze([
  Object.freeze({ id: 'face', label: 'Face · Orb. oris', latencyMs: 15.2 }),
  Object.freeze({ id: 'hand', label: 'Hand · APB/FDI', latencyMs: 21.4 }),
  Object.freeze({ id: 'leg', label: 'Leg · TA', latencyMs: 38.6 }),
]);

const SWEEP_MS = 50;
const DISPLAY_RANGE_UV = 1250;

export function getEmgRecruitment(result, scenario) {
  let signal = result?.mepReadout;
  if (!signal?.mepTriggered) {
    if (result?.mode !== 'penfield_60hz' || result.surface !== 'cortical' || !result.deficitTriggered
      || !isMotorCstTract(result.hitTractId, scenario?.tract_thresholds?.[result.hitTractId])) return {};
    const threshold = scenario?.tract_thresholds?.[result.hitTractId]?.thresholdMa ?? 2;
    signal = recruitMep(result.point3, Math.max(0, result.amplitudeMa - threshold));
  }
  const channel = EMG_CHANNELS.find(({ id }) => signal.muscle?.toLowerCase().includes(id));
  return channel ? { [channel.id]: { latencyMs: signal.latencyMs, amplitudeUv: signal.amplitudeUv } } : {};
}

export function generateEmgSweep({ triggered = false, recruitment = {}, phaseMs = 0, sampleCount = 501 } = {}) {
  return {
    sweepMs: SWEEP_MS,
    artifactMs: triggered ? 0 : null,
    channels: EMG_CHANNELS.map((channel, index) => {
      const signal = triggered ? recruitment[channel.id] : null;
      const amplitudeUv = signal?.amplitudeUv ?? 0;
      const latencyMs = signal?.latencyMs ?? channel.latencyMs;
      const samples = Array.from({ length: sampleCount }, (_, i) => {
        const timeMs = i * SWEEP_MS / (sampleCount - 1);
        const t = timeMs + phaseMs + index * 31;
        const noise = 4 * Math.sin(t * 1.71) + 2 * Math.sin(t * 2.89) + Math.sin(t * 5.67);
        const sinceOnset = timeMs - latencyMs;
        if (!amplitudeUv || sinceOnset < 0 || sinceOnset > 8) return noise;
        // Normalize the first positive lobe so trace height follows the recruitment readout.
        const cmap = Math.cos(sinceOnset * 2.1) * Math.exp(-sinceOnset / 2.6);
        return noise + amplitudeUv * cmap;
      });
      return { ...channel, latencyMs, amplitudeUv, samples };
    }),
  };
}

export function createEmgScope(canvas, modeLabel, readouts) {
  const ctx = canvas.getContext('2d');
  let phaseMs = 0;
  let holdSec = 0;
  let active = false;
  let recruitment = {};
  let drawTimer = 0;

  function draw() {
    if (!ctx || !canvas.clientWidth) return;
    const width = canvas.width;
    const height = canvas.height;
    const row = height / EMG_CHANNELS.length;
    const left = 5;
    const plotWidth = width - 10;
    const triggered = active || holdSec > 0;
    const rangeUv = triggered ? DISPLAY_RANGE_UV : 90;
    const sweep = generateEmgSweep({ triggered, recruitment, phaseMs: triggered ? 0 : phaseMs, sampleCount: 251 });
    const colors = getComputedStyle(canvas);
    const rule = colors.getPropertyValue('--color-rule-2').trim();
    const wave = colors.getPropertyValue('--color-dec-projection').trim();
    const artifact = colors.getPropertyValue('--color-corridor-a').trim();
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rule;
    ctx.beginPath();
    for (let ms = 0; ms <= sweep.sweepMs; ms += 10) {
      const x = left + plotWidth * ms / sweep.sweepMs;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    sweep.channels.forEach((_, index) => {
      const y = row * (index + 0.5);
      ctx.moveTo(left, y);
      ctx.lineTo(left + plotWidth, y);
    });
    ctx.stroke();

    if (sweep.artifactMs !== null) {
      ctx.strokeStyle = artifact;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left, 0);
      ctx.lineTo(left, height);
      ctx.stroke();
    }

    ctx.strokeStyle = wave;
    ctx.lineWidth = 1.7;
    sweep.channels.forEach(({ samples }, index) => {
      const center = row * (index + 0.5);
      ctx.beginPath();
      samples.forEach((sample, i) => {
        const x = left + plotWidth * i / (samples.length - 1);
        const y = center - sample * row * 0.45 / rangeUv;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  }

  function updateReadouts() {
    const triggered = active || holdSec > 0;
    modeLabel.textContent = active ? 'Triggered · t = 0 ms' : triggered ? 'Last trigger · t = 0 ms' : 'Free run';
    EMG_CHANNELS.forEach(({ id, latencyMs }, index) => {
      const signal = triggered ? recruitment[id] : null;
      readouts[index].textContent = signal
        ? `${(signal.latencyMs ?? latencyMs).toFixed(1)} ms · ${Math.round(signal.amplitudeUv)} µV`
        : '– ms · 0 µV';
    });
  }

  return {
    trigger(signals) {
      active = true;
      holdSec = 0;
      recruitment = signals;
      updateReadouts();
      draw();
    },
    release() {
      if (!active) return;
      active = false;
      holdSec = 2;
      updateReadouts();
    },
    reset() {
      active = false;
      holdSec = 0;
      phaseMs = 0;
      recruitment = {};
      updateReadouts();
      draw();
    },
    frame(dt) {
      phaseMs += dt * 1000;
      if (holdSec > 0) {
        holdSec = Math.max(0, holdSec - dt);
        if (!holdSec) updateReadouts();
      }
      drawTimer += dt;
      if (drawTimer < 1 / 24) return;
      drawTimer = 0;
      draw();
    },
  };
}
