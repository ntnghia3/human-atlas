import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(join(fileURLToPath(import.meta.url), '..', '..'));
const path = (...parts) => join(ROOT, ...parts);
const readJson = file => JSON.parse(readFileSync(path(...file), 'utf8'));
const readJsonl = file => readFileSync(path(...file), 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
const sha256File = file => createHash('sha256').update(readFileSync(path(...file))).digest('hex');

const snapshot = readJson(['.local', 'stage3-pre-snapshot.json']);
const records = readJsonl(['data', 'terminology', 'research', 'm04b2i', 'localization-records.jsonl']);
const quality = readJsonl(['data', 'terminology', 'research', 'm04b2i', 'quality-review.jsonl']);
const summary = readJson(['data', 'terminology', 'research', 'm04b2i', 'coverage-summary.json']);
const b2hManifest = readJson(['data', 'terminology', 'research', 'm04b2h', 'run-manifest.json']);
const releaseDoc = readJson(['data', 'terminology', 'release.json']);
const reviewersDoc = readJson(['data', 'terminology', 'reviewers.json']);
const directMatches = readJsonl(['data', 'terminology', 'research', 'm04b2i-hmu2025', 'hmu2025-direct-matches.jsonl']);
const conflicts = readJsonl(['data', 'terminology', 'research', 'm04b2i-hmu2025', 'hmu2025-conflicts-and-variants.jsonl']);
const stage3Summary = readJson(['data', 'terminology', 'research', 'm04b2i-hmu2025', 'stage3-summary.json']);

assert.equal(records.length, 3432);
assert.equal(summary.verified, 841);
assert.equal(summary.provisionalSourced, 212);
assert.equal(summary.provisionalTranslated, 2379);
assert.equal(summary.noTranslationAvailable, 0);

// 1. All 841 VERIFIED records are byte-identical to pre-Stage-3 snapshot
const preVerified = snapshot.records.filter(r => r.evidenceStatus === 'VERIFIED');
const postById = new Map(records.map(r => [r.conceptId, r]));
assert.equal(preVerified.length, 841);
for (const pre of preVerified) {
  assert.deepEqual(postById.get(pre.conceptId), pre, `VERIFIED record mutated: ${pre.conceptId}`);
}

// 2. Zero automated QA flags remain
assert.equal(summary.quality.flaggedRecords, 0);
assert.equal(quality.filter(q => q.findings.length > 0).length, 0);
assert.equal(stage3Summary.after.qualityFlaggedRecords, 0);

// 3. Every HMU_2025 direct match carries valid schema provenance and stays PROVISIONAL_SOURCED / verified: false
assert.equal(directMatches.length, 133);
for (const dm of directMatches) {
  const rec = postById.get(dm.conceptId);
  assert.ok(rec);
  assert.equal(rec.evidenceStatus, 'PROVISIONAL_SOURCED');
  assert.equal(rec.verified, false);
  const hmuProv = (rec.provenance ?? []).find(p => p.sourceId === 'HMU_2025');
  assert.ok(hmuProv, `Missing HMU_2025 provenance on ${dm.conceptId}`);
  assert.equal(hmuProv.sourceRevision, 'HMU-2025-3E-730P');
  assert.ok(Number.isInteger(hmuProv.locator?.page) && hmuProv.locator.page > 0);
  assert.ok(typeof hmuProv.locator?.chapter === 'string' && hmuProv.locator.chapter.length > 0);
  assert.ok((rec.sourceRefs ?? []).some(ref => ref.startsWith('HMU_2025:')));
}

// 3b. Finalized SOURCE_CONFLICT display rules and zero ALL-CAPS in non-VERIFIED records
assert.equal(postById.get('FMA50723')?.vietnamese, 'Tĩnh mạch');
assert.deepEqual(postById.get('FMA50723')?.variants, ['Tĩnh mạch']);
assert.equal(postById.get('FMA22534')?.vietnamese, 'Cơ duỗi các ngón chân dài');
assert.deepEqual(postById.get('FMA22534')?.variants, ['Cơ duỗi các ngón chân dài']);
assert.equal(postById.get('FMA24499')?.vietnamese, 'Xương thuyền');
assert.deepEqual(postById.get('FMA24499')?.variants, ['Xương thuyền', 'Xương ghe']);
assert.equal(postById.get('FMA9600')?.vietnamese, 'Tuyến tiền liệt');
assert.deepEqual(postById.get('FMA9600')?.variants, ['Tuyến tiền liệt']);
const nonVerifiedAllCaps = records.filter(r => {
  if (r.evidenceStatus === 'VERIFIED') return false;
  const letters = [...r.vietnamese].filter(ch => /\p{L}/u.test(ch));
  const uppers = letters.filter(ch => ch === ch.toLocaleUpperCase('vi') && ch !== ch.toLocaleLowerCase('vi'));
  return letters.length >= 3 && uppers.length / letters.length >= 0.75;
});
assert.equal(nonVerifiedAllCaps.length, 0, 'Non-VERIFIED records must not retain ALL-CAPS headings');

// 4. All 7 SOURCE_CONFLICT and 2 SOURCE_VARIANT are preserved
assert.equal(records.filter(r => r.sourceDisposition === 'SOURCE_CONFLICT').length, 7);
assert.equal(records.filter(r => r.sourceDisposition === 'SOURCE_VARIANT').length, 2);
assert.equal(conflicts.filter(c => c.category === 'SOURCE_CONFLICT').length, 7);
assert.equal(conflicts.filter(c => c.category === 'SOURCE_VARIANT').length, 2);

// 5. Release gate, reviewers, and historical M04B2H artifacts remain untouched
assert.equal(releaseDoc.releaseStatus, 'UNRELEASED');
assert.equal(reviewersDoc.reviewers.length, 0);
for (const [file, expected] of Object.entries(b2hManifest.outputHashes)) {
  assert.equal(sha256File(file.split('/')), expected, `Historical M04B2H mutated: ${file}`);
}
for (const [file, expected] of Object.entries(b2hManifest.productionHashes)) {
  assert.equal(sha256File(file.split('/')), expected, `Production file mutated: ${file}`);
}

// 6. Priority 3 groups have 0 QA flags
assert.equal(stage3Summary.priorityGroups.skeletal.partCount, 243);
assert.equal(stage3Summary.priorityGroups.skeletal.qaFlaggedCount, 0);
assert.equal(stage3Summary.priorityGroups.muscular.partCount, 413);
assert.equal(stage3Summary.priorityGroups.muscular.qaFlaggedCount, 0);

// 7. Determinism check: rerunning Stage 3 produces identical output hashes
const watched = [
  ['data', 'terminology', 'research', 'm04b2i', 'localization-records.jsonl'],
  ['data', 'terminology', 'research', 'm04b2i', 'coverage-summary.json'],
  ['data', 'terminology', 'research', 'm04b2i', 'quality-review.jsonl'],
  ['data', 'terminology', 'research', 'm04b2i-hmu2025', 'stage3-summary.json'],
];
const beforeHashes = watched.map(sha256File);
execFileSync(process.execPath, [path('scripts', 'hmu2025-stage3-standardize.mjs')], {cwd: ROOT, stdio: 'ignore'});
const afterHashes = watched.map(sha256File);
assert.deepEqual(afterHashes, beforeHashes, 'Stage 3 standardization must be deterministic');

console.log('HMU 2025 Stage 3 standardization, immutability, zero-QA-flag, and determinism tests passed.');
