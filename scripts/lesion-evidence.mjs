// The Lab and home page use the same publication-backed graph as Connections.
// Validate it at build time. Never infer a source from adjacent slide text.
import {pathToFileURL} from 'node:url';
import {CONNECTION_ROWS} from '../viewer/connections_data.js';
import {PMID_RECORDS} from '../viewer/lesion_evidence.js';
import {CLAIMS, EVIDENCE_GAPS, REQUIRE_PMID} from '../viewer/lesion_model.js';

export function validateStudies(rows = CONNECTION_ROWS, records = PMID_RECORDS) {
  if (!rows.length || !REQUIRE_PMID || EVIDENCE_GAPS.length) throw Error('Incomplete study provenance');
  for (const [subject,,relation,object,,summary,method,,id,limits] of rows) {
    const record = records[id];
    if (!summary?.trim() || !method?.trim() || !/^\d{6,9}$/.test(id)
      || !record?.citation?.trim() || !/^10\.\d{4,9}\//.test(record.doi)) {
      throw Error(`Missing publication for ${subject} → ${object}`);
    }
    if (relation === 'INJURY_CAUSES' && !CLAIMS.some(c => c.subject === subject &&
      c.object === object && c.quote === summary && c.pmids.includes(id) &&
      c.side === (limits.side ?? null) && c.site === (limits.site ?? null) &&
      c.condition === (limits.condition ?? null))) throw Error(`Unmatched study or condition for ${subject}`);
  }
  return {relationships: rows.length, studies: new Set(rows.map(r => r[8])).size, findings: CLAIMS.length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(validateStudies());
