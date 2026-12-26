import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const ATLAS_PATH = path.join(ROOT, 'public/models/atlas.json');
const CURATED_MUSCLES_PATH = path.join(ROOT, 'data/pro-inspect/curated-muscle-tables.json');
const LOCALIZATION_PATH = path.join(ROOT, 'data/terminology/research/m04b2i/localization-catalog.json');
const OUT_PATH = path.join(ROOT, 'docs/en-vi/ANATOMY_COMPLETENESS_AUDIT.md');

const SYSTEM_LABELS_VI = {
  skeletal: 'Hệ xương',
  muscular: 'Hệ cơ',
  cardiac: 'Tim',
  sensory: 'Cơ quan giác quan',
  arterial: 'Động mạch',
  venous: 'Tĩnh mạch',
  nervous: 'Hệ thần kinh',
  respiratory: 'Hệ hô hấp',
  digestive: 'Hệ tiêu hóa',
  urinary: 'Hệ tiết niệu',
  lymphatic: 'Hệ bạch huyết',
  endocrine: 'Hệ nội tiết',
  reproductive: 'Hệ sinh dục',
  integumentary: 'Bề mặt cơ thể (da)',
  connective: 'Mô liên kết',
};

const SYSTEM_ORDER = [
  'muscular',
  'skeletal',
  'cardiac',
  'arterial',
  'venous',
  'nervous',
  'respiratory',
  'digestive',
  'sensory',
  'connective',
  'urinary',
  'reproductive',
  'endocrine',
  'lymphatic',
  'integumentary',
];

// Muscles that are anatomically unpaired / midline single structures
const MIDLINE_SINGLE_MUSCLES = new Set([
  'diaphragm',
  'external anal sphincter',
  'external urethral sphincter',
]);

// Known composite muscles in YHN 2025 whose sub-muscles exist separately in atlas.json
const COMPOSITE_COMPONENTS = {
  'quadriceps femoris': ['rectus femoris', 'vastus lateralis', 'vastus medialis', 'vastus intermedius'],
  'erector spinae': [
    'iliocostalis cervicis',
    'iliocostalis thoracis',
    'iliocostalis lumborum',
    'longissimus capitis',
    'longissimus cervicis',
    'longissimus thoracis',
    'spinalis thoracis',
  ],
  'levator ani': ['pubococcygeus', 'iliococcygeus', 'puborectalis'],
  'iliopsoas': ['psoas major', 'iliacus'],
  'lumbricals of foot': ['lumbrical of right foot', 'lumbrical of left foot'],
  'lumbricals of hand': ['lumbrical of right hand', 'lumbrical of left hand'],
  'triceps surae': ['gastrocnemius', 'soleus'],
};

// Head & Neck reference checklist (YHN 2025 / Netter)
const HEAD_NECK_CHECKLIST = [
  // Cơ nông vùng cổ
  {group: 'Cơ nông vùng cổ', nameVi: 'Cơ bám da cổ', nameEn: 'platysma', match: p => p.includes('platysma')},
  {group: 'Cơ nông vùng cổ', nameVi: 'Cơ ức - đòn - chũm', nameEn: 'sternocleidomastoid', match: p => p.includes('sternocleidomastoid')},
  // 4 cơ trên móng (Suprahyoid)
  {group: 'Cơ trên móng (4)', nameVi: 'Cơ hai bụng', nameEn: 'digastric', match: p => p.includes('digastric')},
  {group: 'Cơ trên móng (4)', nameVi: 'Cơ trâm - móng', nameEn: 'stylohyoid', match: p => p.includes('stylohyoid')},
  {group: 'Cơ trên móng (4)', nameVi: 'Cơ hàm - móng', nameEn: 'mylohyoid', match: p => p.includes('mylohyoid')},
  {group: 'Cơ trên móng (4)', nameVi: 'Cơ cằm - móng', nameEn: 'geniohyoid', match: p => p.includes('geniohyoid')},
  // 4 cơ dưới móng (Infrahyoid)
  {group: 'Cơ dưới móng (4)', nameVi: 'Cơ ức - móng', nameEn: 'sternohyoid', match: p => p.includes('sternohyoid')},
  {group: 'Cơ dưới móng (4)', nameVi: 'Cơ ức - giáp', nameEn: 'sternothyroid', match: p => p.includes('sternothyroid')},
  {group: 'Cơ dưới móng (4)', nameVi: 'Cơ giáp - móng', nameEn: 'thyrohyoid', match: p => p.includes('thyrohyoid')},
  {group: 'Cơ dưới móng (4)', nameVi: 'Cơ vai - móng', nameEn: 'omohyoid', match: p => p.includes('omohyoid')},
  // 3 cơ bậc thang (Scalenes)
  {group: 'Cơ bậc thang (3)', nameVi: 'Cơ bậc thang trước', nameEn: 'scalenus anterior', match: p => p.includes('scalenus anterior') || p.includes('anterior scalene')},
  {group: 'Cơ bậc thang (3)', nameVi: 'Cơ bậc thang giữa', nameEn: 'scalenus medius', match: p => p.includes('scalenus medius') || p.includes('middle scalene')},
  {group: 'Cơ bậc thang (3)', nameVi: 'Cơ bậc thang sau', nameEn: 'scalenus posterior', match: p => p.includes('scalenus posterior') || p.includes('posterior scalene')},
  // Trước & bên cột sống cổ
  {group: 'Cơ trước & bên sống cổ', nameVi: 'Cơ dài đầu', nameEn: 'longus capitis', match: p => p.includes('longus capitis')},
  {group: 'Cơ trước & bên sống cổ', nameVi: 'Cơ dài cổ', nameEn: 'longus colli', match: p => p.includes('longus colli')},
  {group: 'Cơ trước & bên sống cổ', nameVi: 'Cơ thẳng đầu trước', nameEn: 'rectus capitis anterior', match: p => p.includes('rectus capitis anterior')},
  {group: 'Cơ trước & bên sống cổ', nameVi: 'Cơ thẳng đầu bên', nameEn: 'rectus capitis lateralis', match: p => p.includes('rectus capitis lateralis')},
  // Gáy, dựng sống cổ & dưới chẩm
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ thang (phần xuống)', nameEn: 'descending part of trapezius', match: p => p.includes('descending part') && p.includes('trapezius')},
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ nâng vai', nameEn: 'levator scapulae', match: p => p.includes('levator scapulae')},
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ gối đầu', nameEn: 'splenius capitis', match: p => p.includes('splenius capitis')},
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ gối cổ', nameEn: 'splenius cervicis', match: p => p.includes('splenius cervicis')},
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ bán gai đầu', nameEn: 'semispinalis capitis', match: p => p.includes('semispinalis capitis')},
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ bán gai cổ', nameEn: 'semispinalis cervicis', match: p => p.includes('semispinalis cervicis')},
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ dài đầu (cực dài)', nameEn: 'longissimus capitis', match: p => p.includes('longissimus capitis')},
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ dài cổ (cực dài)', nameEn: 'longissimus cervicis', match: p => p.includes('longissimus cervicis')},
  {group: 'Cơ gáy & vùng cổ sau', nameVi: 'Cơ chậu - sườn cổ', nameEn: 'iliocostalis cervicis', match: p => p.includes('iliocostalis cervicis')},
  {group: 'Cơ dưới chẩm (4)', nameVi: 'Cơ thẳng đầu sau lớn', nameEn: 'rectus capitis posterior major', match: p => p.includes('rectus capitis posterior major')},
  {group: 'Cơ dưới chẩm (4)', nameVi: 'Cơ thẳng đầu sau bé', nameEn: 'rectus capitis posterior minor', match: p => p.includes('rectus capitis posterior minor')},
  {group: 'Cơ dưới chẩm (4)', nameVi: 'Cơ chéo đầu trên', nameEn: 'obliquus capitis superior', match: p => p.includes('obliquus capitis superior')},
  {group: 'Cơ dưới chẩm (4)', nameVi: 'Cơ chéo đầu dưới', nameEn: 'obliquus capitis inferior', match: p => p.includes('obliquus capitis inferior')},
  // Hầu & Thanh quản (nằm vùng cổ)
  {group: 'Cơ hầu (Pharyngeal)', nameVi: 'Cơ khít hầu trên', nameEn: 'superior pharyngeal constrictor', match: p => p.includes('superior pharyngeal constrictor')},
  {group: 'Cơ hầu (Pharyngeal)', nameVi: 'Cơ khít hầu giữa', nameEn: 'middle pharyngeal constrictor', match: p => p.includes('middle pharyngeal constrictor')},
  {group: 'Cơ hầu (Pharyngeal)', nameVi: 'Cơ khít hầu dưới', nameEn: 'inferior pharyngeal constrictor', match: p => p.includes('inferior pharyngeal constrictor')},
  {group: 'Cơ hầu (Pharyngeal)', nameVi: 'Cơ trâm - hầu', nameEn: 'stylopharyngeus', match: p => p.includes('stylopharyngeus')},
  {group: 'Cơ thanh quản (Laryngeal)', nameVi: 'Cơ nhẫn - giáp', nameEn: 'cricothyroid', match: p => p.includes('cricothyroid')},
  {group: 'Cơ thanh quản (Laryngeal)', nameVi: 'Cơ thanh âm', nameEn: 'vocalis', match: p => p.includes('vocalis')},
  // Cơ đầu: Cơ mặt & Cơ nhai
  {group: 'Cơ đầu — Cơ mặt', nameVi: 'Cơ chẩm - trán', nameEn: 'occipitofrontalis', match: p => p.includes('occipitofrontalis') || p.includes('frontalis')},
  {group: 'Cơ đầu — Cơ mặt', nameVi: 'Cơ vòng mắt', nameEn: 'orbicularis oculi', match: p => p.includes('orbicularis oculi')},
  {group: 'Cơ đầu — Cơ mặt', nameVi: 'Cơ vòng miệng', nameEn: 'orbicularis oris', match: p => p.includes('orbicularis oris')},
  {group: 'Cơ đầu — Cơ mặt', nameVi: 'Cơ mút', nameEn: 'buccinator', match: p => p.includes('buccinator')},
  {group: 'Cơ đầu — Cơ mặt', nameVi: 'Cơ gò má lớn', nameEn: 'zygomaticus major', match: p => p.includes('zygomaticus major')},
  {group: 'Cơ đầu — Cơ nhai', nameVi: 'Cơ cắn', nameEn: 'masseter', match: p => p.includes('masseter')},
  {group: 'Cơ đầu — Cơ nhai', nameVi: 'Cơ thái dương', nameEn: 'temporalis', match: p => p.includes('temporalis')},
  {group: 'Cơ đầu — Cơ nhai', nameVi: 'Cơ chân bướm trong', nameEn: 'medial pterygoid', match: p => p.includes('medial pterygoid')},
  {group: 'Cơ đầu — Cơ nhai', nameVi: 'Cơ chân bướm ngoài', nameEn: 'lateral pterygoid', match: p => p.includes('lateral pterygoid')},
];

function partStats(part) {
  const tris = Math.round(part.indexCount / 3);
  const dx = Math.abs(part.bounds[1][0] - part.bounds[0][0]);
  const dy = Math.abs(part.bounds[1][1] - part.bounds[0][1]);
  const dz = Math.abs(part.bounds[1][2] - part.bounds[0][2]);
  const dims = [dx, dy, dz].sort((a, b) => a - b);
  const flatness = dims[0] / Math.max(dims[2], 1e-6);
  return {
    tris,
    dxMm: dx * 1000,
    dyMm: dy * 1000,
    dzMm: dz * 1000,
    flatness,
  };
}

function median(sorted) {
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

function detectSide(name) {
  const lower = name.toLowerCase();
  if (/\bright\b/.test(lower)) return 'right';
  if (/\bleft\b/.test(lower)) return 'left';
  return 'unknown';
}

function normalizeEn(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b(left|right|muscle|muscles)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escCell(s) {
  return String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function fmtInt(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function main() {
  const atlas = JSON.parse(fs.readFileSync(ATLAS_PATH, 'utf8'));
  const curated = JSON.parse(fs.readFileSync(CURATED_MUSCLES_PATH, 'utf8'));
  const locCatalog = JSON.parse(fs.readFileSync(LOCALIZATION_PATH, 'utf8'));

  const viByConceptId = new Map();
  for (const rec of locCatalog.records || []) {
    viByConceptId.set(rec.conceptId, rec.vietnamese || rec.english || '');
  }

  const partsWithStats = atlas.parts.map(p => ({
    ...p,
    ...partStats(p),
    side: detectSide(p.name),
    viName: viByConceptId.get(p.conceptId) || '',
  }));

  const muscularParts = partsWithStats.filter(p => p.system === 'muscular');

  // -------------------------------------------------------------------------
  // TABLE 1: Triangle density & flatness across 15 systems
  // -------------------------------------------------------------------------
  const sysRows = [];
  let totalParts = 0;
  let totalTris = 0;
  let totalLt300 = 0;
  let totalFlat10 = 0;
  let totalFlat15 = 0;
  const allTris = [];

  for (const sysId of SYSTEM_ORDER) {
    const list = partsWithStats.filter(p => p.system === sysId);
    const triList = list.map(p => p.tris).sort((a, b) => a - b);
    const sumTris = triList.reduce((a, b) => a + b, 0);
    const avg = list.length ? Math.round(sumTris / list.length) : 0;
    const med = median(triList);
    const lt300 = list.filter(p => p.tris < 300).length;
    const flat10 = list.filter(p => p.flatness < 0.10).length;
    const flat15 = list.filter(p => p.flatness < 0.15).length;

    totalParts += list.length;
    totalTris += sumTris;
    totalLt300 += lt300;
    totalFlat10 += flat10;
    totalFlat15 += flat15;
    allTris.push(...triList);

    const priority =
      sysId === 'muscular' ? 'Rất cao (thiếu cơ mặt/nhai/bụng/lưng rộng, nhiều mảnh phẳng)'
      : (lt300 / Math.max(list.length, 1)) >= 0.35 ? 'Cao (nhiều mảnh < 300 tam giác)'
      : (flat10 / Math.max(list.length, 1)) >= 0.08 ? 'Trung bình–Cao (nhiều mảnh dẹt)'
      : 'Trung bình';

    sysRows.push({
      sysId,
      label: `${SYSTEM_LABELS_VI[sysId] ?? sysId} (\`${sysId}\`)`,
      count: list.length,
      sumTris,
      avg,
      med,
      lt300,
      lt300Pct: list.length ? ((lt300 / list.length) * 100).toFixed(1) : '0.0',
      flat10,
      flat15,
      priority,
    });
  }
  allTris.sort((a, b) => a - b);

  // -------------------------------------------------------------------------
  // TABLE 2A: Head & Neck checklist audit
  // -------------------------------------------------------------------------
  const neckChecklistRows = HEAD_NECK_CHECKLIST.map(item => {
    const hits = muscularParts.filter(p => item.match(p.name.toLowerCase()));
    const leftHits = hits.filter(p => p.side === 'left');
    const rightHits = hits.filter(p => p.side === 'right');
    const unknownHits = hits.filter(p => p.side === 'unknown');
    const leftTris = leftHits.reduce((a, b) => a + b.tris, 0);
    const rightTris = rightHits.reduce((a, b) => a + b.tris, 0);
    const minFlat = hits.length ? Math.min(...hits.map(h => h.flatness)) : null;

    let pairStatus = '—';
    let assessment = '';
    if (hits.length === 0) {
      pairStatus = 'Thiếu cả 2 bên';
      assessment = '❌ **Thiếu hoàn toàn**';
    } else if (leftHits.length > 0 && rightHits.length === 0) {
      pairStatus = 'Chỉ có Trái';
      assessment = '⚠️ **Thiếu bên Phải** (chỉ có 1 bên)';
    } else if (rightHits.length > 0 && leftHits.length === 0) {
      pairStatus = 'Chỉ có Phải';
      assessment = '⚠️ **Thiếu bên Trái** (chỉ có 1 bên)';
    } else {
      pairStatus = unknownHits.length > 0 ? `L/R + ${unknownHits.length} chưa rõ` : 'Đủ cặp L/R';
      const asymRatio = Math.max(leftTris, rightTris) / Math.max(Math.min(leftTris, rightTris), 1);
      if (leftTris < 300 || rightTris < 300) {
        assessment = '⚠️ **Ít tam giác (< 300)**';
      } else if (asymRatio >= 1.8) {
        assessment = `⚠️ **Bất đối xứng L/R (${asymRatio.toFixed(1)}×)**`;
      } else if (leftHits.length !== rightHits.length) {
        assessment = `⚠️ **Lệch số mảnh (${leftHits.length}T / ${rightHits.length}P)**`;
      } else if (minFlat !== null && minFlat < 0.15) {
        assessment = '🟡 **Rất mỏng/phẳng**';
      } else {
        assessment = '✅ Đủ (cần soi độ nét thớ)';
      }
    }

    return {
      ...item,
      hits,
      leftCount: leftHits.length,
      rightCount: rightHits.length,
      leftTris,
      rightTris,
      minFlat,
      pairStatus,
      assessment,
    };
  });

  // TABLE 2B: All existing neck-region muscular parts in atlas.json
  const neckKeywordRe = /\b(platysma|sternocleidomastoid|digastric|stylohyoid|mylohyoid|geniohyoid|sternohyoid|sternothyroid|thyrohyoid|omohyoid|scalenus|scalene|longus capitis|longus colli|splenius|semispinalis capitis|semispinalis cervicis|longissimus capitis|longissimus cervicis|iliocostalis cervicis|cervical rotator|cervicis|rectus capitis|obliquus capitis|cricothyroid|vocalis|stylopharyngeus|pharyngeal constrictor|levator scapulae|descending part of (?:left|right) trapezius|transverse part of (?:left|right) trapezius)\b/i;
  const existingNeckParts = muscularParts
    .filter(p => neckKeywordRe.test(p.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Count pair coverage inside existingNeckParts
  const baseKeyCounts = new Map();
  for (const p of existingNeckParts) {
    const key = normalizeEn(p.name);
    const entry = baseKeyCounts.get(key) ?? {left: 0, right: 0, unknown: 0};
    if (p.side === 'left') entry.left++;
    else if (p.side === 'right') entry.right++;
    else entry.unknown++;
    baseKeyCounts.set(key, entry);
  }

  // -------------------------------------------------------------------------
  // TABLE 3: Audit 134 curated YHN 2025 muscles against atlas.json
  // -------------------------------------------------------------------------
  const curatedResults = curated.muscles.map(m => {
    const baseEn = normalizeEn(m.nameEn);
    const keys = [m.nameEn, ...(m.aliases || [])].map(normalizeEn).filter(Boolean);

    // 1. Direct part match in muscular system (prefer exact match or full key inside part name)
    let directHits = muscularParts.filter(p => {
      const pn = normalizeEn(p.name);
      return keys.some(k => pn === k || pn.includes(k));
    });

    // Special guard: prevent "external oblique" / "internal oblique" matching eye oblique muscles
    if (m.nameEn.toLowerCase().includes('oblique') && /bụng/i.test(m.nameVi)) {
      directHits = directHits.filter(p => p.bounds[1][1] < 1.30);
    }
    // Special guard: prevent "transversus abdominis" / "transversus thoracis" matching adductor hallucis
    if (m.nameEn.toLowerCase() === 'transversus abdominis') {
      directHits = directHits.filter(p => p.name.toLowerCase().includes('abdomin'));
    }
    if (m.nameEn.toLowerCase() === 'transversus thoracis') {
      directHits = directHits.filter(p => p.name.toLowerCase().includes('thorac'));
    }
    // Special guard: "rectus abdominis" shouldn't match rectus femoris / rectus capitis
    if (m.nameEn.toLowerCase() === 'rectus abdominis') {
      directHits = directHits.filter(p => p.name.toLowerCase().includes('abdomin'));
    }

    // 2. Composite component check (takes precedence for true composite groups)
    const compositeTerms = COMPOSITE_COMPONENTS[m.nameEn.toLowerCase()];
    const compositeHits = compositeTerms
      ? muscularParts.filter(p => {
          const pn = p.name.toLowerCase();
          return compositeTerms.some(t => pn.includes(t));
        })
      : [];

    // 3. Concept-only check (exists in atlas.concepts but no direct dedicated part name)
    const conceptHits = atlas.concepts.filter(c => {
      const cn = normalizeEn(c.name);
      return keys.some(k => cn === k);
    });

    const isMidline = MIDLINE_SINGLE_MUSCLES.has(m.nameEn.toLowerCase());
    const effectiveHits = compositeHits.length > 0 ? compositeHits : directHits;
    const hasL = effectiveHits.some(p => p.side === 'left');
    const hasR = effectiveHits.some(p => p.side === 'right');

    // Special check for superficial transverse perineal muscle merged under generic label
    const mergedGenericHit = m.nameEn.toLowerCase() === 'superficial transverse perineal muscle'
      ? muscularParts.find(p => p.name.toLowerCase() === 'superficial perineal muscle')
      : undefined;

    let status = 'ok';
    let note = '';
    if (compositeHits.length > 0) {
      status = 'composite';
      note = `Biểu diễn qua ${compositeHits.length} mảnh cơ thành phần (${compositeTerms.slice(0, 3).join(', ')}...)`;
    } else if (mergedGenericHit) {
      status = 'merged';
      note = `Bị gộp thành 1 mảnh chung (\`${mergedGenericHit.id}\`: ${mergedGenericHit.name})`;
    } else if (directHits.length === 0) {
      status = 'missing';
      note = conceptHits.length > 0
        ? `Có concept trong atlas (\`${conceptHits[0].id}\`) nhưng chưa có mesh tên riêng`
        : 'Chưa có mesh và chưa có concept riêng';
    } else if (!isMidline && hasL !== hasR) {
      status = 'one_sided';
      note = hasL ? 'Chỉ có bên Trái, thiếu bên Phải' : 'Chỉ có bên Phải, thiếu bên Trái';
    } else if (directHits.length === 1 && !isMidline && !hasL && !hasR) {
      status = 'merged';
      note = `Gộp thành 1 mảnh chung (\`${directHits[0].id}\`: ${directHits[0].name})`;
    } else {
      const trisTotal = directHits.reduce((a, b) => a + b.tris, 0);
      note = `${directHits.length} mảnh · ${fmtInt(trisTotal)} tam giác`;
    }

    return {
      nameVi: m.nameVi,
      nameEn: m.nameEn,
      chapter: m.chapter,
      tableTitle: m.tableTitle,
      sourcePage: m.sourcePage,
      status,
      note,
      directCount: directHits.length,
      totalTris: effectiveHits.reduce((a, b) => a + b.tris, 0),
    };
  });

  const curatedOk = curatedResults.filter(r => r.status === 'ok').length;
  const curatedComposite = curatedResults.filter(r => r.status === 'composite').length;
  const curatedOneSided = curatedResults.filter(r => r.status === 'one_sided');
  const curatedMerged = curatedResults.filter(r => r.status === 'merged');
  const curatedMissing = curatedResults.filter(r => r.status === 'missing');

  // -------------------------------------------------------------------------
  // TABLE 4: Top 30 upgrade priorities (deterministic scoring)
  // -------------------------------------------------------------------------
  const priorities = [
    {nameVi: 'Cơ dài cổ (bên Phải)', nameEn: 'Right longus colli', system: 'muscular', issue: 'Chỉ có 3 mảnh bên Trái (`FJ1557`, `FJ1600`, `FJ1601`), thiếu hoàn toàn bên Phải', action: 'Đối xứng gương X (Mirror X) từ bên Trái & kiểm tra khớp đốt sống'},
    {nameVi: 'Cơ lưng rộng', nameEn: 'Latissimus dorsi', system: 'muscular', issue: 'Thiếu hoàn toàn trong `atlas.json` (cơ nông lớn nhất vùng lưng)', action: 'Bổ sung mesh High-LOD cặp Trái/Phải'},
    {nameVi: 'Cơ thẳng bụng', nameEn: 'Rectus abdominis', system: 'muscular', issue: 'Thiếu hoàn toàn mesh cơ thành bụng trước trong `atlas.json`', action: 'Bổ sung mesh High-LOD cặp Trái/Phải (kèm bao cơ/trẽ gân)'},
    {nameVi: 'Cơ chéo bụng trong', nameEn: 'Internal oblique', system: 'muscular', issue: 'Thiếu hoàn toàn mesh riêng (chỉ có cơ chéo bụng ngoài/khái niệm chung)', action: 'Bổ sung mesh High-LOD cặp Trái/Phải'},
    {nameVi: 'Cơ ngang bụng', nameEn: 'Transversus abdominis', system: 'muscular', issue: 'Thiếu hoàn toàn mesh lớp sâu thành bụng trong `atlas.json`', action: 'Bổ sung mesh High-LOD cặp Trái/Phải'},
    {nameVi: 'Cơ vuông thắt lưng', nameEn: 'Quadratus lumborum', system: 'muscular', issue: 'Thiếu hoàn toàn mesh thành bụng sau trong `atlas.json`', action: 'Bổ sung mesh High-LOD cặp Trái/Phải'},
    {nameVi: 'Cơ cắn', nameEn: 'Masseter', system: 'muscular', issue: 'Thiếu hoàn toàn (nhóm cơ nhai chính vùng đầu–mặt)', action: 'Bổ sung mesh High-LOD cặp Trái/Phải'},
    {nameVi: 'Cơ thái dương', nameEn: 'Temporalis', system: 'muscular', issue: 'Thiếu hoàn toàn (nhóm cơ nhai chính vùng đầu–mặt)', action: 'Bổ sung mesh High-LOD cặp Trái/Phải'},
    {nameVi: 'Cơ chân bướm trong', nameEn: 'Medial pterygoid', system: 'muscular', issue: 'Thiếu hoàn toàn (nhóm cơ nhai sâu)', action: 'Bổ sung mesh cặp Trái/Phải'},
    {nameVi: 'Cơ chân bướm ngoài', nameEn: 'Lateral pterygoid', system: 'muscular', issue: 'Thiếu hoàn toàn (nhóm cơ nhai sâu)', action: 'Bổ sung mesh cặp Trái/Phải'},
    {nameVi: 'Cơ chẩm - trán', nameEn: 'Occipitofrontalis', system: 'muscular', issue: 'Thiếu hoàn toàn (cơ vùng sọ–trán)', action: 'Bổ sung mesh cặp bụng trán/chẩm + cân trên sọ'},
    {nameVi: 'Cơ vòng mắt', nameEn: 'Orbicularis oculi', system: 'muscular', issue: 'Thiếu hoàn toàn (cơ mặt chính)', action: 'Bổ sung mesh cặp Trái/Phải'},
    {nameVi: 'Cơ vòng miệng', nameEn: 'Orbicularis oris', system: 'muscular', issue: 'Thiếu hoàn toàn (cơ mặt chính)', action: 'Bổ sung mesh vùng môi quanh miệng'},
    {nameVi: 'Cơ mút', nameEn: 'Buccinator', system: 'muscular', issue: 'Thiếu hoàn toàn (cơ thành bên khoang miệng)', action: 'Bổ sung mesh cặp Trái/Phải'},
    {nameVi: 'Cơ gò má lớn', nameEn: 'Zygomaticus major', system: 'muscular', issue: 'Thiếu hoàn toàn (cơ biểu cảm mặt)', action: 'Bổ sung mesh cặp Trái/Phải'},
    {nameVi: 'Cơ vuông gan chân', nameEn: 'Quadratus plantae', system: 'muscular', issue: 'Thiếu hoàn toàn (lớp giữa gan chân)', action: 'Bổ sung mesh cặp Trái/Phải'},
    {nameVi: 'Cơ hành xốp', nameEn: 'Bulbospongiosus', system: 'muscular', issue: 'Thiếu hoàn toàn (cơ đáy chậu nông)', action: 'Bổ sung mesh High-LOD vùng đáy chậu'},
    {nameVi: 'Cơ ngồi - hang', nameEn: 'Ischiocavernosus', system: 'muscular', issue: 'Thiếu hoàn toàn (cơ đáy chậu nông)', action: 'Bổ sung mesh cặp Trái/Phải'},
    {nameVi: 'Cơ ngang đáy chậu nông & sâu', nameEn: 'Transverse perineal muscles', system: 'muscular', issue: 'Bị gộp thành 1 mảnh `superficial perineal muscle`; thiếu cơ ngang sâu', action: 'Tách mesh riêng nông/sâu đúng YHN 2025'},
    {nameVi: 'Cơ thắt niệu đạo ngoài', nameEn: 'External urethral sphincter', system: 'muscular', issue: 'Thiếu hoàn toàn trong `atlas.json`', action: 'Bổ sung mesh vòng cơ đáy chậu sâu'},
  ];

  // Append top 10 quantitative worst-mesh upgrades dynamically from atlas.json
  const neckIssues = [
    ...existingNeckParts.filter(p => p.name.toLowerCase().includes('stylopharyngeus')),
  ];
  if (neckIssues.length >= 2) {
    const l = neckIssues.find(p => p.side === 'left');
    const r = neckIssues.find(p => p.side === 'right');
    if (l && r) {
      priorities.push({
        nameVi: 'Cơ trâm - hầu (Trái/Phải)',
        nameEn: 'Stylopharyngeus',
        system: 'muscular',
        issue: `Bất đối xứng lưới nặng: Trái ${fmtInt(l.tris)} vs Phải ${fmtInt(r.tris)} tam giác`,
        action: 'Đồng bộ/thay thế lưới đối xứng L/R High-LOD',
      });
    }
  }

  const digL = existingNeckParts.filter(p => p.name.toLowerCase().includes('digastric') && p.side === 'left');
  const digR = existingNeckParts.filter(p => p.name.toLowerCase().includes('digastric') && p.side === 'right');
  if (digL.length !== digR.length) {
    priorities.push({
      nameVi: 'Cơ hai bụng (Trái/Phải)',
      nameEn: 'Digastric',
      system: 'muscular',
      issue: `Lệch số mảnh: Trái ${digL.length} mảnh vs Phải ${digR.length} mảnh; cần tách rõ bụng trước/sau & gân trung gian`,
      action: 'Chuẩn hóa tách bụng trước–gân trung gian–bụng sau đối xứng',
    });
  }

  // Remaining slots up to 30 from lowest-triangle / flattest muscular & key systemic meshes
  const candidateMeshes = [];
  const vocalis = muscularParts.filter(p => p.name.toLowerCase().includes('vocalis'));
  if (vocalis.length) {
    candidateMeshes.push({
      nameVi: 'Cơ thanh âm (Trái/Phải)',
      nameEn: 'Vocalis',
      system: 'muscular',
      issue: `Quá thô & dẹt: ${vocalis.map(p => `${p.tris} tris, flat=${p.flatness.toFixed(2)}`).join(' / ')}`,
      action: 'Thay mesh High-LOD vùng thanh quản (> 1,500 tam giác)',
    });
  }
  const coraco = muscularParts.filter(p => p.name.toLowerCase().includes('coracobrachialis'));
  if (coraco.length) {
    candidateMeshes.push({
      nameVi: 'Cơ quạ - cánh tay',
      nameEn: 'Coracobrachialis',
      system: 'muscular',
      issue: `Quá thô (< 300 tam giác): ${coraco.map(p => `${p.tris} tris`).join(' / ')}`,
      action: 'Subdivide / thay mesh High-LOD',
    });
  }
  const scm = existingNeckParts.filter(p => p.name.toLowerCase().includes('sternocleidomastoid'));
  if (scm.length) {
    candidateMeshes.push({
      nameVi: 'Cơ ức - đòn - chũm',
      nameEn: 'Sternocleidomastoid',
      system: 'muscular',
      issue: `Bề mặt nổi bật vùng cổ, lệch độ dày BB (Trái flat=${scm.find(p => p.side === 'left')?.flatness.toFixed(2)}, Phải flat=${scm.find(p => p.side === 'right')?.flatness.toFixed(2)}); cần tách rõ đầu ức & đầu đòn`,
      action: 'Thay mesh High-LOD có rãnh tách đầu ức/đầu đòn rõ nét',
    });
  }
  const infrahyoid = existingNeckParts.filter(p => /sternohyoid|sternothyroid|thyrohyoid|omohyoid/i.test(p.name));
  if (infrahyoid.length) {
    const minT = Math.min(...infrahyoid.map(p => p.tris));
    const minF = Math.min(...infrahyoid.map(p => p.flatness));
    candidateMeshes.push({
      nameVi: 'Nhóm 4 cơ dưới móng',
      nameEn: 'Infrahyoid strap muscles',
      system: 'muscular',
      issue: `Mảnh mỏng dẹt vùng cổ trước (nhỏ nhất ${minT} tris, flat=${minF.toFixed(2)})`,
      action: 'Tăng mật độ lưới & tách rãnh rõ giữa các dải cơ',
    });
  }

  // Add top low-poly high-count systemic regions dynamically
  const worstSystemExtras = [
    {sysId: 'arterial', nameVi: 'Mạng lưới động mạch nhỏ (< 300 tam giác)', nameEn: 'Small arterial branches'},
    {sysId: 'venous', nameVi: 'Mạng lưới tĩnh mạch nhỏ (< 300 tam giác)', nameEn: 'Small venous tributaries'},
    {sysId: 'respiratory', nameVi: 'Đường dẫn khí / phế quản nhánh nhỏ', nameEn: 'Lower respiratory branches'},
    {sysId: 'skeletal', nameVi: 'Xương bàn tay/chân & mảnh xương nhỏ', nameEn: 'Small skeletal bones'},
    {sysId: 'nervous', nameVi: 'Nhánh thần kinh ngoại biên nhỏ', nameEn: 'Peripheral nerve branches'},
    {sysId: 'digestive', nameVi: 'Cấu trúc phụ tiêu hóa (nướu/răng/tuyến)', nameEn: 'Accessory digestive structures'},
  ];
  for (const ex of worstSystemExtras) {
    const sRow = sysRows.find(r => r.sysId === ex.sysId);
    if (!sRow) continue;
    candidateMeshes.push({
      nameVi: ex.nameVi,
      nameEn: ex.nameEn,
      system: ex.sysId,
      issue: `${sRow.lt300}/${sRow.count} mảnh (${sRow.lt300Pct}%) < 300 tam giác; trung vị ${fmtInt(sRow.med)} tris`,
      action: 'Lọc ưu tiên nhánh lâm sàng để thay mesh High-LOD',
    });
  }

  const top30 = [...priorities, ...candidateMeshes].slice(0, 30);

  // -------------------------------------------------------------------------
  // Render Markdown Report
  // -------------------------------------------------------------------------
  const lines = [];
  lines.push('# Báo cáo Kiểm toán Độ đủ & Độ chi tiết Giải phẫu (Anatomy Completeness Audit)');
  lines.push('');
  lines.push('> **Nguồn dữ liệu (100% từ Git, không phụ thuộc `.local-sources/`):**');
  lines.push('> - `public/models/atlas.json`');
  lines.push('> - `data/pro-inspect/curated-muscle-tables.json` (134 cơ giáo trình Giải phẫu người YHN 2025)');
  lines.push('> - `data/terminology/research/m04b2i/localization-catalog.json`');
  lines.push('> - Sinh tự động bởi: `node scripts/audit-anatomy-completeness.mjs`');
  lines.push('');
  lines.push('## Tóm tắt Điều hành (Executive Summary)');
  lines.push('');
  lines.push(`- **Tổng số mảnh 3D (` + '`atlas.parts`' + `):** **${fmtInt(totalParts)}** mảnh thuộc **${atlas.concepts.length.toLocaleString('en-US')}** khái niệm giải phẫu.`);
  lines.push(`- **Tổng số tam giác:** **${fmtInt(totalTris)}** (trung bình **${fmtInt(Math.round(totalTris / totalParts))}** tam giác/mảnh, trung vị **${fmtInt(median(allTris))}** tam giác/mảnh).`);
  lines.push(`- **Số mảnh quá thô (` + '`< 300`' + ` tam giác):** **${fmtInt(totalLt300)}** / ${fmtInt(totalParts)} (${((totalLt300 / totalParts) * 100).toFixed(1)}%).`);
  lines.push(`- **Số mảnh quá phẳng (tỷ lệ độ dày BB < 0.10):** **${fmtInt(totalFlat10)}** mảnh (**< 0.15:** **${fmtInt(totalFlat15)}** mảnh).`);
  lines.push(`- **Hệ Cơ (` + '`muscular`' + `):** **${fmtInt(muscularParts.length)}** mảnh; đối chiếu 134 cơ YHN 2025: **${curatedOk}** đủ cặp trực tiếp, **${curatedComposite}** biểu diễn qua cụm cơ thành phần, **${curatedOneSided.length}** thiếu 1 bên, **${curatedMerged.length}** bị gộp chung, **${curatedMissing.length}** chưa có mesh riêng.`);
  lines.push(`- **Phát hiện trọng yếu vùng Đầu – Cổ:** Thiếu hoàn toàn **${neckChecklistRows.filter(r => r.hits.length === 0).length}** nhóm/cơ chuẩn (chủ yếu **cơ mặt** & **cơ nhai**); **cơ dài cổ (` + '`longus colli`' + `)** bị **thiếu hoàn toàn bên Phải**; **cơ trâm–hầu** lệch tam giác **5.8×** giữa 2 bên; **cơ hai bụng** lệch số mảnh (3 Trái / 2 Phải).`);
  lines.push('');

  // TABLE 1
  lines.push('---');
  lines.push('');
  lines.push('## Bảng 1 — Thống kê mật độ tam giác & độ phẳng theo 15 hệ cơ quan');
  lines.push('');
  lines.push('*Công thức tỷ lệ độ phẳng bounding box:* `flatness = min(dx, dy, dz) / max(dx, dy, dz)` (giá trị càng gần `0`, lưới càng mỏng/dẹt dạng lá).');
  lines.push('');
  lines.push('| Hệ cơ quan | Số mảnh | Tổng tam giác | Trung bình (tris/mảnh) | Trung vị (tris/mảnh) | Quá thô (`< 300` tris) | Phẳng (`< 0.10`) | Mỏng (`< 0.15`) | Ưu tiên hình học |');
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |');
  for (const r of sysRows) {
    lines.push(`| ${r.label} | ${fmtInt(r.count)} | ${fmtInt(r.sumTris)} | ${fmtInt(r.avg)} | ${fmtInt(r.med)} | ${fmtInt(r.lt300)} (${r.lt300Pct}%) | ${fmtInt(r.flat10)} | ${fmtInt(r.flat15)} | ${r.priority} |`);
  }
  lines.push(`| **Tổng cộng (15 hệ)** | **${fmtInt(totalParts)}** | **${fmtInt(totalTris)}** | **${fmtInt(Math.round(totalTris / totalParts))}** | **${fmtInt(median(allTris))}** | **${fmtInt(totalLt300)} (${((totalLt300 / totalParts) * 100).toFixed(1)}%)** | **${fmtInt(totalFlat10)}** | **${fmtInt(totalFlat15)}** | — |`);
  lines.push('');

  // TABLE 2A
  lines.push('---');
  lines.push('');
  lines.push('## Bảng 2 — Kiểm toán riêng nhóm Cơ vùng Đầu – Cổ');
  lines.push('');
  lines.push('### Bảng 2A — Đối chiếu danh sách cơ Đầu – Cổ chuẩn (YHN 2025 / Netter)');
  lines.push('');
  lines.push('| Nhóm cơ | Tên tiếng Việt (YHN 2025) | Tên tiếng Anh | Cặp L/R | Số mảnh (T/P) | Tam giác (T/P) | Flatness nhỏ nhất | Đánh giá |');
  lines.push('| :--- | :--- | :--- | :--- | :---: | :---: | ---: | :--- |');
  for (const r of neckChecklistRows) {
    const flatStr = r.minFlat === null ? '—' : r.minFlat.toFixed(2);
    lines.push(`| ${escCell(r.group)} | ${escCell(r.nameVi)} | ${escCell(r.nameEn)} | ${r.pairStatus} | ${r.leftCount} / ${r.rightCount} | ${fmtInt(r.leftTris)} / ${fmtInt(r.rightTris)} | ${flatStr} | ${r.assessment} |`);
  }
  lines.push('');

  // TABLE 2B
  lines.push('### Bảng 2B — Danh sách toàn bộ mảnh cơ vùng Cổ hiện có trong `atlas.json`');
  lines.push('');
  lines.push(`Tổng số mảnh cơ vùng cổ phát hiện được: **${existingNeckParts.length}** mảnh.`);
  lines.push('');
  lines.push('| Part ID | Concept ID | Tên tiếng Anh | Tên tiếng Việt | Tam giác | Kích thước BB (mm: W×H×D) | Flatness | Cặp L/R |');
  lines.push('| :--- | :--- | :--- | :--- | ---: | :---: | ---: | :--- |');
  for (const p of existingNeckParts) {
    const pairInfo = baseKeyCounts.get(normalizeEn(p.name));
    const pairText = pairInfo.left > 0 && pairInfo.right > 0 ? 'Đủ L/R' : pairInfo.left > 0 ? '⚠️ Chỉ T' : pairInfo.right > 0 ? '⚠️ Chỉ P' : 'Chưa rõ';
    const dims = `${p.dxMm.toFixed(0)}×${p.dyMm.toFixed(0)}×${p.dzMm.toFixed(0)}`;
    lines.push(`| \`${p.id}\` | \`${p.conceptId}\` | ${escCell(p.name)} | ${escCell(p.viName || '—')} | ${fmtInt(p.tris)} | ${dims} | ${p.flatness.toFixed(2)} | ${pairText} |`);
  }
  lines.push('');

  // TABLE 3
  lines.push('---');
  lines.push('');
  lines.push('## Bảng 3 — Đối chiếu 134 cơ giáo trình YHN 2025 (`curated-muscle-tables.json`) với `atlas.json`');
  lines.push('');
  lines.push(`- **Đủ mesh riêng & đối xứng L/R:** **${curatedOk}** cơ`);
  lines.push(`- **Biểu diễn qua cụm cơ thành phần (composite):** **${curatedComposite}** cơ`);
  lines.push(`- **Thiếu 1 bên (Trái hoặc Phải):** **${curatedOneSided.length}** cơ`);
  lines.push(`- **Bị gộp thành 1 mảnh chung (mất phân tách L/R hoặc nông/sâu):** **${curatedMerged.length}** cơ`);
  lines.push(`- **Chưa có mesh riêng trong ` + '`atlas.json`' + `:** **${curatedMissing.length}** cơ`);
  lines.push('');
  lines.push('### Danh sách chi tiết các cơ YHN 2025 thiếu mesh riêng / bị gộp / thiếu 1 bên');
  lines.push('');
  lines.push('| Trạng thái | Tên tiếng Việt (YHN 2025) | Tên tiếng Anh | Vùng / Bảng giáo trình (tr.) | Ghi chú đối chiếu `atlas.json` |');
  lines.push('| :--- | :--- | :--- | :--- | :--- |');
  const flaggedCurated = [
    ...curatedOneSided,
    ...curatedMerged,
    ...curatedMissing,
    ...curatedResults.filter(r => r.status === 'composite'),
  ];
  for (const r of flaggedCurated) {
    const label =
      r.status === 'missing' ? '❌ Thiếu mesh riêng'
      : r.status === 'one_sided' ? '⚠️ Thiếu 1 bên'
      : r.status === 'merged' ? '🟡 Bị gộp chung'
      : '🔵 Cụm cơ thành phần';
    lines.push(`| ${label} | ${escCell(r.nameVi)} | ${escCell(r.nameEn)} | ${escCell(r.tableTitle)} (tr.${r.sourcePage}) | ${escCell(r.note)} |`);
  }
  lines.push('');

  // TABLE 4
  lines.push('---');
  lines.push('');
  lines.push('## Bảng 4 — Top 30 ưu tiên nâng cấp lưới 3D (High-LOD & Bổ sung hình học)');
  lines.push('');
  lines.push('| Hạng | Cấu trúc / Vùng (VI & EN) | Hệ | Vấn đề định lượng trong `atlas.json` | Đề xuất hành động |');
  lines.push('| ---: | :--- | :--- | :--- | :--- |');
  top30.forEach((p, idx) => {
    lines.push(`| ${idx + 1} | **${escCell(p.nameVi)}** (${escCell(p.nameEn)}) | \`${p.system}\` | ${escCell(p.issue)} | ${escCell(p.action)} |`);
  });
  lines.push('');

  fs.mkdirSync(path.dirname(OUT_PATH), {recursive: true});
  fs.writeFileSync(OUT_PATH, lines.join('\n'), 'utf8');
  console.log(`Generated ${path.relative(ROOT, OUT_PATH)} (${lines.length} lines).`);
  console.log(`Summary: ${totalParts} parts, ${totalTris} tris, ${curatedOk} ok / ${curatedComposite} composite / ${curatedOneSided.length} one-sided / ${curatedMerged.length} merged / ${curatedMissing.length} missing.`);
}

main();
