// World-space lesion targets and one recessed, progressively sized cavity dish.
import * as THREE from '../vendor/three.module.js';
import { createCavityTissueMaterial } from './sim_viewport_shader.js';
import { HIDDEN_MATRIX, vec3FromAny } from './sim_viewport_cortex.js';

function normalizeVoxel(raw, index) {
  if (Array.isArray(raw)) {
    return { id: `v_${index}`, x: Number(raw[0]) || 0, y: Number(raw[1]) || 0, z: Number(raw[2]) || 0 };
  }
  const pos = raw?.pos || raw?.point;
  return {
    id: raw?.id != null ? String(raw.id) : String(index),
    x: Number(raw?.x ?? pos?.[0] ?? 0) || 0,
    y: Number(raw?.y ?? pos?.[1] ?? 0) || 0,
    z: Number(raw?.z ?? pos?.[2] ?? 0) || 0,
  };
}

function cavityDepth(radialFraction) {
  return -11.5 + 5.3 * radialFraction * radialFraction;
}

function createCavityGeometry(maxRadius) {
  const rings = 20;
  const sides = 64;
  const positions = [0, 0, cavityDepth(0)];
  const indices = [];

  for (let ring = 1; ring <= rings; ring++) {
    const radius = ring / rings;
    const depth = cavityDepth(radius);
    for (let side = 0; side < sides; side++) {
      const angle = (side / sides) * Math.PI * 2;
      positions.push(maxRadius * radius * Math.cos(angle), maxRadius * radius * Math.sin(angle), depth);
    }
  }

  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides;
    indices.push(0, 1 + side, 1 + next);
  }
  for (let ring = 1; ring < rings; ring++) {
    const innerStart = 1 + (ring - 1) * sides;
    const outerStart = 1 + ring * sides;
    for (let side = 0; side < sides; side++) {
      const next = (side + 1) % sides;
      const inner = innerStart + side;
      const innerNext = innerStart + next;
      const outer = outerStart + side;
      const outerNext = outerStart + next;
      indices.push(inner, outer, outerNext, inner, outerNext, innerNext);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSelectionMaterial() {
  // These target meshes remain raycastable while the cortical shader supplies the visible lesion.
  return new THREE.MeshBasicMaterial({ color: 0xffffff, colorWrite: false, depthWrite: false });
}

export function createTumorLayer({ tumorGroup, cortexUniforms }) {
  let activeScenario = null;
  let tumorVoxels = [];
  let tumorInstancedMesh = null;
  let cavityInstancedMesh = null;
  let cavitySurface = null;
  let cavityMaxRadius = 1;
  let cavityRadius = 0;
  let targetCavityRadius = 0;
  let resectedSet = new Set();

  function dispose() {
    for (const mesh of [tumorInstancedMesh, cavityInstancedMesh, cavitySurface]) {
      if (!mesh) continue;
      tumorGroup.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    tumorInstancedMesh = null;
    cavityInstancedMesh = null;
    cavitySurface = null;
    tumorVoxels = [];
    resectedSet = new Set();
  }

  function resetCavityUniforms() {
    cavityRadius = 0;
    targetCavityRadius = 0;
    cortexUniforms.uCavityOpenRadius.value = 0;
    cortexUniforms.uResectionFraction.value = 0;
  }

  function syncCavity() {
    if (!activeScenario?.tumor_mesh || !tumorVoxels.length) {
      resetCavityUniforms();
      if (cavitySurface) cavitySurface.visible = false;
      return;
    }

    const tumorCenter = vec3FromAny(activeScenario.tumor_mesh.center);
    const normal = cortexUniforms.uCranioNormal.value.clone().normalize();
    const radius = Number(activeScenario.tumor_mesh.radiusMm) || 12;
    const selected = tumorVoxels.filter((voxel) => resectedSet.has(voxel.id));
    const eor = selected.length / tumorVoxels.length;
    cortexUniforms.uTumorCenter.value.copy(tumorCenter);
    cortexUniforms.uTumorRadius.value = radius;
    cortexUniforms.uResectionFraction.value = eor;

    if (!selected.length) {
      resetCavityUniforms();
      cortexUniforms.uTumorCenter.value.copy(tumorCenter);
      cortexUniforms.uTumorRadius.value = radius;
      if (cavitySurface) cavitySurface.visible = false;
      return;
    }

    const center = new THREE.Vector3();
    for (const voxel of selected) center.add(new THREE.Vector3(voxel.x, voxel.y, voxel.z));
    center.multiplyScalar(1 / selected.length);

    let radialExtent = 0;
    for (const voxel of selected) {
      const offset = new THREE.Vector3(voxel.x, voxel.y, voxel.z).sub(center);
      const depth = offset.dot(normal);
      offset.addScaledVector(normal, -depth);
      radialExtent = Math.max(radialExtent, offset.length());
    }

    const openingRadius = Math.min(radius + 3, Math.max(3.8, radialExtent + 2.8));
    cortexUniforms.uCavityCenter.value.copy(center);
    targetCavityRadius = openingRadius;
    cavitySurface.visible = true;
    cavitySurface.position.copy(center);
    cavitySurface.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  }

  function advance(dt) {
    if (!cavitySurface) return;
    const blend = 1 - Math.exp(-12 * Math.max(0, dt));
    cavityRadius += (targetCavityRadius - cavityRadius) * blend;
    if (Math.abs(targetCavityRadius - cavityRadius) < 0.04) cavityRadius = targetCavityRadius;
    cortexUniforms.uCavityOpenRadius.value = cavityRadius;
    const cavityScale = cavityRadius / cavityMaxRadius;
    cavitySurface.scale.set(cavityScale, cavityScale, 1);
    cavitySurface.visible = cavityRadius > 0.05;
  }

  function build(scenario) {
    dispose();
    activeScenario = scenario || null;
    const rawVoxels = scenario?.tumor_mesh?.voxels;
    if (!Array.isArray(rawVoxels) || !rawVoxels.length) {
      resetCavityUniforms();
      return;
    }

    tumorVoxels = rawVoxels.map(normalizeVoxel);
    const count = tumorVoxels.length;
    const voxelSize = Number(scenario.tumor_mesh.voxelSizeMm) || 5;
    const targetGeometry = new THREE.SphereGeometry(voxelSize * 0.9, 12, 8);
    tumorInstancedMesh = new THREE.InstancedMesh(targetGeometry, createSelectionMaterial(), count);
    tumorInstancedMesh.name = 'tumor-voxel-raycast-targets';
    tumorInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cavityInstancedMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(voxelSize * 0.9, 12, 8),
      createSelectionMaterial(),
      count
    );
    cavityInstancedMesh.name = 'resection-voxel-raycast-targets';
    cavityInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const dummy = new THREE.Object3D();
    const normal = cortexUniforms.uCranioNormal.value.clone().normalize();
    const align = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    for (let index = 0; index < count; index++) {
      const voxel = tumorVoxels[index];
      dummy.position.set(voxel.x, voxel.y, voxel.z);
      dummy.quaternion.copy(align);
      dummy.updateMatrix();
      tumorInstancedMesh.setMatrixAt(index, dummy.matrix);
      cavityInstancedMesh.setMatrixAt(index, HIDDEN_MATRIX);
    }

    cavityMaxRadius = (Number(scenario.tumor_mesh.radiusMm) || 12) + 3;
    cavitySurface = new THREE.Mesh(
      createCavityGeometry(cavityMaxRadius),
      createCavityTissueMaterial(cortexUniforms)
    );
    cavitySurface.name = 'recessed-parenchymal-cavity';
    cavitySurface.visible = false;
    cavitySurface.raycast = () => {};
    cavitySurface.renderOrder = 1;
    tumorGroup.add(tumorInstancedMesh, cavityInstancedMesh, cavitySurface);
    syncCavity();
  }

  function updateResected(resectedIds) {
    resectedSet = new Set();
    if (resectedIds) {
      if (resectedIds instanceof Set || Array.isArray(resectedIds)) {
        for (const id of resectedIds) resectedSet.add(String(id));
      } else if (typeof resectedIds[Symbol.iterator] === 'function') {
        for (const id of resectedIds) resectedSet.add(String(id));
      } else if (typeof resectedIds === 'object') {
        for (const [id, removed] of Object.entries(resectedIds)) {
          if (removed) resectedSet.add(String(id));
        }
      }
    }
    if (!tumorInstancedMesh || !cavityInstancedMesh) return;

    const normal = cortexUniforms.uCranioNormal.value.clone().normalize();
    const align = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const dummy = new THREE.Object3D();
    for (let index = 0; index < tumorVoxels.length; index++) {
      const voxel = tumorVoxels[index];
      if (resectedSet.has(voxel.id)) {
        tumorInstancedMesh.setMatrixAt(index, HIDDEN_MATRIX);
        dummy.position.set(voxel.x, voxel.y, voxel.z).addScaledVector(normal, -3.8);
        dummy.quaternion.copy(align);
        dummy.updateMatrix();
        cavityInstancedMesh.setMatrixAt(index, dummy.matrix);
      } else {
        dummy.position.set(voxel.x, voxel.y, voxel.z);
        dummy.quaternion.copy(align);
        dummy.updateMatrix();
        tumorInstancedMesh.setMatrixAt(index, dummy.matrix);
        cavityInstancedMesh.setMatrixAt(index, HIDDEN_MATRIX);
      }
    }
    tumorInstancedMesh.instanceMatrix.needsUpdate = true;
    cavityInstancedMesh.instanceMatrix.needsUpdate = true;
    syncCavity();
  }

  function placeOnCavity(point3, radialLimit, lift, target) {
    const { value: normal } = cortexUniforms.uCranioNormal;
    const { value: center } = cortexUniforms.uCavityCenter;
    target.fromArray(point3).sub(center);
    target.addScaledVector(normal, -target.dot(normal)).clampLength(0, cavityRadius * radialLimit);
    const radialFraction = target.length() / cavityRadius;
    return target.add(center).addScaledVector(normal, cavityDepth(radialFraction) + lift);
  }

  return {
    build,
    updateResected,
    advance,
    placeOnCavity,
    getCavityRadius: () => cavityRadius,
    getCavityNormal: (target) => target.copy(cortexUniforms.uCranioNormal.value),
    syncCavityUniforms: syncCavity,
    getVoxels: () => tumorVoxels,
    getResectedSet: () => resectedSet,
    getMeshes: () => ({ tumorInstancedMesh, cavityInstancedMesh }),
    getVisibleCount: () => tumorVoxels.reduce((count, voxel) => count + Number(!resectedSet.has(voxel.id)), 0),
    dispose,
  };
}
