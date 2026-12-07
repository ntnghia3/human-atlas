export const DEFAULT_PIN_OCCLUSION_THRESHOLD = 0.08;
export const DEFAULT_PIN_FADE_END = 0.28;

export interface PinOcclusionResult {
  dot: number;
  frontFacing: boolean;
  visible: boolean;
  opacity: number;
}

export function evaluatePinOcclusion(
  pinPos: readonly [number, number, number],
  pinNormal: readonly [number, number, number],
  cameraPos: readonly [number, number, number],
  threshold = DEFAULT_PIN_OCCLUSION_THRESHOLD,
  fadeEnd = DEFAULT_PIN_FADE_END,
): PinOcclusionResult {
  const vx = cameraPos[0] - pinPos[0];
  const vy = cameraPos[1] - pinPos[1];
  const vz = cameraPos[2] - pinPos[2];
  const vLen = Math.hypot(vx, vy, vz);

  const nx = pinNormal[0];
  const ny = pinNormal[1];
  const nz = pinNormal[2];
  const nLen = Math.hypot(nx, ny, nz);

  if (vLen < 1e-8 || nLen < 1e-8) {
    return {dot: 0, frontFacing: false, visible: false, opacity: 0};
  }

  const dot = (vx * nx + vy * ny + vz * nz) / (vLen * nLen);
  if (dot < threshold) {
    return {dot, frontFacing: false, visible: false, opacity: 0};
  }

  const span = Math.max(1e-4, fadeEnd - threshold);
  const t = Math.max(0, Math.min(1, (dot - threshold) / span));
  const opacity = t * t * (3 - 2 * t);
  return {
    dot,
    frontFacing: true,
    visible: opacity > 0.01,
    opacity,
  };
}

export function computeIdealCameraOffsetFromNormal(
  normal: readonly [number, number, number],
  distance: number,
): [number, number, number] {
  const len = Math.hypot(normal[0], normal[1], normal[2]);
  if (len < 1e-8) return [0, 0, distance];
  const scale = distance / len;
  return [
    Number((normal[0] * scale).toFixed(5)),
    Number((normal[1] * scale).toFixed(5)),
    Number((normal[2] * scale).toFixed(5)),
  ];
}

export function computeRegionCentroidAndNormal(
  positions: Float32Array,
  indices: Uint32Array | null,
  faceRegions: Uint16Array,
  regionCode: number,
): {pinLocalPos: [number, number, number]; pinNormal: [number, number, number]} | null {
  const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(positions.length / 9);
  const matching: number[] = [];
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let sumW = 0;
  let nSumX = 0;
  let nSumY = 0;
  let nSumZ = 0;

  for (let t = 0; t < triCount; t++) {
    if (faceRegions[t] !== regionCode) continue;
    matching.push(t);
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

    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;

    const cnx = uy * vz - uz * vy;
    const cny = uz * vx - ux * vz;
    const cnz = ux * vy - uy * vx;
    const area2 = Math.hypot(cnx, cny, cnz);
    const w = Math.max(1e-10, area2);

    sumX += ((ax + bx + cx) / 3) * w;
    sumY += ((ay + by + cy) / 3) * w;
    sumZ += ((az + bz + cz) / 3) * w;
    sumW += w;

    nSumX += cnx;
    nSumY += cny;
    nSumZ += cnz;
  }

  if (matching.length === 0 || sumW <= 0) return null;

  const avgX = sumX / sumW;
  const avgY = sumY / sumW;
  const avgZ = sumZ / sumW;

  // Snap to the closest matching triangle centroid so the pin sits directly on the surface.
  let bestX = avgX;
  let bestY = avgY;
  let bestZ = avgZ;
  let bestDistSq = Infinity;

  for (const t of matching) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const mx = (positions[i0 * 3] + positions[i1 * 3] + positions[i2 * 3]) / 3;
    const my = (positions[i0 * 3 + 1] + positions[i1 * 3 + 1] + positions[i2 * 3 + 1]) / 3;
    const mz = (positions[i0 * 3 + 2] + positions[i1 * 3 + 2] + positions[i2 * 3 + 2]) / 3;
    const dSq = (mx - avgX) ** 2 + (my - avgY) ** 2 + (mz - avgZ) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = mx;
      bestY = my;
      bestZ = mz;
    }
  }

  const nLen = Math.hypot(nSumX, nSumY, nSumZ);
  const pinNormal: [number, number, number] =
    nLen > 1e-8
      ? [
          Number((nSumX / nLen).toFixed(5)),
          Number((nSumY / nLen).toFixed(5)),
          Number((nSumZ / nLen).toFixed(5)),
        ]
      : [0, 0, 1];

  return {
    pinLocalPos: [
      Number(bestX.toFixed(6)),
      Number(bestY.toFixed(6)),
      Number(bestZ.toFixed(6)),
    ],
    pinNormal,
  };
}
