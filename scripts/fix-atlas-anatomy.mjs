import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_PATH = resolve(ROOT, 'public/models/atlas.json');
const FIX_LOG_PATH = resolve(ROOT, 'docs/en-vi/ATLAS_ANATOMY_FIX_LOG.json');

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function sha256File(path) {
  return sha256Buffer(readFileSync(path));
}

function countBySystem(parts) {
  const counts = {};
  for (const p of parts) counts[p.system] = (counts[p.system] ?? 0) + 1;
  return counts;
}

const CRITICAL_SYSTEM_FIXES = [
  {ids: ['FJ1730', 'FJ1731', 'FJ1752', 'FJ1767', 'FJ1814'], target: 'nervous', reason: 'CRITICAL_WRONG_SYSTEM: Cerebral ventricular system misclassified in cardiac due to "ventricle" collision.'},
  {ids: ['FJ1438', 'FJ1438M'], target: 'muscular', reason: 'CRITICAL_WRONG_SYSTEM: Tensor fasciae latae skeletal muscle misclassified in connective due to "fascia" collision.'},
  {ids: ['FJ2418', 'FJ2419', 'FJ2429', 'FJ2430', 'FJ2437'], target: 'cardiac', reason: 'CRITICAL_WRONG_SYSTEM: Ventricular papillary myocardium belongs to cardiac system.'},
  {ids: ['FJ2740', 'FJ2742', 'FJ2743', 'FJ2745', 'FJ2746', 'FJ2747', 'FJ2752', 'FJ2754', 'FJ2755', 'FJ2757', 'FJ2758', 'FJ2759'], target: 'muscular', reason: 'CRITICAL_WRONG_SYSTEM: Striated pharyngeal muscles misclassified in respiratory due to "pharyn" collision.'},
  {ids: ['FJ3263', 'FJ3369'], target: 'skeletal', reason: 'CRITICAL_WRONG_SYSTEM: Inferior nasal concha is an independent facial skull bone.'},
  {ids: ['FJ1471', 'FJ1471M'], target: 'connective', reason: 'CRITICAL_WRONG_SYSTEM: Flexor retinaculum of wrist misclassified in sensory due to "retin" collision.'},
  {ids: ['FJ1755', 'FJ1803'], target: 'nervous', reason: 'CRITICAL_WRONG_SYSTEM: Cerebral choroid plexus misclassified in sensory due to "choroid" collision.'},
  {ids: ['FJ3265', 'FJ3371'], target: 'skeletal', reason: 'CRITICAL_WRONG_SYSTEM: Lacrimal bone is a facial skull bone misclassified in sensory.'},
  {ids: ['FJ1252', 'FJ1253'], target: 'digestive', reason: 'CRITICAL_WRONG_SYSTEM: Oral gingiva mucosa belongs to digestive system, not skeletal.'},
  {ids: ['FJ1409', 'FJ1409M', 'FJ1410', 'FJ1410M', 'FJ1411', 'FJ1411M', 'FJ1439', 'FJ1439M', 'FJ1440', 'FJ1440M', 'FJ1504', 'FJ1504M', 'FJ1532', 'FJ1532M'], target: 'muscular', reason: 'CRITICAL_WRONG_SYSTEM: Limb and shoulder skeletal muscles misclassified in skeletal due to bone root collision.'},
  {ids: ['FJ1423', 'FJ1423M'], target: 'connective', reason: 'CRITICAL_WRONG_SYSTEM: Iliotibial tract is dense fibrous connective tissue (fascia lata thickening), not skeletal.'},
  {ids: ['FJ2440', 'FJ2554', 'FJ2555', 'FJ2769', 'FJ2773', 'FJ2775', 'FJ2776', 'FJ2792', 'FJ2793', 'FJ2795', 'FJ2808'], target: 'respiratory', reason: 'CRITICAL_WRONG_SYSTEM: Laryngeal and nasal cartilages belong to respiratory system.'},
  {ids: ['FJ1858', 'FJ2409', 'FJ2818', 'FJ2819', 'FJ2820', 'FJ2821', 'FJ2822', 'FJ2823', 'FJ2824'], target: 'digestive', reason: 'CRITICAL_WRONG_SYSTEM: Couinaud hepatic liver segments misclassified in venous due to "venous" substring in "Hepatovenous".'},
];

const LATERALITY_PART_TARGETS = [
  {partId: 'FJ1469', name: 'Right flexor pollicis brevis', conceptId: 'FMA37388', reason: 'LATERALITY_3D: Mesh at X=-278.6mm (anatomical Right), swapped with FJ1469M.'},
  {partId: 'FJ1469M', name: 'Left flexor pollicis brevis', conceptId: 'FMA37389', reason: 'LATERALITY_3D: Mesh at X=+278.6mm (anatomical Left), swapped with FJ1469.'},
  {partId: 'FJ1735', name: 'Brachium of right superior colliculus', conceptId: 'FMA73461', reason: 'LATERALITY_3D: Mesh at X=-10.9mm (anatomical Right), swapped with FJ1736.'},
  {partId: 'FJ1736', name: 'Brachium of left superior colliculus', conceptId: 'FMA73462', reason: 'LATERALITY_3D: Mesh at X=+9.5mm (anatomical Left), swapped with FJ1735.'},
  {partId: 'FJ2742', name: 'Left middle pharyngeal constrictor', conceptId: 'FMA46634', reason: 'LATERALITY_3D: Mesh at X=+8.5mm (anatomical Left), swapped with FJ2754.'},
  {partId: 'FJ2754', name: 'Right middle pharyngeal constrictor', conceptId: 'FMA46633', reason: 'LATERALITY_3D: Mesh at X=-9.8mm (anatomical Right), swapped with FJ2742.'},
  {partId: 'FJ3493', name: 'Right ascending lumbar vein', conceptId: 'FMA4843', reason: 'LATERALITY_3D: Mesh at X=-17.4mm (anatomical Right), swapped with FJ3589.'},
  {partId: 'FJ3589', name: 'Left ascending lumbar vein', conceptId: 'FMA4950', reason: 'LATERALITY_3D: Mesh at X=+18.5mm (anatomical Left), swapped with FJ3493.'},
  {partId: 'FJ2190', name: 'Left fibular vein', conceptId: 'FMA44886', reason: 'LATERALITY_3D: Mesh at X=+77.4mm lies in left leg; reassigned from Right fibular vein (FMA44885) to Left fibular vein (FMA44886).'},
];

const LATERALITY_CONCEPT_TARGETS = [
  {conceptId: 'FMA37388', remove: ['FJ1469M'], add: ['FJ1469'], reason: 'LATERALITY_3D: Reconcile right flexor pollicis brevis concept elements after FJ1469<->FJ1469M swap.'},
  {conceptId: 'FMA37389', remove: ['FJ1469'], add: ['FJ1469M'], reason: 'LATERALITY_3D: Reconcile left flexor pollicis brevis concept elements after FJ1469<->FJ1469M swap.'},
  {conceptId: 'FMA73461', remove: ['FJ1736'], add: ['FJ1735'], reason: 'LATERALITY_3D: Reconcile brachium of right superior colliculus concept elements after FJ1735<->FJ1736 swap.'},
  {conceptId: 'FMA73462', remove: ['FJ1735'], add: ['FJ1736'], reason: 'LATERALITY_3D: Reconcile brachium of left superior colliculus concept elements after FJ1735<->FJ1736 swap.'},
  {conceptId: 'FMA46634', remove: ['FJ2754'], add: ['FJ2742'], reason: 'LATERALITY_3D: Reconcile left middle pharyngeal constrictor concept elements after FJ2742<->FJ2754 swap.'},
  {conceptId: 'FMA46633', remove: ['FJ2742'], add: ['FJ2754'], reason: 'LATERALITY_3D: Reconcile right middle pharyngeal constrictor concept elements after FJ2742<->FJ2754 swap.'},
  {conceptId: 'FMA4843', remove: ['FJ3589'], add: ['FJ3493'], reason: 'LATERALITY_3D: Reconcile right ascending lumbar vein concept elements after FJ3493<->FJ3589 swap.'},
  {conceptId: 'FMA4950', remove: ['FJ3493'], add: ['FJ3589'], reason: 'LATERALITY_3D: Reconcile left ascending lumbar vein concept elements after FJ3493<->FJ3589 swap.'},
  {conceptId: 'FMA44885', remove: ['FJ2190'], add: [], reason: 'LATERALITY_3D: Remove left-sided FJ2190 from Right fibular vein (FMA44885).'},
  {conceptId: 'FMA44886', remove: [], add: ['FJ2190'], reason: 'LATERALITY_3D: Add left-sided FJ2190 to Left fibular vein (FMA44886) without duplication.'},
];

const TEETH_IDS = [
  'FJ1254', 'FJ1255', 'FJ1256', 'FJ1257', 'FJ1258', 'FJ1259', 'FJ1260',
  'FJ1261', 'FJ1262', 'FJ1263', 'FJ1264', 'FJ1265', 'FJ1266', 'FJ1267',
  'FJ1268', 'FJ1269', 'FJ1270', 'FJ1271', 'FJ1272', 'FJ1273', 'FJ1274',
  'FJ1275', 'FJ1276', 'FJ1277', 'FJ1278', 'FJ1279', 'FJ1280', 'FJ1281',
];

const ORBITAL_FIBROUS_IDS = [
  'FJ1291', 'FJ1320', 'FJ1324', 'FJ1328',
  'FJ1342', 'FJ1371', 'FJ1375', 'FJ1379',
];

const SPECIAL_MUSCULAR_POLICIES = [
  {partId: 'FJ1450M', target: 'muscular', action: 'KEEP', reason: 'BORDERLINE_POLICY (Perineum/pelvic floor): External anal sphincter is striated skeletal pelvic-floor/perineal muscle -> keep in muscular.'},
  {partId: 'FJ2543', target: 'muscular', action: 'KEEP', reason: 'BORDERLINE_POLICY (Perineum/pelvic floor): External anal sphincter is striated skeletal pelvic-floor/perineal muscle -> keep in muscular.'},
  {partId: 'FJ2548', target: 'muscular', action: 'KEEP', reason: 'BORDERLINE_POLICY (Perineum/pelvic floor): External anal sphincter is striated skeletal pelvic-floor/perineal muscle -> keep in muscular.'},
  {partId: 'FJ2762', target: 'digestive', action: 'MOVE', reason: 'BORDERLINE_POLICY (Oral/palatal organ): Uvular muscle is an intrinsic soft-palate muscle belonging to digestive oral cavity -> move to digestive.'},
  {partId: 'FJ2778', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Left lateral crico-arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2780', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Left oblique arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2782', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Left posterior crico-arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2784', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Left thyro-arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2785', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Left thyro-arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2796', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Right lateral crico-arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2798', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Right oblique arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2800', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Right posterior crico-arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2802', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Right thyro-arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2803', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Right thyro-arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
  {partId: 'FJ2809', target: 'respiratory', action: 'MOVE', reason: 'BORDERLINE_POLICY (Larynx): Transverse arytenoid is an intrinsic laryngeal muscle -> move to respiratory.'},
];

const BORDERLINE_KEPT_GROUPS = [
  {group: 'Intervertebral disks (23)', system: 'skeletal', count: 23, decision: 'Keep in skeletal per approved axial skeleton convention.'},
  {group: 'Costal cartilages (14)', system: 'skeletal', count: 14, decision: 'Keep in skeletal per approved thoracic cage convention.'},
  {group: 'Tendons / ligaments / membranes / raphes already in connective (30)', system: 'connective', count: 30, decision: 'Keep in connective per unified connective tissue convention.'},
  {group: 'External anal sphincter (3)', system: 'muscular', count: 3, decision: 'Keep in muscular (striated perineal/pelvic-floor muscle).'},
  {group: 'Pancreas & parenchyma of pancreas (2)', system: 'digestive', count: 2, decision: 'Keep in digestive.'},
  {group: 'Lip (1)', system: 'integumentary', count: 1, decision: 'Keep in integumentary.'},
];

function syncManifestHashes(newAtlasSha) {
  const updates = [];
  const patchJson = (relPath, mutator) => {
    const absPath = resolve(ROOT, relPath);
    const raw = readFileSync(absPath, 'utf8');
    const doc = JSON.parse(raw);
    const touched = [];
    mutator(doc, touched);
    if (touched.length > 0) {
      const formatted = `${JSON.stringify(doc, null, 2)}\n`;
      writeFileSync(absPath, formatted, 'utf8');
      updates.push({file: relPath, updatedFields: touched});
    }
  };

  const replaceIfDiff = (obj, key, val, label, touched) => {
    if (obj && typeof obj === 'object' && obj[key] !== val) {
      touched.push({field: label, oldValue: obj[key], newValue: val});
      obj[key] = val;
    }
  };

  patchJson('data/terminology/research/m04b2d-targets.json', (doc, touched) => {
    replaceIfDiff(doc.sourceInputs?.inputSha256, 'atlas', newAtlasSha, 'sourceInputs.inputSha256.atlas', touched);
  });

  patchJson('data/terminology/research/m04b2f/baseline.json', (doc, touched) => {
    replaceIfDiff(doc.productionHashes, 'public/models/atlas.json', newAtlasSha, 'productionHashes.public/models/atlas.json', touched);
    replaceIfDiff(doc.baselineHashDelta?.['public/models/atlas.json'], 'expected', newAtlasSha, 'baselineHashDelta.public/models/atlas.json.expected', touched);
    replaceIfDiff(doc.baselineHashDelta?.['public/models/atlas.json'], 'current', newAtlasSha, 'baselineHashDelta.public/models/atlas.json.current', touched);
  });

  patchJson('data/terminology/research/m04b2f/input-manifest.json', (doc, touched) => {
    replaceIfDiff(doc.atlas, 'sha256', newAtlasSha, 'atlas.sha256', touched);
    replaceIfDiff(doc.productionHashes, 'public/models/atlas.json', newAtlasSha, 'productionHashes.public/models/atlas.json', touched);
    replaceIfDiff(doc.baselineHashDelta?.['public/models/atlas.json'], 'expected', newAtlasSha, 'baselineHashDelta.public/models/atlas.json.expected', touched);
    replaceIfDiff(doc.baselineHashDelta?.['public/models/atlas.json'], 'current', newAtlasSha, 'baselineHashDelta.public/models/atlas.json.current', touched);
  });

  patchJson('data/terminology/research/m04b2f/orchestration-report.json', (doc, touched) => {
    replaceIfDiff(doc.productionSafety, 'public/models/atlas.json', newAtlasSha, 'productionSafety.public/models/atlas.json', touched);
  });

  patchJson('data/terminology/research/m04b2f/run-manifest.json', (doc, touched) => {
    replaceIfDiff(doc, 'atlasSha256', newAtlasSha, 'atlasSha256', touched);
  });

  for (const rel of [
    'data/terminology/research/m04b2g/run-manifest.json',
    'data/terminology/research/m04b2h/run-manifest.json',
    'data/terminology/research/m04b2i/run-manifest.json',
  ]) {
    patchJson(rel, (doc, touched) => {
      replaceIfDiff(doc.atlas, 'sha256', newAtlasSha, 'atlas.sha256', touched);
    });
  }

  return updates;
}

// --- Execution ---
const rawAtlasBefore = readFileSync(ATLAS_PATH);
const beforeSha256 = sha256Buffer(rawAtlasBefore);
const atlas = JSON.parse(rawAtlasBefore.toString('utf8'));
const partById = new Map(atlas.parts.map(p => [p.id, p]));
const conceptById = new Map(atlas.concepts.map(c => [c.id, c]));

const systemCountsBefore = countBySystem(atlas.parts);
const partChanges = [];
const conceptChanges = [];

function setPartSystem(partId, targetSystem, category, reason) {
  const part = partById.get(partId);
  if (!part) throw new Error(`Missing part ${partId}`);
  if (part.system !== targetSystem) {
    partChanges.push({
      part_id: partId,
      concept_id: part.conceptId,
      english_name: part.name,
      field: 'system',
      oldValue: part.system,
      newValue: targetSystem,
      category,
      reason,
    });
    part.system = targetSystem;
  }
}

// 1. Apply 70 CRITICAL_WRONG_SYSTEM fixes
for (const batch of CRITICAL_SYSTEM_FIXES) {
  for (const id of batch.ids) {
    setPartSystem(id, batch.target, 'CRITICAL_WRONG_SYSTEM', batch.reason);
  }
}

// 2. Apply 9 LATERALITY_3D canonical part name/conceptId fixes
for (const target of LATERALITY_PART_TARGETS) {
  const part = partById.get(target.partId);
  if (!part) throw new Error(`Missing laterality part ${target.partId}`);
  if (part.name !== target.name) {
    partChanges.push({
      part_id: part.id,
      concept_id: target.conceptId,
      english_name: target.name,
      field: 'name',
      oldValue: part.name,
      newValue: target.name,
      category: 'LATERALITY_3D',
      reason: target.reason,
    });
    part.name = target.name;
  }
  if (part.conceptId !== target.conceptId) {
    partChanges.push({
      part_id: part.id,
      concept_id: target.conceptId,
      english_name: target.name,
      field: 'conceptId',
      oldValue: part.conceptId,
      newValue: target.conceptId,
      category: 'LATERALITY_3D',
      reason: target.reason,
    });
    part.conceptId = target.conceptId;
  }
}

// Reconcile concept.elements for the 10 affected leaf concepts
for (const spec of LATERALITY_CONCEPT_TARGETS) {
  const concept = conceptById.get(spec.conceptId);
  if (!concept) throw new Error(`Missing laterality concept ${spec.conceptId}`);
  const oldElements = [...concept.elements];
  const nextSet = [];
  const seen = new Set();
  for (const el of concept.elements) {
    if (spec.remove.includes(el)) continue;
    if (!seen.has(el)) {
      seen.add(el);
      nextSet.push(el);
    }
  }
  for (const addId of spec.add) {
    if (!seen.has(addId)) {
      seen.add(addId);
      nextSet.push(addId);
    }
  }
  if (JSON.stringify(oldElements) !== JSON.stringify(nextSet)) {
    conceptChanges.push({
      concept_id: concept.id,
      concept_name: concept.name,
      field: 'elements',
      oldElements,
      newElements: nextSet,
      category: 'LATERALITY_3D',
      reason: spec.reason,
    });
    concept.elements = nextSet;
  }
}

// 3. Apply BORDERLINE_POLICY decisions
for (const id of TEETH_IDS) {
  setPartSystem(
    id,
    'digestive',
    'BORDERLINE_POLICY',
    'BORDERLINE_POLICY (Teeth): Permanent dentition moved from skeletal to digestive per approved convention.',
  );
}

for (const id of ORBITAL_FIBROUS_IDS) {
  setPartSystem(
    id,
    'connective',
    'BORDERLINE_POLICY',
    'BORDERLINE_POLICY (Connective/Tendon/Ligament): Orbital fibrous structure unified into connective.',
  );
}

const specialMuscularDecisions = SPECIAL_MUSCULAR_POLICIES.map(rule => {
  const part = partById.get(rule.partId);
  if (!part) throw new Error(`Missing special muscular part ${rule.partId}`);
  const oldSystem = part.system;
  if (rule.action === 'MOVE') {
    setPartSystem(rule.partId, rule.target, 'BORDERLINE_POLICY_SPECIAL_MUSCULAR', rule.reason);
  }
  return {
    part_id: part.id,
    concept_id: part.conceptId,
    english_name: part.name,
    old_system: oldSystem,
    new_system: rule.target,
    decision: rule.action,
    reason: rule.reason,
  };
});

// Verify structural integrity before writing
if (atlas.parts.length !== 2234) throw new Error(`Expected 2234 parts, got ${atlas.parts.length}`);
if (atlas.concepts.length !== 3432) throw new Error(`Expected 3432 concepts, got ${atlas.concepts.length}`);
for (const p of atlas.parts) {
  const c = conceptById.get(p.conceptId);
  if (!c) throw new Error(`Part ${p.id} references missing concept ${p.conceptId}`);
  if (!c.elements.includes(p.id)) throw new Error(`Concept ${c.id} missing element ${p.id}`);
}

const serializedAtlas = JSON.stringify(atlas);
const afterSha256 = sha256Buffer(Buffer.from(serializedAtlas, 'utf8'));
const systemCountsAfter = countBySystem(atlas.parts);

const expectedCountsAfter = {
  skeletal: 243,
  muscular: 413,
  connective: 50,
  cardiac: 23,
  nervous: 146,
  sensory: 31,
  respiratory: 127,
  digestive: 137,
  venous: 395,
  arterial: 639,
  endocrine: 4,
  lymphatic: 3,
  urinary: 6,
  reproductive: 12,
  integumentary: 5,
};
for (const [sys, expected] of Object.entries(expectedCountsAfter)) {
  if (systemCountsAfter[sys] !== expected) {
    throw new Error(`Unexpected count for ${sys}: expected ${expected}, got ${systemCountsAfter[sys]}`);
  }
}

const atlasChanged = beforeSha256 !== afterSha256;
if (atlasChanged) {
  writeFileSync(ATLAS_PATH, serializedAtlas, 'utf8');
}

const manifestHashUpdates = syncManifestHashes(afterSha256);

if (atlasChanged || !existsSync(FIX_LOG_PATH)) {
  const fixLog = {
    schemaVersion: 'HUMAN-ATLAS-ANATOMY-FIX-LOG-1',
    atlasSha256Before: beforeSha256,
    atlasSha256After: afterSha256,
    totalParts: atlas.parts.length,
    totalConcepts: atlas.concepts.length,
    systemCountsBefore,
    systemCountsAfter,
    summaryCounts: {
      totalPartFieldMutations: partChanges.length,
      criticalSystemChanges: partChanges.filter(c => c.category === 'CRITICAL_WRONG_SYSTEM').length,
      lateralityPartFieldMutations: partChanges.filter(c => c.category === 'LATERALITY_3D').length,
      lateralityConceptMutations: conceptChanges.length,
      borderlineSystemChanges: partChanges.filter(c => c.category.startsWith('BORDERLINE_POLICY')).length,
      borderlineKept: BORDERLINE_KEPT_GROUPS.reduce((sum, g) => sum + g.count, 0),
      bilateralMismatchUntouched: 13,
    },
    borderlineKeptGroups: BORDERLINE_KEPT_GROUPS,
    specialMuscularDecisions,
    partChanges,
    conceptChanges,
    manifestHashUpdates,
  };
  writeFileSync(FIX_LOG_PATH, `${JSON.stringify(fixLog, null, 2)}\n`, 'utf8');
}

console.log(
  JSON.stringify(
    {
      alreadyApplied: !atlasChanged,
      atlasSha256Before: beforeSha256,
      atlasSha256After: afterSha256,
      partMutations: partChanges.length,
      conceptMutations: conceptChanges.length,
      manifestsUpdated: manifestHashUpdates.map(u => u.file),
      systemCountsAfter,
    },
    null,
    2,
  ),
);
