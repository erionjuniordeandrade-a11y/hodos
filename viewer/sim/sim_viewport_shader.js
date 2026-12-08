// Custom Three.js MeshStandardMaterial pial cortex shader: sulcal shading, pial vessels,
// sterile surgical blue-slate drape, corticotomy shadow rim, 1.1 Hz pulsation, and stim/AD/seizure/irrigation VFX.
import * as THREE from '../vendor/three.module.js';

export function createCortexUniforms() {
  return {
    uCranioCenter: { value: new THREE.Vector3(-42, 0, 12) },
    uCranioNormal: { value: new THREE.Vector3(-0.94, 0.05, 0.34).normalize() },
    uCranioRadius: { value: 34.0 },
    uTumorCenter: { value: new THREE.Vector3(-38, 0, 8) },
    uTumorRadius: { value: 12.0 },
    uResectionFraction: { value: 0.0 },
    uCavityCenter: { value: new THREE.Vector3(-38, 0, 8) },
    uCavityOpenRadius: { value: 0.0 },
    uPulseOffset: { value: 0.0 },
    uXrayMix: { value: 0.0 },
    uDebriefReveal: { value: 0.0 },
    uTime: { value: 0.0 },
    uFeedbackMode: { value: 0.0 },
    uFeedbackPoint: { value: new THREE.Vector3(-42, 0, 12) },
    uIrrigationMix: { value: 0.0 },
    uIrrigationPoint: { value: new THREE.Vector3(-42, 0, 12) },
    uTutorialHintMix: { value: 0.0 },
    uTutorialHintPoint: { value: new THREE.Vector3(-42, 0, 12) },
  };
}

const CORTEX_NOISE_GLSL = /* glsl */ `
float simHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float simNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = simHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = simHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = simHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = simHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = simHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = simHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = simHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = simHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}
float simVesselRidge(vec3 p) {
  vec3 warp = vec3(
    simNoise3(p * 0.11 + vec3(4.1, 1.7, 9.2)),
    simNoise3(p * 0.11 + vec3(8.3, 6.4, 2.5)),
    simNoise3(p * 0.11 + vec3(2.9, 9.1, 5.8))
  ) * 3.8;
  float n1 = abs(simNoise3((p + warp) * 0.145) * 2.0 - 1.0);
  float r1 = pow(clamp(1.0 - n1, 0.0, 1.0), 8.5);
  float n2 = abs(simNoise3((p - warp * 0.65) * 0.29 + vec3(13.0)) * 2.0 - 1.0);
  float r2 = pow(clamp(1.0 - n2, 0.0, 1.0), 10.0) * 0.65;
  return clamp(r1 + r2, 0.0, 1.0);
}
`;

export function createCortexMaterial(sharedUniforms, { isActiveHemisphere = true } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.64,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const localUniforms = {
    uIsActiveHemi: { value: isActiveHemisphere ? 1.0 : 0.0 },
  };
  mat.userData.localUniforms = localUniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, localUniforms);

    shader.vertexShader =
      `attribute float aSulcus;
      varying float vSulcus;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      uniform float uIsActiveHemi;
      uniform vec3 uCranioCenter;
      uniform vec3 uCranioNormal;
      uniform float uCranioRadius;
      uniform float uPulseOffset;
      uniform vec3 uTumorCenter;
      uniform float uTumorRadius;
      uniform float uResectionFraction;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSulcus = aSulcus;
        vec4 simWorldPre = modelMatrix * vec4(transformed, 1.0);
        vec3 simTumorRel = simWorldPre.xyz - uTumorCenter;
        float simTumorAlong = dot(simTumorRel, uCranioNormal);
        float simTumorRadial = length(simTumorRel - uCranioNormal * simTumorAlong);
        float simTumorGrowth = (1.0 - smoothstep(uTumorRadius * 0.24, uTumorRadius * 1.38, simTumorRadial))
          * smoothstep(-14.0, -1.0, simTumorAlong) * uIsActiveHemi;
        transformed += uCranioNormal * (simTumorGrowth * (1.0 - uResectionFraction) * 0.8);
        if (uIsActiveHemi > 0.5 && abs(uPulseOffset) > 0.0001) {
          vec3 pRel = simWorldPre.xyz - uCranioCenter;
          float pAlong = dot(pRel, uCranioNormal);
          float pRad = length(pRel - uCranioNormal * pAlong);
          float pMask = (1.0 - smoothstep(uCranioRadius * 0.65, uCranioRadius, pRad)) * smoothstep(-32.0, -10.0, pAlong);
          transformed += uCranioNormal * (uPulseOffset * pMask);
        }
        vec4 simWorldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = simWorldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader =
      `varying float vSulcus;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      uniform float uIsActiveHemi;
      uniform vec3 uCranioCenter;
      uniform vec3 uCranioNormal;
      uniform float uCranioRadius;
      uniform vec3 uTumorCenter;
      uniform float uTumorRadius;
      uniform vec3 uCavityCenter;
      uniform float uCavityOpenRadius;
      uniform float uResectionFraction;
      uniform float uXrayMix;
      uniform float uDebriefReveal;
      uniform float uTime;
      uniform float uFeedbackMode;
      uniform vec3 uFeedbackPoint;
      uniform float uIrrigationMix;
      uniform vec3 uIrrigationPoint;
      uniform float uTutorialHintMix;
      uniform vec3 uTutorialHintPoint;
      ${CORTEX_NOISE_GLSL}
      ` +
      shader.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
          vec3 simRelC = vWorldPos - uCranioCenter;
          float simAlongN = dot(simRelC, uCranioNormal);
          vec3 simTanC = simRelC - uCranioNormal * simAlongN;
          float simRadialC = length(simTanC);
          float simFront = smoothstep(-38.0, -14.0, simAlongN);
          float simInWindow = (1.0 - smoothstep(uCranioRadius - 2.0, uCranioRadius + 1.4, simRadialC)) * simFront * uIsActiveHemi;

          if (uIsActiveHemi > 0.5 && uCavityOpenRadius > 0.5 && uDebriefReveal < 0.5) {
            vec3 simRelCav = vWorldPos - uCavityCenter;
            float cavAlong = dot(simRelCav, uCranioNormal);
            float cavRadial = length(simRelCav - uCranioNormal * cavAlong);
            float edgeWarp = (simNoise3(vWorldPos * 0.22) - 0.5) * 1.8;
            if (cavAlong > -5.5 && cavRadial + edgeWarp < uCavityOpenRadius) discard;
          }
          `
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float sulc = clamp(vSulcus, 0.0, 1.0);
          // 3D world-space multi-scale parenchymal micro-texture (zero UV stretching)
          float microCoarse = simNoise3(vWorldPos * 0.36);
          float microFine = simNoise3(vWorldPos * 1.15);
          float microMix = (microCoarse - 0.5) * 0.045 + (microFine - 0.5) * 0.028;

          vec3 gyrusCol = vec3(0.54, 0.43, 0.43) + microMix;
          vec3 sulcusCol = vec3(0.20, 0.12, 0.14);
          vec3 pialCol = mix(gyrusCol, sulcusCol, smoothstep(0.24, 0.86, sulc));

          // Low-contrast subpial LGG pallor with an organically softened 3D margin.
          vec3 relTum = vWorldPos - uTumorCenter;
          float tumAlong = dot(relTum, uCranioNormal);
          float tumRadial = length(relTum - uCranioNormal * tumAlong);
          float tumWarp = (simNoise3(vWorldPos * 0.12 + vec3(2.6, 7.1, 4.3)) - 0.5) * 2.4;
          float tumEdge = tumRadial + tumWarp;
          float tumEdema = (1.0 - smoothstep(uTumorRadius * 0.22, uTumorRadius * 1.18, tumEdge))
            * smoothstep(-16.0, 2.0, tumAlong) * uIsActiveHemi;
          float tumOpal = simNoise3(vWorldPos * 0.21 + vec3(1.8, 6.2, 3.4));
          vec3 edemaCol = mix(vec3(0.55, 0.48, 0.46), vec3(0.64, 0.58, 0.56), tumOpal * 0.3) + microMix * 0.35;
          pialCol = mix(pialCol, edemaCol, tumEdema * 0.34);

          // Procedural pial arterial (crimson) & cortical venous (deep violet) overlay, softened over edematous glioma
          float artery = simVesselRidge(vWorldPos * 1.05 + vec3(1.4, 2.7, 0.9));
          float vein = simVesselRidge(vWorldPos * 0.72 + vec3(19.3, -7.2, 4.4));
          float sulcalWeight = (0.46 + 0.70 * smoothstep(0.28, 0.82, sulc)) * (1.0 - tumEdema * 0.35);
          pialCol = mix(pialCol, vec3(0.40, 0.08, 0.10), clamp(artery * sulcalWeight * 0.45, 0.0, 0.45));
          pialCol = mix(pialCol, vec3(0.12, 0.08, 0.16), clamp(vein * (0.30 + 0.58 * smoothstep(0.4, 0.9, sulc)) * 0.48, 0.0, 0.48));

          // Matte hemostatic lip & sunken parenchymal ambient occlusion shadow rim around corticotomy
          if (uCavityOpenRadius > 0.5 && uDebriefReveal < 0.5) {
            vec3 relCavCol = vWorldPos - uCavityCenter;
            float cavAlongCol = dot(relCavCol, uCranioNormal);
            float cavRadCol = length(relCavCol - uCranioNormal * cavAlongCol);
            float cavEdge = (1.0 - smoothstep(uCavityOpenRadius, uCavityOpenRadius + 3.4, cavRadCol)) * smoothstep(-9.0, 0.5, cavAlongCol);
            float shadowRim = (1.0 - smoothstep(uCavityOpenRadius, uCavityOpenRadius + 5.8, cavRadCol)) * smoothstep(-10.0, 1.0, cavAlongCol);
            vec3 rimTone = mix(vec3(0.58, 0.45, 0.42), vec3(0.24, 0.10, 0.095), clamp(0.25 + uResectionFraction * 0.75, 0.0, 1.0));
            pialCol = mix(pialCol, rimTone, cavEdge * (0.38 + 0.48 * uResectionFraction));
            pialCol *= (1.0 - shadowRim * (0.10 + 0.30 * uResectionFraction));
          }

          float rimBand = smoothstep(uCranioRadius - 2.6, uCranioRadius - 0.5, simRadialC)
                        * (1.0 - smoothstep(uCranioRadius - 0.1, uCranioRadius + 2.2, simRadialC))
                        * simFront * uIsActiveHemi;
          vec3 rimCol = vec3(0.34, 0.43, 0.50);

          float glassRim = pow(1.0 - abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPos))), 2.5);
          vec3 glassInterior = vec3(0.009, 0.017, 0.026);
          vec3 glassEdge = vec3(0.50, 0.73, 0.80);
          vec3 shellCol = mix(glassInterior, glassEdge, glassRim * 0.92);
          vec3 baseCol = mix(pialCol, rimCol, rimBand * 0.18);
          baseCol = mix(baseCol, shellCol, uDebriefReveal);
          baseCol = mix(baseCol, mix(baseCol, shellCol, 0.66), uXrayMix * 0.74);
          diffuseColor.rgb = baseCol;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          // A thin arachnoid film catches the microscope light over the sulci.
          float moistFilm = smoothstep(0.25, 0.82, microCoarse);
          float pialRough = mix(0.56, 0.31 + moistFilm * 0.15, mix(0.35, 0.9, sulc));
          pialRough = mix(pialRough, 0.86, tumEdema * 0.75);
          roughnessFactor = mix(0.92, pialRough, simInWindow);
          roughnessFactor = mix(roughnessFactor, 0.72, uDebriefReveal);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (uFeedbackMode > 0.5 && uFeedbackMode < 1.5 && simInWindow > 0.05) {
            float d = distance(vWorldPos, uFeedbackPoint);
            float wave = fract(uTime * 1.9);
            float ring = exp(-pow((d - (2.0 + wave * 9.5)) / 1.15, 2.0)) * (1.0 - wave);
            float core = exp(-pow(d / 4.2, 2.0)) * (0.45 + 0.35 * sin(uTime * 14.0));
            totalEmissiveRadiance += vec3(0.12, 0.82, 1.0) * (ring * 0.95 + core * 0.55) * simInWindow;
          }
          if (uFeedbackMode > 1.5 && uFeedbackMode < 2.5 && simInWindow > 0.05) {
            float d = distance(vWorldPos, uFeedbackPoint);
            float pulse = 0.5 + 0.5 * sin(uTime * 18.0 - d * 0.42);
            totalEmissiveRadiance += vec3(1.0, 0.62, 0.05) * (0.22 + 0.62 * pulse) * exp(-d * 0.045) * simInWindow;
          }
          if (uFeedbackMode > 2.5 && uFeedbackMode < 3.5 && simInWindow > 0.05) {
            float d = distance(vWorldPos, uFeedbackPoint);
            float ripple = 0.5 + 0.5 * sin(uTime * 28.0 - d * 0.62);
            totalEmissiveRadiance += vec3(1.0, 0.12, 0.16) * (0.28 + 0.72 * ripple) * simInWindow;
          }
          if (uTutorialHintMix > 0.5 && simInWindow > 0.05) {
            float hintDistance = distance(vWorldPos, uTutorialHintPoint);
            float hintPulse = 0.5 + 0.5 * sin(uTime * 2.6);
            float hintRing = exp(-pow((hintDistance - 5.0 - hintPulse * 0.8) / 0.65, 2.0));
            totalEmissiveRadiance += vec3(0.19, 0.62, 0.75) * hintRing * 0.42 * simInWindow;
          }
          if (uDebriefReveal > 0.5 || uXrayMix > 0.1) {
            float rim = pow(1.0 - abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPos))), 2.5);
            float shell = uDebriefReveal > 0.5 ? 0.74 : 0.42;
            totalEmissiveRadiance += vec3(0.42, 0.70, 0.79) * rim * shell;
          }
          if (uIrrigationMix > 0.01 && simInWindow > 0.05) {
            float dIrr = distance(vWorldPos, uIrrigationPoint);
            float wash = exp(-pow((dIrr - (1.0 - uIrrigationMix) * 32.0) / 8.0, 2.0));
            float shimmer = 0.5 + 0.5 * sin(vWorldPos.x * 0.4 + vWorldPos.y * 0.4 + uTime * 10.0);
            totalEmissiveRadiance += vec3(0.28, 0.92, 1.0) * uIrrigationMix * (0.35 + 0.65 * wash) * (0.65 + 0.35 * shimmer) * simInWindow;
          }`
        );
  };

  mat.customProgramCacheKey = () => 'hodos-sim-cortex-v3';
  return mat;
}

export function createCavityTissueMaterial({ uResectionFraction }) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.42,
    clearcoat: 0.3,
    clearcoatRoughness: 0.25,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uResectionFraction = uResectionFraction;
    shader.vertexShader = `varying vec3 vCavityTissue;
` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvCavityTissue = position;'
    );
    shader.fragmentShader =
      `varying vec3 vCavityTissue;
      uniform float uResectionFraction;
      ${CORTEX_NOISE_GLSL}
      ` + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 p = vCavityTissue;
        float mottling = simNoise3(p * 0.32);
        float rim = smoothstep(-9.6, -6.3, p.z + (mottling - 0.5) * 1.7);
        float infiltrative = rim * (1.0 - smoothstep(0.60, 1.0, uResectionFraction));

        // Fibers run along the cavity tangent, with soft variation along their length.
        vec2 fiber = mat2(0.92, -0.39, 0.39, 0.92) * p.xy;
        float ripple = simNoise3(vec3(fiber.x * 0.32, fiber.y * 0.17, p.z * 0.3));
        float striation = sin(fiber.y * 7.5 + ripple * 3.8);
        float fiberMask = 1.0 - smoothstep(0.35, 1.2, fwidth(fiber.y * 7.5));
        vec3 whiteMatter = vec3(0.75, 0.68, 0.55) + (mottling - 0.5) * 0.08
          + striation * fiberMask * 0.058;
        vec3 glioma = mix(vec3(0.34, 0.31, 0.20), vec3(0.57, 0.50, 0.31), mottling);
        diffuseColor.rgb = mix(whiteMatter, glioma, infiltrative) * mix(0.83, 1.0, rim);`
      ).replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.32 + 0.11 * ripple, 0.79, infiltrative);`
      );
  };
  return mat;
}
