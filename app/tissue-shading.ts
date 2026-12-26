import type {SystemId} from './anatomy';
import {
  muscleThemeDarkFactor,
  MUSCLE_FIBER_COLOR_SNIPPET,
  MUSCLE_FIBER_EMISSIVE_SNIPPET,
  MUSCLE_FIBER_FRAG_PARS,
  MUSCLE_FIBER_NORMAL_SNIPPET,
  MUSCLE_FIBER_ROUGHNESS_SNIPPET,
} from './muscle-fiber';

export const TISSUE_KIND = {
  MUSCLE: 0,
  BONE: 1,
  CARTILAGE: 2,
  TENDON_LIGAMENT: 3,
  BRAIN: 4,
  NERVE: 5,
  ARTERY: 6,
  VEIN: 7,
  CARDIAC: 8,
  VISCERA: 9,
  SENSORY: 10,
  INTEGUMENTARY: 11,
} as const;

export type TissueKindCode = (typeof TISSUE_KIND)[keyof typeof TISSUE_KIND];

const CARTILAGE_RE =
  /\b(cartilage|costal cartilage|intervertebral disc|disc|meniscus|symphysis|labrum|epiglottis|tarsal plate)\b/i;

const TENDON_LIGAMENT_RE =
  /\b(tendon|tendinous|ligament|aponeurosis|fascia|capsule|retinaculum|iliotibial tract|linea alba|raphe|membrane|sheath|conus elasticus|trochlea)\b/i;

const CARDIAC_VALVE_RE = /\b(cusp|leaflet|valve)\b/i;

const SENSORY_OSSICLE_RE = /\b(malleus|incus|stapes)\b/i;

const SENSORY_CARTILAGE_RE = /\b(auricle|cartilage|tarsal plate)\b/i;

const BRAIN_RE =
  /\b(cerebr|brain|cerebell|cortex|gyrus|sulcus|lobe of|pons|medulla oblongata|midbrain|mesencephalon|diencephalon|telencephalon|rhombencephalon|thalamus|hypothalamus|epithalamus|subthalamus|hippocampus|amygdala|corpus callosum|fornix|commissure|colliculus|ventricle|basal|putamen|caudate|globus pallidus|lentiform|internal capsule|external capsule|insula|cuneus|precuneus|uncus|peduncle|olive|pyramid|stria terminalis|septum pellucidum|pineal|geniculate|interpeduncular|chiasm)\b/i;

/**
 * Classifies an individual anatomical mesh into its biological tissue shader class.
 * Sub-classifies cartilage inside skeletal/respiratory, tendons/ligaments/valves,
 * and brain parenchyma vs peripheral nerves inside nervous.
 */
export function classifyTissueKind(partName: string, system: SystemId): TissueKindCode {
  const name = partName || '';
  if (system === 'integumentary') return TISSUE_KIND.INTEGUMENTARY;
  if (system === 'skeletal') {
    return CARTILAGE_RE.test(name) ? TISSUE_KIND.CARTILAGE : TISSUE_KIND.BONE;
  }
  if (system === 'connective') {
    if (CARTILAGE_RE.test(name)) return TISSUE_KIND.CARTILAGE;
    return TISSUE_KIND.TENDON_LIGAMENT;
  }
  if (system === 'muscular') {
    if (TENDON_LIGAMENT_RE.test(name)) return TISSUE_KIND.TENDON_LIGAMENT;
    return TISSUE_KIND.MUSCLE;
  }
  if (system === 'cardiac') {
    if (CARDIAC_VALVE_RE.test(name)) return TISSUE_KIND.TENDON_LIGAMENT;
    return TISSUE_KIND.CARDIAC;
  }
  if (system === 'nervous') {
    if (BRAIN_RE.test(name)) return TISSUE_KIND.BRAIN;
    return TISSUE_KIND.NERVE;
  }
  if (system === 'arterial') return TISSUE_KIND.ARTERY;
  if (system === 'venous') return TISSUE_KIND.VEIN;
  if (system === 'respiratory') {
    if (CARTILAGE_RE.test(name)) return TISSUE_KIND.CARTILAGE;
    return TISSUE_KIND.VISCERA;
  }
  if (system === 'sensory') {
    if (SENSORY_OSSICLE_RE.test(name)) return TISSUE_KIND.BONE;
    if (CARTILAGE_RE.test(name) || SENSORY_CARTILAGE_RE.test(name)) return TISSUE_KIND.CARTILAGE;
    if (TENDON_LIGAMENT_RE.test(name)) return TISSUE_KIND.TENDON_LIGAMENT;
    return TISSUE_KIND.SENSORY;
  }
  return TISSUE_KIND.VISCERA;
}

export function deterministicTissueSeed(seedInput: number | string | undefined): number {
  if (typeof seedInput === 'number' && Number.isFinite(seedInput)) {
    let h = (Math.floor(seedInput) + 17) | 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 0xffffffff;
  }
  if (typeof seedInput === 'string' && seedInput.length > 0) {
    let h = 2166136261;
    for (let i = 0; i < seedInput.length; i++) {
      h ^= seedInput.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 0xffffffff;
  }
  return 0.5;
}

export function tissueThemeDarkFactor(
  polarity: 'light' | 'dark',
  themeId?: string,
): number {
  return muscleThemeDarkFactor(polarity, themeId);
}

/**
 * Physiological base PBR properties for `app/scene.tsx` MeshStandardMaterial.
 */
export function getSystemBaseMaterialParams(system: SystemId): {
  metalness: number;
  roughness: number;
} {
  switch (system) {
    case 'skeletal':
      return {metalness: 0.03, roughness: 0.50};
    case 'muscular':
      return {metalness: 0.05, roughness: 0.46};
    case 'connective':
      return {metalness: 0.04, roughness: 0.36};
    case 'cardiac':
      return {metalness: 0.04, roughness: 0.33};
    case 'arterial':
      return {metalness: 0.05, roughness: 0.30};
    case 'venous':
      return {metalness: 0.05, roughness: 0.32};
    case 'nervous':
      return {metalness: 0.04, roughness: 0.36};
    case 'respiratory':
      return {metalness: 0.02, roughness: 0.42};
    case 'digestive':
      return {metalness: 0.02, roughness: 0.34};
    case 'urinary':
      return {metalness: 0.03, roughness: 0.33};
    case 'reproductive':
      return {metalness: 0.03, roughness: 0.37};
    case 'endocrine':
      return {metalness: 0.03, roughness: 0.35};
    case 'lymphatic':
      return {metalness: 0.03, roughness: 0.39};
    case 'sensory':
      return {metalness: 0.05, roughness: 0.25};
    case 'integumentary':
    default:
      return {metalness: 0.02, roughness: 0.56};
  }
}

/**
 * Subtle MeshPhysicalMaterial overrides for sub-tissue types inside DetailInspectMode.
 */
export function getInspectTissueOverrides(kind: TissueKindCode): {
  color?: string;
  roughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenColor?: string;
} {
  if (kind === TISSUE_KIND.CARTILAGE) {
    return {
      color: '#cfe3e6',
      roughness: 0.28,
      clearcoat: 0.44,
      clearcoatRoughness: 0.26,
      sheen: 0.26,
      sheenColor: '#e9f6f8',
    };
  }
  if (kind === TISSUE_KIND.TENDON_LIGAMENT) {
    return {
      color: '#ddd7c9',
      roughness: 0.32,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
      sheen: 0.52,
      sheenColor: '#f6f3ec',
    };
  }
  if (kind === TISSUE_KIND.BRAIN) {
    return {
      color: '#d8bfb2',
      roughness: 0.36,
      clearcoat: 0.38,
      clearcoatRoughness: 0.30,
      sheen: 0.24,
      sheenColor: '#eedbd2',
    };
  }
  return {};
}

export function usesFiberFrameForSystem(system: SystemId): boolean {
  return system === 'muscular' || system === 'connective';
}

export interface TissueShaderSnippets {
  needsFiberFrame: boolean;
  fragPars: string;
  colorSnippet: string;
  roughnessSnippet: string;
  normalSnippet: string;
  emissiveSnippet: string;
}

const COMMON_DERIV_PARS = `
float tsDerivNorm(vec3 n) {
#if __VERSION__ >= 300 || defined(GL_OES_standard_derivatives)
  return length(fwidth(n));
#else
  return 0.0;
#endif
}
float tsDerivPos(vec3 p) {
#if __VERSION__ >= 300 || defined(GL_OES_standard_derivatives)
  return length(fwidth(p));
#else
  return 0.0008;
#endif
}
`;

// Skeletal: Bone (kind==1) periosteal micro-grain + crevice darkening vs Cartilage (kind==2) pale seafoam-blue-white
const SKELETAL_COLOR = `
float tsNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float tsCurv = tsDerivNorm(vNormal);
float tsPx = tsDerivPos(vTissueObjPos);
float tsIsCartilage = step(1.5, vTissueKind) * step(vTissueKind, 2.5);
float tsAa = 1.0 - smoothstep(0.0016, 0.0075, tsPx);

// Periosteal micro-grain (subtle organic cortical variation)
float tsG1 = sin(vTissueObjPos.y * 420.0 + vTissueObjPos.x * 190.0 + vTissueSeed * 6.28318);
float tsG2 = sin(vTissueObjPos.x * 680.0 - vTissueObjPos.z * 520.0 + vTissueSeed * 11.3);
float tsGrain = (tsG1 * 0.55 + tsG2 * 0.45) * 0.5 + 0.5;
float tsShade = 0.965 + vTissueSeed * 0.07;

// Bone color: warm ivory cortical bone with crevice/cavity darkening for orbits, foramina, grooves
vec3 tsBoneCol = diffuseColor.rgb * tsShade * mix(0.965, 1.03, tsGrain * tsAa + 0.5 * (1.0 - tsAa));
float tsCavity = clamp(tsCurv * 2.25, 0.0, 0.34);
float tsGrazeAO = mix(0.84, 1.0, smoothstep(0.0, 0.58, tsNdotV));
vec3 tsCreviceTint = mix(vec3(1.0), vec3(0.76, 0.67, 0.56), tsCavity * 1.15);
tsBoneCol *= mix(1.0, 0.72, tsCavity) * tsCreviceTint * tsGrazeAO;

// Cartilage color: smooth hydrated pale seafoam-cyan-white contrasting clearly with warm ribs/sternum
vec3 tsCartBase = mix(diffuseColor.rgb, vec3(0.50, 0.72, 0.78), 0.72);
tsCartBase *= (0.97 + vTissueSeed * 0.06) * mix(0.88, 1.04, smoothstep(0.0, 0.6, tsNdotV));
tsCartBase *= 1.0 - clamp(tsCurv * 0.8, 0.0, 0.14);

diffuseColor.rgb = mix(tsBoneCol, tsCartBase, tsIsCartilage);
`;

const SKELETAL_ROUGHNESS = `
float tsBoneRough = clamp(roughnessFactor + (0.5 - tsGrain) * 0.08 * tsAa + tsCavity * 0.14, 0.36, 0.78);
float tsCartRough = clamp(roughnessFactor - 0.24, 0.18, 0.36);
roughnessFactor = mix(tsBoneRough, tsCartRough, tsIsCartilage);
`;

const SKELETAL_NORMAL = `
// Keep normal clean with ultra-subtle cortical porosity hint
`;

const SKELETAL_EMISSIVE = `
float tsRim = pow(1.0 - tsNdotV, 2.7);
vec3 tsBoneRimCol = mix(vec3(0.45, 0.41, 0.34), vec3(0.86, 0.80, 0.69), uTissueThemeDark);
vec3 tsCartRimCol = mix(vec3(0.32, 0.52, 0.56), vec3(0.68, 0.86, 0.90), uTissueThemeDark);
float tsRimAmt = mix(mix(0.03, 0.16, uTissueThemeDark), mix(0.07, 0.22, uTissueThemeDark), tsIsCartilage);
float tsRimMask = 1.0 - tsPartSelectedMask * 0.7;
totalEmissiveRadiance += mix(tsBoneRimCol, tsCartRimCol, tsIsCartilage) * tsRim * tsRimAmt * tsRimMask;
`;

// Connective (tendons, ligaments, aponeuroses, fascia): longitudinal pearlescent ivory collagen fibers
const CONNECTIVE_COLOR = `
float tsNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float tsCurv = tsDerivNorm(vNormal);
vec2 tsCross = vFiberCoord.xy;
float tsAxial = clamp(vFiberCoord.z, 0.0, 1.0);
float tsBlendW = clamp(vFiberMeta.x, 0.0, 1.0);
float tsSeed = vFiberMeta.z;
#if __VERSION__ >= 300 || defined(GL_OES_standard_derivatives)
float tsPx = length(fwidth(tsCross));
#else
float tsPx = 0.0007;
#endif
float tsAa = 1.0 - smoothstep(0.0011, 0.0044, tsPx);
float tsWarp = sin(tsAxial * 6.28318 + tsSeed * 6.28318) * 0.45;
float tsF1 = pow(abs(sin(tsCross.x * 1650.0 + tsWarp + tsSeed * 9.4)), 0.65);
float tsF2 = pow(abs(sin(tsCross.y * 1650.0 + tsWarp * 0.9 + tsSeed * 12.1)), 0.65);
float tsStrand = mix(tsF2, tsF1, tsBlendW);
float tsSlope = mix(sin(tsCross.y * 3300.0 + tsWarp * 1.8), sin(tsCross.x * 3300.0 + tsWarp * 2.0), tsBlendW) * 0.5;
float tsRidge = mix(0.62, tsStrand, mix(0.30, 1.0, tsAa));

// Pearlescent ivory-white collagen tone distinct from muscle belly & bone
vec3 tsColBase = mix(diffuseColor.rgb, vec3(0.68, 0.69, 0.64), 0.58);
tsColBase *= (0.93 + tsSeed * 0.08) * mix(0.82, 1.03, tsRidge);
tsColBase *= mix(0.84, 1.0, smoothstep(0.0, 0.50, tsNdotV)) * (1.0 - clamp(tsCurv * 0.9, 0.0, 0.15));
diffuseColor.rgb = tsColBase;
`;

const CONNECTIVE_ROUGHNESS = `
roughnessFactor = clamp(roughnessFactor + (0.08 - tsRidge * 0.18) * tsAa, 0.22, 0.56);
`;

const CONNECTIVE_NORMAL = `
float tsAcrossLen = length(vFiberAcrossView);
if (tsAcrossLen > 1e-4) {
  normal = normalize(normal + (vFiberAcrossView / tsAcrossLen) * (tsSlope * tsAa * 0.14));
}
`;

const CONNECTIVE_EMISSIVE = `
float tsRim = pow(1.0 - tsNdotV, 2.3);
vec3 tsRimCol = mix(vec3(0.62, 0.65, 0.62), vec3(0.86, 0.90, 0.87), uTissueThemeDark);
float tsRimAmt = mix(0.06, 0.22, uTissueThemeDark) * (1.0 - tsPartSelectedMask * 0.7);
totalEmissiveRadiance += tsRimCol * tsRim * tsRimAmt;
`;

// Nervous: Dual Brain (kind==4: sulci/gyri relief + pial micro-vessels) vs Nerve/Spinal Cord (kind==5: myelin sheen + rim)
const NERVOUS_COLOR = `
float tsNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float tsCurv = tsDerivNorm(vNormal);
float tsPx = tsDerivPos(vTissueObjPos);
float tsIsBrain = step(3.5, vTissueKind) * step(vTissueKind, 4.5);
float tsAa = 1.0 - smoothstep(0.0014, 0.0068, tsPx);

// Brain cortex: authentic pinkish-beige with deeper rose-taupe sulci & gentle gyral crown lift
float tsSulcusWave = sin(vTissueObjPos.x * 165.0 + sin(vTissueObjPos.y * 125.0) * 1.4)
  * cos(vTissueObjPos.z * 165.0 + sin(vTissueObjPos.x * 110.0) * 1.2);
float tsSulcus = clamp(tsCurv * 2.55, 0.0, 0.50);
// Ultra-fine pia mater capillary veil
float tsVeinField = abs(sin(vTissueObjPos.x * 460.0 + vTissueObjPos.y * 390.0 + tsSulcusWave * 2.6));
float tsPialVein = (1.0 - smoothstep(0.0, 0.09, tsVeinField)) * tsAa * 0.14;

vec3 tsBrainCol = mix(diffuseColor.rgb, vec3(0.76, 0.59, 0.52), 0.58);
tsBrainCol *= 0.95 + vTissueSeed * 0.10;
vec3 tsSulcusCol = vec3(0.36, 0.21, 0.20);
tsBrainCol = mix(tsBrainCol, tsSulcusCol, tsSulcus * 0.62);
tsBrainCol = mix(tsBrainCol, vec3(0.56, 0.24, 0.25), tsPialVein);
tsBrainCol *= mix(0.74, 1.05, smoothstep(0.0, 0.55, tsNdotV));

// Peripheral nerves & spinal cord: warm creamy myelin yellow + high readability
vec3 tsNerveCol = diffuseColor.rgb * (0.95 + vTissueSeed * 0.08);
tsNerveCol *= mix(0.86, 1.08, smoothstep(0.0, 0.52, tsNdotV));

diffuseColor.rgb = mix(tsNerveCol, tsBrainCol, tsIsBrain);
`;

const NERVOUS_ROUGHNESS = `
float tsBrainRough = clamp(roughnessFactor + tsSulcus * 0.22 - 0.04, 0.26, 0.62);
float tsNerveRough = clamp(roughnessFactor - 0.10, 0.22, 0.42);
roughnessFactor = mix(tsNerveRough, tsBrainRough, tsIsBrain);
`;

const NERVOUS_EMISSIVE = `
float tsRim = pow(1.0 - tsNdotV, 2.35);
vec3 tsBrainRimCol = mix(vec3(0.52, 0.40, 0.36), vec3(0.85, 0.72, 0.66), uTissueThemeDark);
vec3 tsNerveRimCol = mix(vec3(0.62, 0.52, 0.24), vec3(0.95, 0.84, 0.46), uTissueThemeDark);
float tsRimAmt = mix(mix(0.08, 0.26, uTissueThemeDark), mix(0.04, 0.18, uTissueThemeDark), tsIsBrain);
totalEmissiveRadiance += mix(tsNerveRimCol, tsBrainRimCol, tsIsBrain) * tsRim * tsRimAmt * (1.0 - tsPartSelectedMask * 0.7);
`;

// Vascular (arteries & veins): wet tubular wall + tight Fresnel separation for crowded neurovascular bundles
const VASCULAR_COLOR = (isArtery: boolean) => `
float tsNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float tsCurv = tsDerivNorm(vNormal);
float tsShade = 0.94 + vTissueSeed * 0.12;
diffuseColor.rgb *= tsShade;
// Tubular edge darkening helps overlapping vessels read distinctly
float tsEdge = mix(0.76, 1.04, smoothstep(0.0, 0.62, tsNdotV));
float tsCrev = 1.0 - clamp(tsCurv * 0.95, 0.0, 0.14);
diffuseColor.rgb *= tsEdge * tsCrev;
${isArtery ? 'diffuseColor.rgb *= vec3(1.04, 0.97, 0.97);' : 'diffuseColor.rgb *= vec3(0.96, 0.99, 1.04);'}
`;

const VASCULAR_ROUGHNESS = `
float tsMicro = sin(vTissueObjPos.y * 520.0 + vTissueObjPos.x * 380.0 + vTissueSeed * 6.28318) * 0.03;
roughnessFactor = clamp(roughnessFactor - 0.08 + tsMicro, 0.20, 0.38);
`;

const VASCULAR_EMISSIVE = (isArtery: boolean) => `
float tsRim = pow(1.0 - tsNdotV, 2.5);
vec3 tsRimCol = ${
  isArtery
    ? 'mix(vec3(0.64, 0.24, 0.20), vec3(0.95, 0.48, 0.40), uTissueThemeDark)'
    : 'mix(vec3(0.24, 0.42, 0.60), vec3(0.50, 0.74, 0.96), uTissueThemeDark)'
};
float tsRimAmt = mix(0.07, 0.24, uTissueThemeDark) * (1.0 - tsPartSelectedMask * 0.7);
totalEmissiveRadiance += tsRimCol * tsRim * tsRimAmt;
`;

// Cardiac: myocardial fine striations + moist epicardium vs fibrous pale valve cusps (kind==3)
const CARDIAC_COLOR = `
float tsNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float tsCurv = tsDerivNorm(vNormal);
float tsPx = tsDerivPos(vTissueObjPos);
float tsIsValve = step(2.5, vTissueKind) * step(vTissueKind, 3.5);
float tsAa = 1.0 - smoothstep(0.0012, 0.0055, tsPx);
float tsStriation = abs(sin((vTissueObjPos.y * 920.0 + vTissueObjPos.x * 340.0 + vTissueSeed * 8.0)));
float tsFiber = mix(0.55, tsStriation, tsAa);

vec3 tsMyoCol = diffuseColor.rgb * (0.94 + vTissueSeed * 0.10) * mix(0.84, 1.05, tsFiber);
tsMyoCol *= mix(0.76, 1.02, smoothstep(0.0, 0.56, tsNdotV)) * (1.0 - clamp(tsCurv * 1.15, 0.0, 0.18));

vec3 tsValveCol = mix(diffuseColor.rgb, vec3(0.78, 0.73, 0.68), 0.68);
tsValveCol *= mix(0.86, 1.05, smoothstep(0.0, 0.52, tsNdotV));

diffuseColor.rgb = mix(tsMyoCol, tsValveCol, tsIsValve);
`;

const CARDIAC_ROUGHNESS = `
float tsMyoRough = clamp(roughnessFactor - 0.08 + (0.5 - tsFiber) * 0.08, 0.21, 0.42);
float tsValveRough = clamp(roughnessFactor - 0.04, 0.24, 0.44);
roughnessFactor = mix(tsMyoRough, tsValveRough, tsIsValve);
`;

const CARDIAC_EMISSIVE = `
float tsRim = pow(1.0 - tsNdotV, 2.55);
vec3 tsRimCol = mix(vec3(0.56, 0.28, 0.26), vec3(0.86, 0.48, 0.44), uTissueThemeDark);
float tsRimAmt = mix(0.06, 0.22, uTissueThemeDark) * (1.0 - tsPartSelectedMask * 0.7);
totalEmissiveRadiance += tsRimCol * tsRim * tsRimAmt;
`;

// Viscera (respiratory, digestive, urinary, reproductive, endocrine, lymphatic)
// Also handles respiratory cartilages (kind==2) cleanly!
const VISCERA_COLOR = `
float tsNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float tsCurv = tsDerivNorm(vNormal);
float tsPx = tsDerivPos(vTissueObjPos);
float tsIsCartilage = step(1.5, vTissueKind) * step(vTissueKind, 2.5);
float tsAa = 1.0 - smoothstep(0.0016, 0.0072, tsPx);

// Subtle organic lobular micro-variation
float tsM1 = sin(vTissueObjPos.x * 290.0 + vTissueObjPos.y * 230.0 + vTissueSeed * 6.28318);
float tsM2 = cos(vTissueObjPos.z * 340.0 - vTissueObjPos.y * 190.0 + vTissueSeed * 12.5);
float tsLob = (tsM1 * 0.5 + tsM2 * 0.5) * 0.5 + 0.5;

vec3 tsOrgCol = diffuseColor.rgb * (0.94 + vTissueSeed * 0.11);
tsOrgCol *= mix(0.96, 1.04, tsLob * tsAa + 0.5 * (1.0 - tsAa));
// Lobular/fissure darkening + soft subsurface-like wrap falloff
float tsFissure = 1.0 - clamp(tsCurv * 1.45, 0.0, 0.24);
tsOrgCol *= tsFissure * mix(0.80, 1.03, smoothstep(0.0, 0.56, tsNdotV));

// Airway/nasal/laryngeal cartilage inside respiratory system
vec3 tsAirCart = mix(diffuseColor.rgb, vec3(0.54, 0.75, 0.80), 0.70);
tsAirCart *= mix(0.88, 1.04, smoothstep(0.0, 0.56, tsNdotV)) * (1.0 - clamp(tsCurv * 0.9, 0.0, 0.15));

diffuseColor.rgb = mix(tsOrgCol, tsAirCart, tsIsCartilage);
`;

const VISCERA_ROUGHNESS = `
float tsOrgRough = clamp(roughnessFactor - 0.05 + (0.5 - tsLob) * 0.12 * tsAa + tsCurv * 0.12, 0.22, 0.48);
float tsCartRough = clamp(roughnessFactor - 0.18, 0.18, 0.36);
roughnessFactor = mix(tsOrgRough, tsCartRough, tsIsCartilage);
`;

const VISCERA_EMISSIVE = `
float tsRim = pow(1.0 - tsNdotV, 2.75);
vec3 tsOrgRimCol = mix(diffuseColor.rgb * 0.85, mix(diffuseColor.rgb, vec3(0.92, 0.86, 0.82), 0.35), uTissueThemeDark);
float tsRimAmt = mix(mix(0.05, 0.19, uTissueThemeDark), mix(0.07, 0.22, uTissueThemeDark), tsIsCartilage);
totalEmissiveRadiance += tsOrgRimCol * tsRim * tsRimAmt * (1.0 - tsPartSelectedMask * 0.7);
`;

// Sensory: glossy ocular/labyrinth tissue vs ivory ear ossicles (kind==1), cartilage auricle (kind==2), pearlescent tympanic membrane (kind==3)
const SENSORY_COLOR = `
float tsNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float tsCurv = tsDerivNorm(vNormal);
float tsIsBone = step(0.5, vTissueKind) * step(vTissueKind, 1.5);
float tsIsCartilage = step(1.5, vTissueKind) * step(vTissueKind, 2.5);
float tsIsMembrane = step(2.5, vTissueKind) * step(vTissueKind, 3.5);
vec3 tsSensBase = mix(diffuseColor.rgb, vec3(0.46, 0.67, 0.74), 0.32) * (0.95 + vTissueSeed * 0.09);
vec3 tsOssicle = vec3(0.46, 0.39, 0.27) * (0.96 + vTissueSeed * 0.06);
vec3 tsAurCart = mix(vec3(0.74, 0.65, 0.60), vec3(0.58, 0.74, 0.78), 0.45) * (0.96 + vTissueSeed * 0.06);
vec3 tsTymp = vec3(0.72, 0.74, 0.71) * (0.96 + vTissueSeed * 0.06);
vec3 tsCol = tsSensBase;
tsCol = mix(tsCol, tsOssicle, tsIsBone);
tsCol = mix(tsCol, tsAurCart, tsIsCartilage);
tsCol = mix(tsCol, tsTymp, tsIsMembrane);
// Edge readability on both light (studio-light/warm-parchment) and dark backdrops
float tsEdgeShade = mix(mix(0.76, 0.66, tsIsBone), 1.02, smoothstep(0.0, 0.58, tsNdotV));
tsCol *= tsEdgeShade * (1.0 - clamp(tsCurv * mix(0.95, 1.5, tsIsBone), 0.0, mix(0.18, 0.26, tsIsBone)));
diffuseColor.rgb = tsCol;
`;

const SENSORY_ROUGHNESS = `
float tsBaseR = clamp(roughnessFactor - 0.06, 0.16, 0.36);
float tsOssR = 0.58;
float tsCartR = 0.30;
float tsMembR = 0.28;
float tsR = tsBaseR;
tsR = mix(tsR, tsOssR, tsIsBone);
tsR = mix(tsR, tsCartR, tsIsCartilage);
tsR = mix(tsR, tsMembR, tsIsMembrane);
roughnessFactor = tsR;
`;

const SENSORY_EMISSIVE = `
float tsRim = pow(1.0 - tsNdotV, 2.45);
vec3 tsRimCol = mix(vec3(0.42, 0.62, 0.68), vec3(0.80, 0.94, 0.98), uTissueThemeDark);
tsRimCol = mix(tsRimCol, mix(vec3(0.60, 0.54, 0.44), vec3(0.92, 0.86, 0.74), uTissueThemeDark), tsIsBone);
totalEmissiveRadiance += tsRimCol * tsRim * mix(0.07, 0.24, uTissueThemeDark) * (1.0 - tsPartSelectedMask * 0.7);
`;

/**
 * Returns the specialized biological PBR shader snippets for any of the 15 systems.
 * Expects fragment scope to provide:
 *   uniform float uTissueThemeDark;
 *   varying float vTissueKind;
 *   varying float vTissueSeed;
 *   varying vec3 vTissueObjPos;
 *   (and tsPartSelectedMask = 0.0 in inspect mode, or partSelected in scene mode)
 */
export function getTissueShaderSnippets(system: SystemId): TissueShaderSnippets {
  if (system === 'muscular') {
    return {
      needsFiberFrame: true,
      fragPars: MUSCLE_FIBER_FRAG_PARS,
      colorSnippet: MUSCLE_FIBER_COLOR_SNIPPET,
      roughnessSnippet: MUSCLE_FIBER_ROUGHNESS_SNIPPET,
      normalSnippet: MUSCLE_FIBER_NORMAL_SNIPPET,
      emissiveSnippet: MUSCLE_FIBER_EMISSIVE_SNIPPET,
    };
  }

  const basePars = `
uniform float uTissueThemeDark;
varying float vTissueKind;
varying float vTissueSeed;
varying vec3 vTissueObjPos;
${COMMON_DERIV_PARS}
`;

  if (system === 'skeletal') {
    return {
      needsFiberFrame: false,
      fragPars: basePars,
      colorSnippet: SKELETAL_COLOR,
      roughnessSnippet: SKELETAL_ROUGHNESS,
      normalSnippet: SKELETAL_NORMAL,
      emissiveSnippet: SKELETAL_EMISSIVE,
    };
  }

  if (system === 'connective') {
    return {
      needsFiberFrame: true,
      fragPars: `${basePars}
varying vec3 vFiberCoord;
varying vec3 vFiberMeta;
varying vec3 vFiberAcrossView;
`,
      colorSnippet: CONNECTIVE_COLOR,
      roughnessSnippet: CONNECTIVE_ROUGHNESS,
      normalSnippet: CONNECTIVE_NORMAL,
      emissiveSnippet: CONNECTIVE_EMISSIVE,
    };
  }

  if (system === 'nervous') {
    return {
      needsFiberFrame: false,
      fragPars: basePars,
      colorSnippet: NERVOUS_COLOR,
      roughnessSnippet: NERVOUS_ROUGHNESS,
      normalSnippet: '',
      emissiveSnippet: NERVOUS_EMISSIVE,
    };
  }

  if (system === 'arterial' || system === 'venous') {
    const isArtery = system === 'arterial';
    return {
      needsFiberFrame: false,
      fragPars: basePars,
      colorSnippet: VASCULAR_COLOR(isArtery),
      roughnessSnippet: VASCULAR_ROUGHNESS,
      normalSnippet: '',
      emissiveSnippet: VASCULAR_EMISSIVE(isArtery),
    };
  }

  if (system === 'cardiac') {
    return {
      needsFiberFrame: false,
      fragPars: basePars,
      colorSnippet: CARDIAC_COLOR,
      roughnessSnippet: CARDIAC_ROUGHNESS,
      normalSnippet: '',
      emissiveSnippet: CARDIAC_EMISSIVE,
    };
  }

  if (system === 'sensory') {
    return {
      needsFiberFrame: false,
      fragPars: basePars,
      colorSnippet: SENSORY_COLOR,
      roughnessSnippet: SENSORY_ROUGHNESS,
      normalSnippet: '',
      emissiveSnippet: SENSORY_EMISSIVE,
    };
  }

  if (system === 'integumentary') {
    return {
      needsFiberFrame: false,
      fragPars: '',
      colorSnippet: '',
      roughnessSnippet: '',
      normalSnippet: '',
      emissiveSnippet: '',
    };
  }

  // respiratory, digestive, urinary, reproductive, endocrine, lymphatic
  return {
    needsFiberFrame: false,
    fragPars: basePars,
    colorSnippet: VISCERA_COLOR,
    roughnessSnippet: VISCERA_ROUGHNESS,
    normalSnippet: '',
    emissiveSnippet: VISCERA_EMISSIVE,
  };
}
