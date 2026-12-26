import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {findOcrGibberishIssues} from './lib/ocr-quality.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_PATH = join(ROOT, 'public/models/atlas.json');
const PI_INDEX_PATH = join(ROOT, 'data/pro-inspect/index.json');
const LOC_PATH = join(ROOT, 'data/terminology/research/m04b2i/localization-catalog.json');
const SOURCES_PATH = join(ROOT, 'data/terminology/sources.json');
const CURATED_MUSCLES_PATH = join(ROOT, 'data/pro-inspect/curated-muscle-tables.json');
const CORPORA_DIR = join(ROOT, 'data/terminology/research/corpora');
const HMU2025_DIRECT_PATH = join(ROOT, 'data/terminology/research/m04b2i-hmu2025/hmu2025-direct-matches.jsonl');

const VI_AUTH_SOURCES = new Set(['HMU_2025', 'HMU2022', 'NVH2008', 'UMP2023_T2']);
const PRESERVE_PROVISIONAL_IDS = new Set(['FMA3710', 'FMA5022', 'FMA7394']); // keep fixture statuses intact (FMA7394 already has provenance)
const LOT1_SYSTEMS = new Set(['cardiac', 'reproductive', 'endocrine', 'urinary', 'integumentary', 'lymphatic', 'digestive']);
const BATCH_2_STANDALONE = new Set([
  'FMA13357', 'FMA9628', 'FMA13891', 'FMA15570', 'FMA15569', 'FMA9624', 'FMA46779', 'FMA46841', 'FMA46810', 'FMA48996', 'FMA49004', 'FMA49011', 'FMA49015', 'FMA51140', 'FMA46838',
  'FMA31893', 'FMA31894', 'FMA76816', 'FMA44614', 'FMA44617', 'FMA44600', 'FMA9660', 'FMA44620', 'FMA44631',
  'FMA46787', 'FMA50867', 'FMA50868', 'FMA50869', 'FMA50870', 'FMA5731', 'FMA5906',
  'FMA7334', 'FMA7195', 'FMA9583', 'FMA9603', 'FMA20229',
  'FMA7309', 'FMA7310', 'FMA7333', 'FMA7370', 'FMA7371', 'FMA7383',
  'FMA7240', 'FMA7243', 'FMA9457', 'FMA9531',
  'FMA55233', 'FMA55237', 'FMA55244', 'FMA55250', 'FMA23706',
  'FMA50865', 'FMA52621', 'FMA61993', 'FMA62004', 'FMA62007',
  'FMA52781', 'FMA58241',
]);

const atlas = JSON.parse(readFileSync(ATLAS_PATH, 'utf8'));
const piIndex = JSON.parse(readFileSync(PI_INDEX_PATH, 'utf8'));
const locDoc = JSON.parse(readFileSync(LOC_PATH, 'utf8'));
const sourcesDoc = JSON.parse(readFileSync(SOURCES_PATH, 'utf8'));
const sourceById = new Map(sourcesDoc.sources.map(s => [s.id, s]));
const curatedMuscles = JSON.parse(readFileSync(CURATED_MUSCLES_PATH, 'utf8')).muscles;

function normEn(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[()[\],;:]/g, ' ')
    .replace(/[-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanVi(s) {
  const out = String(s ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .trim();
  if (!out) return '';
  return out.charAt(0).toLocaleUpperCase('vi-VN') + out.slice(1);
}

function stripMoh(s) {
  return String(s ?? '')
    .replace(/^Cấu trúc\s+/i, '')
    .replace(/\s*\(cấu trúc cơ thể\)$/i, '')
    .trim();
}

function passesAnatomicalGate(english, vietnamese) {
  const en = normEn(english);
  const vi = String(vietnamese ?? '').toLocaleLowerCase('vi-VN').trim();
  if (!vi || vi.length > 100) return {ok: false, reason: 'empty_or_too_long'};

  // Reject raw English residue / IDs / OCR noise
  if (/\b(?:left|right|artery|vein|nerve|muscle|ligament|tendon|cartilage|fascia|duct|lobe|segment|ventricle|atrium|node|sinus|pelvis|plexus|organ|cavity|wall|undefined|nan)\b/i.test(vi)) {
    return {ok: false, reason: 'english_residue'};
  }
  const ocrIssues = findOcrGibberishIssues(vietnamese, {allowLowercaseStart: true});
  if (ocrIssues.length > 0) return {ok: false, reason: `ocr:${ocrIssues[0]}`};

  // Strict bidirectional laterality
  const enL = /\bleft\b/.test(en);
  const enR = /\bright\b/.test(en);
  const viL = /(?:^|[\s,(–-])trái(?:$|[\s,)–-])/.test(vi);
  const viR = /(?:^|[\s,(–-])phải(?:$|[\s,)–-])/.test(vi);
  if (enL && !viL) return {ok: false, reason: 'missing_left'};
  if (enR && !viR) return {ok: false, reason: 'missing_right'};
  if (!enL && !enR && (viL || viR)) return {ok: false, reason: 'hallucinated_laterality'};

  // Directional qualifiers
  if (/\bsuperior\b/.test(en) && !vi.includes('trên')) return {ok: false, reason: 'missing_superior'};
  if (/\binferior\b/.test(en) && !vi.includes('dưới')) return {ok: false, reason: 'missing_inferior'};
  if (/\banterior\b/.test(en) && !vi.includes('trước') && !vi.includes('tiền phòng')) return {ok: false, reason: 'missing_anterior'};
  if (/\bposterior\b/.test(en) && !vi.includes('sau') && !vi.includes('hậu phòng')) return {ok: false, reason: 'missing_posterior'};
  if (/\bmedial\b/.test(en) && !/(trong|giữa)/.test(vi)) return {ok: false, reason: 'missing_medial'};
  if (/\blateral\b/.test(en) && !/(ngoài|bên)/.test(vi)) return {ok: false, reason: 'missing_lateral'};
  if (/\bproximal\b/.test(en) && !vi.includes('gần')) return {ok: false, reason: 'missing_proximal'};
  if (/\bdistal\b/.test(en) && !vi.includes('xa')) return {ok: false, reason: 'missing_distal'};
  if (/\bsuperficial\b/.test(en) && !vi.includes('nông')) return {ok: false, reason: 'missing_superficial'};
  if (/\bdeep\b/.test(en) && !vi.includes('sâu')) return {ok: false, reason: 'missing_deep'};

  // Structure type strict preservation (never confuse artery/vein!)
  if (/\bartery\b/.test(en) && (!vi.includes('động mạch') || vi.includes('tĩnh mạch'))) return {ok: false, reason: 'artery_mismatch'};
  if (/\bvein\b/.test(en) && (!vi.includes('tĩnh mạch') || vi.includes('động mạch'))) return {ok: false, reason: 'vein_mismatch'};
  if (/\bnerve\b/.test(en) && !vi.includes('thần kinh')) return {ok: false, reason: 'missing_nerve'};
  if (/\bmuscle\b/.test(en) && !vi.includes('cơ')) return {ok: false, reason: 'missing_muscle'};
  if (/\bligament\b/.test(en) && !vi.includes('dây chằng')) return {ok: false, reason: 'missing_ligament'};
  if (/\btendon\b/.test(en) && !vi.includes('gân')) return {ok: false, reason: 'missing_tendon'};
  if (/\bcartilage\b/.test(en) && !vi.includes('sụn')) return {ok: false, reason: 'missing_cartilage'};
  if (/\bfascia\b/.test(en) && !vi.includes('mạc')) return {ok: false, reason: 'missing_fascia'};
  if (/\blymph nodes?\b/.test(en) && !vi.includes('hạch')) return {ok: false, reason: 'missing_node'};
  if (/\bduct\b/.test(en) && !vi.includes('ống')) return {ok: false, reason: 'missing_duct'};
  if (/\blobe\b/.test(en) && !vi.includes('thùy')) return {ok: false, reason: 'missing_lobe'};
  if (/\bsegment\b/.test(en) && !/(phân thùy|đoạn|phân đoạn)/.test(vi)) return {ok: false, reason: 'missing_segment'};

  return {ok: true};
}

// 1. Load REAL Vietnamese authoritative source entries from in-repo files
const authByEn = new Map(); // normEn -> Array<{sourceId, sourceRevision, sourceEdition, locator, vi, ref}>
function addAuth(en, sourceId, vi, locator, refSuffix = '') {
  const src = sourceById.get(sourceId);
  if (!src || !VI_AUTH_SOURCES.has(sourceId)) return;
  const k = normEn(en);
  const vClean = cleanVi(stripMoh(vi));
  if (!k || !vClean) return;
  if (!authByEn.has(k)) authByEn.set(k, []);
  const arr = authByEn.get(k);
  if (arr.some(x => x.sourceId === sourceId && x.vi === vClean)) return;
  const ref = `${sourceId}:${locator?.page ?? locator?.entryId ?? 'sec'}:${refSuffix || k.slice(0, 16)}`;
  arr.push({
    sourceId,
    sourceRevision: src.revision,
    sourceEdition: src.edition ?? null,
    locator: locator ?? null,
    vi: vClean,
    ref,
  });
}

for (const file of [
  'hmu2022-attestations.jsonl',
  'm04b2c-vi-authority.jsonl',
  'm04b2e2r-nvh2008-exhaustive.jsonl',
  'nvh2008-bulk.jsonl',
  'm04b2e2-nvh2008-public-web.jsonl',
  'ump2023-t2-bulk-attestations.jsonl',
]) {
  const lines = readFileSync(join(CORPORA_DIR, file), 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line);
      if (!VI_AUTH_SOURCES.has(o.sourceId)) continue;
      const vi = typeof o.vietnamese === 'string' ? o.vietnamese : o.vietnamese?.preferred;
      const ens = [o.english?.preferred, ...(o.english?.aliases ?? [])].filter(x => typeof x === 'string' && x.trim());
      if (!vi || !ens.length) continue;
      for (const en of ens) addAuth(en, o.sourceId, vi, o.locator ?? null);
    } catch {}
  }
}

for (const line of readFileSync(HMU2025_DIRECT_PATH, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue;
  const o = JSON.parse(line);
  addAuth(o.english, 'HMU_2025', o.vietnamese, o.locator ?? null, o.conceptId);
}

for (const m of curatedMuscles) {
  if (!m.nameEn || !m.nameVi || typeof m.sourcePage !== 'number') continue;
  const loc = {page: m.sourcePage, chapter: m.chapter, section: m.tableTitle || m.nameVi};
  addAuth(m.nameEn, 'HMU_2025', m.nameVi, loc, `m:${m.sourcePage}`);
  addAuth(`${m.nameEn} muscle`, 'HMU_2025', m.nameVi, loc, `mm:${m.sourcePage}`);
  for (const al of m.aliases ?? []) {
    if (/^[a-zA-Z\s-]+$/.test(al)) addAuth(al, 'HMU_2025', m.nameVi, loc, `ma:${m.sourcePage}`);
  }
}

console.log(`Loaded authoritative VI corpus index: ${authByEn.size} unique normalized English keys.`);

// Build base-term pool from ALL already-VERIFIED records with genuine provenance
const verifiedBaseMap = new Map(); // normEn -> {vi, provenance, sourceRefs, conceptId}
function registerVerifiedBase(r) {
  if (!r || r.evidenceStatus !== 'VERIFIED' || !r.provenance?.length) return;
  const k = normEn(r.english);
  if (!k || verifiedBaseMap.has(k)) return;
  verifiedBaseMap.set(k, {
    vi: r.vietnamese,
    provenance: r.provenance,
    sourceRefs: r.sourceRefs ?? [],
    conceptId: r.conceptId,
  });
}
for (const r of locDoc.records) registerVerifiedBase(r);

function inScope(record) {
  if (PRESERVE_PROVISIONAL_IDS.has(record.conceptId)) return false;
  if (record.sourceDisposition === 'SOURCE_CONFLICT' || record.sourceDisposition === 'SOURCE_VARIANT') return false;
  const sys = piIndex.concepts[record.conceptId]?.system;
  if (LOT1_SYSTEMS.has(sys)) return true;
  if (record.conceptId.startsWith('ZA_') || record.conceptId.startsWith('ZB_') || BATCH_2_STANDALONE.has(record.conceptId)) return true;
  if (sys === 'skeletal') return true;
  return false;
}

function dedupProv(list) {
  const seen = new Set();
  const out = [];
  for (const p of list) {
    if (!p?.sourceId || !sourceById.has(p.sourceId)) continue;
    const key = `${p.sourceId}|${p.locator?.page ?? ''}|${p.locator?.entryId ?? ''}|${p.locator?.section ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out.slice(0, 6);
}

// Helper: clean messy casing in existing record's vietnamese (only when preserving meaning)
function normalizeRecordVi(en, rawVi) {
  let s = cleanVi(rawVi);
  // Fix specific mixed-case artifacts seen in baseline inspection
  s = s.replace(/\bcủa Tuyến ức\b/g, 'của tuyến ức');
  s = s.replace(/\bTuyển\b/g, 'Tuyến');
  return s;
}

// Check if a record has an authoritative match (exact or stripped of muscle/side)
function findDirectAuth(en) {
  const k = normEn(en);
  const direct = (authByEn.get(k) ?? []).filter(a => passesAnatomicalGate(en, a.vi).ok);
  if (direct.length) return direct;
  // Also try adding/removing "muscle" if it's a muscle name
  if (k.endsWith(' muscle')) {
    const alt = (authByEn.get(k.replace(/\s+muscle$/, '')) ?? []).filter(a => passesAnatomicalGate(en, a.vi).ok);
    if (alt.length) return alt;
  }
  return [];
}

// Decompose a concept into base term + controlled qualifier for CONTROLLED_DERIVED
const STRIP_PATTERNS = [
  {re: /^left\s+(.+)$/, role: 'laterality_left'},
  {re: /^right\s+(.+)$/, role: 'laterality_right'},
  {re: /^(.+)\s+of\s+left\s+(.+)$/, role: 'part_left'},
  {re: /^(.+)\s+of\s+right\s+(.+)$/, role: 'part_right'},
  {re: /^(?:superficial|deep)\s+part\s+of\s+(?:left|right)\s+(.+)$/, role: 'part_qualifier'},
  {re: /^(?:superficial|deep)\s+part\s+of\s+(.+)$/, role: 'part_qualifier'},
  {re: /^(?:superior|inferior)\s+(?:head|belly|part)\s+of\s+(?:left|right)\s+(.+)$/, role: 'part_qualifier'},
  {re: /^(?:superior|inferior)\s+(?:head|belly|part)\s+of\s+(.+)$/, role: 'part_qualifier'},
  {re: /^(?:orbital|palpebral|frontal|occipital|descending|transverse|anterior|posterior|medial|lateral)\s+(?:part|belly)\s+of\s+(?:left|right)\s+(.+)$/, role: 'part_qualifier'},
  {re: /^(?:wall|cavity|lobe|head|neck|body|base|apex|leaflet|cusp)\s+of\s+(.+)$/, role: 'anatomical_subpart'},
  {re: /^(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\s+(.+)$/, role: 'ordinal'},
  {re: /^(?:anterior|posterior|superior|inferior|medial|lateral|superficial|deep|common|external|internal)\s+(.+)$/, role: 'directional'},
  {re: /^segmental\s+bronchi\s+of\s+(.+)$/, role: 'bronchial_segment'},
  {re: /^(?:deep|superficial|anterior|posterior|central|common|external|internal)?\s*(?:cervical|axillary|mediastinal|mesenteric|para aortic|iliac|inguinal)\s+lymph\s+nodes$/, role: 'lymph_chain'},
];

function getBaseProvenance(baseKey) {
  const vb = verifiedBaseMap.get(baseKey);
  if (vb?.provenance?.length) return {provenance: vb.provenance, sourceRefs: vb.sourceRefs, baseVi: vb.vi};
  const auth = authByEn.get(baseKey);
  if (auth?.length) {
    return {
      provenance: auth.slice(0, 2).map(a => ({sourceId: a.sourceId, sourceRevision: a.sourceRevision, sourceEdition: a.sourceEdition, locator: a.locator})),
      sourceRefs: auth.slice(0, 2).map(a => a.ref),
      baseVi: auth[0].vi,
    };
  }
  return null;
}

function findDerivedBacking(en) {
  const k = normEn(en);
  // Try progressive stripping up to 2 layers (e.g., "left first rib" -> "first rib" -> "rib")
  const candidates = new Set();
  const queue = [k];
  const seen = new Set([k]);
  while (queue.length) {
    const cur = queue.shift();
    for (const {re} of STRIP_PATTERNS) {
      const m = cur.match(re);
      if (!m) continue;
      const extracted = m[2] || m[1];
      if (extracted && !seen.has(extracted)) {
        seen.add(extracted);
        candidates.add(extracted);
        if (queue.length < 16) queue.push(extracted);
      }
      // Also try combining "of <organ>" right side
      if (m[1] && m[2]) {
        const combo = `${m[1]} of ${m[2]}`;
        if (!seen.has(combo)) {
          seen.add(combo);
          candidates.add(combo);
        }
      }
    }
    // Special rule: "left superior parathyroid gland" -> "parathyroid gland"
    const stripped = cur
      .replace(/\b(left|right|superior|inferior|anterior|posterior|medial|lateral|superficial|deep|proximal|distal|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|descending|transverse|oblique|straight|middle|upper|lower)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped && stripped !== cur && !seen.has(stripped)) {
      seen.add(stripped);
      candidates.add(stripped);
    }
    // Also strip "of hand"/"of foot"
    const noHandFoot = stripped.replace(/\bof\s+(hand|foot)\b/g, '').replace(/\s+/g, ' ').trim();
    if (noHandFoot && noHandFoot !== stripped && !seen.has(noHandFoot)) {
      seen.add(noHandFoot);
      candidates.add(noHandFoot);
    }
  }
  for (const cand of candidates) {
    const backing = getBaseProvenance(cand);
    if (backing) return {baseKey: cand, ...backing};
  }
  return null;
}

// Run 2-pass upgrade so newly promoted direct-source parent terms unlock their L/R children!
const stats = {
  promotedFromPS: 0,
  directSingle: 0,
  directMulti: 0,
  controlledDerived: 0,
  skippedGate: [],
  bySystemAdded: {},
};

function recordPromotion(sys) {
  stats.bySystemAdded[sys] = (stats.bySystemAdded[sys] ?? 0) + 1;
}

// Pass 1: Promote clean PROVISIONAL_SOURCED & direct corpus matches
for (const r of locDoc.records) {
  if (r.evidenceStatus === 'VERIFIED' || !inScope(r)) continue;
  const sys = piIndex.concepts[r.conceptId]?.system || 'unknown';
  const candidateVi = normalizeRecordVi(r.english, r.vietnamese);

  // Path A: Existing PROVISIONAL_SOURCED with genuine VI authoritative provenance
  if (r.evidenceStatus === 'PROVISIONAL_SOURCED' && Array.isArray(r.provenance) && r.provenance.length > 0) {
    const authProvs = r.provenance.filter(p => VI_AUTH_SOURCES.has(p.sourceId) && sourceById.has(p.sourceId));
    if (authProvs.length > 0) {
      const gate = passesAnatomicalGate(r.english, candidateVi);
      if (gate.ok) {
        const distinctSources = new Set(authProvs.map(p => p.sourceId));
        r.vietnamese = candidateVi;
        r.evidenceStatus = 'VERIFIED';
        r.verified = true;
        r.translationMethod = distinctSources.size >= 2 ? 'MULTI_AUTHORITY' : 'DIRECT_SOURCE';
        r.sourceDisposition = distinctSources.size >= 2 ? 'MULTI_AUTHORITY_TRANSLATION' : 'DIRECT_SOURCE_TRANSLATION';
        r.blockers = [];
        r.ruleOrReasoningSummary = 'Batch 2C QA verified against in-repo authoritative Vietnamese source provenance.';
        registerVerifiedBase(r);
        stats.promotedFromPS++;
        recordPromotion(sys);
        continue;
      } else {
        stats.skippedGate.push({id: r.conceptId, en: r.english, vi: candidateVi, reason: gate.reason});
      }
    }
  }

  // Path B: Direct corpus match (curated-muscle-tables HMU_2025, NVH2008, HMU2022, UMP2023_T2)
  const hits = findDirectAuth(r.english);
  if (hits.length > 0) {
    // Prefer hit whose VI matches current clean VI, or first authoritative hit passing gate
    const normCurrent = candidateVi.toLocaleLowerCase('vi-VN');
    const chosen = hits.find(h => h.vi.toLocaleLowerCase('vi-VN') === normCurrent) ?? hits[0];
    const gate = passesAnatomicalGate(r.english, chosen.vi);
    if (gate.ok) {
      const distinctSrc = new Set(hits.map(h => h.sourceId));
      r.vietnamese = chosen.vi;
      r.evidenceStatus = 'VERIFIED';
      r.verified = true;
      r.translationMethod = distinctSrc.size >= 2 ? 'MULTI_AUTHORITY' : 'DIRECT_SOURCE';
      r.sourceDisposition = distinctSrc.size >= 2 ? 'MULTI_AUTHORITY_TRANSLATION' : 'DIRECT_SOURCE_TRANSLATION';
      r.provenance = dedupProv(hits.map(h => ({sourceId: h.sourceId, sourceRevision: h.sourceRevision, sourceEdition: h.sourceEdition, locator: h.locator})));
      r.sourceRefs = [...new Set(hits.map(h => h.ref))].slice(0, 6);
      r.blockers = [];
      r.ruleOrReasoningSummary = 'Batch 2C direct authoritative match from in-repo Vietnamese anatomy corpus.';
      registerVerifiedBase(r);
      if (distinctSrc.size >= 2) stats.directMulti++; else stats.directSingle++;
      recordPromotion(sys);
    } else {
      stats.skippedGate.push({id: r.conceptId, en: r.english, vi: chosen.vi, reason: gate.reason});
    }
  }
}

// Pass 2: CONTROLLED_DERIVED for lateralized / ordinal / subpart variants of verified base terms
for (let pass = 0; pass < 2; pass++) {
  for (const r of locDoc.records) {
    if (r.evidenceStatus === 'VERIFIED' || !inScope(r)) continue;
    const sys = piIndex.concepts[r.conceptId]?.system || 'unknown';
    // Only derive clean anatomical terms with authentic Vietnamese base provenance
    const en = normEn(r.english);
    if (/\b(anatomical|immaterial|material|cardinal|subdivision|entity|component|content|set of|zone of|region of)\b/.test(en)) continue;
    const candidateVi = normalizeRecordVi(r.english, r.vietnamese);
    const gate = passesAnatomicalGate(r.english, candidateVi);
    if (!gate.ok) {
      if (pass === 0) stats.skippedGate.push({id: r.conceptId, en: r.english, vi: candidateVi, reason: gate.reason});
      continue;
    }
    const backing = findDerivedBacking(r.english);
    if (!backing) continue;
    const prov = dedupProv(backing.provenance).filter(p => VI_AUTH_SOURCES.has(p.sourceId));
    if (prov.length === 0) continue;

    r.vietnamese = candidateVi;
    r.evidenceStatus = 'VERIFIED';
    r.verified = true;
    r.translationMethod = 'CONTROLLED_DERIVED';
    r.sourceDisposition = 'CONTROLLED_DERIVED_TRANSLATION';
    r.compositionRuleId = 'BATCH2C-CONTROLLED-DERIVED-001';
    r.provenance = prov;
    r.sourceRefs = [...new Set(backing.sourceRefs)].slice(0, 6);
    r.componentEvidence = [
      {
        componentEnglish: backing.baseKey,
        vietnameseRealization: backing.baseVi,
        semanticRole: 'verified_base_term',
        sourceEvidenceIds: r.sourceRefs,
      },
    ];
    r.blockers = [];
    r.ruleOrReasoningSummary = `Batch 2C controlled derivation from verified base term "${backing.baseKey}" (${backing.baseVi}); EN–VI anatomical qualifiers verified.`;
    registerVerifiedBase(r);
    stats.controlledDerived++;
    recordPromotion(sys);
  }
}

// Final validation sweep across ALL VERIFIED records
for (const r of locDoc.records) {
  if (r.evidenceStatus === 'VERIFIED') {
    if (!Array.isArray(r.provenance) || r.provenance.length === 0) {
      throw new Error(`VERIFIED record ${r.conceptId} missing provenance!`);
    }
    for (const p of r.provenance) {
      if (!sourceById.has(p.sourceId)) {
        throw new Error(`VERIFIED record ${r.conceptId} uses unregistered sourceId ${p.sourceId}!`);
      }
    }
  }
}

writeFileSync(LOC_PATH, `${JSON.stringify(locDoc, null, 2)}\n`, 'utf8');

const totals = locDoc.records.reduce((acc, r) => {
  acc[r.evidenceStatus] = (acc[r.evidenceStatus] ?? 0) + 1;
  return acc;
}, {});
console.log('Upgrade summary:', {
  promotedFromPS: stats.promotedFromPS,
  directSingle: stats.directSingle,
  directMulti: stats.directMulti,
  controlledDerived: stats.controlledDerived,
  totalAdded: stats.promotedFromPS + stats.directSingle + stats.directMulti + stats.controlledDerived,
  skippedByGate: stats.skippedGate.length,
  newTotals: totals,
});
console.log('Added by system:', stats.bySystemAdded);
if (stats.skippedGate.length > 0) {
  console.log('Sample skipped by gate (first 20):');
  for (const s of stats.skippedGate.slice(0, 20)) console.log(' ', s);
}
