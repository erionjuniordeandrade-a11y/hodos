import { SURGICAL_PUZZLES } from './drills_data.js';
import { encodeChallengeUrl } from './drills_engine.js';

/** Reveal all choices and their rationales once the six decisions are complete. */
export function renderReviewRows(list, summary, seed) {
  list.replaceChildren();
  for (const row of summary.perPuzzle) {
    const puzzle = SURGICAL_PUZZLES[row.puzzleNumber - 1];
    const chosen = puzzle.choices.find(c => c.id === row.choiceId);
    const best = puzzle.choices.find(c => c.isOptimal);
    const item = document.createElement('li');
    const details = document.createElement('details');
    const heading = document.createElement('summary');
    heading.textContent = `${row.puzzleNumber} · ${puzzle.corridor} — ${row.isOptimal ? 'Matched' : 'Review'}`;
    details.append(heading);
    const lines = [puzzle.clinicalPrompt, `Your choice · ${chosen.label}`, chosen.teachingTakeaway];
    if (!row.isOptimal) lines.push(`Preferred response · ${best.label}`);
    lines.push(best.detail);
    for (const text of lines) {
      const line = document.createElement('p');
      line.textContent = text;
      details.append(line);
    }
    const retry = document.createElement('a');
    retry.href = encodeChallengeUrl(location.href, {puzzleNumber: puzzle.number, seed: seed, mode: 'practice'});
    retry.textContent = 'Try this puzzle again ↗';
    retry.target = '_blank';
    retry.rel = 'noopener noreferrer';
    details.append(retry);
    item.append(details);
    list.append(item);
  }
}
