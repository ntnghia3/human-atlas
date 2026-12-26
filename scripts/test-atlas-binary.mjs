import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  computeCentroid,
  computeNormalOrientationScore,
  computeSignedVolume,
  decodeNormalsFromInt16,
  DEFAULT_MID_SAGITTAL_X,
  encodeNormalsToInt16,
  loadAtlasManifest,
  mirrorMeshAcrossX,
  packChunkBuffer,
  readChunkMeshes,
  readPartMesh,
} from './lib/atlas-binary.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(ROOT, 'public/models');
const ATLAS_PATH = path.join(MODELS_DIR, 'atlas.json');

const atlas = loadAtlasManifest(ATLAS_PATH);

// 1. Byte-for-byte round-trip test across EVERY body-*.bin chunk
let totalPartsChecked = 0;
let totalBytesChecked = 0;
let maxPosErr = 0;
let maxNormQuantErr = 0;

for (let ci = 0; ci < atlas.chunks.length; ci++) {
  const chunkFile = path.join(MODELS_DIR, path.basename(atlas.chunks[ci].url));
  const original = fs.readFileSync(chunkFile);
  assert.equal(original.length, atlas.chunks[ci].bytes, `Chunk ${ci} size matches manifest`);

  const meshes = readChunkMeshes(atlas, ci, MODELS_DIR);
  const {buffer: repacked, parts: repackedParts} = packChunkBuffer(
    meshes.map(m => ({...m, preserveBounds: true})),
    ci,
  );

  assert.equal(repacked.length, original.length, `Chunk ${ci} repacked byte length must match original`);
  assert.equal(
    Buffer.compare(original, repacked),
    0,
    `Chunk ${ci} (${path.basename(chunkFile)}) must round-trip byte-for-byte identically`,
  );

  // Check every part offset & field match
  for (let i = 0; i < meshes.length; i++) {
    const origPart = meshes[i].part;
    const newPart = repackedParts[i];
    assert.equal(newPart.id, origPart.id);
    assert.equal(newPart.positions, origPart.positions, `${origPart.id} positions offset`);
    assert.equal(newPart.normals, origPart.normals, `${origPart.id} normals offset`);
    assert.equal(newPart.indices, origPart.indices, `${origPart.id} indices offset`);
    assert.equal(newPart.vertexCount, origPart.vertexCount, `${origPart.id} vertexCount`);
    assert.equal(newPart.indexCount, origPart.indexCount, `${origPart.id} indexCount`);
    totalPartsChecked++;
  }

  // Spot-check float position & int16 normal quantization accuracy
  const sample = meshes[0];
  const floatNorms = sample.normalsFloat;
  const reEncoded = encodeNormalsToInt16(floatNorms);
  const reDecoded = decodeNormalsFromInt16(reEncoded);
  for (let k = 0; k < floatNorms.length; k++) {
    const err = Math.abs(reDecoded[k] - floatNorms[k]);
    if (err > maxNormQuantErr) maxNormQuantErr = err;
  }
  const repackedPos = new Float32Array(
    repacked.buffer,
    repacked.byteOffset + repackedParts[0].positions,
    repackedParts[0].vertexCount * 3,
  );
  for (let k = 0; k < sample.positions.length; k++) {
    const err = Math.abs(repackedPos[k] - sample.positions[k]);
    if (err > maxPosErr) maxPosErr = err;
  }

  totalBytesChecked += original.length;
}

assert.equal(totalPartsChecked, atlas.parts.length, 'Every atlas part must be checked');
assert.ok(maxPosErr < 1e-6, `Position round-trip max error ${maxPosErr} must be < 1e-6`);
assert.ok(maxNormQuantErr < 1e-4, `Normal int16 encode/decode error ${maxNormQuantErr} must be < 1e-4`);

// 2. Test mirrorMeshAcrossX on FJ1600 (Superior oblique part of left longus colli)
const fj1600 = readPartMesh(atlas, 'FJ1600', MODELS_DIR);
const mirrored = mirrorMeshAcrossX(fj1600, DEFAULT_MID_SAGITTAL_X);
const srcCentroid = computeCentroid(fj1600.positions);
const dstCentroid = computeCentroid(mirrored.positions);
const expectedMirrorX = 2 * DEFAULT_MID_SAGITTAL_X - srcCentroid[0];
assert.ok(Math.abs(dstCentroid[0] - expectedMirrorX) < 1e-6, 'Mirrored centroid X matches reflection across xMid');
assert.ok(Math.abs(dstCentroid[1] - srcCentroid[1]) < 1e-6, 'Mirrored centroid Y unchanged');
assert.ok(Math.abs(dstCentroid[2] - srcCentroid[2]) < 1e-6, 'Mirrored centroid Z unchanged');
assert.ok(srcCentroid[0] > DEFAULT_MID_SAGITTAL_X, 'Source FJ1600 is on anatomical Left (+X)');
assert.ok(dstCentroid[0] < DEFAULT_MID_SAGITTAL_X, 'Mirrored FJ1600M is on anatomical Right (-X)');

const srcVol = computeSignedVolume(fj1600.positions, fj1600.indices);
const dstVol = computeSignedVolume(mirrored.positions, mirrored.indices);
assert.equal(
  Math.sign(srcVol),
  Math.sign(dstVol),
  `Winding flip must preserve signed volume sign (src=${srcVol.toExponential(3)}, dst=${dstVol.toExponential(3)})`,
);
const orientScore = computeNormalOrientationScore(
  mirrored.positions,
  mirrored.normalsFloat,
  mirrored.indices,
);
assert.ok(orientScore > 0.7, `Mirrored normal orientation score ${orientScore.toFixed(3)} must be > 0.7`);

console.log(
  `PASS atlas-binary round-trip: ${atlas.chunks.length} chunks, ${totalPartsChecked} parts, ${(totalBytesChecked / 1e6).toFixed(2)} MB verified BYTE-FOR-BYTE (maxPosErr=${maxPosErr}, maxNormErr=${maxNormQuantErr.toExponential(2)}, mirrorOrientScore=${orientScore.toFixed(3)}).`,
);
