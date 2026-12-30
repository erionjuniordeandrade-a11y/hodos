import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { SURGICAL_PUZZLES, getPuzzleByNumber } from '../../viewer/drills/drills_data.js';
import {
  createDrillsState, drillsTransition, evaluatePuzzleDecision, summarizeBenchmark,
} from '../../viewer/drills/drills_engine.js';

describe('puzzle teaching feedback', () => {
  test('every decision gives the authored alternative, the chosen rationale and a route back to evidence', () => {
    for (const p of SURGICAL_PUZZLES) {
      assert.match(p.sourcePmid, /^\d{7,8}$/);
      assert.ok(p.sourceLabel.length > 12);
      for (const c of p.choices) {
        const result = evaluatePuzzleDecision(p, c.id);
        const best = p.choices.find(option => option.isOptimal);
        assert.equal(result.preferredChoice, best);
        assert.equal(result.choice.teachingTakeaway, c.teachingTakeaway);
        assert.ok(result.preferredChoice.detail.length > 45);
      }
    }
  });

  test('response patterns, mapping thresholds and navigation are not numerical guarantees', () => {
    const key = number => getPuzzleByNumber(number).choices.find(c => c.isOptimal);
    assert.match(key(2).label, /stop stimulation/i);
    assert.match(key(2).detail, /baseline/i);
    assert.doesNotMatch(key(3).label, /4 mm/);
    assert.match(key(4).label, /recheck/i);
    assert.match(key(5).label, /preserve/i);
    assert.doesNotMatch(JSON.stringify(getPuzzleByNumber(5)), /90%|prove the CST is far/i);
    assert.doesNotMatch(JSON.stringify(getPuzzleByNumber(6)), /3 mm of spread|3 mm of bipolar/i);
    assert.match(key(6).detail, /bipolar/i);
  });

  test('practice finishes with a review of the six decisions and preserves wrong answers', () => {
    let s = createDrillsState();
    for (let i = 0; i < 6; i++) {
      s = drillsTransition(s, {type:'CHOOSE', choiceId: 'D'}).state;
      s = drillsTransition(s, {type:'NEXT'}).state;
    }
    assert.equal(s.phase, 'summary');
    assert.ok(summarizeBenchmark(s).perPuzzle.every(row => row.choiceId === 'D' && !row.isOptimal));
  });
});

test('published findings and limitations take the place of invented outcomes and point scales', () => {
  const forbidden = /eorStartPct|eorFinalPct|atlasShiftMm|utilityDelta|probPct|regretDelta|normalizedScore|atlasOnlyBenchmark|oracleBenchmark|infoGainBenchmark|day7Outcome|month6Outcome|sculptDeltaMm|livedPatientSim/i;
  for (const puzzle of SURGICAL_PUZZLES) {
    assert.ok(puzzle.evidence?.length, puzzle.id);
    assert.equal(puzzle.evidence[0].pmid,puzzle.sourcePmid);
    for (const study of puzzle.evidence) {
      assert.match(study.pmid,/^\d{7,8}$/);
      assert.ok(study.finding.length > 30 && study.limit.length > 25);
    }
    const text = [puzzle.title,puzzle.clinicalPrompt,puzzle.patientUtterance,...puzzle.choices.flatMap(c=>[c.label,c.detail,c.teachingTakeaway])].join(' ');
    assert.doesNotMatch(text,/\d+(?:\.\d+)?\s*(?:mA|%|Hz|mm)\b|\d+%|Day 7|Month 6/i);
    assert.doesNotMatch(JSON.stringify(puzzle),forbidden);
    for(const c of puzzle.choices)assert.doesNotMatch(JSON.stringify(evaluatePuzzleDecision(puzzle,c.id)),forbidden);
  }
  let state = createDrillsState({mode:'benchmark'});
  for(let i=0;i<6;i++)state=drillsTransition(state,{type:'CHOOSE',choiceId:'B'}).state;
  const summary=summarizeBenchmark(state);
  assert.doesNotMatch(summary.exportableJsonText, forbidden);
  for (const row of summary.exportableJson.perPuzzle) {
    assert.ok(row.choiceLabel && row.reason && row.discussion);
    assert.deepEqual(row.evidence, SURGICAL_PUZZLES[row.puzzleNumber-1].evidence);
  }
});
