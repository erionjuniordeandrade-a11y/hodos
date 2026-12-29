// Reference atlas in its original coordinates. Color only the geometric overlap.
import * as THREE from '../vendor/three.module.js';
import { decodeAtlasBundle } from '../atlas_data.js';
import { litStreamlineGeometry, litStreamlineIndex } from '../lit_streamlines.js';
import { vec3FromAny } from '../sim/sim_viewport_cortex.js';

const COLOR_BUNDLE = 0x38e8ff;
const COLOR_MOTOR = 0xffd166;
const COLOR_OVERLAP = 0xf0414f;
const MAX_STREAMLINES = 110;

export const toVec = (input, fallback = [0, 0, 0]) => vec3FromAny(input, fallback);
const isMotor = (id) => String(id).startsWith('CST') || String(id).startsWith('PLIC');

function segmentDistSq(p, a, b) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const len2 = abx * abx + aby * aby + abz * abz;
  let t = len2 > 1e-9 ? ((p.x - a[0]) * abx + (p.y - a[1]) * aby + (p.z - a[2]) * abz) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = a[0] + abx * t - p.x;
  const dy = a[1] + aby * t - p.y;
  const dz = a[2] + abz * t - p.z;
  return dx * dx + dy * dy + dz * dz;
}

export function createPuzzleTractLayer({ atlasGroup }) {
  const meta = new Map();
  const geoms = new Map(); // id -> { geometry, segments }
  const bundles = new Map();
  let binBuffer = null;
  let intersections = [];


  function setCatalog(json, buffer) {
    binBuffer = buffer;
    meta.clear();
    for (const bundle of json?.bundles || []) meta.set(bundle.id, bundle);
  }

  function build(id) {
    const bundle = meta.get(id);
    if (!bundle || geoms.has(id) || !binBuffer) return;
    const raw = decodeAtlasBundle(bundle, binBuffer);
    if (!raw.length) return;
    const step = Math.max(1, Math.floor(raw.length / MAX_STREAMLINES));
    const sampled = [];
    for (let i = 0; i < raw.length && sampled.length < MAX_STREAMLINES; i += step) sampled.push(raw[i]);
    const opts = { k: 1, sides: 6, radius: 0.16 };
    const { position, normal, P } = litStreamlineGeometry(sampled, opts);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true));
    geometry.setIndex(new THREE.BufferAttribute(litStreamlineIndex(sampled.length, P, opts.sides), 1));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(position.length), 3));
    geometry.computeBoundingSphere();
    const segments = [];
    for (const line of raw) for (let i = 0; i + 1 < line.length; i++) segments.push([line[i], line[i + 1]]);
    geoms.set(id, { geometry, segments, positions: position });

    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, emissive: 0x262626, emissiveIntensity: 0.55, roughness: 0.42,
        transparent: true, opacity: 0.9, depthWrite: false,
      })
    );
    mesh.renderOrder = 6;
    mesh.raycast = () => {};
    atlasGroup.add(mesh);
    bundles.set(id, mesh);
  }

  function sync(ids) {
    for (const id of ids) build(id);
    for (const [id, mesh] of bundles) {
      const visible = ids.has(id);
      mesh.visible = visible;
    }
  }

  function minDistance(id, center) {
    const entry = geoms.get(id);
    if (!entry) return Infinity;
    const probe = center;
    let best = Infinity;
    for (const [a, b] of entry.segments) {
      const d2 = segmentDistSq(probe, a, b);
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }

  function paintVertices(id, center, radius) {
    const { geometry, positions } = geoms.get(id);
    const colors = geometry.attributes.color.array;
    const base = new THREE.Color(isMotor(id) ? COLOR_MOTOR : COLOR_BUNDLE);
    const hot = new THREE.Color(COLOR_OVERLAP);
    const cx = center.x;
    const cy = center.y;
    const cz = center.z;
    const r2 = radius * radius;
    for (let i = 0; i < positions.length; i += 3) {
      const dx = positions[i] - cx;
      const dy = positions[i + 1] - cy;
      const dz = positions[i + 2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const c = d2 <= r2 ? hot : base;
      colors[i] = c.r;
      colors[i + 1] = c.g;
      colors[i + 2] = c.b;
    }
    geometry.attributes.color.needsUpdate = true;
  }

  function refreshStyles(center, radius) {
    intersections = [];
    for (const [id, mesh] of bundles) {
      if (!mesh.visible) continue;
      const inside = minDistance(id, center) <= radius;
      paintVertices(id, center, radius);
      mesh.material.opacity = inside ? 0.96 : 0.9;
      mesh.renderOrder = inside ? 8 : 6;
      if (inside) intersections.push({ tractId: id });
    }
    return intersections;
  }

  function dispose() {
    for (const mesh of bundles.values()) {
      mesh.parent?.remove(mesh);
      mesh.material.dispose();
    }
    bundles.clear();
    for (const entry of geoms.values()) entry.geometry.dispose();
    geoms.clear();
  }

  return {
    setCatalog,
    sync,
    refreshStyles,
    dispose,
    getVisibleIds: () => [...bundles.keys()].filter((id) => bundles.get(id).visible),
    getIntersections: () => intersections.map((t) => ({ ...t })),
    has: (id) => geoms.has(id),
  };
}
