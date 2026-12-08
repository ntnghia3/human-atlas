export interface TriangleMeshGraph {
  triangleCount: number;
  centroids: Float32Array;
  normals: Float32Array;
  neighbors: Int32Array;
}

function vertexQuantKey(x: number, y: number, z: number): string {
  return `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function buildTriangleAdjacency(
  positions: Float32Array,
  indices: Uint32Array | null,
): TriangleMeshGraph {
  const triangleCount = indices
    ? Math.floor(indices.length / 3)
    : Math.floor(positions.length / 9);
  const centroids = new Float32Array(triangleCount * 3);
  const normals = new Float32Array(triangleCount * 3);
  const neighbors = new Int32Array(triangleCount * 3);
  neighbors.fill(-1);

  const canonicalVertexIds = new Map<string, number>();
  let nextCanonicalId = 0;
  const getCanonicalVertex = (vertIdx: number): number => {
    const x = positions[vertIdx * 3];
    const y = positions[vertIdx * 3 + 1];
    const z = positions[vertIdx * 3 + 2];
    const key = vertexQuantKey(x, y, z);
    let cid = canonicalVertexIds.get(key);
    if (cid === undefined) {
      cid = nextCanonicalId++;
      canonicalVertexIds.set(key, cid);
    }
    return cid;
  };

  // Edge -> first { tri, edgeSlot }
  const edgeOwner = new Map<string, {tri: number; slot: number}>();

  for (let t = 0; t < triangleCount; t++) {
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
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen > 1e-10) {
      normals[t * 3] = nx / nLen;
      normals[t * 3 + 1] = ny / nLen;
      normals[t * 3 + 2] = nz / nLen;
    } else {
      normals[t * 3 + 2] = 1;
    }

    const c0 = getCanonicalVertex(i0);
    const c1 = getCanonicalVertex(i1);
    const c2 = getCanonicalVertex(i2);
    // Slot 0 = edge opposite v0 (v1-v2), Slot 1 = opposite v1 (v2-v0), Slot 2 = opposite v2 (v0-v1)
    const edges: [number, number, number][] = [
      [c1, c2, 0],
      [c2, c0, 1],
      [c0, c1, 2],
    ];
    for (const [ea, eb, slot] of edges) {
      if (ea === eb) continue;
      const key = edgeKey(ea, eb);
      const prev = edgeOwner.get(key);
      if (prev === undefined) {
        edgeOwner.set(key, {tri: t, slot});
      } else {
        neighbors[t * 3 + slot] = prev.tri;
        if (neighbors[prev.tri * 3 + prev.slot] === -1) {
          neighbors[prev.tri * 3 + prev.slot] = t;
        }
      }
    }
  }

  return {triangleCount, centroids, normals, neighbors};
}

export function paintTrianglesInRadius(
  graph: TriangleMeshGraph,
  hitPoint: readonly [number, number, number],
  seedTriIndex: number,
  radius: number,
  maxAngleDeg: number,
  regionCode: number,
  faceRegions: Uint16Array,
): number {
  const {triangleCount, centroids, normals, neighbors} = graph;
  if (seedTriIndex < 0 || seedTriIndex >= triangleCount) return 0;

  const rSq = radius * radius;
  const minDot = Math.cos((Math.max(1, Math.min(180, maxAngleDeg)) * Math.PI) / 180);
  const snx = normals[seedTriIndex * 3];
  const sny = normals[seedTriIndex * 3 + 1];
  const snz = normals[seedTriIndex * 3 + 2];

  const visited = new Uint8Array(triangleCount);
  const queue: number[] = [seedTriIndex];
  visited[seedTriIndex] = 1;

  let modified = 0;
  let head = 0;
  while (head < queue.length) {
    const t = queue[head++];
    if (faceRegions[t] !== regionCode) {
      faceRegions[t] = regionCode;
      modified++;
    }

    for (let slot = 0; slot < 3; slot++) {
      const nb = neighbors[t * 3 + slot];
      if (nb < 0 || visited[nb]) continue;
      visited[nb] = 1;

      const dx = centroids[nb * 3] - hitPoint[0];
      const dy = centroids[nb * 3 + 1] - hitPoint[1];
      const dz = centroids[nb * 3 + 2] - hitPoint[2];
      if (dx * dx + dy * dy + dz * dz > rSq) continue;

      const dot =
        normals[nb * 3] * snx +
        normals[nb * 3 + 1] * sny +
        normals[nb * 3 + 2] * snz;
      if (dot < minDot) continue;

      queue.push(nb);
    }
  }

  return modified;
}

export function angleAwareFloodFill(
  graph: TriangleMeshGraph,
  seedTriIndex: number,
  maxDihedralDeg: number,
  regionCode: number,
  faceRegions: Uint16Array,
  maxTriangles = 25000,
): number {
  const {triangleCount, normals, neighbors} = graph;
  if (seedTriIndex < 0 || seedTriIndex >= triangleCount) return 0;

  const minDot = Math.cos((Math.max(0.5, Math.min(179, maxDihedralDeg)) * Math.PI) / 180);
  const visited = new Uint8Array(triangleCount);
  const queue: number[] = [seedTriIndex];
  visited[seedTriIndex] = 1;

  let modified = 0;
  let head = 0;
  while (head < queue.length && queue.length <= maxTriangles) {
    const t = queue[head++];
    if (faceRegions[t] !== regionCode) {
      faceRegions[t] = regionCode;
      modified++;
    }

    const tnx = normals[t * 3];
    const tny = normals[t * 3 + 1];
    const tnz = normals[t * 3 + 2];

    for (let slot = 0; slot < 3; slot++) {
      const nb = neighbors[t * 3 + slot];
      if (nb < 0 || visited[nb]) continue;

      const dot =
        normals[nb * 3] * tnx +
        normals[nb * 3 + 1] * tny +
        normals[nb * 3 + 2] * tnz;
      if (dot < minDot) continue;

      visited[nb] = 1;
      queue.push(nb);
    }
  }

  return modified;
}

export function computeBorderEdgeAttributes(
  graph: TriangleMeshGraph,
  faceRegions: Uint16Array,
): Float32Array {
  const {triangleCount, neighbors} = graph;
  const out = new Float32Array(triangleCount * 9);

  for (let t = 0; t < triangleCount; t++) {
    const code = faceRegions[t] ?? 0;
    if (code === 0) continue;

    const e0 =
      neighbors[t * 3] < 0 || (faceRegions[neighbors[t * 3]] ?? 0) !== code ? 1 : 0;
    const e1 =
      neighbors[t * 3 + 1] < 0 || (faceRegions[neighbors[t * 3 + 1]] ?? 0) !== code
        ? 1
        : 0;
    const e2 =
      neighbors[t * 3 + 2] < 0 || (faceRegions[neighbors[t * 3 + 2]] ?? 0) !== code
        ? 1
        : 0;

    if (e0 === 0 && e1 === 0 && e2 === 0) continue;

    const base = t * 9;
    for (let v = 0; v < 3; v++) {
      out[base + v * 3] = e0;
      out[base + v * 3 + 1] = e1;
      out[base + v * 3 + 2] = e2;
    }
  }

  return out;
}
