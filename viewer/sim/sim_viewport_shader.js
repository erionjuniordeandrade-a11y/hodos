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
    uCavityCenter: { value: new THREE.Vector3(-38, 0, 8) },
    uCavityOpenRadius: { value: 0.0 },
    uResectionFraction: { value: 0.0 },
    uPulseOffset: { value: 0.0 },
    uXrayMix: { value: 0.0 },
    uDebriefReveal: { value: 0.0 },
    uTime: { value: 0.0 },
    uFeedbackMode: { value: 0.0 },
    uFeedbackPoint: { value: new THREE.Vector3(-42, 0, 12) },
    uIrrigationMix: { value: 0.0 },
    uIrrigationPoint: { value: new THREE.Vector3(-42, 0, 12) },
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
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSulcus = aSulcus;
        vec4 simWorldPre = modelMatrix * vec4(transformed, 1.0);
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
          if (uDebriefReveal > 0.5 && simInWindow > 0.35) discard;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float sulc = clamp(vSulcus, 0.0, 1.0);
          // 3D world-space multi-scale parenchymal micro-texture (zero UV stretching)
          float microCoarse = simNoise3(vWorldPos * 0.36);
          float microFine = simNoise3(vWorldPos * 1.15);
          float microMix = (microCoarse - 0.5) * 0.045 + (microFine - 0.5) * 0.028;

          vec3 gyrusCol = vec3(0.68, 0.41, 0.38) + microMix;
          vec3 sulcusCol = vec3(0.24, 0.075, 0.09);
          vec3 pialCol = mix(gyrusCol, sulcusCol, smoothstep(0.24, 0.86, sulc));

          // Subtle diffuse WHO Grade 2 LGG gyral pallor & subpial edema halo over tumor zone
          vec3 relTum = vWorldPos - uTumorCenter;
          float tumAlong = dot(relTum, uCranioNormal);
          float tumRadial = length(relTum - uCranioNormal * tumAlong);
          float tumEdema = (1.0 - smoothstep(uTumorRadius * 0.35, uTumorRadius * 1.48, tumRadial)) * smoothstep(-16.0, 2.0, tumAlong);
          vec3 edemaCol = vec3(0.64, 0.53, 0.49) + microMix * 0.8;
          pialCol = mix(pialCol, edemaCol, tumEdema * 0.48);

          // Procedural pial arterial (crimson) & cortical venous (deep violet) overlay, softened over edematous glioma
          float artery = simVesselRidge(vWorldPos * 1.05 + vec3(1.4, 2.7, 0.9));
          float vein = simVesselRidge(vWorldPos * 0.72 + vec3(19.3, -7.2, 4.4));
          float sulcalWeight = (0.46 + 0.70 * smoothstep(0.28, 0.82, sulc)) * (1.0 - tumEdema * 0.35);
          pialCol = mix(pialCol, vec3(0.58, 0.045, 0.055), clamp(artery * sulcalWeight * 0.85, 0.0, 0.85));
          pialCol = mix(pialCol, vec3(0.12, 0.05, 0.19), clamp(vein * (0.35 + 0.72 * smoothstep(0.4, 0.9, sulc)) * 0.68, 0.0, 0.68));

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

          float weave = (simNoise3(vWorldPos * 1.9) - 0.5) * 0.018;
          vec3 drapeCol = mix(vec3(0.032, 0.068, 0.105), vec3(0.052, 0.102, 0.148), 1.0 - sulc * 0.55) + weave;

          float rimBand = smoothstep(uCranioRadius - 2.6, uCranioRadius - 0.5, simRadialC)
                        * (1.0 - smoothstep(uCranioRadius - 0.1, uCranioRadius + 2.2, simRadialC))
                        * simFront * uIsActiveHemi;
          vec3 rimCol = vec3(0.56, 0.64, 0.72);
          vec3 ghostCol = mix(vec3(0.26, 0.32, 0.39), vec3(0.13, 0.17, 0.22), sulc);

          vec3 baseCol = mix(drapeCol, pialCol, simInWindow);
          baseCol = mix(baseCol, rimCol, rimBand * 0.72);
          baseCol = mix(baseCol, ghostCol, uDebriefReveal);
          diffuseColor.rgb = baseCol;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          // Unified satin-matte microscope lighting across living pia, diffuse glioma pallor, and cavity rim
          float pialRough = mix(0.58, 0.74, 1.0 - smoothstep(0.25, 0.8, vSulcus));
          pialRough = mix(pialRough, 0.86, tumEdema * 0.75);
          roughnessFactor = mix(0.92, pialRough, simInWindow);
          roughnessFactor = mix(roughnessFactor, 0.72, uDebriefReveal);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (simInWindow > 0.15 && uDebriefReveal < 0.5 && uTumorRadius > 1.0) {
            float navBand = exp(-pow((tumRadial - uTumorRadius * 0.98) / 0.85, 2.0)) * smoothstep(-10.0, 2.0, tumAlong);
            totalEmissiveRadiance += vec3(0.95, 0.78, 0.42) * navBand * 0.22 * simInWindow;
          }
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
