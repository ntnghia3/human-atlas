import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';

export const DEFAULT_MID_SAGITTAL_X = -0.000702;

/**
 * Load and parse public/models/atlas.json (or any compatible manifest path).
 */
export function loadAtlasManifest(atlasPath) {
  return JSON.parse(fs.readFileSync(atlasPath, 'utf8'));
}

/**
 * Save atlas manifest JSON cleanly.
 */
export function saveAtlasManifest(atlasPath, atlas) {
  fs.writeFileSync(atlasPath, JSON.stringify(atlas), 'utf8');
}

/**
 * Convert normalized signed Int16 normals ([-32767, 32767]) to Float32 ([-1, 1]).
 */
export function decodeNormalsFromInt16(normalsInt16) {
  const out = new Float32Array(normalsInt16.length);
  for (let i = 0; i < normalsInt16.length; i++) {
    out[i] = Math.max(-1, Math.min(1, normalsInt16[i] / 32767));
  }
  return out;
}

/**
 * Convert Float32 normals ([-1, 1]) to normalized signed Int16 ([-32767, 32767]).
 */
export function encodeNormalsToInt16(normalsFloat) {
  const out = new Int16Array(normalsFloat.length);
  for (let i = 0; i < normalsFloat.length; i++) {
    const v = Number.isFinite(normalsFloat[i]) ? normalsFloat[i] : 0;
    const clamped = v < -1 ? -1 : v > 1 ? 1 : v;
    out[i] = Math.round(clamped * 32767);
  }
  return out;
}

/**
 * Compute axis-aligned bounding box [[minX, minY, minZ], [maxX, maxY, maxZ]].
 */
export function computeBounds(positions) {
  if (!positions || positions.length < 3) {
    return [[0, 0, 0], [0, 0, 0]];
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return [[minX, minY, minZ], [maxX, maxY, maxZ]];
}

/**
 * Compute vertex centroid [cx, cy, cz].
 */
export function computeCentroid(positions) {
  const count = Math.floor(positions.length / 3);
  if (count === 0) return [0, 0, 0];
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < count; i++) {
    sx += positions[i * 3];
    sy += positions[i * 3 + 1];
    sz += positions[i * 3 + 2];
  }
  return [sx / count, sy / count, sz / count];
}

/**
 * Compute signed volume of a triangle mesh (sum of signed tetrahedra around centroid).
 * Positive for closed outward-wound right-handed meshes.
 */
export function computeSignedVolume(positions, indices) {
  const [cx, cy, cz] = computeCentroid(positions);
  let vol6 = 0;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const i0 = indices[t] * 3;
    const i1 = indices[t + 1] * 3;
    const i2 = indices[t + 2] * 3;
    const ax = positions[i0] - cx, ay = positions[i0 + 1] - cy, az = positions[i0 + 2] - cz;
    const bx = positions[i1] - cx, by = positions[i1 + 1] - cy, bz = positions[i1 + 2] - cz;
    const cxp = positions[i2] - cx, cyp = positions[i2 + 1] - cy, czp = positions[i2 + 2] - cz;
    vol6 +=
      ax * (by * czp - bz * cyp) +
      ay * (bz * cxp - bx * czp) +
      az * (bx * cyp - by * cxp);
  }
  return vol6 / 6;
}

/**
 * Measure boundary edge ratio (0 = completely closed watertight mesh).
 */
export function countOpenBoundaryEdges(indices) {
  const edgeCounts = new Map();
  const addEdge = (u, v) => {
    const a = u < v ? u : v;
    const b = u < v ? v : u;
    const key = `${a}:${b}`;
    edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
  };
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const i0 = indices[t], i1 = indices[t + 1], i2 = indices[t + 2];
    addEdge(i0, i1);
    addEdge(i1, i2);
    addEdge(i2, i0);
  }
  let boundary = 0;
  for (const c of edgeCounts.values()) {
    if (c === 1) boundary++;
  }
  return {boundaryEdges: boundary, totalEdges: edgeCounts.size};
}

/**
 * Check if triangle winding is consistent and outward-facing.
 * For mostly closed meshes (boundaryEdges / totalEdges < 0.05), flips all triangle
 * indices if signed volume is negative. Returns { indices, flipped, signedVolume }.
 */
export function ensureOutwardWinding(positions, indices) {
  const {boundaryEdges, totalEdges} = countOpenBoundaryEdges(indices);
  const signedVolume = computeSignedVolume(positions, indices);
  const out = new Uint32Array(indices);
  const isClosedEnough = totalEdges > 0 && boundaryEdges / totalEdges < 0.08;
  if (isClosedEnough && signedVolume < 0) {
    for (let t = 0; t + 2 < out.length; t += 3) {
      const tmp = out[t + 1];
      out[t + 1] = out[t + 2];
      out[t + 2] = tmp;
    }
    return {indices: out, flipped: true, signedVolume: -signedVolume};
  }
  return {indices: out, flipped: false, signedVolume};
}

/**
 * Compute area-weighted smooth vertex normals.
 */
export function computeSmoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const i0 = indices[t];
    const i1 = indices[t + 1];
    const i2 = indices[t + 2];
    const ax = positions[i0 * 3], ay = positions[i0 * 3 + 1], az = positions[i0 * 3 + 2];
    const ux = positions[i1 * 3] - ax, uy = positions[i1 * 3 + 1] - ay, uz = positions[i1 * 3 + 2] - az;
    const vx = positions[i2 * 3] - ax, vy = positions[i2 * 3 + 1] - ay, vz = positions[i2 * 3 + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (!Number.isFinite(nx + ny + nz)) continue;
    normals[i0 * 3] += nx; normals[i0 * 3 + 1] += ny; normals[i0 * 3 + 2] += nz;
    normals[i1 * 3] += nx; normals[i1 * 3 + 1] += ny; normals[i1 * 3 + 2] += nz;
    normals[i2 * 3] += nx; normals[i2 * 3 + 1] += ny; normals[i2 * 3 + 2] += nz;
  }
  const vertexCount = Math.floor(positions.length / 3);
  for (let i = 0; i < vertexCount; i++) {
    const ix = i * 3;
    const nx = normals[ix], ny = normals[ix + 1], nz = normals[ix + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      normals[ix] = nx / len;
      normals[ix + 1] = ny / len;
      normals[ix + 2] = nz / len;
    } else {
      normals[ix] = 0;
      normals[ix + 1] = 1;
      normals[ix + 2] = 0;
    }
  }
  return normals;
}

/**
 * Compute mean dot product between stored vertex normals and geometric triangle face normals.
 * Should be strongly positive (> 0.5) for properly oriented meshes.
 */
export function computeNormalOrientationScore(positions, normalsFloat, indices) {
  let sum = 0;
  let count = 0;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const i0 = indices[t], i1 = indices[t + 1], i2 = indices[t + 2];
    const ax = positions[i0 * 3], ay = positions[i0 * 3 + 1], az = positions[i0 * 3 + 2];
    const ux = positions[i1 * 3] - ax, uy = positions[i1 * 3 + 1] - ay, uz = positions[i1 * 3 + 2] - az;
    const vx = positions[i2 * 3] - ax, vy = positions[i2 * 3 + 1] - ay, vz = positions[i2 * 3 + 2] - az;
    const fnx = uy * vz - uz * vy;
    const fny = uz * vx - ux * vz;
    const fnz = ux * vy - uy * vx;
    const flen = Math.hypot(fnx, fny, fnz);
    if (flen < 1e-14) continue;
    const nx = (normalsFloat[i0 * 3] + normalsFloat[i1 * 3] + normalsFloat[i2 * 3]) / 3;
    const ny = (normalsFloat[i0 * 3 + 1] + normalsFloat[i1 * 3 + 1] + normalsFloat[i2 * 3 + 1]) / 3;
    const nz = (normalsFloat[i0 * 3 + 2] + normalsFloat[i1 * 3 + 2] + normalsFloat[i2 * 3 + 2]) / 3;
    const nlen = Math.hypot(nx, ny, nz);
    if (nlen < 1e-12) continue;
    sum += (fnx * nx + fny * ny + fnz * nz) / (flen * nlen);
    count++;
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Mirror a mesh cleanly across the sagittal plane x = xMid.
 * Flips triangle winding (i0, i1, i2) -> (i0, i2, i1) so outward faces stay outward,
 * and mirrors/recomputes clean normals.
 */
export function mirrorMeshAcrossX(mesh, xMid = DEFAULT_MID_SAGITTAL_X, {recomputeNormals = true} = {}) {
  const srcPos = mesh.positions;
  const srcIdx = mesh.indices;
  const positions = new Float32Array(srcPos.length);
  const vertexCount = Math.floor(srcPos.length / 3);
  for (let i = 0; i < vertexCount; i++) {
    positions[i * 3] = 2 * xMid - srcPos[i * 3];
    positions[i * 3 + 1] = srcPos[i * 3 + 1];
    positions[i * 3 + 2] = srcPos[i * 3 + 2];
  }

  // Flip winding order to maintain outward-facing orientation under reflection
  const indices = new Uint32Array(srcIdx.length);
  for (let t = 0; t + 2 < srcIdx.length; t += 3) {
    indices[t] = srcIdx[t];
    indices[t + 1] = srcIdx[t + 2];
    indices[t + 2] = srcIdx[t + 1];
  }

  let normalsFloat;
  if (recomputeNormals || (!mesh.normalsFloat && !mesh.normalsInt16)) {
    normalsFloat = computeSmoothNormals(positions, indices);
  } else {
    const srcNorm = mesh.normalsFloat ?? decodeNormalsFromInt16(mesh.normalsInt16);
    normalsFloat = new Float32Array(srcNorm.length);
    for (let i = 0; i < vertexCount; i++) {
      const ix = i * 3;
      const nx = -srcNorm[ix];
      const ny = srcNorm[ix + 1];
      const nz = srcNorm[ix + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      normalsFloat[ix] = nx / len;
      normalsFloat[ix + 1] = ny / len;
      normalsFloat[ix + 2] = nz / len;
    }
  }

  return {
    positions,
    normalsFloat,
    normalsInt16: encodeNormalsToInt16(normalsFloat),
    indices,
    vertexCount,
    indexCount: indices.length,
    bounds: computeBounds(positions),
  };
}

/**
 * Resolve chunk file path on disk from atlas.chunks[chunkIndex].url.
 */
export function resolveChunkFilePath(atlas, chunkIndex, modelsDir) {
  const chunk = atlas.chunks[chunkIndex];
  if (!chunk) throw new Error(`Invalid chunk index: ${chunkIndex}`);
  const filename = path.basename(chunk.url);
  return path.join(modelsDir, filename);
}

/**
 * Read all meshes stored in body-<chunkIndex>.bin in exact binary offset order.
 */
export function readChunkMeshes(atlas, chunkIndex, modelsDir) {
  const filePath = resolveChunkFilePath(atlas, chunkIndex, modelsDir);
  const raw = fs.readFileSync(filePath);
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const parts = atlas.parts
    .filter(p => p.chunk === chunkIndex)
    .sort((a, b) => a.positions - b.positions);

  return parts.map(part => {
    const positions = new Float32Array(ab, part.positions, part.vertexCount * 3).slice();
    const normalsInt16 = new Int16Array(ab, part.normals, part.vertexCount * 3).slice();
    const indices = new Uint32Array(ab, part.indices, part.indexCount).slice();
    return {
      part,
      partId: part.id,
      positions,
      normalsInt16,
      normalsFloat: decodeNormalsFromInt16(normalsInt16),
      indices,
      vertexCount: part.vertexCount,
      indexCount: part.indexCount,
      bounds: part.bounds,
    };
  });
}

/**
 * Read a single part mesh by partId, optionally reusing a chunk Buffer cache Map.
 */
export function readPartMesh(atlas, partId, modelsDir, chunkCache = null) {
  const part = atlas.parts.find(p => p.id === partId);
  if (!part) throw new Error(`Part not found in atlas: ${partId}`);
  let ab = chunkCache?.get(part.chunk);
  if (!ab) {
    const raw = fs.readFileSync(resolveChunkFilePath(atlas, part.chunk, modelsDir));
    ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    if (chunkCache) chunkCache.set(part.chunk, ab);
  }
  const positions = new Float32Array(ab, part.positions, part.vertexCount * 3).slice();
  const normalsInt16 = new Int16Array(ab, part.normals, part.vertexCount * 3).slice();
  const indices = new Uint32Array(ab, part.indices, part.indexCount).slice();
  return {
    part,
    partId: part.id,
    positions,
    normalsInt16,
    normalsFloat: decodeNormalsFromInt16(normalsInt16),
    indices,
    vertexCount: part.vertexCount,
    indexCount: part.indexCount,
    bounds: part.bounds,
  };
}

/**
 * Pack mesh entries into a single binary chunk Buffer following the exact
 * BodyParts3D / Human Atlas 4-byte-aligned format:
 *   positions: Float32Array (vertexCount * 3 * 4 bytes, 4-byte aligned)
 *   normals:   Int16Array   (vertexCount * 3 * 2 bytes, immediately follows positions)
 *   pad:       0 or 2 zero bytes to align indices to 4 bytes
 *   indices:   Uint32Array  (indexCount * 4 bytes, 4-byte aligned)
 */
export function packChunkBuffer(meshEntries, chunkIndex) {
  const layout = [];
  let cursor = 0;

  for (const entry of meshEntries) {
    const positions = entry.positions instanceof Float32Array
      ? entry.positions
      : new Float32Array(entry.positions);
    const indices = entry.indices instanceof Uint32Array
      ? entry.indices
      : new Uint32Array(entry.indices);
    if (positions.length % 3 !== 0) {
      throw new Error(`Part ${entry.part?.id ?? entry.id}: positions length ${positions.length} not divisible by 3`);
    }
    if (indices.length % 3 !== 0 || indices.length < 3) {
      throw new Error(`Part ${entry.part?.id ?? entry.id}: invalid indices length ${indices.length}`);
    }
    const vertexCount = positions.length / 3;
    const indexCount = indices.length;

    let normalsInt16;
    if (entry.normalsInt16) {
      normalsInt16 = entry.normalsInt16 instanceof Int16Array
        ? entry.normalsInt16
        : new Int16Array(entry.normalsInt16);
    } else if (entry.normalsFloat) {
      normalsInt16 = encodeNormalsToInt16(entry.normalsFloat);
    } else {
      normalsInt16 = encodeNormalsToInt16(computeSmoothNormals(positions, indices));
    }
    if (normalsInt16.length !== vertexCount * 3) {
      throw new Error(`Part ${entry.part?.id ?? entry.id}: normals length mismatch`);
    }

    // Validate finite positions and index range
    for (let i = 0; i < positions.length; i++) {
      if (!Number.isFinite(positions[i])) {
        throw new Error(`Part ${entry.part?.id ?? entry.id}: non-finite position at index ${i}`);
      }
    }
    for (let i = 0; i < indices.length; i++) {
      if (indices[i] >= vertexCount) {
        throw new Error(`Part ${entry.part?.id ?? entry.id}: index ${indices[i]} >= vertexCount ${vertexCount}`);
      }
    }

    const posOffset = cursor;
    const posBytes = vertexCount * 12;
    const normOffset = posOffset + posBytes;
    const normBytes = vertexCount * 6;
    const padBytes = (4 - ((normOffset + normBytes) % 4)) % 4;
    const idxOffset = normOffset + normBytes + padBytes;
    const idxBytes = indexCount * 4;
    cursor = idxOffset + idxBytes;

    const baseMeta = entry.part ?? {
      id: entry.id,
      name: entry.name,
      conceptId: entry.conceptId,
      system: entry.system,
    };
    const bounds = entry.preserveBounds && entry.bounds
      ? entry.bounds
      : computeBounds(positions);

    layout.push({
      positions,
      normalsInt16,
      indices,
      posOffset,
      normOffset,
      idxOffset,
      posBytes,
      normBytes,
      idxBytes,
      part: {
        ...baseMeta,
        chunk: chunkIndex ?? baseMeta.chunk,
        positions: posOffset,
        normals: normOffset,
        indices: idxOffset,
        vertexCount,
        indexCount,
        bounds,
      },
    });
  }

  const buffer = Buffer.alloc(cursor);
  for (const item of layout) {
    Buffer.from(item.positions.buffer, item.positions.byteOffset, item.positions.byteLength)
      .copy(buffer, item.posOffset);
    Buffer.from(item.normalsInt16.buffer, item.normalsInt16.byteOffset, item.normalsInt16.byteLength)
      .copy(buffer, item.normOffset);
    Buffer.from(item.indices.buffer, item.indices.byteOffset, item.indices.byteLength)
      .copy(buffer, item.idxOffset);
  }

  return {buffer, parts: layout.map(l => l.part)};
}

/**
 * Recalculate atlas.triangles strictly from atlas.parts.
 */
export function recalculateAtlasTriangles(atlas) {
  let tris = 0;
  for (const p of atlas.parts) tris += p.indexCount / 3;
  atlas.triangles = tris;
  return tris;
}

/**
 * Write a chunk buffer (+ optional level-9 gzip) and update atlas metadata
 * while preserving every existing partId not being explicitly replaced.
 */
export function writeChunkAndUpdateAtlas(
  atlas,
  chunkIndex,
  meshEntries,
  modelsDir,
  {compress = true, writeAtlas = true, atlasPath = null} = {},
) {
  const {buffer, parts} = packChunkBuffer(meshEntries, chunkIndex);
  const binName = `body-${chunkIndex}.bin`;
  const binUrl = `/models/${binName}`;
  const binPath = path.join(modelsDir, binName);
  fs.writeFileSync(binPath, buffer);

  const chunkMeta = {url: binUrl, bytes: buffer.length};
  if (compress) {
    const gz = gzipSync(buffer, {level: 9});
    const gzName = `${binName}.gz`;
    const gzPath = path.join(modelsDir, gzName);
    fs.writeFileSync(gzPath, gz);
    chunkMeta.gzip = `/models/${gzName}`;
    chunkMeta.gzipBytes = gz.length;
  }

  if (chunkIndex === atlas.chunks.length) {
    atlas.chunks.push(chunkMeta);
  } else if (chunkIndex < atlas.chunks.length) {
    atlas.chunks[chunkIndex] = chunkMeta;
  } else {
    throw new Error(`Chunk index ${chunkIndex} out of contiguous range (len=${atlas.chunks.length})`);
  }

  const indexById = new Map(atlas.parts.map((p, i) => [p.id, i]));
  for (const p of parts) {
    if (indexById.has(p.id)) {
      atlas.parts[indexById.get(p.id)] = p;
    } else {
      indexById.set(p.id, atlas.parts.length);
      atlas.parts.push(p);
    }
  }

  recalculateAtlasTriangles(atlas);

  if (writeAtlas) {
    saveAtlasManifest(atlasPath ?? path.join(modelsDir, 'atlas.json'), atlas);
  }

  return {chunkIndex, chunkMeta, parts};
}

/**
 * Append a new chunk body-<N>.bin (+ .gz) leaving all existing body-0..N-1.bin untouched.
 */
export function appendNewChunk(atlas, meshEntries, modelsDir, options = {}) {
  const chunkIndex = atlas.chunks.length;
  return writeChunkAndUpdateAtlas(atlas, chunkIndex, meshEntries, modelsDir, options);
}
