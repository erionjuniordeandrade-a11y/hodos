// Diffuse matte WHO Grade 2 glioma subpial infiltration & sunken matte parenchymal resection cavity bed.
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
 * Organically irregular, low-contrast parenchymal lobe geometry (~5 mm voxel) that merges
 * into a cohesive diffuse subpial gyral expansion when flattened along the craniotomy normal.
 */
function createDiffuseLobeGeometry(voxelSizeMm = 5, radiusScale = 0.74) {
  const radius = Math.max(1.8, voxelSizeMm * radiusScale);
  const geo = new THREE.SphereGeometry(radius, 16, 12);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    dir.copy(v).normalize();
    const irregular =
      1.0 +
      0.11 * Math.sin(dir.x * 2.7 + dir.y * 2.1) * Math.cos(dir.z * 2.4) +
      0.06 * Math.cos(dir.y * 4.3 - dir.x * 3.5 + dir.z * 1.9);
    v.multiplyScalar(irregular);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

const PARENCHYMA_NOISE_GLSL = /* glsl */ `
float parHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float parNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(parHash31(i), parHash31(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(parHash31(i + vec3(0.0, 1.0, 0.0)), parHash31(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(parHash31(i + vec3(0.0, 0.0, 1.0)), parHash31(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(parHash31(i + vec3(0.0, 1.0, 1.0)), parHash31(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}
`;

/**
 * Adds seamless world-space 3D parenchymal micro-texture and subtle cavity AO depth to matte
 * glioma and resection-bed MeshStandardMaterials so they match the surrounding pial cortex.
 */
function attachParenchymalMicroTexture(material, cortexUniforms, { isCavity = false } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTumorCenter = cortexUniforms.uTumorCenter;
    shader.uniforms.uTumorRadius = cortexUniforms.uTumorRadius;
    shader.uniforms.uCranioNormal = cortexUniforms.uCranioNormal;

    shader.vertexShader =
      `varying vec3 vParWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 parLocal = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          parLocal = instanceMatrix * parLocal;
        #endif
        vParWorldPos = (modelMatrix * parLocal).xyz;`
      );

    shader.fragmentShader =
      `varying vec3 vParWorldPos;
      uniform vec3 uTumorCenter;
      uniform float uTumorRadius;
      uniform vec3 uCranioNormal;
      ${PARENCHYMA_NOISE_GLSL}
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        isCavity
          ? `#include <color_fragment>
          float cFine = parNoise3(vParWorldPos * 0.95);
          float cCoarse = parNoise3(vParWorldPos * 0.32);
          // Depth ambient occlusion inside sunken parenchymal cavity
          vec3 cRel = vParWorldPos - uTumorCenter;
          float cDepth = dot(cRel, uCranioNormal);
          float cAo = clamp(0.62 + 0.38 * smoothstep(-uTumorRadius * 0.95, uTumorRadius * 0.45, cDepth), 0.52, 1.0);
          float cVein = pow(clamp(1.0 - abs(parNoise3(vParWorldPos * 0.24) * 2.0 - 1.0), 0.0, 1.0), 7.0);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.22 * cCoarse + (cFine - 0.5) * 0.09), vec3(0.24, 0.07, 0.08), cVein * 0.42);
          diffuseColor.rgb *= cAo;`
          : `#include <color_fragment>
          float tFine = parNoise3(vParWorldPos * 1.15);
          float tCoarse = parNoise3(vParWorldPos * 0.34);
          // Subtle fine capillary blush matching surrounding cortical pia
          float tCap = pow(clamp(1.0 - abs(parNoise3(vParWorldPos * 0.22 + vec3(3.7, 1.2, 6.4)) * 2.0 - 1.0), 0.0, 1.0), 8.5);
          diffuseColor.rgb *= (0.93 + 0.12 * tCoarse + (tFine - 0.5) * 0.06);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.54, 0.22, 0.23), tCap * 0.30);`
      );
  };
  material.customProgramCacheKey = () =>
    isCavity ? 'hodos-sim-cavity-matte-v3' : 'hodos-sim-tumor-matte-v3';
  return material;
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
    // Start with a subtle flush subpial exposure (~56% of tumor radius) widening cleanly as voxels are resected
    cortexUniforms.uCavityOpenRadius.value = tumorRadius * (0.56 + 0.56 * eorFrac);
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

    // Matte, diffuse WHO Grade 2 astrocytoma tissue (zero clearcoat / glossy specular highlights)
    const noduleGeo = createDiffuseLobeGeometry(voxelSizeMm, 0.74);
    const tumorMat = attachParenchymalMicroTexture(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.0,
      }),
      cortexUniforms,
      { isCavity: false }
    );
    tumorInstancedMesh = new THREE.InstancedMesh(noduleGeo, tumorMat, count);
    tumorInstancedMesh.name = 'tumor-voxels-instanced';
    tumorInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tumorInstancedMesh.renderOrder = 2;

    // Matte sunken parenchymal hemostatic cavity bed (#6e3b38 deep floor -> #8b5a52 white-matter walls)
    const cavityGeo = createDiffuseLobeGeometry(voxelSizeMm, 0.76);
    const cavityMat = attachParenchymalMicroTexture(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x160909,
        emissiveIntensity: 0.12,
        roughness: 0.86,
        metalness: 0.0,
      }),
      cortexUniforms,
      { isCavity: true }
    );
    cavityInstancedMesh = new THREE.InstancedMesh(cavityGeo, cavityMat, count);
    cavityInstancedMesh.name = 'resection-cavity-bed';
    cavityInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cavityInstancedMesh.renderOrder = 1;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const cavCol = new THREE.Color();
    const coreTint = new THREE.Color(0xc9b8b2);
    const infilTint = new THREE.Color(0xd5c2b9);
    const deepFloorCol = new THREE.Color(0x6e3b38);
    const wallWhiteMatterCol = new THREE.Color(0x8b5a52);

    const tumorCenterVec = vec3FromAny(scenario.tumor_mesh.center, [0, 0, 0]);
    const tumorRad = Math.max(1, Number(scenario.tumor_mesh.radiusMm) || 12);
    const cranioNorm = cortexUniforms.uCranioNormal.value.clone().normalize();
    const alignQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      cranioNorm
    );
    const spinQuat = new THREE.Quaternion();
    const zAxis = new THREE.Vector3(0, 0, 1);
    const recessVec = cranioNorm.clone().multiplyScalar(-1.2);

    for (let i = 0; i < count; i++) {
      const v = tumorVoxels[i];
      // Organically irregular, flattened overlapping parenchymal lobes recessed flush into the gyrus
      const jx = (hash01(i * 19 + 1) - 0.5) * 0.85;
      const jy = (hash01(i * 19 + 2) - 0.5) * 0.85;
      const jz = (hash01(i * 19 + 3) - 0.5) * 0.85;
      const sTanX = 1.16 + hash01(i * 19 + 4) * 0.2;
      const sTanY = 1.16 + hash01(i * 19 + 5) * 0.2;
      const sNorm = 0.42 + hash01(i * 19 + 6) * 0.16;

      dummy.position.set(v.x + jx + recessVec.x, v.y + jy + recessVec.y, v.z + jz + recessVec.z);
      spinQuat.setFromAxisAngle(zAxis, hash01(i * 19 + 7) * Math.PI * 2);
      dummy.quaternion.copy(alignQuat).multiply(spinQuat);
      dummy.scale.set(sTanX, sTanY, sNorm);
      dummy.updateMatrix();
      const matCopy = dummy.matrix.clone();
      tumorBaseMatrices.push(matCopy);
      tumorInstancedMesh.setMatrixAt(i, matCopy);

      // Subtle desaturated pale-edematous glioma tissue tint blending organically with surrounding pia
      const tintJitter = (hash01(i * 19 + 10) - 0.5) * 0.035;
      col.copy(v.zone === 'infiltration' ? infilTint : coreTint);
      col.offsetHSL(0, 0, tintJitter);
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
    const inward = normal.clone().multiplyScalar(-3.8);
    const alignQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const spinQuat = new THREE.Quaternion();
    const zAxis = new THREE.Vector3(0, 0, 1);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < tumorVoxels.length; i++) {
      const v = tumorVoxels[i];
      if (resectedSet.has(v.id)) {
        tumorInstancedMesh.setMatrixAt(i, HIDDEN_MATRIX);
        dummy.position.set(v.x + inward.x, v.y + inward.y, v.z + inward.z);
        spinQuat.setFromAxisAngle(zAxis, hash01(i * 23 + 5) * Math.PI * 2);
        dummy.quaternion.copy(alignQuat).multiply(spinQuat);
        dummy.scale.set(1.18, 1.18, 0.56);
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
