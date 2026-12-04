// Smooth subpial tumor infiltration InstancedMesh & sunken parenchymal resection cavity bed.
import * as THREE from '../vendor/three.module.js';
import { HIDDEN_MATRIX, clamp, hash01, vec3FromAny } from './sim_viewport_cortex.js';

function normalizeVoxel(raw, index) {
  if (Array.isArray(raw)) {
    return {
      id: String(index),
      x: Number(raw[0]) || 0,
      y: Number(raw[1]) || 0,
      z: Number(raw[2]) || 0,
      zone: 'core',
    };
  }
  const pos = raw?.pos || raw?.point;
  return {
    id: raw?.id != null ? String(raw.id) : String(index),
    x: Number(raw?.x ?? pos?.[0] ?? 0) || 0,
    y: Number(raw?.y ?? pos?.[1] ?? 0) || 0,
    z: Number(raw?.z ?? pos?.[2] ?? 0) || 0,
    zone: raw?.zone === 'infiltration' ? 'infiltration' : 'core',
  };
}

/**
 * High-segment smooth organic subpial sphere geometry (~5 mm voxel) for InstancedMesh.
 */
function createTumorNoduleGeometry(voxelSizeMm = 5) {
  const radius = Math.max(1.8, voxelSizeMm * 0.68);
  const geo = new THREE.SphereGeometry(radius, 18, 14);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    dir.copy(v).normalize();
    const undulation =
      1.0 +
      0.055 * Math.sin(dir.x * 2.4 + dir.y * 1.9) * Math.cos(dir.z * 2.2) +
      0.03 * Math.cos(dir.y * 3.1 - dir.z * 2.7);
    v.multiplyScalar(undulation);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createTumorLayer({ tumorGroup, cortexUniforms }) {
  let activeScenario = null;
  let tumorVoxels = [];
  let tumorBaseMatrices = [];
  let tumorInstancedMesh = null;
  let cavityInstancedMesh = null;
  let resectedSet = new Set();

  function dispose() {
    if (tumorInstancedMesh) {
      tumorGroup.remove(tumorInstancedMesh);
      tumorInstancedMesh.geometry.dispose();
      tumorInstancedMesh.material.dispose();
      tumorInstancedMesh = null;
    }
    if (cavityInstancedMesh) {
      tumorGroup.remove(cavityInstancedMesh);
      cavityInstancedMesh.geometry.dispose();
      cavityInstancedMesh.material.dispose();
      cavityInstancedMesh = null;
    }
    tumorVoxels = [];
    tumorBaseMatrices = [];
    resectedSet = new Set();
  }

  function syncCavityUniforms() {
    if (!activeScenario?.tumor_mesh) {
      cortexUniforms.uCavityOpenRadius.value = 0.0;
      cortexUniforms.uResectionFraction.value = 0.0;
      return;
    }
    const tumorCenter = vec3FromAny(activeScenario.tumor_mesh.center, [0, 0, 0]);
    const tumorRadius = Number(activeScenario.tumor_mesh.radiusMm) || 12;
    const total = Math.max(1, tumorVoxels.length);
    const eorFrac = resectedSet.size / total;

    cortexUniforms.uTumorCenter.value.copy(tumorCenter);
    cortexUniforms.uTumorRadius.value = tumorRadius;
    cortexUniforms.uCavityCenter.value.copy(tumorCenter);
    cortexUniforms.uResectionFraction.value = eorFrac;
    cortexUniforms.uCavityOpenRadius.value = tumorRadius * (0.64 + 0.48 * eorFrac);
  }

  function build(scenario) {
    dispose();
    activeScenario = scenario || null;
    const rawVoxels = scenario?.tumor_mesh?.voxels;
    if (!Array.isArray(rawVoxels) || rawVoxels.length === 0) {
      syncCavityUniforms();
      return;
    }

    const voxelSizeMm = Number(scenario.tumor_mesh.voxelSizeMm) || 5;
    tumorVoxels = rawVoxels.map((v, i) => normalizeVoxel(v, i));
    const count = tumorVoxels.length;

    const noduleGeo = createTumorNoduleGeometry(voxelSizeMm);
    const tumorMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.0,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
      transparent: true,
      opacity: 0.91,
      depthWrite: true,
    });
    tumorInstancedMesh = new THREE.InstancedMesh(noduleGeo, tumorMat, count);
    tumorInstancedMesh.name = 'tumor-voxels-instanced';
    tumorInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tumorInstancedMesh.renderOrder = 2;

    // Sunken parenchymal resection cavity bed (#5a2a2c floor -> #7d4a44 subcortical walls)
    const cavityGeo = new THREE.SphereGeometry(voxelSizeMm * 0.72, 16, 12);
    const cavityMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x1e0b0d,
      emissiveIntensity: 0.22,
      roughness: 0.66,
      metalness: 0.02,
    });
    cavityInstancedMesh = new THREE.InstancedMesh(cavityGeo, cavityMat, count);
    cavityInstancedMesh.name = 'resection-cavity-bed';
    cavityInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cavityInstancedMesh.renderOrder = 1;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const cavCol = new THREE.Color();
    const deepFloorCol = new THREE.Color(0x5a2a2c);
    const wallWhiteMatterCol = new THREE.Color(0x7d4a44);
    const tumorCenterVec = vec3FromAny(scenario.tumor_mesh.center, [0, 0, 0]);
    const tumorRad = Math.max(1, Number(scenario.tumor_mesh.radiusMm) || 12);
    const cranioNorm = cortexUniforms.uCranioNormal.value;

    for (let i = 0; i < count; i++) {
      const v = tumorVoxels[i];
      const jx = (hash01(i * 17 + 1) - 0.5) * 0.42;
      const jy = (hash01(i * 17 + 2) - 0.5) * 0.42;
      const jz = (hash01(i * 17 + 3) - 0.5) * 0.42;
      const sx = 0.96 + hash01(i * 17 + 4) * 0.14;
      const sy = 0.96 + hash01(i * 17 + 5) * 0.14;
      const sz = 0.96 + hash01(i * 17 + 6) * 0.14;

      dummy.position.set(v.x + jx, v.y + jy, v.z + jz);
      dummy.rotation.set(
        hash01(i * 17 + 7) * Math.PI,
        hash01(i * 17 + 8) * Math.PI,
        hash01(i * 17 + 9) * Math.PI
      );
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      const matCopy = dummy.matrix.clone();
      tumorBaseMatrices.push(matCopy);
      tumorInstancedMesh.setMatrixAt(i, matCopy);

      const tintJitter = (hash01(i * 17 + 10) - 0.5) * 0.04;
      if (v.zone === 'infiltration') {
        col.setRGB(
          clamp(0.80 + tintJitter, 0, 1),
          clamp(0.58 + tintJitter * 0.8, 0, 1),
          clamp(0.59 + tintJitter, 0, 1)
        );
      } else {
        col.setRGB(
          clamp(0.84 + tintJitter, 0, 1),
          clamp(0.69 + tintJitter * 0.7, 0, 1),
          clamp(0.58 + tintJitter * 0.5, 0, 1)
        );
      }
      tumorInstancedMesh.setColorAt(i, col);

      const depthAlong =
        (v.x - tumorCenterVec.x) * cranioNorm.x +
        (v.y - tumorCenterVec.y) * cranioNorm.y +
        (v.z - tumorCenterVec.z) * cranioNorm.z;
      const wallMix = clamp(0.5 + depthAlong / (tumorRad * 1.6), 0, 1);
      cavCol.copy(deepFloorCol).lerp(wallWhiteMatterCol, wallMix);
      cavityInstancedMesh.setColorAt(i, cavCol);
      cavityInstancedMesh.setMatrixAt(i, HIDDEN_MATRIX);
    }

    tumorInstancedMesh.instanceMatrix.needsUpdate = true;
    if (tumorInstancedMesh.instanceColor) tumorInstancedMesh.instanceColor.needsUpdate = true;
    cavityInstancedMesh.instanceMatrix.needsUpdate = true;
    if (cavityInstancedMesh.instanceColor) cavityInstancedMesh.instanceColor.needsUpdate = true;
    tumorInstancedMesh.computeBoundingSphere();
    cavityInstancedMesh.computeBoundingSphere();

    tumorGroup.add(tumorInstancedMesh, cavityInstancedMesh);
    syncCavityUniforms();
  }

  function updateResected(resectedIds) {
    const nextSet = new Set();
    if (resectedIds) {
      if (resectedIds instanceof Set || Array.isArray(resectedIds)) {
        for (const id of resectedIds) nextSet.add(String(id));
      } else if (typeof resectedIds[Symbol.iterator] === 'function') {
        for (const id of resectedIds) nextSet.add(String(id));
      } else if (typeof resectedIds === 'object') {
        for (const [k, val] of Object.entries(resectedIds)) {
          if (val) nextSet.add(String(k));
        }
      }
    }
    resectedSet = nextSet;

    if (!tumorInstancedMesh || !cavityInstancedMesh) return;

    const normal = cortexUniforms.uCranioNormal.value.clone().normalize();
    const inward = normal.clone().multiplyScalar(-3.6);
    const alignQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < tumorVoxels.length; i++) {
      const v = tumorVoxels[i];
      if (resectedSet.has(v.id)) {
        tumorInstancedMesh.setMatrixAt(i, HIDDEN_MATRIX);
        dummy.position.set(v.x + inward.x, v.y + inward.y, v.z + inward.z);
        dummy.quaternion.copy(alignQuat);
        dummy.scale.set(1.12, 1.12, 0.64);
        dummy.updateMatrix();
        cavityInstancedMesh.setMatrixAt(i, dummy.matrix);
      } else {
        tumorInstancedMesh.setMatrixAt(i, tumorBaseMatrices[i]);
        cavityInstancedMesh.setMatrixAt(i, HIDDEN_MATRIX);
      }
    }
    tumorInstancedMesh.instanceMatrix.needsUpdate = true;
    cavityInstancedMesh.instanceMatrix.needsUpdate = true;
    syncCavityUniforms();
  }

  return {
    build,
    updateResected,
    syncCavityUniforms,
    getVoxels: () => tumorVoxels,
    getResectedSet: () => resectedSet,
    getMeshes: () => ({ tumorInstancedMesh, cavityInstancedMesh }),
    getVisibleCount: () => tumorVoxels.reduce((acc, v) => acc + (resectedSet.has(v.id) ? 0 : 1), 0),
    dispose,
  };
}
