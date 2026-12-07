import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { SURGICAL_PUZZLES } from '../../viewer/drills/drills_data.js';
import { DULIP_TASKS } from '../../viewer/sim/sim_dulip.js';
import { TESTING_TASKS } from '../../viewer/testing_tasks_data.js';
import * as PROTOCOL_DATA from '../../viewer/testing_protocol_data.js';
import { TESTING_SOURCES } from '../../viewer/testing_sources_data.js';
import { TRACT_PROTOCOLS } from '../../viewer/testing_tracts_data.js';
import { CORTEX_PROTOCOLS } from '../../viewer/testing_cortex_data.js';

const ROOT = new URL('../../', import.meta.url);
const readRel = (rel) => readFileSync(new URL(rel, ROOT), 'utf8');

function walkStrings(value, path, out = []) {
  if (typeof value === 'string') {
    out.push({ path, value });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => walkStrings(v, `${path}[${i}]`, out));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'id' || k === 'url' || k === 'lessonId' || k === 'mode' || k === 'secondaryModes' || k === 'families' || k === 'parcels' || k === 'sourceIds' || k === 'mappingTasks' || k === 'monitoringTasks' || k === 'kind' || k === 'hemi' || k === 'evidenceClass') continue;
      walkStrings(v, `${path}.${k}`, out);
    }
  }
  return out;
}

test('copy hygiene: testing registries and UI contain no raw ASCII <=, >=, or -> operators in prose', () => {
  const strings = [
    ...walkStrings(TESTING_TASKS, 'TESTING_TASKS'),
    ...walkStrings(PROTOCOL_DATA, 'PROTOCOL_DATA'),
    ...walkStrings(TESTING_SOURCES, 'TESTING_SOURCES'),
    ...walkStrings(TRACT_PROTOCOLS, 'TRACT_PROTOCOLS'),
    ...walkStrings(CORTEX_PROTOCOLS, 'CORTEX_PROTOCOLS'),
  ];
  const bad = strings.filter(({ value }) => /(?:<=|>=|\s->\s)/.test(value));
  assert.deepEqual(
    bad.map((b) => `${b.path}: ${b.value}`),
    [],
    'User-facing testing strings must use ≤, ≥, and → instead of raw ASCII <=, >=, or ->',
  );

  for (const rel of ['viewer/testing.html', 'viewer/testing.js', 'viewer/testing_sheet.js']) {
    const src = readRel(rel);
    const hits = [...src.matchAll(/(?:'[^'\n]*?(?:<=|>=)[^'\n]*?'|"[^"\n]*?(?:<=|>=)[^"\n]*?"|`[^`\n]*?(?:<=|>=)[^`\n]*?`|>[^<\n]*?(?:<=|>=)[^<\n]*?<)/g)].map((m) => m[0]);
    assert.deepEqual(hits, [], `${rel} must not contain raw ASCII <= or >= in user-visible text`);
  }
});

test('copy hygiene: awake simulator user-visible messages contain no raw <=, >=, ->, or snake_case task IDs', () => {
  const eventsSrc = readRel('viewer/sim/sim_fsm_events.js');
  const rawOps = [...eventsSrc.matchAll(/(?:'[^'\n]*?(?:<=|>=|\s->\s)[^'\n]*?'|"[^"\n]*?(?:<=|>=|\s->\s)[^"\n]*?"|`[^`\n]*?(?:<=|>=|\s->\s)[^`\n]*?`)/g)].map((m) => m[0]);
  assert.deepEqual(rawOps, [], 'sim_fsm_events.js user messages must use ≤, ≥, and →');

  const stimSrc = readRel('viewer/sim/sim_neurophys_stim.js');
  assert.doesNotMatch(
    stimSrc,
    /during incompatible task "\$\{activeTaskId/,
    'sim_neurophys_stim.js false-negative reason must format human task names instead of raw activeTaskId',
  );
  assert.doesNotMatch(
    stimSrc,
    /validTasks\.join\(/,
    'sim_neurophys_stim.js false-negative reason must format validTasks via human labels',
  );
});

test('copy hygiene: drills task labels resolve through DULIP_TASKS and .drills-facts dd avoids mid-word anywhere breaks', () => {
  const drillsJs = readRel('viewer/drills.js');
  assert.doesNotMatch(
    drillsJs,
    /activeTask\.replaceAll\('_',\s*' '\)/,
    'drills.js must format activeTask via DULIP_TASKS labels instead of raw replaceAll("_", " ") (which produces "do80 naming")',
  );
  const taskIds = new Set(DULIP_TASKS.map((t) => t.id));
  for (const p of SURGICAL_PUZZLES) {
    assert(taskIds.has(p.activeTask), `Puzzle ${p.id} activeTask "${p.activeTask}" must exist in DULIP_TASKS`);
  }
  const drillsCss = readRel('viewer/drills.css');
  assert.doesNotMatch(
    drillsCss,
    /\.drills-facts\s+dd\{[^}]*overflow-wrap\s*:\s*anywhere/,
    '.drills-facts dd must not use overflow-wrap: anywhere (breaks "afterdischarge" mid-word)',
  );
});

test('gate hygiene: drills_and_home.mjs rejects --url and empty --dir instead of silently testing a stale default folder', () => {
  const badUrl = spawnSync(process.execPath, ['tests/perf/drills_and_home.mjs', '--url=https://hodosatlas.com'], {
    cwd: new URL('../../', import.meta.url),
    encoding: 'utf8',
  });
  assert.notEqual(badUrl.status, 0, 'drills_and_home.mjs must exit non-zero when passed --url=');
  assert.match(badUrl.stderr + badUrl.stdout, /--dir|--url/i, 'error output must explain that --url is unsupported and --dir is required');

  const emptyDir = spawnSync(process.execPath, ['tests/perf/drills_and_home.mjs', '--dir='], {
    cwd: new URL('../../', import.meta.url),
    encoding: 'utf8',
  });
  assert.notEqual(emptyDir.status, 0, 'drills_and_home.mjs must exit non-zero when passed empty --dir=');
});
