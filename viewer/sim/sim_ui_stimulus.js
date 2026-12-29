// Visual stimulus card renderer for all DuLIP intraoperative tasks
// (DO-80 SVG object, PPTT semantic pair, Line Bisection, Visual Field quadrant,
// Finger Tapping / Double Task cadence, Phonological Repetition, Counting).

import { createLiveUtterance, previewLiveInterruption } from './sim_dulip_responses.js';
import { movementCue, taskPicture, updateMovement } from './sim_task_visuals.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function renderDulipStimulusVisual(container, {
  trial,
  state,
  observation = null,
  motorBeatPhase = 0,
}) {
  container.replaceChildren();
  const t = trial;
  const { result, lineBisectionOffsetPct, onset } = observation ?? {};
  if (observation?.invalid) {
    container.textContent = 'Trial interrupted';
    return;
  }

  if (t.stimulusType === 'object') {
    const carrier = document.createElement('p');
    carrier.className = 'stim-carrier';
    carrier.textContent = '"This is a..."';
    const glyph = document.createElement('div');
    glyph.className = 'stim-object-glyph';
    if (t.svgPath) {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 56 56');
      svg.setAttribute('width', '44');
      svg.setAttribute('height', '44');
      svg.setAttribute('aria-hidden', 'true');
      const pathEl = document.createElementNS(SVG_NS, 'path');
      pathEl.setAttribute('d', t.svgPath);
      pathEl.setAttribute('fill', 'none');
      pathEl.setAttribute('stroke', 'currentColor');
      pathEl.setAttribute('stroke-width', '2.4');
      pathEl.setAttribute('stroke-linecap', 'round');
      pathEl.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(pathEl);
      glyph.appendChild(svg);
    } else {
      glyph.textContent = (t.target || '?').slice(0, 2).toUpperCase();
    }
    const label = document.createElement('p');
    label.className = 'stim-object-label';
    label.textContent = t.target;
    container.append(carrier, glyph, label);
    return;
  }

  if (t.stimulusType === 'semantic_pair') {
    const cue = document.createElement('div');
    cue.className = 'stim-pptt-top';
    cue.append(taskPicture(t.cue));
    const pair = document.createElement('div');
    pair.className = 'stim-pptt-pair';
    for (const ch of t.choices || []) {
      const box = document.createElement('div');
      box.className = 'stim-pptt-choice';
      box.append(taskPicture(ch));
      if (ch === observation?.pointedChoice) {
        box.dataset.pointed = 'true';
        box.append('Patient choice');
      }
      pair.appendChild(box);
    }
    const hint = document.createElement('p');
    hint.className = 'stim-carrier';
    hint.textContent = 'Which picture goes with the one above?';
    container.append(cue, pair, hint);
    return;
  }

  if (t.stimulusType === 'line') {
    const wrap = document.createElement('div');
    wrap.className = 'stim-line-wrap';
    const bar = document.createElement('div');
    bar.className = 'stim-line-bar';
    const graphic = document.createElementNS(SVG_NS, 'svg');
    graphic.setAttribute('viewBox', '0 0 100 24');
    graphic.setAttribute('preserveAspectRatio', 'none');
    graphic.setAttribute('class', 'stim-line-svg');
    graphic.setAttribute('role', 'img');
    const lineWidth = Math.max(40, Math.min(96, Number(t.lineWidthPct) || 76));
    const lineStart = (100 - lineWidth) / 2;
    const lineEnd = lineStart + lineWidth;
    const trueCenter = lineStart + lineWidth * (Number(t.trueCenterPct) || 50) / 100;
    const marked = Number.isFinite(lineBisectionOffsetPct);
    graphic.setAttribute('aria-label', `${t.title || 'Horizontal line'}${marked ? ', patient mark' : ''}`);
    const pct = Math.max(10, Math.min(90, 50 + (lineBisectionOffsetPct || 0)));
    const baseline = document.createElementNS(SVG_NS, 'line');
    baseline.setAttribute('x1', String(lineStart));
    baseline.setAttribute('x2', String(lineEnd));
    baseline.setAttribute('y1', '12');
    baseline.setAttribute('y2', '12');
    baseline.setAttribute('class', 'stim-line-baseline');
    const midpoint = document.createElementNS(SVG_NS, 'line');
    midpoint.setAttribute('x1', String(trueCenter));
    midpoint.setAttribute('x2', String(trueCenter));
    midpoint.setAttribute('y1', '4');
    midpoint.setAttribute('y2', '20');
    midpoint.setAttribute('class', 'stim-line-center');
    const mark = document.createElementNS(SVG_NS, 'line');
    const markX = lineStart + lineWidth * pct / 100;
    mark.setAttribute('x1', String(markX));
    mark.setAttribute('x2', String(markX));
    mark.setAttribute('y1', '4');
    mark.setAttribute('y2', '20');
    mark.setAttribute('class', 'stim-line-mark');
    mark.dataset.shifted = Math.abs(lineBisectionOffsetPct) >= 6 ? 'true' : 'false';
    graphic.append(baseline);
    if (marked) graphic.append(midpoint, mark);
    bar.appendChild(graphic);
    const caption = document.createElement('p');
    caption.className = 'stim-carrier';
    caption.textContent = !marked ? 'Mark the middle of the line' : Math.abs(lineBisectionOffsetPct) >= 6
      ? (state.mode === 'graded'
        ? `Patient mark placed ${lineBisectionOffsetPct > 0 ? '+' : ''}${lineBisectionOffsetPct.toFixed(1)}% off midpoint`
        : `Patient mark ${Math.abs(lineBisectionOffsetPct).toFixed(1)}% ${lineBisectionOffsetPct > 0 ? 'right' : 'left'} of midpoint`)
      : 'Patient mark near the midpoint';
    wrap.append(bar, caption);
    container.appendChild(wrap);
    return;
  }

  if (t.stimulusType === 'visual_quadrant') {
    const grid = document.createElement('div');
    grid.className = 'stim-quad-grid';
    for (const key of ['upper_left', 'upper_right', 'lower_left', 'lower_right']) {
      const cell = document.createElement('div');
      cell.className = 'stim-quad-cell';
      const item = key === t.quadrantKey ? t.peripheralItem : key === t.comparisonKey ? t.comparisonItem : null;
      cell.dataset.quadrant = key;
      cell.dataset.active = String(Boolean(item));
      if (item) {
        const picture = taskPicture(item);
        picture.setAttribute('aria-label', `${key.replace('_', ' ')} · ${item}`);
        cell.append(picture);
      }
      grid.appendChild(cell);
    }
    const caption = document.createElement('p');
    caption.className = 'stim-carrier';
    caption.textContent = 'Look at the cross and name both pictures.';
    container.append(grid, caption);
    return;
  }

  if (t.stimulusType === 'motor') {
    const side = state.scenario.hemisphere === 'R' ? 'Left' : 'Right';
    const active = state.simState === 'STIMULATING' ? result : null;
    const sub = document.createElement('p');
    sub.className = 'stim-carrier';
    sub.textContent = t.cognitiveCue || t.pattern;
    if (state.stage === 'PREOP_BATTERY' && !observation) {
      if (t.target) container.append(taskPicture(t.target));
      container.append(sub);
      return;
    }
    container.append(movementCue(t, side, active), sub);
    updateMovement(container, t, motorBeatPhase, onset);
    return;
  }

  if (t.stimulusType === 'print') {
    const cue = document.createElement('p');
    cue.className = 'stim-carrier';
    cue.textContent = `Read this ${t.readingKind} aloud`;
    const print = document.createElement('p');
    print.className = 'stim-object-label';
    print.textContent = t.targetWord;
    const baseline = document.createElement('p');
    baseline.className = 'stim-carrier';
    baseline.textContent = 'Baseline · read correctly without stimulation';
    container.append(cue, print, baseline);
    return;
  }

  if (t.stimulusType === 'word') {
    const carrier = document.createElement('p');
    carrier.className = 'stim-carrier';
    carrier.textContent = 'Repeat pseudoword aloud (no lexical cue):';
    const word = document.createElement('p');
    word.className = 'stim-object-label';
    word.textContent = `"${t.targetWord || t.word || 'Blatrimo'}"`;
    container.append(carrier, word);
    return;
  }

  const carrier = document.createElement('p');
  carrier.className = 'stim-carrier';
  carrier.textContent = t.title || t.promptLabel || 'Count aloud steadily:';
  const seq = document.createElement('p');
  seq.className = 'stim-object-label';
  seq.textContent = Array.isArray(t.sequence) ? t.sequence.join(' · ') : '1 · 2 · 3 · 4 · 5';
  container.append(carrier, seq);
}

export function createLivePatientSpeech(element, audio) {
  let trial = null;
  let utterance = null;
  let interrupted = null;
  let lastCue = null;

  function setTrial(nextTrial) {
    if (trial === nextTrial) return;
    trial = nextTrial;
    utterance = createLiveUtterance(trial);
    lastCue = null;
  }

  function show(text) {
    element.hidden = !text;
    if (element.textContent !== text) element.textContent = text;
  }

  function reset() {
    if (!element.hidden) audio.cancelSpeech();
    show('');
    trial = null;
    utterance = null;
    interrupted = null;
    lastCue = null;
  }

  return {
    reset,
    frame(nextTrial, sec, wrapped) {
      if (interrupted) return;
      setTrial(nextTrial);
      if (wrapped) lastCue = null;
      show(utterance?.textAt(sec) ?? 'The patient taps steadily.');
      const cue = utterance?.audioAt(sec);
      if (cue && cue.start !== lastCue) {
        if (audio.isSpeechEnabled()) audio.speak(cue.word, { queue: !wrapped });
        lastCue = cue.start;
      }
    },
    interrupt(nextTrial, sec, result) {
      setTrial(nextTrial);
      interrupted = previewLiveInterruption(trial, result, utterance?.textAt(sec) ?? '');
      if (!interrupted) return;
      audio.cancelSpeech();
      show(interrupted.text);
      if (interrupted.speech && audio.isSpeechEnabled()) audio.speak(interrupted.speech);
    },
    finish(result) {
      const interruption = interrupted?.deficitType === result.deficitType && !result.afterdischargeTriggered
        ? interrupted
        : null;
      reset();
      return interruption;
    },
  };
}
