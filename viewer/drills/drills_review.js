import { SURGICAL_PUZZLES } from './drills_data.js';
import { encodeChallengeUrl } from './drills_engine.js';

/** Reveal all choices and their rationales once the six decisions are complete. */
export function renderReviewRows(list, summary, seed) {
  list.replaceChildren();
  for (const row of summary.perPuzzle) {
    const puzzle = SURGICAL_PUZZLES[row.puzzleNumber - 1];
    if (!row.answered) continue;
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
    appendEvidence(details, puzzle);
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

export function appendEvidence(target, puzzle, single = false) {
  for (const study of puzzle.evidence) {
    const block = document.createElement('section');
    block.className = 'drills-study';
    const finding = document.createElement('p');
    finding.textContent = study.finding;
    const limit = document.createElement('p');
    limit.textContent = study.limit;
    const link = document.createElement('a');
    if (single && study === puzzle.evidence[0]) link.id = 'evidenceLink';
    link.href = 'https://pubmed.ncbi.nlm.nih.gov/' + study.pmid + '/';
    link.textContent = study.label + ' · PubMed ↗';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    block.append(link, finding, limit);
    target.append(block);
  }
}
