import assert from 'node:assert/strict';
import {readdir, readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const assetsDir = path.join(distDir, 'assets');
const canonicalCatalogPath = path.join(root, 'data/terminology/research/m04b2i/localization-catalog.json');

const canonicalCatalog = JSON.parse(await readFile(canonicalCatalogPath, 'utf8'));
assert.ok(Array.isArray(canonicalCatalog.records) && canonicalCatalog.records.length > 0, 'canonical localization-catalog.json must have records');

const indexHtml = await readFile(path.join(distDir, 'index.html'), 'utf8');
const entryMatch = indexHtml.match(/\/assets\/(index-[^"']+\.js)/);
assert.ok(entryMatch, 'dist/index.html must reference /assets/index-*.js entry bundle');
const entryFileName = entryMatch[1];
const entryPath = path.join(assetsDir, entryFileName);
const entrySource = await readFile(entryPath, 'utf8');
const entryStat = await stat(entryPath);

const assetFiles = (await readdir(assetsDir)).filter(file => file.endsWith('.js'));
assert.ok(assetFiles.length > 0, 'dist/assets must contain built JS bundles');

for (const file of assetFiles) {
  const source = file === entryFileName ? entrySource : await readFile(path.join(assetsDir, file), 'utf8');
  assert.doesNotMatch(
    source,
    /\.\.\/data\/terminology\//,
    `${file} must not retain an unrewritten ../data/terminology/ dynamic import`,
  );
  assert.doesNotMatch(
    source,
    /localization-catalog\.json/,
    `${file} must not retain a raw localization-catalog.json import specifier`,
  );
}

assert.doesNotMatch(
  entrySource,
  /M04B2I-LOCALIZATION-CATALOG-1/,
  'entry bundle must not inline the detailed localization catalog header',
);
assert.doesNotMatch(
  entrySource,
  /HMU2022:1:FMA3736:dcf7853800b5562b/,
  'entry bundle must not inline detailed provenance claims from localization-catalog.json',
);

const dynamicImportMatches = [...entrySource.matchAll(/\bimport\s*\(\s*(['"`])(\.\/[^'"`]+\.js)\1\s*\)/g)];
const chunkSpecifiers = [...new Set(dynamicImportMatches.map(match => match[2]))];
assert.ok(chunkSpecifiers.length > 0, 'entry bundle must dynamically import at least one split JS chunk');

let verifiedEvidenceChunk = null;
let verifiedChunkBytes = 0;

for (const specifier of chunkSpecifiers) {
  const chunkFile = specifier.slice(2);
  const chunkPath = path.join(assetsDir, chunkFile);
  const chunkStat = await stat(chunkPath);
  assert.ok(chunkStat.size > 0, `split chunk ${chunkFile} must be non-empty`);
  const mod = await import(pathToFileURL(chunkPath).href);
  const candidateRecords = Array.isArray(mod.default)
    ? mod.default
    : Object.values(mod).find(value => Array.isArray(value));
  if (!candidateRecords) continue;
  if (candidateRecords.length === canonicalCatalog.records.length && candidateRecords[0]?.conceptId) {
    const canonicalTrachea = canonicalCatalog.records.find(record => record.conceptId === 'FMA7394');
    assert.ok(canonicalTrachea, 'canonical catalog must contain representative trachea record FMA7394');
    const chunkTrachea = candidateRecords.find(record => record.conceptId === 'FMA7394');
    assert.ok(chunkTrachea, `evidence chunk ${chunkFile} must contain representative record FMA7394`);
    assert.ok(Array.isArray(chunkTrachea.provenance) && chunkTrachea.provenance.length > 0, 'FMA7394 must retain provenance in built evidence chunk');
    assert.deepEqual(chunkTrachea, canonicalTrachea, 'built evidence chunk record must match canonical localization-catalog.json');
    verifiedEvidenceChunk = chunkFile;
    verifiedChunkBytes = chunkStat.size;
    break;
  }
}

assert.ok(
  verifiedEvidenceChunk,
  `entry bundle dynamic imports (${chunkSpecifiers.join(', ')}) must resolve to a valid ${canonicalCatalog.records.length}-record evidence chunk`,
);

console.log(
  `Dist evidence validation passed: entry=${entryFileName} (${entryStat.size} bytes), evidenceChunk=${verifiedEvidenceChunk} (${verifiedChunkBytes} bytes), records=${canonicalCatalog.records.length}.`,
);
