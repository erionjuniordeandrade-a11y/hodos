// Layers for the front-page brain: Fresnel-glass cortex material, stimulation pulse, tract tubes.
import * as THREE from 'three';
import {decodeAtlasBundle} from './atlas_data.js';
import {litStreamlineGeometry, litStreamlineIndex} from './lit_streamlines.js';
import {HERO_TRACT_IDS, HERO_TRACT_INFO} from './hero_map_probe.js';

/** Opaque pial cortex that dissolves into a dark obsidian shell with a silver-cyan Fresnel rim. */
export function createGlassCortexMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide});
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPeel = uniforms.uPeel;
    shader.vertexShader = `attribute float aSulcus;\nvarying float vSulcus;\n${shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvSulcus = aSulcus;')}`;
    shader.fragmentShader = `varying float vSulcus;\nuniform float uPeel;\n${shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(vec3(0.70, 0.66, 0.64), vec3(0.29, 0.26, 0.27), smoothstep(0.30, 0.85, vSulcus));`)
      .replace('#include <opaque_fragment>', `float heroFres = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.4);
        outgoingLight = mix(outgoingLight, mix(vec3(0.012, 0.025, 0.04), vec3(0.62, 0.86, 0.95), heroFres), uPeel);
        diffuseColor.a = mix(diffuseColor.a, clamp(0.07 + 0.78 * heroFres, 0.0, 0.9), uPeel);
        #include <opaque_fragment>`)}`;
  };
  mat.customProgramCacheKey = () => 'hodos-hero-glass-v1';
  return mat;
}

/** Expanding emerald/amber ring plus glow sphere shown where a stimulation pulse lands. */
export function makePulse() {
  const group = new THREE.Group();
  group.visible = false;
  const ringMat = new THREE.MeshBasicMaterial({color: 0x34d399, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false});
  const glowMat = new THREE.MeshBasicMaterial({color: 0x34d399, transparent: true, opacity: 0, depthWrite: false, toneMapped: false});
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), ringMat);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), glowMat);
  ring.renderOrder = glow.renderOrder = 9;
  group.add(ring, glow);
  return {group, ring, glow, ringMat, glowMat, t0: -1};
}

/** One luminous tube mesh per featured bundle (<= 90 streamlines each), with a BVH for picking. */
export function buildHeroTractMeshes(tractsJson, tractsBin, tractGroup) {
  const meshes = new Map();
  const indexCache = new Map();
  for (const id of HERO_TRACT_IDS) {
    const meta = tractsJson.bundles.find((b) => b.id === id);
    if (!meta) continue;
    const all = decodeAtlasBundle(meta, tractsBin);
    const step = Math.max(1, Math.floor(all.length / 90));
    const lines = all.filter((_, i) => i % step === 0).slice(0, 90);
    const {position, P} = litStreamlineGeometry(lines, {k: 1, sides: 4, radius: 0.38});
    const key = `${lines.length}:${P}`;
    if (!indexCache.has(key)) indexCache.set(key, new THREE.BufferAttribute(litStreamlineIndex(lines.length, P, 4), 1));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setIndex(indexCache.get(key));
    geo.computeBoundingSphere();
    geo.computeBoundsTree();
    const material = new THREE.MeshBasicMaterial({color: HERO_TRACT_INFO[id].colorHex, transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false});
    const mesh = new THREE.Mesh(geo, material);
    mesh.userData.tractId = id;
    mesh.visible = false;
    mesh.renderOrder = 2;
    tractGroup.add(mesh);
    meshes.set(id, {mesh, material});
  }
  return meshes;
}
