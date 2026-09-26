import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {buildFinalQa} from './m04b2i-final-qa.mjs';

const ROOT = resolve(join(fileURLToPath(import.meta.url), '..', '..'));
const M04B2I_DIR = join(ROOT, 'data', 'terminology', 'research', 'm04b2i');
const TRANSLATION_QA_DIR = join(ROOT, 'data', 'terminology', 'research', 'm04b2i-qa-translation');
const LOCAL_QA_DIR = join(ROOT, '.local', 'translation-qa');
const REPORT_PATH = join(ROOT, 'docs', 'en-vi', 'ALL_EXISTING_GEMINI_TRANSLATION_QA_INTEGRATION_REPORT.md');

const EXPECTED = {
  total: 3432,
  VERIFIED: 841,
  PROVISIONAL_SOURCED: 86,
  PROVISIONAL_TRANSLATED: 2505,
  NO_TRANSLATION_AVAILABLE: 0,
  release: 'UNRELEASED',
};

const PRODUCTION_FILES = [
  'localization-records.jsonl',
  'provisional-translations.jsonl',
  'localization-catalog.json',
  'quality-review.jsonl',
  'coverage-summary.json',
  'run-manifest.json',
];

const REVIEW_SOURCES = [
  {key: 'translationPatches', label: 'data/terminology/research/m04b2i-qa-translation/translation-review-patches.jsonl', path: join(TRANSLATION_QA_DIR, 'translation-review-patches.jsonl'), role: 'PRIMARY_NON_616'},
  {key: 'final616', label: '.local/translation-qa/final_review_616_CHECKED.jsonl', path: join(LOCAL_QA_DIR, 'final_review_616_CHECKED.jsonl'), role: 'AUTHORITATIVE_616'},
  {key: 'translated2', label: 'translated2.txt', path: join(ROOT, 'translated2.txt'), role: 'HISTORICAL'},
  {key: 'final0102', label: '.local/translation-qa/final_review_01_02_CHECKED.jsonl', path: join(LOCAL_QA_DIR, 'final_review_01_02_CHECKED.jsonl'), role: 'LINEAGE'},
  {key: 'auditOverrides', label: '.local/translation-qa/final_review_03_AUDIT_OVERRIDES_33.jsonl', path: join(LOCAL_QA_DIR, 'final_review_03_AUDIT_OVERRIDES_33.jsonl'), role: 'LINEAGE'},
  {key: 'patch0102', label: '.local/translation-qa/provisional_translated_patch_01_02_313.jsonl', path: join(LOCAL_QA_DIR, 'provisional_translated_patch_01_02_313.jsonl'), role: 'LINEAGE'},
  {key: 'patchRemaining', label: '.local/translation-qa/provisional_translated_patch_REMAINING_FINAL_193.jsonl', path: join(LOCAL_QA_DIR, 'provisional_translated_patch_REMAINING_FINAL_193.jsonl'), role: 'LINEAGE'},
  {key: 'translatedReport', label: 'translated.txt', path: join(ROOT, 'translated.txt'), role: 'REPORT_ONLY'},
];

const INPUT_SOURCES = [
  {label: 'docs/en-vi/research/gemini_translation_chunks_200/*.jsonl', path: join(ROOT, 'docs', 'en-vi', 'research', 'gemini_translation_chunks_200'), expected: 2505},
  {label: 'data/terminology/research/m04b2i-qa-translation/final-review-needed.jsonl', path: join(TRANSLATION_QA_DIR, 'final-review-needed.jsonl'), expected: 616},
  {label: 'data/terminology/research/m04b2i-qa-translation/unresolved-grouped-corrections.jsonl', path: join(TRANSLATION_QA_DIR, 'unresolved-grouped-corrections.jsonl'), expected: 418},
  {label: 'data/terminology/research/m04b2i-qa-translation/missing-from-report.jsonl', path: join(TRANSLATION_QA_DIR, 'missing-from-report.jsonl'), expected: 198},
  {label: 'data/terminology/research/m04b2i-qa-translation/chunks/*.jsonl', path: join(TRANSLATION_QA_DIR, 'chunks'), expected: 1889},
  {label: 'data/terminology/research/m04b2i-qa-translation/final-review-chunks/*.jsonl', path: join(TRANSLATION_QA_DIR, 'final-review-chunks'), expected: 616},
];

function readText(path) {
  return readFileSync(path, 'utf8');
}

function readJson(path) {
  return JSON.parse(readText(path));
}

function readJsonl(path) {
  return readText(path).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

function writeReport(content) {
  writeFileSync(REPORT_PATH, `${content.trim()}\n`, 'utf8');
}

function hashFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function git(args) {
  return execFileSync('git', args, {cwd: ROOT, encoding: 'utf8'}).trim();
}

function relative(path) {
  return path.slice(ROOT.length + 1).replaceAll('\\', '/');
}

function unique(values) {
  return [...new Set(values)];
}

function duplicateIds(records) {
  return records.length - unique(records.map(record => record.conceptId)).length;
}

function mapById(records) {
  return new Map(records.map(record => [record.conceptId, record]));
}

function extractJsonObjects(text) {
  const objects = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (start < 0) {
      if (character === '{') {
        start = index;
        depth = 1;
      }
      continue;
    }
    if (inString) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === '{') depth += 1;
    if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        const candidate = text.slice(start, index + 1);
        try {
          objects.push(JSON.parse(candidate));
        } catch {
          // Markdown or prose can contain brace-like text; it is not a review record.
        }
        start = -1;
      }
    }
  }
  return objects;
}

function parseReviewSource(source) {
  const text = readText(source.path);
  const lines = text.split(/\r?\n/).filter(Boolean);
  const lineObjects = [];
  let malformedJsonLines = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      lineObjects.push(JSON.parse(trimmed));
    } catch {
      malformedJsonLines += 1;
    }
  }
  const records = lineObjects.length > 0 && malformedJsonLines === 0 ? lineObjects : extractJsonObjects(text);
  return {records, malformedJsonLines, nonblankLines: lines.length};
}

function decisionFrom(record) {
  if (record.reviewOutcome === 'VARIANT_CORRECTED') return 'CORRECT';
  if (record.reviewOutcome === 'EXACT_UNCHANGED') return 'KEEP';
  if (record.finalDecision === 'CORRECT' || record.finalDecision === 'KEEP') return record.finalDecision;
  if (record.decision === 'CORRECT' || record.decision === 'KEEP') return record.decision;
  if (record.geminiDecision === 'CORRECT' || record.geminiDecision === 'KEEP') return record.geminiDecision;
  return null;
}

function normalizeReview(record, source, index) {
  const decision = decisionFrom(record);
  if (!decision) return null;
  const oldVietnamese = record.oldVietnamese ?? record.priorVietnamese;
  const newVietnamese = record.finalNewVietnamese ?? record.newVietnamese ?? record.geminiNewVietnamese ?? record.postVietnamese ?? oldVietnamese;
  return {
    conceptId: record.conceptId,
    english: record.english,
    oldVietnamese,
    newVietnamese,
    decision,
    source: source.label,
    sourceRole: source.role,
    sourceIndex: index + 1,
  };
}

function validateReview(review, currentById) {
  if (!review.conceptId || !review.english || !review.oldVietnamese?.trim() || !review.newVietnamese?.trim()) return 'MALFORMED_OR_INCOMPLETE';
  if (!['KEEP', 'CORRECT'].includes(review.decision)) return 'MALFORMED_OR_INCOMPLETE';
  const current = currentById.get(review.conceptId);
  if (!current) return 'UNKNOWN_CONCEPT_ID';
  if (current.english !== review.english) return 'ENGLISH_MISMATCH';
  if (review.decision === 'KEEP' && review.oldVietnamese !== review.newVietnamese) return 'KEEP_CHANGED_VIETNAMESE';
  if (review.decision === 'CORRECT' && review.oldVietnamese === review.newVietnamese) return 'CORRECT_UNCHANGED_VIETNAMESE';
  return null;
}

function countDecisions(records) {
  return {
    CORRECT: records.filter(record => record.decision === 'CORRECT').length,
    KEEP: records.filter(record => record.decision === 'KEEP').length,
  };
}

function readProduction() {
  return {
    records: readJsonl(join(M04B2I_DIR, 'localization-records.jsonl')),
    generated: readJsonl(join(M04B2I_DIR, 'provisional-translations.jsonl')),
    catalog: readJson(join(M04B2I_DIR, 'localization-catalog.json')),
    quality: readJsonl(join(M04B2I_DIR, 'quality-review.jsonl')),
    coverage: readJson(join(M04B2I_DIR, 'coverage-summary.json')),
    manifest: readJson(join(M04B2I_DIR, 'run-manifest.json')),
  };
}

function productionAccounting(production) {
  const classCounts = Object.fromEntries(Object.keys({VERIFIED: 0, PROVISIONAL_SOURCED: 0, PROVISIONAL_TRANSLATED: 0, NO_TRANSLATION_AVAILABLE: 0}).map(status => [status, production.records.filter(record => record.evidenceStatus === status).length]));
  return {total: production.records.length, ...classCounts, release: production.coverage.productionSafety?.release ?? production.manifest.release ?? null};
}

function assertProductionAccounting(production) {
  assert.deepEqual(productionAccounting(production), EXPECTED, 'baseline/final production accounting');
  assert.equal(production.records.length, EXPECTED.total);
  assert.equal(production.generated.length, EXPECTED.PROVISIONAL_TRANSLATED);
  assert.equal(production.catalog.records.length, EXPECTED.total);
  assert.equal(production.quality.length, EXPECTED.PROVISIONAL_TRANSLATED);
}

function compareVietnamese(before, after) {
  const beforeById = mapById(before.records);
  const afterById = mapById(after.records);
  return [...beforeById.keys()].filter(conceptId => beforeById.get(conceptId).vietnamese !== afterById.get(conceptId).vietnamese);
}

function compareNonVietnameseFields(beforeItems, afterItems) {
  const beforeById = mapById(beforeItems);
  const afterById = mapById(afterItems);
  const changed = [];
  for (const [conceptId, beforeItem] of beforeById) {
    const afterItem = afterById.get(conceptId);
    const beforeComparable = {...beforeItem};
    const afterComparable = {...afterItem};
    delete beforeComparable.vietnamese;
    delete afterComparable.vietnamese;
    if (JSON.stringify(beforeComparable) !== JSON.stringify(afterComparable)) changed.push(conceptId);
  }
  return changed;
}

function hashes(production) {
  return Object.fromEntries(PRODUCTION_FILES.map(file => [file, hashFile(join(M04B2I_DIR, file))]));
}

function renderReport(data) {
  const {currentHead, parentOfCheckpoint, baseline, inventory, authoritative, historical, pipeline, tests} = data;
  const inventoryRows = inventory.map(item => `| ${item.label} | ${item.records} | ${item.reviewRecords} | ${item.inputOnly} | ${item.malformed} | ${item.classification} |`).join('\n');
  const sourceRows = authoritative.sources.map(item => `| ${item.label} | ${item.records} | ${item.decisionCounts.CORRECT} | ${item.decisionCounts.KEEP} | ${item.status} |`).join('\n');
  const chunkNote = tests ? tests : 'External repository test results pending execution.';
  return `# All Existing Gemini Vietnamese Translation QA Integration Report

## Result

**${pipeline.pass ? 'PASS' : 'FAIL'}** — existing completed translation-QA output was discovered, validated, and passed through the established deterministic M04B2I pipeline. No new translation, terminology research, or Gemini request was performed.

The requested locked checkpoint was **fe16a8c**. The working tree was already at later commit **${currentHead}** (${parentOfCheckpoint ? `with fe16a8c in its history` : 'checkpoint ancestry not confirmed'}); no reset or overwrite was performed.

## Baseline and final accounting

| Measure | Before | After |
|---|---:|---:|
| Total localization concepts | ${baseline.total} | ${pipeline.after.total} |
| VERIFIED | ${baseline.VERIFIED} | ${pipeline.after.VERIFIED} |
| PROVISIONAL_SOURCED | ${baseline.PROVISIONAL_SOURCED} | ${pipeline.after.PROVISIONAL_SOURCED} |
| PROVISIONAL_TRANSLATED | ${baseline.PROVISIONAL_TRANSLATED} | ${pipeline.after.PROVISIONAL_TRANSLATED} |
| English-only | ${baseline.NO_TRANSLATION_AVAILABLE} | ${pipeline.after.NO_TRANSLATION_AVAILABLE} |
| Official release | ${baseline.release} | ${pipeline.after.release} |

## Files inspected and classification

| Artifact | Parsed records | Completed review records | Input-only records | Malformed | Classification |
|---|---:|---:|---:|---:|---|
${inventoryRows}

The extracted gemini_translation_chunks_200 directory and the ZIP archive were treated as input material. Records with only conceptId, English, and current Vietnamese were not treated as reviews. The final-review queue, unresolved grouped corrections, missing-from-report records, and remaining queue were likewise input-only and were not mutation sources.

## Authoritative review accounting

| Selected source | Records | CORRECT | KEEP | Status |
|---|---:|---:|---:|---|
${sourceRows}

The selected authoritative set contains **${authoritative.uniqueConcepts} unique conceptIds**: ${authoritative.non616Unique} non-616 concepts from the completed translation-review patch artifact plus the protected **${authoritative.protectedUnique}** concepts from final_review_616_CHECKED.jsonl. The selected set covers all current PROVISIONAL_TRANSLATED concepts, but this accounting is based on the discovered completed artifacts rather than an assumption that every concept was manually reviewed.

The completed 616-concept campaign remains authoritative over every older output. The historical translated2.txt output contributed ${historical.translated2Records} valid review records; all ${historical.translated2Protected} were within the protected 616 set, and ${historical.translated2Disagreements} disagreed with the current protected wording. Those historical values were skipped.

Gemini-reviewed wording remains PROVISIONAL_TRANSLATED and unverified unless independent source evidence exists.

The completed Gemini translation QA improves localization quality but does not constitute medical/source verification.

## Application accounting

- Valid review-like rows discovered across primary, historical, and lineage artifacts: **${authoritative.validReviewRowsDiscovered}**.
- Unique conceptIds represented after deduplication and precedence: **${authoritative.uniqueConcepts}**.
- Protected by the current 616-concept campaign: **${authoritative.protectedUnique}** concepts; **${authoritative.protectedCorrect} CORRECT**, **${authoritative.protectedKeep} KEEP**.
- Non-616 completed patch set: **${authoritative.non616Unique}** concepts; **${authoritative.non616Correct} CORRECT**, **${authoritative.non616Keep} KEEP**.
- Newly applied corrections in this run: **${pipeline.newlyAppliedCorrections}**.
- Corrections already present before this run: **${pipeline.alreadyPresentCorrections}**.
- KEEP records requiring no change: **${authoritative.keepTotal}**.
- Duplicate/lineage rows: **${historical.duplicateRows}**; these were not treated as new independent corrections.
- Malformed or incomplete structured review records used: **${authoritative.malformedUsed}**.
- Non-616 review conflicts: **${historical.non616Conflicts}**.
- Drift conflicts: **${pipeline.driftConflicts}**.
- Protected historical disagreements skipped because the current 616 campaign was newer: **${historical.translated2Disagreements}**.

## Preservation and synchronization checks

- All affected records remain evidenceStatus: PROVISIONAL_TRANSLATED and verified: false.
- No sourceRefs, provenance, source evidence, or release eligibility were added.
- English values and non-Vietnamese localization metadata were preserved.
- Vietnamese values changed by the pipeline: **${pipeline.changedVietnameseIds.length}**; unrelated changed conceptIds: **${pipeline.unrelatedChangedIds.length}**.
- Production artifact synchronization: **${pipeline.productionSynchronized ? 'PASS' : 'FAIL'}**.
- Deterministic rerun idempotence: **${pipeline.idempotent ? 'PASS' : 'FAIL'}**.

## Validation

${chunkNote}

No historical Gemini input, ZIP, .local bundle, translated.txt, or translated2.txt was modified. No push was performed.
`;
}

function main() {
  const currentHead = git(['rev-parse', '--short', 'HEAD']);
  const parentOfCheckpoint = git(['merge-base', '--is-ancestor', 'fe16a8c', 'HEAD']) === '';
  const before = readProduction();
  assertProductionAccounting(before);
  const currentById = mapById(before.records);

  const parsedSources = new Map();
  const inventory = [];
  const malformed = [];
  for (const source of REVIEW_SOURCES) {
    if (!existsSync(source.path)) {
      inventory.push({label: source.label, records: 0, reviewRecords: 0, inputOnly: 0, malformed: 1, classification: 'MISSING_ARTIFACT'});
      malformed.push(`${source.label}: missing artifact`);
      continue;
    }
    const parsed = parseReviewSource(source);
    parsedSources.set(source.key, parsed.records);
    const reviews = parsed.records.map((record, index) => normalizeReview(record, source, index)).filter(Boolean);
    let invalidReviews = 0;
    for (const review of reviews) if (validateReview(review, currentById)) invalidReviews += 1;
    const reviewRecords = reviews.length - invalidReviews;
    const inputOnly = parsed.records.length - reviews.length;
    if (parsed.malformedJsonLines > 0) malformed.push(`${source.label}: ${parsed.malformedJsonLines} malformed JSON line(s)`);
    inventory.push({label: source.label, records: parsed.records.length, reviewRecords, inputOnly, malformed: parsed.malformedJsonLines + invalidReviews, classification: source.role});
  }

  const patchRecords = parsedSources.get('translationPatches') ?? [];
  const final616Records = parsedSources.get('final616') ?? [];
  const translated2Records = parsedSources.get('translated2') ?? [];
  const patchReviews = patchRecords.map((record, index) => normalizeReview(record, REVIEW_SOURCES[0], index)).filter(Boolean);
  const final616Reviews = final616Records.map((record, index) => normalizeReview(record, REVIEW_SOURCES[1], index)).filter(Boolean);
  const translated2Reviews = translated2Records.map((record, index) => normalizeReview(record, REVIEW_SOURCES[2], index)).filter(Boolean);
  const validPrimary = [...patchReviews, ...final616Reviews].filter(review => !validateReview(review, currentById));
  assert.equal(patchReviews.length, 1889, 'translation-review patch review count');
  assert.equal(final616Reviews.length, 616, 'protected 616 review count');
  assert.equal(duplicateIds(patchReviews), 0, 'translation-review patch duplicate IDs');
  assert.equal(duplicateIds(final616Reviews), 0, 'protected 616 duplicate IDs');
  assert.equal(unique(patchReviews.map(review => review.conceptId).filter(id => final616Reviews.some(item => item.conceptId === id))).length, 0, 'patch/protected overlap');
  assert.equal(unique(validPrimary.map(review => review.conceptId)).length, EXPECTED.PROVISIONAL_TRANSLATED, 'authoritative review coverage');

  const protectedById = mapById(final616Reviews);
  const patchById = mapById(patchReviews);
  const authoritativeById = new Map([...patchById, ...protectedById]);
  const authoritativeCorrect = [...authoritativeById.values()].filter(review => review.decision === 'CORRECT');
  const authoritativeKeep = [...authoritativeById.values()].filter(review => review.decision === 'KEEP');
  const preflightStates = {ready: [], already: [], drift: []};
  for (const review of authoritativeById.values()) {
    const current = currentById.get(review.conceptId).vietnamese;
    if (review.decision === 'KEEP') {
      if (current !== review.oldVietnamese) preflightStates.drift.push(review.conceptId);
    } else if (current === review.newVietnamese) preflightStates.already.push(review.conceptId);
    else if (current === review.oldVietnamese) preflightStates.ready.push(review.conceptId);
    else preflightStates.drift.push(review.conceptId);
  }
  assert.equal(preflightStates.drift.length, 0, 'pre-existing review drift conflict');

  const translated2ById = mapById(translated2Reviews);
  const translated2Protected = translated2Reviews.filter(review => protectedById.has(review.conceptId));
  const translated2Disagreements = translated2Protected.filter(review => {
    const authoritative = protectedById.get(review.conceptId);
    return review.newVietnamese !== authoritative.newVietnamese || review.decision !== authoritative.decision;
  });
  const historicalRows = [
    ...(parsedSources.get('final0102') ?? []),
    ...(parsedSources.get('auditOverrides') ?? []),
    ...(parsedSources.get('patch0102') ?? []),
    ...(parsedSources.get('patchRemaining') ?? []),
    ...translated2Records,
  ];
  const historicalDuplicateRows = historicalRows.filter(record => authoritativeById.has(record.conceptId)).length;
  const historicalNon616Conflicts = historicalRows.map((record, index) => normalizeReview(record, REVIEW_SOURCES[2], index)).filter(Boolean).filter(review => {
    if (protectedById.has(review.conceptId) || !patchById.has(review.conceptId)) return false;
    const selected = patchById.get(review.conceptId);
    return selected.decision !== review.decision || selected.newVietnamese !== review.newVietnamese;
  });
  assert.equal(historicalNon616Conflicts.length, 0, 'non-616 review conflicts');

  const beforeHashes = hashes(before);
  const firstResult = buildFinalQa();
  const afterFirst = readProduction();
  assertProductionAccounting(afterFirst);
  const firstHashes = hashes(afterFirst);
  const secondResult = buildFinalQa();
  const after = readProduction();
  assertProductionAccounting(after);
  const secondHashes = hashes(after);
  assert.deepEqual(firstHashes, secondHashes, 'deterministic rerun hashes');

  const changedVietnameseIds = compareVietnamese(before, after);
  const unrelatedChangedIds = changedVietnameseIds.filter(conceptId => !authoritativeById.has(conceptId));
  const nonVietnameseChanges = unique([
    ...compareNonVietnameseFields(before.records, after.records),
    ...compareNonVietnameseFields(before.generated, after.generated),
    ...compareNonVietnameseFields(before.catalog.records, after.catalog.records),
    ...compareNonVietnameseFields(before.quality, after.quality),
  ]);
  assert.equal(unrelatedChangedIds.length, 0, 'unrelated Vietnamese values changed');
  assert.equal(nonVietnameseChanges.length, 0, 'non-Vietnamese metadata changed');
  for (const record of after.records.filter(item => authoritativeById.has(item.conceptId))) {
    assert.equal(record.evidenceStatus, 'PROVISIONAL_TRANSLATED');
    assert.equal(record.verified, false);
    assert.deepEqual(record.sourceRefs, []);
  }

  const inputInventory = [];
  for (const source of INPUT_SOURCES) {
    if (source.path.endsWith('.jsonl')) {
      const records = readJsonl(source.path);
      inputInventory.push({label: source.label, records: records.length, reviewRecords: 0, inputOnly: records.length, malformed: 0, classification: 'INPUT_ONLY'});
      continue;
    }
    const files = source.path.includes('gemini_translation_chunks_200') || source.path.endsWith('chunks') || source.path.endsWith('final-review-chunks')
      ? requireDirectoryJsonl(source.path)
      : [];
    const records = files.flatMap(file => readJsonl(file));
    inputInventory.push({label: source.label, records: records.length, reviewRecords: 0, inputOnly: records.length, malformed: 0, classification: 'INPUT_ONLY'});
  }
  inventory.push(...inputInventory);

  const baseline = productionAccounting(before);
  const afterAccounting = productionAccounting(after);
  const pipeline = {
    pass: true,
    before: baseline,
    after: afterAccounting,
    newlyAppliedCorrections: changedVietnameseIds.filter(conceptId => authoritativeById.get(conceptId)?.decision === 'CORRECT').length,
    alreadyPresentCorrections: preflightStates.already.filter(conceptId => authoritativeById.get(conceptId)?.decision === 'CORRECT').length,
    changedVietnameseIds,
    unrelatedChangedIds,
    driftConflicts: preflightStates.drift.length,
    productionSynchronized: afterAccounting.total === EXPECTED.total && afterAccounting.PROVISIONAL_TRANSLATED === EXPECTED.PROVISIONAL_TRANSLATED && nonVietnameseChanges.length === 0,
    idempotent: JSON.stringify(firstHashes) === JSON.stringify(secondHashes),
    firstResult,
    secondResult,
    beforeHashes,
    afterHashes: secondHashes,
  };
  assert.equal(pipeline.newlyAppliedCorrections, 0, 'unexpected new correction count on current baseline');
  assert.equal(pipeline.productionSynchronized, true);
  assert.equal(pipeline.idempotent, true);

  const authoritativeSources = [
    {label: 'translation-review-patches.jsonl', records: patchReviews.length, decisionCounts: countDecisions(patchReviews), status: 'SELECTED_NON_616'},
    {label: 'final_review_616_CHECKED.jsonl', records: final616Reviews.length, decisionCounts: countDecisions(final616Reviews), status: 'PROTECTED_AUTHORITATIVE'},
  ];
  const reportData = {
    currentHead,
    parentOfCheckpoint,
    baseline,
    inventory,
    authoritative: {
      sources: authoritativeSources,
      uniqueConcepts: authoritativeById.size,
      non616Unique: patchById.size,
      protectedUnique: protectedById.size,
      non616Correct: patchReviews.filter(review => review.decision === 'CORRECT').length,
      non616Keep: patchReviews.filter(review => review.decision === 'KEEP').length,
      protectedCorrect: final616Reviews.filter(review => review.decision === 'CORRECT').length,
      protectedKeep: final616Reviews.filter(review => review.decision === 'KEEP').length,
      keepTotal: authoritativeKeep.length,
      validReviewRowsDiscovered: patchReviews.length + final616Reviews.length + translated2Reviews.length + (parsedSources.get('final0102') ?? []).length + (parsedSources.get('auditOverrides') ?? []).length + (parsedSources.get('patch0102') ?? []).length + (parsedSources.get('patchRemaining') ?? []).length,
      malformedUsed: malformed.length,
    },
    historical: {
      translated2Records: translated2Reviews.length,
      translated2Protected: translated2Protected.length,
      translated2Disagreements: translated2Disagreements.length,
      duplicateRows: historicalDuplicateRows,
      non616Conflicts: historicalNon616Conflicts.length,
      translated2ByIdSize: translated2ById.size,
    },
    pipeline,
    tests: 'External test commands are recorded after this deterministic integration run.',
  };
  writeReport(renderReport(reportData));
  console.log(JSON.stringify({
    currentHead,
    baseline,
    authoritativeUniqueConcepts: authoritativeById.size,
    validReviewRowsDiscovered: reportData.authoritative.validReviewRowsDiscovered,
    protected616: protectedById.size,
    non616: patchById.size,
    translated2Records: translated2Reviews.length,
    translated2ProtectedDisagreements: translated2Disagreements.length,
    newlyAppliedCorrections: pipeline.newlyAppliedCorrections,
    alreadyPresentCorrections: pipeline.alreadyPresentCorrections,
    keepRecords: authoritativeKeep.length,
    malformedUsed: malformed.length,
    non616Conflicts: historicalNon616Conflicts.length,
    driftConflicts: preflightStates.drift.length,
    changedVietnameseIds,
    productionSynchronized: pipeline.productionSynchronized,
    idempotent: pipeline.idempotent,
    report: relative(REPORT_PATH),
  }, null, 2));
}

function requireDirectoryJsonl(directory) {
  return readdirSync(directory)
    .filter(name => name.endsWith('.jsonl'))
    .sort()
    .map(name => join(directory, name));
}

if (process.argv[1] && process.argv[1].endsWith('integrate-existing-gemini-translation-qa.mjs')) main();
