// Puzzle viewport props: recessed matte resection cavity, pulsing probe marker, sterile tag sprites.
import * as THREE from '../vendor/three.module.js';
import { clamp } from '../sim/sim_viewport_cortex.js';
import { toVec } from './drills_viewport_tracts.js';

function makeTagSprite(label) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(6, 6, 52, 52);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 52, 52);
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 34px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(label).slice(0, 2), 32, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(4.6, 4.6, 1);
  sprite.renderOrder = 22;
  return sprite;
}

/** Lower hemisphere bowl (pole toward -normal) with wall-to-floor hemostatic tones. */
export function createCavityMesh() {
  const geo = new THREE.SphereGeometry(1, 48, 28, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const wall = new THREE.Color(0x8b5a52);
  const floor = new THREE.Color(0x5c2d2e);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(wall).lerp(floor, clamp(-pos.getY(i), 0, 1));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0, side: THREE.DoubleSide,
    })
  );
  mesh.name = 'drills-resection-cavity';
  mesh.raycast = () => {};
  mesh.renderOrder = 1;
  return mesh;
}

/** Glowing core + ring + pin; the caller pulses `ring.scale` and `material.opacity`. */
export function createProbeMarker() {
  const material = new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.95, depthTest: false });
  const core = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 14), material);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.32, 10, 48), material);
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 12, 8), material);
  const group = new THREE.Group();
  for (const part of [core, ring, pin]) {
    part.renderOrder = 21;
    part.raycast = () => {};
    group.add(part);
  }
  pin.position.set(0, 7, 0);
  ring.rotation.set(Math.PI / 2, 0, 0);
  group.visible = false;
  return {
    group,
    ring,
    material,
    place(point3, normal) {
      group.position.copy(toVec(point3));
      group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    },
    dispose() {
      for (const part of [core, ring, pin]) part.geometry.dispose();
      material.dispose();
    },
  };
}

export function clearTags(tagGroup) {
  for (const child of [...tagGroup.children]) {
    tagGroup.remove(child);
    child.material.map?.dispose();
    child.material.dispose();
  }
}

/** Numbered sterile paper tags; tags without coordinates are spaced around the cavity rim. */
export function syncTagSprites(tagGroup, tags, cavityCenter, cavityRadius, normal) {
  clearTags(tagGroup);
  const center = toVec(cavityCenter);
  const side = new THREE.Vector3().crossVectors(normal, new THREE.Vector3(0, 0, 1));
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  const up = new THREE.Vector3().crossVectors(side, normal).normalize();
  (tags || []).forEach((tag, index) => {
    const raw = tag?.point3 ?? tag?.point ?? tag?.position ?? (tag && 'x' in tag ? [tag.x, tag.y, tag.z] : null);
    const angle = 0.9 + index * 2.1;
    const fallback = center.clone()
      .addScaledVector(side, Math.cos(angle) * (cavityRadius + 5))
      .addScaledVector(up, Math.sin(angle) * (cavityRadius + 5))
      .addScaledVector(normal, 3);
    const sprite = makeTagSprite(tag?.number ?? tag?.id ?? index + 1);
    sprite.position.copy(raw ? toVec(raw) : fallback);
    sprite.userData.label = tag?.label ?? '';
    tagGroup.add(sprite);
  });
}
