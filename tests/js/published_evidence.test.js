import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationIndex, verifyPublicationIndex} from '../../scripts/publication-index.mjs';
import {validateStudies} from '../../scripts/lesion-evidence.mjs';
import {CONNECTION_ROWS} from '../../viewer/connections_data.js';

test('each published unit resolves to a bibliographic record and every record is in use', () => {
  const entries = publicationIndex();
  const {publications, registered} = verifyPublicationIndex(entries);
  assert.equal(publications, registered);
  const keys = entries.map(r => r.surface + '/' + r.unit);
  assert.equal(new Set(keys).size, keys.length);
  for (const [surface, count] of Object.entries({
    Lesson: 126, Takeaway: 60, Recap: 20, Region: 47, Dissection: 6, Puzzle: 6,
    Simulator: 4, Conference: 31, Home: 14, Testing: 34, Task: 28,
  })) assert.equal(entries.filter(r => r.surface === surface).length, count, surface);
});

test('unregistered publications, empty source lists and wrong-side graph evidence fail closed', () => {
  const unit = {surface: 'example', unit: 'exercise'};
  assert.throws(() => verifyPublicationIndex([{...unit, urls: []}]), /No publication/);
  assert.throws(() => verifyPublicationIndex([{...unit, urls: ['https://pubmed.ncbi.nlm.nih.gov/99999999/']}]), /Unregistered/);
  const row = CONNECTION_ROWS.find(r => r[2] === 'INJURY_CAUSES' && r[9].side === 'L');
  assert.throws(() => validateStudies([row], {}), /Missing publication/);
  assert.throws(() => validateStudies([[...row.slice(0, 9), {side: 'R'}]]), /Unmatched study/);
});
