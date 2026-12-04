import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const QA_DIR = join(ROOT, 'data', 'terminology', 'research', 'm04b2i-qa-translation');
const CHUNK_DIR = join(QA_DIR, 'final-review-chunks');
const CHUNK_SIZE = 200;

function readJsonl(path) {
  return readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

function writeJsonl(path, values) {
  writeFileSync(path, values.map(value => JSON.stringify(value)).join('\n') + (values.length ? '\n' : ''), 'utf8');
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function conceptNumber(conceptId) {
  return Number(String(conceptId).replace(/^FMA/u, ''));
}

function sortedIds(values) {
  return [...values].sort((left, right) => conceptNumber(left) - conceptNumber(right));
}

function idsOf(values) {
  return new Set(values.map(value => value.conceptId));
}

function duplicateIds(values) {
  const counts = new Map();
  for (const value of values) counts.set(value.conceptId, (counts.get(value.conceptId) ?? 0) + 1);
  return sortedIds([...counts].filter(([, count]) => count > 1).map(([conceptId]) => conceptId));
}

function intersection(left, right) {
  return new Set([...left].filter(value => right.has(value)));
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function auditAndBuild() {
  const patches = readJsonl(join(QA_DIR, 'translation-review-patches.jsonl'));
  const unresolved = readJsonl(join(QA_DIR, 'unresolved-grouped-corrections.jsonl'));
  const missing = readJsonl(join(QA_DIR, 'missing-from-report.jsonl'));
  const records = readJsonl(join(ROOT, 'data', 'terminology', 'research', 'm04b2i', 'localization-records.jsonl'));
  const generated = records.filter(record => record.evidenceStatus === 'PROVISIONAL_TRANSLATED' && record.translationMethod === 'GENERATED_TRANSLATION');
  const recordById = new Map(generated.map(record => [record.conceptId, record]));
  const patchIds = idsOf(patches);
  const unresolvedIds = idsOf(unresolved);
  const missingIds = idsOf(missing);
  const generatedIds = new Set(recordById.keys());
  const overlaps = {
    patchUnresolved: sortedIds(intersection(patchIds, unresolvedIds)),
    patchMissing: sortedIds(intersection(patchIds, missingIds)),
    unresolvedMissing: sortedIds(intersection(unresolvedIds, missingIds)),
  };
  const duplicates = {
    patch: duplicateIds(patches),
    unresolved: duplicateIds(unresolved),
    missing: duplicateIds(missing),
  };
  const union = new Set([...patchIds, ...unresolvedIds, ...missingIds]);
  const outsideGenerated = sortedIds([...union].filter(conceptId => !generatedIds.has(conceptId)));
  const uncoveredGenerated = sortedIds([...generatedIds].filter(conceptId => !union.has(conceptId)));
  if (Object.values(overlaps).some(values => values.length) || Object.values(duplicates).some(values => values.length) || outsideGenerated.length || uncoveredGenerated.length) {
    throw new Error(JSON.stringify({overlaps, duplicates, outsideGenerated, uncoveredGenerated}, null, 2));
  }
  if (union.size !== generatedIds.size) throw new Error(`QA accounting union ${union.size} does not equal generated set ${generatedIds.size}`);

  const review = [
    ...unresolved.map(item => ({conceptId: item.conceptId, reason: 'UNRESOLVED_GROUPED'})),
    ...missing.map(item => ({conceptId: item.conceptId, reason: 'MISSING_FROM_REPORT'})),
  ].sort((left, right) => conceptNumber(left.conceptId) - conceptNumber(right.conceptId)).map(item => {
    const record = recordById.get(item.conceptId);
    if (!record) throw new Error(`Review concept is not a current generated record: ${item.conceptId}`);
    return {conceptId: record.conceptId, english: record.english, currentVietnamese: record.vietnamese, reason: item.reason};
  });
  if (review.length !== unresolvedIds.size + missingIds.size) throw new Error('Final review input is not the unresolved-plus-missing union');
  if (review.some(item => Object.keys(item).join(',') !== 'conceptId,english,currentVietnamese,reason')) throw new Error('Final review input contains unexpected fields');

  mkdirSync(CHUNK_DIR, {recursive: true});
  const finalReviewPath = join(QA_DIR, 'final-review-needed.jsonl');
  writeJsonl(finalReviewPath, review);
  const chunkCount = Math.ceil(review.length / CHUNK_SIZE);
  const chunks = [];
  for (let index = 0; index < chunkCount; index += 1) {
    const chunk = review.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
    const fileName = `final_review_${String(index + 1).padStart(2, '0')}_of_${String(chunkCount).padStart(2, '0')}.jsonl`;
    const path = join(CHUNK_DIR, fileName);
    writeJsonl(path, chunk);
    chunks.push({file: `final-review-chunks/${fileName}`, count: chunk.length, firstConceptId: chunk[0].conceptId, lastConceptId: chunk.at(-1).conceptId, sha256: sha256File(path)});
  }
  const manifest = {
    schemaVersion: 'M04B2I-TRANSLATION-QA-FINAL-REVIEW-MANIFEST-1',
    finalReviewFile: 'final-review-needed.jsonl',
    totalCount: review.length,
    chunkSize: CHUNK_SIZE,
    chunkCount,
    firstConceptId: review[0]?.conceptId ?? null,
    lastConceptId: review.at(-1)?.conceptId ?? null,
    sourceAccounting: {generated: generatedIds.size, patch: patchIds.size, unresolved: unresolvedIds.size, missing: missingIds.size, union: union.size},
    chunks,
  };
  writeJson(join(QA_DIR, 'final-review-manifest.json'), manifest);
  console.log(JSON.stringify({accounting: manifest.sourceAccounting, totalCount: review.length, chunkCount, chunks}, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) auditAndBuild();

export {auditAndBuild};
