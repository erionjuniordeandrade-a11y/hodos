// Puzzle tract layer: ghosted group-atlas prior vs luminous patient-shifted HCP1065 bundles,
// plus live cavity-vs-tract threat evaluation for the Outcome Sculptor.
import * as THREE from '../vendor/three.module.js';
import { decodeAtlasBundle } from '../atlas_data.js';
import { litStreamlineGeometry, litStreamlineIndex } from '../lit_streamlines.js';
import { vec3FromAny } from '../sim/sim_viewport_cortex.js';

const COLOR_GHOST = 0xcfd8e3;
const COLOR_PRESERVED = 0x38e8ff;
const COLOR_MOTOR = 0xffd166;
const COLOR_THREATENED = 0xf0414f;
const COLOR_MARGIN = 0xf59e0b;
const MARGIN_MM = 3;
const MAX_STREAMLINES = 110;

export const toVec = (input, fallback = [0, 0, 0]) => vec3FromAny(input, fallback);
const isMotor = (id) => String(id).startsWith('CST') || String(id).startsWith('PLIC');

/** Accepts Map | { id: [dx,dy,dz] } | { id: { shiftMm|vectorMm|shift } } | [{ tractId, shiftMm }]. */
export function normalizeShifts(raw) {
  const out = new Map();
  if (!raw) return out;
  const put = (id, val) => {
    if (id == null || val == null) return;
    const arr = Array.isArray(val) ? val : val.shiftMm ?? val.vectorMm ?? val.shift ?? val.offsetMm;
    if (Array.isArray(arr) && arr.length >= 3) out.set(String(id), toVec(arr));
  };
  if (raw instanceof Map) {
    for (const [id, val] of raw) put(id, val);
  } else if (Array.isArray(raw)) {
    for (const item of raw) put(item?.tractId ?? item?.id, item);
  } else if (typeof raw === 'object') {
    for (const [id, val] of Object.entries(raw)) put(id, val);
  }
  return out;
}

export function threatenedIdList(raw) {
  if (!raw) return [];
  const list = raw instanceof Set || Array.isArray(raw) ? [...raw] : Object.keys(raw);
  return list.map((item) => String(item?.tractId ?? item?.id ?? item));
}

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

export function createPuzzleTractLayer({ ghostGroup, patientGroup }) {
  const meta = new Map();
  const geoms = new Map(); // id -> { geometry, segments }
  const ghosts = new Map();
  const patients = new Map();
  let binBuffer = null;
  let shifts = new Map();
  let defaultShift = new THREE.Vector3();
  let threatened = [];

  const shiftFor = (id) => shifts.get(id) ?? defaultShift;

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

    const ghost = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: COLOR_GHOST, emissive: COLOR_GHOST, emissiveIntensity: 0.04, roughness: 0.7,
        transparent: true, opacity: 0.14, depthWrite: false,
      })
    );
    ghost.renderOrder = 4;
    ghost.raycast = () => {};
    ghostGroup.add(ghost);
    ghosts.set(id, ghost);

    // Vertex colors carry the base hue; only the portion inside the cavity turns crimson/amber.
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, emissive: 0x262626, emissiveIntensity: 0.55, roughness: 0.42,
        transparent: true, opacity: 0.9, depthWrite: false,
      })
    );
    mesh.renderOrder = 6;
    mesh.raycast = () => {};
    patientGroup.add(mesh);
    patients.set(id, mesh);
  }

  /** Builds missing bundles; `visibleIds` (Set) toggles visibility; shifts position the patient meshes. */
  function sync(ids, nextShifts, nextDefault) {
    shifts = nextShifts;
    defaultShift = nextDefault;
    for (const id of ids) build(id);
    for (const [id, mesh] of patients) {
      const visible = ids.has(id);
      mesh.visible = visible;
      ghosts.get(id).visible = visible;
      mesh.position.copy(shiftFor(id));
    }
  }

  function minDistance(id, center) {
    const entry = geoms.get(id);
    if (!entry) return Infinity;
    const probe = center.clone().sub(shiftFor(id));
    let best = Infinity;
    for (const [a, b] of entry.segments) {
      const d2 = segmentDistSq(probe, a, b);
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }

  // Per-vertex coloring: crimson inside the cavity, amber within 3 mm, else the preserved hue.
  function paintVertices(id, center, radius) {
    const { geometry, positions } = geoms.get(id);
    const colors = geometry.attributes.color.array;
    const shift = shiftFor(id);
    const base = new THREE.Color(isMotor(id) ? COLOR_MOTOR : COLOR_PRESERVED);
    const hot = new THREE.Color(COLOR_THREATENED);
    const warm = new THREE.Color(COLOR_MARGIN);
    const cx = center.x - shift.x;
    const cy = center.y - shift.y;
    const cz = center.z - shift.z;
    const r2 = radius * radius;
    const m2 = (radius + MARGIN_MM) * (radius + MARGIN_MM);
    for (let i = 0; i < positions.length; i += 3) {
      const dx = positions[i] - cx;
      const dy = positions[i + 1] - cy;
      const dz = positions[i + 2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const c = d2 <= r2 ? hot : d2 <= m2 ? warm : base;
      colors[i] = c.r;
      colors[i + 1] = c.g;
      colors[i + 2] = c.b;
    }
    geometry.attributes.color.needsUpdate = true;
  }

  /** Recolors patient bundles and returns { tractId, minDistanceMm, status } threats. */
  function refreshStyles(center, radius, forced = []) {
    threatened = [];
    for (const [id, mesh] of patients) {
      const dist = minDistance(id, center);
      const isForced = forced.includes(id);
      const inside = dist <= radius || isForced;
      const margin = !inside && dist <= radius + MARGIN_MM;
      // An engine-flagged threat still shows crimson where the shifted bundle is closest.
      paintVertices(id, center, isForced ? Math.max(radius, dist + 2) : radius);
      mesh.material.opacity = inside ? 0.96 : 0.9;
      mesh.renderOrder = inside ? 8 : 6;
      if (mesh.visible && (inside || margin)) {
        threatened.push({ tractId: id, minDistanceMm: Math.round(dist * 10) / 10, status: inside ? 'transected' : 'margin' });
      }
    }
    return threatened;
  }

  function dispose() {
    for (const map of [ghosts, patients]) {
      for (const mesh of map.values()) {
        mesh.parent?.remove(mesh);
        mesh.material.dispose();
      }
      map.clear();
    }
    for (const entry of geoms.values()) entry.geometry.dispose();
    geoms.clear();
  }

  return {
    setCatalog,
    sync,
    refreshStyles,
    dispose,
    getVisibleIds: () => [...patients.keys()].filter((id) => patients.get(id).visible),
    getThreatened: () => threatened.map((t) => ({ ...t })),
    has: (id) => geoms.has(id),
  };
}
