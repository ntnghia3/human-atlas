import fs from 'node:fs';
import path from 'node:path';
import {computeBounds} from './atlas-binary.mjs';

function pad4(buf, fillByte = 0) {
  const pad = (4 - (buf.length % 4)) % 4;
  if (pad === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(pad, fillByte)]);
}

/**
 * Write a spec-compliant glTF 2.0 binary (.glb) containing a single mesh
 * with POSITION (FLOAT VEC3), NORMAL (FLOAT VEC3), and INDICES (UNSIGNED_INT SCALAR).
 * Verified compatible with Three.js GLTFLoader.
 */
export function writeGlb(filePath, {name, positions, normals, indices, baseColor = [0.68, 0.34, 0.3, 1.0], roughness = 0.62, metalness = 0.04}) {
  const posArr = positions instanceof Float32Array ? positions : new Float32Array(positions);
  const normArr = normals instanceof Float32Array ? normals : new Float32Array(normals);
  const idxArr = indices instanceof Uint32Array ? indices : new Uint32Array(indices);
  const vertexCount = posArr.length / 3;
  const indexCount = idxArr.length;
  const [bMin, bMax] = computeBounds(posArr);

  const posBuf = Buffer.from(posArr.buffer, posArr.byteOffset, posArr.byteLength);
  const normBuf = Buffer.from(normArr.buffer, normArr.byteOffset, normArr.byteLength);
  const idxBuf = Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength);

  const posOffset = 0;
  const normOffset = posOffset + posBuf.length;
  const idxOffset = normOffset + normBuf.length;
  const binChunk = pad4(Buffer.concat([posBuf, normBuf, idxBuf]), 0);

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'human-atlas-zanatomy-pipeline',
    },
    scene: 0,
    scenes: [{nodes: [0]}],
    nodes: [{name, mesh: 0}],
    materials: [
      {
        name: `${name}_mat`,
        pbrMetallicRoughness: {
          baseColorFactor: baseColor,
          metallicFactor: metalness,
          roughnessFactor: roughness,
        },
        doubleSided: false,
      },
    ],
    meshes: [
      {
        name,
        primitives: [
          {
            attributes: {
              POSITION: 0,
              NORMAL: 1,
            },
            indices: 2,
            material: 0,
            mode: 4,
          },
        ],
      },
    ],
    buffers: [{byteLength: binChunk.length}],
    bufferViews: [
      {buffer: 0, byteOffset: posOffset, byteLength: posBuf.length, target: 34962},
      {buffer: 0, byteOffset: normOffset, byteLength: normBuf.length, target: 34962},
      {buffer: 0, byteOffset: idxOffset, byteLength: idxBuf.length, target: 34963},
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126, // FLOAT
        count: vertexCount,
        type: 'VEC3',
        min: bMin,
        max: bMax,
      },
      {
        bufferView: 1,
        componentType: 5126, // FLOAT
        count: vertexCount,
        type: 'VEC3',
      },
      {
        bufferView: 2,
        componentType: 5125, // UNSIGNED_INT
        count: indexCount,
        type: 'SCALAR',
      },
    ],
  };

  const jsonChunk = pad4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4); // version 2
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  const out = Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
  fs.writeFileSync(filePath, out);
  return out.length;
}
