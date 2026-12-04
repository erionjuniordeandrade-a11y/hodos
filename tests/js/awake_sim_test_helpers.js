// Shared real-HCP1065 atlas fixtures and scenario builder for Awake Sim engine unit tests.

import { readFile } from 'node:fs/promises';
import { buildTractSpatialIndex } from '../../viewer/sim/sim_spatial.js';
import { decodeAtlasBundle } from '../../viewer/atlas_data.js';

const ATLAS_ROOT = new URL('../../viewer/atlas/', import.meta.url);

export const tractsJson = JSON.parse(await readFile(new URL('tracts.json', ATLAS_ROOT), 'utf8'));
export const tractsNodeBuf = await readFile(new URL('tracts.bin', ATLAS_ROOT));
export const tractsArrayBuffer = tractsNodeBuf.buffer.slice(
  tractsNodeBuf.byteOffset,
  tractsNodeBuf.byteOffset + tractsNodeBuf.byteLength
);

export const leftInsularTracts = ['IFOF_L', 'AF_L', 'SLF3_L', 'FAT_L', 'CST_L'];
export const fullSpatialIndex = buildTractSpatialIndex(tractsJson, tractsArrayBuffer);
export const insularSpatialIndex = buildTractSpatialIndex(tractsJson, tractsNodeBuf, leftInsularTracts);

export function findDenseTractPoint(tractId, minFraction = 0.25) {
  const bundleMeta = tractsJson.bundles.find((b) => b.id === tractId);
  const lines = decodeAtlasBundle(bundleMeta, tractsArrayBuffer);
  let bestPt = null;
  let bestFrac = -1;
  for (let i = 0; i < lines.length; i += 10) {
    for (const pIdx of [6, 10, 14, 18, 22]) {
      const pt = lines[i][pIdx];
      const q = fullSpatialIndex.querySphere(pt, 5);
      const frac = q.tracts[tractId]?.fraction ?? 0;
      if (frac > bestFrac) {
        bestFrac = frac;
        bestPt = pt;
      }
      if (frac >= minFraction) {
        return { point: pt, fraction: frac };
      }
    }
  }
  return { point: bestPt, fraction: bestFrac };
}

export const IFOF_DENSE = findDenseTractPoint('IFOF_L', 0.30);
export const CST_DENSE = findDenseTractPoint('CST_L', 0.25);

export function makeScenario(overrides = {}) {
  const center = [-38, 0, 8];
  const voxels = [];
  let idx = 0;
  for (let dx = -10; dx <= 10; dx += 5) {
    for (let dy = -10; dy <= 10; dy += 5) {
      for (let dz = -10; dz <= 10; dz += 5) {
        const d = Math.hypot(dx, dy, dz);
        if (d <= 10.5) {
          voxels.push({
            id: `v_${idx++}`,
            x: center[0] + dx,
            y: center[1] + dy,
            z: center[2] + dz,
            zone: d <= 6 ? 'core' : 'infiltration',
          });
        }
      }
    }
  }

  return {
    id: 'left-insular-opercular',
    title: 'Left Dominant Insular/Opercular LGG',
    hemisphere: 'L',
    awake_budget_sec: 2700,
    battery_budget_sec: 600,
    seizure_threshold_ma: 6.0,
    recommended_tasks: ['do80_naming', 'pptt_semantic', 'counting'],
    tumor_mesh: {
      center,
      radiusMm: 12,
      voxelSizeMm: 5,
      voxels,
    },
    craniotomy_window: {
      center: [-52, 4, 14],
      normal: [-1, 0, 0],
      radiusMm: 28,
      exposedCorticalSites: [
        { id: 'ifof_deep', label: 'Deep IFOF', point: IFOF_DENSE.point, tractId: 'IFOF_L', gyrus: 'insula' },
        { id: 'cst_site', label: 'Internal Capsule CST', point: CST_DENSE.point, tractId: 'CST_L', gyrus: 'precentral' },
      ],
    },
    tract_thresholds: {
      IFOF_L: {
        label: 'Left IFOF',
        thresholdMa: 2.0,
        validTasks: ['pptt_semantic', 'do80_naming'],
        deficitType: 'semantic_paraphasia',
        symptom: 'Semantic paraphasia (e.g. calling anchor a boat)',
        critical: true,
      },
      AF_L: {
        label: 'Left Arcuate Fasciculus',
        thresholdMa: 2.0,
        validTasks: ['repetition_phonological', 'do80_naming'],
        deficitType: 'phonological_paraphasia',
        symptom: 'Phonological paraphasia and repetition breakdown',
        critical: true,
      },
      SLF3_L: {
        label: 'Left SLF III',
        thresholdMa: 2.0,
        validTasks: ['counting', 'do80_naming'],
        deficitType: 'articulatory_slur',
        symptom: 'Speech arrest / articulatory disruption',
        critical: true,
      },
      FAT_L: {
        label: 'Left Frontal Aslant Tract',
        thresholdMa: 2.5,
        validTasks: ['counting', 'do80_naming'],
        deficitType: 'speech_arrest',
        symptom: 'Speech initiation arrest',
        critical: false,
      },
      CST_L: {
        label: 'Left Corticospinal Tract',
        thresholdMa: 3.0,
        validTasks: ['finger_tapping'],
        deficitType: 'mep_twitch',
        symptom: 'Contralateral motor evoked potential',
        critical: true,
        monopolarMotor: true,
      },
    },
    patient_profile: {
      name: 'Test Patient',
      age: 38,
      handedness: 'R',
      baselineLatencyMs: 650,
      fatigueRate: 0.015,
    },
    ...overrides,
  };
}
