// Visual stimulus card renderer for all DuLIP intraoperative tasks
// (DO-80 SVG object, PPTT semantic pair, Line Bisection, Visual Field quadrant,
// Finger Tapping / Double Task cadence, Phonological Repetition, Counting).

const SVG_NS = 'http://www.w3.org/2000/svg';

export function renderDulipStimulusVisual(container, {
  trial,
  state,
  lineBisectionOffsetPct = 0,
  motorBeatPhase = 0,
}) {
  container.replaceChildren();
  const t = trial;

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
    cue.textContent = t.cue;
    const pair = document.createElement('div');
    pair.className = 'stim-pptt-pair';
    for (const ch of t.choices || []) {
      const box = document.createElement('div');
      box.className = 'stim-pptt-choice';
      box.textContent = ch;
      pair.appendChild(box);
    }
    const hint = document.createElement('p');
    hint.className = 'stim-carrier';
    hint.textContent = 'Point to the semantically associated pair';
    container.append(cue, pair, hint);
    return;
  }

  if (t.stimulusType === 'line') {
    const wrap = document.createElement('div');
    wrap.className = 'stim-line-wrap';
    const bar = document.createElement('div');
    bar.className = 'stim-line-bar';
    const rule = document.createElement('div');
    rule.className = 'stim-line-rule';
    const trueMid = document.createElement('span');
    trueMid.className = 'stim-line-true-mid';
    const mark = document.createElement('span');
    mark.className = 'stim-line-mark';
    const pct = Math.max(10, Math.min(90, 50 + (lineBisectionOffsetPct || 0)));
    mark.style.left = `${pct}%`;
    mark.dataset.shifted = Math.abs(lineBisectionOffsetPct) >= 6 ? 'true' : 'false';
    bar.append(rule, trueMid, mark);
    const caption = document.createElement('p');
    caption.className = 'stim-carrier';
    caption.textContent = Math.abs(lineBisectionOffsetPct) >= 6
      ? (state.mode === 'graded'
        ? `Patient mark placed ${lineBisectionOffsetPct > 0 ? '+' : ''}${lineBisectionOffsetPct.toFixed(1)}% off midpoint`
        : `Patient bisection shifted ${lineBisectionOffsetPct > 0 ? '+' : ''}${lineBisectionOffsetPct.toFixed(1)}% rightward (left hemispatial neglect)`)
      : `${t.label || 'Horizontal line'} · True center 50%`;
    wrap.append(bar, caption);
    container.appendChild(wrap);
    return;
  }

  if (t.stimulusType === 'visual_quadrant') {
    const grid = document.createElement('div');
    grid.className = 'stim-quad-grid';
    const cells = [
      { key: 'upper_left', label: 'UL' },
      { key: 'upper_right', label: 'UR' },
      { key: 'lower_left', label: 'LL' },
      { key: 'lower_right', label: 'LR' },
    ];
    const contraRight = state.scenario.hemisphere === 'L';
    const targetKey = t.quadrantKey === 'lower_contra'
      ? (contraRight ? 'lower_right' : 'lower_left')
      : (contraRight ? 'upper_right' : 'upper_left');
    for (const c of cells) {
      const div = document.createElement('div');
      div.className = 'stim-quad-cell';
      const active = c.key === targetKey;
      div.dataset.active = String(active);
      div.textContent = active ? (t.peripheralItem || c.label) : c.label;
      grid.appendChild(div);
    }
    const caption = document.createElement('p');
    caption.className = 'stim-carrier';
    caption.textContent = `Center fixation: "${t.fovealItem}" + ${t.quadrant}: "${t.peripheralItem}"`;
    container.append(grid, caption);
    return;
  }

  if (t.stimulusType === 'motor') {
    const title = document.createElement('p');
    title.className = 'stim-object-label';
    title.textContent = t.motorCue || t.pattern || 'Contralateral Finger Tapping';
    const cadence = document.createElement('div');
    cadence.className = 'stim-motor-cadence';
    for (let i = 0; i < 4; i++) {
      const dot = document.createElement('span');
      dot.className = 'stim-motor-dot';
      dot.dataset.beat = String(i === (Math.floor(motorBeatPhase) % 4));
      cadence.appendChild(dot);
    }
    const sub = document.createElement('p');
    sub.className = 'stim-carrier';
    sub.textContent = t.cognitiveCue || t.cueText || 'Maintain steady rhythmic opposition';
    container.append(title, cadence, sub);
    return;
  }

  if (t.stimulusType === 'word') {
    const carrier = document.createElement('p');
    carrier.className = 'stim-carrier';
    carrier.textContent = 'Repeat pseudoword aloud (no lexical cue):';
    const word = document.createElement('p');
    word.className = 'stim-object-label';
    word.textContent = `"${t.word || 'Blatrimo'}"`;
    container.append(carrier, word);
    return;
  }

  const carrier = document.createElement('p');
  carrier.className = 'stim-carrier';
  carrier.textContent = t.promptLabel || 'Count aloud steadily:';
  const seq = document.createElement('p');
  seq.className = 'stim-object-label';
  seq.textContent = Array.isArray(t.sequence) ? t.sequence.join(' · ') : '1 · 2 · 3 · 4 · 5';
  container.append(carrier, seq);
}
