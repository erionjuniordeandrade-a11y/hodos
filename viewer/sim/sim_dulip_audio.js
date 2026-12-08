// Optional browser Web Audio & Web Speech synthesis helper for the Awake Mapping Simulator.
// Gracefully no-ops in headless/Node environments and defaults to muted unless toggled on.

export function createSimAudio({ muted = true, speechEnabled = false } = {}) {
  let isMuted = Boolean(muted);
  let useSpeech = Boolean(speechEnabled);
  let ctx = null;
  let stim = null;
  const voices = new Set();

  const hasBrowserAudio =
    typeof globalThis !== 'undefined' &&
    typeof globalThis.window !== 'undefined' &&
    (typeof globalThis.window.AudioContext === 'function' ||
      typeof globalThis.window.webkitAudioContext === 'function');

  function ensureContext() {
    if (!hasBrowserAudio || isMuted) return null;
    if (!ctx) {
      const Ctor = globalThis.window.AudioContext || globalThis.window.webkitAudioContext;
      try {
        ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume?.().catch(() => {});
    }
    return ctx;
  }

  function playTone({ freq = 660, durationSec = 0.06, gain = 0.05, type = 'sine', delay = 0, monitor = false }) {
    const audio = ensureContext();
    if (!audio) return false;
    try {
      const now = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const amp = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.008, durationSec / 3));
      amp.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(amp);
      amp.connect(audio.destination);
      const voice = { osc, amp, monitor };
      osc.onended = () => { voices.delete(voice); osc.disconnect(); amp.disconnect(); };
      osc.start(now);
      osc.stop(now + durationSec + 0.01);
      voices.add(voice);
      return true;
    } catch {
      return false;
    }
  }

  function cancelSpeech() {
    globalThis.window?.speechSynthesis?.cancel();
  }

  function stopTones(monitorOnly = false) {
    for (const voice of voices) {
      if (monitorOnly && !voice.monitor) continue;
      voice.amp.disconnect();
      voice.osc.stop();
      voices.delete(voice);
    }
  }

  function playEmgPop(amplitudeUv, delay) {
    const recruitment = Math.min(1, amplitudeUv / 1200);
    const freq = 390 + recruitment * 530;
    const gain = 0.008 + recruitment * 0.034;
    playTone({ freq, durationSec: 0.023, gain, type: 'square', delay, monitor: true });
    playTone({ freq: freq * 1.71, durationSec: 0.013, gain: gain * 0.45, type: 'triangle', delay: delay + 0.011, monitor: true });
  }

  function tickStimMonitor(dt) {
    if (!stim || isMuted) return;
    stim.untilPulse -= dt;
    if (stim.untilPulse > 0) return;
    stim.untilPulse += 0.5;
    const hf = stim.mode === 'taniguchi_hf';
    if (hf) {
      for (let pulse = 0; pulse < 5; pulse += 1) {
        playTone({
          freq: 840, durationSec: 0.005, gain: 0.022, type: 'triangle',
          delay: pulse * stim.isiMs / 1000, monitor: true,
        });
      }
    } else {
      playTone({ freq: 60, durationSec: 0.49, gain: 0.026, type: 'triangle', monitor: true });
    }
    if (hf || !stim.fired) {
      for (const { amplitudeUv, latencyMs } of stim.signals) playEmgPop(amplitudeUv, latencyMs / 1000);
    }
    stim.fired = true;
  }

  return {
    isMuted: () => isMuted,
    setMuted(next) {
      isMuted = Boolean(next);
      if (isMuted) {
        stopTones();
        if (useSpeech) cancelSpeech();
      } else {
        ensureContext(); // Run inside the user's audio-toggle gesture.
        if (stim) stim.untilPulse = 0;
      }
    },
    startStimMonitor({ amplitudeMa, mode, isiMs }, recruitment) {
      if (!(amplitudeMa > 0)) return;
      stim = { mode, isiMs: isiMs ?? 4, signals: Object.values(recruitment), untilPulse: 0, fired: false };
      tickStimMonitor(0);
    },
    stopStimMonitor() {
      stim = null;
      stopTones(true);
    },
    tickStimMonitor,
    cancelSpeech,
    isSpeechEnabled: () => useSpeech,
    setSpeechEnabled(next) {
      useSpeech = Boolean(next);
    },
    playPacingTick() {
      return playTone({ freq: 880, durationSec: 0.045, gain: 0.04, type: 'sine' });
    },
    playStimHum(modeOrDuration = 'penfield_60hz', durationArg) {
      let mode = 'penfield_60hz';
      let durationSec = 0.25;
      if (modeOrDuration && typeof modeOrDuration === 'object') {
        mode = modeOrDuration.mode ?? 'penfield_60hz';
        if (Number.isFinite(modeOrDuration.durationSec)) {
          durationSec = modeOrDuration.durationSec;
        } else if (Number.isFinite(modeOrDuration.durationMs)) {
          durationSec = modeOrDuration.durationMs / 1000;
        }
      } else if (typeof modeOrDuration === 'string') {
        mode = modeOrDuration;
        if (Number.isFinite(durationArg)) {
          durationSec = durationArg > 20 ? durationArg / 1000 : durationArg;
        }
      } else if (Number.isFinite(modeOrDuration)) {
        durationSec = modeOrDuration > 20 ? modeOrDuration / 1000 : modeOrDuration;
        if (typeof durationArg === 'string') mode = durationArg;
      }
      const freq = mode === 'taniguchi_hf' ? 240 : 120;
      const dur = Math.max(0.06, Math.min(1.5, Number.isFinite(durationSec) ? durationSec : 0.25));
      return playTone({ freq, durationSec: dur, gain: 0.03, type: 'triangle' });
    },
    playAdAlarm() {
      const ok = playTone({ freq: 520, durationSec: 0.14, gain: 0.07, type: 'sawtooth' });
      if (ok) playTone({ freq: 680, durationSec: 0.14, gain: 0.07, type: 'sawtooth', delay: 0.16 });
      return ok;
    },
    playSeizureAlarm() {
      return playTone({ freq: 440, durationSec: 0.35, gain: 0.09, type: 'square' });
    },
    playIrrigationCue() {
      return playTone({ freq: 587, durationSec: 0.18, gain: 0.045, type: 'sine' });
    },
    speak(text, { queue = false } = {}) {
      if (isMuted || !useSpeech || !text) return false;
      const synth = globalThis.window?.speechSynthesis;
      const Utter = globalThis.window?.SpeechSynthesisUtterance;
      if (!synth || typeof Utter !== 'function') return false;
      try {
        if (!queue) synth.cancel();
        const u = new Utter(String(text));
        u.rate = 1.0;
        u.volume = 0.85;
        synth.speak(u);
        return true;
      } catch {
        return false;
      }
    },
    dispose() {
      stim = null;
      stopTones();
      if (useSpeech) cancelSpeech();
      if (ctx && typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
      }
      ctx = null;
    },
  };
}
