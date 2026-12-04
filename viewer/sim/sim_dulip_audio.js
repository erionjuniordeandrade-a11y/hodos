// Optional browser Web Audio & Web Speech synthesis helper for the Awake Mapping Simulator.
// Gracefully no-ops in headless/Node environments and defaults to muted unless toggled on.

export function createSimAudio({ muted = true, speechEnabled = false } = {}) {
  let isMuted = Boolean(muted);
  let useSpeech = Boolean(speechEnabled);
  let ctx = null;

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

  function playTone({ freq = 660, durationSec = 0.06, gain = 0.05, type = 'sine' }) {
    const audio = ensureContext();
    if (!audio) return false;
    try {
      const now = audio.currentTime;
      const osc = audio.createOscillator();
      const amp = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.exponentialRampToValueAtTime(gain, now + 0.008);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(amp);
      amp.connect(audio.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.01);
      return true;
    } catch {
      return false;
    }
  }

  return {
    isMuted: () => isMuted,
    setMuted(next) {
      isMuted = Boolean(next);
    },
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
      if (ok && ctx) {
        setTimeout(() => playTone({ freq: 680, durationSec: 0.14, gain: 0.07, type: 'sawtooth' }), 160);
      }
      return ok;
    },
    playSeizureAlarm() {
      return playTone({ freq: 440, durationSec: 0.35, gain: 0.09, type: 'square' });
    },
    playIrrigationCue() {
      return playTone({ freq: 587, durationSec: 0.18, gain: 0.045, type: 'sine' });
    },
    speak(text) {
      if (isMuted || !useSpeech || !text) return false;
      const synth = globalThis.window?.speechSynthesis;
      const Utter = globalThis.window?.SpeechSynthesisUtterance;
      if (!synth || typeof Utter !== 'function') return false;
      try {
        synth.cancel();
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
      if (ctx && typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
      }
      ctx = null;
    },
  };
}
