// Render layers for the HCP homepage atlas. All geometry and peel thresholds are in MNI mm.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {decodeAtlasBundle} from './atlas_data.js';
import {addPeel, createPeelUniforms, peelRange, peelThreshold, PEEL_DIR, PEEL_AMP} from './cortex_peel.js';
import {litStreamlineGeometry, litStreamlineIndex} from './lit_streamlines.js';
import {HERO_TRACT_IDS, HERO_TRACT_INFO} from './hero_map_probe.js';

export function lightHeroStudio(scene, renderer) {
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.localClippingEnabled = true;
  const sky = new THREE.HemisphereLight(0xf1e9e5, 0x787583, 0.9);
  sky.position.set(0, 0, 1);
  const key = new THREE.DirectionalLight(0xffeee1, 2.25);
  key.position.set(-190, 100, 250);
  key.target.position.set(0, -18, 4);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {left: -118, right: 118, top: 118, bottom: -118, near: 180, far: 480});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.18;
  key.shadow.radius = 1.6;
  const rim = new THREE.DirectionalLight(0xc8dcff, 1.45);
  rim.position.set(120, -180, 100);
  const fill = new THREE.DirectionalLight(0xe6ced0, 0.52);
  fill.position.set(-100, -70, -120);
  scene.add(sky, key, key.target, rim, fill);
  return key.shadow;
}

// The context GLB includes disconnected cortical remnants. Keep the connected
// component containing its inferior pole, using the original triangle coordinates.
function keepInferiorComponent(geometry) {
  const index = geometry.index.array;
  const position = geometry.attributes.position;
  const parent = Uint32Array.from({length: position.count}, (_, i) => i);
  function root(i) {
    while (i !== parent[i]) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i]);
    parent[root(index[i + 1])] = a;
    parent[root(index[i + 2])] = a;
  }
  let pole = 0;
  for (let i = 1; i < position.count; i++) {
    if (position.getZ(i) < position.getZ(pole)) pole = i;
  }
  const component = root(pole);
  geometry.setIndex(new THREE.BufferAttribute(index.filter(i => root(i) === component), 1));
}

export async function loadInferiorContext(root) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {scene} = await loader.loadAsync(new URL('inferior-context.glb', root).href);
  const mesh = scene.getObjectByProperty('isMesh', true);
  // Keep the GLB's quantized position transform and the atlas's inferior clipping plane.
  if (mesh.geometry.index) keepInferiorComponent(mesh.geometry);
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundsTree();
  mesh.material.dispose();
  mesh.material = new THREE.MeshStandardMaterial({
    color: 0x766e73, roughness: 0.91, side: THREE.DoubleSide,
    clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)],
  });
  mesh.receiveShadow = true;
  return {
    scene,
    occludes(hit, raycaster) {
      if (!hit) return false;
      raycaster.firstHitOnly = false;
      return raycaster.intersectObject(mesh, false).some(context =>
        context.distance < hit.distance && mesh.material.clippingPlanes[0].distanceToPoint(context.point) >= 0);
    },
    dispose() {
      mesh.geometry.disposeBoundsTree();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}

function bakeSulcalColors(geometry) {
  const sulcus = geometry.getAttribute('aSulcus');
  const colors = new Float32Array(sulcus.count * 3);
  const crown = new THREE.Color(0xcfc4be);
  const fundus = new THREE.Color(0x4c4244);
  const color = new THREE.Color();
  for (let i = 0; i < sulcus.count; i++) {
    const depth = THREE.MathUtils.smoothstep(sulcus.getX(i), 0.24, 0.72);
    color.lerpColors(crown, fundus, depth).toArray(colors, 3 * i);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export function createHeroCortex(brain, geometries) {
  const uniforms = createPeelUniforms();
  const range = peelRange(geometries.map(g => g.attributes.position.array));
  const surface = addPeel(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.84, metalness: 0, side: THREE.DoubleSide, depthWrite: true,
  }), uniforms, 'hero-cortex');
  const depth = addPeel(new THREE.MeshDepthMaterial({
    side: THREE.DoubleSide, depthPacking: THREE.RGBADepthPacking,
  }), uniforms, 'hero-depth');
  const veil = new THREE.MeshStandardMaterial({
    vertexColors: true, color: 0xe8d6cc, roughness: 0.86, transparent: true, opacity: 0,
    depthWrite: false, depthFunc: THREE.LessDepth,
  });
  const ghosts = new THREE.Group();
  brain.add(ghosts);
  const shells = geometries.map(geometry => {
    bakeSulcalColors(geometry);
    const shell = new THREE.Mesh(geometry, surface);
    shell.customDepthMaterial = depth;
    shell.castShadow = shell.receiveShadow = true;
    brain.add(shell);
    const ghost = new THREE.Mesh(geometry, veil);
    ghost.renderOrder = 2;
    ghost.raycast = () => {};
    ghosts.add(ghost);
    return shell;
  });

  // In the noisy edge band the ray can cross several folds. Sample the same depth shader
  // at the pointer pixel so colour, shadow and picking agree even inside the dither.
  const pickScene = new THREE.Scene();
  pickScene.background = new THREE.Color(0xffffff);
  for (const geometry of geometries) pickScene.add(new THREE.Mesh(geometry, depth));
  const direction = new THREE.Vector3(...PEEL_DIR);
  // Sampled group tracts can extend outside the pial mesh. Sweep their reveal
  // with the opening so those endpoints never appear through the closed cortex.
  const tractPlane = new THREE.Plane(direction);
  const pixel = new Uint8Array(4);
  let target;
  function visibleHit(hits, tract, peel, renderer, camera, x, y) {
    if (!peel) return hits[0];
    if (peel === 1) return null;
    for (const hit of hits) {
      if (tract && tract.distance < hit.distance) return null;
      const offset = hit.point.dot(direction) - uniforms.uPeelThr.value;
      if (offset < -PEEL_AMP - 1.2) return hit;
      if (offset > PEEL_AMP + 1.2) continue;
      const {width, height} = renderer.domElement;
      target ??= new THREE.WebGLRenderTarget(width, height);
      target.setSize(width, height);
      target.scissor.set(x, y, 1, 1);
      target.scissorTest = true;
      renderer.setRenderTarget(target);
      renderer.render(pickScene, camera);
      renderer.readRenderTargetPixels(target, x, y, 1, 1, pixel);
      renderer.setRenderTarget(null);
      if (pixel.every(v => v === 255)) return null;
      const z = pixel[0]/256 + pixel[1]/65536 + pixel[2]/16777216 + pixel[3]/(255*16777216);
      const point = new THREE.Vector3((x + 0.5)/width*2 - 1, (y + 0.5)/height*2 - 1, z*2 - 1).unproject(camera);
      return hits.reduce((a, b) => a.point.distanceToSquared(point) < b.point.distanceToSquared(point) ? a : b);
    }
    return null;
  }
  return {
    shells, visibleHit, tractPlane,
    setPeel(peel) {
      uniforms.uPeelThr.value = peelThreshold(peel * 100, range);
      tractPlane.constant = -uniforms.uPeelThr.value + 2 * PEEL_AMP * peel;
      uniforms.uPeelActive.value = peel > 0 && peel < 1 ? 1 : 0;
      for (const shell of shells) shell.visible = peel < 1;
      veil.opacity = 0.11 * THREE.MathUtils.smoothstep(peel, 0, 1);
      ghosts.visible = veil.opacity > 0;
    },
    dispose() {
      for (const geometry of geometries) { geometry.disposeBoundsTree(); geometry.dispose(); }
      surface.dispose();
      depth.dispose();
      veil.dispose();
      target?.dispose();
    },
  };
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

export function buildHeroTractMeshes(tractsJson, tractsBin, tractGroup, tractPlane) {
  const meshes = new Map();
  const indexCache = new Map();
  for (const id of HERO_TRACT_IDS) {
    const meta = tractsJson.bundles.find(b => b.id === id);
    if (!meta) continue;
    const all = decodeAtlasBundle(meta, tractsBin);
    const step = Math.max(1, Math.floor(all.length / 90));
    const lines = all.filter((_, i) => i % step === 0).slice(0, 90);
    const {position, normal, color, P} = litStreamlineGeometry(lines, {k: 2, sides: 6, radius: 0.42});
    const key = `${lines.length}:${P}`;
    if (!indexCache.has(key)) indexCache.set(key, new THREE.BufferAttribute(litStreamlineIndex(lines.length, P, 6), 1));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3, true));
    geo.setIndex(indexCache.get(key));
    geo.computeBoundingSphere();
    // A direct BVH would reorder the triangle index shared with other bundles.
    geo.computeBoundsTree({indirect: true});
    const pigment = new THREE.Color(HERO_TRACT_INFO[id].colorHex);
    const material = new THREE.MeshPhysicalMaterial({
      clippingPlanes: [tractPlane], clipShadows: true,
      vertexColors: true, roughness: 0.36, metalness: 0, clearcoat: 0.25,
      clearcoatRoughness: 0.4, specularIntensity: 0.85, emissive: pigment, emissiveIntensity: 0,
    });
    material.color.lerp(pigment, 0.28);
    const mesh = new THREE.Mesh(geo, material);
    mesh.userData.tractId = id;
    mesh.castShadow = mesh.receiveShadow = true;
    tractGroup.add(mesh);
    meshes.set(id, {mesh, material, pigment});
  }
  return meshes;
}

export function styleHeroTracts(meshes, selected) {
  for (const [id, {material, pigment}] of meshes) {
    const active = id === selected;
    if (material.vertexColors !== !selected) {
      material.vertexColors = !selected;
      material.needsUpdate = true;
    }
    material.color.setHex(selected ? 0x58525b : 0xffffff);
    if (!selected || active) material.color.lerp(pigment, active ? 1 : 0.28);
    material.emissiveIntensity = active ? 0.12 : 0;
  }
}
