import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runAudit} from './audit-anatomy-classification.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_PATH = resolve(ROOT, 'public/models/atlas.json');
const FIX_LOG_PATH = resolve(ROOT, 'docs/en-vi/ATLAS_ANATOMY_FIX_LOG.json');

const atlas = JSON.parse(readFileSync(ATLAS_PATH, 'utf8'));
const fixLog = JSON.parse(readFileSync(FIX_LOG_PATH, 'utf8'));

// 1. Structural & bidirectional integrity of 2,455 parts and 3,686 concepts
assert.equal(atlas.parts.length, 2455, 'atlas must contain exactly 2,455 parts');
assert.equal(atlas.concepts.length, 3686, 'atlas must contain exactly 3,686 concepts');

const partById = new Map();
for (const part of atlas.parts) {
  assert.ok(part.id && !partById.has(part.id), `Duplicate or empty part id: ${part.id}`);
  partById.set(part.id, part);
}
assert.equal(partById.size, 2455);

const conceptById = new Map();
for (const concept of atlas.concepts) {
  assert.ok(concept.id && !conceptById.has(concept.id), `Duplicate or empty concept id: ${concept.id}`);
  conceptById.set(concept.id, concept);
  assert.ok(Array.isArray(concept.elements) && concept.elements.length > 0, `Concept ${concept.id} has empty elements`);
  const seen = new Set();
  for (const el of concept.elements) {
    assert.ok(partById.has(el), `Concept ${concept.id} references unknown part ${el}`);
    assert.ok(!seen.has(el), `Concept ${concept.id} has duplicate element ${el}`);
    seen.add(el);
  }
}
assert.equal(conceptById.size, 3686);

for (const part of atlas.parts) {
  const concept = conceptById.get(part.conceptId);
  assert.ok(concept, `Part ${part.id} references unknown conceptId ${part.conceptId}`);
  assert.ok(
    concept.elements.includes(part.id),
    `Bidirectional integrity failed: concept ${concept.id} (${part.name}) does not include ${part.id}`,
  );
}

// 2. Binary chunk metadata remains intact and untouched
assert.equal(atlas.chunks.length, 17, 'atlas must contain all 17 chunks (15 BodyParts3D + Batch 2A + Batch 2B)');
for (const chunk of atlas.chunks) {
  const binName = chunk.url.split('/').pop();
  const gzName = chunk.gzip.split('/').pop();
  assert.equal(statSync(resolve(ROOT, 'public/models', binName)).size, chunk.bytes, `${binName} size unchanged`);
  assert.equal(statSync(resolve(ROOT, 'public/models', gzName)).size, chunk.gzipBytes, `${gzName} size unchanged`);
}
for (const part of atlas.parts) {
  const chunk = atlas.chunks[part.chunk];
  assert.ok(chunk, `Invalid chunk index on ${part.id}`);
  assert.ok(part.indices + part.indexCount * 4 <= chunk.bytes, `Part ${part.id} exceeds chunk byte length`);
}

// 3. Re-run audit in-memory and assert zero critical & laterality errors
const auditSummary = runAudit({writeFiles: false});
assert.equal(auditSummary.countsBySeverity.CRITICAL_WRONG_SYSTEM, 0, 'CRITICAL_WRONG_SYSTEM must be 0');
assert.equal(auditSummary.countsBySeverity.LATERALITY_3D, 0, 'LATERALITY_3D must be 0');
assert.equal(auditSummary.countsBySeverity.TRANSLATION_TYPE_MISMATCH, 0, 'TRANSLATION_TYPE_MISMATCH must be 0');
assert.equal(auditSummary.bilateralSystemMismatches, 0, 'Bilateral system mismatches must be 0');
assert.equal(auditSummary.bugDrivenMultiSystemConcepts, 0, 'Bug-driven multi-system concepts must be 0');

// 4. Exact post-fix system counts summing to 2,455
const expectedSystemCounts = {
  skeletal: 244,
  muscular: 454,
  connective: 111,
  cardiac: 23,
  nervous: 188,
  sensory: 47,
  respiratory: 146,
  digestive: 137,
  venous: 406,
  arterial: 641,
  endocrine: 9,
  lymphatic: 20,
  urinary: 8,
  reproductive: 12,
  integumentary: 9,
};
assert.deepEqual(auditSummary.systemCounts, expectedSystemCounts, 'Post-fix system counts must match expected totals');
assert.equal(
  Object.values(auditSummary.systemCounts).reduce((sum, n) => sum + n, 0),
  2455,
  'System counts must sum to 2,455',
);

// Batch 2B spot checks: cranial nerves, bronchi/lungs, inner/middle ear, lymph nodes, thyroid, buccinator, nails
assert.equal(partById.get('ZB0011')?.system, 'nervous', 'ZB0011 (Left vagus nerve) must be nervous');
assert.equal(partById.get('ZB0012')?.system, 'nervous', 'ZB0012 (Right vagus nerve) must be nervous');
assert.equal(partById.get('ZB0101')?.system, 'respiratory', 'ZB0101 (Upper lobe of right lung) must be respiratory');
assert.equal(partById.get('ZB0111')?.system, 'respiratory', 'ZB0111 (Right superior lobar bronchus) must be respiratory');
assert.equal(partById.get('ZB0134')?.system, 'connective', 'ZB0134 (Median cricothyroid ligament) must be connective');
assert.equal(partById.get('ZB0203')?.system, 'sensory', 'ZB0203 (Left malleus) must be sensory');
assert.equal(partById.get('ZB0209')?.system, 'sensory', 'ZB0209 (Left cochlea) must be sensory');
assert.equal(partById.get('ZB0308')?.system, 'lymphatic', 'ZB0308 (Mediastinal lymph nodes) must be lymphatic');
assert.equal(partById.get('ZB0401')?.system, 'endocrine', 'ZB0401 (Thyroid gland) must be endocrine');
assert.equal(partById.get('ZB0411')?.system, 'muscular', 'ZB0411 (Left buccinator) must be muscular');
assert.equal(partById.get('ZB0421')?.system, 'skeletal', 'ZB0421 (Coccyx) must be skeletal');
assert.equal(partById.get('ZB0471')?.system, 'integumentary', 'ZB0471 (Left fingernails) must be integumentary');

// Batch 2A spot checks: mirrored right longus colli & Z-Anatomy geometry
assert.equal(partById.get('FJ1557M')?.system, 'muscular', 'FJ1557M (mirrored inferior oblique right longus colli) must be muscular');
assert.equal(partById.get('FJ1600M')?.system, 'muscular', 'FJ1600M (mirrored superior oblique right longus colli) must be muscular');
assert.equal(partById.get('FJ1601M')?.system, 'muscular', 'FJ1601M (mirrored vertical intermediate right longus colli) must be muscular');
assert.equal(partById.get('ZA0001')?.system, 'muscular', 'ZA0001 (Left latissimus dorsi) must be muscular');
assert.equal(partById.get('ZA0002')?.system, 'muscular', 'ZA0002 (Right latissimus dorsi) must be muscular');
assert.equal(partById.get('ZA0101')?.system, 'connective', 'ZA0101 (Anterior longitudinal ligament) must be connective');
assert.equal(partById.get('ZA0137')?.system, 'connective', 'ZA0137 (Left ACL) must be connective');
assert.equal(partById.get('ZA0138')?.system, 'connective', 'ZA0138 (Right ACL) must be connective');

// 5. Representative spot checks
assert.equal(partById.get('FJ1423M')?.system, 'connective', 'FJ1423M (Left iliotibial tract) must be connective');
assert.equal(partById.get('FJ1423')?.system, 'connective', 'FJ1423 (Right iliotibial tract) must be connective');
assert.equal(partById.get('FJ1504M')?.system, 'muscular', 'FJ1504M (Left subscapularis) must be muscular');
assert.equal(partById.get('FJ1730')?.system, 'nervous', 'FJ1730 (Third ventricle) must be nervous');
assert.equal(partById.get('FJ1438M')?.system, 'muscular', 'FJ1438M (Left tensor fasciae latae) must be muscular');
assert.equal(partById.get('FJ2418')?.system, 'cardiac', 'FJ2418 (papillary muscle) must be cardiac');
assert.equal(partById.get('FJ2818')?.system, 'digestive', 'FJ2818 (Hepatovenous segment II) must be digestive');
assert.equal(partById.get('FJ3265')?.system, 'skeletal', 'FJ3265 (Left lacrimal bone) must be skeletal');
assert.equal(partById.get('FJ3263')?.system, 'skeletal', 'FJ3263 (Left inferior nasal concha) must be skeletal');

// LATERALITY_3D checks
const centerX = p => (p.bounds[0][0] + p.bounds[1][0]) / 2;
const fj2190 = partById.get('FJ2190');
assert.equal(fj2190?.name, 'Left fibular vein');
assert.equal(fj2190?.conceptId, 'FMA44886');
assert.ok(centerX(fj2190) > 0.02, 'FJ2190 must sit on anatomical Left (+X)');
assert.ok(conceptById.get('FMA44886')?.elements.includes('FJ2190'));
assert.ok(!conceptById.get('FMA44885')?.elements.includes('FJ2190'));

for (const [leftId, rightId, expectedLeftConcept, expectedRightConcept] of [
  ['FJ1469M', 'FJ1469', 'FMA37389', 'FMA37388'],
  ['FJ1736', 'FJ1735', 'FMA73462', 'FMA73461'],
  ['FJ2742', 'FJ2754', 'FMA46634', 'FMA46633'],
  ['FJ3589', 'FJ3493', 'FMA4950', 'FMA4843'],
]) {
  const lp = partById.get(leftId);
  const rp = partById.get(rightId);
  assert.ok(/\bleft\b/i.test(lp.name), `${leftId} must be Left`);
  assert.ok(/\bright\b/i.test(rp.name), `${rightId} must be Right`);
  assert.equal(lp.conceptId, expectedLeftConcept);
  assert.equal(rp.conceptId, expectedRightConcept);
  assert.ok(centerX(lp) > centerX(rp), `${leftId} (+X) must be left of ${rightId} (-X)`);
}
assert.equal(partById.get('FJ2742')?.system, 'muscular');
assert.equal(partById.get('FJ2754')?.system, 'muscular');

// BORDERLINE_POLICY spot checks
assert.equal(partById.get('FJ1254')?.system, 'digestive', 'Teeth must be digestive');
assert.equal(partById.get('FJ3202')?.system, 'skeletal', 'Intervertebral disk kept in skeletal');
assert.equal(partById.get('FJ3239')?.system, 'skeletal', 'Costal cartilage kept in skeletal');
assert.equal(partById.get('FJ1291')?.system, 'connective', 'Orbital common tendinous ring moved to connective');
assert.equal(partById.get('FJ1320')?.system, 'connective', 'Suspensory ligament of lens moved to connective');
assert.equal(partById.get('FJ1324')?.system, 'connective', 'Tarsal plate moved to connective');
assert.equal(partById.get('FJ2762')?.system, 'digestive', 'Uvular muscle moved to digestive');
assert.equal(partById.get('FJ2778')?.system, 'respiratory', 'Intrinsic laryngeal muscle moved to respiratory');
assert.equal(partById.get('FJ2809')?.system, 'respiratory', 'Transverse arytenoid moved to respiratory');
assert.equal(partById.get('FJ2543')?.system, 'muscular', 'External anal sphincter kept in muscular');
assert.equal(partById.get('FJ1895')?.system, 'digestive', 'Pancreas kept in digestive');
assert.equal(partById.get('FJ2814')?.system, 'integumentary', 'Lip kept in integumentary');

// Patch log sanity check
assert.equal(fixLog.specialMuscularDecisions.length, 15);
assert.equal(fixLog.summaryCounts.criticalSystemChanges, 70);

console.log(
  'Atlas anatomy regression tests passed: 2,455 parts, 3,686 concepts, CRITICAL_WRONG_SYSTEM=0, LATERALITY_3D=0, TRANSLATION_TYPE_MISMATCH=0.',
);
