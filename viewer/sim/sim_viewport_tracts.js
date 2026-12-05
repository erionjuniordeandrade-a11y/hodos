// HCP1065 white-matter tractography loading, Practice X-ray / Debrief reveal styling, and progressive brain shift.
import * as THREE from '../vendor/three.module.js';
import { decodeAtlasBundle } from '../atlas_data.js';
import { litStreamlineGeometry, litStreamlineIndex } from '../lit_streamlines.js';
import { vec3FromAny } from './sim_viewport_cortex.js';

const TRACT_PALETTE = Object.freeze({
  AF_L: 0x38e8ff,
  AF_R: 0x38e8ff,
  IFOF_L: 0xffc857,
  IFOF_R: 0xffc857,
  CST_L: 0xff6b9d,
  CST_R: 0xff6b9d,
  FAT_L: 0x4ef0a5,
  FAT_R: 0x4ef0a5,
  SLF2_L: 0xa78bfa,
  SLF2_R: 0xa78bfa,
  SLF3_L: 0x60a5fa,
  SLF3_R: 0x60a5fa,
  ILF_L: 0xfb923c,
  ILF_R: 0xfb923c,
  OR_L: 0xbef264,
  OR_R: 0xbef264,
  TR_S_L: 0xf472b6,
  TR_S_R: 0xf472b6,
  CC: 0xe2e8f0,
});

const GROUP_FALLBACK_COLORS = Object.freeze({
  Association: 0x38e8ff,
  Projection: 0xffc857,
  Commissural: 0xe2e8f0,
});

function tractColorFor(tractId, group) {
  if (tractId in TRACT_PALETTE) return TRACT_PALETTE[tractId];
  return GROUP_FALLBACK_COLORS[group] ?? 0x38e8ff;
}

function readTractDamage(tractDamageMap, tractId) {
  if (!tractDamageMap) return 0;
  const raw =
    tractDamageMap instanceof Map ? tractDamageMap.get(tractId) : tractDamageMap[tractId];
  if (raw == null) return 0;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  if (typeof raw === 'object') {
    if (raw.damaged === true || raw.transected === true) {
      return Math.max(0.25, Number(raw.transectedFraction ?? raw.fraction ?? raw.percent ?? 1) || 1);
    }
    const val = Number(
      raw.transectedFraction ?? raw.fraction ?? raw.damageFraction ?? raw.damage ?? 0
    );
    return Number.isFinite(val) ? val : 0;
  }
  return 0;
}

export async function loadTractAssets(resolvedAssetRoot) {
  const jsonUrl = new URL('tracts.json', resolvedAssetRoot).href;
  const binUrl = new URL('tracts.bin', resolvedAssetRoot).href;
  const [jsonResp, binResp] = await Promise.all([fetch(jsonUrl), fetch(binUrl)]);
  if (!jsonResp.ok) throw new Error(`Failed to fetch tracts.json (${jsonResp.status})`);
  if (!binResp.ok) throw new Error(`Failed to fetch tracts.bin (${binResp.status})`);
  const [meta, buffer] = await Promise.all([jsonResp.json(), binResp.arrayBuffer()]);
  return { tractsJson: meta, tractsBinBuffer: buffer };
}

export function createTractLayer({ tractGroup }) {
  let tractsJson = null;
  let tractsBinBuffer = null;
  const tractBundleIndex = new Map();
  const renderedTracts = new Map();
  const litIndexCache = new Map();
  const brainShiftVec = new THREE.Vector3(0, 0, 0);

  function setCatalog(meta, buffer) {
    tractsJson = meta;
    tractsBinBuffer = buffer;
    tractBundleIndex.clear();
    for (const b of tractsJson?.bundles || []) {
      tractBundleIndex.set(b.id, b);
    }
  }

  function disposeMeshes() {
    for (const entry of renderedTracts.values()) {
      tractGroup.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      entry.material.dispose();
    }
    renderedTracts.clear();
  }

  function applyStyles({ debriefReveal = false, tractDamageMap = null } = {}) {
    for (const [tractId, entry] of renderedTracts) {
      const mat = entry.material;
      if (debriefReveal) {
        const damage = readTractDamage(tractDamageMap, tractId);
        if (damage > 0.05) {
          mat.color.setHex(0xe65f68);
          mat.emissive.setHex(0x761f2a);
          mat.emissiveIntensity = 0.36;
          mat.opacity = 0.86;
          entry.mesh.renderOrder = 8;
        } else {
          const preservedHex = entry.isMotor ? 0xffd166 : 0x38e8ff;
          mat.color.setHex(preservedHex);
          mat.color.lerp(new THREE.Color(0xb9cbd2), 0.32);
          mat.emissive.copy(mat.color);
          mat.emissiveIntensity = 0.12;
          mat.opacity = 0.72;
          entry.mesh.renderOrder = 6;
        }
      } else {
        mat.color.setHex(entry.baseColor);
        mat.emissive.setHex(entry.baseColor);
        mat.emissiveIntensity = 0.08;
        mat.opacity = 0.68;
        entry.mesh.renderOrder = 5;
      }
      mat.needsUpdate = true;
    }
  }

  function buildForScenario(scenario, styleOpts) {
    disposeMeshes();
    if (!scenario || !tractsJson || !tractsBinBuffer) return;

    const thresholdMap = scenario.tract_thresholds || {};
    const ids = Object.keys(thresholdMap);
    for (const site of scenario.craniotomy_window?.exposedCorticalSites || []) {
      if (site?.tractId && !ids.includes(site.tractId)) ids.push(site.tractId);
    }

    for (const tractId of ids) {
      const meta = tractBundleIndex.get(tractId);
      if (!meta) continue;
      const rawLines = decodeAtlasBundle(meta, tractsBinBuffer);
      if (!rawLines.length) continue;

      const maxLines = 110;
      const step = Math.max(1, Math.floor(rawLines.length / maxLines));
      const sampled = [];
      for (let i = 0; i < rawLines.length && sampled.length < maxLines; i += step) {
        sampled.push(rawLines[i]);
      }

      const opts = { k: 1, sides: 6, radius: 0.16 };
      const { position, normal, P } = litStreamlineGeometry(sampled, opts);
      const cacheKey = `${sampled.length}:${P}:${opts.sides}`;
      if (!litIndexCache.has(cacheKey)) {
        litIndexCache.set(
          cacheKey,
          new THREE.BufferAttribute(litStreamlineIndex(sampled.length, P, opts.sides), 1)
        );
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true));
      geo.setIndex(litIndexCache.get(cacheKey));
      geo.computeBoundingSphere();

      const baseColor = tractColorFor(tractId, meta.group);
      const isMotor = Boolean(thresholdMap[tractId]?.monopolarMotor) || tractId.startsWith('CST');
      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.1,
        roughness: 0.48,
        metalness: 0.02,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = { kind: 'tract', tractId };
      mesh.raycast = () => {};
      mesh.renderOrder = 5;
      tractGroup.add(mesh);

      renderedTracts.set(tractId, { mesh, material: mat, group: meta.group, baseColor, isMotor });
    }

    applyStyles(styleOpts);
  }

  function setBrainShift(vectorMm) {
    if (!vectorMm) {
      brainShiftVec.set(0, 0, 0);
    } else {
      brainShiftVec.copy(vec3FromAny(vectorMm, [0, 0, 0]));
    }
    tractGroup.position.copy(brainShiftVec);
  }

  function dispose() {
    disposeMeshes();
    litIndexCache.clear();
  }

  return {
    setCatalog,
    buildForScenario,
    applyStyles,
    setVisible: (v) => {
      tractGroup.visible = Boolean(v);
    },
    setBrainShift,
    getBrainShiftVec: () => brainShiftVec,
    getBrainShiftMm: () => Math.round(brainShiftVec.length() * 100) / 100,
    getBrainShiftArray: () => brainShiftVec.toArray().map((n) => Math.round(n * 100) / 100),
    getTractIds: () => [...renderedTracts.keys()],
    getTractData: () => ({ tractsJson, tractsBinBuffer }),
    dispose,
  };
}
