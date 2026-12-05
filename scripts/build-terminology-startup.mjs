import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inputPaths = [
  'data/terminology/entries.json',
  'data/terminology/release.json',
  'data/terminology/reviewers.json',
  'data/terminology/sources.json',
  'data/terminology/research/m04b2i/localization-catalog.json',
];
const inputs = await Promise.all(inputPaths.map(file => readFile(path.join(root, file))));
const documents = inputs.map(data => JSON.parse(data.toString('utf8')));
const sourceCatalog = Object.fromEntries((documents[3].sources ?? []).map(source => [source.id, source]));
const localizationDocument = documents[4];
const fingerprint = createHash('sha256');
for (const [index, file] of inputPaths.entries()) fingerprint.update(file).update('\0').update(inputs[index]).update('\0');
const sourceFingerprint = fingerprint.digest('hex');
const sourceIdFromReference = reference => {
  const separator = reference.indexOf(':');
  return separator > 0 ? reference.slice(0, separator) : reference;
};

if (!Array.isArray(localizationDocument.records)) throw new Error('Localization catalog has no records array.');

const records = localizationDocument.records.map(record => {
  const sourceIds = [
    ...(record.provenance ?? []).map(item => item.sourceId),
    ...(record.sourceRefs ?? []).map(sourceIdFromReference),
  ];
  return {
    conceptId: record.conceptId,
    english: record.english,
    vietnamese: record.vietnamese,
    evidenceStatus: record.evidenceStatus,
    translationMethod: record.translationMethod,
    sourceIds: [...new Set(sourceIds.filter(sourceId => typeof sourceId === 'string' && sourceId.trim() && (sourceCatalog[sourceId] || sourceId === sourceIdFromReference(sourceId))))],
    blockers: record.blockers ?? [],
    variants: record.variants ?? [],
    sourceDisposition: record.sourceDisposition,
  };
});

const output = {
  schemaVersion: 'HUMAN-ATLAS-STARTUP-TERMINOLOGY-1',
  sourceFingerprint,
  totalConcepts: records.length,
  records,
};
const outputPath = path.join(root, 'data/terminology/research/m04b2i/startup-catalog.json');
await writeFile(outputPath, `${JSON.stringify(output)}\n`);
console.log(`Generated ${records.length} startup terminology records (${Buffer.byteLength(JSON.stringify(output))} bytes).`);
