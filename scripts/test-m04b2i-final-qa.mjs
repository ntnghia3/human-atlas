import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {getMessage} from '../app/localization.ts';
import {matchesTerminologyQuery, resolveConceptLocalization, resolveConceptName} from '../app/terminology.ts';

const ROOT = resolve(join(fileURLToPath(import.meta.url), '..', '..'));
const path = (...parts) => join(ROOT, ...parts);
const readJson = file => JSON.parse(readFileSync(path(...file), 'utf8'));
const readJsonl = file => readFileSync(path(...file), 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
const sha256File = file => createHash('sha256').update(readFileSync(path(...file))).digest('hex');

const atlas = readJson(['public', 'models', 'atlas.json']);
const records = readJsonl(['data', 'terminology', 'research', 'm04b2i', 'localization-records.jsonl']);
const generated = readJsonl(['data', 'terminology', 'research', 'm04b2i', 'provisional-translations.jsonl']);
const quality = readJsonl(['data', 'terminology', 'research', 'm04b2i', 'quality-review.jsonl']);
const catalog = readJson(['data', 'terminology', 'research', 'm04b2i', 'localization-catalog.json']);
const summary = readJson(['data', 'terminology', 'research', 'm04b2i-qa', 'qa-summary.json']);
const decisions = readJsonl(['data', 'terminology', 'research', 'm04b2i-qa', 'qa-decisions.jsonl']);
const repaired = readJsonl(['data', 'terminology', 'research', 'm04b2i-qa', 'repaired-translations.jsonl']);
const humanReview = readJsonl(['data', 'terminology', 'research', 'm04b2i-qa', 'residual-human-review.jsonl']);
const manifest = readJson(['data', 'terminology', 'research', 'm04b2i-qa', 'run-manifest.json']);
const m04b2iManifest = readJson(['data', 'terminology', 'research', 'm04b2i', 'run-manifest.json']);
const b2hManifest = readJson(['data', 'terminology', 'research', 'm04b2h', 'run-manifest.json']);

const flagged = quality.filter(item => item.findings?.length > 0).map(item => item.conceptId);
const recordById = new Map(records.map(record => [record.conceptId, record]));
const conflicts = records.filter(record => record.sourceDisposition === 'SOURCE_CONFLICT').map(record => record.conceptId);
const variants = records.filter(record => record.sourceDisposition === 'SOURCE_VARIANT').map(record => record.conceptId);
const allowedStatuses = new Set(['QA_CLEAR', 'QA_REPAIRED', 'QA_RETAIN_PROVISIONAL', 'QA_CONFLICT_PRESERVED', 'QA_NEEDS_HUMAN_REVIEW']);

assert.equal(atlas.concepts.length, 3432);
assert.equal(records.length, 3432);
assert.equal(catalog.records.length, 3432);
assert.equal(flagged.length, 0, 'Stage 3 QA must leave 0 flagged records');
assert.equal(conflicts.length, 7);
assert.equal(variants.length, 2);

// Historical M04B2I-QA artifact integrity
assert.equal(decisions.length, 280);
assert.equal(new Set(decisions.map(item => item.conceptId)).size, 280);
assert.ok(decisions.every(item => allowedStatuses.has(item.qaStatus)));
assert.deepEqual(summary.classifications, Object.fromEntries([...allowedStatuses].map(status => [status, decisions.filter(item => item.qaStatus === status).length])));
assert.equal(Object.values(summary.classifications).reduce((sum, count) => sum + count, 0), 280);
assert.equal(summary.targetTotal, 280);
assert.equal(summary.generatedFlagged, 271);
assert.equal(summary.conflicts, 7);
assert.equal(summary.variants, 2);
assert.equal(repaired.length, summary.classifications.QA_REPAIRED);
assert.equal(humanReview.length, summary.remainingHumanReview);

// Post-Stage-3 catalog accounting & conflict display invariants
assert.ok(records.every(record => record.english && record.vietnamese.trim()));
assert.equal(records.filter(record => record.evidenceStatus === 'VERIFIED').length, 841);
assert.equal(records.filter(record => record.evidenceStatus === 'PROVISIONAL_SOURCED').length, 212);
assert.equal(records.filter(record => record.evidenceStatus === 'PROVISIONAL_TRANSLATED').length, 2379);
assert.equal(records.filter(record => record.evidenceStatus === 'NO_TRANSLATION_AVAILABLE').length, 0);
assert.equal(generated.length, 2379);
assert.ok(records.filter(record => record.evidenceStatus === 'PROVISIONAL_TRANSLATED').every(record => record.verified === false && record.sourceRefs.length === 0));

assert.equal(recordById.get('FMA50723')?.vietnamese, 'Tĩnh mạch');
assert.equal(recordById.get('FMA22534')?.vietnamese, 'Cơ duỗi các ngón chân dài');
assert.equal(recordById.get('FMA24499')?.vietnamese, 'Xương thuyền');
assert.equal(resolveConceptName({id: 'FMA3711', name: 'segment of artery', elements: []}, 'vi'), 'đoạn động mạch');
assert.equal(matchesTerminologyQuery({id: 'FMA3711', name: 'segment of artery', elements: []}, 'đoạn động mạch'), true);
assert.equal(resolveConceptName({id: 'FMA3711', name: 'segment of artery', elements: []}, 'en'), 'segment of artery');
assert.equal(resolveConceptLocalization({id: 'FMA3711', name: 'segment of artery'})?.evidenceStatus, 'PROVISIONAL_TRANSLATED');
assert.equal(getMessage('vi', 'evidence.verified'), 'Đã xác minh');
assert.equal(getMessage('vi', 'evidence.provisionalSourced'), 'Chưa xác minh đầy đủ');
assert.equal(getMessage('vi', 'evidence.provisionalTranslated'), 'Chưa xác định nguồn');
assert.equal(getMessage('vi', 'detail.evidenceVariantNote'), 'Có biến thể nguồn');

const qaOutputNames = ['qa-decisions.jsonl', 'repaired-translations.jsonl', 'residual-human-review.jsonl', 'qa-summary.json'];
for (const name of qaOutputNames) assert.equal(sha256File(['data', 'terminology', 'research', 'm04b2i-qa', name]), manifest.outputHashes[`data/terminology/research/m04b2i-qa/${name}`], `${name} hash`);
for (const name of ['localization-records.jsonl', 'localization-catalog.json', 'provisional-translations.jsonl', 'quality-review.jsonl', 'coverage-summary.json']) {
  assert.equal(sha256File(['data', 'terminology', 'research', 'm04b2i', name]), m04b2iManifest.outputHashes[`data/terminology/research/m04b2i/${name}`], `${name} base hash`);
}
for (const [file, expected] of Object.entries(b2hManifest.outputHashes)) assert.equal(sha256File(file.split('/')), expected, `historical artifact unchanged: ${file}`);
for (const [file, expected] of Object.entries(b2hManifest.productionHashes)) assert.equal(sha256File(file.split('/')), expected, `production artifact unchanged: ${file}`);

const watched = [
  ...['localization-records.jsonl', 'localization-catalog.json', 'provisional-translations.jsonl', 'quality-review.jsonl', 'coverage-summary.json'].map(name => ['data', 'terminology', 'research', 'm04b2i', name]),
];
const beforeHashes = watched.map(sha256File);
execFileSync(process.execPath, [path('scripts', 'hmu2025-stage3-standardize.mjs')], {cwd: ROOT, stdio: 'ignore'});
const afterHashes = watched.map(sha256File);
assert.deepEqual(afterHashes, beforeHashes, 'Stage 3 / final QA regeneration is deterministic');

console.log('M04B2I final QA accounting, HMU_2025 conflict resolution, historical immutability, and deterministic regeneration tests passed.');
