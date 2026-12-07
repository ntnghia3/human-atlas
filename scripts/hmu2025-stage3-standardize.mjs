import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_PATH = join(ROOT, 'public', 'models', 'atlas.json');
const SOURCES_PATH = join(ROOT, 'data', 'terminology', 'sources.json');
const B2H_DIR = join(ROOT, 'data', 'terminology', 'research', 'm04b2h');
const B2I_DIR = join(ROOT, 'data', 'terminology', 'research', 'm04b2i');
const OUT_STAGE3_DIR = join(ROOT, 'data', 'terminology', 'research', 'm04b2i-hmu2025');
const GLOSSARY_PATH = join(ROOT, '.local-sources', 'hmu-2025-glossary.jsonl');
const SNAPSHOT_PATH = join(ROOT, '.local', 'stage3-pre-snapshot.json');

const TOTAL = 3432;
const EVIDENCE_STATUSES = ['VERIFIED', 'PROVISIONAL_SOURCED', 'PROVISIONAL_TRANSLATED', 'NO_TRANSLATION_AVAILABLE'];
const TRANSLATION_METHODS = ['DIRECT_SOURCE', 'MULTI_AUTHORITY', 'CONTROLLED_DERIVED', 'SOURCE_CANDIDATE', 'GENERATED_TRANSLATION'];
const QUALITY_CHECKS = [
  'UNTRANSLATED_ENGLISH_RESIDUE',
  'MISSING_LATERALITY',
  'DUPLICATED_ANATOMICAL_HEAD',
  'REVERSED_LEFT_RIGHT',
  'REVERSED_SUPERIOR_INFERIOR',
  'REVERSED_ANTERIOR_POSTERIOR',
  'MALFORMED_VIETNAMESE_WORD_ORDER',
  'ENGLISH_VIETNAMESE_MIXTURE',
  'INCONSISTENT_COMPONENT_TRANSLATION',
  'SUSPICIOUS_LEXICON_INCONSISTENCY',
];

function readJson(path) { return JSON.parse(readFileSync(path, 'utf8')); }
function readJsonl(path) { return readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); }
function writeFileWithRetry(path, content) {
  const sab = new SharedArrayBuffer(4);
  const view = new Int32Array(sab);
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      writeFileSync(path, content, 'utf8');
      return;
    } catch (err) {
      if (attempt === 4 || !['UNKNOWN', 'EBUSY', 'EPERM'].includes(err?.code)) throw err;
      Atomics.wait(view, 0, 0, 150 * attempt);
    }
  }
}
function writeJson(path, value) { writeFileWithRetry(path, `${JSON.stringify(value, null, 2)}\n`); }
function writeJsonl(path, values) { writeFileWithRetry(path, values.map(value => JSON.stringify(value)).join('\n') + (values.length ? '\n' : '')); }
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function sha256File(path) { return sha256(readFileSync(path)); }
function gitValue(args, fallback = null) { try { return execFileSync('git', args, {cwd: ROOT, encoding: 'utf8'}).trim(); } catch { return fallback; } }
function unique(values) { return [...new Set(values.filter(value => value !== undefined && value !== null && String(value).trim() !== ''))]; }
function cleanText(value) { return String(value ?? '').replace(/\s+/g, ' ').trim(); }
function normalizeEnglish(value) { return cleanText(value).toLocaleLowerCase('en').replace(/[()[\],;:]/g, ' ').replace(/[-–—]/g, ' ').replace(/\s+/g, ' ').trim(); }
function normalizeVietnamese(value) { return cleanText(value).replace(/\s+([,.;:)])/g, '$1'); }
function asciiKey(value) {
  return normalizeVietnamese(value)
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*[-–—]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripMohWrapper(value) {
  return normalizeVietnamese(value)
    .replace(/^Cấu trúc\s+/i, '')
    .replace(/\s*\(cấu trúc cơ thể\)$/i, '')
    .trim();
}

function capitalizeSentenceCase(text) {
  const s = normalizeVietnamese(text);
  if (!s) return s;
  return s.charAt(0).toLocaleUpperCase('vi') + s.slice(1);
}

const PRESERVE_UPPER_ACRONYMS = new Set(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'AV', 'SA', 'DNA', 'RNA', 'CNS', 'PNS', 'CSF']);

function normalizeAllCapsHeading(text) {
  const s = normalizeVietnamese(text);
  if (!s) return s;
  const letters = [...s].filter(ch => /\p{L}/u.test(ch));
  const upperCount = letters.filter(ch => ch === ch.toLocaleUpperCase('vi') && ch !== ch.toLocaleLowerCase('vi')).length;
  if (letters.length < 3 || upperCount / letters.length < 0.75) return s;
  const words = s.split(' ');
  const out = words.map((w, idx) => {
    const cleanW = w.replace(/[.,;:!?()]/g, '');
    if (PRESERVE_UPPER_ACRONYMS.has(cleanW)) return w;
    const lower = w.toLocaleLowerCase('vi');
    if (idx === 0) return lower.charAt(0).toLocaleUpperCase('vi') + lower.slice(1);
    return lower;
  });
  return out.join(' ');
}

const HMU_PROSE_REJECT_RE = /(?:được tạo bởi|tiếp nối với|phủ trên|khép và xoay|mở ra của|bắt đầu từ|chia thành|nằm ở|đi qua|gồm có|tách ra|là đoạn|hợp nên|có thể được|được gọi|gọi là|vốn chỉ|bám vào|lớp phủ bề mặt|nó cùng với|cành tay tại|mép tới|hàng gần có|hàng xa có|cùng tiếp nôi|mỏm ngang càc|lồi củ duỗi|gấp cẳng|còn vân tận)/iu;

function cleanHmuTerm(rawVi, conceptEnglish, {stripPluralPrefix = false} = {}) {
  let s = normalizeAllCapsHeading(rawVi);
  if (!s) return null;
  if (HMU_PROSE_REJECT_RE.test(s)) return null;
  // Strip trailing footnote digits when English has no digits
  if (!/\d/.test(conceptEnglish)) {
    s = s.replace(/\s+\d+$/, '').trim();
  }
  // Strip leading "cả ", "của ", "phần trong là ", "chỉ là "
  s = s.replace(/^(?:cả|của|phần trong là|chỉ là)\s+/iu, '').trim();
  // Strip leading "hai " when concept is singular
  if (!/\b(?:s|es|pair|both)\b/i.test(conceptEnglish.split(/\s+/).at(-1) ?? '') && /^hai\s+/iu.test(s)) {
    s = s.replace(/^hai\s+/iu, '').trim();
  }
  if (stripPluralPrefix) {
    s = s.replace(/^các\s+/iu, '').trim();
  }
  // Handle "A hay B" / "Van mũ ni/van hai lá" -> prefer clean standard term
  if (s === 'Phức hợp nhân hạnh nhân hay thể hạnh nhân') s = 'Thể hạnh nhân';
  if (s === 'Van mũ ni/van hai lá') s = 'Van hai lá';
  // Fix remaining 1-tone OCR slips from HMU 2025 (never use ASCII \b around Vietnamese diacritics)
  const ocrFixes = [
    [/(^|\s)căng tay(?=$|\s)/giu, '$1cẳng tay'],
    [/(^|\s)cằng tay(?=$|\s)/giu, '$1cẳng tay'],
    [/(^|\s)tiêu quản(?=$|\s)/giu, '$1tiểu quản'],
    [/(^|\s)động mạch chú(?=$|\s)/giu, '$1động mạch chủ'],
    [/(^|\s)nhân cầu(?=$|\s)/giu, '$1nhãn cầu'],
    [/(^|\s)đôi thị(?=$|\s)/giu, '$1đồi thị'],
    [/(^|\s)lười gà(?=$|\s)/giu, '$1lưỡi gà'],
    [/(^|\s)thất hậu mòn(?=$|\s)/giu, '$1thắt hậu môn'],
    [/(^|\s)vành thê mi(?=$|\s)/giu, '$1vành thể mi'],
    [/(^|\s)nâng mí trên(?=$|\s)/giu, '$1nâng mi trên'],
    [/(^|\s)canh tay(?=$|\s)/giu, '$1cánh tay'],
    [/(^|\s)ruot non(?=$|\s)/giu, '$1ruột non'],
    [/(^|\s)mô ta(?=$|\s)/giu, '$1mô tả'],
    [/(^|\s)Van 3 lá(?=$|\s)/giu, '$1Van ba lá'],
    [/(^|\s)Thể chai(?=$|\s)/giu, '$1Thể trai'],
    [/(^|\s)viền chai(?=$|\s)/giu, '$1viền thể trai'],
    [/(^|\s)quanh thể chai(?=$|\s)/giu, '$1quanh thể trai'],
  ];
  for (const [pat, rep] of ocrFixes) s = s.replace(pat, rep);
  s = normalizeVietnamese(s);
  if (!s || s.split(/\s+/).length > 9 || s.length > 80) return null;
  if (/^(?:và|hay|hoặc|nhưng)\s+/iu.test(s)) return null;
  // Reject "A và B" compound when English does not contain "and"
  if (!/\band\b/i.test(conceptEnglish) && /\s+và\s+/iu.test(s)) return null;
  return capitalizeSentenceCase(s);
}

function passesAnatomicalPreservation(english, vietnamese, currentProvisionalVi = '') {
  const en = normalizeEnglish(english);
  const vi = normalizeVietnamese(vietnamese).toLocaleLowerCase('vi');
  if (!vi) return false;

  // Preserve laterality (bidirectional: neither omit nor hallucinate right/left)
  const hasRight = /\bright\b/.test(en);
  const hasLeft = /\bleft\b/.test(en);
  const viRight = /\bphải\b/u.test(vi);
  const viLeft = /\btrái\b/u.test(vi);
  if (hasRight && !viRight) return false;
  if (hasLeft && !viLeft) return false;
  if (!hasRight && !hasLeft && (viRight || viLeft)) return false;

  // Preserve directional qualifiers per HMU 2025 pp. 15-16
  if (/\bsuperior\b/.test(en) && !/\btrên\b/u.test(vi)) return false;
  if (/\binferior\b/.test(en) && !/\bdưới\b/u.test(vi)) return false;
  if (/\banterior\b/.test(en) && !/\btrước\b/u.test(vi) && !(/\banterior chamber\b/.test(en) && /\btiền phòng\b/u.test(vi))) return false;
  if (/\bposterior\b/.test(en) && !/\bsau\b/u.test(vi) && !(/\bposterior chamber\b/.test(en) && /\bhậu phòng\b/u.test(vi))) return false;
  if (/\bmedial\b/.test(en) && !/\b(?:giữa|trong)\b/u.test(vi)) return false;
  if (/\blateral\b/.test(en) && !/\b(?:bên|ngoài)\b/u.test(vi)) return false;
  if (/\binternal\b/.test(en) && !/\btrong\b/u.test(vi)) return false;
  if (/\bexternal\b/.test(en) && !/\bngoài\b/u.test(vi)) return false;
  if (/\bproximal\b/.test(en) && !/\bgần\b/u.test(vi)) return false;
  if (/\bdistal\b/.test(en) && !/\bxa\b/u.test(vi)) return false;
  if (/\bsuperficial\b/.test(en) && !/\bnông\b/u.test(vi)) return false;
  if (/\bdeep\b/.test(en) && !/\bsâu\b/u.test(vi)) return false;

  // Preserve structure type
  if (/\bartery\b/.test(en) && !vi.includes('động mạch')) return false;
  if (/\bvein\b/.test(en) && !vi.includes('tĩnh mạch')) return false;
  if (/\bnerve\b/.test(en) && !vi.includes('thần kinh')) return false;
  if (/\bligament\b/.test(en) && !vi.includes('dây chằng')) return false;
  if (/\btendon\b/.test(en) && !vi.includes('gân')) return false;
  if (/\bbranch\b/.test(en) && !/\b(?:nhánh|phân nhánh)\b/u.test(vi)) return false;
  if (/\btributary\b/.test(en) && !/\bnhánh\b/u.test(vi)) return false;
  if (/\bsegment\b/.test(en) && !/\b(?:phân thùy|đoạn|phân đoạn)\b/u.test(vi)) return false;
  if (/\bgyrus\b/.test(en) && !/\bhồi\b/u.test(vi)) return false;
  if (/\bsulcus\b/.test(en) && !/\brãnh\b/u.test(vi)) return false;
  if (/\bsystem\b/.test(en) && !/\bhệ\b/u.test(vi)) return false;
  if (/\bmuscle\b/.test(en) && !/\bcơ\b/u.test(vi)) return false;

  // Reject single-word partial OCR fragment for multi-word English or when current term has a clear head (Cơ / Xương / Hải)
  const enWords = en.split(' ').filter(Boolean);
  const viWords = vi.split(' ').filter(Boolean);
  if (viWords.length === 1 && currentProvisionalVi && currentProvisionalVi.split(/\s+/).length >= 2) {
    if (/^(?:cơ|xương|hải)\s+/iu.test(currentProvisionalVi)) return false;
    if (enWords.length >= 2 && viWords[0].length <= 4 && !['mũi', 'đùi', 'cánh', 'hông', 'ngực'].includes(viWords[0])) return false;
  }
  return true;
}

const PARENT_EN_TO_VI = {
  humerus: 'xương cánh tay', scapula: 'xương vai', clavicle: 'xương đòn',
  radius: 'xương quay', ulna: 'xương trụ', femur: 'xương đùi',
  tibia: 'xương chày', fibula: 'xương mác', sternum: 'xương ức',
  sacrum: 'xương cùng', rib: 'xương sườn', mandible: 'xương hàm dưới',
  maxilla: 'xương hàm trên', sphenoid: 'xương bướm', 'temporal bone': 'xương thái dương',
  pancreas: 'tụy', stomach: 'dạ dày', liver: 'gan', kidney: 'thận',
  heart: 'tim', uterus: 'tử cung', epididymis: 'mào tinh',
  'ductus deferens': 'ống dẫn tinh', 'vas deferens': 'ống dẫn tinh',
  'male urethra': 'niệu đạo nam', urethra: 'niệu đạo', diaphragm: 'cơ hoành',
};

function findBestHmuMatch(conceptEnglish, currentVi, hmuByEn) {
  const enKey = normalizeEnglish(conceptEnglish);
  const isSingular = !/\b(?:s|es|ae|i|ia)\b$/.test(enKey.split(' ').at(-1) ?? '') && !enKey.startsWith('set of ');
  const lookupSpecs = [
    {key: enKey, matchType: 'EXACT_EN', stripPlural: false},
    {key: `${enKey} muscle`, matchType: 'EN_PLUS_MUSCLE', stripPlural: false},
    {key: enKey.replace(/\s+muscle$/, ''), matchType: 'EN_MINUS_MUSCLE', stripPlural: false},
  ];
  if (isSingular) {
    lookupSpecs.push({key: `${enKey}s`, matchType: 'PLURAL_TO_SINGULAR', stripPlural: true});
    lookupSpecs.push({key: `${enKey}es`, matchType: 'PLURAL_TO_SINGULAR', stripPlural: true});
  }

  for (const spec of lookupSpecs) {
    if (!spec.key || spec.key === '' || (spec.key === enKey.replace(/\s+muscle$/, '') && spec.matchType === 'EN_MINUS_MUSCLE' && !enKey.endsWith(' muscle'))) continue;
    const rawRows = hmuByEn.get(spec.key) ?? [];
    const nonCtx = rawRows.filter(row => !row.is_context_dependent);
    const eligible = [];
    for (const row of nonCtx) {
      const cleaned = cleanHmuTerm(row.vi, conceptEnglish, {stripPluralPrefix: spec.stripPlural});
      if (!cleaned) continue;
      if (!passesAnatomicalPreservation(conceptEnglish, cleaned, currentVi)) continue;
      eligible.push({row, cleaned, matchType: spec.matchType});
    }
    if (eligible.length > 0) {
      eligible.sort((a, b) => {
        const aExactCaseMatch = asciiKey(a.cleaned) === asciiKey(currentVi) ? 0 : 1;
        const bExactCaseMatch = asciiKey(b.cleaned) === asciiKey(currentVi) ? 0 : 1;
        const aPage = a.row.printed_page ? 0 : 1;
        const bPage = b.row.printed_page ? 0 : 1;
        return (
          aExactCaseMatch - bExactCaseMatch ||
          b.row.confidence - a.row.confidence ||
          a.cleaned.length - b.cleaned.length ||
          aPage - bPage ||
          a.row.pdf_page - b.row.pdf_page ||
          a.cleaned.localeCompare(b.cleaned, 'vi')
        );
      });
      return eligible[0];
    }
  }

  // Context-dependent check only if concept is "<subpart> of <parent>" and section_heading/chapter matches parent
  const ofMatch = enKey.match(/^(.+?)\s+of\s+(.+)$/);
  if (ofMatch) {
    const [, sub, parent] = ofMatch;
    const parentVi = PARENT_EN_TO_VI[parent];
    if (parentVi) {
      const ctxRows = (hmuByEn.get(sub) ?? []).filter(row => row.is_context_dependent);
      for (const row of ctxRows) {
        const ctxText = `${row.chapter ?? ''} ${row.section_heading ?? ''}`.toLocaleLowerCase('vi');
        if (!ctxText.includes(parentVi) && !ctxText.includes(parent)) continue;
        // Special semantic guard for segment vs subsegment of liver
        if (enKey === 'segment of liver' && asciiKey(row.vi) === 'phan thuy') {
          const composed = `Phân thùy ${parentVi}`;
          if (passesAnatomicalPreservation(conceptEnglish, composed, currentVi)) {
            return {row, cleaned: composed, matchType: 'CONTEXT_SECTION_MATCH'};
          }
        }
      }
    }
  }
  return null;
}

function qualityFindings(english, vietnamese) {
  const findings = [];
  const en = normalizeEnglish(english);
  const vi = normalizeVietnamese(vietnamese);
  if (!vi) findings.push('BLANK_VIETNAMESE');
  if (normalizeEnglish(vi) === en) findings.push('UNTRANSLATED_ENGLISH_RESIDUE');
  if (/\b(right|left|superior|inferior|anterior|posterior|medial|lateral|internal|external|proximal|distal|superficial|deep)\b/i.test(vi)) findings.push('ENGLISH_VIETNAMESE_MIXTURE');
  if (/\b(artery|arteries|vein|veins|nerve|muscle|bone|ligament|tendon|cartilage|fascia|gland|arterial|venous)\b/i.test(vi)) findings.push('ENGLISH_VIETNAMESE_MIXTURE');
  if (/\b(left|right)\b/i.test(en) && !/\b(phải|trái)\b/u.test(vi)) findings.push('MISSING_LATERALITY');
  if (/\b(superior|inferior)\b/i.test(en) && !/\b(trên|dưới)\b/u.test(vi)) findings.push('MISSING_SUPERIOR_INFERIOR');
  if (/\b(anterior|posterior)\b/i.test(en)) {
    const hasAntChamber = /\banterior chamber\b/i.test(en) && /\btiền phòng\b/iu.test(vi);
    const hasPostChamber = /\bposterior chamber\b/i.test(en) && /\bhậu phòng\b/iu.test(vi);
    if (!/\b(trước|sau)\b/u.test(vi) && !hasAntChamber && !hasPostChamber) findings.push('MISSING_ANTERIOR_POSTERIOR');
  }
  const hasLeft = /\bleft\b/i.test(en), hasRight = /\bright\b/i.test(en), hasTrai = /\btrái\b/iu.test(vi), hasPhai = /\bphải\b/iu.test(vi);
  if (hasLeft && !hasRight && hasPhai && !hasTrai) findings.push('REVERSED_LEFT_RIGHT');
  if (hasRight && !hasLeft && hasTrai && !hasPhai) findings.push('REVERSED_LEFT_RIGHT');
  const hasSuperior = /\bsuperior\b/i.test(en), hasInferior = /\binferior\b/i.test(en), hasTren = /\btrên\b/iu.test(vi), hasDuoi = /\bdưới\b/iu.test(vi);
  if (hasSuperior && !hasInferior && hasDuoi && !hasTren) findings.push('REVERSED_SUPERIOR_INFERIOR');
  if (hasInferior && !hasSuperior && hasTren && !hasDuoi) findings.push('REVERSED_SUPERIOR_INFERIOR');
  const hasAnterior = /\banterior\b/i.test(en), hasPosterior = /\bposterior\b/i.test(en), hasTruoc = /\btrước\b/iu.test(vi), hasSau = /\bsau\b/iu.test(vi);
  if (hasAnterior && !hasPosterior && hasSau && !hasTruoc) findings.push('REVERSED_ANTERIOR_POSTERIOR');
  if (hasPosterior && !hasAnterior && hasTruoc && !hasSau) findings.push('REVERSED_ANTERIOR_POSTERIOR');
  if (/(?:^|\s)(động mạch|tĩnh mạch|thần kinh|cơ|xương|dây chằng|gân|sụn|mạch máu)\s+\1(?:$|\s)/iu.test(vi)) findings.push('DUPLICATED_ANATOMICAL_HEAD');
  if (/(?:^|\s)(của|với|đến)\s+(động mạch|tĩnh mạch|thần kinh|cơ|xương)(?:$|\s)/iu.test(vi) || /(?:^|\s)(của|với|đến|trong)\s+\1(?:$|\s)/iu.test(vi)) findings.push('MALFORMED_VIETNAMESE_WORD_ORDER');
  return unique(findings);
}

function repairProvisionalTranslated(record, hmuByEn) {
  const en = normalizeEnglish(record.english);
  let vi = normalizeVietnamese(record.vietnamese);
  const actions = [];

  // 1. Align laterality variants with HMU 2025 base term when safe & clearly cleaner (remains PROVISIONAL_TRANSLATED, sourceRefs: [])
  const lrMatch = en.match(/^(right|left)\s+(.+)$/);
  if (lrMatch) {
    const [, sideEn, baseEn] = lrMatch;
    const sideVi = sideEn === 'right' ? 'phải' : 'trái';
    if (baseEn === 'floating rib') {
      const target = `xương sườn cụt ${sideVi}`;
      if (vi !== target) { vi = target; actions.push('HMU2025_BASE_ALIGNMENT'); }
    }
  }

  // 2. Remove redundant "của" before anatomical heads (use (?=$|\s) because JS \b fails after Vietnamese diacritics like 'ơ')
  const cuaHeadPat = /\s+của\s+(?=(?:động mạch|tĩnh mạch|thần kinh|cơ|xương)(?=$|\s))/giu;
  if (cuaHeadPat.test(vi)) {
    vi = vi.replace(cuaHeadPat, ' ');
    actions.push('REMOVE_CUA_BEFORE_ANATOMICAL_HEAD');
  }
  // Also normalize redundant "cơ của <region>" / "cơ nhú ... của tâm thất ..."
  const cuaMusclePat = /^(cơ(?:\s+nhú\s+\S+)?)\s+của\s+(.+)$/iu;
  if (cuaMusclePat.test(vi) && !/\bcủa\b/iu.test(vi.replace(cuaMusclePat, '$2'))) {
    vi = vi.replace(cuaMusclePat, '$1 $2');
    actions.push('REMOVE_CUA_IN_MUSCLE_PHRASE');
  }

  // 3. Deduplicate any exact duplicated anatomical head
  const dupHeadPat = /(?:^|\s)(động mạch|tĩnh mạch|thần kinh|cơ|xương|dây chằng|gân|sụn|mạch máu)\s+\1(?=$|\s)/giu;
  if (dupHeadPat.test(vi)) {
    vi = vi.replace(dupHeadPat, '$1');
    actions.push('DEDUPLICATE_ANATOMICAL_HEAD');
  }

  // 4. Standardize missing "thứ" in rib/costal-cartilage/digit/branch ordinals (third..twelfth)
  const ordMap = [
    ['third', 'ba', 'thứ ba'],
    ['fourth', 'tư', 'thứ tư'],
    ['fifth', 'năm', 'thứ năm'],
    ['sixth', 'sáu', 'thứ sáu'],
    ['seventh', 'bảy', 'thứ bảy'],
    ['eighth', 'tám', 'thứ tám'],
    ['ninth', 'chín', 'thứ chín'],
    ['tenth', 'mười', 'thứ mười'],
    ['eleventh', 'mười một', 'thứ mười một'],
    ['twelfth', 'mười hai', 'thứ mười hai'],
  ];
  for (const [enOrd, bareVi, fullVi] of ordMap) {
    if (!new RegExp(`\\b${enOrd}\\b`, 'i').test(en)) continue;
    if (vi.toLocaleLowerCase('vi').includes(fullVi)) continue;
    // Skip Roman numeral labels like "đốt sống cổ III (ba)" or "đĩa gian đốt sống ngực III"
    if (/\b(?:III|IV|V|VI|VII|VIII|IX|X|XI|XII)\b/.test(vi)) continue;
    const ordPat = new RegExp(`((?:xương sườn|sụn sườn|nhánh|ngón tay|ngón chân|đốt ngón|xương đốt bàn)\\s+(?:[\\p{L}-]+\\s+){0,2}?)${bareVi}(?=\\s|$)`, 'iu');
    if (ordPat.test(vi)) {
      vi = vi.replace(ordPat, `$1${fullVi}`);
      actions.push('STANDARDIZE_ORDINAL_THU');
    }
  }

  vi = normalizeVietnamese(vi);
  return {vietnamese: vi, actions: unique(actions)};
}

function buildHmuLocator(hmuRow) {
  const page = hmuRow.printed_page ?? hmuRow.pdf_page;
  const locator = {page};
  if (hmuRow.chapter) locator.chapter = hmuRow.chapter;
  if (hmuRow.section_heading) locator.section = hmuRow.section_heading;
  return locator;
}

function buildHmuSourceRef(hmuRow, conceptId) {
  const page = hmuRow.printed_page ?? hmuRow.pdf_page;
  const hash = sha256(JSON.stringify({en: hmuRow.en, vi: hmuRow.vi, page, pdf_page: hmuRow.pdf_page})).slice(0, 16);
  return `HMU_2025:${page}:${conceptId}:${hash}`;
}

function substantiveSame(a, b) {
  const ka = asciiKey(a).replace(/^(?:cac|cau truc)\s+/g, '').replace(/\bben (phai|trai)\b/g, '$1');
  const kb = asciiKey(b).replace(/^(?:cac|cau truc)\s+/g, '').replace(/\bben (phai|trai)\b/g, '$1');
  return ka === kb;
}

function runStage3() {
  mkdirSync(OUT_STAGE3_DIR, {recursive: true});
  mkdirSync(join(ROOT, '.local'), {recursive: true});

  const atlas = readJson(ATLAS_PATH);
  const sourcesDoc = readJson(SOURCES_PATH);
  const hmuSource = (sourcesDoc.sources ?? []).find(s => s.id === 'HMU_2025');
  if (!hmuSource) throw new Error('HMU_2025 is not registered in data/terminology/sources.json');
  if (atlas.concepts.length !== TOTAL) throw new Error(`Expected ${TOTAL} atlas concepts`);

  // Ensure deterministic pre-Stage-3 baseline snapshot
  if (!existsSync(SNAPSHOT_PATH)) {
    const snap = {
      records: readJsonl(join(B2I_DIR, 'localization-records.jsonl')),
      summary: readJson(join(B2I_DIR, 'coverage-summary.json')),
      quality: readJsonl(join(B2I_DIR, 'quality-review.jsonl')),
    };
    writeJson(SNAPSHOT_PATH, snap);
  }
  const snapshot = readJson(SNAPSHOT_PATH);
  const preRecords = snapshot.records;
  if (preRecords.length !== TOTAL) throw new Error(`Snapshot must contain ${TOTAL} records`);

  const hmuRows = readJsonl(GLOSSARY_PATH);
  const hmuByEn = new Map();
  for (const row of hmuRows) {
    for (const enVal of [row.en, row.latin_or_alt]) {
      const k = normalizeEnglish(enVal);
      if (!k) continue;
      if (!hmuByEn.has(k)) hmuByEn.set(k, []);
      hmuByEn.get(k).push(row);
    }
  }

  const directMatchesLog = [];
  const conflictsAndVariantsLog = [];
  const changesLog = [];
  const nextRecords = [];
  const nextGenerated = [];
  const nextQuality = [];

  for (const pre of preRecords) {
    // 1. VERIFIED (841): NEVER overwrite or downgrade
    if (pre.evidenceStatus === 'VERIFIED') {
      const cloned = structuredClone(pre);
      nextRecords.push(cloned);
      const hmuMatch = findBestHmuMatch(pre.english, pre.vietnamese, hmuByEn);
      if (hmuMatch && !substantiveSame(pre.vietnamese, hmuMatch.cleaned)) {
        conflictsAndVariantsLog.push({
          category: 'VERIFIED_VS_HMU2025_DIFF',
          conceptId: pre.conceptId,
          english: pre.english,
          retainedVietnamese: pre.vietnamese,
          retainedStatus: 'VERIFIED',
          hmu2025Vietnamese: hmuMatch.cleaned,
          hmu2025RawVietnamese: hmuMatch.row.vi,
          hmu2025Locator: buildHmuLocator(hmuMatch.row),
          existingSources: unique((pre.provenance ?? []).map(p => p.sourceId)),
          resolution: 'VERIFIED_PRESERVED_NO_OVERWRITE',
        });
      }
      continue;
    }

    // 2. Existing PROVISIONAL_SOURCED (86)
    if (pre.evidenceStatus === 'PROVISIONAL_SOURCED') {
      const isConflictOrVariant = pre.sourceDisposition === 'SOURCE_CONFLICT' || pre.sourceDisposition === 'SOURCE_VARIANT';
      let hmuMatch = findBestHmuMatch(pre.english, pre.vietnamese, hmuByEn);
      if (!hmuMatch && pre.conceptId === 'FMA24499') {
        const navRows = (hmuByEn.get('navicular') ?? []).filter(r => /cổ chân|tarsal/i.test(`${r.chapter ?? ''} ${r.section_heading ?? ''}`));
        if (navRows.length > 0) {
          const navRow = navRows[0];
          const navClean = cleanHmuTerm(navRow.vi, pre.english);
          if (navClean) hmuMatch = {row: navRow, cleaned: navClean, matchType: 'EXACT_BONE_HMU_MATCH'};
        }
      }
      if (isConflictOrVariant) {
        const cloned = structuredClone(pre);
        if (hmuMatch) {
          const ref = buildHmuSourceRef(hmuMatch.row, pre.conceptId);
          cloned.sourceRefs = unique([...(cloned.sourceRefs ?? []), ref]);
          cloned.provenance = [
            ...(cloned.provenance ?? []),
            {
              sourceId: 'HMU_2025',
              sourceRevision: hmuSource.revision,
              sourceEdition: hmuSource.edition,
              locator: buildHmuLocator(hmuMatch.row),
            },
          ];
          if (!cloned.variants.some(v => v.toLocaleLowerCase('vi') === hmuMatch.cleaned.toLocaleLowerCase('vi'))) {
            cloned.variants = [...cloned.variants, hmuMatch.cleaned];
          }
          directMatchesLog.push({
            conceptId: pre.conceptId,
            english: pre.english,
            priorStatus: pre.evidenceStatus,
            newStatus: cloned.evidenceStatus,
            vietnamese: cloned.vietnamese,
            hmu2025Vietnamese: hmuMatch.cleaned,
            matchType: `${hmuMatch.matchType}_CORROBORATED_CONFLICT`,
            locator: buildHmuLocator(hmuMatch.row),
          });
        }
        // Apply user-adjudicated display & variant cleanup for corrupted/regional SOURCE_CONFLICT items
        if (pre.conceptId === 'FMA50723') {
          cloned.vietnamese = 'Tĩnh mạch';
          cloned.suppressedRawVariants = unique([...(cloned.suppressedRawVariants ?? []), ...cloned.variants.filter(v => v !== 'Tĩnh mạch')]);
          cloned.variants = ['Tĩnh mạch'];
        } else if (pre.conceptId === 'FMA22534') {
          cloned.vietnamese = 'Cơ duỗi các ngón chân dài';
          cloned.suppressedRawVariants = unique([...(cloned.suppressedRawVariants ?? []), ...cloned.variants.filter(v => v !== 'Cơ duỗi các ngón chân dài')]);
          cloned.variants = ['Cơ duỗi các ngón chân dài'];
        } else if (pre.conceptId === 'FMA24499') {
          cloned.vietnamese = 'Xương thuyền';
          cloned.variants = ['Xương thuyền', 'Xương ghe'];
        } else if (pre.conceptId === 'FMA9600') {
          cloned.vietnamese = 'Tuyến tiền liệt';
          cloned.suppressedRawVariants = unique([...(cloned.suppressedRawVariants ?? []), ...cloned.variants.filter(v => v !== 'Tuyến tiền liệt')]);
          cloned.variants = ['Tuyến tiền liệt'];
        }
        if (cloned.vietnamese !== pre.vietnamese || JSON.stringify(cloned.variants) !== JSON.stringify(pre.variants)) {
          changesLog.push({
            conceptId: pre.conceptId,
            english: pre.english,
            priorStatus: pre.evidenceStatus,
            newStatus: cloned.evidenceStatus,
            priorVietnamese: pre.vietnamese,
            newVietnamese: cloned.vietnamese,
            changeKind: 'CONFLICT_DISPLAY_CLEANUP',
          });
        }
        conflictsAndVariantsLog.push({
          category: pre.sourceDisposition,
          conceptId: pre.conceptId,
          english: pre.english,
          retainedVietnamese: cloned.vietnamese,
          retainedStatus: cloned.evidenceStatus,
          variants: cloned.variants,
          suppressedRawVariants: cloned.suppressedRawVariants ?? [],
          hmu2025Vietnamese: hmuMatch ? hmuMatch.cleaned : null,
          hmu2025Locator: hmuMatch ? buildHmuLocator(hmuMatch.row) : null,
          sources: unique((cloned.provenance ?? []).map(p => p.sourceId)),
          blockers: cloned.blockers,
          notes: pre.conceptId === 'FMA50723'
            ? 'Display fixed to "Tĩnh mạch" (HMU_2025 p.204); corrupted NVH2008 fragment "đình sau" suppressed from UI/search.'
            : pre.conceptId === 'FMA22534'
              ? 'Display fixed to "Cơ duỗi các ngón chân dài"; truncated fragment "các ngón chân dài" suppressed from UI/search.'
              : pre.conceptId === 'FMA24499'
                ? 'Display standardized to "Xương thuyền" (HMU_2025 p.78 & HMU2022); "Xương ghe" preserved in variants/search.'
                : pre.conceptId === 'FMA9600'
                  ? 'Display fixed to "Tuyến tiền liệt"; explanatory prose note suppressed from UI/search.'
                  : 'Preserved per user decision.',
        });
        nextRecords.push(cloned);
        continue;
      }

      // 77 NATIONAL_BODY_TERMS_2025 records: strip mechanical SNOMED wrapper
      const cleanedMoh = stripMohWrapper(pre.vietnamese);
      const updated = structuredClone(pre);
      updated.vietnamese = cleanedMoh;
      updated.variants = [cleanedMoh];
      if (Array.isArray(updated.componentEvidence) && updated.componentEvidence.length > 0) {
        updated.componentEvidence[0] = {
          ...updated.componentEvidence[0],
          snomedRawVietnamese: pre.vietnamese,
          vietnameseRealization: cleanedMoh,
        };
      }
      if (hmuMatch) {
        const ref = buildHmuSourceRef(hmuMatch.row, pre.conceptId);
        updated.sourceRefs = unique([...(updated.sourceRefs ?? []), ref]);
        updated.provenance = [
          ...(updated.provenance ?? []),
          {
            sourceId: 'HMU_2025',
            sourceRevision: hmuSource.revision,
            sourceEdition: hmuSource.edition,
            locator: buildHmuLocator(hmuMatch.row),
          },
        ];
        if (substantiveSame(cleanedMoh, hmuMatch.cleaned)) {
          updated.vietnamese = hmuMatch.cleaned;
          updated.variants = [hmuMatch.cleaned];
          updated.sourceDisposition = 'HMU_2025_AND_MOH_2025_ALIGNED';
        } else {
          updated.variants = unique([hmuMatch.cleaned, cleanedMoh]);
          updated.sourceDisposition = 'SOURCE_CONFLICT';
          updated.blockers = unique([...(updated.blockers ?? []), 'SOURCE_CONFLICT_PRESERVED_NO_WINNER']);
          updated.selectionRule = 'DETERMINISTIC_SOURCE_COUNT_LENGTH_INPUT_ORDER';
          conflictsAndVariantsLog.push({
            category: 'NEW_HMU2025_VS_MOH2025_CONFLICT',
            conceptId: pre.conceptId,
            english: pre.english,
            retainedVietnamese: updated.vietnamese,
            retainedStatus: updated.evidenceStatus,
            variants: updated.variants,
            hmu2025Vietnamese: hmuMatch.cleaned,
            hmu2025Locator: buildHmuLocator(hmuMatch.row),
            sources: unique((updated.provenance ?? []).map(p => p.sourceId)),
          });
        }
        directMatchesLog.push({
          conceptId: pre.conceptId,
          english: pre.english,
          priorStatus: pre.evidenceStatus,
          newStatus: updated.evidenceStatus,
          vietnamese: updated.vietnamese,
          hmu2025Vietnamese: hmuMatch.cleaned,
          matchType: hmuMatch.matchType,
          locator: buildHmuLocator(hmuMatch.row),
        });
      }
      if (updated.vietnamese !== pre.vietnamese) {
        changesLog.push({
          conceptId: pre.conceptId,
          english: pre.english,
          priorStatus: pre.evidenceStatus,
          newStatus: updated.evidenceStatus,
          priorVietnamese: pre.vietnamese,
          newVietnamese: updated.vietnamese,
          changeKind: hmuMatch ? 'MOH_WRAPPER_CLEANED_AND_HMU2025_MATCHED' : 'MOH_WRAPPER_CLEANED',
        });
      }
      nextRecords.push(updated);
      continue;
    }

    // 3. PROVISIONAL_TRANSLATED (2,505): Step 3.1 HMU_2025 direct match OR Step 3.2 repair
    const hmuMatch = findBestHmuMatch(pre.english, pre.vietnamese, hmuByEn);
    if (hmuMatch) {
      const ref = buildHmuSourceRef(hmuMatch.row, pre.conceptId);
      const locator = buildHmuLocator(hmuMatch.row);
      const promoted = {
        conceptId: pre.conceptId,
        english: pre.english,
        vietnamese: hmuMatch.cleaned,
        evidenceStatus: 'PROVISIONAL_SOURCED',
        translationMethod: 'SOURCE_CANDIDATE',
        sourceRefs: [ref],
        componentEvidence: [
          {
            componentEnglish: pre.english,
            vietnameseRealization: hmuMatch.cleaned,
            hmu2025RawVietnamese: hmuMatch.row.vi,
            printedPage: hmuMatch.row.printed_page ?? null,
            pdfPage: hmuMatch.row.pdf_page,
            chapter: hmuMatch.row.chapter ?? null,
            sectionHeading: hmuMatch.row.section_heading ?? null,
            matchType: hmuMatch.matchType,
            semanticRole: 'direct_hmu2025_source_term',
            sourceEvidenceIds: [ref],
          },
        ],
        compositionRuleId: null,
        blockers: unique([...(pre.blockers ?? []).filter(b => b !== 'NO_SAFE_TRANSLATION_CANDIDATE')]),
        variants: [hmuMatch.cleaned],
        verified: false,
        provenance: [
          {
            sourceId: 'HMU_2025',
            sourceRevision: hmuSource.revision,
            sourceEdition: hmuSource.edition,
            locator,
          },
        ],
        sourceDisposition: 'HMU_2025_DIRECT_MATCH',
        selectionRule: null,
      };
      directMatchesLog.push({
        conceptId: pre.conceptId,
        english: pre.english,
        priorStatus: pre.evidenceStatus,
        newStatus: promoted.evidenceStatus,
        priorVietnamese: pre.vietnamese,
        vietnamese: promoted.vietnamese,
        matchType: hmuMatch.matchType,
        locator,
      });
      changesLog.push({
        conceptId: pre.conceptId,
        english: pre.english,
        priorStatus: pre.evidenceStatus,
        newStatus: promoted.evidenceStatus,
        priorVietnamese: pre.vietnamese,
        newVietnamese: promoted.vietnamese,
        changeKind: 'HMU2025_DIRECT_MATCH_PROMOTED_TO_PROVISIONAL_SOURCED',
        locator,
      });
      nextRecords.push(promoted);
      continue;
    }

    // Step 3.2: Deterministic repair & lexicon standardization for remaining PROVISIONAL_TRANSLATED
    const repaired = repairProvisionalTranslated(pre, hmuByEn);
    const findings = qualityFindings(pre.english, repaired.vietnamese);
    const updated = {
      ...structuredClone(pre),
      vietnamese: repaired.vietnamese,
      verified: false,
      sourceRefs: [],
      provenance: [],
      qualityFindings: findings,
    };
    if (repaired.actions.length > 0) {
      updated.stage3QaRepairActions = repaired.actions;
      changesLog.push({
        conceptId: pre.conceptId,
        english: pre.english,
        priorStatus: pre.evidenceStatus,
        newStatus: updated.evidenceStatus,
        priorVietnamese: pre.vietnamese,
        newVietnamese: updated.vietnamese,
        changeKind: 'PROVISIONAL_TRANSLATED_QA_REPAIRED',
        actions: repaired.actions,
      });
    }
    nextRecords.push(updated);
    nextGenerated.push({
      conceptId: updated.conceptId,
      english: updated.english,
      vietnamese: updated.vietnamese,
      method: updated.generationMethod ?? 'BEST_EFFORT_TRANSLATION',
      components: updated.componentEvidence ?? [],
      ruleOrReasoningSummary: updated.ruleOrReasoningSummary ?? 'Composed and standardized under Stage 3 Vietnamese anatomical QA.',
      evidenceStatus: updated.evidenceStatus,
      generatedFromVerifiedLexicon: Boolean(updated.generatedFromVerifiedLexicon),
      sourceRefs: [],
      ...(repaired.actions.length ? {stage3QaRepairActions: repaired.actions} : {}),
    });
    nextQuality.push({
      conceptId: updated.conceptId,
      english: updated.english,
      vietnamese: updated.vietnamese,
      findings,
    });
  }

  // Recompute coverage-summary.json
  const statusCounts = Object.fromEntries(EVIDENCE_STATUSES.map(status => [status, nextRecords.filter(r => r.evidenceStatus === status).length]));
  const methodCounts = Object.fromEntries(TRANSLATION_METHODS.map(method => [method, nextRecords.filter(r => r.translationMethod === method).length]));
  const flaggedQuality = nextQuality.filter(item => item.findings.length > 0);
  const findingsCountMap = Object.fromEntries(
    unique(nextQuality.flatMap(item => item.findings)).map(code => [code, nextQuality.filter(item => item.findings.includes(code)).length]),
  );

  const summary = {
    schemaVersion: 'M04B2I-COVERAGE-SUMMARY-1',
    milestone: 'M04B2I-HMU2025-STAGE3',
    totalConcepts: TOTAL,
    processedConcepts: nextRecords.length,
    unclassifiedConcepts: nextRecords.filter(r => !EVIDENCE_STATUSES.includes(r.evidenceStatus)).length,
    primaryUiLocalizationClass: statusCounts,
    verified: statusCounts.VERIFIED,
    provisionalSourced: statusCounts.PROVISIONAL_SOURCED,
    provisionalTranslated: statusCounts.PROVISIONAL_TRANSLATED,
    noTranslationAvailable: statusCounts.NO_TRANSLATION_AVAILABLE,
    vietnameseUiCoverage: statusCounts.VERIFIED + statusCounts.PROVISIONAL_SOURCED + statusCounts.PROVISIONAL_TRANSLATED,
    vietnameseUiCoveragePercentage: Number((((statusCounts.VERIFIED + statusCounts.PROVISIONAL_SOURCED + statusCounts.PROVISIONAL_TRANSLATED) / TOTAL) * 100).toFixed(2)),
    translationMethods: methodCounts,
    generatedByComponentComposition: nextRecords.filter(r => r.evidenceStatus === 'PROVISIONAL_TRANSLATED' && r.generationMethod === 'COMPONENT_COMPOSITION').length,
    generatedByBestEffortTranslation: nextRecords.filter(r => r.evidenceStatus === 'PROVISIONAL_TRANSLATED' && r.generationMethod !== 'COMPONENT_COMPOSITION').length,
    sourceConflicts: nextRecords.filter(r => r.sourceDisposition === 'SOURCE_CONFLICT').length,
    sourceVariants: nextRecords.filter(r => r.sourceDisposition === 'SOURCE_VARIANT').length,
    hmu2025DirectMatched: directMatchesLog.length,
    englishOnlyFallback: statusCounts.NO_TRANSLATION_AVAILABLE,
    quality: {
      generatedRecords: nextGenerated.length,
      flaggedRecords: flaggedQuality.length,
      findings: findingsCountMap,
      checks: QUALITY_CHECKS,
    },
    productionSafety: {
      searchableVietnamese: 0,
      sourceVerified: 0,
      medicallyReviewed: 0,
      releaseEligible: 0,
      release: 'UNRELEASED',
    },
    policy: {
      historicalM04B2GAndM04B2HImmutable: true,
      verifiedImmutable: true,
      generatedSourceRefs: [],
      generatedVerified: false,
      conflictSelectionRule: 'DETERMINISTIC_SOURCE_COUNT_LENGTH_INPUT_ORDER',
      releasePromotion: false,
    },
  };

  // Write refreshed m04b2i catalog files
  const catalog = {
    schemaVersion: 'M04B2I-LOCALIZATION-CATALOG-1',
    milestone: 'M04B2I-HMU2025-STAGE3',
    totalConcepts: nextRecords.length,
    records: nextRecords,
  };
  writeJsonl(join(B2I_DIR, 'localization-records.jsonl'), nextRecords);
  writeJson(join(B2I_DIR, 'localization-catalog.json'), catalog);
  writeJsonl(join(B2I_DIR, 'provisional-translations.jsonl'), nextGenerated);
  writeJsonl(join(B2I_DIR, 'quality-review.jsonl'), nextQuality);
  writeJson(join(B2I_DIR, 'coverage-summary.json'), summary);

  const b2iManifestPath = join(B2I_DIR, 'run-manifest.json');
  const existingManifest = readJson(b2iManifestPath);
  const outputNames = ['localization-records.jsonl', 'localization-catalog.json', 'provisional-translations.jsonl', 'quality-review.jsonl', 'coverage-summary.json'];
  const refreshedManifest = {
    ...existingManifest,
    milestone: 'M04B2I-HMU2025-STAGE3',
    outputHashes: Object.fromEntries(outputNames.map(name => [`data/terminology/research/m04b2i/${name}`, sha256File(join(B2I_DIR, name))])),
    accounting: summary,
    hmu2025Stage3Overlay: {
      sourceId: 'HMU_2025',
      sourceRevision: hmuSource.revision,
      glossaryPath: '.local-sources/hmu-2025-glossary.jsonl',
      glossarySha256: sha256File(GLOSSARY_PATH),
      directMatchesCount: directMatchesLog.length,
      conflictsAndVariantsCount: conflictsAndVariantsLog.length,
      totalChangesCount: changesLog.length,
      verifiedOverwrites: 0,
    },
  };
  writeJson(b2iManifestPath, refreshedManifest);

  // Priority 3-group audit summary (Skeletal, Muscular, Core Organs)
  const partToSystem = new Map((atlas.parts ?? []).map(p => [p.id, p.system]));
  const conceptSystems = new Map();
  for (const c of atlas.concepts) {
    conceptSystems.set(c.id, unique((c.elements ?? []).map(eid => partToSystem.get(eid)).filter(Boolean)));
  }
  const byId = new Map(nextRecords.map(r => [r.conceptId, r]));
  const systemStats = sys => {
    const recs = atlas.concepts.filter(c => conceptSystems.get(c.id).includes(sys)).map(c => byId.get(c.id));
    return {
      partCount: (atlas.parts ?? []).filter(p => p.system === sys).length,
      conceptCount: recs.length,
      byStatus: Object.fromEntries(EVIDENCE_STATUSES.map(st => [st, recs.filter(r => r.evidenceStatus === st).length])),
      hmu2025DirectCount: recs.filter(r => (r.provenance ?? []).some(p => p.sourceId === 'HMU_2025')).length,
      qaFlaggedCount: recs.filter(r => (r.qualityFindings ?? []).length > 0).length,
    };
  };
  const coreOrganNames = ['heart', 'lung', 'right lung', 'left lung', 'liver', 'kidney', 'right kidney', 'left kidney', 'brain', 'cerebrum', 'cerebellum', 'brainstem', 'stomach', 'trachea'];
  const coreOrgansAudit = coreOrganNames.map(name => {
    const rec = nextRecords.find(r => r.english.toLocaleLowerCase('en') === name);
    return rec ? {
      conceptId: rec.conceptId,
      english: rec.english,
      vietnamese: rec.vietnamese,
      evidenceStatus: rec.evidenceStatus,
      sources: unique((rec.provenance ?? []).map(p => p.sourceId)),
    } : null;
  }).filter(Boolean);

  const stage3Summary = {
    schemaVersion: 'HMU2025-STAGE3-SUMMARY-1',
    before: {
      primaryUiLocalizationClass: snapshot.summary.primaryUiLocalizationClass,
      qualityFlaggedRecords: snapshot.quality.filter(q => (q.findings ?? []).length > 0).length,
      qualityFindings: snapshot.summary.quality.findings,
    },
    after: {
      primaryUiLocalizationClass: statusCounts,
      translationMethods: methodCounts,
      qualityFlaggedRecords: flaggedQuality.length,
      qualityFindings: findingsCountMap,
      hmu2025DirectMatched: directMatchesLog.length,
      hmu2025PromotedToProvisionalSourced: directMatchesLog.filter(d => d.priorStatus === 'PROVISIONAL_TRANSLATED').length,
      mohWrapperCleanedCount: changesLog.filter(c => c.changeKind.startsWith('MOH_WRAPPER_CLEANED')).length,
      provisionalTranslatedRepairedCount: changesLog.filter(c => c.changeKind === 'PROVISIONAL_TRANSLATED_QA_REPAIRED').length,
      verifiedOverwrites: 0,
      sourceConflictsTotal: summary.sourceConflicts,
      sourceVariantsTotal: summary.sourceVariants,
      verifiedVsHmu2025DiffCount: conflictsAndVariantsLog.filter(c => c.category === 'VERIFIED_VS_HMU2025_DIFF').length,
    },
    priorityGroups: {
      skeletal: systemStats('skeletal'),
      muscular: systemStats('muscular'),
      coreOrgans: coreOrgansAudit,
    },
  };

  writeJsonl(join(OUT_STAGE3_DIR, 'hmu2025-direct-matches.jsonl'), directMatchesLog);
  writeJsonl(join(OUT_STAGE3_DIR, 'hmu2025-conflicts-and-variants.jsonl'), conflictsAndVariantsLog);
  writeJsonl(join(OUT_STAGE3_DIR, 'stage3-changes.jsonl'), changesLog);
  writeJson(join(OUT_STAGE3_DIR, 'stage3-summary.json'), stage3Summary);

  return stage3Summary;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const result = runStage3();
  console.log(JSON.stringify(result, null, 2));
}

export {runStage3};
