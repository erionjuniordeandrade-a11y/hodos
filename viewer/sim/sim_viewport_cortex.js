// HCP S1200 cortex GLB loader, Laplacian sulcal depth computation, craniotomy ring & framing, and opacity sync.
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from '../vendor/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from '../vendor/addons/libs/meshopt_decoder.module.js';
import { MeshBVH } from '../vendor/three-mesh-bvh.js';

export { createCortexUniforms, createCortexMaterial } from './sim_viewport_shader.js';

export const HIDDEN_MATRIX = new THREE.Matrix4().compose(
  new THREE.Vector3(0, 0, -9999),
  new THREE.Quaternion(),
  new THREE.Vector3(0.0001, 0.0001, 0.0001)
);

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function hash01(seed) {
  let x = (seed | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

export function vec3FromAny(input, fallback = [0, 0, 0]) {
  if (Array.isArray(input) && input.length >= 3) {
    return new THREE.Vector3(Number(input[0]) || 0, Number(input[1]) || 0, Number(input[2]) || 0);
  }
  if (input && typeof input === 'object' && 'x' in input) {
    return new THREE.Vector3(Number(input.x) || 0, Number(input.y) || 0, Number(input.z) || 0);
  }
  return new THREE.Vector3(fallback[0], fallback[1], fallback[2]);
}

/**
 * Computes smooth per-vertex sulcal depth (0 = gyral crown, 1 = deep sulcus) from mesh Laplacian.
 */
export function computeSulcalDepthAttribute(geo) {
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  const count = posAttr.count;
  const sum = new Float32Array(count * 3);
  const val = new Uint16Array(count);

  const index = geo.index ? geo.index.array : null;
  const addEdge = (a, b) => {
    sum[a * 3] += posAttr.getX(b);
    sum[a * 3 + 1] += posAttr.getY(b);
    sum[a * 3 + 2] += posAttr.getZ(b);
    val[a]++;
  };

  if (index) {
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i];
      const b = index[i + 1];
      const c = index[i + 2];
      addEdge(a, b);
      addEdge(b, a);
      addEdge(b, c);
      addEdge(c, b);
      addEdge(c, a);
      addEdge(a, c);
    }
  } else {
    for (let i = 0; i < count; i += 3) {
      addEdge(i, i + 1);
      addEdge(i + 1, i);
      addEdge(i + 1, i + 2);
      addEdge(i + 2, i + 1);
      addEdge(i + 2, i);
      addEdge(i, i + 2);
    }
  }

  const raw = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const k = val[i];
    if (!k) continue;
    const lx = sum[i * 3] / k - posAttr.getX(i);
    const ly = sum[i * 3 + 1] / k - posAttr.getY(i);
    const lz = sum[i * 3 + 2] / k - posAttr.getZ(i);
    raw[i] = lx * normAttr.getX(i) + ly * normAttr.getY(i) + lz * normAttr.getZ(i);
  }

  const smooth = new Float32Array(count);
  if (index) {
    const sSum = new Float32Array(count);
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i];
      const b = index[i + 1];
      const c = index[i + 2];
      sSum[a] += raw[b] + raw[c];
      sSum[b] += raw[a] + raw[c];
      sSum[c] += raw[a] + raw[b];
    }
    for (let i = 0; i < count; i++) {
      const k = val[i];
      const avg = k ? sSum[i] / k : raw[i];
      smooth[i] = clamp(0.46 + (raw[i] * 0.45 + avg * 0.55) * 1.35, 0, 1);
    }
  } else {
    for (let i = 0; i < count; i++) {
      smooth[i] = clamp(0.46 + raw[i] * 1.35, 0, 1);
    }
  }

  geo.setAttribute('aSulcus', new THREE.BufferAttribute(smooth, 1));
}

export function computeCraniotomyConfig(scenario) {
  const hemi = scenario?.hemisphere === 'R' ? 'R' : 'L';
  const win = scenario?.craniotomy_window || {};
  const tumorCenter = vec3FromAny(
    scenario?.tumor_mesh?.center,
    hemi === 'R' ? [34, -20, 22] : [-40, -10, 14]
  );
  const center = win.center ? vec3FromAny(win.center) : tumorCenter.clone();
  const defaultNormal = hemi === 'R' ? [0.92, -0.1, 0.35] : [-0.92, -0.1, 0.35];
  const normal = vec3FromAny(win.normal, defaultNormal);
  if (normal.lengthSq() < 1e-6) normal.set(...defaultNormal);
  normal.normalize();

  const radiusMm = clamp(Number(win.radiusMm) || 34, 18, 60);
  // Center on weighted midpoint (0.7 tumor + 0.3 craniotomy) and pull back 18% to prevent bottom clipping.
  const rawTarget = win.cameraTarget ? vec3FromAny(win.cameraTarget) : center.clone();
  const rawCamPos = win.cameraPos
    ? vec3FromAny(win.cameraPos)
    : rawTarget.clone().addScaledVector(normal, 138);
  const offset = rawCamPos.clone().sub(rawTarget);
  const baseDist = offset.length() > 10 ? offset.length() : 138;
  const offsetDir = offset.length() > 1e-4 ? offset.normalize() : normal.clone();

  const cameraTarget = center.clone().lerp(tumorCenter, 0.7);
  const pulledDist = baseDist * 1.18;
  const cameraPos = cameraTarget.clone().addScaledVector(offsetDir, pulledDist);
  const minDistance = Number(win.minDistance) || 65;
  const maxDistance = Math.max(Number(win.maxDistance) || 260, Math.ceil(pulledDist * 1.55));

  return { hemi, center, normal, radiusMm, cameraPos, cameraTarget, minDistance, maxDistance };
}

export function createCraniotomyRing(radiusMm) {
  const group = new THREE.Group();
  group.name = 'craniotomy-aperture-ring';

  const outerMat = new THREE.MeshStandardMaterial({
    color: 0x3b5368,
    roughness: 0.75,
    metalness: 0.08,
    transparent: true,
    opacity: 0.68,
  });
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x94b8d3,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    toneMapped: false,
  });
  group.add(
    new THREE.Mesh(new THREE.TorusGeometry(radiusMm + 0.8, 1.05, 10, 64), outerMat),
    new THREE.Mesh(new THREE.RingGeometry(radiusMm - 0.55, radiusMm + 0.25, 64), innerMat)
  );
  group.renderOrder = 3;
  return group;
}

export function updateCraniotomyRingMesh({ scene, hemis, raycaster, cfg, debriefReveal, prevRing }) {
  if (prevRing) {
    scene.remove(prevRing);
    prevRing.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
  const ring = createCraniotomyRing(cfg.radiusMm);
  const ringPos = cfg.center.clone().addScaledVector(cfg.normal, 1.5);
  if (hemis[cfg.hemi]?.shell) {
    const origin = cfg.center.clone().addScaledVector(cfg.normal, 95);
    raycaster.set(origin, cfg.normal.clone().negate());
    const hit = raycaster.intersectObject(hemis[cfg.hemi].shell, false)[0];
    if (hit) ringPos.copy(hit.point).addScaledVector(cfg.normal, -3.5);
  }
  ring.position.copy(ringPos);
  ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), cfg.normal);
  ring.visible = !debriefReveal;
  scene.add(ring);
  return ring;
}

export function applyCortexOpacityMode({
  hemis,
  cortexUniforms,
  activeHemisphere,
  xrayVisible,
  debriefReveal,
  craniotomyRing,
}) {
  const isDebrief = Boolean(debriefReveal);
  const isXray = Boolean(xrayVisible) && !isDebrief;
  cortexUniforms.uDebriefReveal.value = isDebrief ? 1.0 : 0.0;
  cortexUniforms.uXrayMix.value = isDebrief ? 1.0 : isXray ? 0.6 : 0.0;

  for (const h of ['L', 'R']) {
    const host = hemis[h];
    if (!host) continue;
    const mat = host.material;
    const isActive = h === activeHemisphere;
    mat.userData.localUniforms.uIsActiveHemi.value = isActive ? 1.0 : 0.0;

    if (isDebrief) {
      mat.transparent = true;
      mat.opacity = isActive ? 0.16 : 0.08;
      mat.depthWrite = false;
    } else if (isXray) {
      mat.transparent = true;
      mat.opacity = isActive ? 0.44 : 0.25;
      mat.depthWrite = false;
    } else {
      mat.transparent = false;
      mat.opacity = 1.0;
      mat.depthWrite = true;
    }
    mat.needsUpdate = true;
  }

  if (craniotomyRing) craniotomyRing.visible = !isDebrief;
}

export async function loadCortexGeometries({ resolvedAssetRoot, resolvedDracoPath }) {
  const draco = new DRACOLoader();
  draco.setDecoderPath(resolvedDracoPath);
  draco.setWorkerLimit(2);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(draco);
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);

  async function loadOne(filename) {
    const url = new URL(filename, resolvedAssetRoot).href;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Failed to fetch ${filename} (${resp.status})`);
    const bytes = await resp.arrayBuffer();
    const gltf = await gltfLoader.parseAsync(bytes, '');
    const mesh = gltf.scene.getObjectByProperty('isMesh', true);
    if (!mesh) throw new Error(`No mesh found in ${filename}`);
    gltf.scene.updateMatrixWorld(true);
    const geo = mesh.geometry;
    const positions = geo.getAttribute('position');
    if (positions.normalized) {
      const expanded = new Float32Array(positions.count * 3);
      for (let i = 0; i < positions.count; i++) {
        expanded[i * 3] = positions.getX(i);
        expanded[i * 3 + 1] = positions.getY(i);
        expanded[i * 3 + 2] = positions.getZ(i);
      }
      geo.setAttribute('position', new THREE.BufferAttribute(expanded, 3));
    }
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeVertexNormals();
    computeSulcalDepthAttribute(geo);
    geo.boundsTree = new MeshBVH(geo);
    mesh.material?.dispose();
    return geo;
  }

  try {
    const [leftGeo, rightGeo] = await Promise.all([
      loadOne('cortex-L.glb'),
      loadOne('cortex-R.glb'),
    ]);
    return { leftGeo, rightGeo, draco };
  } catch (err) {
    draco.dispose();
    throw err;
  }
}
