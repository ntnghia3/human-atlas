import {decodeFaceRegionsRle, encodeFaceRegionsRle} from './rle.ts';
import type {
  OrientationGuide,
  ProInspectConceptData,
  ProInspectDetailItem,
  ProInspectIndex,
  ProInspectStructuredFacts,
  StructuredFactField,
} from './types.ts';

export function mirrorPointX(pos: readonly [number, number, number]): [number, number, number] {
  return [
    Number((-pos[0]).toFixed(6)),
    Number(pos[1].toFixed(6)),
    Number(pos[2].toFixed(6)),
  ];
}

export function mirrorNormalX(n: readonly [number, number, number]): [number, number, number] {
  const mx = -n[0];
  const my = n[1];
  const mz = n[2];
  const len = Math.hypot(mx, my, mz);
  if (len < 1e-8) return [0, 0, 1];
  return [
    Number((mx / len).toFixed(5)),
    Number((my / len).toFixed(5)),
    Number((mz / len).toFixed(5)),
  ];
}

export function mirrorCameraOffsetX(
  offset: readonly [number, number, number],
): [number, number, number] {
  return [
    Number((-offset[0]).toFixed(5)),
    Number(offset[1].toFixed(5)),
    Number(offset[2].toFixed(5)),
  ];
}

export function mirrorTextLaterality(text: string, lang: 'en' | 'vi'): string {
  if (!text) return text;
  if (lang === 'en') {
    return text.replace(/\b(left|right)\b/gi, match => {
      const lower = match.toLowerCase();
      const replacement = lower === 'left' ? 'right' : 'left';
      if (match === match.toUpperCase()) return replacement.toUpperCase();
      if (match[0] === match[0].toUpperCase()) {
        return replacement[0].toUpperCase() + replacement.slice(1);
      }
      return replacement;
    });
  }
  return text.replace(/(^|[^\p{L}])(trái|phải|Trái|Phải|TRÁI|PHẢI)(?=[^\p{L}]|$)/gu, (_m, prefix: string, word: string) => {
    const lower = word.toLowerCase();
    const target = lower === 'trái' ? 'phải' : 'trái';
    let out = target;
    if (word === word.toUpperCase()) out = target.toUpperCase();
    else if (word[0] === word[0].toUpperCase()) out = target[0].toUpperCase() + target.slice(1);
    return `${prefix}${out}`;
  });
}

interface TriList {
  count: number;
  centroids: Float32Array;
  normals: Float32Array;
}

function extractTriGeometry(positions: Float32Array, indices: Uint32Array | null): TriList {
  const count = indices ? Math.floor(indices.length / 3) : Math.floor(positions.length / 9);
  const centroids = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  for (let t = 0; t < count; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;

    const ax = positions[i0 * 3];
    const ay = positions[i0 * 3 + 1];
    const az = positions[i0 * 3 + 2];
    const bx = positions[i1 * 3];
    const by = positions[i1 * 3 + 1];
    const bz = positions[i1 * 3 + 2];
    const cx = positions[i2 * 3];
    const cy = positions[i2 * 3 + 1];
    const cz = positions[i2 * 3 + 2];

    centroids[t * 3] = (ax + bx + cx) / 3;
    centroids[t * 3 + 1] = (ay + by + cy) / 3;
    centroids[t * 3 + 2] = (az + bz + cz) / 3;

    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-10) {
      normals[t * 3] = nx / len;
      normals[t * 3 + 1] = ny / len;
      normals[t * 3 + 2] = nz / len;
    } else {
      normals[t * 3 + 2] = 1;
    }
  }
  return {count, centroids, normals};
}

export function mirrorFaceRegionsAcrossX(
  sourcePositions: Float32Array,
  sourceIndices: Uint32Array | null,
  sourceRegions: Uint16Array,
  targetPositions: Float32Array,
  targetIndices: Uint32Array | null,
): Uint16Array {
  const src = extractTriGeometry(sourcePositions, sourceIndices);
  const tgt = extractTriGeometry(targetPositions, targetIndices);
  const out = new Uint16Array(tgt.count);
  if (src.count === 0 || tgt.count === 0) return out;

  // Compute spatial grid cell size from target bounding box
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let t = 0; t < tgt.count; t++) {
    const x = tgt.centroids[t * 3];
    const y = tgt.centroids[t * 3 + 1];
    const z = tgt.centroids[t * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const extent = Math.max(1e-4, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ));
  const cellSize = Math.max(0.004, extent / 24);
  const invCell = 1 / cellSize;

  const grid = new Map<string, number[]>();
  const mirroredSrcCentroids = new Float32Array(src.count * 3);
  const mirroredSrcNormals = new Float32Array(src.count * 3);

  for (let s = 0; s < src.count; s++) {
    const mx = -src.centroids[s * 3];
    const my = src.centroids[s * 3 + 1];
    const mz = src.centroids[s * 3 + 2];
    mirroredSrcCentroids[s * 3] = mx;
    mirroredSrcCentroids[s * 3 + 1] = my;
    mirroredSrcCentroids[s * 3 + 2] = mz;

    // Reflecting X reverses triangle winding parity on mirrored coordinates,
    // while flipping X on the outward normal gives the true mirrored surface normal.
    mirroredSrcNormals[s * 3] = -src.normals[s * 3];
    mirroredSrcNormals[s * 3 + 1] = src.normals[s * 3 + 1];
    mirroredSrcNormals[s * 3 + 2] = src.normals[s * 3 + 2];

    const gx = Math.floor(mx * invCell);
    const gy = Math.floor(my * invCell);
    const gz = Math.floor(mz * invCell);
    const key = `${gx},${gy},${gz}`;
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(s);
  }

  for (let t = 0; t < tgt.count; t++) {
    const tx = tgt.centroids[t * 3];
    const ty = tgt.centroids[t * 3 + 1];
    const tz = tgt.centroids[t * 3 + 2];
    const tnx = tgt.normals[t * 3];
    const tny = tgt.normals[t * 3 + 1];
    const tnz = tgt.normals[t * 3 + 2];

    const gx = Math.floor(tx * invCell);
    const gy = Math.floor(ty * invCell);
    const gz = Math.floor(tz * invCell);

    let bestAligned = -1;
    let bestAlignedDistSq = Infinity;
    let bestAny = -1;
    let bestAnyDistSq = Infinity;

    for (let ring = 0; ring <= 3; ring++) {
      for (let ix = gx - ring; ix <= gx + ring; ix++) {
        for (let iy = gy - ring; iy <= gy + ring; iy++) {
          for (let iz = gz - ring; iz <= gz + ring; iz++) {
            if (
              ring > 0 &&
              Math.abs(ix - gx) < ring &&
              Math.abs(iy - gy) < ring &&
              Math.abs(iz - gz) < ring
            ) {
              continue;
            }
            const bucket = grid.get(`${ix},${iy},${iz}`);
            if (!bucket) continue;
            for (const s of bucket) {
              const dx = mirroredSrcCentroids[s * 3] - tx;
              const dy = mirroredSrcCentroids[s * 3 + 1] - ty;
              const dz = mirroredSrcCentroids[s * 3 + 2] - tz;
              const dSq = dx * dx + dy * dy + dz * dz;
              if (dSq < bestAnyDistSq) {
                bestAnyDistSq = dSq;
                bestAny = s;
              }
              const dot =
                mirroredSrcNormals[s * 3] * tnx +
                mirroredSrcNormals[s * 3 + 1] * tny +
                mirroredSrcNormals[s * 3 + 2] * tnz;
              if (dot > 0.2 && dSq < bestAlignedDistSq) {
                bestAlignedDistSq = dSq;
                bestAligned = s;
              }
            }
          }
        }
      }
      if (bestAligned >= 0) break;
    }

    let chosen = bestAligned >= 0 ? bestAligned : bestAny;
    if (chosen < 0) {
      // Fallback full scan for far-apart or scaled meshes
      for (let s = 0; s < src.count; s++) {
        const dx = mirroredSrcCentroids[s * 3] - tx;
        const dy = mirroredSrcCentroids[s * 3 + 1] - ty;
        const dz = mirroredSrcCentroids[s * 3 + 2] - tz;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestAnyDistSq) {
          bestAnyDistSq = dSq;
          bestAny = s;
        }
        const dot =
          mirroredSrcNormals[s * 3] * tnx +
          mirroredSrcNormals[s * 3 + 1] * tny +
          mirroredSrcNormals[s * 3 + 2] * tnz;
        if (dot > 0.2 && dSq < bestAlignedDistSq) {
          bestAlignedDistSq = dSq;
          bestAligned = s;
        }
      }
      chosen = bestAligned >= 0 ? bestAligned : bestAny;
    }

    out[t] = chosen >= 0 ? (sourceRegions[chosen] ?? 0) : 0;
  }

  return out;
}

export interface MirrorConceptOptions {
  targetPartId?: string;
  sourceGeometry?: {positions: Float32Array; indices: Uint32Array | null};
  targetGeometry?: {positions: Float32Array; indices: Uint32Array | null};
  index?: ProInspectIndex;
}

function mirrorStructuredFactField(field: StructuredFactField): StructuredFactField {
  return {
    vi: mirrorTextLaterality(field.vi, 'vi'),
    ...(field.en ? {en: mirrorTextLaterality(field.en, 'en')} : {}),
    ...(field.sourcePage !== undefined ? {sourcePage: field.sourcePage} : {}),
  };
}

function mirrorStructuredFacts(
  facts: ProInspectStructuredFacts | undefined,
): ProInspectStructuredFacts | undefined {
  if (!facts) return undefined;
  const out: ProInspectStructuredFacts = {};
  for (const [k, v] of Object.entries(facts) as [
    keyof ProInspectStructuredFacts,
    StructuredFactField | undefined,
  ][]) {
    if (v) out[k] = mirrorStructuredFactField(v);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function mirrorConceptData(
  source: ProInspectConceptData,
  targetConceptId: string,
  options: MirrorConceptOptions = {},
): ProInspectConceptData {
  const {targetPartId, sourceGeometry, targetGeometry, index} = options;
  const targetSide = index?.concepts[targetConceptId]?.side;

  const mapRelatedConcept = (id: string): string =>
    index?.concepts[id]?.bilateralPairId ?? id;

  const mirroredDetails: ProInspectDetailItem[] = source.details.map(detail => {
    const isUnplaced = detail.placementStatus === 'unplaced';
    return {
      ...detail,
      ...(isUnplaced
        ? {partId: undefined, pinLocalPos: undefined, pinNormal: undefined, idealCameraOffset: undefined}
        : targetPartId
          ? {partId: targetPartId}
          : detail.partId
            ? {partId: undefined}
            : {}),
      nameVi: mirrorTextLaterality(detail.nameVi, 'vi'),
      nameEn: mirrorTextLaterality(detail.nameEn, 'en'),
      summaryVi: mirrorTextLaterality(detail.summaryVi, 'vi'),
      summaryEn: mirrorTextLaterality(detail.summaryEn, 'en'),
      ...(detail.clinicalPearlVi
        ? {clinicalPearlVi: mirrorTextLaterality(detail.clinicalPearlVi, 'vi')}
        : {}),
      ...(detail.clinicalPearlEn
        ? {clinicalPearlEn: mirrorTextLaterality(detail.clinicalPearlEn, 'en')}
        : {}),
      ...(!isUnplaced && detail.pinLocalPos ? {pinLocalPos: mirrorPointX(detail.pinLocalPos)} : {}),
      ...(!isUnplaced && detail.pinNormal ? {pinNormal: mirrorNormalX(detail.pinNormal)} : {}),
      ...(!isUnplaced && detail.idealCameraOffset
        ? {idealCameraOffset: mirrorCameraOffsetX(detail.idealCameraOffset)}
        : {}),
      relatedConceptIds: detail.relatedConceptIds.map(mapRelatedConcept),
    };
  });

  let orientationGuide: OrientationGuide | undefined;
  if (source.orientationGuide) {
    const flippedSide =
      targetSide ??
      (source.orientationGuide.side === 'left'
        ? 'right'
        : source.orientationGuide.side === 'right'
          ? 'left'
          : source.orientationGuide.side);
    orientationGuide = {
      ...(flippedSide ? {side: flippedSide} : {}),
      summaryVi: mirrorTextLaterality(source.orientationGuide.summaryVi, 'vi'),
      summaryEn: mirrorTextLaterality(source.orientationGuide.summaryEn, 'en'),
      ...(source.orientationGuide.landmarksVi
        ? {
            landmarksVi: source.orientationGuide.landmarksVi.map(item =>
              mirrorTextLaterality(item, 'vi'),
            ),
          }
        : {}),
      ...(source.orientationGuide.landmarksEn
        ? {
            landmarksEn: source.orientationGuide.landmarksEn.map(item =>
              mirrorTextLaterality(item, 'en'),
            ),
          }
        : {}),
    };
  }

  let faceRegionRle: number[] | undefined = source.faceRegionRle
    ? [...source.faceRegionRle]
    : undefined;
  let triangleCount = source.triangleCount;

  if (source.faceRegionRle && sourceGeometry && targetGeometry) {
    const decoded = decodeFaceRegionsRle(source.faceRegionRle);
    const mirroredRegions = mirrorFaceRegionsAcrossX(
      sourceGeometry.positions,
      sourceGeometry.indices,
      decoded,
      targetGeometry.positions,
      targetGeometry.indices,
    );
    faceRegionRle = encodeFaceRegionsRle(mirroredRegions);
    triangleCount = mirroredRegions.length;
  }

  const structuredFacts = mirrorStructuredFacts(source.structuredFacts);
  const relatedConceptIds = source.relatedConceptIds?.map(mapRelatedConcept);

  return {
    schemaVersion: 1,
    conceptId: targetConceptId,
    ...(targetPartId ? {partId: targetPartId} : {}),
    system: source.system,
    inspectArchetype: source.inspectArchetype,
    ...(source.coverageTier ? {coverageTier: source.coverageTier} : {}),
    bilateralPairId: source.conceptId,
    ...(orientationGuide ? {orientationGuide} : {}),
    ...(structuredFacts ? {structuredFacts} : {}),
    ...(source.hmu2025Ref ? {hmu2025Ref: source.hmu2025Ref} : {}),
    ...(relatedConceptIds?.length ? {relatedConceptIds} : {}),
    details: mirroredDetails,
    ...(faceRegionRle ? {faceRegionRle} : {}),
    ...(triangleCount !== undefined ? {triangleCount} : {}),
  };
}
