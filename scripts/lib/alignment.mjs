/**
 * Exact 3D Similarity Alignment (Horn 1987 quaternion method + Jacobi eigensolver)
 * and Regional Bone-Anchored Alignment between Z-Anatomy and BodyParts3D (atlas.json).
 */

function jacobiEigen4x4(M) {
  // M is symmetric 4x4 array of arrays; returns { values, vectors (columns) }
  const A = M.map(r => r.slice());
  const V = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
  for (let iter = 0; iter < 50; iter++) {
    let p = 0, q = 1, maxOff = 0;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const val = Math.abs(A[i][j]);
        if (val > maxOff) { maxOff = val; p = i; q = j; }
      }
    }
    if (maxOff < 1e-14) break;
    const diff = A[q][q] - A[p][p];
    const t = Math.abs(A[p][q]) < Math.abs(diff) * 1e-15
      ? A[p][q] / diff
      : (diff >= 0 ? 1 : -1) / (Math.abs(diff / (2 * A[p][q])) + Math.hypot(diff / (2 * A[p][q]), 1));
    const c = 1 / Math.hypot(1, t);
    const s = t * c;
    const app = A[p][p], aqq = A[q][q], apq = A[p][q];
    A[p][p] = app - t * apq;
    A[q][q] = aqq + t * apq;
    A[p][q] = 0; A[q][p] = 0;
    for (let k = 0; k < 4; k++) {
      if (k !== p && k !== q) {
        const akp = A[k][p], akq = A[k][q];
        A[k][p] = c * akp - s * akq; A[p][k] = A[k][p];
        A[k][q] = s * akp + c * akq; A[q][k] = A[k][q];
      }
      const vkp = V[k][p], vkq = V[k][q];
      V[k][p] = c * vkp - s * vkq;
      V[k][q] = s * vkp + c * vkq;
    }
  }
  const values = [A[0][0], A[1][1], A[2][2], A[3][3]];
  let maxIdx = 0;
  for (let i = 1; i < 4; i++) if (values[i] > values[maxIdx]) maxIdx = i;
  const bestVec = [V[0][maxIdx], V[1][maxIdx], V[2][maxIdx], V[3][maxIdx]];
  return {values, bestEigenvalue: values[maxIdx], bestQuaternion: bestVec};
}

function quatToMat3(q) {
  const [w, x, y, z] = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

/**
 * Fit exact 3D similarity transform dst ≈ s * R * src + t with det(R) = +1.
 */
export function fitSimilarityTransform(srcPts, dstPts, {allowRotation = true, minScale = 0.75, maxScale = 1.3} = {}) {
  const n = srcPts.length;
  if (n === 0) throw new Error('fitSimilarityTransform requires at least 1 point pair.');
  const ms = [0, 0, 0], md = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      ms[k] += srcPts[i][k];
      md[k] += dstPts[i][k];
    }
  }
  for (let k = 0; k < 3; k++) { ms[k] /= n; md[k] /= n; }

  let R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  let s = 1;
  if (n >= 3 && allowRotation) {
    let Sxx = 0, Sxy = 0, Sxz = 0;
    let Syx = 0, Syy = 0, Syz = 0;
    let Szx = 0, Szy = 0, Szz = 0;
    let varSrc = 0;
    for (let i = 0; i < n; i++) {
      const px = srcPts[i][0] - ms[0], py = srcPts[i][1] - ms[1], pz = srcPts[i][2] - ms[2];
      const qx = dstPts[i][0] - md[0], qy = dstPts[i][1] - md[1], qz = dstPts[i][2] - md[2];
      Sxx += px * qx; Sxy += px * qy; Sxz += px * qz;
      Syx += py * qx; Syy += py * qy; Syz += py * qz;
      Szx += pz * qx; Szy += pz * qy; Szz += pz * qz;
      varSrc += px * px + py * py + pz * pz;
    }
    const N = [
      [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
      [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
      [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
      [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
    ];
    const {bestQuaternion} = jacobiEigen4x4(N);
    R = quatToMat3(bestQuaternion);
    let num = 0;
    for (let i = 0; i < n; i++) {
      const px = srcPts[i][0] - ms[0], py = srcPts[i][1] - ms[1], pz = srcPts[i][2] - ms[2];
      const rx = R[0][0] * px + R[0][1] * py + R[0][2] * pz;
      const ry = R[1][0] * px + R[1][1] * py + R[1][2] * pz;
      const rz = R[2][0] * px + R[2][1] * py + R[2][2] * pz;
      num += rx * (dstPts[i][0] - md[0]) + ry * (dstPts[i][1] - md[1]) + rz * (dstPts[i][2] - md[2]);
    }
    s = varSrc > 1e-12 ? Math.max(minScale, Math.min(maxScale, num / varSrc)) : 1;
  } else if (n >= 2) {
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        num += (srcPts[i][k] - ms[k]) * (dstPts[i][k] - md[k]);
        den += (srcPts[i][k] - ms[k]) ** 2;
      }
    }
    s = den > 1e-12 ? Math.max(minScale, Math.min(maxScale, num / den)) : 1;
  }

  const rms = [
    R[0][0] * ms[0] + R[0][1] * ms[1] + R[0][2] * ms[2],
    R[1][0] * ms[0] + R[1][1] * ms[1] + R[1][2] * ms[2],
    R[2][0] * ms[0] + R[2][1] * ms[1] + R[2][2] * ms[2],
  ];
  const t = [md[0] - s * rms[0], md[1] - s * rms[1], md[2] - s * rms[2]];

  let sq = 0;
  const perPointErrMm = [];
  for (let i = 0; i < n; i++) {
    const mp = applyTransformPoint({s, R, t}, srcPts[i]);
    const errMm = Math.hypot(mp[0] - dstPts[i][0], mp[1] - dstPts[i][1], mp[2] - dstPts[i][2]) * 1000;
    sq += errMm * errMm;
    perPointErrMm.push(Number(errMm.toFixed(2)));
  }

  return {s, R, t, rmseMm: Number(Math.sqrt(sq / n).toFixed(2)), perPointErrMm};
}

export function applyTransformPoint(xf, p) {
  const {s, R, t} = xf;
  return [
    s * (R[0][0] * p[0] + R[0][1] * p[1] + R[0][2] * p[2]) + t[0],
    s * (R[1][0] * p[0] + R[1][1] * p[1] + R[1][2] * p[2]) + t[1],
    s * (R[2][0] * p[0] + R[2][1] * p[1] + R[2][2] * p[2]) + t[2],
  ];
}

export function applyTransformToPositions(xf, positions) {
  const {s, R, t} = xf;
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    out[i] = s * (R[0][0] * x + R[0][1] * y + R[0][2] * z) + t[0];
    out[i + 1] = s * (R[1][0] * x + R[1][1] * y + R[1][2] * z) + t[1];
    out[i + 2] = s * (R[2][0] * x + R[2][1] * y + R[2][2] * z) + t[2];
  }
  return out;
}

/**
 * Piecewise vertical (Y) affine offset alignment for elongated axial structures (spinal ligaments)
 * so every vertebral level hugs the BodyParts3D spine with sub-millimeter centerline fidelity.
 */
export function applyPiecewiseSpineAlignment(positions, samples) {
  return applyPiecewiseAxisAlignment(positions, samples);
}

/**
 * Piecewise vertical (Y) affine offset alignment for any elongated anatomical chain
 * (spine C1-S1, upper limb clavicle-hand, lower limb hip-foot).
 */
export function applyPiecewiseAxisAlignment(positions, samples) {
  // samples: sorted by srcY: [{ srcY, srcX, srcZ, dstY, dstX, dstZ }]
  const sorted = [...samples].sort((a, b) => a.srcY - b.srcY);
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    let dx, dy, dz;
    if (y <= sorted[0].srcY) {
      dx = sorted[0].dstX - sorted[0].srcX;
      dy = sorted[0].dstY - sorted[0].srcY;
      dz = sorted[0].dstZ - sorted[0].srcZ;
    } else if (y >= sorted[sorted.length - 1].srcY) {
      const last = sorted[sorted.length - 1];
      dx = last.dstX - last.srcX;
      dy = last.dstY - last.srcY;
      dz = last.dstZ - last.srcZ;
    } else {
      let lo = 0;
      for (let k = 0; k < sorted.length - 1; k++) {
        if (y >= sorted[k].srcY && y <= sorted[k + 1].srcY) { lo = k; break; }
      }
      const a = sorted[lo], b = sorted[lo + 1];
      const alpha = (y - a.srcY) / Math.max(b.srcY - a.srcY, 1e-8);
      dx = (a.dstX - a.srcX) * (1 - alpha) + (b.dstX - b.srcX) * alpha;
      dy = (a.dstY - a.srcY) * (1 - alpha) + (b.dstY - b.srcY) * alpha;
      dz = (a.dstZ - a.srcZ) * (1 - alpha) + (b.dstZ - b.srcZ) * alpha;
    }
    out[i] = x + dx;
    out[i + 1] = y + dy;
    out[i + 2] = z + dz;
  }
  return out;
}

/**
 * Fit an anisotropic per-axis box alignment for tight local anatomical compartments
 * (e.g., knee joint capsule/cruciates/menisci bounded by distal femur + proximal tibia + patella).
 */
export function fitAnisotropicBoneFit(srcPts, dstPts) {
  const n = srcPts.length;
  const ms = [0, 0, 0], md = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { ms[k] += srcPts[i][k]; md[k] += dstPts[i][k]; }
  }
  for (let k = 0; k < 3; k++) { ms[k] /= n; md[k] /= n; }
  const scale = [1, 1, 1];
  for (let k = 0; k < 3; k++) {
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) {
      num += (srcPts[i][k] - ms[k]) * (dstPts[i][k] - md[k]);
      den += (srcPts[i][k] - ms[k]) ** 2;
    }
    if (den > 1e-6) {
      scale[k] = Math.max(0.82, Math.min(1.22, num / den));
    }
  }
  const t = [md[0] - scale[0] * ms[0], md[1] - scale[1] * ms[1], md[2] - scale[2] * ms[2]];
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const px = scale[0] * srcPts[i][0] + t[0];
    const py = scale[1] * srcPts[i][1] + t[1];
    const pz = scale[2] * srcPts[i][2] + t[2];
    sq += ((px - dstPts[i][0]) ** 2 + (py - dstPts[i][1]) ** 2 + (pz - dstPts[i][2]) ** 2) * 1e6;
  }
  return {type: 'aniso', scale, t, rmseMm: Number(Math.sqrt(sq / n).toFixed(2))};
}

export function applyAnisotropicToPositions(xf, positions) {
  const {scale, t} = xf;
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    out[i] = scale[0] * positions[i] + t[0];
    out[i + 1] = scale[1] * positions[i + 1] + t[1];
    out[i + 2] = scale[2] * positions[i + 2] + t[2];
  }
  return out;
}

/**
 * Extract centroid of a positions Float32Array, optionally filtered to a Y fraction range.
 */
export function positionsCentroid(positions, yMinFrac = 0, yMaxFrac = 1) {
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    if (positions[i] < minY) minY = positions[i];
    if (positions[i] > maxY) maxY = positions[i];
  }
  const lo = minY + (maxY - minY) * yMinFrac;
  const hi = minY + (maxY - minY) * yMaxFrac;
  let sx = 0, sy = 0, sz = 0, n = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1];
    if (y >= lo && y <= hi) {
      sx += positions[i];
      sy += y;
      sz += positions[i + 2];
      n++;
    }
  }
  if (n === 0) return null;
  return [sx / n, sy / n, sz / n];
}

/**
 * Extract centroid + 6 axis-aligned bounding-box extrema from a bone slice.
 */
export function boneAnchorPoints(positions, yMinFrac = 0, yMaxFrac = 1) {
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    if (positions[i] < minY) minY = positions[i];
    if (positions[i] > maxY) maxY = positions[i];
  }
  const lo = minY + (maxY - minY) * yMinFrac;
  const hi = minY + (maxY - minY) * yMaxFrac;
  let bx0 = Infinity, by0 = Infinity, bz0 = Infinity;
  let bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
  let sx = 0, sy = 0, sz = 0, n = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (y < lo || y > hi) continue;
    sx += x; sy += y; sz += z; n++;
    if (x < bx0) bx0 = x; if (y < by0) by0 = y; if (z < bz0) bz0 = z;
    if (x > bx1) bx1 = x; if (y > by1) by1 = y; if (z > bz1) bz1 = z;
  }
  if (n === 0) return null;
  const cx = sx / n, cy = sy / n, cz = sz / n;
  return [
    [cx, cy, cz],
    [bx0, cy, cz],
    [bx1, cy, cz],
    [cx, by0, cz],
    [cx, by1, cz],
    [cx, cy, bz0],
    [cx, cy, bz1],
  ];
}
