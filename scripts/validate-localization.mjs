import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {getMessage, MESSAGE_KEYS, persistLanguage, readStoredLanguage, translate, TRANSLATION_CATALOGS} from '../app/localization.ts';
import {normalizeSearchText} from '../app/search-normalization.ts';
import {
  computeTerminologyRevision,
  TERMINOLOGY_OVERLAY,
  TERMINOLOGY_RELEASE,
  TERMINOLOGY_REVIEWERS,
  TERMINOLOGY_SOURCES,
  hasVerifiedLatin,
  hasVerifiedVietnamese,
  matchesTerminologyQuery,
  resolveSystemName,
  resolveConceptName,
  resolveConceptLocalization,
  LOCALIZATION_CATALOG,
  getEvidencePresentation,
  loadTerminologyEvidenceRecord,
  getSourceDisplay,
  terminologySearchTerms,
} from '../app/terminology.ts';
import {SYSTEMS} from '../app/anatomy.ts';
import {STUDIO_THEMES} from '../app/theme.ts';

const values = new Map();
const storage = {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)};
assert.equal(readStoredLanguage(storage), 'en');
persistLanguage('vi', storage);
assert.equal(readStoredLanguage(storage), 'vi');
values.set('human-atlas.language', 'fr');
assert.equal(readStoredLanguage(storage), 'en');
const unavailableStorage = {getItem(){throw new Error('TEST_ONLY storage failure');}, setItem(){throw new Error('TEST_ONLY storage failure');}};
assert.equal(readStoredLanguage(unavailableStorage), 'en');
persistLanguage('vi', unavailableStorage);
for (const key of MESSAGE_KEYS) assert.notEqual(translate('vi', key), key);
assert.deepEqual(SYSTEMS.map(system => system.id), ['skeletal','muscular','cardiac','sensory','arterial','venous','nervous','respiratory','digestive','urinary','lymphatic','endocrine','reproductive','integumentary','connective']);
const sceneSource = await readFile(new URL('../app/scene.tsx', import.meta.url), 'utf8');
const pageSource = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
const terminologyDataSource = await readFile(new URL('../app/terminology-data.ts', import.meta.url), 'utf8');
const terminologyEvidenceDataSource = await readFile(new URL('../app/terminology-evidence-data.ts', import.meta.url), 'utf8');
const terminologySource = await readFile(new URL('../app/terminology.ts', import.meta.url), 'utf8');
const comboboxSource = await readFile(new URL('../components/ui/combobox.tsx', import.meta.url), 'utf8');
const sheetSource = await readFile(new URL('../components/ui/sheet.tsx', import.meta.url), 'utf8');
assert.match(sceneSource, /\},\[atlas\]\);/);
assert.equal(sceneSource.includes('language'), false);
assert.match(pageSource, /dismissLabel=\{t\('search\.dismiss'\)\}/);
assert.match(pageSource, /await navigator\.clipboard\.writeText\(url\);\s*setShareNotice\('copied'\)/, 'clipboard success must be reported only after the browser write succeeds');
assert.equal((pageSource.match(/closeLabel=\{t\('controls\.closePanel'\)\}/g) ?? []).length, 2);
assert.match(comboboxSource, /dismissLabel/);
assert.match(sheetSource, /closeLabel/);
assert.equal(getMessage('en', 'controls.search'), 'Find a structure');
assert.equal(getMessage('vi', 'controls.search'), 'Tìm cấu trúc');
assert.equal(getMessage('en', 'controls.undoHide'), 'Undo hide');
assert.equal(getMessage('vi', 'controls.undoHide'), 'Hoàn tác ẩn');
assert.equal(getMessage('en', 'detail.hidePart'), 'Hide this part');
assert.equal(getMessage('vi', 'detail.hidePart'), 'Ẩn mảnh này');
assert.equal(getMessage('en', 'saved.save'), 'Save structure');
assert.equal(getMessage('vi', 'saved.save'), 'Lưu cấu trúc');
assert.equal(getMessage('en', 'share.copy'), 'Copy share link');
assert.equal(getMessage('vi', 'share.copy'), 'Sao chép liên kết chia sẻ');
assert.notEqual(getMessage('en', 'share.invalid'), 'share.invalid');
assert.notEqual(getMessage('vi', 'share.unavailable'), 'share.unavailable');
const savedConceptFixture = {id: 'FMA3710', name: 'vascular tree', elements: []};
const savedConceptEnglish = resolveConceptName(savedConceptFixture, 'en', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES);
const savedConceptVietnamese = resolveConceptName(savedConceptFixture, 'vi', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES);
assert.equal(savedConceptEnglish, 'vascular tree');
assert.notEqual(savedConceptVietnamese, savedConceptEnglish, 'saved structure labels must resolve using the active interface language');
assert.equal(getMessage('en', 'camera.front'), 'Anterior view');
assert.equal(getMessage('en', 'camera.side'), 'Left lateral view');
assert.equal(getMessage('en', 'camera.rightLateral'), 'Right lateral view');
assert.equal(getMessage('vi', 'camera.front'), 'Góc nhìn phía trước');
assert.equal(getMessage('vi', 'camera.side'), 'Góc nhìn nghiêng trái');
assert.equal(getMessage('vi', 'camera.rightLateral'), 'Góc nhìn nghiêng phải');
assert.equal(translate('en', 'controls.toggleSystem', {system: 'Urinary system'}), 'Show or hide Urinary system');
assert.equal(translate('vi', 'controls.toggleSystem', {system: 'Hệ tiết niệu'}), 'Hiển thị hoặc ẩn Hệ tiết niệu');
assert.equal(translate('en', 'loading.progress', {progress: 50, count: 12}), '50% · Loading 12 pieces');
assert.equal(Object.keys(TERMINOLOGY_OVERLAY).length, 0);
assert.equal(Object.keys(LOCALIZATION_CATALOG).length, 3686);
const terminologyInputPaths = [
  '../data/terminology/entries.json',
  '../data/terminology/release.json',
  '../data/terminology/reviewers.json',
  '../data/terminology/sources.json',
  '../data/terminology/research/m04b2i/localization-catalog.json',
];
const terminologyInputBuffers = await Promise.all(terminologyInputPaths.map(file => readFile(new URL(file, import.meta.url))));
const terminologySourceFingerprint = createHash('sha256');
for (const [index, file] of terminologyInputPaths.entries()) {
  terminologySourceFingerprint.update(file.replace(/^\.\.\//, '')).update('\0').update(terminologyInputBuffers[index]).update('\0');
}
const [entriesDocument, releaseDocument, reviewersDocument, sourcesDocument, localizationDocument] = terminologyInputBuffers.map(data => JSON.parse(data.toString('utf8')));
const startupCatalogDocument = JSON.parse(await readFile(new URL('../data/terminology/research/m04b2i/startup-catalog.json', import.meta.url), 'utf8'));
const fullLocalizationCatalog = Object.fromEntries(localizationDocument.records.map(record => [record.conceptId, record]));
const atlasDocument = JSON.parse(await readFile(new URL('../public/models/atlas.json', import.meta.url), 'utf8'));
assert.equal(startupCatalogDocument.schemaVersion, 'HUMAN-ATLAS-STARTUP-TERMINOLOGY-1');
assert.equal(startupCatalogDocument.sourceFingerprint, terminologySourceFingerprint.digest('hex'), 'generated startup data must match the detailed source catalogs');
assert.equal(startupCatalogDocument.totalConcepts, localizationDocument.records.length);
assert.deepEqual(TERMINOLOGY_RELEASE, releaseDocument, 'the runtime release registry must match its canonical file');
assert.equal(releaseDocument.releaseStatus, 'UNRELEASED');
assert.equal(Object.keys(TERMINOLOGY_OVERLAY).length, releaseDocument.releaseStatus === 'RELEASED' ? entriesDocument.entries.length : 0, 'release status still gates production terminology');
assert.equal(Object.keys(TERMINOLOGY_SOURCES).length, sourcesDocument.sources.length);
assert.equal(Object.keys(TERMINOLOGY_REVIEWERS).length, reviewersDocument.reviewers.length);
assert.deepEqual(
  Object.keys(LOCALIZATION_CATALOG).sort(),
  atlasDocument.concepts.map(concept => concept.id).sort(),
  'startup localization covers every atlas concept ID',
);
assert.deepEqual(
  startupCatalogDocument.records.map(record => record.conceptId).sort(),
  Object.keys(LOCALIZATION_CATALOG).sort(),
  'generated startup records and runtime records contain identical IDs',
);
assert.match(terminologyDataSource, /startup-catalog\.json/);
assert.doesNotMatch(terminologyDataSource, /localization-catalog\.json|terminology-evidence-data/, 'detailed localization must not be statically imported at startup');
assert.match(terminologySource, /import\('\.\/terminology-evidence-data\.ts'\)/, 'detailed localization must load on demand via terminology-evidence-data');
assert.doesNotMatch(terminologySource, /import\([^)]*localization-catalog\.json/, 'detailed localization must not use a dynamic JSON import with import attributes');
assert.match(terminologyEvidenceDataSource, /localization-catalog\.json/);
assert.match(terminologyEvidenceDataSource, /with\s*\{\s*type:\s*['"]json['"]\s*\}/);

const atlasConceptsById = new Map(atlasDocument.concepts.map(concept => [concept.id, concept]));
const evidenceSummary = presentation => ({
  evidenceStatus: presentation.evidenceStatus,
  translationMethod: presentation.translationMethod,
  label: presentation.label,
  qualifier: presentation.qualifier,
  description: presentation.description,
  sourceSummary: presentation.sourceSummary,
  sourceCount: presentation.sourceCount,
  variants: presentation.variants,
  hasConflict: presentation.hasConflict,
  sourceIds: presentation.technical.sourceIds,
});

for (const [conceptId, fullRecord] of Object.entries(fullLocalizationCatalog)) {
  const concept = atlasConceptsById.get(conceptId);
  const startupRecord = LOCALIZATION_CATALOG[conceptId];
  assert.ok(concept, `atlas must contain ${conceptId}`);
  assert.ok(startupRecord, `startup localization must contain ${conceptId}`);
  assert.equal(startupRecord.english, concept.name, `${conceptId} English name`);
  assert.equal(startupRecord.english, fullRecord.english, `${conceptId} source English name`);
  assert.equal(startupRecord.vietnamese, fullRecord.vietnamese, `${conceptId} Vietnamese name`);
  assert.equal(startupRecord.evidenceStatus, fullRecord.evidenceStatus, `${conceptId} translation status`);
  assert.equal(startupRecord.translationMethod, fullRecord.translationMethod, `${conceptId} translation method`);
  assert.deepEqual(startupRecord.blockers, fullRecord.blockers, `${conceptId} conflict blockers`);
  assert.deepEqual(startupRecord.variants, fullRecord.variants, `${conceptId} terminology variants`);
  assert.equal(startupRecord.sourceDisposition, fullRecord.sourceDisposition, `${conceptId} evidence disposition`);

  const compactResolved = resolveConceptLocalization(concept);
  const fullResolved = resolveConceptLocalization(concept, fullLocalizationCatalog);
  assert.deepEqual(
    compactResolved && {conceptId: compactResolved.conceptId, english: compactResolved.english, vietnamese: compactResolved.vietnamese, evidenceStatus: compactResolved.evidenceStatus, translationMethod: compactResolved.translationMethod},
    fullResolved && {conceptId: fullResolved.conceptId, english: fullResolved.english, vietnamese: fullResolved.vietnamese, evidenceStatus: fullResolved.evidenceStatus, translationMethod: fullResolved.translationMethod},
    `${conceptId} terminology resolution`,
  );
  assert.equal(resolveConceptName(concept, 'en'), resolveConceptName(concept, 'en', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES, TERMINOLOGY_REVIEWERS, fullLocalizationCatalog), `${conceptId} English resolution`);
  assert.equal(resolveConceptName(concept, 'vi'), resolveConceptName(concept, 'vi', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES, TERMINOLOGY_REVIEWERS, fullLocalizationCatalog), `${conceptId} Vietnamese resolution`);
  assert.deepEqual(
    terminologySearchTerms(concept, TERMINOLOGY_OVERLAY[conceptId], TERMINOLOGY_SOURCES, TERMINOLOGY_REVIEWERS),
    terminologySearchTerms(concept, TERMINOLOGY_OVERLAY[conceptId], TERMINOLOGY_SOURCES, TERMINOLOGY_REVIEWERS, fullLocalizationCatalog),
    `${conceptId} eligible searchable terms`,
  );
  assert.deepEqual(
    evidenceSummary(getEvidencePresentation(compactResolved, 'vi', TERMINOLOGY_SOURCES)),
    evidenceSummary(getEvidencePresentation(fullResolved, 'vi', TERMINOLOGY_SOURCES)),
    `${conceptId} evidence label and source summary`,
  );
}

const detailedEvidenceExamples = [
  ['approved variants', record => record.sourceDisposition === 'SOURCE_VARIANT' && record.variants.length > 0],
  ['conflicting terminology', record => record.sourceDisposition === 'SOURCE_CONFLICT'],
  ['sourced provisional translation', record => record.evidenceStatus === 'PROVISIONAL_SOURCED'],
  ['automatically translated provisional term', record => record.translationMethod === 'GENERATED_TRANSLATION'],
  ['verified terminology', record => record.evidenceStatus === 'VERIFIED'],
];
for (const [label, predicate] of detailedEvidenceExamples) {
  const record = localizationDocument.records.find(predicate);
  assert.ok(record, `catalog must contain a representative ${label} record`);
  const loadedRecord = await loadTerminologyEvidenceRecord(record.conceptId, LOCALIZATION_CATALOG[record.conceptId]);
  assert.deepEqual(loadedRecord, record, `${label} detail loader must return the canonical record`);
  assert.deepEqual(
    getEvidencePresentation(loadedRecord, 'vi', TERMINOLOGY_SOURCES),
    getEvidencePresentation(record, 'vi', TERMINOLOGY_SOURCES),
    `${label} source and citation presentation`,
  );
}
const localizedConcept = {id: 'FMA3710', name: 'vascular tree', elements: []};
assert.equal(resolveConceptLocalization(localizedConcept)?.evidenceStatus, 'PROVISIONAL_TRANSLATED');
assert.notEqual(resolveConceptName(localizedConcept, 'vi'), localizedConcept.name);
assert.equal(matchesTerminologyQuery(localizedConcept, resolveConceptName(localizedConcept, 'vi')), true);
assert.equal(resolveConceptName(localizedConcept, 'en'), localizedConcept.name);
assert.ok(Object.values(TERMINOLOGY_SOURCES).every(source => source.identityVerified === true));
const intentionallyBilingualUiKeys = new Set(['language.english', 'language.vietnamese', 'brand.name', 'identity.source']);
for (const key of MESSAGE_KEYS) {
  assert.notEqual(translate('vi', key), key);
  if (!intentionallyBilingualUiKeys.has(key)) assert.notEqual(translate('vi', key), translate('en', key), `${key} must be localized in Vietnamese mode`);
}
assert.equal(getMessage('vi', 'controls.skeleton'), 'Hệ xương');
assert.equal(getMessage('vi', 'controls.organs'), 'Cơ quan');
assert.equal(normalizeSearchText('  Đặng   CỘNG  '), 'dang cong');
assert.equal(normalizeSearchText('BẠN\n bè'), 'ban be');
assert.equal(normalizeSearchText('CỘNG'), 'cong');

const concept = {id: 'FMA00000', name: 'Internal carotid artery', elements: ['FJ0000']};
assert.equal(resolveConceptName(concept, 'vi', TERMINOLOGY_OVERLAY), concept.name);
assert.equal(matchesTerminologyQuery(concept, 'internal carotid', TERMINOLOGY_OVERLAY), true);

const sourceBase = {
  TEST_ONLY_NOMENCLATURE: {id: 'TEST_ONLY_NOMENCLATURE', class: 'international-nomenclature', title: 'TEST_ONLY nomenclature fixture', revision: 'TEST_ONLY_REV_1', identityVerified: true, authorityTier: 'authoritative', authorityScope: ['TEST_ONLY identity'], accessStatus: 'FULL_ACCESS', locatorCapability: 'STABLE_ENTRY', fullTextAvailableForReview: true, contentInspected: true, verificationEvidence: ['TEST_ONLY'], limitations: ['TEST_ONLY'], capabilities: {anatomicalIdentity: true, canonicalLatin: true, vietnamesePreferred: false, secondaryCorroboration: false, machineCandidateDiscovery: false}, audit: {status: 'VERIFIED', verifiedAt: '2026-01-01', verifiedBy: 'TEST_ONLY_SOURCE_REVIEWER'}},
  TEST_ONLY_VI: {id: 'TEST_ONLY_VI', class: 'vietnamese-authoritative', title: 'TEST_ONLY Vietnamese fixture', revision: 'TEST_ONLY_REV_1', identityVerified: true, authorityTier: 'authoritative', authorityScope: ['TEST_ONLY Vietnamese'], accessStatus: 'FULL_ACCESS', locatorCapability: 'PAGE', fullTextAvailableForReview: true, contentInspected: true, verificationEvidence: ['TEST_ONLY'], limitations: ['TEST_ONLY'], capabilities: {anatomicalIdentity: false, canonicalLatin: false, vietnamesePreferred: true, secondaryCorroboration: false, machineCandidateDiscovery: false}, audit: {status: 'VERIFIED', verifiedAt: '2026-01-01', verifiedBy: 'TEST_ONLY_SOURCE_REVIEWER'}},
};
const reviewers = {TEST_ONLY_MEDICAL_REVIEWER: {id: 'TEST_ONLY_MEDICAL_REVIEWER', displayName: 'TEST_ONLY medical reviewer', role: 'medical reviewer', qualifications: ['TEST_ONLY'], authorizationScope: ['*'], status: 'ACTIVE'}, TEST_ONLY_SOURCE_REVIEWER: {id: 'TEST_ONLY_SOURCE_REVIEWER', displayName: 'TEST_ONLY source reviewer', role: 'source verifier', qualifications: ['TEST_ONLY'], authorizationScope: ['*'], status: 'ACTIVE'}};
const claim = (id, type, target, sourceId, locator) => ({id, type, target, sourceId, sourceRevision: 'TEST_ONLY_REV_1', locator, evidenceDisposition: 'SUPPORTED', reviewState: 'VERIFIED'});
const verifiedEntry = {
  conceptId: concept.id,
  english: {preferred: concept.name, aliases: ['TEST_ONLY_ENGLISH_ALIAS']},
  latin: {preferred: 'TEST_ONLY_LATIN_TERM', aliases: ['TEST_ONLY_LATIN_ALIAS']},
  vietnamese: {preferred: 'TEST_ONLY_VI_TÉRM', aliases: ['TEST_ONLY_VI_ALIAS'], searchAliases: ['TEST_ONLY_VI_SEARCH'], asciiSearchForms: ['test_only_vi_search']},
  mapping: {status: 'MAPPED', mappings: [{id: 'TEST_ONLY_FMA_MAP', namespace: 'FMA', identifier: 'TEST_ONLY_FMA_ID', sourceRevision: 'TEST_ONLY_REV_1', relation: 'exact', disposition: 'VERIFIED', evidenceClaimIds: ['TEST_ONLY_FMA_CLAIM']}]},
  claims: [claim('TEST_ONLY_FMA_CLAIM', 'atlas-fma-mapping', 'TEST_ONLY_FMA_ID', 'TEST_ONLY_NOMENCLATURE', {entryId: 'TEST_ONLY_FMA_ENTRY', nomenclatureId: 'TEST_ONLY_FMA_ID'}), claim('TEST_ONLY_LATIN_CLAIM', 'canonical-latin', 'TEST_ONLY_LATIN_TERM', 'TEST_ONLY_NOMENCLATURE', {entryId: 'TEST_ONLY_LATIN_ENTRY'}), claim('TEST_ONLY_ENGLISH_ALIAS_CLAIM', 'english-alias', 'TEST_ONLY_ENGLISH_ALIAS', 'TEST_ONLY_NOMENCLATURE', {entryId: 'TEST_ONLY_ENGLISH_ALIAS_ENTRY'}), claim('TEST_ONLY_VI_CLAIM', 'vietnamese-preferred', 'TEST_ONLY_VI_TÉRM', 'TEST_ONLY_VI', {page: 1, entryId: 'TEST_ONLY_VI_ENTRY'}), claim('TEST_ONLY_VI_ALIAS_CLAIM', 'vietnamese-alias', 'TEST_ONLY_VI_ALIAS', 'TEST_ONLY_VI', {page: 1, entryId: 'TEST_ONLY_VI_ALIAS_ENTRY'}), claim('TEST_ONLY_VI_SEARCH_CLAIM', 'vietnamese-search-alias', 'TEST_ONLY_VI_SEARCH', 'TEST_ONLY_VI', {page: 1, entryId: 'TEST_ONLY_VI_SEARCH_ENTRY'}), claim('TEST_ONLY_VI_ASCII_CLAIM', 'vietnamese-search-alias', 'test_only_vi_search', 'TEST_ONLY_VI', {page: 1, entryId: 'TEST_ONLY_VI_ASCII_ENTRY'})],
  review: {status: 'VERIFIED', sourceVerification: {type: 'source-verification', status: 'PASSED', reviewerId: 'TEST_ONLY_SOURCE_REVIEWER', reviewedAt: '2026-01-01', decision: 'APPROVE', claimIds: ['TEST_ONLY_FMA_CLAIM', 'TEST_ONLY_LATIN_CLAIM', 'TEST_ONLY_ENGLISH_ALIAS_CLAIM', 'TEST_ONLY_VI_CLAIM']}, medicalReview: {type: 'medical-review', status: 'PASSED', reviewerId: 'TEST_ONLY_MEDICAL_REVIEWER', reviewedAt: '2026-01-01', decision: 'APPROVE', claimIds: ['TEST_ONLY_FMA_CLAIM', 'TEST_ONLY_VI_CLAIM']}, releaseEligibility: {type: 'release-eligibility', status: 'PASSED', reviewedAt: '2026-01-01', decision: 'APPROVE', claimIds: ['TEST_ONLY_VI_CLAIM'], automated: true}},
};
const verifiedRevision = computeTerminologyRevision(verifiedEntry);
verifiedEntry.review.sourceVerification.entryRevision = verifiedRevision;
verifiedEntry.review.medicalReview.entryRevision = verifiedRevision;
verifiedEntry.review.releaseEligibility.entryRevision = verifiedRevision;
assert.equal(hasVerifiedVietnamese(verifiedEntry, TERMINOLOGY_SOURCES), false);
assert.equal(hasVerifiedVietnamese(verifiedEntry, sourceBase, reviewers), true);
assert.equal(hasVerifiedLatin(verifiedEntry, sourceBase, reviewers), true);
assert.equal(resolveSystemName({id: 'TEST_ONLY_SYSTEM', name: 'TEST_ONLY system'}, 'vi'), 'TEST_ONLY system');
assert.equal(resolveConceptName(concept, 'vi', {[concept.id]: verifiedEntry}, sourceBase, reviewers), 'TEST_ONLY_VI_TÉRM');
assert.equal(resolveConceptName(concept, 'en', {[concept.id]: verifiedEntry}), concept.name);
assert.equal(matchesTerminologyQuery(concept, 'TEST_ONLY_ENGLISH_ALIAS', {[concept.id]: verifiedEntry}, sourceBase, reviewers), true);
assert.equal(matchesTerminologyQuery(concept, 'FMA00000', {[concept.id]: verifiedEntry}, sourceBase, reviewers), true);
assert.equal(matchesTerminologyQuery(concept, 'TEST_ONLY_FMA_ID', {[concept.id]: verifiedEntry}, sourceBase, reviewers), true);
assert.equal(matchesTerminologyQuery(concept, 'test_only_vi_search', {[concept.id]: verifiedEntry}, sourceBase, reviewers), true);
assert.equal(matchesTerminologyQuery(concept, 'TEST_ONLY_LATIN_ALIAS', {[concept.id]: verifiedEntry}, sourceBase, reviewers), false, 'unclaimed Latin alias must not enter search');

const localizationCounts = Object.values(LOCALIZATION_CATALOG).reduce((counts, record) => {
  counts[record.evidenceStatus] = (counts[record.evidenceStatus] ?? 0) + 1;
  return counts;
}, {});
assert.deepEqual(localizationCounts, {VERIFIED: 1087, PROVISIONAL_SOURCED: 152, PROVISIONAL_TRANSLATED: 2447});
assert.ok(Object.values(LOCALIZATION_CATALOG).every(record => record.vietnamese.trim().length > 0));
const hmuHeartPresentation = getEvidencePresentation(LOCALIZATION_CATALOG.FMA7088, 'vi', TERMINOLOGY_SOURCES);
assert.equal(hmuHeartPresentation.evidenceStatus, 'VERIFIED');
assert.ok(hmuHeartPresentation.sourceSummary?.includes('Đại học Y Hà Nội (2025)'));

const presentationFor = predicate => getEvidencePresentation(Object.values(LOCALIZATION_CATALOG).find(predicate), 'vi', TERMINOLOGY_SOURCES);
const directPresentation = presentationFor(record => record.translationMethod === 'DIRECT_SOURCE' && record.evidenceStatus === 'VERIFIED');
const multiAuthorityPresentation = presentationFor(record => record.translationMethod === 'MULTI_AUTHORITY');
const derivedPresentation = presentationFor(record => record.translationMethod === 'CONTROLLED_DERIVED');
const sourcedPresentation = presentationFor(record => record.evidenceStatus === 'PROVISIONAL_SOURCED' && record.sourceDisposition !== 'SOURCE_CONFLICT' && record.sourceDisposition !== 'SOURCE_VARIANT');
const generatedPresentation = presentationFor(record => record.translationMethod === 'GENERATED_TRANSLATION');
const conflictPresentation = presentationFor(record => record.sourceDisposition === 'SOURCE_CONFLICT');
const variantPresentation = presentationFor(record => record.sourceDisposition === 'SOURCE_VARIANT');
const finalQaReviewPresentation = getEvidencePresentation(LOCALIZATION_CATALOG.FMA5022, 'vi', TERMINOLOGY_SOURCES);

assert.ok(directPresentation.sourceSummary?.includes('Đại học Y Hà Nội (2022)'));
assert.equal(directPresentation.label, 'Đã xác minh nguồn');
assert.equal(multiAuthorityPresentation.sourceCount, 2);
assert.ok(multiAuthorityPresentation.description.includes('2 nguồn độc lập'));
assert.ok(derivedPresentation.description.includes('quy tắc'));
assert.equal(derivedPresentation.description.includes('CONTROLLED_DERIVED'), false);
assert.equal(sourcedPresentation.label, 'Có nguồn tham khảo');
assert.equal(sourcedPresentation.qualifier, 'Chưa xác minh đầy đủ');
assert.equal(generatedPresentation.label, 'Bản dịch tạm');
assert.equal(generatedPresentation.qualifier, 'Chưa xác định nguồn');
assert.equal(generatedPresentation.sourceCount, 0);
assert.equal(generatedPresentation.sourceSummary, undefined);
assert.equal(conflictPresentation.label, 'Có biến thể nguồn');
assert.ok(conflictPresentation.variants.length > 0);
assert.equal(variantPresentation.label, 'Có biến thể nguồn');
assert.equal(finalQaReviewPresentation.label, 'Bản dịch tạm');

const defaultPresentationText = [
  directPresentation.label,
  directPresentation.qualifier,
  directPresentation.description,
  directPresentation.sourceSummary,
].filter(Boolean).join(' ');
for (const rawValue of ['VERIFIED', 'PROVISIONAL_SOURCED', 'PROVISIONAL_TRANSLATED', 'CONTROLLED_DERIVED', 'SOURCE_CANDIDATE', 'NVH2008', 'M04B2H']) {
  assert.equal(defaultPresentationText.includes(rawValue), false, `${rawValue} must stay out of compact evidence presentation`);
}
const unknownSourceDisplay = getSourceDisplay('TEST_ONLY_UNKNOWN_SOURCE', [{sourceId: 'TEST_ONLY_UNKNOWN_SOURCE'}], 'vi', {});
assert.equal(unknownSourceDisplay.shortDisplayName.includes('TEST_ONLY_UNKNOWN_SOURCE'), false);
assert.equal(unknownSourceDisplay.fullDisplayName.includes('TEST_ONLY_UNKNOWN_SOURCE'), false);

assert.equal(matchesTerminologyQuery({id: 'FMA3711', name: 'segment of artery', elements: []}, 'đoạn động mạch'), true);
assert.equal(matchesTerminologyQuery({id: 'FMA3711', name: 'segment of artery', elements: []}, 'doan dong mach'), true);
assert.equal(matchesTerminologyQuery({id: 'FMA3711', name: 'segment of artery', elements: []}, 'segment of artery'), true);
assert.equal(resolveConceptName({id: 'FMA3711', name: 'segment of artery', elements: []}, 'en'), 'segment of artery');

// Full EN/VI dictionary parity, non-empty values, and interpolation placeholder parity
const enKeys = Object.keys(TRANSLATION_CATALOGS.en).sort();
const viKeys = Object.keys(TRANSLATION_CATALOGS.vi).sort();
assert.deepEqual(viKeys, enKeys, 'English and Vietnamese catalogs must contain identical keys');
const extractPlaceholders = text => [...text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(match => match[1]).sort();
for (const key of enKeys) {
  const enValue = TRANSLATION_CATALOGS.en[key];
  const viValue = TRANSLATION_CATALOGS.vi[key];
  assert.ok(typeof enValue === 'string' && enValue.trim().length > 0, `English key must be non-empty: ${key}`);
  assert.ok(typeof viValue === 'string' && viValue.trim().length > 0, `Vietnamese key must be non-empty: ${key}`);
  assert.deepEqual(extractPlaceholders(viValue), extractPlaceholders(enValue), `Placeholder variables must match for key: ${key}`);
}

assert.match(pageSource, /document\.documentElement\.lang = language;/, 'page must sync html lang attribute');
assert.match(pageSource, /document\.title = translate\(language, 'meta\.title'\);/, 'page must sync localized document.title');
assert.match(pageSource, /for \(const key of Object\.values\(sceneErrorMessageKeys\)\)/, 'page must re-translate active error banner on language change');
assert.doesNotMatch(pageSource, /\b(?:aria-label|title|placeholder|closeLabel|dismissLabel)="[^"]+"/, 'UI attributes in page.tsx must not use hardcoded literal strings');

assert.match(pageSource, /getEvidencePresentation/);
assert.match(pageSource, /evidence\.technicalDetails/);
assert.match(pageSource, /if \(!current\) return;/, 'outdated evidence requests must not update the selected structure');
assert.match(pageSource, /return \(\) => \{ current = false; \};/, 'selection changes must cancel their previous evidence response');
assert.doesNotMatch(pageSource, /chosenLocalization\.translationMethod/);
assert.doesNotMatch(pageSource, /chosenLocalization\.blockers/);
assert.doesNotMatch(pageSource, /chosenLocalization\.provenance\.map/);
const detailPanelSource = await readFile(new URL('../app/pro-inspect/DetailInspectPanel.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(detailPanelSource, /\b(?:aria-label|title|placeholder|closeLabel|dismissLabel)=["'][^"']+["']/, 'UI attributes in DetailInspectPanel.tsx must not use hardcoded literal strings');
const ospePanelSource = await readFile(new URL('../app/ospe/OspePanel.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(ospePanelSource, /\b(?:aria-label|title|placeholder|closeLabel|dismissLabel)=["'][^"']+["']/, 'UI attributes in OspePanel.tsx must not use hardcoded literal strings');
const proModalSource = await readFile(new URL('../app/pro-inspect/ProActivationModal.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(proModalSource, /\b(?:aria-label|title|placeholder|closeLabel|dismissLabel)=["'][^"']+["']/, 'UI attributes in ProActivationModal.tsx must not use hardcoded literal strings');

const registeredKeys = new Set(MESSAGE_KEYS);
for (const match of pageSource.matchAll(/\bt\(['"]([^'"]+)['"]/g)) {
  assert.equal(registeredKeys.has(match[1]), true, `rendered UI key must be registered: ${match[1]}`);
}
for (const match of detailPanelSource.matchAll(/\bt\(['"]([^'"]+)['"]/g)) {
  assert.equal(registeredKeys.has(match[1]), true, `rendered UI key in DetailInspectPanel must be registered: ${match[1]}`);
}
for (const match of ospePanelSource.matchAll(/\bt\(['"]([^'"]+)['"]/g)) {
  assert.equal(registeredKeys.has(match[1]), true, `rendered UI key in OspePanel must be registered: ${match[1]}`);
}
for (const match of proModalSource.matchAll(/\bt\(['"]([^'"]+)['"]/g)) {
  assert.equal(registeredKeys.has(match[1]), true, `rendered UI key in ProActivationModal must be registered: ${match[1]}`);
}

for (const theme of STUDIO_THEMES) {
  assert.equal(registeredKeys.has(theme.labelKey), true, `theme label key must be registered: ${theme.labelKey}`);
  assert.equal(registeredKeys.has(theme.descriptionKey), true, `theme description key must be registered: ${theme.descriptionKey}`);
  assert.notEqual(translate('vi', theme.labelKey), translate('en', theme.labelKey), `theme label must be localized in VI: ${theme.labelKey}`);
  assert.notEqual(translate('vi', theme.descriptionKey), translate('en', theme.descriptionKey), `theme description must be localized in VI: ${theme.descriptionKey}`);
}
for (const key of ['theme.triggerTitle', 'theme.triggerAria', 'theme.popoverTitle']) {
  assert.equal(registeredKeys.has(key), true, `theme UI key must be registered: ${key}`);
  assert.notEqual(translate('vi', key), translate('en', key), `theme UI key must be localized in VI: ${key}`);
}

async function listTsxFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, {withFileTypes: true})) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await listTsxFiles(full));
    else if (entry.name.endsWith('.tsx')) out.push(full);
  }
  return out.sort();
}

const componentsDir = fileURLToPath(new URL('../components', import.meta.url));
for (const filePath of await listTsxFiles(componentsDir)) {
  const src = await readFile(filePath, 'utf8');
  for (const m of src.matchAll(/\b(?:aria-label|title|placeholder|closeLabel|dismissLabel)=["']([^"']+)["']/g)) {
    const before = src.slice(Math.max(0, m.index - 40), m.index);
    if (/querySelector|\[$/.test(before)) continue;
    assert.fail(`Hardcoded UI attribute ${m[0]} in ${filePath}`);
  }
  assert.doesNotMatch(
    src,
    /\b(?:closeLabel|dismissLabel|emptyLabel|noResultsLabel|mobileTitle|mobileDescription|toggleLabel|moreLabel)\s*=\s*['"][^'"]+['"]/,
    `Hardcoded UI default prop in ${filePath}`,
  );
  assert.doesNotMatch(
    src,
    /\b(?:title|description|text)\s*=\s*['"](?:Command Palette|Search for a command[^'"]*|Previous|Next|Close|Loading)['"]/,
    `Hardcoded English default prop in ${filePath}`,
  );
  assert.doesNotMatch(
    src,
    /<span[^>]*className=['"][^'"]*sr-only[^'"]*['"][^>]*>[^<{]*[A-Za-z]{2,}[^<{]*<\/span>/,
    `Hardcoded sr-only text in ${filePath}`,
  );
}

console.log('Localization and evidence parity for all atlas concepts, lazy detail loading, language persistence, and search normalization passed.');
