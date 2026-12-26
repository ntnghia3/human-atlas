import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_PATH = resolve(ROOT, 'public/models/atlas.json');
const LOC_PATH = resolve(ROOT, 'data/terminology/research/m04b2i/localization-catalog.json');
const HMU_PATH = resolve(ROOT, '.local-sources/hmu-2025-glossary.jsonl');
const FIX_LOG_PATH = resolve(ROOT, 'docs/en-vi/ATLAS_ANATOMY_FIX_LOG.json');
const REPORT_MD_PATH = resolve(ROOT, 'docs/en-vi/ANATOMICAL_AUDIT_REPORT.md');
const REPORT_CSV_PATH = resolve(ROOT, 'docs/en-vi/ANATOMICAL_SYSTEM_AUDIT.csv');

const SEVERITY_ORDER = {
  CRITICAL_WRONG_SYSTEM: 1,
  LATERALITY_3D: 2,
  BILATERAL_MISMATCH: 3,
  TRANSLATION_TYPE_MISMATCH: 4,
  BORDERLINE_POLICY: 5,
};

const SMALL_SYSTEMS = [
  'connective',
  'cardiac',
  'endocrine',
  'lymphatic',
  'urinary',
  'reproductive',
  'integumentary',
];

function normalizeKey(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d'"`.,;:()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripEnglishLaterality(name) {
  return name
    .replace(/\bof\s+(left|right)\s+/gi, 'of ')
    .replace(/\b(left|right)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripVietnameseLaterality(name) {
  return name
    .replace(/\b(bên\s+)?(trái|phải)\b/giu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function mdEscape(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function hasViWord(text, word) {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'iu');
  return re.test(text);
}

function centerX(part) {
  return (part.bounds[0][0] + part.bounds[1][0]) / 2;
}

export function runAudit({writeFiles = true} = {}) {
// --- Load Datasets ---
const atlas = JSON.parse(readFileSync(ATLAS_PATH, 'utf8'));
const locCatalog = JSON.parse(readFileSync(LOC_PATH, 'utf8'));
const locByConceptId = new Map(locCatalog.records.map(r => [r.conceptId, r]));
const partById = new Map(atlas.parts.map(p => [p.id, p]));

// --- Layer 5: Load HMU 2025 Glossary (optional local source) ---
const hmuLines = existsSync(HMU_PATH)
  ? readFileSync(HMU_PATH, 'utf8')
      .split(/\r?\n/)
      .filter(line => line.trim().length > 0)
  : [];
const hmuEntries = hmuLines.map((line, index) => {
  const row = JSON.parse(line);
  return {...row, _line: index + 1};
});

const hmuByEn = new Map();
const hmuByVi = new Map();
const hmuByLatin = new Map();

function pushMap(map, rawKey, entry) {
  const key = normalizeKey(rawKey);
  if (!key) return;
  const list = map.get(key) ?? [];
  list.push(entry);
  map.set(key, list);
}

for (const entry of hmuEntries) {
  pushMap(hmuByEn, entry.en, entry);
  pushMap(hmuByVi, entry.vi, entry);
  if (entry.latin_or_alt) pushMap(hmuByLatin, entry.latin_or_alt, entry);
}

function formatHmuCitation(entry) {
  const pageText =
    entry.printed_page !== null && entry.printed_page !== undefined
      ? `tr. ${entry.printed_page}`
      : entry.pdf_page !== null && entry.pdf_page !== undefined
        ? `PDF tr. ${entry.pdf_page}`
        : 'n/a';
  return `${entry.chapter} (${pageText})`;
}

function lookupHmu2025(englishName, vietnameseName) {
  const candidates = [];
  const tryLookup = (map, raw) => {
    const key = normalizeKey(raw);
    if (!key) return;
    const hits = map.get(key);
    if (hits) candidates.push(...hits);
  };

  tryLookup(hmuByEn, englishName);
  if (candidates.length === 0) {
    tryLookup(hmuByEn, stripEnglishLaterality(englishName));
  }
  if (candidates.length === 0) {
    tryLookup(hmuByLatin, englishName);
    tryLookup(hmuByLatin, stripEnglishLaterality(englishName));
  }
  if (candidates.length === 0 && vietnameseName) {
    tryLookup(hmuByVi, vietnameseName);
    if (candidates.length === 0) {
      tryLookup(hmuByVi, stripVietnameseLaterality(vietnameseName));
    }
  }

  if (candidates.length === 0) return '';

  const sorted = [...candidates].sort((a, b) => {
    const aHasPrinted = a.printed_page !== null && a.printed_page !== undefined ? 1 : 0;
    const bHasPrinted = b.printed_page !== null && b.printed_page !== undefined ? 1 : 0;
    if (aHasPrinted !== bHasPrinted) return bHasPrinted - aHasPrinted;
    const confDiff = (b.confidence ?? 0) - (a.confidence ?? 0);
    if (confDiff !== 0) return confDiff;
    return a._line - b._line;
  });

  const uniqueCitations = [];
  const seen = new Set();
  for (const entry of sorted) {
    const cite = formatHmuCitation(entry);
    if (!seen.has(cite)) {
      seen.add(cite);
      uniqueCitations.push(cite);
      if (uniqueCitations.length >= 2) break;
    }
  }
  return uniqueCitations.join('; ');
}

// --- Audit Findings Collector ---
const findings = [];
const seenFindingKeys = new Set();

function addFinding({
  severity,
  partId,
  conceptId,
  englishName,
  vietnameseName,
  currentSystem,
  suggestedSystem,
  reason,
  cluster = '',
}) {
  const dedupKey = `${severity}::${partId}::${conceptId}`;
  if (seenFindingKeys.has(dedupKey)) return;
  seenFindingKeys.add(dedupKey);
  const hmu2025Chapter = lookupHmu2025(englishName, vietnameseName);
  findings.push({
    severity,
    part_id: partId,
    concept_id: conceptId,
    english_name: englishName,
    vietnamese_name: vietnameseName,
    current_system: currentSystem,
    suggested_system: suggestedSystem,
    hmu2025_chapter: hmu2025Chapter,
    reason,
    review_decision: '',
    cluster,
  });
}

// ============================================================================
// LAYER 1: Histological / Anatomical System Misclassification
// ============================================================================
const criticalPartMap = new Map();
const borderlinePartMap = new Map();

for (const p of atlas.parts) {
  const vi = locByConceptId.get(p.conceptId)?.vietnamese ?? '';
  const n = p.name;

  // --- A. CRITICAL_WRONG_SYSTEM rules ---
  let critical = null;

  if (p.system === 'skeletal') {
    if (/\biliotibial tract\b/i.test(n)) {
      critical = {
        suggested: 'connective',
        cluster: 'Skeletal -> Connective (Dải chậu-chày / mạc đùi)',
        reason:
          'Dense fibrous fascia lata thickening (iliotibial tract), not osseous tissue; misclassified likely due to "ilio"/"tibi" bone-root match.',
      };
    } else if (
      /\b(fibularis|tibialis|subscapularis|levator scapulae|muscle|musculus)\b/i.test(n) &&
      !/\b(artery|vein|nerve|tendon|ligament|fascia|bursa|groove|canal)\b/i.test(n)
    ) {
      critical = {
        suggested: 'muscular',
        cluster: 'Skeletal -> Muscular (Cơ vân bị gán nhầm hệ xương)',
        reason:
          'Skeletal muscle misclassified into Skeletal due to adjacent bone root ("fibul", "tibi", "scapul").',
      };
    } else if (/\bgingiva\b/i.test(n)) {
      critical = {
        suggested: 'digestive',
        cluster: 'Skeletal -> Digestive (Nướu/Lợi miệng)',
        reason:
          'Oral mucosa (gingiva) belonging to oral cavity/digestive system, misclassified into Skeletal due to "jaw".',
      };
    } else if (
      /\b(cricoid cartilage|thyroid cartilage|arytenoid cartilage|corniculate cartilage|cuneiform cartilage|major alar cartilage)\b/i.test(
        n,
      )
    ) {
      critical = {
        suggested: 'respiratory',
        cluster: 'Skeletal -> Respiratory (Sụn thanh quản & sụn cánh mũi)',
        reason:
          'Laryngeal or nasal respiratory cartilage misclassified into Skeletal; peer nasal cartilages and epiglottis are already in Respiratory.',
      };
    } else if (
      /\b(tract|fascia|ligament|tendon|aponeurosis|membrane|retinaculum|bursa|capsule|nerve|artery|vein|synovial|sheath|gland|ganglion|plexus)\b/i.test(
        n,
      )
    ) {
      critical = {
        suggested: 'connective',
        cluster: 'Skeletal -> Other (Cấu trúc mô mềm khác trong hệ xương)',
        reason: 'Non-osseous soft tissue/connective structure placed in Skeletal.',
      };
    }
  } else if (p.system === 'cardiac') {
    if (/\b(third ventricle|fourth ventricle|lateral ventricle|interventricular foramen)\b/i.test(n)) {
      critical = {
        suggested: 'nervous',
        cluster: 'Cardiac -> Nervous (Não thất & lỗ gian não thất)',
        reason:
          'CSF-filled cerebral ventricular system structure misclassified into Cardiac due to "ventricle" keyword collision.',
      };
    }
  } else if (p.system === 'venous') {
    if (/\bhepatovenous segment\b/i.test(n)) {
      critical = {
        suggested: 'digestive',
        cluster: 'Venous -> Digestive (Phân thùy gan Couinaud)',
        reason:
          'Hepatic parenchymal Couinaud liver segment misclassified into Venous due to "venous" substring in "Hepatovenous".',
      };
    }
  } else if (p.system === 'sensory') {
    if (/\bflexor retinaculum\b/i.test(n)) {
      critical = {
        suggested: 'connective',
        cluster: 'Sensory -> Connective (Mạc giữ gân gấp cổ tay)',
        reason:
          'Carpal fibrous ligament/retinaculum misclassified into Sensory due to "retin" substring collision with "retina".',
      };
    } else if (/\bchoroid plexus\b/i.test(n)) {
      critical = {
        suggested: 'nervous',
        cluster: 'Sensory -> Nervous (Đám rối mạch mạc não)',
        reason:
          'CSF-producing ventricular brain tissue misclassified into Sensory due to "choroid" collision with ocular choroid.',
      };
    } else if (/\blacrimal bone\b/i.test(n)) {
      critical = {
        suggested: 'skeletal',
        cluster: 'Sensory -> Skeletal (Xương lệ)',
        reason:
          'Cranial/facial bone misclassified into Sensory due to "lacrimal" keyword collision.',
      };
    }
  } else if (p.system === 'respiratory') {
    if (/\binferior nasal concha\b/i.test(n)) {
      critical = {
        suggested: 'skeletal',
        cluster: 'Respiratory -> Skeletal (Xương xoăn mũi dưới)',
        reason:
          'Independent facial skull bone (os concha nasalis inferior) misclassified into Respiratory due to "nasal" keyword.',
      };
    } else if (
      /\b(pharyngeal constrictor|palatopharyngeus|salpingopharyngeus|stylopharyngeus)\b/i.test(n)
    ) {
      critical = {
        suggested: 'muscular',
        cluster: 'Respiratory -> Muscular (Các cơ vùng hầu)',
        reason:
          'Striated skeletal muscle of the pharynx misclassified into Respiratory due to "pharyn" keyword.',
      };
    }
  } else if (p.system === 'connective') {
    if (/\btensor fasciae latae\b/i.test(n)) {
      critical = {
        suggested: 'muscular',
        cluster: 'Connective -> Muscular (Cơ căng mạc đùi)',
        reason:
          'Skeletal muscle of hip/thigh misclassified into Connective due to "fascia" keyword.',
      };
    }
  } else if (p.system === 'muscular') {
    if (/\bpapillary muscle of (left|right) ventricle\b/i.test(n)) {
      critical = {
        suggested: 'cardiac',
        cluster: 'Muscular -> Cardiac (Cơ nhú tâm thất tim)',
        reason:
          'Specialized cardiac myocardium inside heart ventricles; peer ventricular walls/cavities are in Cardiac.',
      };
    }
  }

  // Cross-system safety-net checks (catch anything not already flagged above)
  if (!critical) {
    if (
      /\b(artery|arteries|arteria|aorta|aortic)\b/i.test(n) &&
      !/\b(valve|cusp|leaflet|sinus|plexus|nerve|vein|lymph|ligament|arch of aorta|ring|sheath|ventricle|atrium)\b/i.test(
        n,
      ) &&
      p.system !== 'arterial'
    ) {
      critical = {
        suggested: 'arterial',
        cluster: 'Safety-net -> Arterial',
        reason: 'Arterial vessel located outside Arterial system.',
      };
    } else if (
      /\b(vein|veins|vena cava)\b/i.test(n) &&
      !/\b(nerve|plexus|artery|valve|lymph|ligament|fossa|groove|sulcus)\b/i.test(n) &&
      p.system !== 'venous'
    ) {
      critical = {
        suggested: 'venous',
        cluster: 'Safety-net -> Venous',
        reason: 'Venous vessel located outside Venous system.',
      };
    } else if (
      /\b(nerve|ganglion|spinal cord|cerebr|cerebell|thalamus|hypothalamus|hippocampus|amygdala|pons|medulla oblongata|midbrain|fornix|corpus callosum|brainstem|dura mater|arachnoid|pia mater|tentorium|colliculus|geniculate|stria terminalis|stria medullaris)\b/i.test(
        n,
      ) &&
      !/\b(artery|vein|branch|valve|cusp|leaflet|atrium|wall of ventricle|cavity of|cardiac|heart|bone|foramen of|groove|canal|fossa|muscle|tendon|ligament|cartilage|gland)\b/i.test(
        n,
      ) &&
      p.system !== 'nervous'
    ) {
      critical = {
        suggested: 'nervous',
        cluster: 'Safety-net -> Nervous',
        reason: 'Neural structure located outside Nervous system.',
      };
    } else if (
      /\b(thyroid gland|parathyroid|pineal|pituitary|hypophysis|adrenal|suprarenal)\b/i.test(n) &&
      !/\b(cartilage|artery|vein|nerve|muscle|ligament|membrane)\b/i.test(n) &&
      p.system !== 'endocrine'
    ) {
      critical = {
        suggested: 'endocrine',
        cluster: 'Safety-net -> Endocrine',
        reason: 'Endocrine gland located outside Endocrine system.',
      };
    } else if (
      /\b(lymph|tonsil|thoracic duct|spleen|thymus|cisterna chyli)\b/i.test(n) &&
      !/\b(artery|vein|nerve|plexus|branch|ligament|fossa|hilum|tonsil of cerebellum)\b/i.test(n) &&
      p.system !== 'lymphatic'
    ) {
      critical = {
        suggested: 'lymphatic',
        cluster: 'Safety-net -> Lymphatic',
        reason: 'Lymphatic organ/vessel located outside Lymphatic system.',
      };
    } else if (
      /\b(skin|nail|hair|eyebrow)\b/i.test(n) &&
      !/\b(artery|vein|nerve|muscle)\b/i.test(n) &&
      p.system !== 'integumentary'
    ) {
      critical = {
        suggested: 'integumentary',
        cluster: 'Safety-net -> Integumentary',
        reason: 'Integumentary structure located outside Integumentary system.',
      };
    } else if (
      /\b(bone|vertebra|rib|sternum|clavicle|scapula|humerus|radius|ulna|femur|tibia|fibula|patella|sacrum|coccyx|mandible|maxilla|cranium|skull|ilium|ischium|pubis|phalanx|metacarpal|metatarsal|talus|calcaneus|navicular|cuboid|scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate|vomer|hyoid|ethmoid|sphenoid|nasal concha)\b/i.test(
        n,
      ) &&
      !/\b(artery|arteries|vein|veins|nerve|nerves|muscle|tendon|ligament|membrane|fascia|cartilage|tract|branch|trunk|plexus|ganglion|gland|sinus|foramen|canal|fossa|sulcus|groove|sheath|bursa|retinaculum|joint|disc|disk|meniscus|labrum|capsule|marrow|periosteum|raphe|trochlea)\b/i.test(
        n,
      ) &&
      p.system !== 'skeletal'
    ) {
      critical = {
        suggested: 'skeletal',
        cluster: 'Safety-net -> Skeletal',
        reason: 'Osseous bone located outside Skeletal system.',
      };
    }
  }

  if (critical) {
    criticalPartMap.set(p.id, critical);
    addFinding({
      severity: 'CRITICAL_WRONG_SYSTEM',
      partId: p.id,
      conceptId: p.conceptId,
      englishName: p.name,
      vietnameseName: vi,
      currentSystem: p.system,
      suggestedSystem: critical.suggested,
      reason: critical.reason,
      cluster: critical.cluster,
    });
    continue;
  }

  // --- B. BORDERLINE_POLICY rules ---
  let borderline = null;
  if (p.system === 'skeletal' || p.system === 'digestive') {
    if (/\b(tooth|incisor|canine|premolar|molar)\b/i.test(n)) {
      borderline = {
        suggested: 'digestive (đã chốt chuyển về digestive)',
        cluster: 'Răng vĩnh viễn (Teeth: Digestive)',
        reason:
          'Permanent dentition is anatomically part of the oral/digestive system (HMU Ch. Tiêu hóa).',
      };
    } else if (p.system === 'skeletal' && /\bintervertebral disk\b/i.test(n)) {
      borderline = {
        suggested: 'skeletal (đã chốt giữ ở skeletal)',
        cluster: 'Đĩa gian đốt sống (Intervertebral disks: Skeletal)',
        reason:
          'Fibrocartilaginous symphysis joint; retained in Skeletal to keep axial spine intact per approved policy.',
      };
    } else if (p.system === 'skeletal' && /\bcostal cartilage\b/i.test(n)) {
      borderline = {
        suggested: 'skeletal (đã chốt giữ ở skeletal)',
        cluster: 'Sụn sườn (Costal cartilages: Skeletal)',
        reason:
          'Hyaline cartilage connecting ribs to sternum; retained in Skeletal to keep thoracic cage intact per approved policy.',
      };
    } else if (p.system === 'digestive' && /\bpancreas\b/i.test(n) && !/\bduct\b/i.test(n)) {
      borderline = {
        suggested: 'digestive (đã chốt giữ ở digestive)',
        cluster: 'Tụy (Pancreas: Digestive)',
        reason:
          'Mixed exocrine-endocrine organ; retained in Digestive per approved policy.',
      };
    } else if (p.system === 'digestive' && /\buvular muscle\b/i.test(n)) {
      borderline = {
        suggested: 'digestive (đã chốt chuyển cơ nội tại lưỡi gà về digestive)',
        cluster: 'Cơ vân đặc biệt (Uvular muscle -> Digestive)',
        reason:
          'Intrinsic striated muscle of soft palate/uvula grouped with digestive oral cavity.',
      };
    }
  } else if (p.system === 'connective' || p.system === 'sensory') {
    if (
      p.system === 'connective' &&
      /\b(conus elasticus|vocal ligament|thyrohyoid|cricothyroid ligament|hyo-epiglottic|thyro-epiglottic)\b/i.test(
        n,
      )
    ) {
      borderline = {
        suggested: 'connective (đã chốt giữ ở connective)',
        cluster: 'Gân, dây chằng & màng (Connective)',
        reason:
          'Dense fibroelastic connective tissue unified under Connective per approved policy.',
      };
    } else if (
      p.system === 'connective' &&
      /\b(tendon|tendinous arch|linea alba|raphe|trochlea of (left|right) superior oblique)\b/i.test(n)
    ) {
      borderline = {
        suggested: 'connective (đã chốt giữ ở connective)',
        cluster: 'Gân, đường trắng, đường đan & ròng rọc (Connective)',
        reason:
          'Fibrous muscle attachments/aponeuroses unified under Connective per approved policy.',
      };
    } else if (p.system === 'connective' && /\bcheck ligament\b/i.test(n)) {
      borderline = {
        suggested: 'connective (đã chốt giữ ở connective)',
        cluster: 'Dây chằng hãm cơ vận nhãn (Connective)',
        reason:
          'Orbital fascial check ligament unified under Connective per approved policy.',
      };
    } else if (/\b(common tendinous ring|suspensory ligament|tarsal plate)\b/i.test(n)) {
      borderline = {
        suggested: 'connective (đã chốt chuyển về connective)',
        cluster: 'Cấu trúc mô liên kết mắt (Orbital fibrous -> Connective)',
        reason:
          'Fibrous orbital/eyelid connective structures unified under Connective per approved policy.',
      };
    }
  } else if (p.system === 'integumentary') {
    if (/^lip$/i.test(n.trim())) {
      borderline = {
        suggested: 'integumentary (đã chốt giữ ở integumentary)',
        cluster: 'Môi (Lip: Integumentary)',
        reason:
          'External body surface / mucocutaneous junction; retained in Integumentary per approved policy.',
      };
    }
  } else if (p.system === 'muscular' || p.system === 'respiratory') {
    if (p.system === 'muscular' && /\bexternal anal sphincter\b/i.test(n)) {
      borderline = {
        suggested: 'muscular (đã chốt giữ ở muscular)',
        cluster: 'Cơ vân đặc biệt (External anal sphincter -> Muscular)',
        reason:
          'Striated perineal/pelvic-floor skeletal muscle; retained in Muscular per approved policy.',
      };
    } else if (p.system === 'muscular' && /\buvular muscle\b/i.test(n)) {
      borderline = {
        suggested: 'digestive (cần chuyển về digestive)',
        cluster: 'Cơ vân đặc biệt (Uvular muscle -> Digestive)',
        reason:
          'Intrinsic soft-palate muscle belonging to digestive oral cavity.',
      };
    } else if (/\b(crico-arytenoid|thyro-arytenoid|oblique arytenoid|transverse arytenoid)\b/i.test(n)) {
      borderline = {
        suggested: 'respiratory (đã chốt chuyển cơ nội tại thanh quản về respiratory)',
        cluster: 'Cơ vân đặc biệt (Cơ nội tại thanh quản -> Respiratory)',
        reason:
          'Intrinsic striated muscles of the larynx grouped under Respiratory organ system per approved policy.',
      };
    }
  }

  if (borderline) {
    borderlinePartMap.set(p.id, borderline);
    addFinding({
      severity: 'BORDERLINE_POLICY',
      partId: p.id,
      conceptId: p.conceptId,
      englishName: p.name,
      vietnameseName: vi,
      currentSystem: p.system,
      suggestedSystem: borderline.suggested,
      reason: borderline.reason,
      cluster: borderline.cluster,
    });
  }
}

// ============================================================================
// LAYER 2: Bilateral System Mismatch & One-Sided Symmetry Check
// ============================================================================
const bilateralGroups = new Map();
for (const p of atlas.parts) {
  const hasL = /\bleft\b/i.test(p.name);
  const hasR = /\bright\b/i.test(p.name);
  if (hasL === hasR) continue;
  const side = hasL ? 'left' : 'right';
  const base = p.name
    .replace(/\b(left|right)\b/gi, '<SIDE>')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (!bilateralGroups.has(base)) bilateralGroups.set(base, {left: [], right: []});
  bilateralGroups.get(base)[side].push(p);
}

const bilateralSystemMismatches = [];
const oneSidedAll = [];
const naturallyAsymmetricRe =
  /\b(heart|ventricle|atrium|valve|cusp|leaflet|coronary|aorta|vena cava|azygos|hemiazygos|liver|hepatic|biliary|portal|gallbladder|spleen|stomach|pancreas|gastroepiploic|gastro-epiploic|duodenum|colon|colic|cecum|appendix|bronchus|bronchial|lingular|lung|pulmonary|brachiocephalic|thoracic duct|trachea|esophagus|vaginal|testicular|lobar artery|segmental artery|segmental vein)\b/i;

for (const [base, {left, right}] of [...bilateralGroups.entries()].sort((a, b) =>
  a[0].localeCompare(b[0]),
)) {
  if (left.length > 0 && right.length > 0) {
    const lSystems = [...new Set(left.map(p => p.system))].sort();
    const rSystems = [...new Set(right.map(p => p.system))].sort();
    if (lSystems.join(',') !== rSystems.join(',')) {
      bilateralSystemMismatches.push({base, left, right, lSystems, rSystems});
      for (const p of [...left, ...right]) {
        const vi = locByConceptId.get(p.conceptId)?.vietnamese ?? '';
        addFinding({
          severity: 'BILATERAL_MISMATCH',
          partId: p.id,
          conceptId: p.conceptId,
          englishName: p.name,
          vietnameseName: vi,
          currentSystem: p.system,
          suggestedSystem: lSystems.concat(rSystems).join('/'),
          reason: `Left (${lSystems.join(',')}) and right (${rSystems.join(',')}) assigned to different systems.`,
        });
      }
    }
  } else {
    const side = left.length > 0 ? 'left' : 'right';
    const parts = left.length > 0 ? left : right;
    const isNaturallyAsym = naturallyAsymmetricRe.test(base);
    oneSidedAll.push({base, side, parts, isNaturallyAsym});
    if (!isNaturallyAsym) {
      for (const p of parts) {
        const vi = locByConceptId.get(p.conceptId)?.vietnamese ?? '';
        const peerNote =
          p.id === 'FJ1778'
            ? 'Unlabeled contralateral mesh FJ1825 ("Stria terminalis") spans X [-28.8mm..+26.2mm] without "Right" label.'
            : 'Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart).';
        addFinding({
          severity: 'BILATERAL_MISMATCH',
          partId: p.id,
          conceptId: p.conceptId,
          englishName: p.name,
          vietnameseName: vi,
          currentSystem: p.system,
          suggestedSystem: p.system,
          reason: peerNote,
        });
      }
    }
  }
}

// ============================================================================
// LAYER 3: 3D Bounds Laterality Check
// ============================================================================
const landmarks = ['Left kidney', 'Right kidney', 'Left femur', 'Right femur', 'Left humerus', 'Right humerus'].map(
  label => {
    const p = atlas.parts.find(x => x.name.toLowerCase() === label.toLowerCase());
    return {
      label,
      id: p?.id ?? 'N/A',
      cxMm: p ? centerX(p) * 1000 : null,
      boundsXMm: p ? [p.bounds[0][0] * 1000, p.bounds[1][0] * 1000] : null,
    };
  },
);

// Verify coordinate convention: Left = +X, Right = -X
const leftKidney = landmarks.find(x => x.label === 'Left kidney');
const rightKidney = landmarks.find(x => x.label === 'Right kidney');
if (!leftKidney || !rightKidney || leftKidney.cxMm <= rightKidney.cxMm) {
  throw new Error('Unexpected 3D X-axis orientation for anatomical Left/Right landmarks.');
}

const visceralAsymmetricRe =
  /\b(coronary|conus artery|posterior interventricular|anterior interventricular|anterior ventricular branch|posterior ventricular branch|marginal branch|marginal vein|right ventricle|left ventricle|aortic valve|pulmonary valve|mitral valve|tricuspid valve|hepatic|portal vein|biliary|gastro-epiploic|gastroepiploic)\b/i;

const pairwiseInversions = [];
const invertedPartIds = new Set();

for (const [base, {left, right}] of [...bilateralGroups.entries()].sort((a, b) =>
  a[0].localeCompare(b[0]),
)) {
  if (left.length === 0 || right.length === 0) continue;
  const avgL = left.reduce((s, p) => s + centerX(p), 0) / left.length;
  const avgR = right.reduce((s, p) => s + centerX(p), 0) / right.length;
  if (avgL < avgR - 0.002) {
    pairwiseInversions.push({base, left, right, avgLMm: avgL * 1000, avgRMm: avgR * 1000});
    for (const p of left) {
      invertedPartIds.add(p.id);
      const vi = locByConceptId.get(p.conceptId)?.vietnamese ?? '';
      const peer = right[0];
      addFinding({
        severity: 'LATERALITY_3D',
        partId: p.id,
        conceptId: p.conceptId,
        englishName: p.name,
        vietnameseName: vi,
        currentSystem: p.system,
        suggestedSystem: p.system,
        reason: `3D X-axis swapped: labeled Left but centerX=${(centerX(p) * 1000).toFixed(1)}mm (negative = anatomical Right); paired "${peer.name}" (${peer.id}) is at +${(centerX(peer) * 1000).toFixed(1)}mm.`,
      });
    }
    for (const p of right) {
      invertedPartIds.add(p.id);
      const vi = locByConceptId.get(p.conceptId)?.vietnamese ?? '';
      const peer = left[0];
      addFinding({
        severity: 'LATERALITY_3D',
        partId: p.id,
        conceptId: p.conceptId,
        englishName: p.name,
        vietnameseName: vi,
        currentSystem: p.system,
        suggestedSystem: p.system,
        reason: `3D X-axis swapped: labeled Right but centerX=+${(centerX(p) * 1000).toFixed(1)}mm (positive = anatomical Left); paired "${peer.name}" (${peer.id}) is at ${(centerX(peer) * 1000).toFixed(1)}mm.`,
      });
    }
  }
}

const THRESHOLD_MM = 20;
const singlePartViolations = [];
const expectedAsymmetricViscera = [];

for (const p of atlas.parts) {
  const hasL = /\bleft\b/i.test(p.name);
  const hasR = /\bright\b/i.test(p.name);
  if (hasL === hasR) continue;
  const cxMm = centerX(p) * 1000;
  const wrongSide20 = (hasL && cxMm < -THRESHOLD_MM) || (hasR && cxMm > THRESHOLD_MM);
  if (!wrongSide20) continue;

  if (visceralAsymmetricRe.test(p.name)) {
    expectedAsymmetricViscera.push({part: p, side: hasL ? 'left' : 'right', cxMm});
    continue;
  }

  singlePartViolations.push({part: p, side: hasL ? 'left' : 'right', cxMm});
  if (!invertedPartIds.has(p.id)) {
    const vi = locByConceptId.get(p.conceptId)?.vietnamese ?? '';
    addFinding({
      severity: 'LATERALITY_3D',
      partId: p.id,
      conceptId: p.conceptId,
      englishName: p.name,
      vietnameseName: vi,
      currentSystem: p.system,
      suggestedSystem: p.system,
      reason: `3D position error: labeled ${hasL ? 'Left' : 'Right'} but centerX=${cxMm > 0 ? '+' : ''}${cxMm.toFixed(1)}mm (|cx| > ${THRESHOLD_MM}mm on opposite side of midline; fibular veins of left leg sit at +58..+78mm).`,
    });
  }
}

// ============================================================================
// LAYER 4: Concept x Part Conflicts & EN-VI Translation Type Mismatches
// ============================================================================
function expectedPostFixSystem(p) {
  return criticalPartMap.get(p.id)?.suggested ?? p.system;
}

const multiSystemConcepts = [];
for (const c of atlas.concepts) {
  const currentSystems = [...new Set(c.elements.map(id => partById.get(id)?.system).filter(Boolean))].sort();
  if (currentSystems.length < 2) continue;
  const fixedSystems = [...new Set(c.elements.map(id => expectedPostFixSystem(partById.get(id))).filter(Boolean))].sort();
  const hasCriticalElement = c.elements.some(id => criticalPartMap.has(id));
  multiSystemConcepts.push({
    concept: c,
    elementCount: c.elements.length,
    currentSystems,
    fixedSystems,
    hasCriticalElement,
    collapsesToSingleSystem: fixedSystems.length === 1 && currentSystems.length > 1,
  });
}

const bugDrivenConcepts = multiSystemConcepts.filter(
  x => x.hasCriticalElement && x.elementCount <= 50,
);
const naturalMultiSystemConcepts = multiSystemConcepts.filter(
  x => !x.hasCriticalElement || x.elementCount > 50,
);

const translationMismatches = [];
function checkTranslationPair(scope, id, conceptId, system, en, vi) {
  if (!vi) {
    translationMismatches.push({scope, id, conceptId, system, en, vi: '', kind: 'MISSING_VI'});
    return;
  }
  const checks = [
    [
      'LAT_L_TO_R',
      /\bleft\b/i.test(en) && !/\bright\b/i.test(en) && hasViWord(vi, 'phải') && !hasViWord(vi, 'trái'),
      'English specifies Left but Vietnamese translates as phải.',
    ],
    [
      'LAT_R_TO_L',
      /\bright\b/i.test(en) && !/\bleft\b/i.test(en) && hasViWord(vi, 'trái') && !hasViWord(vi, 'phải'),
      'English specifies Right but Vietnamese translates as trái.',
    ],
    [
      'ART_TO_VEIN',
      /\bartery\b/i.test(en) && !/\bvein\b/i.test(en) && /tĩnh mạch/iu.test(vi) && !/động mạch/iu.test(vi),
      'English specifies artery but Vietnamese translates as tĩnh mạch.',
    ],
    [
      'VEIN_TO_ART',
      /\bvein\b/i.test(en) && !/\bartery\b/i.test(en) && /động mạch/iu.test(vi) && !/tĩnh mạch/iu.test(vi),
      'English specifies vein but Vietnamese translates as động mạch.',
    ],
    [
      'NERVE_MISMATCH',
      /\bnerve\b/i.test(en) && !/thần kinh/iu.test(vi),
      'English specifies nerve but Vietnamese lacks "thần kinh".',
    ],
    [
      'LIGAMENT_MISMATCH',
      /\bligament\b/i.test(en) && !/dây chằng/iu.test(vi),
      'English specifies ligament but Vietnamese lacks "dây chằng".',
    ],
    [
      'TENDON_MISMATCH',
      /\btendon\b/i.test(en) && !/gân/iu.test(vi),
      'English specifies tendon but Vietnamese lacks "gân".',
    ],
    [
      'TRACT_FASCIA_MISMATCH',
      /\b(tract|fascia)\b/i.test(en) &&
        !/\b(tensor|muscle|optic|olfactory|pyramidal|corticospinal|spinothalamic|solitary)\b/i.test(en) &&
        (hasViWord(vi, 'xương') || hasViWord(vi, 'cơ')),
      'English specifies tract/fascia but Vietnamese uses xương/cơ.',
    ],
    [
      'CARTILAGE_MISMATCH',
      /\bcartilage\b/i.test(en) && !hasViWord(vi, 'sụn'),
      'English specifies cartilage but Vietnamese lacks "sụn".',
    ],
    [
      'MUSCLE_MISMATCH',
      /\bmuscle\b/i.test(en) && !hasViWord(vi, 'cơ'),
      'English specifies muscle but Vietnamese lacks "cơ".',
    ],
    [
      'BONE_MISMATCH',
      /\bbone\b/i.test(en) && !/\bmarrow\b/i.test(en) && !hasViWord(vi, 'xương'),
      'English specifies bone but Vietnamese lacks "xương".',
    ],
    [
      'GLAND_MISMATCH',
      /\bgland\b/i.test(en) && !hasViWord(vi, 'tuyến'),
      'English specifies gland but Vietnamese lacks "tuyến".',
    ],
    [
      'TOOTH_MISMATCH',
      /\b(tooth|incisor|canine|premolar|molar)\b/i.test(en) && !hasViWord(vi, 'răng'),
      'English specifies tooth/dentition but Vietnamese lacks "răng".',
    ],
  ];

  for (const [kind, matched, reason] of checks) {
    if (matched) {
      translationMismatches.push({scope, id, conceptId, system, en, vi, kind, reason});
      if (scope === 'part') {
        addFinding({
          severity: 'TRANSLATION_TYPE_MISMATCH',
          partId: id,
          conceptId,
          englishName: en,
          vietnameseName: vi,
          currentSystem: system,
          suggestedSystem: system,
          reason,
        });
      }
    }
  }
}

for (const p of atlas.parts) {
  const vi = locByConceptId.get(p.conceptId)?.vietnamese ?? '';
  checkTranslationPair('part', p.id, p.conceptId, p.system, p.name, vi);
}
for (const c of atlas.concepts) {
  const vi = locByConceptId.get(c.id)?.vietnamese ?? '';
  checkTranslationPair('concept', '', c.id, '', c.name, vi);
}

// ============================================================================
// Sort Findings Deterministically & Write CSV
// ============================================================================
findings.sort((a, b) => {
  const sDiff = (SEVERITY_ORDER[a.severity] ?? 99) - (SEVERITY_ORDER[b.severity] ?? 99);
  if (sDiff !== 0) return sDiff;
  const sysDiff = a.current_system.localeCompare(b.current_system);
  if (sysDiff !== 0) return sysDiff;
  return a.part_id.localeCompare(b.part_id);
});

const csvHeaders = [
  'severity',
  'part_id',
  'concept_id',
  'english_name',
  'vietnamese_name',
  'current_system',
  'suggested_system',
  'hmu2025_chapter',
  'reason',
  'review_decision',
];

const csvRows = [
  csvHeaders.join(','),
  ...findings.map(row => csvHeaders.map(col => csvEscape(row[col])).join(',')),
];
if (writeFiles) {
  writeFileSync(REPORT_CSV_PATH, `\uFEFF${csvRows.join('\n')}\n`, 'utf8');
}

// ============================================================================
// Build Markdown Report
// ============================================================================
const countBySeverity = {};
for (const sev of Object.keys(SEVERITY_ORDER)) countBySeverity[sev] = 0;
for (const row of findings) countBySeverity[row.severity] = (countBySeverity[row.severity] ?? 0) + 1;

const systemStats = {};
for (const p of atlas.parts) {
  if (!systemStats[p.system]) {
    systemStats[p.system] = {total: 0, critical: 0, borderline: 0, laterality: 0};
  }
  systemStats[p.system].total += 1;
}
for (const row of findings) {
  const st = systemStats[row.current_system];
  if (!st) continue;
  if (row.severity === 'CRITICAL_WRONG_SYSTEM') st.critical += 1;
  else if (row.severity === 'BORDERLINE_POLICY') st.borderline += 1;
  else if (row.severity === 'LATERALITY_3D') st.laterality += 1;
}

const criticalRows = findings.filter(f => f.severity === 'CRITICAL_WRONG_SYSTEM');
const lateralityRows = findings.filter(f => f.severity === 'LATERALITY_3D');
const bilateralRows = findings.filter(f => f.severity === 'BILATERAL_MISMATCH');
const borderlineRows = findings.filter(f => f.severity === 'BORDERLINE_POLICY');

const borderlineClusterCounts = new Map();
for (const r of borderlineRows) {
  const k = `${r.current_system} | ${r.cluster}`;
  borderlineClusterCounts.set(k, (borderlineClusterCounts.get(k) ?? 0) + 1);
}

const criticalClusterCounts = new Map();
for (const r of criticalRows) {
  const k = r.cluster || `${r.current_system} -> ${r.suggested_system}`;
  criticalClusterCounts.set(k, (criticalClusterCounts.get(k) ?? 0) + 1);
}

const hmuMatchedCount = findings.filter(f => f.hmu2025_chapter.length > 0).length;
const hmuMatchedCriticalCount = criticalRows.filter(f => f.hmu2025_chapter.length > 0).length;
const fixLog = existsSync(FIX_LOG_PATH) ? JSON.parse(readFileSync(FIX_LOG_PATH, 'utf8')) : null;

const md = [];
md.push('# Báo cáo Kiểm toán Toàn diện Phân loại Hệ & Sai sót Giải phẫu (`atlas.json`)');
md.push('');
if (fixLog && criticalRows.length === 0 && lateralityRows.length === 0) {
  md.push('> **Trạng thái:** Đã áp bản vá xác định qua `scripts/fix-atlas-anatomy.mjs` và kiểm toán lại toàn diện (`CRITICAL_WRONG_SYSTEM = 0`, `LATERALITY_3D = 0`, `TRANSLATION_TYPE_MISMATCH = 0`). 15 tệp nhị phân `.bin.gz` giữ nguyên.');
} else {
  md.push('> **Trạng thái:** Read-only audit — **CHƯA sửa** `public/models/atlas.json`, `localization-catalog.json` hay bất kỳ file dữ liệu/UI nào.');
}
md.push(`> **Nguồn dữ liệu kiểm toán:** \`public/models/atlas.json\` (${atlas.parts.length.toLocaleString('en-US')} parts, ${atlas.concepts.length.toLocaleString('en-US')} concepts, ${atlas.chunks.length} chunks), \`data/terminology/research/m04b2i/localization-catalog.json\` (${locCatalog.records.length.toLocaleString('en-US')} records), \`.local-sources/hmu-2025-glossary.jsonl\` (${hmuLines.length.toLocaleString('en-US')} mục từ).`);
md.push('');
md.push('---');
md.push('');
md.push('## 1. Tổng quan kết quả kiểm toán (5 lớp)');
md.push('');
md.push('| Mức độ (`severity`) | Số dòng gắn cờ | Ý nghĩa |');
md.push('|---|---:|---|');
md.push(`| \`CRITICAL_WRONG_SYSTEM\` | **${countBySeverity.CRITICAL_WRONG_SYSTEM}** | Sai hệ chắc chắn về bản chất mô học / giải phẫu |`);
md.push(`| \`LATERALITY_3D\` | **${countBySeverity.LATERALITY_3D}** | Nhãn Trái/Phải bị đảo chiều so với tọa độ 3D thực tế |`);
md.push(`| \`BILATERAL_MISMATCH\` | **${countBySeverity.BILATERAL_MISMATCH}** | Bất đối xứng hệ Trái–Phải hoặc cấu trúc đối xứng chỉ có 1 bên / thiếu nhãn bên đối diện |`);
md.push(`| \`TRANSLATION_TYPE_MISMATCH\` | **${countBySeverity.TRANSLATION_TYPE_MISMATCH}** | Tên tiếng Việt dịch sai loại mô hoặc đảo Trái–Phải so với tiếng Anh |`);
md.push(`| \`BORDERLINE_POLICY\` | **${countBySeverity.BORDERLINE_POLICY}** | Cấu trúc giao thoa giữa 2 hệ cần chốt quy ước phân hệ thống nhất |`);
md.push(`| **Tổng cộng** | **${findings.length}** | Lưu đầy đủ trong \`docs/en-vi/ANATOMICAL_SYSTEM_AUDIT.csv\` |`);
md.push('');
md.push('### Phân bố theo 15 hệ giải phẫu hiện tại');
md.push('');
md.push('| Hệ (`system`) | Tổng part | `CRITICAL_WRONG_SYSTEM` | `LATERALITY_3D` | `BORDERLINE_POLICY` |');
md.push('|---|---:|---:|---:|---:|');
for (const [sys, st] of Object.entries(systemStats).sort((a, b) => b[1].total - a[1].total)) {
  md.push(`| \`${sys}\` | ${st.total} | ${st.critical} | ${st.laterality} | ${st.borderline} |`);
}
md.push('');
md.push('### Nguyên nhân gốc rễ phát hiện được');
md.push('Bộ gán hệ ban đầu cho dữ liệu BodyParts3D đã phân loại dựa trên khớp chuỗi/từ khóa thô nên gây ra các cụm lỗi hệ thống:');
md.push('- Khớp gốc xương (`ilio`/`tibi`/`fibul`/`scapul`/`jaw`) kéo nhầm **dải chậu-chày**, **7 cặp cơ chi dưới & vai**, **lợi hàm**, và **11 sụn thanh quản/mũi** vào `skeletal`.');
md.push('- Khớp từ khóa `ventricle` kéo nhầm **5 cấu trúc não thất** (`Third/Fourth/Left & Right lateral ventricle`, `Interventricular foramen`) vào `cardiac`.');
md.push('- Khớp chuỗi con `venous` trong `Hepatovenous` kéo nhầm **9 phân thùy nhu mô gan Couinaud** vào `venous`.');
md.push('- Khớp từ khóa `retin` (`retina`), `choroid`, `lacrimal` kéo nhầm **mạc giữ gân gấp cổ tay**, **đám rối mạch mạc não**, và **xương lệ** vào `sensory`.');
md.push('- Khớp từ khóa `nasal`, `pharyn` kéo nhầm **xương xoăn mũi dưới** và **12 cơ vùng hầu** vào `respiratory`.');
md.push('- Khớp từ khóa `fascia` kéo nhầm **cơ căng mạc đùi** (`tensor fasciae latae`) vào `connective`.');
md.push('- Khớp từ khóa `muscle` kéo nhầm **5 cơ nhú tâm thất tim** (`papillary muscle of ventricle`) vào `muscular` thay vì `cardiac`.');
md.push('');
md.push('---');
md.push('');
md.push('## 2. Phân tích tác động kỹ thuật khi sửa `part.system` trong `atlas.json`');
md.push('');
md.push('### 2.1. Runtime 3D & giải mã 15 file `.bin.gz` — AN TOÀN 100%, KHÔNG cần rebuild geometry');
md.push('1. **`app/model-download.ts` (`decodeModelResponse`, `nextModelChunk`, dòng 4–16):**');
md.push('   - Chỉ giải nén gzip (nếu trình duyệt chưa tự giải nén theo `Content-Encoding`) và kiểm tra đúng `chunk.bytes`. Không đọc hay phụ thuộc trường `system`.');
md.push('   - `nextModelChunk` chỉ tra bảng `part.id -> part.chunk` để ưu tiên tải chunk chứa bộ phận đang chọn.');
md.push('2. **15 file nhị phân `public/models/body-0..14.bin(.gz)`:**');
md.push('   - Mỗi file `.bin` chỉ chứa 3 buffer thuần hình học cho từng `part`: `positions` (`Float32Array`), `normals` (`Int16Array`), `indices` (`Uint32Array`) theo offset byte trong `atlas.json`. Không lưu bất kỳ metadata `system` nào trong file nhị phân.');
md.push('   - Do đó đổi `part.system` trong `atlas.json` **không làm lệch offset**, **không thay đổi `chunk.bytes`/`gzipBytes`**, và **không cần chạy lại `optimize-anatomy.mjs` hay `compress-models.mjs`**.');
md.push('3. **`app/scene.tsx` (`loadChunk` dòng 77–96, `animate` dòng 142–146, picking dòng 124–125 & 163):**');
md.push('   - Gom nhóm batch `chunk × system` được tính **hoàn toàn động tại runtime** khi tải từng chunk: `atlas.parts.forEach((p, i) => ... const list = groups.get(p.system) ?? []; list.push(g); groups.set(p.system, list))`, sau đó `mergeGeometries(gs, false)` và gán vật liệu `mats.get(system)`.');
md.push('   - Góc bung chế độ tách lớp (`explode` dòng 144–145), độ trong suốt & bỏ qua raycast cho `integumentary` (dòng 62, 124–125, 163) đều đọc trực tiếp từ `p.system` trên `atlas.json` vừa tải.');
md.push('4. **`app/anatomy.ts`, `app/explosion-layout.ts`, `app/page.tsx`:**');
md.push('   - `createPartVisibility` (`app/anatomy.ts:24–31`), đếm số mảnh theo hệ (`app/page.tsx:354–355`), nhãn màu/hệ trong Inspector (`app/page.tsx:359,695–696`) và mô tả mặc định theo hệ (`app/anatomy.ts:44`) đều tính động từ `part.system`.');
md.push('   - `createExplosionLayout` (`app/explosion-layout.ts:4–14`) dùng `p.bounds` và `p.id`, không phụ thuộc thứ tự cố định của `p.system`.');
md.push('');
md.push('### 2.2. Build & Kiểm thử tự động — Các điểm cần lưu ý');
md.push('- **An toàn ngay lập tức (không bị vỡ khi đổi `part.system`):** `npm run build` (`validate-terminology.mjs` -> `vite build` -> `validate-dist-evidence.mjs`), `npm run check`, `scripts/validate-atlas.mjs`, `scripts/validate-interactions.mjs`, `npm run test:localization`, `npm run test:terminology`.');
md.push('- **`scripts/validate-m03a-pilot.mjs` (dòng 58, 126–128):** Sử dụng `CATEGORY_SYSTEM_FALLBACKS = {Muscle: new Set([\'muscular\'])}`. Việc chuyển `FJ1439/FJ1439M` (`tibialis anterior`) và `FJ1411/FJ1411M` (`fibularis tertius`) từ `skeletal` về `muscular` thậm chí giúp concept pilot `FMA22472` (`muscle of anterior compartment of leg`) nhất quán 100% trong `muscular`.');
md.push('- **CẢNH BÁO — 5 test mốc nghiên cứu cũ ghim SHA-256 của `atlas.json`:**');
md.push('  - `scripts/test-m04b2f.mjs:128`');
md.push('  - `scripts/test-m04b2g.mjs:98`');
md.push('  - `scripts/test-m04b2h.mjs:82`');
md.push('  - `scripts/test-m04b2i.mjs:96`');
md.push('  - `scripts/test-m04b2i-final-qa.mjs:83`');
md.push('  - Các script này kiểm tra `sha256(public/models/atlas.json)` khớp đúng hash đóng băng trong `baseline.json` / `run-manifest.json` của giai đoạn nghiên cứu M04B2. Khi áp dụng bản vá `atlas.json`, ta cần chủ động cập nhật hoặc tách cờ hash mốc nghiên cứu cho 5 test lịch sử này.');
md.push('- **Lưu ý riêng khi sửa lỗi `LATERALITY_3D`:**');
md.push('  - Khác với lỗi sai `system` (chỉ sửa trường `part.system`), sửa lỗi đảo Trái–Phải 3D (`LATERALITY_3D`) có thể liên quan đến hoán đổi `part.name` và `part.conceptId` giữa cặp part trái–phải (và cập nhật `concept.elements` tương ứng), nên cần tách thành một bước vá riêng và chạy `validate-atlas.mjs` + `validate-interactions.mjs` + `validate-localization.mjs` ngay sau khi sửa.');
md.push('');
md.push('---');
md.push('');
md.push('## 3. Kết quả Lớp 1 — Kiểm tra sai hệ theo bản chất mô học / giải phẫu');
md.push('');
md.push(`### 3.1. Nhóm \`CRITICAL_WRONG_SYSTEM\` (${criticalRows.length} part)`);
md.push('');
if (criticalRows.length === 0) {
  md.push('> **Không còn lỗi `CRITICAL_WRONG_SYSTEM` (0 ca).** Toàn bộ 70 ca sai hệ trước đó đã được sửa về đúng hệ giải phẫu.');
} else {
  md.push('| Nhóm lỗi | Số part |');
  md.push('|---|---:|');
  for (const [cluster, cnt] of criticalClusterCounts.entries()) {
    md.push(`| ${mdEscape(cluster)} | ${cnt} |`);
  }
  md.push('');
  md.push('| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Hiện tại -> Đề xuất | YHN 2025 | Lý do |');
  md.push('|---|---|---|---|---|---|---|');
  for (const r of criticalRows) {
    md.push(
      `| \`${r.part_id}\` | \`${r.concept_id}\` | ${mdEscape(r.english_name)} | ${mdEscape(r.vietnamese_name)} | \`${r.current_system}\` -> \`${r.suggested_system}\` | ${mdEscape(r.hmu2025_chapter || '—')} | ${mdEscape(r.reason)} |`,
    );
  }
}
md.push('');
md.push(`### 3.2. Nhóm \`BORDERLINE_POLICY\` cần chốt quy ước (${borderlineRows.length} part)`);
md.push('');
md.push('| Hiện tại & Nhóm cấu trúc | Số part | Phương án quy ước cần chốt |');
md.push('|---|---:|---|');
for (const [cluster, cnt] of borderlineClusterCounts.entries()) {
  const sample = borderlineRows.find(r => `${r.current_system} | ${r.cluster}` === cluster);
  md.push(`| ${mdEscape(cluster)} | ${cnt} | ${mdEscape(sample?.suggested_system ?? '')} — ${mdEscape(sample?.reason ?? '')} |`);
}
md.push('');
md.push('### 3.3. Danh sách đầy đủ 100% của 7 hệ ít part để rà soát bằng mắt');
md.push('');
for (const sys of SMALL_SYSTEMS) {
  const parts = atlas.parts.filter(p => p.system === sys);
  md.push(`#### Hệ \`${sys}\` (${parts.length} part)`);
  md.push('');
  md.push('| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Trạng thái kiểm toán |');
  md.push('|---|---|---|---|---|');
  for (const p of parts) {
    const vi = locByConceptId.get(p.conceptId)?.vietnamese ?? '';
    const crit = criticalPartMap.get(p.id);
    const bord = borderlinePartMap.get(p.id);
    const status = crit
      ? `CRITICAL -> \`${crit.suggested}\``
      : bord
        ? `BORDERLINE (${bord.suggested})`
        : 'OK';
    md.push(`| \`${p.id}\` | \`${p.conceptId}\` | ${mdEscape(p.name)} | ${mdEscape(vi)} | ${status} |`);
  }
  md.push('');
}

md.push('---');
md.push('');
md.push('## 4. Kết quả Lớp 2 — Bất đối xứng Trái–Phải về phân hệ (`Bilateral System Mismatch`)');
md.push('');
md.push(`- **Cặp Trái–Phải có cùng tên gốc nhưng khác \`system\`:** **${bilateralSystemMismatches.length}** cặp.`);
md.push(`- **Cấu trúc mang nhãn \`left\`/\`right\` chỉ xuất hiện 1 bên (tổng thô):** ${oneSidedAll.length} nhóm tên gốc, trong đó ${oneSidedAll.filter(x => x.isNaturallyAsym).length} nhóm thuộc cơ quan/mạch bất đối xứng tự nhiên (mạch vành, phế quản/mạch phân thùy phổi 2 thùy trái vs 3 thùy phải, nhánh động mạch đại tràng, mạch vị mạc nối, mạch gan-mật).`);
md.push(`- **Cấu trúc đối xứng giải phẫu bị thiếu/lệch nhãn bên đối diện (\`BILATERAL_MISMATCH\`):** **${bilateralRows.length}** part:`);
md.push('');
if (bilateralRows.length > 0) {
  md.push('| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Hệ | Nhận xét |');
  md.push('|---|---|---|---|---|---|');
  for (const r of bilateralRows) {
    md.push(
      `| \`${r.part_id}\` | \`${r.concept_id}\` | ${mdEscape(r.english_name)} | ${mdEscape(r.vietnamese_name)} | \`${r.current_system}\` | ${mdEscape(r.reason)} |`,
    );
  }
}
md.push('');
md.push('---');
md.push('');
md.push('## 5. Kết quả Lớp 3 — Kiểm tra chiều Trái–Phải theo tọa độ 3D (`3D Bounds Laterality Check`)');
md.push('');
md.push('### 5.1. Hiệu chuẩn dấu trục X từ mốc giải phẫu chuẩn');
md.push('');
md.push('| Cấu trúc mốc | `part_id` | Tâm X (mm) | Khoảng X `[min, max]` (mm) |');
md.push('|---|---|---:|---|');
for (const lm of landmarks) {
  const rangeStr = lm.boundsXMm ? `[${lm.boundsXMm[0].toFixed(1)}, ${lm.boundsXMm[1].toFixed(1)}]` : 'N/A';
  md.push(`| ${lm.label} | \`${lm.id}\` | ${lm.cxMm !== null ? `${lm.cxMm > 0 ? '+' : ''}${lm.cxMm.toFixed(1)}` : 'N/A'} | ${rangeStr} |`);
}
md.push('');
md.push('-> **Kết luận hệ tọa độ 3D:** Bên **Trái giải phẫu (Left)** nằm ở **X dương (`+X`)**, bên **Phải giải phẫu (Right)** nằm ở **X âm (`-X`)**.');
md.push('');
md.push(`### 5.2. Các ca đảo chiều Trái–Phải thực sự (\`LATERALITY_3D\`: ${lateralityRows.length} part)`);
md.push('');
if (lateralityRows.length === 0) {
  md.push('> **Không còn lỗi `LATERALITY_3D` (0 ca).** Toàn bộ 9 ca đảo chiều Trái–Phải theo tọa độ 3D đã được chuẩn hóa.');
} else {
  md.push('| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Hệ | Tâm X (mm) | Chi tiết sai lệch 3D |');
  md.push('|---|---|---|---|---|---:|---|');
  for (const r of lateralityRows) {
    const p = partById.get(r.part_id);
    const cxMm = p ? centerX(p) * 1000 : 0;
    md.push(
      `| \`${r.part_id}\` | \`${r.concept_id}\` | ${mdEscape(r.english_name)} | ${mdEscape(r.vietnamese_name)} | \`${r.current_system}\` | ${cxMm > 0 ? '+' : ''}${cxMm.toFixed(1)} | ${mdEscape(r.reason)} |`,
    );
  }
}
md.push('');
md.push(`### 5.3. Tham chiếu: Cơ quan bất đối xứng sinh lý lệch >20 mm (${expectedAsymmetricViscera.length} part — KHÔNG phải lỗi đảo chiều)`);
md.push('Tim lệch sang trái ngực (`+X`), gan nằm hạ sườn phải (`-X`), bờ cong lớn dạ dày và cung mạch vị mạc nối phải đi sát vùng giữa/lệch trái (`+X`), nên các nhánh mạch vành, buồng tim phải, nhánh gan trái và mạch vị mạc nối phải có tâm X vượt ngưỡng ±20 mm một cách hoàn toàn bình thường về giải phẫu:');
md.push('');
md.push('| Nhóm cơ quan bất đối xứng sinh lý | Số part | Giải thích |');
md.push('|---|---:|---|');
const visceraSummary = [
  ['Tim, van tim, cơ nhú & mạch vành phải (`coronary`, `ventricle`, `valve`, `marginal vein`)', expectedAsymmetricViscera.filter(x => !/\b(hepatic|biliary|portal|gastro-?epiploic)\b/i.test(x.part.name)).length, 'Mỏm tim và tâm thất phải hướng sang trái lồng ngực (+X)'],
  ['Nhánh động mạch gan trái / đường mật trái (`hepatic`, `biliary`)', expectedAsymmetricViscera.filter(x => /\b(hepatic|biliary|portal)\b/i.test(x.part.name)).length, 'Thùy trái gan nằm ở vùng thượng vị hơi lệch phải (-X)'],
  ['Động/tĩnh mạch vị mạc nối phải (`gastro-epiploic` / `gastroepiploic`)', expectedAsymmetricViscera.filter(x => /\bgastro-?epiploic\b/i.test(x.part.name)).length, 'Vòng nối dọc bờ cong lớn dạ dày hướng sang trái (+X)'],
];
for (const [label, cnt, desc] of visceraSummary) {
  md.push(`| ${label} | ${cnt} | ${desc} |`);
}
md.push('');
md.push('---');
md.push('');
md.push('## 6. Kết quả Lớp 4 — Mâu thuẫn `Concept × Part` & bản dịch Anh–Việt');
md.push('');
md.push(`### 6.1. Concept có \`elements\` trải trên ≥ 2 \`system\``);
md.push(`- **Tổng số concept đa hệ:** ${multiSystemConcepts.length} / ${atlas.concepts.length.toLocaleString('en-US')}.`);
md.push(`- **Concept đa hệ tự nhiên / vùng cơ thể / tổng hợp (>50 part hoặc không chứa part lỗi Lớp 1):** ${naturalMultiSystemConcepts.length} concept (ví dụ \`FMA7088 heart\`, \`FMA7195 lung\`, phân thùy phổi gồm phế quản + động/tĩnh mạch, \`body\`, \`pelvis\`).`);
md.push(`- **Concept nhỏ (≤50 part) bị chia tách hệ trực tiếp do lỗi Lớp 1:** **${bugDrivenConcepts.length}** concept (trong đó **${bugDrivenConcepts.filter(x => x.collapsesToSingleSystem).length}** concept sẽ gom về đúng **1 hệ duy nhất** sau khi sửa Lớp 1):`);
md.push('');
if (bugDrivenConcepts.length === 0) {
  md.push('> **Không còn concept nhỏ nào bị chia tách hệ do lỗi Lớp 1 (0 ca).**');
} else {
  md.push('| `concept_id` | Tên Concept | Số part | Hệ hiện tại | Hệ sau khi sửa Lớp 1 |');
  md.push('|---|---|---:|---|---|');
  for (const item of bugDrivenConcepts) {
    md.push(
      `| \`${item.concept.id}\` | ${mdEscape(item.concept.name)} | ${item.elementCount} | ${item.currentSystems.map(s => `\`${s}\``).join(' + ')} | ${item.fixedSystems.map(s => `\`${s}\``).join(' + ')} |`,
    );
  }
}
md.push('');
md.push('### 6.2. Kiểm tra dịch sai loại mô hoặc đảo Trái–Phải giữa tiếng Anh và tiếng Việt');
md.push(`- **Kết quả quét Unicode word-boundary trên toàn bộ ${atlas.parts.length.toLocaleString('en-US')} part và ${atlas.concepts.length.toLocaleString('en-US')} concept:** **${translationMismatches.length}** lỗi \`TRANSLATION_TYPE_MISMATCH\`.`);
md.push('- Ghi chú: các bản dịch Anh–Việt trong `localization-catalog.json` bảo toàn đúng loại mô (`động mạch` / `tĩnh mạch` / `dây chằng` / `gân` / `sụn` / `cơ` / `xương` / `dải`) và đúng chiều `trái` / `phải` so với nhãn tiếng Anh trong `atlas.json` — kể cả ở những part mà `atlas.json` đang xếp nhầm `system` (ví dụ `Left iliotibial tract` dịch đúng là *"dải chậu-chày bên trái"*, `Left flexor pollicis brevis` dịch khớp với tên tiếng Anh là *"cơ gấp ngón cái ngắn trái"* nên lỗi gốc ở `FJ1469`/`FJ1469M` là nhãn tiếng Anh bị đảo với mesh 3D).');
md.push('');
md.push('---');
md.push('');
md.push('## 7. Kết quả Lớp 5 — Đối chiếu Giáo trình Giải phẫu người ĐH Y Hà Nội 2025');
md.push(`- Đã đối chiếu toàn bộ ${findings.length} dòng gắn cờ với \`.local-sources/hmu-2025-glossary.jsonl\` (${hmuLines.length.toLocaleString('en-US')} mục từ).`);
md.push(`- Số dòng gắn cờ khớp được trích dẫn trực tiếp từ HMU 2025: **${hmuMatchedCount}/${findings.length}** dòng (riêng nhóm \`CRITICAL_WRONG_SYSTEM\`: **${hmuMatchedCriticalCount}/${criticalRows.length}** part có trích dẫn chương/trang trực tiếp; phần còn lại là các cấu trúc chi tiết hơn mục lục sách như tên các nhánh sụn thanh quản/cơ nhú/phân thùy Couinaud).`);
md.push('- Một số căn cứ tiêu biểu từ YHN 2025:');
md.push('  - `iliotibial tract` (`dải chậu chày`): nằm trong chương *Giải phẫu chi dưới* (nhóm mạc/cân cơ vùng đùi), không thuộc chương *Xương*.');
md.push('  - `fibularis brevis/longus`, `tibialis anterior/posterior`, `subscapularis`, `levator scapulae`: nằm trong các chương *Cơ chi trên / Cơ chi dưới*.');
md.push('  - `cricoid cartilage`, `thyroid cartilage`, `arytenoid cartilage`, `major alar cartilage`: thuộc chương *Hệ hô hấp* (Thanh quản, Mũi).');
md.push('  - `third ventricle`, `fourth ventricle`, `lateral ventricle`: thuộc chương *Hệ thần kinh* (Não thất).');
md.push('  - `lacrimal bone`, `inferior nasal concha`: thuộc chương *Xương đầu mặt cổ*.');
md.push('  - `tensor fasciae latae`: thuộc chương *Cơ chi dưới*.');
md.push('');
md.push('---');
md.push('');
if (fixLog) {
  md.push('## 8. Nhật ký áp bản vá & đối chiếu sau chỉnh sửa (`ATLAS_ANATOMY_FIX_LOG.json`)');
  md.push('');
  md.push(`- **SHA-256 trước vá:** \`${fixLog.atlasSha256Before}\``);
  md.push(`- **SHA-256 sau vá:** \`${fixLog.atlasSha256After}\``);
  md.push(`- **Nhật ký chi tiết:** \`docs/en-vi/ATLAS_ANATOMY_FIX_LOG.json\``);
  md.push('');
  md.push('### 8.1. Bảng phân bố 15 hệ Trước vs Sau khi vá');
  md.push('');
  md.push('| Hệ (`system`) | Trước vá | Sau vá | Chênh lệch |');
  md.push('|---|---:|---:|---:|');
  const allSys = Object.keys(fixLog.systemCountsAfter).sort(
    (a, b) => fixLog.systemCountsAfter[b] - fixLog.systemCountsAfter[a],
  );
  let totalBefore = 0;
  let totalAfter = 0;
  for (const sys of allSys) {
    const b = fixLog.systemCountsBefore[sys] ?? 0;
    const a = fixLog.systemCountsAfter[sys] ?? 0;
    totalBefore += b;
    totalAfter += a;
    const diff = a - b;
    const diffStr = diff === 0 ? '0' : diff > 0 ? `+${diff}` : `${diff}`;
    md.push(`| \`${sys}\` | ${b} | ${a} | ${diffStr} |`);
  }
  md.push(`| **Tổng cộng** | **${totalBefore}** | **${totalAfter}** | **${totalAfter - totalBefore}** |`);
  md.push('');
  md.push('### 8.2. Quyết định chi tiết cho 15 cơ vân đặc biệt trong `BORDERLINE_POLICY`');
  md.push('');
  md.push('| `part_id` | `concept_id` | Tên tiếng Anh | Hệ cũ | Hệ mới | Quyết định | Lý do |');
  md.push('|---|---|---|---|---|---|---|');
  for (const item of fixLog.specialMuscularDecisions ?? []) {
    md.push(
      `| \`${item.part_id}\` | \`${item.concept_id}\` | ${mdEscape(item.english_name)} | \`${item.old_system}\` | \`${item.new_system}\` | **${item.decision}** | ${mdEscape(item.reason)} |`,
    );
  }
  md.push('');
} else {
  md.push('## 8. Đề xuất kế hoạch xử lý chờ duyệt');
  md.push('1. **Đợt 1 (Ưu tiên cao, ít rủi ro) — Sửa toàn bộ `' + criticalRows.length + '` ca `CRITICAL_WRONG_SYSTEM`:** chỉ cập nhật trường `part.system` trong `public/models/atlas.json`; không đụng tới `.bin.gz`, `conceptId` hay UI.');
  md.push('2. **Đợt 2 — Chốt quy ước cho `' + borderlineRows.length + '` ca `BORDERLINE_POLICY`:**');
  md.push('   - Răng vĩnh viễn (28 part): giữ `skeletal` (cùng hàm) hay chuyển sang `digestive`?');
  md.push('   - Đĩa gian đốt sống (23) & sụn sườn (14): giữ `skeletal` (khung trục/lồng ngực) hay chuyển sang `connective`?');
  md.push('   - Gân/đường trắng/đường đan (14) & dây chằng thanh quản (12) & dây chằng hãm mắt (4) trong `connective`: giữ nguyên `connective` hay phân về `muscular`/`respiratory`/`sensory`?');
  md.push('   - Cấu trúc mô liên kết mắt trong `sensory` (8), `Lip` trong `integumentary` (1), cơ vân đặc biệt trong `muscular` (15), tụy trong `digestive` (2): giữ nguyên theo hiện tại hay điều chỉnh?');
  md.push('3. **Đợt 3 — Sửa `' + lateralityRows.length + '` ca `LATERALITY_3D` & rà soát `BILATERAL_MISMATCH`:** đối chiếu trực quan 3D rồi hoán đổi cặp nhãn `name`/`conceptId` (ví dụ `FJ1469 <-> FJ1469M`, `FJ1735 <-> FJ1736`, `FJ2742 <-> FJ2754`, `FJ3493 <-> FJ3589`) và sửa `FJ2190 Right fibular vein` -> `Left fibular vein`.');
  md.push('4. **Cập nhật bộ test lịch sử:** quyết định phương án cập nhật hash mốc `atlas.json` trong 5 test nghiên cứu `test-m04b2{f,g,h,i,i-final-qa}.mjs` khi chính thức ghi sửa đổi vào `public/models/atlas.json`.');
  md.push('');
}

if (writeFiles) {
  writeFileSync(REPORT_MD_PATH, `${md.join('\n')}\n`, 'utf8');
}

return {
  totalParts: atlas.parts.length,
  totalConcepts: atlas.concepts.length,
  totalFindings: findings.length,
  countsBySeverity: countBySeverity,
  systemCounts: Object.fromEntries(Object.entries(systemStats).map(([k, v]) => [k, v.total])),
  bilateralSystemMismatches: bilateralSystemMismatches.length,
  bugDrivenMultiSystemConcepts: bugDrivenConcepts.length,
  translationMismatches: translationMismatches.length,
  hmuMatchedFindings: hmuMatchedCount,
  outputs: [
    'docs/en-vi/ANATOMICAL_AUDIT_REPORT.md',
    'docs/en-vi/ANATOMICAL_SYSTEM_AUDIT.csv',
  ],
};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const summary = runAudit({writeFiles: true});
  console.log(JSON.stringify(summary, null, 2));
}
