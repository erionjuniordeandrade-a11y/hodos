// 3D surgical instruments attached to the cursor intersection on the exposed cortex/tumor cavity.
// Pure Three.js meshes in MNI millimetre scale (Z-up, 1 world unit = 1 mm).
import * as THREE from '../vendor/three.module.js';

export const BIPOLAR_TIP_SPACING_MM = 5.0;
export const BIPOLAR_SPHERE_RADIUS_MM = 5.0;
export const ASPIRATOR_RADIUS_MM = 5.0;

function createTagTexture(labelText) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Crisp sterile surgical paper square with subtle woven border
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, size - 8, size - 8);
    // Thin inner suture-ink rule
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, size - 24, size - 24);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 66px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(labelText), size / 2, size / 2 + 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildBipolarProbe() {
  const group = new THREE.Group();
  group.name = 'probe-bipolar';

  // Angled ergonomic surgical fork approach (~18 deg tilt away from pure normal so shaft clears view)
  const instrument = new THREE.Group();
  instrument.rotation.y = 0.28;
  group.add(instrument);

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xd4dde8,
    metalness: 0.88,
    roughness: 0.24,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.12,
    metalness: 0.92,
    roughness: 0.14,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.35,
    roughness: 0.55,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    metalness: 0.4,
    roughness: 0.35,
  });

  // Two 5 mm-spaced ball tips (x = -2.5 mm and +2.5 mm)
  const halfSpan = BIPOLAR_TIP_SPACING_MM * 0.5;
  const ballGeo = new THREE.SphereGeometry(0.68, 16, 12);
  const tineGeo = new THREE.CylinderGeometry(0.32, 0.42, 18, 12);
  for (const sign of [-1, 1]) {
    const ball = new THREE.Mesh(ballGeo, tipMat);
    ball.position.set(sign * halfSpan, 0, 0.68);
    instrument.add(ball);

    // Tapered metallic tine curving inward from tip (x = +-2.5, z = 0.7) to fork yoke (x = +-1.1, z = 18.5)
    const tine = new THREE.Mesh(tineGeo, metalMat);
    tine.position.set(sign * 1.8, 0, 9.6);
    tine.rotation.x = Math.PI * 0.5;
    tine.rotation.z = sign * 0.08;
    instrument.add(tine);
  }

  // Fork yoke + insulated bayonet barrel
  const yoke = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.85, 5.5, 16), metalMat);
  yoke.rotation.x = Math.PI * 0.5;
  yoke.position.set(0, 0, 21.0);
  instrument.add(yoke);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.72, 2.2, 16), collarMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 0, 24.5);
  instrument.add(collar);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.15, 42, 16), handleMat);
  barrel.rotation.x = Math.PI * 0.5;
  barrel.position.set(0, 0, 46.5);
  instrument.add(barrel);

  // Translucent 5 mm disruption sphere indicator (stays aligned to surface frame, not tilted)
  const sphereMat = new THREE.MeshStandardMaterial({
    color: 0x38e8ff,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.35,
    roughness: 0.4,
    metalness: 0.0,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const disruptionSphere = new THREE.Mesh(
    new THREE.SphereGeometry(BIPOLAR_SPHERE_RADIUS_MM, 28, 20),
    sphereMat
  );
  disruptionSphere.renderOrder = 6;
  group.add(disruptionSphere);

  // Surface footprint ring (5 mm radius)
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x5cecff,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const footprintRing = new THREE.Mesh(new THREE.RingGeometry(4.55, 5.15, 48), ringMat);
  footprintRing.position.z = 0.32;
  footprintRing.renderOrder = 7;
  group.add(footprintRing);

  return { group, tipMat, collarMat, sphereMat, ringMat, disruptionSphere, footprintRing };
}

function buildMonopolarProbe() {
  const group = new THREE.Group();
  group.name = 'probe-monopolar';

  const instrument = new THREE.Group();
  instrument.rotation.y = 0.24;
  group.add(instrument);

  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.2,
    metalness: 0.9,
    roughness: 0.15,
  });
  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    metalness: 0.3,
    roughness: 0.45,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.5,
    roughness: 0.3,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x182230,
    metalness: 0.25,
    roughness: 0.6,
  });

  // Spherical platinum monopolar tip (1.5 mm diameter)
  const tipBall = new THREE.Mesh(new THREE.SphereGeometry(0.78, 18, 14), tipMat);
  tipBall.position.set(0, 0, 0.78);
  instrument.add(tipBall);

  // Slender insulated shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 24, 14), shaftMat);
  shaft.rotation.x = Math.PI * 0.5;
  shaft.position.set(0, 0, 13.0);
  instrument.add(shaft);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.4, 14), collarMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 0, 25.8);
  instrument.add(collar);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.8, 38, 16), gripMat);
  handle.rotation.x = Math.PI * 0.5;
  handle.position.set(0, 0, 45.8);
  instrument.add(handle);

  // Dynamic translucent current-spread halo sphere (unit sphere scaled to amplitudeMa mm: 1 mA ~= 1 mm)
  const haloMat = new THREE.MeshStandardMaterial({
    color: 0xffc857,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.38,
    roughness: 0.35,
    metalness: 0.0,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const haloSphere = new THREE.Mesh(new THREE.SphereGeometry(1.0, 32, 22), haloMat);
  haloSphere.renderOrder = 6;
  group.add(haloSphere);

  // Crisp outer shell wireframe for depth clarity of current-distance sphere
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    wireframe: true,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    toneMapped: false,
  });
  const haloWire = new THREE.Mesh(new THREE.SphereGeometry(1.01, 16, 12), wireMat);
  haloWire.renderOrder = 6;
  group.add(haloWire);

  // Equatorial ring scaled with amplitudeMa mm
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const haloRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.02, 56), ringMat);
  haloRing.position.z = 0.32;
  haloRing.renderOrder = 7;
  group.add(haloRing);

  return { group, tipMat, haloMat, wireMat, ringMat, haloSphere, haloWire, haloRing };
}

function buildAspiratorProbe() {
  const group = new THREE.Group();
  group.name = 'probe-aspirator';

  const instrument = new THREE.Group();
  instrument.rotation.y = 0.34;
  group.add(instrument);

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.85,
    roughness: 0.28,
  });
  const lumenMat = new THREE.MeshBasicMaterial({
    color: 0x0b0f16,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.45,
    roughness: 0.48,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    metalness: 0.35,
    roughness: 0.4,
  });

  // Hollow ultrasonic / CUSA suction cannula tip
  const cannula = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.35, 22, 16), titaniumMat);
  cannula.rotation.x = Math.PI * 0.5;
  cannula.position.set(0, 0, 11.4);
  instrument.add(cannula);

  // Dark inner suction lumen disc at tip
  const lumen = new THREE.Mesh(new THREE.CircleGeometry(0.74, 16), lumenMat);
  lumen.rotation.y = Math.PI;
  lumen.position.set(0, 0, 0.38);
  instrument.add(lumen);

  // Angled handpiece transition & CUSA body
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.45, 3.2, 16), accentMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 0, 23.6);
  instrument.add(collar);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.6, 36, 16), sleeveMat);
  body.rotation.x = Math.PI * 0.5;
  body.position.set(0, 0, 42.5);
  instrument.add(body);

  // 5 mm aspiration ring indicator (Torus + soft translucent coral resection zone)
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff6b78,
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
    depthWrite: false,
  });
  const aspirationRing = new THREE.Mesh(
    new THREE.TorusGeometry(ASPIRATOR_RADIUS_MM, 0.24, 12, 48),
    ringMat
  );
  aspirationRing.position.z = 0.35;
  aspirationRing.renderOrder = 7;
  group.add(aspirationRing);

  const zoneMat = new THREE.MeshStandardMaterial({
    color: 0xff5a67,
    emissive: 0xe11d48,
    emissiveIntensity: 0.25,
    roughness: 0.5,
    metalness: 0.0,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const aspirationZone = new THREE.Mesh(
    new THREE.SphereGeometry(ASPIRATOR_RADIUS_MM, 24, 16),
    zoneMat
  );
  aspirationZone.renderOrder = 6;
  group.add(aspirationZone);

  return { group, ringMat, zoneMat, aspirationRing, aspirationZone, instrument };
}

function buildTagPreviewProbe() {
  const group = new THREE.Group();
  group.name = 'probe-tag';

  const tex = createTagTexture('1');
  const tagMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.72,
    metalness: 0.0,
    transparent: true,
    opacity: 0.92,
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.8,
    metalness: 0.0,
    transparent: true,
    opacity: 0.92,
  });
  // Sterile 5 x 5 mm paper tag card hovering cleanly over cortex
  const cardGeo = new THREE.BoxGeometry(5.0, 5.0, 0.32);
  const card = new THREE.Mesh(cardGeo, [edgeMat, edgeMat, edgeMat, edgeMat, tagMat, tagMat]);
  card.position.set(0, 0, 1.35);
  card.renderOrder = 7;
  group.add(card);

  // Subtle placement reticle ring beneath the hovering tag
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.8, 3.25, 32), ringMat);
  ring.position.z = 0.28;
  ring.renderOrder = 6;
  group.add(ring);

  // Delicate bayonet forceps tips holding top corner of tag
  const forcepsMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    metalness: 0.86,
    roughness: 0.22,
  });
  const forceps = new THREE.Group();
  forceps.position.set(2.1, 2.1, 1.5);
  forceps.rotation.y = 0.42;
  forceps.rotation.x = -0.32;
  for (const offset of [-0.45, 0.45]) {
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 26, 8), forcepsMat);
    blade.rotation.x = Math.PI * 0.5;
    blade.position.set(offset, 0, 13.0);
    blade.rotation.z = -offset * 0.03;
    forceps.add(blade);
  }
  group.add(forceps);

  return { group, card, tagMat, ringMat, texture: tex };
}

/**
 * Creates the interactive 3D neurosurgical instrument suite attached to cursor hits.
 */
export function createSurgicalProbes() {
  const root = new THREE.Group();
  root.name = 'surgical-probes-root';
  root.visible = false;

  const bipolar = buildBipolarProbe();
  const monopolar = buildMonopolarProbe();
  const aspirator = buildAspiratorProbe();
  const tag = buildTagPreviewProbe();

  root.add(bipolar.group, monopolar.group, aspirator.group, tag.group);

  let activeTool = 'bipolar';
  let amplitudeMa = 3.0;
  let bipolarScale = 1;
  let nextTagNumber = 1;
  let isActive = false;
  let currentSimState = 'IDLE';

  const zAxis = new THREE.Vector3(0, 0, 1);
  const tmpNormal = new THREE.Vector3();
  const tmpCamDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  function applyToolVisibility() {
    const mapping = activeTool === 'bipolar';
    bipolar.group.visible = mapping || activeTool === 'cautery';
    bipolar.disruptionSphere.visible = bipolar.footprintRing.visible = mapping;
    bipolar.tipMat.emissiveIntensity = mapping ? 0.14 : 0;
    bipolar.collarMat.color.setHex(activeTool === 'cautery' ? 0xd28a52 : 0x38bdf8);
    monopolar.group.visible = activeTool === 'monopolar';
    aspirator.group.visible = activeTool === 'aspirator';
    tag.group.visible = activeTool === 'tag';
  }

  function applyAmplitude() {
    const r = amplitudeMa;
    monopolar.haloSphere.visible = monopolar.haloWire.visible = monopolar.haloRing.visible = r > 0;
    monopolar.haloSphere.scale.setScalar(r);
    monopolar.haloWire.scale.setScalar(r);
    monopolar.haloRing.scale.setScalar(r);

    // Shift halo hue slightly warmer as current rises (1-4 mA gold -> 6-10 mA amber-orange)
    const heat = Math.max(0, Math.min(1, (r - 1.5) / 8.5));
    const haloColor = new THREE.Color().setHSL(0.125 - heat * 0.065, 0.95, 0.62);
    monopolar.haloMat.color.copy(haloColor);
    monopolar.ringMat.color.copy(haloColor);
    monopolar.wireMat.color.copy(haloColor);
  }

  applyToolVisibility();
  applyAmplitude();

  function setTool(tool) {
    if (!['bipolar', 'monopolar', 'aspirator', 'tag', 'cautery'].includes(tool)) return;
    activeTool = tool;
    applyToolVisibility();
  }

  function setAmplitudeMa(ma, spreadMm) {
    const val = Number(ma);
    if (!Number.isFinite(val)) return;
    const simSpread = Number.isFinite(spreadMm);
    amplitudeMa = simSpread ? val : Math.max(1.0, Math.min(12.0, val));
    bipolarScale = simSpread ? spreadMm / BIPOLAR_SPHERE_RADIUS_MM : 1;
    bipolar.footprintRing.scale.setScalar(bipolarScale);
    applyAmplitude();
  }

  function setNextTagNumber(n) {
    const num = Math.max(1, Math.floor(Number(n) || 1));
    if (num === nextTagNumber) return;
    nextTagNumber = num;
    const prev = tag.texture;
    const nextTex = createTagTexture(String(num));
    tag.texture = nextTex;
    tag.tagMat.map = nextTex;
    tag.tagMat.needsUpdate = true;
    prev?.dispose();
  }

  function setPose(point3, normal3, cameraPos = null) {
    if (!point3) {
      root.visible = false;
      return;
    }
    const px = Array.isArray(point3) ? point3[0] : point3.x;
    const py = Array.isArray(point3) ? point3[1] : point3.y;
    const pz = Array.isArray(point3) ? point3[2] : point3.z;
    root.position.set(px, py, pz);

    if (normal3) {
      const nx = Array.isArray(normal3) ? normal3[0] : normal3.x;
      const ny = Array.isArray(normal3) ? normal3[1] : normal3.y;
      const nz = Array.isArray(normal3) ? normal3[2] : normal3.z;
      tmpNormal.set(nx, ny, nz);
    } else {
      tmpNormal.set(0, 0, 1);
    }
    if (tmpNormal.lengthSq() < 1e-6) tmpNormal.set(0, 0, 1);
    tmpNormal.normalize();

    // Gently blend surface normal toward camera direction so shafts remain ergonomically oriented
    if (cameraPos) {
      tmpCamDir.set(cameraPos.x - px, cameraPos.y - py, cameraPos.z - pz);
      if (tmpCamDir.lengthSq() > 1e-4) {
        tmpCamDir.normalize();
        if (tmpNormal.dot(tmpCamDir) < 0) tmpNormal.negate();
        tmpNormal.lerp(tmpCamDir, 0.25).normalize();
      }
    }

    tmpQuat.setFromUnitVectors(zAxis, tmpNormal);
    root.quaternion.copy(tmpQuat);
    root.visible = true;
  }

  function setVisible(v) {
    root.visible = Boolean(v);
  }

  function setActive(active, simState = 'IDLE') {
    isActive = Boolean(active);
    currentSimState = simState || 'IDLE';
  }

  function update(timeSec = 0) {
    if (!root.visible) return;
    const fastPulse = 0.5 + 0.5 * Math.sin(timeSec * 14.0);
    const gentlePulse = 0.5 + 0.5 * Math.sin(timeSec * 4.0);

    if (activeTool === 'bipolar') {
      const activeStim = isActive || currentSimState === 'STIMULATING';
      const warn = currentSimState === 'AFTERDISCHARGE';
      const danger = currentSimState === 'SEIZURE';
      if (danger) {
        bipolar.sphereMat.color.setHex(0xff3344);
        bipolar.ringMat.color.setHex(0xff4d5e);
      } else if (warn) {
        bipolar.sphereMat.color.setHex(0xffb300);
        bipolar.ringMat.color.setHex(0xffca28);
      } else {
        bipolar.sphereMat.color.setHex(0x38e8ff);
        bipolar.ringMat.color.setHex(0x5cecff);
      }
      bipolar.tipMat.emissiveIntensity = activeStim ? 0.55 + fastPulse * 0.65 : 0.14;
      bipolar.sphereMat.opacity = activeStim ? 0.24 + fastPulse * 0.18 : 0.13 + gentlePulse * 0.04;
      bipolar.ringMat.opacity = activeStim ? 0.95 : 0.72;
      const scale = activeStim ? 1.0 + fastPulse * 0.06 : 1.0;
      bipolar.disruptionSphere.scale.setScalar(scale * bipolarScale);
    } else if (activeTool === 'monopolar') {
      const activeStim = isActive || currentSimState === 'STIMULATING';
      monopolar.tipMat.emissiveIntensity = activeStim ? 0.6 + fastPulse * 0.7 : 0.2;
      monopolar.haloMat.opacity = activeStim ? 0.26 + fastPulse * 0.16 : 0.15 + gentlePulse * 0.04;
      monopolar.ringMat.opacity = activeStim ? 0.96 : 0.76;
    } else if (activeTool === 'aspirator') {
      aspirator.ringMat.opacity = isActive ? 0.98 : 0.78 + gentlePulse * 0.12;
      aspirator.zoneMat.opacity = isActive ? 0.28 + fastPulse * 0.14 : 0.12;
      const vib = isActive ? Math.sin(timeSec * 48.0) * 0.25 : 0;
      aspirator.instrument.position.z = vib;
    } else if (activeTool === 'tag') {
      tag.card.position.z = 1.25 + gentlePulse * 0.45;
    }
  }

  function dispose() {
    tag.texture?.dispose();
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) m?.dispose();
      } else if (obj.material) {
        obj.material.dispose();
      }
    });
  }

  return {
    group: root,
    setTool,
    setAmplitudeMa,
    setNextTagNumber,
    setPose,
    setVisible,
    setActive,
    update,
    dispose,
    getTool: () => activeTool,
    getAmplitudeMa: () => amplitudeMa,
  };
}
