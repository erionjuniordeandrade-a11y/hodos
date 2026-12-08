import * as THREE from '../vendor/three.module.js';

const OFF_AXIS = new THREE.Vector3(0, 0, 1);
const TAU = 2 * Math.PI;
const noRaycast = () => {};

function decorativeMesh(geometry, material, name) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.raycast = noRaycast;
  return mesh;
}

function disposeGroup(group) {
  group.removeFromParent();
  group.traverse((object) => {
    object.geometry?.dispose();
    object.material?.dispose();
  });
}

// Build a closed strip for the cut bone profile, or an open strip for one dural flap.
function ribbon(pointAt, profile, start, span, segments) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const angle = start + span * i / segments;
    for (const [offset, height] of profile) positions.push(...pointAt(angle, offset, height));
    if (i === segments) break;
    for (let j = 0; j < profile.length - 1; j++) {
      const a = i * profile.length + j;
      const b = a + profile.length;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createCraniotomyCollar({ center, normal, radiusMm }, cortex) {
  const collar = new THREE.Group();
  collar.name = 'craniotomy-collar';
  collar.position.copy(center);
  collar.quaternion.setFromUnitVectors(OFF_AXIS, normal);
  collar.raycast = noRaycast;

  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const towardCortex = normal.clone().negate();
  const samples = 72;
  cortex?.updateMatrixWorld(true);

  // Follow the local cortical contour around the window, smoothing over sulci.
  const depths = Array.from({ length: samples }, (_, i) => {
    const angle = TAU * i / samples;
    const origin = new THREE.Vector3(radiusMm * Math.cos(angle), radiusMm * Math.sin(angle), 70)
      .applyQuaternion(collar.quaternion).add(center);
    ray.set(origin, towardCortex);
    const hit = cortex && ray.intersectObject(cortex, false)[0];
    return hit ? THREE.MathUtils.clamp(70 - hit.distance, -16, 18) : -13;
  });
  const smoothed = depths.map((z, i) => {
    const avg = (depths[(i + samples - 2) % samples] + 2 * depths[(i + samples - 1) % samples] + 3 * z +
      2 * depths[(i + 1) % samples] + depths[(i + 2) % samples]) / 9;
    return Math.max(avg, z + 1.5);
  });

  function pointAt(angle, offset, height) {
    const sample = ((angle / TAU % 1 + 1) % 1) * samples;
    const i = Math.floor(sample);
    const depth = THREE.MathUtils.lerp(smoothed[i], smoothed[(i + 1) % samples], sample - i);
    const r = radiusMm + offset + 0.55 * Math.sin(3 * angle) + 0.34 * Math.sin(7 * angle + 1);
    return [r * Math.cos(angle), r * Math.sin(angle), depth + height];
  }

  const bone = ribbon(pointAt, [[-0.9, 0.9], [-0.75, 2.9], [0.1, 4.0], [2.1, 4.25], [3.9, 3.65], [4.8, 1.2]], 0, TAU, samples);
  collar.add(decorativeMesh(bone, new THREE.MeshStandardMaterial({
    color: 0xba9e79, roughness: 0.85, side: THREE.DoubleSide,
  }), 'beveled-skull-edge'));

  for (const start of [0.25, 2.45, 4.50]) {
    const flapGeo = ribbon((angle, offset, height) => {
      const taper = Math.sin(Math.PI * (angle - start) / 1.25);
      return pointAt(angle, 1.7 + offset * taper, height + 0.35 * Math.sin(angle * 28) * taper);
    }, [[0, 4.3], [1.6, 5.0], [4.4, 5.55], [6.6, 5.1]], start, 1.25, 20);
    collar.add(decorativeMesh(flapGeo, new THREE.MeshStandardMaterial({
      color: 0xd5b796, roughness: 0.66, side: THREE.DoubleSide,
    }), 'reflected-dura'));
  }

  const ticks = [];
  for (let i = 0; i < 15; i++) {
    const angle = TAU * (i + 0.3) / 15;
    ticks.push(...pointAt(angle - 0.023, 1.6, 4.6), ...pointAt(angle, 3.4, 6.0));
    ticks.push(...pointAt(angle, 3.4, 6.0), ...pointAt(angle + 0.027, 5.8, 5.9));
  }
  const tickGeo = new THREE.BufferGeometry();
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3));
  const sutures = new THREE.LineSegments(tickGeo, new THREE.LineBasicMaterial({ color: 0x5c4246 }));
  sutures.raycast = noRaycast;
  sutures.name = 'dural-tack-up-sutures';
  collar.add(sutures);
  return collar;
}

export function createSurgicalFieldLayer(scene, tumorLayer) {
  let collar = null;
  let field = null;
  let visible = true;
  let packingPoint = null;
  let packingUntil = 0;
  const focusPoint = new THREE.Vector3();
  const poolPoint = new THREE.Vector3();
  const cavityNormal = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const blood = new THREE.Group();
  blood.visible = false;
  blood.raycast = noRaycast;
  scene.add(blood);

  const ooze = decorativeMesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshPhysicalMaterial({
    color: 0xa71e27, roughness: 0.22, clearcoat: 0.72, emissive: 0x370408, emissiveIntensity: 0.6,
  }), 'arterial-ooze');
  const pool = decorativeMesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshPhysicalMaterial({
    color: 0x4c101b, roughness: 0.21, clearcoat: 0.78, transparent: true, opacity: 0.70, depthWrite: false,
  }), 'cavity-blood-pool');
  const pattyShape = new THREE.Shape();
  pattyShape.moveTo(-2.5, -1.55);
  pattyShape.lineTo(2.2, -1.55);
  pattyShape.lineTo(2.55, 1.35);
  pattyShape.lineTo(-2.3, 1.6);
  pattyShape.closePath();
  const cottonoid = decorativeMesh(new THREE.ExtrudeGeometry(pattyShape, {
    depth: 0.25, bevelSize: 0.28, bevelThickness: 0.32, bevelSegments: 2,
  }), new THREE.MeshStandardMaterial({ color: 0xf3eee3, roughness: 0.96 }), 'cottonoid-patty');
  cottonoid.visible = false;
  scene.add(cottonoid);
  blood.add(pool, ooze);

  function configure(config, cortex) {
    if (collar) disposeGroup(collar);
    collar = createCraniotomyCollar(config, cortex);
    scene.add(collar);
    field = null;
    packingPoint = null;
    blood.visible = cottonoid.visible = false;
  }

  function setVisible(enabled) {
    visible = enabled;
    if (collar) collar.visible = enabled;
    if (!enabled) blood.visible = cottonoid.visible = false;
  }

  function update(next, timeSec) {
    if (next?.cottonoidUsed > (field?.cottonoidUsed ?? 0) && field?.point3) {
      packingPoint = field.point3;
      packingUntil = timeSec + 2.4;
    }
    field = next;
    if (!field?.active) blood.visible = false;
  }

  function advance(timeSec, reducedMotion) {
    const radius = tumorLayer.getCavityRadius();
    if (!visible || radius < 0.5) {
      blood.visible = cottonoid.visible = false;
      return;
    }
    tumorLayer.getCavityNormal(cavityNormal);
    orientation.setFromUnitVectors(OFF_AXIS, cavityNormal);
    blood.visible = Boolean(field?.active);
    if (blood.visible) {
      tumorLayer.placeOnCavity(field.point3, 0.76, 0.90, focusPoint);
      tumorLayer.placeOnCavity(field.point3, 0.45, 0.66, poolPoint);
      ooze.position.copy(focusPoint);
      ooze.quaternion.copy(orientation);
      pool.position.copy(poolPoint);
      pool.quaternion.copy(orientation);
      const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(timeSec * TAU * 1.12);
      const scale = 0.7 + field.severity * pulse;
      ooze.scale.set(1.55 * scale, 1.12 * scale, 0.64 * scale);
      pool.scale.set(Math.min(6.2, radius * 0.55), Math.min(4.4, radius * 0.45), 0.72);
      pool.material.opacity = field.bloodPoolLevel * (0.56 + 0.11 * pulse);
    }
    cottonoid.visible = Boolean(packingPoint && timeSec < packingUntil);
    if (cottonoid.visible) {
      tumorLayer.placeOnCavity(packingPoint, 0.58, 0.85, cottonoid.position);
      cottonoid.quaternion.copy(orientation);
      cottonoid.rotateZ(0.32);
    }
  }

  return {
    configure, setVisible, update, advance,
    getBleedFocus: () => blood.visible ? focusPoint : null,
    dispose() {
      if (collar) disposeGroup(collar);
      disposeGroup(blood);
      disposeGroup(cottonoid);
    },
  };
}
