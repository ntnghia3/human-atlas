import fs from 'node:fs';
import {
  computeBounds,
  computeSmoothNormals,
  countOpenBoundaryEdges,
  ensureOutwardWinding,
} from './atlas-binary.mjs';

const ATTACHMENT_SUFFIX_RE = /(\.(i|j|t|ol|or|el|er|o\d+[lr]|e\d+[lr])|-txt)$/i;

/**
 * Pure Node.js reader for uncompressed Blender 3.x (.blend) files using DNA1 SDNA.
 * Correctly scopes DATA blocks to their immediately preceding non-DATA ID block
 * to avoid Blender heap address reuse collisions.
 */
export function openBlendFile(blendPath) {
  const buf = fs.readFileSync(blendPath);
  const magic = buf.subarray(0, 7).toString('ascii');
  if (magic !== 'BLENDER') {
    throw new Error(`Not an uncompressed .blend file (magic="${magic}"). Install Blender or decompress first.`);
  }
  const ptrSize = buf[7] === 0x2d ? 8 : 4;
  if (ptrSize !== 8) {
    throw new Error('Only 64-bit .blend files are supported by blend-reader.mjs.');
  }
  const isLittleEndian = buf[8] === 0x76;
  if (!isLittleEndian) {
    throw new Error('Only little-endian .blend files are supported by blend-reader.mjs.');
  }

  let off = 12;
  let dnaBuf = null;
  const blocks = [];
  while (off + 24 <= buf.length) {
    const code = buf.subarray(off, off + 4).toString('ascii').replace(/\0+$/, '');
    const len = buf.readInt32LE(off + 4);
    const addr = buf.readBigUInt64LE(off + 8);
    const sdna = buf.readInt32LE(off + 16);
    const count = buf.readInt32LE(off + 20);
    const rec = {code, len, addr, sdna, count, dataOff: off + 24};
    if (code === 'DNA1') {
      dnaBuf = buf.subarray(off + 24, off + 24 + len);
    } else {
      blocks.push(rec);
    }
    if (code === 'ENDB') break;
    off += 24 + len;
  }
  if (!dnaBuf) throw new Error('DNA1 block missing from .blend file.');

  // Parse SDNA table
  let p = 8; // skip 'SDNANAME'
  const numNames = dnaBuf.readInt32LE(p); p += 4;
  const names = [];
  for (let i = 0; i < numNames; i++) {
    let e = p;
    while (dnaBuf[e] !== 0) e++;
    names.push(dnaBuf.subarray(p, e).toString('ascii'));
    p = e + 1;
  }
  p = (p + 3) & ~3;
  p += 4; // 'TYPE'
  const numTypes = dnaBuf.readInt32LE(p); p += 4;
  const types = [];
  for (let i = 0; i < numTypes; i++) {
    let e = p;
    while (dnaBuf[e] !== 0) e++;
    types.push(dnaBuf.subarray(p, e).toString('ascii'));
    p = e + 1;
  }
  p = (p + 3) & ~3;
  p += 4; // 'TLEN'
  const tlens = [];
  for (let i = 0; i < numTypes; i++) {
    tlens.push(dnaBuf.readInt16LE(p));
    p += 2;
  }
  p = (p + 3) & ~3;
  p += 4; // 'STRC'
  const numStrc = dnaBuf.readInt32LE(p); p += 4;
  const structs = [];
  const S = {};
  for (let i = 0; i < numStrc; i++) {
    const typeIdx = dnaBuf.readInt16LE(p); p += 2;
    const nf = dnaBuf.readInt16LE(p); p += 2;
    const fields = [];
    let foff = 0;
    for (let j = 0; j < nf; j++) {
      const ft = dnaBuf.readInt16LE(p); p += 2;
      const fn = dnaBuf.readInt16LE(p); p += 2;
      const nameStr = names[fn];
      const elemSize = (nameStr.startsWith('*') || nameStr.startsWith('(*')) ? 8 : tlens[ft];
      let arrLen = 1;
      const m = nameStr.match(/\[(\d+)\]/g);
      if (m) for (const x of m) arrLen *= parseInt(x.slice(1, -1), 10);
      const cleanName = nameStr.replace(/^\*+/, '').replace(/\[.*$/, '');
      fields.push({name: cleanName, type: types[ft], offset: foff, size: elemSize * arrLen});
      foff += elemSize * arrLen;
    }
    const st = {
      index: i,
      name: types[typeIdx],
      size: tlens[typeIdx],
      fields,
      byName: Object.fromEntries(fields.map(f => [f.name, f])),
    };
    structs.push(st);
    S[st.name] = st;
  }

  // Scope DATA blocks to their immediately preceding non-DATA ID block!
  const idByAddr = new Map();
  const ownedData = new Map();
  let currentOwner = null;
  for (const b of blocks) {
    if (b.code !== 'DATA') {
      currentOwner = b;
      if (b.addr !== 0n) idByAddr.set(b.addr, b);
      ownedData.set(b, new Map());
    } else if (currentOwner && b.addr !== 0n) {
      ownedData.get(currentOwner).set(b.addr, b);
    }
  }

  const nameOff = S.ID.byName.name.offset;
  const obS = S.Object;
  const meS = S.Mesh;
  const grS = S.Collection;

  function readIdName(block) {
    return buf
      .subarray(block.dataOff + nameOff, block.dataOff + nameOff + 66)
      .toString('utf8')
      .split('\0')[0]
      .slice(2);
  }

  // Parse GR (Collection) membership paths
  const colPathsByObName = new Map();
  const colBlocks = blocks.filter(b => b.code === 'GR');
  const colByAddr = new Map(colBlocks.map(b => [b.addr, b]));
  const childColAddrs = new Set();
  const colChildrenMap = new Map();
  const colObsMap = new Map();

  for (const cb of colBlocks) {
    const cname = readIdName(cb);
    const data = ownedData.get(cb);
    const children = [];
    if (grS?.byName.children) {
      let cptr = buf.readBigUInt64LE(cb.dataOff + grS.byName.children.offset);
      while (cptr !== 0n) {
        const node = data.get(cptr);
        if (!node) break;
        const targetPtr = buf.readBigUInt64LE(node.dataOff + S.CollectionChild.byName.collection.offset);
        if (targetPtr !== 0n && colByAddr.has(targetPtr)) {
          children.push(targetPtr);
          childColAddrs.add(targetPtr);
        }
        cptr = buf.readBigUInt64LE(node.dataOff);
      }
    }
    colChildrenMap.set(cb.addr, children);

    const obNames = [];
    if (grS?.byName.gobject) {
      let optr = buf.readBigUInt64LE(cb.dataOff + grS.byName.gobject.offset);
      while (optr !== 0n) {
        const node = data.get(optr);
        if (!node) break;
        const obPtr = buf.readBigUInt64LE(node.dataOff + S.CollectionObject.byName.ob.offset);
        const obBlock = idByAddr.get(obPtr);
        if (obBlock) obNames.push(readIdName(obBlock));
        optr = buf.readBigUInt64LE(node.dataOff);
      }
    }
    colObsMap.set(cb.addr, {name: cname, obNames});
  }

  function walkCol(addr, prefix) {
    const info = colObsMap.get(addr);
    if (!info) return;
    const pathLabel = prefix ? `${prefix} / ${info.name}` : info.name;
    for (const on of info.obNames) {
      let arr = colPathsByObName.get(on);
      if (!arr) {
        arr = [];
        colPathsByObName.set(on, arr);
      }
      arr.push(pathLabel);
    }
    for (const ch of colChildrenMap.get(addr) || []) {
      walkCol(ch, pathLabel);
    }
  }
  for (const cb of colBlocks) {
    if (!childColAddrs.has(cb.addr)) walkCol(cb.addr, '');
  }

  // Index mesh OB blocks and curve OB blocks
  const meshObByName = new Map();
  const meshObs = [];
  const curveObByName = new Map();
  const curveObs = [];
  for (const b of blocks) {
    if (b.code !== 'OB') continue;
    const obType = buf.readInt16LE(b.dataOff + obS.byName.type.offset);
    const obName = readIdName(b);
    if (obType === 1) {
      meshObByName.set(obName, b);
      meshObs.push({obName, block: b});
    } else if (obType === 2) {
      curveObByName.set(obName, b);
      curveObs.push({obName, block: b});
    }
  }

  function readModifiers(obBlock) {
    const data = ownedData.get(obBlock);
    const mods = [];
    let mptr = buf.readBigUInt64LE(obBlock.dataOff + obS.byName.modifiers.offset);
    while (mptr !== 0n) {
      const mb = data.get(mptr);
      if (!mb) break;
      const structName = structs[mb.sdna]?.name ?? 'UnknownModifier';
      const flag = buf.readInt16LE(mb.dataOff + S.ModifierData.byName.flag.offset);
      const mode = buf.readInt32LE(mb.dataOff + S.ModifierData.byName.mode.offset);
      const enabled = (mode & 1) !== 0; // eModifierMode_Realtime
      const modInfo = {type: structName, enabled, flag, mode};
      if (structName === 'SolidifyModifierData' && S.SolidifyModifierData) {
        modInfo.thickness = buf.readFloatLE(mb.dataOff + S.SolidifyModifierData.byName.offset.offset);
        modInfo.offsetFac = buf.readFloatLE(mb.dataOff + S.SolidifyModifierData.byName.offset_fac.offset);
      } else if (structName === 'SubsurfModifierData' && S.SubsurfModifierData) {
        modInfo.levels = buf.readInt16LE(mb.dataOff + S.SubsurfModifierData.byName.levels.offset);
        modInfo.renderLevels = buf.readInt16LE(mb.dataOff + S.SubsurfModifierData.byName.renderLevels.offset);
      } else if (structName === 'MirrorModifierData' && S.MirrorModifierData) {
        modInfo.flag = buf.readInt16LE(mb.dataOff + S.MirrorModifierData.byName.flag.offset);
      }
      mods.push(modInfo);
      mptr = buf.readBigUInt64LE(mb.dataOff);
    }
    return mods;
  }

  function readWorldMatrix(obBlock) {
    const mo = obS.byName.obmat.offset;
    const mat = new Float64Array(16);
    for (let i = 0; i < 16; i++) {
      mat[i] = buf.readFloatLE(obBlock.dataOff + mo + i * 4);
    }
    return mat;
  }

  function readRawMeshGeometry(obName) {
    const obBlock = meshObByName.get(obName);
    if (!obBlock) return null;
    const meBlock = idByAddr.get(buf.readBigUInt64LE(obBlock.dataOff + obS.byName.data.offset));
    if (!meBlock) return null;
    const meData = ownedData.get(meBlock);
    const totvert = buf.readInt32LE(meBlock.dataOff + meS.byName.totvert.offset);
    const totpoly = buf.readInt32LE(meBlock.dataOff + meS.byName.totpoly.offset);
    if (totvert <= 0 || totpoly <= 0) return null;

    const mat = readWorldMatrix(obBlock);

    // Read vertex positions in Y-up world coordinates (x, z, -y)
    let rawVerts = null;
    const mvertBlock = meData.get(buf.readBigUInt64LE(meBlock.dataOff + meS.byName.mvert.offset));
    if (mvertBlock && structs[mvertBlock.sdna]?.name === 'MVert') {
      const stride = S.MVert.size;
      rawVerts = new Float32Array(totvert * 3);
      for (let i = 0; i < totvert; i++) {
        const vo = mvertBlock.dataOff + i * stride;
        const vx = buf.readFloatLE(vo);
        const vy = buf.readFloatLE(vo + 4);
        const vz = buf.readFloatLE(vo + 8);
        const wx = mat[0] * vx + mat[4] * vy + mat[8] * vz + mat[12];
        const wy = mat[1] * vx + mat[5] * vy + mat[9] * vz + mat[13];
        const wz = mat[2] * vx + mat[6] * vy + mat[10] * vz + mat[14];
        // Convert Blender Z-up (+X Left, -Y Anterior, +Z Up) -> Three.js Y-up (+X Left, +Y Up, +Z Anterior)
        rawVerts[i * 3] = wx;
        rawVerts[i * 3 + 1] = wz;
        rawVerts[i * 3 + 2] = -wy;
      }
    } else if (S.CustomData && S.CustomDataLayer) {
      const cdBase = meBlock.dataOff + meS.byName.vdata.offset;
      const totLayers = buf.readInt32LE(cdBase + S.CustomData.byName.totlayer.offset);
      const layersBlock = meData.get(buf.readBigUInt64LE(cdBase + S.CustomData.byName.layers.offset));
      if (layersBlock) {
        for (let l = 0; l < totLayers; l++) {
          const lo = layersBlock.dataOff + l * S.CustomDataLayer.size;
          const lname = buf
            .subarray(lo + S.CustomDataLayer.byName.name.offset, lo + S.CustomDataLayer.byName.name.offset + 64)
            .toString('utf8')
            .split('\0')[0];
          if (lname !== 'position') continue;
          const posBlock = meData.get(buf.readBigUInt64LE(lo + S.CustomDataLayer.byName.data.offset));
          if (!posBlock) continue;
          rawVerts = new Float32Array(totvert * 3);
          for (let i = 0; i < totvert; i++) {
            const vo = posBlock.dataOff + i * 12;
            const vx = buf.readFloatLE(vo);
            const vy = buf.readFloatLE(vo + 4);
            const vz = buf.readFloatLE(vo + 8);
            const wx = mat[0] * vx + mat[4] * vy + mat[8] * vz + mat[12];
            const wy = mat[1] * vx + mat[5] * vy + mat[9] * vz + mat[13];
            const wz = mat[2] * vx + mat[6] * vy + mat[10] * vz + mat[14];
            rawVerts[i * 3] = wx;
            rawVerts[i * 3 + 1] = wz;
            rawVerts[i * 3 + 2] = -wy;
          }
          break;
        }
      }
    }
    if (!rawVerts) return null;

    // Read polygons & loops
    const mpolyBlock = meData.get(buf.readBigUInt64LE(meBlock.dataOff + meS.byName.mpoly.offset));
    const mloopBlock = meData.get(buf.readBigUInt64LE(meBlock.dataOff + meS.byName.mloop.offset));
    if (!mpolyBlock || !mloopBlock) return null;
    const pStride = S.MPoly.size;
    const lStride = S.MLoop.size;
    const polys = [];
    for (let i = 0; i < totpoly; i++) {
      const po = mpolyBlock.dataOff + i * pStride;
      const loopstart = buf.readInt32LE(po + S.MPoly.byName.loopstart.offset);
      const totloop = buf.readInt32LE(po + S.MPoly.byName.totloop.offset);
      if (totloop < 3) continue;
      const face = new Array(totloop);
      let valid = true;
      for (let k = 0; k < totloop; k++) {
        const vi = buf.readInt32LE(mloopBlock.dataOff + (loopstart + k) * lStride);
        if (vi < 0 || vi >= totvert) { valid = false; break; }
        face[k] = vi;
      }
      if (valid) polys.push(face);
    }

    return {
      obName,
      positions: rawVerts,
      polys,
      modifiers: readModifiers(obBlock),
      collections: colPathsByObName.get(obName) ?? [],
    };
  }

  function buildInventory() {
    const items = [];
    for (const {obName, block} of meshObs) {
      const isOverlay = ATTACHMENT_SUFFIX_RE.test(obName);
      const meBlock = idByAddr.get(buf.readBigUInt64LE(block.dataOff + obS.byName.data.offset));
      if (!meBlock) continue;
      const totvert = buf.readInt32LE(meBlock.dataOff + meS.byName.totvert.offset);
      const totpoly = buf.readInt32LE(meBlock.dataOff + meS.byName.totpoly.offset);
      if (totvert <= 0 || totpoly <= 0) continue;
      const modifiers = readModifiers(block).map(m => m.type);
      const fmaMatch = obName.match(/\b(FMA\d+)\b/i);
      const raw = isOverlay ? null : readRawMeshGeometry(obName);
      items.push({
        name: obName,
        isOverlay,
        collections: colPathsByObName.get(obName) ?? [],
        fmaId: fmaMatch ? fmaMatch[1].toUpperCase() : null,
        modifiers,
        vertices: totvert,
        polygons: totpoly,
        boundsYup: raw ? computeBounds(raw.positions) : null,
      });
    }
    items.sort((a, b) => a.name.localeCompare(b.name));
    return items;
  }

  function readCurveGeometry(
    obName,
    {radialSegments = 8, curveSteps = 6, minRadius = 0.00065, radiusScale = 1.0, maxRadius = 0.025} = {},
  ) {
    const obBlock = curveObByName.get(obName);
    if (!obBlock) return null;
    const cuBlock = idByAddr.get(buf.readBigUInt64LE(obBlock.dataOff + obS.byName.data.offset));
    if (!cuBlock || !S.Curve || !S.Nurb) return null;
    const cuData = ownedData.get(cuBlock);
    const mat = readWorldMatrix(obBlock);
    const ext2 = buf.readFloatLE(cuBlock.dataOff + S.Curve.byName.ext2.offset);
    const baseDepth = ext2 > 1e-6 ? ext2 : 0.0005;

    // Estimate uniform matrix scale for scaling bevel radius
    const sx = Math.hypot(mat[0], mat[1], mat[2]);
    const sy = Math.hypot(mat[4], mat[5], mat[6]);
    const sz = Math.hypot(mat[8], mat[9], mat[10]);
    const matScale = (sx + sy + sz) / 3 || 1;

    const toYup = (vx, vy, vz) => {
      const wx = mat[0] * vx + mat[4] * vy + mat[8] * vz + mat[12];
      const wy = mat[1] * vx + mat[5] * vy + mat[9] * vz + mat[13];
      const wz = mat[2] * vx + mat[6] * vy + mat[10] * vz + mat[14];
      return [wx, wz, -wy];
    };

    const tubeMeshes = [];
    let nptr = buf.readBigUInt64LE(cuBlock.dataOff + S.Curve.byName.nurb.offset);
    while (nptr !== 0n) {
      const nb = cuData.get(nptr);
      if (!nb) break;
      const pntsu = buf.readInt32LE(nb.dataOff + S.Nurb.byName.pntsu.offset);
      const flagu = buf.readInt16LE(nb.dataOff + S.Nurb.byName.flagu.offset);
      const cyclic = (flagu & 1) !== 0;
      const beztPtr = buf.readBigUInt64LE(nb.dataOff + S.Nurb.byName.bezt.offset);
      const bpPtr = buf.readBigUInt64LE(nb.dataOff + S.Nurb.byName.bp.offset);

      const sampledPts = [];
      const sampledRadii = [];

      if (pntsu >= 2 && beztPtr !== 0n && cuData.has(beztPtr) && S.BezTriple) {
        const bz = cuData.get(beztPtr);
        const stride = S.BezTriple.size;
        const rOff = S.BezTriple.byName.radius.offset;
        const ctrl = [];
        for (let i = 0; i < pntsu; i++) {
          const bo = bz.dataOff + i * stride;
          ctrl.push({
            h1: [buf.readFloatLE(bo), buf.readFloatLE(bo + 4), buf.readFloatLE(bo + 8)],
            p: [buf.readFloatLE(bo + 12), buf.readFloatLE(bo + 16), buf.readFloatLE(bo + 20)],
            h2: [buf.readFloatLE(bo + 24), buf.readFloatLE(bo + 28), buf.readFloatLE(bo + 32)],
            r: buf.readFloatLE(bo + rOff),
          });
        }
        const segCount = cyclic ? pntsu : pntsu - 1;
        for (let i = 0; i < segCount; i++) {
          const a = ctrl[i];
          const b = ctrl[(i + 1) % pntsu];
          const startStep = i === 0 ? 0 : 1;
          for (let s = startStep; s <= curveSteps; s++) {
            const t = s / curveSteps;
            const u = 1 - t;
            const b0 = u * u * u;
            const b1 = 3 * u * u * t;
            const b2 = 3 * u * t * t;
            const b3 = t * t * t;
            const vx = b0 * a.p[0] + b1 * a.h2[0] + b2 * b.h1[0] + b3 * b.p[0];
            const vy = b0 * a.p[1] + b1 * a.h2[1] + b2 * b.h1[1] + b3 * b.p[1];
            const vz = b0 * a.p[2] + b1 * a.h2[2] + b2 * b.h1[2] + b3 * b.p[2];
            const pt = toYup(vx, vy, vz);
            const rawR = a.r * u + b.r * t;
            const rad = Math.max(minRadius, Math.min(maxRadius, rawR * baseDepth * matScale * radiusScale));
            sampledPts.push(pt);
            sampledRadii.push(rad);
          }
        }
      } else if (pntsu >= 2 && bpPtr !== 0n && cuData.has(bpPtr) && S.BPoint) {
        const bp = cuData.get(bpPtr);
        const stride = S.BPoint.size;
        const rOff = S.BPoint.byName.radius.offset;
        for (let i = 0; i < pntsu; i++) {
          const bo = bp.dataOff + i * stride;
          const pt = toYup(buf.readFloatLE(bo), buf.readFloatLE(bo + 4), buf.readFloatLE(bo + 8));
          const rawR = buf.readFloatLE(bo + rOff);
          const rad = Math.max(minRadius, Math.min(maxRadius, rawR * baseDepth * matScale * radiusScale));
          sampledPts.push(pt);
          sampledRadii.push(rad);
        }
        if (cyclic) {
          sampledPts.push(sampledPts[0]);
          sampledRadii.push(sampledRadii[0]);
        }
      }

      if (sampledPts.length >= 2) {
        const tube = sweepTubeAlongPolyline(sampledPts, sampledRadii, radialSegments, cyclic);
        if (tube) tubeMeshes.push(tube);
      }

      nptr = buf.readBigUInt64LE(nb.dataOff);
    }

    if (tubeMeshes.length === 0) return null;
    const merged = mergeEvaluatedMeshes(tubeMeshes);
    return {
      obName,
      positions: merged.positions,
      normals: merged.normals,
      indices: merged.indices,
      vertexCount: merged.vertexCount,
      indexCount: merged.indexCount,
      collections: colPathsByObName.get(obName) ?? [],
    };
  }

  return {
    version: buf.subarray(0, 12).toString('ascii'),
    totalMeshObjects: meshObs.length,
    totalCurveObjects: curveObs.length,
    hasObject: name => meshObByName.has(name),
    hasCurve: name => curveObByName.has(name),
    listMeshNames: () => [...meshObByName.keys()].sort(),
    listCurveNames: () => [...curveObByName.keys()].sort(),
    readRawMeshGeometry,
    readCurveGeometry,
    buildInventory,
  };
}

/**
 * Fan-triangulate an array of polygons into a flat Uint32Array index buffer.
 */
export function triangulatePolys(polys) {
  let triCount = 0;
  for (const f of polys) {
    if (f.length >= 3) triCount += f.length - 2;
  }
  const indices = new Uint32Array(triCount * 3);
  let cursor = 0;
  for (const f of polys) {
    for (let i = 1; i + 1 < f.length; i++) {
      indices[cursor++] = f[0];
      indices[cursor++] = f[i];
      indices[cursor++] = f[i + 1];
    }
  }
  return indices;
}

/**
 * Clean Catmull-Clark subdivision step on a polygon mesh (preserves smooth curvature
 * for thin Z-Anatomy ligaments & menisci that rely on Subsurf modifiers).
 */
export function catmullClarkSubdivide(positions, polys) {
  const numV = positions.length / 3;
  const edgeKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

  // Face points
  const facePoints = new Array(polys.length);
  const vFaces = Array.from({length: numV}, () => []);
  const edges = new Map();

  for (let fi = 0; fi < polys.length; fi++) {
    const f = polys[fi];
    let fx = 0, fy = 0, fz = 0;
    for (let k = 0; k < f.length; k++) {
      const vi = f[k];
      fx += positions[vi * 3];
      fy += positions[vi * 3 + 1];
      fz += positions[vi * 3 + 2];
      vFaces[vi].push(fi);
      const vn = f[(k + 1) % f.length];
      const key = edgeKey(vi, vn);
      let e = edges.get(key);
      if (!e) {
        e = {a: Math.min(vi, vn), b: Math.max(vi, vn), faces: [], edgePointIdx: -1};
        edges.set(key, e);
      }
      e.faces.push(fi);
    }
    facePoints[fi] = [fx / f.length, fy / f.length, fz / f.length];
  }

  const outCoords = [];
  for (let i = 0; i < numV * 3; i++) outCoords.push(positions[i]);

  // Append face points
  const facePtIdx = new Int32Array(polys.length);
  for (let fi = 0; fi < polys.length; fi++) {
    facePtIdx[fi] = outCoords.length / 3;
    outCoords.push(facePoints[fi][0], facePoints[fi][1], facePoints[fi][2]);
  }

  // Edge adjacency per vertex
  const vEdges = Array.from({length: numV}, () => []);
  for (const e of edges.values()) {
    vEdges[e.a].push(e);
    vEdges[e.b].push(e);
    const midX = (positions[e.a * 3] + positions[e.b * 3]) * 0.5;
    const midY = (positions[e.a * 3 + 1] + positions[e.b * 3 + 1]) * 0.5;
    const midZ = (positions[e.a * 3 + 2] + positions[e.b * 3 + 2]) * 0.5;
    e.edgePointIdx = outCoords.length / 3;
    if (e.faces.length === 2) {
      const f0 = facePoints[e.faces[0]];
      const f1 = facePoints[e.faces[1]];
      outCoords.push(
        (positions[e.a * 3] + positions[e.b * 3] + f0[0] + f1[0]) * 0.25,
        (positions[e.a * 3 + 1] + positions[e.b * 3 + 1] + f0[1] + f1[1]) * 0.25,
        (positions[e.a * 3 + 2] + positions[e.b * 3 + 2] + f0[2] + f1[2]) * 0.25,
      );
    } else {
      outCoords.push(midX, midY, midZ);
    }
  }

  // Reposition original vertices
  for (let vi = 0; vi < numV; vi++) {
    const incEdges = vEdges[vi];
    const boundaryEdges = incEdges.filter(e => e.faces.length === 1);
    if (boundaryEdges.length >= 2) {
      let sx = 0, sy = 0, sz = 0;
      for (const e of boundaryEdges) {
        const other = e.a === vi ? e.b : e.a;
        sx += positions[other * 3];
        sy += positions[other * 3 + 1];
        sz += positions[other * 3 + 2];
      }
      const nb = boundaryEdges.length;
      outCoords[vi * 3] = 0.75 * positions[vi * 3] + 0.25 * (sx / nb);
      outCoords[vi * 3 + 1] = 0.75 * positions[vi * 3 + 1] + 0.25 * (sy / nb);
      outCoords[vi * 3 + 2] = 0.75 * positions[vi * 3 + 2] + 0.25 * (sz / nb);
    } else if (incEdges.length >= 3 && vFaces[vi].length >= 2) {
      const n = incEdges.length;
      let fx = 0, fy = 0, fz = 0;
      for (const fi of vFaces[vi]) {
        fx += facePoints[fi][0];
        fy += facePoints[fi][1];
        fz += facePoints[fi][2];
      }
      fx /= vFaces[vi].length;
      fy /= vFaces[vi].length;
      fz /= vFaces[vi].length;
      let rx = 0, ry = 0, rz = 0;
      for (const e of incEdges) {
        rx += (positions[e.a * 3] + positions[e.b * 3]) * 0.5;
        ry += (positions[e.a * 3 + 1] + positions[e.b * 3 + 1]) * 0.5;
        rz += (positions[e.a * 3 + 2] + positions[e.b * 3 + 2]) * 0.5;
      }
      rx /= n;
      ry /= n;
      rz /= n;
      outCoords[vi * 3] = (fx + 2 * rx + (n - 3) * positions[vi * 3]) / n;
      outCoords[vi * 3 + 1] = (fy + 2 * ry + (n - 3) * positions[vi * 3 + 1]) / n;
      outCoords[vi * 3 + 2] = (fz + 2 * rz + (n - 3) * positions[vi * 3 + 2]) / n;
    }
  }

  // Create new quads
  const newPolys = [];
  for (let fi = 0; fi < polys.length; fi++) {
    const f = polys[fi];
    const fp = facePtIdx[fi];
    const m = f.length;
    for (let k = 0; k < m; k++) {
      const vPrev = f[(k - 1 + m) % m];
      const vCur = f[k];
      const vNext = f[(k + 1) % m];
      const epPrev = edges.get(edgeKey(vPrev, vCur)).edgePointIdx;
      const epNext = edges.get(edgeKey(vCur, vNext)).edgePointIdx;
      newPolys.push([vCur, epNext, fp, epPrev]);
    }
  }

  return {positions: new Float32Array(outCoords), polys: newPolys};
}

/**
 * Solidify an open sheet/ribbon triangle mesh into a closed watertight manifold solid.
 */
export function solidifyTriangleMesh(positions, indices, thickness = 0.002, offsetFac = 0) {
  const numV = positions.length / 3;
  const normals = computeSmoothNormals(positions, indices);
  const tOut = thickness * (1 + offsetFac) * 0.5;
  const tIn = -thickness * (1 - offsetFac) * 0.5;

  const outPos = new Float32Array(numV * 2 * 3);
  for (let i = 0; i < numV; i++) {
    const ix = i * 3;
    const x = positions[ix], y = positions[ix + 1], z = positions[ix + 2];
    const nx = normals[ix], ny = normals[ix + 1], nz = normals[ix + 2];
    outPos[ix] = x + nx * tOut;
    outPos[ix + 1] = y + ny * tOut;
    outPos[ix + 2] = z + nz * tOut;
    const jx = (numV + i) * 3;
    outPos[jx] = x + nx * tIn;
    outPos[jx + 1] = y + ny * tIn;
    outPos[jx + 2] = z + nz * tIn;
  }

  // Track directed half-edges to stitch boundary rims cleanly
  const dirEdgeCount = new Map();
  const dirEdgeMeta = new Map();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const tri = [indices[t], indices[t + 1], indices[t + 2]];
    for (let k = 0; k < 3; k++) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      const key = `${a}:${b}`;
      dirEdgeCount.set(key, (dirEdgeCount.get(key) || 0) + 1);
      dirEdgeMeta.set(key, [a, b]);
    }
  }

  const outIdx = [];
  // Outer shell
  for (let t = 0; t + 2 < indices.length; t += 3) {
    outIdx.push(indices[t], indices[t + 1], indices[t + 2]);
  }
  // Inner shell (flipped winding)
  for (let t = 0; t + 2 < indices.length; t += 3) {
    outIdx.push(numV + indices[t], numV + indices[t + 2], numV + indices[t + 1]);
  }
  // Rim walls along boundary half-edges
  for (const [key, cnt] of dirEdgeCount.entries()) {
    const [a, b] = dirEdgeMeta.get(key);
    const revKey = `${b}:${a}`;
    if (cnt === 1 && !dirEdgeCount.has(revKey)) {
      const ai = numV + a;
      const bi = numV + b;
      outIdx.push(a, ai, bi);
      outIdx.push(a, bi, b);
    }
  }

  const fixed = ensureOutwardWinding(outPos, new Uint32Array(outIdx));
  return {positions: outPos, indices: fixed.indices};
}

/**
 * Sweep a watertight tube mesh along a 3D polyline using parallel-transport (Bishop) frames.
 */
function sweepTubeAlongPolyline(rawPts, rawRadii, radialSegments = 8, cyclic = false) {
  // Filter near-duplicate consecutive vertices
  const pts = [rawPts[0]];
  const radii = [rawRadii[0]];
  for (let i = 1; i < rawPts.length; i++) {
    const prev = pts[pts.length - 1];
    const p = rawPts[i];
    const d = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
    if (d > 1e-5) {
      pts.push(p);
      radii.push(rawRadii[i]);
    }
  }
  const n = pts.length;
  if (n < 2) return null;

  const norm3 = v => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
  };
  const cross3 = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // Compute tangents
  const tangents = new Array(n);
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    tangents[i] = norm3([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]]);
  }

  // Initial orthogonal normal frame
  const t0 = tangents[0];
  const ref = Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let normal = norm3(cross3(t0, ref));
  let binormal = norm3(cross3(t0, normal));

  const ringCount = radialSegments;
  const posList = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const ti = tangents[i];
      // Parallel transport previous normal onto plane perpendicular to ti
      const d = dot3(normal, ti);
      let nx = normal[0] - d * ti[0];
      let ny = normal[1] - d * ti[1];
      let nz = normal[2] - d * ti[2];
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-6) {
        const alt = Math.abs(ti[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        normal = norm3(cross3(ti, alt));
      } else {
        normal = [nx / nl, ny / nl, nz / nl];
      }
      binormal = norm3(cross3(ti, normal));
    }
    const p = pts[i];
    const r = radii[i];
    for (let s = 0; s < ringCount; s++) {
      const theta = (s / ringCount) * Math.PI * 2;
      const ca = Math.cos(theta);
      const sa = Math.sin(theta);
      posList.push(
        p[0] + r * (ca * normal[0] + sa * binormal[0]),
        p[1] + r * (ca * normal[1] + sa * binormal[1]),
        p[2] + r * (ca * normal[2] + sa * binormal[2]),
      );
    }
  }

  const idxList = [];
  for (let i = 0; i < n - 1; i++) {
    const r0 = i * ringCount;
    const r1 = (i + 1) * ringCount;
    for (let s = 0; s < ringCount; s++) {
      const sn = (s + 1) % ringCount;
      const a = r0 + s;
      const b = r0 + sn;
      const c = r1 + sn;
      const d = r1 + s;
      idxList.push(a, c, b);
      idxList.push(a, d, c);
    }
  }

  if (!cyclic) {
    // Start cap
    const startCenterIdx = posList.length / 3;
    posList.push(pts[0][0], pts[0][1], pts[0][2]);
    for (let s = 0; s < ringCount; s++) {
      const sn = (s + 1) % ringCount;
      idxList.push(startCenterIdx, s, sn);
    }
    // End cap
    const endCenterIdx = posList.length / 3;
    const lastRing = (n - 1) * ringCount;
    posList.push(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2]);
    for (let s = 0; s < ringCount; s++) {
      const sn = (s + 1) % ringCount;
      idxList.push(endCenterIdx, lastRing + sn, lastRing + s);
    }
  }

  const positions = new Float32Array(posList);
  const fixed = ensureOutwardWinding(positions, new Uint32Array(idxList));
  const normals = computeSmoothNormals(positions, fixed.indices);
  return {
    positions,
    normals,
    indices: fixed.indices,
    vertexCount: positions.length / 3,
    indexCount: fixed.indices.length,
  };
}

/**
 * Merge multiple evaluated meshes ({positions, indices}) into a single indexed mesh.
 */
export function mergeEvaluatedMeshes(meshes) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const m of meshes) {
    if (!m || !m.positions.length || !m.indices.length) continue;
    totalVerts += m.positions.length / 3;
    totalIdx += m.indices.length;
  }
  const positions = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (const m of meshes) {
    if (!m || !m.positions.length || !m.indices.length) continue;
    positions.set(m.positions, vOff * 3);
    for (let k = 0; k < m.indices.length; k++) {
      indices[iOff + k] = m.indices[k] + vOff;
    }
    vOff += m.positions.length / 3;
    iOff += m.indices.length;
  }
  const normals = computeSmoothNormals(positions, indices);
  return {
    positions,
    normals,
    indices,
    vertexCount: totalVerts,
    indexCount: totalIdx,
  };
}

/**
 * Apply Blender MirrorModifierData across world X = 0, welding midline seam vertices.
 */
export function applyMirrorXModifier(positions, polys, weldTol = 0.0004) {
  const numV = positions.length / 3;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < numV; i++) {
    const x = positions[i * 3];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  // Only mirror if geometry is predominantly on one side of X = 0
  const onlyNeg = maxX <= weldTol * 2.5;
  const onlyPos = minX >= -weldTol * 2.5;
  if (!onlyNeg && !onlyPos) {
    return {positions, polys};
  }

  const outCoords = [];
  for (let i = 0; i < numV; i++) {
    let x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (Math.abs(x) <= weldTol) x = 0;
    outCoords.push(x, y, z);
  }

  const mirrorMap = new Int32Array(numV);
  for (let i = 0; i < numV; i++) {
    const x = outCoords[i * 3];
    if (x === 0) {
      mirrorMap[i] = i;
    } else {
      mirrorMap[i] = outCoords.length / 3;
      outCoords.push(-x, outCoords[i * 3 + 1], outCoords[i * 3 + 2]);
    }
  }

  const outPolys = polys.map(f => f.slice());
  for (const f of polys) {
    const mf = [];
    for (let k = f.length - 1; k >= 0; k--) {
      mf.push(mirrorMap[f[k]]);
    }
    // Deduplicate degenerate seam vertices
    const unique = new Set(mf);
    if (unique.size >= 3) {
      outPolys.push(mf);
    }
  }

  return {positions: new Float32Array(outCoords), polys: outPolys};
}

/**
 * Solidify an open polygon shell into a closed polygon solid (outer + flipped inner + quad rims),
 * enabling Catmull-Clark Subsurf to round solidified gland/organ edges smoothly like Blender.
 */
export function solidifyPolygonMesh(positions, polys, thickness = 0.002, offsetFac = 0) {
  const numV = positions.length / 3;
  const tris = triangulatePolys(polys);
  const normals = computeSmoothNormals(positions, tris);
  const tOut = thickness * (1 + offsetFac) * 0.5;
  const tIn = -thickness * (1 - offsetFac) * 0.5;

  const outPos = new Float32Array(numV * 2 * 3);
  for (let i = 0; i < numV; i++) {
    const ix = i * 3;
    const x = positions[ix], y = positions[ix + 1], z = positions[ix + 2];
    const nx = normals[ix], ny = normals[ix + 1], nz = normals[ix + 2];
    outPos[ix] = x + nx * tOut;
    outPos[ix + 1] = y + ny * tOut;
    outPos[ix + 2] = z + nz * tOut;
    const jx = (numV + i) * 3;
    outPos[jx] = x + nx * tIn;
    outPos[jx + 1] = y + ny * tIn;
    outPos[jx + 2] = z + nz * tIn;
  }

  const dirEdgeCount = new Map();
  const dirEdgeMeta = new Map();
  for (const f of polys) {
    for (let k = 0; k < f.length; k++) {
      const a = f[k];
      const b = f[(k + 1) % f.length];
      const key = `${a}:${b}`;
      dirEdgeCount.set(key, (dirEdgeCount.get(key) || 0) + 1);
      dirEdgeMeta.set(key, [a, b]);
    }
  }

  const outPolys = polys.map(f => f.slice());
  for (const f of polys) {
    const inf = [];
    for (let k = f.length - 1; k >= 0; k--) inf.push(numV + f[k]);
    outPolys.push(inf);
  }
  for (const [key, cnt] of dirEdgeCount.entries()) {
    const [a, b] = dirEdgeMeta.get(key);
    const revKey = `${b}:${a}`;
    if (cnt === 1 && !dirEdgeCount.has(revKey)) {
      outPolys.push([a, numV + a, numV + b, b]);
    }
  }
  return {positions: outPos, polys: outPolys};
}

/**
 * Evaluate a raw Z-Anatomy mesh with its Mirror + Solidify + Subsurf modifiers applied
 * in Blender stack order (Solidify -> Subsurf produces smooth rounded organic glands).
 */
export function evaluateZAnatomyMesh(raw, {minLigamentThickness = 0.0018, maxSubsurfLevels = 2, forceSolidify = false} = {}) {
  let positions = raw.positions;
  let polys = raw.polys;

  const mirrorIdx = raw.modifiers.findIndex(m => m.type === 'MirrorModifierData' && m.enabled);
  const subsurfIdx = raw.modifiers.findIndex(m => m.type === 'SubsurfModifierData' && m.enabled);
  const solidifyIdx = raw.modifiers.findIndex(m => m.type === 'SolidifyModifierData' && m.enabled);

  const mirrorMod = mirrorIdx >= 0 ? raw.modifiers[mirrorIdx] : null;
  const subsurfMod = subsurfIdx >= 0 ? raw.modifiers[subsurfIdx] : null;
  const solidifyMod = solidifyIdx >= 0 ? raw.modifiers[solidifyIdx] : null;

  // Mirror across X = 0 first so midline organs (thyroid, pharynx) remain seamless
  if (mirrorMod) {
    const mirrored = applyMirrorXModifier(positions, polys);
    positions = mirrored.positions;
    polys = mirrored.polys;
  }

  const solidifyBeforeSubsurf =
    Boolean(solidifyMod) && Boolean(subsurfMod) && solidifyIdx < subsurfIdx;

  let solidified = false;
  if (solidifyBeforeSubsurf) {
    const preTris = triangulatePolys(polys);
    const {boundaryEdges, totalEdges} = countOpenBoundaryEdges(preTris);
    const isOpenPre = totalEdges > 0 && boundaryEdges / totalEdges > 0.02;
    if (isOpenPre) {
      const rawThick = Math.abs(solidifyMod.thickness || 0);
      const thickness = Math.max(rawThick, minLigamentThickness);
      const offsetFac = Math.max(-1, Math.min(1, solidifyMod.offsetFac || 0));
      const solid = solidifyPolygonMesh(positions, polys, thickness, offsetFac);
      positions = solid.positions;
      polys = solid.polys;
      solidified = true;
    }
  }

  if (subsurfMod) {
    const levels = Math.min(maxSubsurfLevels, Math.max(1, subsurfMod.renderLevels || subsurfMod.levels || 1));
    for (let l = 0; l < levels; l++) {
      if (polys.length > 4000) break;
      const sub = catmullClarkSubdivide(positions, polys);
      positions = sub.positions;
      polys = sub.polys;
    }
  } else if (forceSolidify && polys.length <= 4) {
    const sub = catmullClarkSubdivide(positions, polys);
    positions = sub.positions;
    polys = sub.polys;
  }

  let indices = triangulatePolys(polys);
  const {boundaryEdges, totalEdges} = countOpenBoundaryEdges(indices);
  const isOpenSheet = totalEdges > 0 && boundaryEdges / totalEdges > 0.02;

  if (!solidified && (solidifyMod || forceSolidify) && isOpenSheet) {
    const rawThick = solidifyMod ? Math.abs(solidifyMod.thickness || 0) : 0;
    const thickness = Math.max(rawThick, minLigamentThickness);
    const offsetFac = solidifyMod ? Math.max(-1, Math.min(1, solidifyMod.offsetFac || 0)) : 0;
    const solid = solidifyTriangleMesh(positions, indices, thickness, offsetFac);
    positions = solid.positions;
    indices = solid.indices;
  } else {
    const fixed = ensureOutwardWinding(positions, indices);
    indices = fixed.indices;
  }

  const normals = computeSmoothNormals(positions, indices);
  return {positions, normals, indices, vertexCount: positions.length / 3, indexCount: indices.length};
}

/**
 * Compact vertex buffer to retain only vertices referenced by indices.
 */
export function compactMesh(positions, indices) {
  const numV = positions.length / 3;
  const remap = new Int32Array(numV).fill(-1);
  let nextIdx = 0;
  const newIndices = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i];
    let nv = remap[v];
    if (nv === -1) {
      nv = nextIdx++;
      remap[v] = nv;
    }
    newIndices[i] = nv;
  }
  const newPos = new Float32Array(nextIdx * 3);
  for (let v = 0; v < numV; v++) {
    const nv = remap[v];
    if (nv === -1) continue;
    newPos[nv * 3] = positions[v * 3];
    newPos[nv * 3 + 1] = positions[v * 3 + 1];
    newPos[nv * 3 + 2] = positions[v * 3 + 2];
  }
  const newNorm = computeSmoothNormals(newPos, newIndices);
  return {
    positions: newPos,
    normals: newNorm,
    indices: newIndices,
    vertexCount: nextIdx,
    indexCount: newIndices.length,
  };
}
