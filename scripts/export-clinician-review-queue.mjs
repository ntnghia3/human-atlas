import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_PATH = join(ROOT, 'public', 'models', 'atlas.json');
const RECORDS_PATH = join(ROOT, 'data', 'terminology', 'research', 'm04b2i', 'localization-records.jsonl');
const CONFLICTS_PATH = join(ROOT, 'data', 'terminology', 'research', 'm04b2i-hmu2025', 'hmu2025-conflicts-and-variants.jsonl');
const DIRECT_PATH = join(ROOT, 'data', 'terminology', 'research', 'm04b2i-hmu2025', 'hmu2025-direct-matches.jsonl');
const OUT_CSV_PATH = join(ROOT, 'docs', 'en-vi', 'CLINICIAN_REVIEW_QUEUE.csv');

function readJson(path) { return JSON.parse(readFileSync(path, 'utf8')); }
function readJsonl(path) { return readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); }

function csvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function isAllCaps(text) {
  const letters = [...String(text ?? '')].filter(ch => /\p{L}/u.test(ch));
  const uppers = letters.filter(ch => ch === ch.toLocaleUpperCase('vi') && ch !== ch.toLocaleLowerCase('vi'));
  return letters.length >= 3 && uppers.length / letters.length >= 0.75;
}

const UPPER_LIMB_SKELETAL_RE = /\b(clavicl|scapul|humer|radiu|radial|ulna|ulnar|carpal|scaphoid|lunate|triquetr|pisiform|trapezium|trapezoid|capitate|hamate|metacarp|phalanx of .*finger|phalanx of thumb|phalanx of hand|shoulder|pectoral girdle|upper limb|arm|forearm|hand|acromi|coracoid|glenoid|olecranon|elbow)\b/i;
const CORE_ORGAN_EN_RE = /\b(heart|lung|liver|kidney|brain|cerebr|stomach|trachea|cardiac|pericard|bronch|hepat|renal|gastric)\b/i;

export function exportClinicianQueue() {
  const atlas = readJson(ATLAS_PATH);
  const records = readJsonl(RECORDS_PATH);
  const conflicts = readJsonl(CONFLICTS_PATH);
  const directMatches = readJsonl(DIRECT_PATH);

  const partToSystem = new Map((atlas.parts ?? []).map(p => [p.id, p.system]));
  const conceptSystems = new Map();
  for (const c of atlas.concepts) {
    const syss = [...new Set((c.elements ?? []).map(eid => partToSystem.get(eid)).filter(Boolean))];
    conceptSystems.set(c.id, syss);
  }

  const verifiedDiffById = new Map(
    conflicts.filter(c => c.category === 'VERIFIED_VS_HMU2025_DIFF').map(c => [c.conceptId, c]),
  );
  const conflictMetaById = new Map(
    conflicts.filter(c => c.category === 'SOURCE_CONFLICT' || c.category === 'SOURCE_VARIANT').map(c => [c.conceptId, c]),
  );
  const directById = new Map(directMatches.map(d => [d.conceptId, d]));

  const rows = [];
  const tierCounts = {
    P1_VERIFIED_DIFF: 0,
    P2_SKELETAL_UPPER_LIMB: 0,
    P3_SKELETAL_MUSCULAR_CORE: 0,
    P4_REMAINING_PROVISIONAL: 0,
  };

  for (const rec of records) {
    const cid = rec.conceptId;
    const syss = conceptSystems.get(cid) ?? [];
    const sysLabel = syss.join(';') || 'unassigned';
    const diff = verifiedDiffById.get(cid);
    const conflict = conflictMetaById.get(cid);
    const direct = directById.get(cid);
    const hmuProv = (rec.provenance ?? []).find(p => p.sourceId === 'HMU_2025');

    const hmuSuggestion = diff?.hmu2025Vietnamese ?? direct?.hmu2025Vietnamese ?? (rec.sourceDisposition === 'HMU_2025_DIRECT_MATCH' || rec.sourceDisposition === 'HMU_2025_AND_MOH_2025_ALIGNED' ? rec.vietnamese : '') ?? '';
    const hmuPage = diff?.hmu2025Locator?.page ?? direct?.locator?.page ?? hmuProv?.locator?.page ?? '';

    const isVerifiedAllCaps = rec.evidenceStatus === 'VERIFIED' && isAllCaps(rec.vietnamese);
    if (rec.evidenceStatus === 'VERIFIED' && !diff && !isVerifiedAllCaps) {
      continue; // Verified records without HMU diff or ALL-CAPS stay out of provisional review queue
    }

    let tier;
    let reviewNote = '';
    if (diff || isVerifiedAllCaps) {
      tier = 'P1_VERIFIED_DIFF';
      if (diff && isVerifiedAllCaps) {
        reviewNote = `VERIFIED_VS_HMU2025_DIFF + VERIFIED_ALL_CAPS: giữ/đối chiếu bản VERIFIED (${rec.vietnamese}) với HMU 2025 (${diff.hmu2025Vietnamese})`;
      } else if (diff) {
        reviewNote = `VERIFIED_VS_HMU2025_DIFF: hiện tại VERIFIED "${rec.vietnamese}" vs HMU 2025 "${diff.hmu2025Vietnamese}" (không tự ghi đè)`;
      } else {
        reviewNote = `VERIFIED_ALL_CAPS: chuẩn hóa chữ hoa "${rec.vietnamese}" về câu thường`;
      }
    } else if (syss.includes('skeletal') && UPPER_LIMB_SKELETAL_RE.test(rec.english) && !/\b(muscle|vein|artery|nerve)\b/i.test(rec.english)) {
      tier = 'P2_SKELETAL_UPPER_LIMB';
      reviewNote = conflict
        ? `${conflict.category}: ${conflict.notes}`
        : rec.evidenceStatus === 'PROVISIONAL_SOURCED'
          ? `PROVISIONAL_SOURCED (${(rec.provenance ?? []).map(p => p.sourceId).join(', ')})`
          : 'PROVISIONAL_TRANSLATED (Hệ Xương chi trên - Pilot Pro)';
    } else if (
      syss.includes('skeletal') ||
      syss.includes('muscular') ||
      syss.some(s => ['cardiac', 'respiratory', 'digestive', 'urinary'].includes(s)) ||
      CORE_ORGAN_EN_RE.test(rec.english)
    ) {
      tier = 'P3_SKELETAL_MUSCULAR_CORE';
      reviewNote = conflict
        ? `${conflict.category}: ${conflict.notes}`
        : rec.evidenceStatus === 'PROVISIONAL_SOURCED'
          ? `PROVISIONAL_SOURCED (${(rec.provenance ?? []).map(p => p.sourceId).join(', ')})`
          : 'PROVISIONAL_TRANSLATED (Hệ Xương/Cơ/Nội tạng cốt lõi)';
    } else {
      tier = 'P4_REMAINING_PROVISIONAL';
      reviewNote = conflict
        ? `${conflict.category}: ${conflict.notes}`
        : rec.evidenceStatus === 'PROVISIONAL_SOURCED'
          ? `PROVISIONAL_SOURCED (${(rec.provenance ?? []).map(p => p.sourceId).join(', ')})`
          : 'PROVISIONAL_TRANSLATED (đợt rà soát sau)';
    }

    tierCounts[tier] += 1;
    rows.push({
      priority_tier: tier,
      concept_id: cid,
      system: sysLabel,
      english: rec.english,
      current_vietnamese: rec.vietnamese,
      hmu2025_suggestion: hmuSuggestion,
      hmu2025_page: hmuPage,
      evidence_status: rec.evidenceStatus,
      review_note: reviewNote,
      clinician_decision: '',
      clinician_final_vi: '',
    });
  }

  const tierOrder = {
    P1_VERIFIED_DIFF: 1,
    P2_SKELETAL_UPPER_LIMB: 2,
    P3_SKELETAL_MUSCULAR_CORE: 3,
    P4_REMAINING_PROVISIONAL: 4,
  };
  rows.sort((a, b) => tierOrder[a.priority_tier] - tierOrder[b.priority_tier] || a.concept_id.localeCompare(b.concept_id));

  const header = [
    'priority_tier',
    'concept_id',
    'system',
    'english',
    'current_vietnamese',
    'hmu2025_suggestion',
    'hmu2025_page',
    'evidence_status',
    'review_note',
    'clinician_decision',
    'clinician_final_vi',
  ];
  const lines = [
    header.join(','),
    ...rows.map(row => header.map(col => csvCell(row[col])).join(',')),
  ];
  writeFileSync(OUT_CSV_PATH, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
  return {totalRows: rows.length, tierCounts, outputPath: OUT_CSV_PATH};
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const summary = exportClinicianQueue();
  console.log(JSON.stringify(summary, null, 2));
}
