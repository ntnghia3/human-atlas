import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SYSTEMS} from '../app/anatomy.ts';
import {
  angleAwareFloodFill,
  buildTriangleAdjacency,
  computeBorderEdgeAttributes,
  paintTrianglesInRadius,
} from '../app/pro-inspect/brush.ts';
import {
  classifyInspectArchetype,
  detectBilateralPairs,
  detectSideFromName,
} from '../app/pro-inspect/classify.ts';
import {
  mirrorCameraOffsetX,
  mirrorConceptData,
  mirrorFaceRegionsAcrossX,
  mirrorNormalX,
  mirrorPointX,
  mirrorTextLaterality,
} from '../app/pro-inspect/mirror.ts';
import {evaluatePinOcclusion} from '../app/pro-inspect/pins.ts';
import {decodeFaceRegionsRle, encodeFaceRegionsRle} from '../app/pro-inspect/rle.ts';
import {findOcrGibberishIssues} from './lib/ocr-quality.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 1. RLE encoder/decoder tests
{
  assert.deepEqual(encodeFaceRegionsRle([]), []);
  assert.deepEqual(decodeFaceRegionsRle([]), new Uint16Array(0));

  const sample = new Uint16Array([0, 0, 0, 2, 2, 5, 1, 1, 1, 1, 0]);
  const rle = encodeFaceRegionsRle(sample);
  assert.deepEqual(rle, [0, 3, 2, 2, 5, 1, 1, 4, 0, 1]);
  assert.deepEqual(decodeFaceRegionsRle(rle), sample);
  assert.deepEqual(decodeFaceRegionsRle(rle, 6), new Uint16Array([0, 0, 0, 2, 2, 5]));
  assert.deepEqual(
    decodeFaceRegionsRle([3, 2], 5),
    new Uint16Array([3, 3, 0, 0, 0]),
  );

  // Stress test 20,000 triangles
  const big = new Uint16Array(20000);
  for (let i = 0; i < big.length; i++) {
    big[i] = Math.floor(i / 37) % 12;
  }
  const bigRle = encodeFaceRegionsRle(big);
  assert.ok(bigRle.length < big.length, 'RLE must compress contiguous regions');
  assert.deepEqual(decodeFaceRegionsRle(bigRle, 20000), big);

  assert.throws(() => decodeFaceRegionsRle([1, 2, 3]), /even number/);
  assert.throws(() => decodeFaceRegionsRle([-1, 4]), /regionCode/);
  assert.throws(() => decodeFaceRegionsRle([1, -2]), /run-length/);
}

// 2. 3D Pin occlusion tests
{
  const pinPos = [0, 1, 0];
  const pinNorm = [0, 0, 1];

  const front = evaluatePinOcclusion(pinPos, pinNorm, [0, 1, 1]);
  assert.equal(front.frontFacing, true);
  assert.equal(front.visible, true);
  assert.equal(front.opacity, 1);

  const oblique = evaluatePinOcclusion(pinPos, pinNorm, [0.98, 1, 0.18]);
  assert.equal(oblique.frontFacing, true);
  assert.equal(oblique.visible, true);
  assert.ok(oblique.opacity > 0 && oblique.opacity < 1, 'Oblique angle must smoothly fade');

  const edge = evaluatePinOcclusion(pinPos, pinNorm, [10, 1, 0.2]);
  assert.equal(edge.frontFacing, false);
  assert.equal(edge.visible, false);
  assert.equal(edge.opacity, 0);

  const back = evaluatePinOcclusion(pinPos, pinNorm, [0, 1, -1]);
  assert.equal(back.frontFacing, false);
  assert.equal(back.visible, false);
  assert.equal(back.opacity, 0);

  const zeroNorm = evaluatePinOcclusion(pinPos, [0, 0, 0], [0, 1, 1]);
  assert.equal(zeroNorm.visible, false);
  assert.equal(zeroNorm.opacity, 0);
}

// 3. Brush & Angle-Aware Flood Fill tests
{
  // Build an L-shaped folded 3-triangle strip:
  // Tri 0 & Tri 1 lie on Z=0 plane (normal +Z)
  // Tri 2 folds 90 degrees onto X=1 plane (normal -X)
  const positions = new Float32Array([
    0, 0, 0,  1, 0, 0,  0, 1, 0, // Tri 0 (normal +Z)
    1, 0, 0,  1, 1, 0,  0, 1, 0, // Tri 1 (normal +Z, shares edge (1,0,0)-(0,1,0) with Tri 0)
    1, 0, 0,  1, 0, 1,  1, 1, 0, // Tri 2 (shares edge (1,0,0)-(1,1,0) with Tri 1, folded 90 deg)
  ]);
  const graph = buildTriangleAdjacency(positions, null);
  assert.equal(graph.triangleCount, 3);

  const regions = new Uint16Array(3);
  const flooded = angleAwareFloodFill(graph, 0, 20, 4, regions);
  assert.equal(flooded, 2, 'Angle-aware flood fill must traverse flat edge to Tri 1');
  assert.deepEqual([...regions], [4, 4, 0], 'Flood fill must stop at 90-degree crease into Tri 2');

  const borders = computeBorderEdgeAttributes(graph, regions);
  assert.equal(borders.length, 27);
  // Tri 0 has boundary edges with code 0 outside, and shared edge with Tri 1 (same code 4)
  assert.ok(borders.some(v => v === 1), 'Border edge flags must mark region boundary');

  const brushRegions = new Uint16Array(3);
  const painted = paintTrianglesInRadius(graph, [0.3, 0.3, 0], 0, 1.5, 25, 7, brushRegions);
  assert.equal(painted, 2);
  assert.deepEqual([...brushRegions], [7, 7, 0]);
}

// 4. Mirror X unit tests (synthetic symmetric meshes + text laterality)
{
  assert.deepEqual(mirrorPointX([0.12, 0.85, -0.04]), [-0.12, 0.85, -0.04]);
  assert.deepEqual(mirrorNormalX([0.6, 0.8, 0]), [-0.6, 0.8, 0]);
  assert.deepEqual(mirrorCameraOffsetX([-0.2, 0.1, 0.3]), [0.2, 0.1, 0.3]);

  assert.equal(mirrorTextLaterality('Head of right femur', 'en'), 'Head of left femur');
  assert.equal(mirrorTextLaterality('Left biceps brachii', 'en'), 'Right biceps brachii');
  assert.equal(mirrorTextLaterality('Chỏm xương đùi phải', 'vi'), 'Chỏm xương đùi trái');
  assert.equal(mirrorTextLaterality('Cơ nhị đầu trái', 'vi'), 'Cơ nhị đầu phải');

  // Synthetic mirrored triangles on +X vs -X
  const srcPos = new Float32Array([
    0.1, 0, 0,  0.2, 0, 0,  0.1, 1, 0, // Tri 0 (x in [0.1, 0.2])
    0.1, 1, 0,  0.2, 1, 0,  0.2, 0, 0, // Tri 1
  ]);
  const tgtPos = new Float32Array([
    -0.2, 0, 0,  -0.1, 0, 0,  -0.1, 1, 0, // Mirrored Tri 0
    -0.2, 0, 0,  -0.1, 1, 0,  -0.2, 1, 0, // Mirrored Tri 1
  ]);
  const srcRegions = new Uint16Array([3, 5]);
  const mirroredRegions = mirrorFaceRegionsAcrossX(srcPos, null, srcRegions, tgtPos, null);
  assert.equal(mirroredRegions.length, 2);
  assert.ok(mirroredRegions.includes(3) || mirroredRegions.includes(5));
}

// 5. Full 15-system atlas classification, bilateral index & real femur mirror integration test
{
  const atlas = JSON.parse(readFileSync(resolve(ROOT, 'public/models/atlas.json'), 'utf8'));
  const dataIndex = JSON.parse(readFileSync(resolve(ROOT, 'data/pro-inspect/index.json'), 'utf8'));
  const publicIndex = JSON.parse(readFileSync(resolve(ROOT, 'public/pro-inspect/index.json'), 'utf8'));

  assert.deepEqual(dataIndex, publicIndex, 'data/pro-inspect/index.json and public/pro-inspect/index.json must match');
  assert.equal(dataIndex.totalConcepts, 3686);
  assert.equal(dataIndex.totalParts, 2455);
  assert.equal(Object.keys(dataIndex.concepts).length, 3686);

  // Every one of the 15 systems must be represented in the index
  for (const sys of SYSTEMS) {
    assert.ok(dataIndex.summary.bySystem[sys.id] > 0, `System ${sys.id} must have indexed concepts`);
  }

  const validArchetypes = new Set([
    'surface_regions',
    'multi_part_organ',
    'muscle_attachment',
    'vascular_neural_tree',
  ]);
  const partById = new Map(atlas.parts.map(p => [p.id, p]));

  let multiPartCount = 0;
  for (const concept of atlas.concepts) {
    const entry = dataIndex.concepts[concept.id];
    assert.ok(entry, `Index missing concept ${concept.id}`);
    assert.ok(validArchetypes.has(entry.inspectArchetype), `Invalid archetype on ${concept.id}`);

    const cParts = concept.elements.map(id => partById.get(id)).filter(Boolean);
    assert.equal(
      classifyInspectArchetype(concept, cParts),
      entry.inspectArchetype,
      `Classification mismatch for ${concept.id}`,
    );

    if (cParts.length >= 2) {
      multiPartCount++;
      assert.equal(entry.tierBAutoEnabled, true, `Multi-part ${concept.id} must have tierBAutoEnabled=true`);
    }

    if (entry.bilateralPairId) {
      const opp = dataIndex.concepts[entry.bilateralPairId];
      assert.ok(opp, `Bilateral pair ${entry.bilateralPairId} missing for ${concept.id}`);
      assert.equal(opp.bilateralPairId, concept.id, `Bilateral pair must be symmetric for ${concept.id}`);
    }
  }
  assert.equal(multiPartCount, 1959);
  assert.equal(dataIndex.summary.tierBAutoCount, 1959);

  const pairs = detectBilateralPairs(atlas);
  assert.ok(pairs.size >= 1500, 'Should detect bilateral pairs across Left/Right structures');
  assert.equal(pairs.get('FMA24474'), 'FMA24475');
  assert.equal(pairs.get('FMA24475'), 'FMA24474');
  assert.equal(detectSideFromName('Right femur'), 'right');
  assert.equal(detectSideFromName('Left femur'), 'left');

  // Verify curated starter files in data/ and public/ match and decode cleanly against binary chunks
  for (const conceptId of ['FMA24474', 'FMA24475', 'FMA37684', 'FMA37685', 'FMA7088', 'FMA3768']) {
    const dataFile = JSON.parse(readFileSync(resolve(ROOT, `data/pro-inspect/${conceptId}.json`), 'utf8'));
    const pubFile = JSON.parse(readFileSync(resolve(ROOT, `public/pro-inspect/${conceptId}.json`), 'utf8'));
    assert.deepEqual(dataFile, pubFile, `${conceptId}.json must match between data/ and public/`);
    assert.equal(dataFile.schemaVersion, 1);
    assert.ok(dataFile.details.length >= 3, `${conceptId} must have >= 3 detail annotations`);

    if (dataFile.faceRegionRle && dataFile.partId) {
      const part = partById.get(dataFile.partId);
      const expectedTris = Math.floor(part.indexCount / 3);
      const decoded = decodeFaceRegionsRle(dataFile.faceRegionRle, expectedTris);
      assert.equal(decoded.length, expectedTris);
      assert.ok(decoded.some(code => code > 0), `${conceptId} must have painted face regions`);
    }
  }

  // Real geometry mirror fidelity check: FMA24474 (Right Femur) -> FMA24475 (Left Femur)
  const rightFemurData = JSON.parse(readFileSync(resolve(ROOT, 'data/pro-inspect/FMA24474.json'), 'utf8'));
  const leftFemurData = JSON.parse(readFileSync(resolve(ROOT, 'data/pro-inspect/FMA24475.json'), 'utf8'));
  const rPart = partById.get('FJ3365');
  const lPart = partById.get('FJ3259');
  const loadBin = p => {
    const raw = readFileSync(resolve(ROOT, 'public', atlas.chunks[p.chunk].url.replace(/^\//, '')));
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    return {
      positions: new Float32Array(buf, p.positions, p.vertexCount * 3),
      indices: new Uint32Array(buf, p.indices, p.indexCount),
    };
  };
  const remirrored = mirrorConceptData(rightFemurData, 'FMA24475', {
    targetPartId: 'FJ3259',
    sourceGeometry: loadBin(rPart),
    targetGeometry: loadBin(lPart),
    index: dataIndex,
  });
  assert.deepEqual(remirrored.faceRegionRle, leftFemurData.faceRegionRle);
  for (const d of remirrored.details) {
    assert.ok(d.pinLocalPos && d.pinLocalPos[0] > 0, `Mirrored left femur pin ${d.id} must lie on +X side`);
    assert.ok(!/\bright\b/i.test(d.nameEn), `Mirrored English name should flip right->left: ${d.nameEn}`);
    assert.ok(!/\bphải\b/i.test(d.nameVi), `Mirrored Vietnamese name should flip phải->trái: ${d.nameVi}`);
  }

  // 6. Full-corpus validation over all generated data/pro-inspect/*.json & public/pro-inspect/*.json
  // 0. OCR Gibberish Gate unit tests (rejects leading lowercase, repeated titles, unaccented Vietnamese; preserves parens)
  assert.ok(findOcrGibberishIssues('hai xương đốt ngón gần và xa, các ngón khác mỗi ngón có ba xương.').includes('leading_lowercase_fragment'));
  assert.ok(findOcrGibberishIssues('Thân xương Thân xương có hình lăng trụ tam giác.').some(i => i.startsWith('repeated_leading_title:')));
  assert.ok(findOcrGibberishIssues('Đinh (apex of patella) xương là đầu xa; khi gối duỗi, dinh nằm ở ngay trên đường khớp gối.').some(i => i.startsWith('ocr_corrupted_word:')));
  assert.ok(findOcrGibberishIssues('Mặt trước lồi, nam ngay dưới da.').some(i => i.startsWith('ocr_corrupted_word:')));
  assert.ok(findOcrGibberishIssues('Đoạn xuong và lo bịt ở mat trước.').some(i => i.startsWith('ocr_corrupted_word:')));
  assert.deepEqual(findOcrGibberishIssues('Đỉnh (apex of patella) xương là đầu xa; khi gối duỗi, đỉnh nằm ở ngay trên đường khớp gối.'), []);
  assert.deepEqual(findOcrGibberishIssues('Xương thê và xương cả; ranh giới giải phẫu; động mạch dinh dưỡng xương.'), []);

  const dataDir = resolve(ROOT, 'data/pro-inspect');
  const pubDir = resolve(ROOT, 'public/pro-inspect');
  const ignoredFiles = new Set(['index.json', 'curated-muscle-tables.json']);
  const dataFiles = readdirSync(dataDir).filter(f => f.endsWith('.json') && !ignoredFiles.has(f)).sort();
  const pubFiles = readdirSync(pubDir).filter(f => f.endsWith('.json') && !ignoredFiles.has(f)).sort();
  assert.deepEqual(dataFiles, pubFiles, 'data/pro-inspect and public/pro-inspect JSON file lists must match');

  // Validate curated-muscle-tables.json passes OCR Gibberish Gate with 0 issues
  const curatedMusclesDoc = JSON.parse(readFileSync(resolve(dataDir, 'curated-muscle-tables.json'), 'utf8'));
  assert.ok(Array.isArray(curatedMusclesDoc.muscles) && curatedMusclesDoc.muscles.length >= 90, 'curated-muscle-tables.json must cover >= 90 muscles');
  for (const m of curatedMusclesDoc.muscles) {
    for (const key of ['nameVi', 'origin', 'insertion', 'action', 'innervation']) {
      const val = m[key];
      if (!val) continue;
      assert.ok(val.length <= 220, `curated-muscle-tables ${m.nameEn}.${key} exceeds 220 chars`);
      const issues = findOcrGibberishIssues(val);
      assert.deepEqual(issues, [], `OCR Gibberish Gate failed on curated muscle ${m.nameEn}.${key}: "${val}"`);
    }
  }

  const validCoverageTiers = new Set(['surface_mapped', 'subpart_interactive', 'textbook_structured']);
  const validPlacementStatuses = new Set(['surface_mapped', 'subpart_mesh', 'pin_placed', 'unplaced']);
  const conceptIdSet = new Set(atlas.concepts.map(c => c.id));
  const bySysCounts = Object.fromEntries(SYSTEMS.map(s => [s.id, {total: 0, detailed: 0}]));
  for (const c of atlas.concepts) {
    bySysCounts[dataIndex.concepts[c.id].system].total++;
  }

  let structuredFactsTotal = 0;
  let unplacedTotal = 0;
  let subpartMeshTotal = 0;

  for (const file of dataFiles) {
    const dataRaw = readFileSync(resolve(dataDir, file), 'utf8');
    const pubRaw = readFileSync(resolve(pubDir, file), 'utf8');
    assert.equal(dataRaw, pubRaw, `${file} must match exactly between data/ and public/`);

    const doc = JSON.parse(dataRaw);
    assert.equal(doc.schemaVersion, 1, `${file} schemaVersion`);
    assert.ok(conceptIdSet.has(doc.conceptId), `${file} unknown conceptId ${doc.conceptId}`);
    assert.ok(validArchetypes.has(doc.inspectArchetype), `${file} invalid inspectArchetype`);
    assert.ok(validCoverageTiers.has(doc.coverageTier), `${file} invalid coverageTier ${doc.coverageTier}`);
    assert.ok(Array.isArray(doc.details), `${file} details must be array`);

    const idxEntry = dataIndex.concepts[doc.conceptId];
    assert.equal(idxEntry.hasDetailedJson, true, `${doc.conceptId} must be marked hasDetailedJson in index`);
    bySysCounts[idxEntry.system].detailed++;

    if (doc.coverageTier === 'textbook_structured') {
      assert.equal(doc.faceRegionRle, undefined, `${file} textbook_structured must NOT synthesize fake faceRegionRle`);
    }

    if (doc.orientationGuide) {
      assert.ok(doc.orientationGuide.summaryVi.length <= 260, `${file} orientationGuide.summaryVi too long`);
      assert.ok(doc.orientationGuide.summaryEn.length <= 260, `${file} orientationGuide.summaryEn too long`);
      assert.deepEqual(
        findOcrGibberishIssues(doc.orientationGuide.summaryVi),
        [],
        `${file} orientationGuide.summaryVi failed OCR Gibberish Gate: "${doc.orientationGuide.summaryVi}"`,
      );
    }

    if (doc.hmu2025Ref?.sectionHeading) {
      assert.deepEqual(
        findOcrGibberishIssues(doc.hmu2025Ref.sectionHeading),
        [],
        `${file} hmu2025Ref.sectionHeading failed OCR Gibberish Gate: "${doc.hmu2025Ref.sectionHeading}"`,
      );
    }

    if (doc.structuredFacts && Object.keys(doc.structuredFacts).length > 0) {
      structuredFactsTotal++;
      for (const [k, field] of Object.entries(doc.structuredFacts)) {
        if (!field) continue;
        assert.ok(typeof field.vi === 'string' && field.vi.length > 0, `${file} structuredFacts.${k}.vi empty`);
        assert.ok(field.vi.length <= 220, `${file} structuredFacts.${k}.vi exceeds 220 chars (${field.vi.length})`);
        assert.deepEqual(
          findOcrGibberishIssues(field.vi),
          [],
          `${file} structuredFacts.${k}.vi failed OCR Gibberish Gate: "${field.vi}"`,
        );
        if (field.en) {
          assert.ok(field.en.length <= 220, `${file} structuredFacts.${k}.en exceeds 220 chars`);
        }
      }
    }

    for (const d of doc.details) {
      assert.ok(d.id && d.nameVi && d.nameEn && d.sourceRef, `${file} detail missing required fields`);
      assert.ok(validPlacementStatuses.has(d.placementStatus), `${file} detail ${d.id} invalid placementStatus`);
      assert.ok(d.summaryVi.length <= 220, `${file} detail ${d.id} summaryVi exceeds 220 chars`);
      assert.ok(d.summaryEn.length <= 220, `${file} detail ${d.id} summaryEn exceeds 220 chars`);
      assert.deepEqual(
        findOcrGibberishIssues(d.nameVi, {allowLowercaseStart: true}),
        [],
        `${file} detail ${d.id} nameVi failed OCR Gibberish Gate: "${d.nameVi}"`,
      );
      assert.deepEqual(
        findOcrGibberishIssues(d.summaryVi),
        [],
        `${file} detail ${d.id} summaryVi failed OCR Gibberish Gate: "${d.summaryVi}"`,
      );
      if (d.placementStatus === 'unplaced') {
        unplacedTotal++;
        assert.equal(d.pinLocalPos, undefined, `${file} unplaced detail ${d.id} must NOT have fake pinLocalPos`);
        assert.equal(d.pinNormal, undefined, `${file} unplaced detail ${d.id} must NOT have fake pinNormal`);
        assert.equal(d.idealCameraOffset, undefined, `${file} unplaced detail ${d.id} must NOT have fake idealCameraOffset`);
      } else if (d.placementStatus === 'subpart_mesh') {
        subpartMeshTotal++;
        assert.ok(d.partId && partById.has(d.partId), `${file} subpart_mesh ${d.id} must have valid partId`);
      }
      for (const relId of d.relatedConceptIds ?? []) {
        assert.ok(conceptIdSet.has(relId), `${file} detail ${d.id} invalid relatedConceptId ${relId}`);
      }
    }
  }

  // Starter integrity checks (exact geometry & detail count preserved)
  assert.equal(JSON.parse(readFileSync(resolve(dataDir, 'FMA24474.json'), 'utf8')).details.length, 8);
  assert.equal(JSON.parse(readFileSync(resolve(dataDir, 'FMA24475.json'), 'utf8')).details.length, 8);
  assert.equal(JSON.parse(readFileSync(resolve(dataDir, 'FMA37684.json'), 'utf8')).details.length, 3);
  assert.equal(JSON.parse(readFileSync(resolve(dataDir, 'FMA37685.json'), 'utf8')).details.length, 3);
  assert.equal(JSON.parse(readFileSync(resolve(dataDir, 'FMA7088.json'), 'utf8')).details.length, 8);
  assert.equal(JSON.parse(readFileSync(resolve(dataDir, 'FMA3768.json'), 'utf8')).details.length, 3);

  // Clinical innervation & OCR regression assertions on previously flagged concepts
  const obtExt = JSON.parse(readFileSync(resolve(dataDir, 'FMA22327.json'), 'utf8'));
  assert.match(obtExt.structuredFacts?.innervation?.vi ?? '', /thần kinh bịt/i, 'FMA22327 obturator externus must be innervated by obturator nerve');
  assert.doesNotMatch(obtExt.structuredFacts?.innervation?.vi ?? '', /mông trên|mông dưới/i, 'FMA22327 must NOT be misassigned gluteal nerves');

  const deltoidClav = JSON.parse(readFileSync(resolve(dataDir, 'FMA34677.json'), 'utf8'));
  assert.match(deltoidClav.structuredFacts?.innervation?.vi ?? '', /thần kinh nách/i, 'FMA34677 deltoid must be innervated by axillary nerve');
  assert.ok(deltoidClav.structuredFacts?.origin?.vi && deltoidClav.structuredFacts?.insertion?.vi && deltoidClav.structuredFacts?.action?.vi);

  const abdPollLong = JSON.parse(readFileSync(resolve(dataDir, 'FMA38515.json'), 'utf8'));
  assert.match(abdPollLong.structuredFacts?.innervation?.vi ?? '', /thần kinh (?:gian cốt sau|quay)/i, 'FMA38515 must be innervated by posterior interosseous / radial nerve');

  const humerusL = JSON.parse(readFileSync(resolve(dataDir, 'FMA23131.json'), 'utf8'));
  assert.doesNotMatch(humerusL.structuredFacts?.location?.vi ?? '', /^Rãnh gian củ/i, 'FMA23131 humerus location must not be a sub-groove description');
  assert.doesNotMatch(humerusL.structuredFacts?.morphology?.vi ?? '', /^Thân xương\s+Thân xương/i, 'FMA23131 morphology must not repeat leading title');

  const patellaR = JSON.parse(readFileSync(resolve(dataDir, 'FMA24486.json'), 'utf8'));
  assert.doesNotMatch(patellaR.hmu2025Ref?.sectionHeading ?? '', /XƯƠNG BÁNH CHè/, 'FMA24486 heading must be cleanly cased');
  assert.ok(patellaR.structuredFacts?.location?.vi && patellaR.structuredFacts.location.vi.length > 20, 'FMA24486 must have clean structuredFacts.location.vi');
  assert.doesNotMatch(patellaR.structuredFacts?.location?.vi ?? '', /\b(?:Đinh|dinh|nam ngay)\b/, 'FMA24486 location must not contain unaccented OCR words');
  assert.doesNotMatch(patellaR.structuredFacts?.location?.vi ?? '', /khớp gối\s+mặt trước/i, 'FMA24486 location must keep sentence period before Mặt trước');
  assert.doesNotMatch(patellaR.structuredFacts?.relations?.vi ?? '', /che phủ\s+mặt sau/i, 'FMA24486 relations must keep sentence period before Mặt sau');

  const phalanx4Toe = JSON.parse(readFileSync(resolve(dataDir, 'FMA32620.json'), 'utf8'));
  assert.ok(/^\p{Lu}/u.test(phalanx4Toe.structuredFacts?.morphology?.vi ?? ''), 'FMA32620 morphology must start with uppercase complete sentence');

  const heartDoc = JSON.parse(readFileSync(resolve(dataDir, 'FMA7088.json'), 'utf8'));
  assert.equal(heartDoc.system, 'cardiac', 'FMA7088 JSON system must be cardiac');
  assert.equal(heartDoc.coverageTier, 'subpart_interactive', 'FMA7088 JSON coverageTier must be subpart_interactive');
  assert.equal(dataIndex.concepts.FMA7088?.system, 'cardiac', 'FMA7088 index system must be cardiac');
  assert.equal(dataIndex.concepts.FMA7088?.inspectArchetype, 'multi_part_organ', 'FMA7088 index inspectArchetype must be multi_part_organ');
  assert.equal(dataIndex.concepts.FMA7088?.coverageTier, 'subpart_interactive', 'FMA7088 index coverageTier must be subpart_interactive');

  // Core system minimum coverage assertions
  for (const sys of SYSTEMS) {
    assert.ok(bySysCounts[sys.id].detailed > 0, `System ${sys.id} must have >= 1 detailed JSON`);
  }
  const pctOf = sysId => bySysCounts[sysId].detailed / bySysCounts[sysId].total;
  assert.ok(pctOf('skeletal') >= 0.55, `skeletal coverage >= 55%, got ${(pctOf('skeletal') * 100).toFixed(1)}%`);
  assert.ok(pctOf('muscular') >= 0.55, `muscular coverage >= 55%, got ${(pctOf('muscular') * 100).toFixed(1)}%`);
  assert.ok(pctOf('cardiac') >= 0.65, `cardiac coverage >= 65%, got ${(pctOf('cardiac') * 100).toFixed(1)}%`);
  assert.ok(pctOf('respiratory') >= 0.70, `respiratory coverage >= 70%, got ${(pctOf('respiratory') * 100).toFixed(1)}%`);
  assert.ok(pctOf('digestive') >= 0.6, `digestive coverage >= 60%, got ${(pctOf('digestive') * 100).toFixed(1)}%`);
  assert.ok(pctOf('nervous') >= 0.50, `nervous coverage >= 50%, got ${(pctOf('nervous') * 100).toFixed(1)}%`);
  assert.ok(pctOf('arterial') >= 0.6, `arterial coverage >= 60%, got ${(pctOf('arterial') * 100).toFixed(1)}%`);
  assert.ok(pctOf('venous') >= 0.6, `venous coverage >= 60%, got ${(pctOf('venous') * 100).toFixed(1)}%`);
  assert.ok(structuredFactsTotal >= 300, `structuredFactsTotal >= 300, got ${structuredFactsTotal}`);
  assert.ok(unplacedTotal >= 200, `unplacedTotal >= 200, got ${unplacedTotal}`);
  assert.ok(subpartMeshTotal >= 30000, `subpartMeshTotal >= 30000, got ${subpartMeshTotal}`);
}

console.log('Pro-Inspect unit, full-corpus 15-system, safety & coverage tests passed.');
