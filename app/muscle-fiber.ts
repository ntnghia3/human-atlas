export interface MuscleFiberFrame {
  /** Unit principal fiber axis (max variance eigenvector). */
  axis: [number, number, number];
  /** Unit secondary transverse axis perpendicular to `axis`. */
  wide: [number, number, number];
  /** Start point along `axis` (`centroid + axis * minProj`). */
  origin: [number, number, number];
  /** Reciprocal length along `axis`: `1 / max(maxProj - minProj, 1e-4)`. */
  invLength: number;
  /** Natural tendon-end blend factor in [0, 1] scaled by muscle elongation. */
  tendonStrength: number;
  /** Deterministic per-muscle phase & subtle shade seed in [0, 1]. */
  seed: number;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function deterministicSeed(seedInput: number | string | undefined): number {
  if (typeof seedInput === 'number' && Number.isFinite(seedInput)) {
    let h = (Math.floor(seedInput) + 1) | 0;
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

/**
 * 3x3 symmetric Jacobi eigendecomposition returning orthonormal eigenvectors
 * sorted by descending eigenvalue.
 */
function symmetricEigen3x3(
  cxx: number,
  cxy: number,
  cxz: number,
  cyy: number,
  cyz: number,
  czz: number,
): {values: [number, number, number]; vectors: [[number, number, number], [number, number, number], [number, number, number]]} {
  const a = [
    [cxx, cxy, cxz],
    [cxy, cyy, cyz],
    [cxz, cyz, czz],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  const pairs: readonly [number, number][] = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];

  for (let sweep = 0; sweep < 10; sweep++) {
    let maxOff = 0;
    for (const [p, q] of pairs) {
      const apq = a[p][q];
      const absApq = Math.abs(apq);
      if (absApq > maxOff) maxOff = absApq;
      if (absApq < 1e-12) continue;

      const app = a[p][p];
      const aqq = a[q][q];
      const tau = (aqq - app) / (2 * apq);
      const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
      const c = 1 / Math.sqrt(1 + t * t);
      const s = t * c;

      a[p][p] = app - t * apq;
      a[q][q] = aqq + t * apq;
      a[p][q] = 0;
      a[q][p] = 0;

      for (let r = 0; r < 3; r++) {
        if (r === p || r === q) continue;
        const arp = a[r][p];
        const arq = a[r][q];
        a[r][p] = c * arp - s * arq;
        a[p][r] = a[r][p];
        a[r][q] = s * arp + c * arq;
        a[q][r] = a[r][q];
      }

      for (let r = 0; r < 3; r++) {
        const vrp = v[r][p];
        const vrq = v[r][q];
        v[r][p] = c * vrp - s * vrq;
        v[r][q] = s * vrp + c * vrq;
      }
    }
    if (maxOff < 1e-11) break;
  }

  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  const col = (idx: number): [number, number, number] => {
    const x = v[0][idx];
    const y = v[1][idx];
    const z = v[2][idx];
    const len = Math.hypot(x, y, z) || 1;
    return [x / len, y / len, z / len];
  };

  return {
    values: [
      Math.max(0, a[order[0]][order[0]]),
      Math.max(0, a[order[1]][order[1]]),
      Math.max(0, a[order[2]][order[2]]),
    ],
    vectors: [col(order[0]), col(order[1]), col(order[2])],
  };
}

/**
 * Computes a fast deterministic principal fiber frame for a muscular mesh
 * using subsampled vertex PCA with safe bounding-box fallback.
 */
export function computeMuscleFiberFrame(
  positions: ArrayLike<number>,
  vertexCount: number,
  seedInput?: number | string,
): MuscleFiberFrame {
  const seed = deterministicSeed(seedInput);
  if (vertexCount < 3 || positions.length < vertexCount * 3) {
    return {
      axis: [0, 1, 0],
      wide: [1, 0, 0],
      origin: [0, 0, 0],
      invLength: 1,
      tendonStrength: 0,
      seed,
    };
  }

  const step = Math.max(1, Math.floor(vertexCount / 512));
  let count = 0;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < vertexCount; i += step) {
    const base = i * 3;
    const x = positions[base];
    const y = positions[base + 1];
    const z = positions[base + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    sx += x;
    sy += y;
    sz += z;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    count++;
  }

  if (count < 3) {
    return {
      axis: [0, 1, 0],
      wide: [1, 0, 0],
      origin: [0, 0, 0],
      invLength: 1,
      tendonStrength: 0,
      seed,
    };
  }

  const cx = sx / count;
  const cy = sy / count;
  const cz = sz / count;

  let cxx = 0;
  let cxy = 0;
  let cxz = 0;
  let cyy = 0;
  let cyz = 0;
  let czz = 0;

  for (let i = 0; i < vertexCount; i += step) {
    const base = i * 3;
    const x = positions[base];
    const y = positions[base + 1];
    const z = positions[base + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    cxx += dx * dx;
    cxy += dx * dy;
    cxz += dx * dz;
    cyy += dy * dy;
    cyz += dy * dz;
    czz += dz * dz;
  }

  const invN = 1 / count;
  const trace = (cxx + cyy + czz) * invN;

  let axis: [number, number, number];
  let wide: [number, number, number];

  if (trace < 1e-10) {
    const dx = maxX - minX;
    const dy = maxY - minY;
    const dz = maxZ - minZ;
    if (dy >= dx && dy >= dz) {
      axis = [0, 1, 0];
      wide = [1, 0, 0];
    } else if (dx >= dz) {
      axis = [1, 0, 0];
      wide = [0, 1, 0];
    } else {
      axis = [0, 0, 1];
      wide = [1, 0, 0];
    }
  } else {
    const eigen = symmetricEigen3x3(
      cxx * invN,
      cxy * invN,
      cxz * invN,
      cyy * invN,
      cyz * invN,
      czz * invN,
    );
    axis = eigen.vectors[0];
    wide = eigen.vectors[1];
  }

  // Canonicalize axis direction (prefer +Y, then +X)
  if (axis[1] < -1e-3 || (Math.abs(axis[1]) <= 1e-3 && axis[0] < 0)) {
    axis = [-axis[0], -axis[1], -axis[2]];
  }

  // Re-orthogonalize `wide` strictly against `axis`
  const aw = wide[0] * axis[0] + wide[1] * axis[1] + wide[2] * axis[2];
  let wx = wide[0] - axis[0] * aw;
  let wy = wide[1] - axis[1] * aw;
  let wz = wide[2] - axis[2] * aw;
  let wLen = Math.hypot(wx, wy, wz);
  if (wLen < 1e-5) {
    if (Math.abs(axis[1]) < 0.9) {
      wx = -axis[2];
      wy = 0;
      wz = axis[0];
    } else {
      wx = 1;
      wy = -axis[0];
      wz = 0;
    }
    wLen = Math.hypot(wx, wy, wz) || 1;
  }
  wide = [wx / wLen, wy / wLen, wz / wLen];

  // Third orthonormal basis vector: thin = axis × wide
  const tx = axis[1] * wide[2] - axis[2] * wide[1];
  const ty = axis[2] * wide[0] - axis[0] * wide[2];
  const tz = axis[0] * wide[1] - axis[1] * wide[0];

  let minProj = Infinity;
  let maxProj = -Infinity;
  let minWide = Infinity;
  let maxWide = -Infinity;
  let minThin = Infinity;
  let maxThin = -Infinity;

  for (let i = 0; i < vertexCount; i += step) {
    const base = i * 3;
    const x = positions[base];
    const y = positions[base + 1];
    const z = positions[base + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    const pA = dx * axis[0] + dy * axis[1] + dz * axis[2];
    const pW = dx * wide[0] + dy * wide[1] + dz * wide[2];
    const pT = dx * tx + dy * ty + dz * tz;
    if (pA < minProj) minProj = pA;
    if (pA > maxProj) maxProj = pA;
    if (pW < minWide) minWide = pW;
    if (pW > maxWide) maxWide = pW;
    if (pT < minThin) minThin = pT;
    if (pT > maxThin) maxThin = pT;
  }

  const extent = Math.max(maxProj - minProj, 1e-4);
  const wideSpan = Math.max(maxWide - minWide, 1e-4);
  const thinSpan = Math.max(maxThin - minThin, 1e-4);
  const transverseExtent = Math.max(wideSpan, thinSpan);
  const aspect = extent / transverseExtent;
  const tendonStrength = clamp01((aspect - 1.35) / 1.15);

  return {
    axis,
    wide,
    origin: [
      cx + axis[0] * minProj,
      cy + axis[1] * minProj,
      cz + axis[2] * minProj,
    ],
    invLength: 1 / extent,
    tendonStrength,
    seed,
  };
}

/**
 * Returns a theme darkness multiplier in [0, 1] used to tune muscle Fresnel rim
 * and grazing-angle separation across all 5 studio themes.
 */
export function muscleThemeDarkFactor(
  polarity: 'light' | 'dark',
  themeId?: string,
): number {
  if (themeId === 'neutral-gray') return 0.55;
  return polarity === 'dark' ? 1.0 : 0.0;
}

/**
 * Fragment declarations shared by `app/scene.tsx` and
 * `app/pro-inspect/tissue-materials.ts`.
 */
export const MUSCLE_FIBER_FRAG_PARS = `
uniform float uMuscleThemeDark;
varying vec3 vFiberCoord;
varying vec3 vFiberMeta;
varying vec3 vFiberAcrossView;
`;

/**
 * Injected immediately after `#include <color_fragment>`.
 * Computes anti-aliased bi-planar directional striations along each muscle's
 * principal axis, subtle per-muscle biological shade variation, feathered
 * musculotendinous end fades, and grazing-angle / crevice depth separation.
 */
export const MUSCLE_FIBER_COLOR_SNIPPET = `
vec2 mfCross = vFiberCoord.xy;
float mfAxial = clamp(vFiberCoord.z, 0.0, 1.0);
float mfBlendW = clamp(vFiberMeta.x, 0.0, 1.0);
float mfTendonAmt = vFiberMeta.y;
float mfSeed = vFiberMeta.z;

#if __VERSION__ >= 300 || defined(GL_OES_standard_derivatives)
float mfPx = length(fwidth(mfCross));
float mfNormalDeriv = length(fwidth(vNormal));
#else
float mfPx = 0.0008;
float mfNormalDeriv = 0.0;
#endif

float mfAaPrimary = 1.0 - smoothstep(0.0014, 0.0052, mfPx);
float mfAaFine = 1.0 - smoothstep(0.0005, 0.0024, mfPx);

float mfWarp = sin(mfAxial * 6.28318 + mfSeed * 6.28318) * 0.72
  + sin(mfAxial * 15.70796 + mfCross.x * 95.0 + mfCross.y * 95.0) * 0.24;

// ~3.0 mm primary fascicle bundles + ~1.2 mm fine myofibril striations
float mfP1 = mfCross.x * 1050.0 + mfWarp + mfSeed * 12.56637;
float mfP2 = mfCross.y * 1050.0 + mfWarp * 0.92 + mfSeed * 9.42478;
float mfG1 = pow(abs(sin(mfP1)), 0.72);
float mfG2 = pow(abs(sin(mfP2)), 0.72);
float mfPrimary = mix(mfG2, mfG1, mfBlendW);

float mfF1 = abs(sin(mfCross.x * 2600.0 + mfWarp * 1.35 + mfSeed * 18.84955));
float mfF2 = abs(sin(mfCross.y * 2600.0 + mfWarp * 1.25 + mfSeed * 15.70796));
float mfFine = mix(mfF2, mfF1, mfBlendW);

float mfRidge = mix(0.55, mfPrimary, mix(0.32, 1.0, mfAaPrimary))
  + (mfFine - 0.5) * 0.24 * mfAaFine;
mfRidge = clamp(mfRidge, 0.0, 1.0);

float mfSlope = mix(sin(mfP2 * 2.0), sin(mfP1 * 2.0), mfBlendW) * 0.5;

// Per-muscle biological shade variation so adjacent muscles read as distinct bundles
float mfShade = 0.93 + mfSeed * 0.14;
vec3 mfHueShift = vec3(
  1.0 + (mfSeed - 0.5) * 0.08,
  1.0 - (mfSeed - 0.5) * 0.06,
  1.0 - (mfSeed - 0.5) * 0.04
);
diffuseColor.rgb *= mfShade * mfHueShift;

// Inter-fascicle groove darkening (deeper burgundy) vs fiber belly ridge lift
float mfTone = mix(0.68, 1.04, mfRidge);
vec3 mfGrooveTint = mix(vec3(0.94, 0.78, 0.80), vec3(1.02, 0.96, 0.95), mfRidge);
diffuseColor.rgb *= mfTone * mfGrooveTint;

// Feathered musculotendinous transition at 10-15% ends of elongated/strap muscles
float mfEndDist = min(mfAxial, 1.0 - mfAxial);
float mfEndLimit = 0.11 + mfRidge * 0.04;
float mfTendonBlend = (1.0 - smoothstep(0.0, mfEndLimit, mfEndDist)) * mfTendonAmt * 0.28;
vec3 mfTendonColor = vec3(0.58, 0.48, 0.38);
diffuseColor.rgb = mix(diffuseColor.rgb, mfTendonColor, mfTendonBlend);

// Grazing-angle cavity & subtle curvature crevice darkening for clean muscle boundaries
float mfNdotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float mfEdgeDark = mix(mix(0.72, 0.80, uMuscleThemeDark), 1.0, smoothstep(0.0, 0.52, mfNdotV));
float mfCrevice = 1.0 - clamp(mfNormalDeriv * 1.1, 0.0, 0.14);
diffuseColor.rgb *= mfEdgeDark * mfCrevice;
`;

/**
 * Injected immediately after `#include <roughnessmap_fragment>`.
 */
export const MUSCLE_FIBER_ROUGHNESS_SNIPPET = `
roughnessFactor = clamp(roughnessFactor + (0.09 - mfRidge * 0.16) * mfAaPrimary - mfTendonBlend * 0.06, 0.22, 0.82);
`;

/**
 * Injected immediately after `#include <normal_fragment_maps>`.
 */
export const MUSCLE_FIBER_NORMAL_SNIPPET = `
float mfAcrossLen = length(vFiberAcrossView);
if (mfAcrossLen > 1e-4) {
  normal = normalize(normal + (vFiberAcrossView / mfAcrossLen) * (mfSlope * mfAaPrimary * 0.18));
}
`;

/**
 * Injected immediately after `#include <emissivemap_fragment>`.
 * Subtle theme-aware Fresnel rim separating overlapping muscles across light & dark themes.
 */
export const MUSCLE_FIBER_EMISSIVE_SNIPPET = `
float mfRim = pow(1.0 - mfNdotV, 2.8);
vec3 mfRimCol = mix(vec3(0.48, 0.24, 0.22), vec3(0.78, 0.45, 0.40), uMuscleThemeDark);
float mfRimScale = mix(0.08, 0.24, uMuscleThemeDark);
`;
