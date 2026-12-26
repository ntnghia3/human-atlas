import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {classifyInspectArchetype} from '../app/pro-inspect/classify.ts';
import {findOcrGibberishIssues} from './lib/ocr-quality.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_PATH = join(ROOT, 'public/models/atlas.json');
const DATA_DIR = join(ROOT, 'data/pro-inspect');
const CURATED_MUSCLES_PATH = join(DATA_DIR, 'curated-muscle-tables.json');
const TA2_PATH = join(ROOT, 'data/terminology/research/corpora/fipat-ta2-2019.jsonl');
const LOC_CATALOG_PATH = join(ROOT, 'data/terminology/research/m04b2i/localization-catalog.json');

const STARTER_IDS = new Set(['FMA24474', 'FMA24475', 'FMA37684', 'FMA37685', 'FMA7088', 'FMA3768']);
const TEXTBOOK_REF = "Terminologia Anatomica (TA2) · Gray's Anatomy / Netter";

const atlas = JSON.parse(readFileSync(ATLAS_PATH, 'utf8'));
const conceptById = new Map(atlas.concepts.map(c => [c.id, c]));
const partById = new Map(atlas.parts.map(p => [p.id, p]));
const locById = new Map(JSON.parse(readFileSync(LOC_CATALOG_PATH, 'utf8')).records.map(r => [r.conceptId, r]));
const curatedMuscles = JSON.parse(readFileSync(CURATED_MUSCLES_PATH, 'utf8')).muscles;
const muscleByEn = new Map(curatedMuscles.map(m => [m.nameEn.toLowerCase(), m]));

function viDisplay(conceptId, fallbackEn) {
  const raw = (locById.get(conceptId)?.vietnamese || fallbackEn || '').trim();
  return raw ? raw.charAt(0).toLocaleUpperCase('vi-VN') + raw.slice(1) : raw;
}

// Build genuine TA2 lookup from fipat-ta2-2019.jsonl
const ta2ByEn = new Map();
for (const line of readFileSync(TA2_PATH, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue;
  const o = JSON.parse(line);
  const en = (o.english?.preferred || '').toLowerCase().trim();
  const entryId = o.locator?.entryId;
  const latin = o.latin?.preferred;
  if (en && entryId && !ta2ByEn.has(en)) {
    ta2ByEn.set(en, {ta2Id: `TA2:${entryId}`, latin});
  }
}

function lookupTa2(enName) {
  const clean = enName
    .toLowerCase()
    .replace(/\b(left|right)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return ta2ByEn.get(enName.toLowerCase()) || ta2ByEn.get(clean) || null;
}

function clamp(text, max) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const slice = s.slice(0, max - 1);
  const cut = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('; '), slice.lastIndexOf(', '), slice.lastIndexOf(' '));
  return `${(cut > Math.floor(max * 0.5) ? slice.slice(0, cut) : slice).replace(/[,;:\s]+$/, '')}…`;
}

function assertCleanVi(label, text, opts = {}) {
  if (!text) return;
  const issues = findOcrGibberishIssues(text, opts);
  if (issues.length) {
    throw new Error(`OCR gate failed for ${label}: ${issues.join(', ')} => "${text}"`);
  }
}

function sideInfo(conceptId, nameEn) {
  const n = nameEn.toLowerCase();
  if (/\bleft\b/.test(n) || /_L$/.test(conceptId)) return {side: 'left', enAdj: 'left', viAdj: 'trái', enCap: 'Left', viSideCap: 'bên trái (+X)', enSideCap: 'left side (+X)'};
  if (/\bright\b/.test(n) || /_R$/.test(conceptId)) return {side: 'right', enAdj: 'right', viAdj: 'phải', enCap: 'Right', viSideCap: 'bên phải (−X)', enSideCap: 'right side (−X)'};
  if (/\bbilateral\b/.test(n)) return {side: 'bilateral', enAdj: '', viAdj: '', enCap: '', viSideCap: 'đối xứng hai bên', enSideCap: 'bilateral'};
  return {side: 'midline', enAdj: '', viAdj: '', enCap: '', viSideCap: 'vùng đường giữa', enSideCap: 'midline region'};
}

function makeDetail(id, regionCode, nameVi, nameEn, category, summaryVi, summaryEn, {pearlVi, pearlEn, latin, ta2Id, sourceRef = TEXTBOOK_REF, related = []} = {}) {
  const validRelated = related.filter(r => conceptById.has(r));
  const item = {
    id,
    regionCode,
    placementStatus: 'unplaced',
    ...(ta2Id ? {ta2Id} : {}),
    nameVi: clamp(nameVi, 140),
    nameEn: clamp(nameEn, 140),
    ...(latin ? {nameLatin: latin} : {}),
    category,
    summaryVi: clamp(summaryVi, 215),
    summaryEn: clamp(summaryEn, 215),
    relatedConceptIds: validRelated,
    ...(pearlVi ? {clinicalPearlVi: clamp(pearlVi, 215)} : {}),
    ...(pearlEn ? {clinicalPearlEn: clamp(pearlEn, 215)} : {}),
    sourceRef,
  };
  assertCleanVi(`${id}.nameVi`, item.nameVi, {allowLowercaseStart: true});
  assertCleanVi(`${id}.summaryVi`, item.summaryVi);
  return item;
}

function writeProfile(conceptId, spec) {
  if (STARTER_IDS.has(conceptId)) return false;
  const concept = conceptById.get(conceptId);
  if (!concept) return false;
  const cParts = concept.elements.map(id => partById.get(id)).filter(Boolean);
  const firstPart = cParts[0];
  const system = spec.system ?? firstPart?.system ?? 'skeletal';
  const sideMeta = sideInfo(conceptId, concept.name);
  const ta2 = lookupTa2(spec.ta2Query ?? concept.name);

  const facts = {};
  for (const [k, v] of Object.entries(spec.structuredFacts ?? {})) {
    if (!v || (!v.vi && !v.en)) continue;
    const entry = {
      vi: clamp(v.vi, 215),
      ...(v.en ? {en: clamp(v.en, 215)} : {}),
      ...(typeof v.sourcePage === 'number' ? {sourcePage: v.sourcePage} : {}),
    };
    assertCleanVi(`${conceptId}.structuredFacts.${k}.vi`, entry.vi);
    facts[k] = entry;
  }

  const orientationGuide = {
    side: spec.orientationSide ?? sideMeta.side,
    summaryVi: clamp(spec.orientationVi, 250),
    summaryEn: clamp(spec.orientationEn, 250),
  };
  assertCleanVi(`${conceptId}.orientationGuide.summaryVi`, orientationGuide.summaryVi);

  const validRelated = [...new Set((spec.relatedConceptIds ?? []).filter(r => r !== conceptId && conceptById.has(r)))];
  const details = (spec.details ?? []).map((d, idx) => {
    const dt = d.ta2Id ?? (idx === 0 && ta2 ? ta2.ta2Id : undefined);
    const dl = d.nameLatin ?? (idx === 0 && ta2 ? ta2.latin : undefined);
    return makeDetail(d.id, 0, d.nameVi, d.nameEn, d.category, d.summaryVi, d.summaryEn, {
      pearlVi: d.clinicalPearlVi,
      pearlEn: d.clinicalPearlEn,
      latin: dl,
      ta2Id: dt,
      sourceRef: d.sourceRef ?? spec.defaultSourceRef ?? TEXTBOOK_REF,
      related: d.relatedConceptIds ?? [],
    });
  });

  const archetype = classifyInspectArchetype(concept, cParts);
  const payload = {
    schemaVersion: 1,
    conceptId,
    ...(cParts.length === 1 && firstPart ? {partId: firstPart.id} : {}),
    system,
    inspectArchetype: archetype,
    coverageTier: cParts.length >= 2 ? 'subpart_interactive' : 'textbook_structured',
    orientationGuide,
    structuredFacts: facts,
    ...(spec.hmu2025Ref ? {hmu2025Ref: spec.hmu2025Ref} : {}),
    ...(validRelated.length ? {relatedConceptIds: validRelated} : {}),
    details,
  };

  if (payload.hmu2025Ref?.sectionHeading) {
    assertCleanVi(`${conceptId}.hmu2025Ref.sectionHeading`, payload.hmu2025Ref.sectionHeading);
  }

  writeFileSync(join(DATA_DIR, `${conceptId}.json`), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return true;
}

function expandBilateral(entries, baseKey, fn) {
  let count = 0;
  for (const [cid, labelVi, labelEn, sideTag] of entries) {
    const spec = fn(cid, labelVi, labelEn, sideTag);
    if (writeProfile(cid, spec)) count++;
  }
  return count;
}

let written = 0;

// ============================================================================
// 1. NERVOUS SYSTEM (8 CN pairs + parents, Brachial Plexus, Cauda Equina, 10 Limb Nerve pairs)
// ============================================================================
const NERVE_PROFILES = [
  {
    ids: [['FMA46787', 'dây thần kinh khứu giác', 'olfactory nerve', 'midline'], ['ZB_CN1_L', 'dây thần kinh khứu giác trái', 'left olfactory nerve', 'left'], ['ZB_CN1_R', 'dây thần kinh khứu giác phải', 'right olfactory nerve', 'right']],
    ta2: 'olfactory nerve',
    root: {vi: 'Tế bào khứu giác ở niêm mạc vùng khứu (trần ổ mũi); các sợi hợp thành hành khứu (CN I).', en: 'Olfactory receptor neurons in the superior nasal mucosa; axons synapse in the olfactory bulb (CN I).'},
    course: {vi: 'Đi xuyên qua mảnh sàng xương sàng vào hố sọ trước, chạy trên rãnh khứu đến dải khứu.', en: 'Ascends through the cribriform plate of ethmoid bone into the anterior cranial fossa along the olfactory groove.'},
    branches: {vi: 'Hành khứu, dải khứu và các vân khứu trong, giữa, ngoài dẫn tới vỏ não khứu giác.', en: 'Olfactory bulb, tract, and medial, intermediate, and lateral striae projecting to primary olfactory cortex.'},
    territory: {vi: 'Cảm giác khứu giác đặc hiệu từ niêm mạc trần ổ mũi và phần trên vách mũi.', en: 'Special sensory innervation (smell) from the olfactory mucosa of the nasal cavity roof.'},
    fn: {vi: 'Dẫn truyền cảm giác khứu giác (ngửi) — dây thần kinh sọ duy nhất không qua đồi thị trước vỏ não.', en: 'Transmits olfaction directly to cortical olfactory areas without a primary thalamic relay.'},
    pearlVi: 'Gãy tầng trước nền sọ có thể làm rách sợi CN I gây mất mùi (anosmia) và rò dịch não tủy qua mũi.',
    pearlEn: 'Anterior skull base fractures may shear olfactory fila, causing anosmia and CSF rhinorrhea.',
    related: ['FMA50801'],
  },
  {
    ids: [['FMA50867', 'dây thần kinh vận nhãn ngoài', 'abducent nerve', 'midline'], ['ZB_CN6_L', 'dây thần kinh vận nhãn ngoài trái', 'left abducent nerve', 'left'], ['ZB_CN6_R', 'dây thần kinh vận nhãn ngoài phải', 'right abducent nerve', 'right']],
    ta2: 'abducent nerve',
    root: {vi: 'Nhân vận nhãn ngoài ở cầu não, thoát ra ở rãnh hành–cầu ngay trên tháp hành.', en: 'Abducent nucleus in the dorsal pons; emerges at the pontomedullary junction above the medullary pyramid.'},
    course: {vi: 'Chạy ra trước qua bể cầu não, xuyên màng cứng vào xoang hang (nằm sát ĐM cảnh trong), qua khe ổ mắt trên.', en: 'Runs anteriorly through the pontine cistern, traverses the cavernous sinus beside the ICA, enters the superior orbital fissure.'},
    branches: {vi: 'Nhánh vận động đơn độc đến mặt trong cơ thẳng ngoài nhãn cầu.', en: 'Pure somatic motor trunk supplying the lateral rectus extraocular muscle.'},
    territory: {vi: 'Cơ thẳng ngoài nhãn cầu cùng bên.', en: 'Ipsilateral lateral rectus muscle of the orbit.'},
    fn: {vi: 'Dạng (liếc ngoài) nhãn cầu cùng bên theo trục đứng.', en: 'Abducts the eyeball laterally.'},
    pearlVi: 'Do đường đi nội sọ dài, CN VI dễ bị tổn thương khi tăng áp lực nội sọ gây song thị ngang và lác trong.',
    pearlEn: 'Its long intracranial course makes CN VI vulnerable in raised intracranial pressure, causing medial strabismus and diplopia.',
    related: ['ZB_SINUS_CAV_L', 'ZB_SINUS_CAV_R'],
  },
  {
    ids: [['FMA50868', 'dây thần kinh mặt', 'facial nerve', 'midline'], ['ZB_CN7_L', 'dây thần kinh mặt trái', 'left facial nerve', 'left'], ['ZB_CN7_R', 'dây thần kinh mặt phải', 'right facial nerve', 'right']],
    ta2: 'facial nerve',
    root: {vi: 'Thoát ra ở rãnh hành–cầu (góc cầu–tiểu não) gồm rễ vận động chính và thần kinh trung gian (Wrisberg).', en: 'Emerges at the cerebellopontine angle with a motor root and sensory/parasympathetic nervus intermedius.'},
    course: {vi: 'Đi vào ống tai trong, chạy trong ống thần kinh mặt (xương đá), thoát qua lỗ trâm–chũm rồi chia trong tuyến mang tai.', en: 'Traverses the internal acoustic meatus and facial canal in petrous temporal bone, exits via stylomastoid foramen.'},
    branches: {vi: 'Thần kinh đá lớn, cơ bàn đạp, thừng nhĩ; 5 nhánh tận mặt (thái dương, gò má, má, bờ hàm dưới, cổ).', en: 'Greater petrosal, nerve to stapedius, chorda tympani; five facial branches (temporal, zygomatic, buccal, marginal mandibular, cervical).'},
    territory: {vi: 'Cơ bám da mặt, vị giác 2/3 trước lưỡi, tuyến lệ, tuyến dưới hàm và tuyến dưới lưỡi.', en: 'Muscles of facial expression, taste to anterior two-thirds of tongue, lacrimal and submandibular/sublingual glands.'},
    fn: {vi: 'Dây hỗn hợp: vận động biểu cảm mặt, vị giác, tiết dịch tuyến lệ và nước bọt (trừ tuyến mang tai).', en: 'Mixed cranial nerve controlling facial expression, anterior tongue taste, and secretomotor parasympathetic fibers.'},
    pearlVi: 'Liệt mặt ngoại biên (Bell) làm mất nếp nhăn trán, không nhắm kín mắt và méo miệng sang bên lành.',
    pearlEn: 'Lower motor neuron facial palsy causes ipsilateral weakness of both upper and lower face, including inability to close the eye.',
    related: ['ZB_STAPES_L', 'ZB_STAPES_R', 'ZA_46779_ORB_L', 'ZA_46841_L'],
  },
  {
    ids: [['FMA50869', 'dây thần kinh tiền đình – ốc tai', 'vestibulocochlear nerve', 'midline'], ['ZB_CN8_L', 'dây thần kinh tiền đình – ốc tai trái', 'left vestibulocochlear nerve', 'left'], ['ZB_CN8_R', 'dây thần kinh tiền đình – ốc tai phải', 'right vestibulocochlear nerve', 'right']],
    ta2: 'vestibulocochlear nerve',
    root: {vi: 'Hợp từ phần ốc tai (hạch xoắn) và phần tiền đình (hạch Scarpa); vào thân não tại rãnh hành–cầu.', en: 'Formed by cochlear (spiral ganglion) and vestibular (Scarpa ganglion) divisions; enters brainstem at pontomedullary junction.'},
    course: {vi: 'Đi từ mê đạo tai trong qua ống tai trong cùng dây thần kinh mặt (CN VII) vào góc cầu–tiểu não.', en: 'Runs from the inner ear labyrinth through the internal acoustic meatus alongside CN VII to the cerebellopontine angle.'},
    branches: {vi: 'Thần kinh ốc tai (thính giác) và thần kinh tiền đình (nhánh trên và nhánh dưới cho thăng bằng).', en: 'Cochlear nerve (hearing) and superior/inferior vestibular divisions (balance and angular/linear acceleration).'},
    territory: {vi: 'Cơ quan Corti trong ốc tai, soan nang, cầu nang và mào bóng 3 ống bán khuyên.', en: 'Organ of Corti in cochlea, utricle, saccule, and cristae ampullares of semicircular canals.'},
    fn: {vi: 'Dẫn truyền cảm giác thính giác (nghe) và cảm giác thăng bằng, định hướng tư thế đầu.', en: 'Special sensory nerve for hearing and vestibular equilibrium.'},
    pearlVi: 'U bao dây thần kinh tiền đình (schwannoma) ở góc cầu–tiểu não gây ù tai, nghe kém một bên và chóng mặt.',
    pearlEn: 'Vestibular schwannoma at the cerebellopontine angle classically presents with unilateral tinnitus, sensorineural hearing loss, and vertigo.',
    related: ['ZB_COCHLEA_L', 'ZB_COCHLEA_R', 'ZB_VESTIBULE_L', 'ZB_VESTIBULE_R'],
  },
  {
    ids: [['FMA50870', 'dây thần kinh thiệt hầu', 'glossopharyngeal nerve', 'midline'], ['ZB_CN9_L', 'dây thần kinh thiệt hầu trái', 'left glossopharyngeal nerve', 'left'], ['ZB_CN9_R', 'dây thần kinh thiệt hầu phải', 'right glossopharyngeal nerve', 'right']],
    ta2: 'glossopharyngeal nerve',
    root: {vi: 'Thoát ra ở rãnh sau trám hành của hành não bằng 3–5 rễ nhỏ phía trên dây thần kinh lang thang.', en: 'Exits the postolivary sulcus of the medulla oblongata superior to the vagus nerve.'},
    course: {vi: 'Rời sọ qua lỗ tĩnh mạch cảnh, đi xuống giữa ĐM cảnh trong và TM cảnh trong rồi vòng tới gốc lưỡi.', en: 'Exits skull via jugular foramen, descends between ICA and IJV, curves anteriorly around stylopharyngeus to tongue base.'},
    branches: {vi: 'Nhánh nhĩ (Jacobson), nhánh xoang cảnh, nhánh hầu, nhánh hạnh nhân, nhánh cơ trâm–hầu và nhánh lưỡi.', en: 'Tympanic nerve, carotid sinus nerve, pharyngeal, tonsillar, stylopharyngeus, and lingual branches.'},
    territory: {vi: 'Vị giác & cảm giác 1/3 sau lưỡi, niêm mạc hầu, hòm nhĩ, xoang cảnh và tuyến mang tai (qua hạch tai).', en: 'Taste and sensation to posterior one-third of tongue, pharynx, tympanic cavity, carotid body/sinus, and parotid gland.'},
    fn: {vi: 'Cung hướng tâm phản xạ nôn, điều hòa huyết áp xoang cảnh, nuốt (cơ trâm–hầu) và tiết nước bọt mang tai.', en: 'Afferent limb of the gag reflex, baroreceptor/chemoreceptor carotid input, stylopharyngeus motor, and parotid secretomotor.'},
    pearlVi: 'Tổn thương CN IX làm mất phản xạ nôn cùng bên và mất vị giác 1/3 sau lưỡi.',
    pearlEn: 'CN IX injury abolishes the ipsilateral gag reflex afferent limb and taste on the posterior third of the tongue.',
    related: ['ZB_TONSIL_L', 'ZB_TONSIL_R', 'ZB_OROPHARYNX'],
  },
  {
    ids: [['FMA5731', 'dây thần kinh lang thang', 'vagus nerve', 'midline'], ['ZB_CN10_L', 'dây thần kinh lang thang trái', 'left vagus nerve', 'left'], ['ZB_CN10_R', 'dây thần kinh lang thang phải', 'right vagus nerve', 'right']],
    ta2: 'vagus nerve',
    root: {vi: 'Thoát ra ở rãnh sau trám hành của hành não dưới dây CN IX, mang hạch trên và hạch dưới.', en: 'Emerges from the postolivary sulcus of the medulla below CN IX, bearing superior and inferior vagal ganglia.'},
    course: {vi: 'Qua lỗ tĩnh mạch cảnh, đi trong bao cảnh cổ xuống trung thất, bám thực quản qua cơ hoành vào ổ bụng.', en: 'Exits jugular foramen, descends within the carotid sheath into thorax, forms esophageal plexus, enters abdomen through esophageal hiatus.'},
    branches: {vi: 'Nhánh hầu, TK thanh quản trên, TK thanh quản quặt ngược, nhánh tim, nhánh phổi và thân lang thang trước–sau.', en: 'Pharyngeal, superior laryngeal, recurrent laryngeal, cardiac, pulmonary branches, and anterior/posterior vagal trunks.'},
    territory: {vi: 'Thanh quản, hầu, tim, phổi và ống tiêu hóa từ thực quản đến 2/3 phải đại tràng ngang.', en: 'Pharynx, larynx, heart, lungs, and GI tract from esophagus to the distal transverse colon (proximal two-thirds).'},
    fn: {vi: 'Dây phó giao cảm chính của cơ thể: phát âm, nuốt, giảm nhịp tim, co phế quản và tăng nhu động tiêu hóa.', en: 'Primary parasympathetic nerve supplying phonation, swallowing, heart rate modulation, bronchoconstriction, and GI motility.'},
    pearlVi: 'Tổn thương TK thanh quản quặt ngược (nhánh CN X) trong mổ tuyến giáp gây khàn tiếng hoặc khó thở thanh quản.',
    pearlEn: 'Injury to the recurrent laryngeal branch during thyroidectomy causes hoarseness or bilateral vocal cord adduction airway compromise.',
    related: ['FMA7088', 'FMA9603', 'FMA3768', 'FMA7394'],
  },
  {
    ids: [['ZB_CN11', 'dây thần kinh phụ', 'accessory nerve', 'midline'], ['ZB_CN11_L', 'dây thần kinh phụ trái', 'left accessory nerve', 'left'], ['ZB_CN11_R', 'dây thần kinh phụ phải', 'right accessory nerve', 'right']],
    ta2: 'accessory nerve',
    root: {vi: 'Rễ tủy xuất phát từ sừng trước tủy cổ C1–C5 (và sợi sọ hợp nhất gần CN X).', en: 'Spinal root arises from anterior horn cells of C1–C5 segments (cranial fibers join CN X).'},
    course: {vi: 'Đi lên qua lỗ lớn xương chẩm, thoát sọ qua lỗ tĩnh mạch cảnh, chạy chéo qua tam giác cổ sau.', en: 'Ascends through foramen magnum, exits via jugular foramen, courses obliquely across the posterior triangle of the neck.'},
    branches: {vi: 'Nhánh vận động cho cơ ức–đòn–chũm và nhánh tận đến mặt sâu cơ thang.', en: 'Motor branches to sternocleidomastoid and trapezius muscles.'},
    territory: {vi: 'Cơ ức–đòn–chũm và cơ thang cùng bên.', en: 'Ipsilateral sternocleidomastoid and trapezius muscles.'},
    fn: {vi: 'Xoay đầu sang bên đối diện (ức–đòn–chũm) và nhún vai, xoay ổ chảo lên trên (cơ thang).', en: 'Turns the head contralaterally (SCM) and elevates/upwardly rotates the scapula (trapezius).'},
    pearlVi: 'Dễ bị tổn thương nông ở tam giác cổ sau khi sinh thiết hạch cổ, gây xệ vai và yếu nhún vai.',
    pearlEn: 'Superficial course in the posterior triangle puts CN XI at risk during lymph node biopsy, causing shoulder droop.',
    related: ['FMA13408'],
  },
  {
    ids: [['ZB_CN12', 'dây thần kinh hạ thiệt', 'hypoglossal nerve', 'midline'], ['ZB_CN12_L', 'dây thần kinh hạ thiệt trái', 'left hypoglossal nerve', 'left'], ['ZB_CN12_R', 'dây thần kinh hạ thiệt phải', 'right hypoglossal nerve', 'right']],
    ta2: 'hypoglossal nerve',
    root: {vi: 'Nhân vận động hạ thiệt ở hành não; thoát ra ở rãnh trước trám hành giữa tháp và trám hành.', en: 'Hypoglossal nucleus in the medulla; exits the preolivary sulcus between pyramid and olive.'},
    course: {vi: 'Rời sọ qua ống hạ thiệt, đi xuống giữa ĐM cảnh trong và TM cảnh trong rồi vòng ra trước vào sàn miệng.', en: 'Exits via hypoglossal canal, descends between ICA and IJV, loops anteriorly into the floor of mouth.'},
    branches: {vi: 'Nhánh lưỡi cho các cơ nội tại và ngoại lai của lưỡi (rễ trên quai cổ mang sợi C1 đi kèm).', en: 'Lingual muscular branches (C1 fibers hitchhike via superior root of ansa cervicalis to infrahyoid muscles).'},
    territory: {vi: 'Tất cả cơ nội tại và ngoại lai của lưỡi (trừ cơ khẩu cái–lưỡi do CN X chi phối).', en: 'All intrinsic and extrinsic tongue muscles except palatoglossus (CN X).'},
    fn: {vi: 'Vận động chủ động lưỡi trong nói, nhai và giai đoạn đầu của nuốt.', en: 'Pure motor control of tongue movements for speech, mastication, and swallowing.'},
    pearlVi: 'Liệt CN XII một bên làm đầu lưỡi lệch về BÊN TỔN THƯƠNG khi thè lưỡi.',
    pearlEn: 'Unilateral CN XII palsy causes the protruded tongue to deviate TOWARD the lesioned side.',
    related: ['FMA54640'],
  },
  {
    ids: [['FMA5906', 'đám rối cánh tay', 'brachial plexus', 'midline'], ['ZB_BRACH_PLEX_L', 'đám rối cánh tay trái', 'left brachial plexus', 'left'], ['ZB_BRACH_PLEX_R', 'đám rối cánh tay phải', 'right brachial plexus', 'right']],
    ta2: 'brachial plexus',
    root: {vi: 'Nhánh trước các dây thần kinh tủy sống cổ C5–C8 và ngực T1.', en: 'Anterior rami of spinal nerves C5, C6, C7, C8, and T1.'},
    course: {vi: 'Qua khe giữa cơ bậc thang trước và giữa, đi dưới xương đòn vào hố nách tạo 3 thân, 6 ngành và 3 bó.', en: 'Passes between anterior and middle scalene muscles, travels beneath the clavicle into axilla (roots, trunks, divisions, cords).'},
    branches: {vi: '5 dây tận lớn: nách, cơ bì, giữa, trụ, quay cùng các nhánh bên (ngực dài, lưng vai, trên vai, ngực–lưng).', en: 'Five terminal nerves (axillary, musculocutaneous, median, ulnar, radial) plus collateral trunk/cord branches.'},
    territory: {vi: 'Toàn bộ vận động và phần lớn cảm giác của chi trên và đai vai.', en: 'Motor and major sensory innervation of the pectoral girdle and entire upper limb.'},
    fn: {vi: 'Trạm phân phối thần kinh vận động–cảm giác cho toàn bộ chi trên.', en: 'Principal somatic nerve network distributing motor and sensory fibers to the upper extremity.'},
    pearlVi: 'Tổn thương thân trên C5–C6 gây liệt Erb–Duchenne; tổn thương thân dưới C8–T1 gây liệt Klumpke.',
    pearlEn: 'Upper trunk (C5–C6) traction causes Erb–Duchenne palsy; lower trunk (C8–T1) injury causes Klumpke palsy.',
    related: ['ZB_N_MEDIAN_L', 'ZB_N_ULNAR_L', 'ZB_N_RADIAL_L', 'ZB_N_AXILLARY_L', 'ZB_N_MUSCULOCUT_L'],
  },
  {
    ids: [['ZB_CAUDA_EQUINA', 'chùm đuôi ngựa', 'cauda equina', 'midline']],
    ta2: 'cauda equina',
    root: {vi: 'Tập hợp các rễ thần kinh tủy thắt lưng (L2–L5), cùng (S1–S5) và cụt đi xuống dưới nón tủy.', en: 'Bundle of lumbar (L2–L5), sacral (S1–S5), and coccygeal spinal nerve roots descending below the conus medullaris.'},
    course: {vi: 'Nằm tự do trong bao màng cứng và khoang dưới nhện của ống sống từ khoảng L1–L2 đến cùng S2.', en: 'Courses inferiorly within the dural sac and CSF-filled lumbar cistern from ~L1–L2 to S2.'},
    branches: {vi: 'Các cặp rễ trước–sau thoát lần lượt qua các lỗ gian đốt sống thắt lưng và lỗ cùng tương ứng.', en: 'Paired anterior/posterior roots exit sequentially through corresponding lumbar and sacral intervertebral foramina.'},
    territory: {vi: 'Chi dưới, vùng đáy chậu, cơ thắt bàng quang và trực tràng.', en: 'Lower limbs, perineum, and autonomic/sphincter control of bladder and rectum.'},
    fn: {vi: 'Dẫn truyền vận động–cảm giác chi dưới và kiểm soát tiểu tiện, đại tiện vùng chậu.', en: 'Conveys motor and sensory signals to the lower extremities and pelvic viscera/sphincters.'},
    pearlVi: 'Hội chứng chùm đuôi ngựa là cấp cứu ngoại thần kinh: bí tiểu, mất cảm giác vùng yên ngựa và yếu hai chân.',
    pearlEn: 'Cauda equina syndrome is a surgical emergency presenting with urinary retention, saddle anesthesia, and bilateral leg weakness.',
    related: ['ZB_SPINAL_DURA', 'ZB_N_SCIATIC_L'],
  },
  {
    ids: [['ZB_SPINAL_DURA', 'màng cứng tủy sống', 'spinal dura mater', 'midline']],
    ta2: 'spinal dura mater',
    root: {vi: 'Liên tiếp với lớp trong màng cứng nội sọ từ bờ lỗ lớn xương chẩm (C0).', en: 'Continuous with the inner meningeal layer of cranial dura mater from the foramen magnum.'},
    course: {vi: 'Bao bọc tủy sống và chùm đuôi ngựa trong ống sống, tận cùng thành túi màng cứng ngang mức đốt cùng S2.', en: 'Surrounds spinal cord and cauda equina inside vertebral canal, terminating as the dural sac at vertebral level S2.'},
    branches: {vi: 'Các ống bao rễ thần kinh chạy ra hai bên qua lỗ gian đốt sống.', en: 'Forms tubular dural root sleeves extending laterally around exiting spinal nerve roots.'},
    territory: {vi: 'Khoang ngoài màng cứng chứa mỡ và đám rối tĩnh mạch Batson nằm phía ngoài màng cứng.', en: 'Separated from vertebral periosteum by the epidural space containing fat and internal vertebral venous plexus.'},
    fn: {vi: 'Bao sợi bền vững bảo vệ cơ học cho tủy sống, rễ thần kinh và giữ dịch não tủy.', en: 'Tough fibrous sheath protecting the spinal cord, nerve roots, and cerebrospinal fluid.'},
    pearlVi: 'Chọc dò dịch não tủy thường thực hiện ở khe L3–L4 hoặc L4–L5 (dưới nón tủy L1–L2, trên đáy bao S2).',
    pearlEn: 'Lumbar puncture safely targets L3–L4 or L4–L5 below the conus medullaris yet inside the dural sac.',
    related: ['ZB_CAUDA_EQUINA'],
  },
  {
    ids: [['ZB_SPINAL_ROOTS_L', 'rễ thần kinh tủy sống trái', 'left spinal nerve roots', 'left'], ['ZB_SPINAL_ROOTS_R', 'rễ thần kinh tủy sống phải', 'right spinal nerve roots', 'right']],
    ta2: 'spinal nerve',
    root: {vi: 'Rễ trước (vận động) và rễ sau (cảm giác, có hạch gai) tách từ mặt trước–bên và sau–bên tủy sống.', en: 'Anterior (motor) and posterior (sensory, with dorsal root ganglion) rootlets emerging from the spinal cord.'},
    course: {vi: 'Hai rễ hợp lại ngay trong lỗ gian đốt sống tạo thành thân dây thần kinh tủy sống hỗn hợp.', en: 'Unite near the intervertebral foramen to form a mixed spinal nerve dividing into anterior and posterior rami.'},
    branches: {vi: 'Nhánh trước (tạo các đám rối cổ, cánh tay, thắt lưng–cùng), nhánh sau và nhánh màng tủy.', en: 'Anterior ramus (limb plexuses and intercostal nerves), posterior ramus, and recurrent meningeal branch.'},
    territory: {vi: 'Phân bố theo khoanh da (dermatome) và khoanh cơ (myotome) tương ứng từng đoạn tủy.', en: 'Segmental dermatome sensory and myotome motor distribution matching each spinal cord level.'},
    fn: {vi: 'Cầu nối dẫn truyền hai chiều giữa hệ thần kinh trung ương và ngoại biên.', en: 'Primary bidirectional conduit connecting the spinal cord with peripheral somatic and autonomic targets.'},
    pearlVi: 'Thoát vị đĩa đệm thường chèn ép rễ sau gây đau rễ lan theo khoanh da đặc trưng (đau thần kinh tọa).',
    pearlEn: 'Disc herniation commonly compresses adjacent nerve roots, producing radicular pain along the affected dermatome.',
    related: ['ZB_CAUDA_EQUINA'],
  },
  {
    ids: [['ZB_N_AXILLARY_L', 'dây thần kinh nách trái', 'left axillary nerve', 'left'], ['ZB_N_AXILLARY_R', 'dây thần kinh nách phải', 'right axillary nerve', 'right']],
    ta2: 'axillary nerve',
    root: {vi: 'Nhánh tận bó sau đám rối cánh tay (rễ C5–C6).', en: 'Terminal branch of the posterior cord of the brachial plexus (C5–C6).'},
    course: {vi: 'Chui qua lỗ tứ giác (Velpeau) cùng ĐM mũ cánh tay sau, vòng quanh cổ phẫu thuật xương cánh tay.', en: 'Passes through the quadrangular space with posterior circumflex humeral artery around the surgical neck of humerus.'},
    branches: {vi: 'Nhánh trước–sau nuôi cơ delta, nhánh cho cơ tròn bé và TK bì cánh tay ngoài trên.', en: 'Anterior/posterior branches to deltoid, branch to teres minor, and superior lateral brachial cutaneous nerve.'},
    territory: {vi: 'Cơ delta, cơ tròn bé và vùng da mặt ngoài vai (vùng phù hiệu quân đội).', en: 'Deltoid, teres minor, and skin over the lateral shoulder (regimental badge area).'},
    fn: {vi: 'Dạng cánh tay (15°–90°), xoay ngoài vai và cảm giác vùng da cơ delta.', en: 'Abducts the arm beyond 15° (deltoid), assists lateral rotation (teres minor), lateral shoulder sensation.'},
    pearlVi: 'Dễ tổn thương khi gãy cổ phẫu thuật xương cánh tay hoặc trật khớp vai xuống dưới.',
    pearlEn: 'Frequently injured in surgical neck humeral fractures or inferior shoulder dislocations.',
    related: ['FMA5906'],
  },
  {
    ids: [['ZB_N_MUSCULOCUT_L', 'dây thần kinh cơ bì trái', 'left musculocutaneous nerve', 'left'], ['ZB_N_MUSCULOCUT_R', 'dây thần kinh cơ bì phải', 'right musculocutaneous nerve', 'right']],
    ta2: 'musculocutaneous nerve',
    root: {vi: 'Nhánh tận bó ngoài đám rối cánh tay (rễ C5–C7).', en: 'Terminal branch of the lateral cord of the brachial plexus (C5–C7).'},
    course: {vi: 'Chọc xuyên cơ quạ–cánh tay, đi giữa cơ nhị đầu và cơ cánh tay rồi ra nông ở khuỷu thành TK bì cẳng tay ngoài.', en: 'Pierces coracobrachialis, descends between biceps brachii and brachialis, continues as lateral antebrachial cutaneous nerve.'},
    branches: {vi: 'Nhánh cơ quạ–cánh tay, nhị đầu cánh tay, cơ cánh tay và nhánh bì cẳng tay ngoài.', en: 'Muscular branches to BBC muscles and terminal lateral antebrachial cutaneous sensory branch.'},
    territory: {vi: '3 cơ vùng cánh tay trước và da mặt ngoài cẳng tay.', en: 'Anterior compartment muscles of arm and skin of lateral forearm.'},
    fn: {vi: 'Gấp khuỷu, ngửa cẳng tay và cảm giác da bờ ngoài cẳng tay.', en: 'Elbow flexion, supination (with biceps), and lateral forearm sensation.'},
    pearlVi: 'Tổn thương làm yếu gấp khuỷu (còn cơ cánh tay quay do TK quay bù) và tê bờ ngoài cẳng tay.',
    pearlEn: 'Injury weakens elbow flexion and supination and causes numbness over the lateral forearm.',
    related: ['FMA5906', 'FMA37684'],
  },
  {
    ids: [['ZB_N_MEDIAN_L', 'dây thần kinh giữa trái', 'left median nerve', 'left'], ['ZB_N_MEDIAN_R', 'dây thần kinh giữa phải', 'right median nerve', 'right']],
    ta2: 'median nerve',
    root: {vi: 'Hợp từ rễ ngoài (bó ngoài C5–C7) và rễ trong (bó trong C8–T1) đám rối cánh tay.', en: 'Formed by lateral root (lateral cord C5–C7) and medial root (medial cord C8–T1) of brachial plexus.'},
    course: {vi: 'Đi dọc ống cánh tay cùng ĐM cánh tay, qua rãnh nhị đầu trong, xuống giữa cẳng tay rồi chui qua ống cổ tay.', en: 'Courses medially in arm with brachial artery, traverses cubital fossa, descends mid-forearm, passes through carpal tunnel.'},
    branches: {vi: 'TK gian cốt trước, nhánh bì gan tay, nhánh cơ ô mô cái (quặt ngược) và TK gan ngón tay chung.', en: 'Anterior interosseous nerve, palmar cutaneous branch, recurrent thenar branch, and common palmar digital nerves.'},
    territory: {vi: 'Hầu hết cơ cẳng tay trước, ô mô cái, 2 cơ giun ngoài; cảm giác 3,5 ngón gan tay phía quay.', en: 'Most anterior forearm flexors, thenar muscles, lumbricals 1–2; palmar sensation of thumb, index, middle, lateral ring digits.'},
    fn: {vi: 'Sấp cẳng tay, gấp cổ tay–ngón tay, đối chiếu ngón cái và cảm giác chính xác đầu ngón phía quay.', en: 'Forearm pronation, wrist/digit flexion, thumb opposition, and fine lateral palmar sensation.'},
    pearlVi: 'Chèn ép trong ống cổ tay gây hội chứng ống cổ tay: tê bì, đau về đêm 3,5 ngón phía quay và teo cơ mô cái.',
    pearlEn: 'Carpal tunnel compression causes paresthesia in lateral 3.5 digits and thenar muscle atrophy.',
    related: ['FMA5906'],
  },
  {
    ids: [['ZB_N_ULNAR_L', 'dây thần kinh trụ trái', 'left ulnar nerve', 'left'], ['ZB_N_ULNAR_R', 'dây thần kinh trụ phải', 'right ulnar nerve', 'right']],
    ta2: 'ulnar nerve',
    root: {vi: 'Nhánh tận bó trong đám rối cánh tay (rễ C8–T1, có thể kèm C7).', en: 'Terminal branch of the medial cord of the brachial plexus (C8–T1, sometimes C7).'},
    course: {vi: 'Chạy sau mỏm trên lồi cầu trong xương cánh tay (rãnh TK trụ), xuống cẳng tay trong, qua kênh Guyon.', en: 'Passes posterior to medial epicondyle of humerus (cubital tunnel), descends medial forearm, enters hand via Guyon canal.'},
    branches: {vi: 'Nhánh cơ trụ trước, nhánh bì mu tay, nhánh nông gan tay và nhánh sâu vận động bàn tay.', en: 'Branches to FCU/medial FDP, dorsal cutaneous, superficial sensory, and deep motor hand branches.'},
    territory: {vi: 'Hầu hết cơ nội tại bàn tay (trừ mô cái và giun 1–2); cảm giác 1,5 ngón phía trụ cả gan và mu.', en: 'Most intrinsic hand muscles (interossei, hypothenar, adductor pollicis, lumbricals 3–4); medial 1.5 digits sensation.'},
    fn: {vi: 'Thực hiện các động tác tinh vi bàn tay (dạng/khép ngón) và cảm giác bờ trụ bàn tay.', en: 'Controls precision finger abduction/adduction and medial hand sensation.'},
    pearlVi: 'Dễ bị kẹp ở rãnh ròng rọc–khuỷu (sau mỏm trên lồi cầu trong) gây bàn tay vuốt trụ.',
    pearlEn: 'Compression at the cubital tunnel or Guyon canal produces ulnar claw hand and Froment sign.',
    related: ['FMA5906'],
  },
  {
    ids: [['ZB_N_RADIAL_L', 'dây thần kinh quay trái', 'left radial nerve', 'left'], ['ZB_N_RADIAL_R', 'dây thần kinh quay phải', 'right radial nerve', 'right']],
    ta2: 'radial nerve',
    root: {vi: 'Nhánh tận lớn nhất của bó sau đám rối cánh tay (rễ C5–T1).', en: 'Largest terminal branch of the posterior cord of the brachial plexus (C5–T1).'},
    course: {vi: 'Đi qua lỗ tam giác cánh tay–tam đầu, áp sát rãnh TK quay mặt sau thân xương cánh tay rồi chia nhánh nông/sâu.', en: 'Enters radial groove on posterior humerus with profunda brachii artery, divides near lateral epicondyle into superficial and deep branches.'},
    branches: {vi: 'Nhánh cơ tam đầu, TK bì cánh tay sau–ngoài dưới, nhánh nông cảm giác và TK gian cốt sau (vận động).', en: 'Triceps muscular branches, posterior cutaneous nerves, superficial radial nerve, and posterior interosseous nerve (PIN).'},
    territory: {vi: 'Tất cả cơ duỗi cánh tay–cẳng tay sau và vùng da mặt sau cánh tay, mu tay phía quay (trừ đầu ngón).', en: 'Posterior arm and forearm extensor muscles; dorsal lateral hand sensation (web space of thumb).'},
    fn: {vi: 'Duỗi khuỷu, duỗi cổ tay và duỗi các ngón tay.', en: 'Extends elbow, wrist, and metacarpophalangeal joints.'},
    pearlVi: 'Gãy 1/3 giữa thân xương cánh tay dễ làm tổn thương TK quay gây liệt duỗi cổ tay (“bàn tay rũ cổ cò”).',
    pearlEn: 'Midshaft humeral fractures jeopardize the radial nerve in the spiral groove, causing wrist drop.',
    related: ['FMA5906', 'FMA23131'],
  },
  {
    ids: [['ZB_N_FEMORAL_L', 'dây thần kinh đùi trái', 'left femoral nerve', 'left'], ['ZB_N_FEMORAL_R', 'dây thần kinh đùi phải', 'right femoral nerve', 'right']],
    ta2: 'femoral nerve',
    root: {vi: 'Nhánh lớn nhất của đám rối thắt lưng, từ ngành sau các rễ L2–L4.', en: 'Largest branch of the lumbar plexus, formed by posterior divisions of L2–L4 anterior rami.'},
    course: {vi: 'Chui qua bờ ngoài cơ thắt lưng lớn, đi dưới dây chằng bẹn (ngoài ĐM đùi) vào tam giác đùi (Scarpa).', en: 'Emerges lateral to psoas major, descends under inguinal ligament lateral to femoral artery into femoral triangle.'},
    branches: {vi: 'Nhánh cơ tứ đầu đùi, cơ may, cơ lược, TK bì đùi trước và TK hiển (cảm giác đến bờ trong bàn chân).', en: 'Muscular branches (quadriceps, sartorius, pectineus), anterior femoral cutaneous, and saphenous nerve.'},
    territory: {vi: 'Cơ khu đùi trước và da mặt trước đùi, mặt trong cẳng chân–bàn chân (qua TK hiển).', en: 'Anterior thigh muscles and skin of anterior thigh plus medial leg/foot via saphenous nerve.'},
    fn: {vi: 'Gấp háng và duỗi khớp gối (chi phối chính phản xạ gân bánh chè L2–L4).', en: 'Hip flexion and knee extension; mediates the L2–L4 patellar tendon reflex.'},
    pearlVi: 'Mốc gây tê TK đùi trong tam giác Scarpa tuân theo quy tắc “NAVEL” (TK nằm ngoài cùng so với ĐM và TM đùi).',
    pearlEn: 'In the femoral triangle, the femoral nerve lies immediately lateral to the femoral artery (outside the femoral sheath).',
    related: ['FMA24474'],
  },
  {
    ids: [['ZB_N_OBTURATOR_L', 'dây thần kinh bịt trái', 'left obturator nerve', 'left'], ['ZB_N_OBTURATOR_R', 'dây thần kinh bịt phải', 'right obturator nerve', 'right']],
    ta2: 'obturator nerve',
    root: {vi: 'Ngành trước các rễ L2–L4 của đám rối thắt lưng.', en: 'Formed by anterior divisions of L2–L4 anterior rami of the lumbar plexus.'},
    course: {vi: 'Chạy dọc thành bên chậu hông bé, chui qua ống bịt cùng bó mạch bịt xuống khu đùi trong.', en: 'Descends along lateral pelvic wall, exits through the obturator canal into the medial compartment of the thigh.'},
    branches: {vi: 'Nhánh trước (cơ khép dài, ngắn, thon, bì đùi trong) và nhánh sau (cơ bịt ngoài, khép lớn).', en: 'Anterior division (adductor longus/brevis, gracilis, sensory) and posterior division (obturator externus, adductor magnus).'},
    territory: {vi: 'Nhóm cơ khép đùi và vùng da nhỏ mặt trong đùi dưới.', en: 'Medial (adductor) compartment of the thigh and a small cutaneous patch over the distal medial thigh.'},
    fn: {vi: 'Khép đùi và tham gia xoay ngoài khớp háng (cơ bịt ngoài).', en: 'Thigh adduction and lateral rotation via obturator externus.'},
    pearlVi: 'Có thể bị kích thích gây đau lan mặt trong gối (dấu hiệu Howship–Romberg) trong thoát vị bịt.',
    pearlEn: 'Compression in the obturator canal (e.g., obturator hernia) causes medial knee pain (Howship–Romberg sign).',
    related: ['FMA22327'],
  },
  {
    ids: [['ZB_N_SCIATIC_L', 'dây thần kinh ngồi (tọa) trái', 'left sciatic nerve', 'left'], ['ZB_N_SCIATIC_R', 'dây thần kinh ngồi (tọa) phải', 'right sciatic nerve', 'right']],
    ta2: 'sciatic nerve',
    root: {vi: 'Dây thần kinh lớn nhất cơ thể, xuất phát từ đám rối cùng (rễ L4–S3).', en: 'Largest nerve in the human body, arising from the sacral plexus (L4–S3).'},
    course: {vi: 'Thoát chậu qua khuyết ngồi lớn dưới cơ hình lê, đi dọc mặt sau đùi và chia đôi ở đỉnh hố khoeo.', en: 'Exits pelvis through greater sciatic foramen inferior to piriformis, descends posterior thigh, bifurcates near popliteal apex.'},
    branches: {vi: 'Nhánh cơ ụ ngồi–cẳng chân (hamstrings); chia 2 nhánh tận là TK chày và TK mác chung.', en: 'Motor branches to posterior thigh hamstrings; bifurcates into tibial and common fibular nerves.'},
    territory: {vi: 'Toàn bộ nhóm cơ đùi sau và (qua 2 nhánh tận) toàn bộ cẳng chân và bàn chân.', en: 'Posterior thigh compartment and, via tibial/common fibular divisions, all muscles and most skin below the knee.'},
    fn: {vi: 'Gấp gối và điều khiển toàn bộ vận động–cảm giác chính của cẳng–bàn chân.', en: 'Knee flexion and principal motor/sensory supply below the knee.'},
    pearlVi: 'Tiêm mông phải chọn góc phần tư trên–ngoài để tránh đâm vào dây thần kinh ngồi.',
    pearlEn: 'Intramuscular gluteal injections target the upper outer quadrant to avoid injuring the sciatic nerve.',
    related: ['ZB_N_TIBIAL_L', 'ZB_N_FIBULAR_L', 'ZB_CAUDA_EQUINA'],
  },
  {
    ids: [['ZB_N_TIBIAL_L', 'dây thần kinh chày trái', 'left tibial nerve', 'left'], ['ZB_N_TIBIAL_R', 'dây thần kinh chày phải', 'right tibial nerve', 'right']],
    ta2: 'tibial nerve',
    root: {vi: 'Nhánh tận lớn phía trong của dây thần kinh ngồi (rễ L4–S3).', en: 'Larger medial terminal branch of the sciatic nerve (L4–S3).'},
    course: {vi: 'Đi dọc giữa hố khoeo, chui dưới cung cơ dép xuống khu cẳng chân sau, vòng sau mắt cá trong vào gan chân.', en: 'Descends centrally through popliteal fossa, passes deep to soleus, curves posterior to medial malleolus (tarsal tunnel).'},
    branches: {vi: 'Nhánh cơ bụng chân–dép, TK bì bắp chân trong, TK gan chân trong và TK gan chân ngoài.', en: 'Branches to gastrocnemius/soleus/deep flexors, medial sural cutaneous, medial and lateral plantar nerves.'},
    territory: {vi: 'Toàn bộ cơ khu cẳng chân sau, cơ gan chân và cảm giác vùng gan bàn chân.', en: 'Posterior compartment of leg, intrinsic plantar muscles, and sensation of the sole of the foot.'},
    fn: {vi: 'Gấp gan chân (nhón gót), gấp các ngón chân và chi phối phản xạ gân gót Achilles (S1–S2).', en: 'Plantarflexion, toe flexion, inversion, and S1–S2 Achilles tendon reflex.'},
    pearlVi: 'Chèn ép sau mắt cá trong gây hội chứng ống cổ chân (tê đau nóng rát gan bàn chân).',
    pearlEn: 'Entrapment behind the medial malleolus causes tarsal tunnel syndrome with plantar paresthesia.',
    related: ['ZB_N_SCIATIC_L'],
  },
  {
    ids: [['ZB_N_FIBULAR_L', 'dây thần kinh mác chung trái', 'left common fibular nerve', 'left'], ['ZB_N_FIBULAR_R', 'dây thần kinh mác chung phải', 'right common fibular nerve', 'right']],
    ta2: 'common fibular nerve',
    root: {vi: 'Nhánh tận phía ngoài của dây thần kinh ngồi (rễ L4–S2).', en: 'Lateral terminal division of the sciatic nerve (L4–S2).'},
    course: {vi: 'Đi sát bờ trong gân nhị đầu đùi, vòng nông quanh cổ xương mác rồi chia TK mác nông và TK mác sâu.', en: 'Follows biceps femoris tendon laterally, winds superficially around the neck of fibula, divides into superficial and deep branches.'},
    branches: {vi: 'TK mác nông (khu cẳng chân ngoài, mu chân) và TK mác sâu (khu trước, kẽ ngón I–II).', en: 'Superficial fibular nerve (evertors, dorsal foot) and deep fibular nerve (dorsiflexors, first web space).'},
    territory: {vi: 'Cơ khu cẳng chân trước và ngoài; da mặt ngoài cẳng chân và mu bàn chân.', en: 'Anterior and lateral leg compartments; skin of lateral leg and dorsum of foot.'},
    fn: {vi: 'Gấp mu chân (nâng bàn chân), nghiêng ngoài bàn chân và duỗi các ngón chân.', en: 'Ankle dorsiflexion, foot eversion, and toe extension.'},
    pearlVi: 'Dây thần kinh hay bị tổn thương nhất ở chi dưới do nằm nông sát cổ xương mác, gây bàn chân rũ (steppage gait).',
    pearlEn: 'Most commonly injured lower limb nerve due to superficial course around the fibular neck, causing foot drop.',
    related: ['ZB_N_SCIATIC_L'],
  },
];

for (const np of NERVE_PROFILES) {
  for (const [cid, vi, en, side] of np.ids) {
    const ok = writeProfile(cid, {
      system: 'nervous',
      archetype: 'vascular_neural_tree',
      ta2Query: np.ta2,
      orientationSide: side,
      orientationVi: `${vi.charAt(0).toUpperCase() + vi.slice(1)} nằm theo trục giải phẫu chuẩn (${side === 'left' ? 'bên trái +X' : side === 'right' ? 'bên phải −X' : 'đường giữa / song phương'}).`,
      orientationEn: `${en.charAt(0).toUpperCase() + en.slice(1)} oriented to standard anatomical axes (${side === 'left' ? 'left +X' : side === 'right' ? 'right −X' : 'midline / bilateral'}).`,
      structuredFacts: {
        originOrRoot: np.root,
        course: np.course,
        branches: np.branches,
        territory: np.territory,
        functionSummary: np.fn,
      },
      relatedConceptIds: np.related,
      details: [
        {id: `tx:${cid}:root`, nameVi: 'Nguyên ủy / rễ', nameEn: 'Origin / root', category: 'origin', summaryVi: np.root.vi, summaryEn: np.root.en},
        {id: `tx:${cid}:course`, nameVi: 'Đường đi & liên quan', nameEn: 'Course & relations', category: 'landmark', summaryVi: np.course.vi, summaryEn: np.course.en, clinicalPearlVi: np.pearlVi, clinicalPearlEn: np.pearlEn},
        {id: `tx:${cid}:branches`, nameVi: 'Phân nhánh & vùng chi phối', nameEn: 'Branches & territory', category: 'branch', summaryVi: np.branches.vi, summaryEn: np.branches.en},
      ],
    });
    if (ok) written++;
  }
}

// ============================================================================
// 2. ENDOCRINE (Thyroid FMA9603 High-LOD + 4 Parathyroids)
// ============================================================================
if (writeProfile('FMA9603', {
  system: 'endocrine',
  archetype: 'multi_part_organ',
  ta2Query: 'thyroid gland',
  orientationSide: 'midline',
  orientationVi: 'Tuyến giáp nằm trước–bên khí quản cổ (C5–T1), hình cánh bướm gồm 2 thùy bên nối nhau qua eo tuyến giáp.',
  orientationEn: 'Butterfly-shaped gland wrapping the anterior/lateral trachea (C5–T1) with two lateral lobes joined by an isthmus.',
  structuredFacts: {
    location: {vi: 'Vùng cổ trước dưới sụn giáp, ôm lấy các vòng sụn khí quản II–IV (ngang đốt sống C5–T1).', en: 'Anterior neck below the thyroid cartilage, straddling tracheal rings II–IV (C5–T1 level).'},
    morphology: {vi: 'Hình chữ H hoặc cánh bướm nặng khoảng 20–25 g, gồm thùy phải, thùy trái, eo tuyến giáp (và thùy tháp).', en: 'Butterfly-shaped bilobed organ (~20–25 g) with right/left lobes, central isthmus, and variable pyramidal lobe.'},
    relations: {vi: 'Phía sau sát bao cảnh, tuyến cận giáp và TK thanh quản quặt ngược; phía trước có các cơ dưới móng.', en: 'Posteriorly abuts carotid sheath, parathyroid glands, and recurrent laryngeal nerves; anteriorly covered by infrahyoid strap muscles.'},
    bloodSupply: {vi: 'ĐM giáp trên (cảnh ngoài), ĐM giáp dưới (thân giáp–cổ); dẫn lưu TM giáp trên, giữa, dưới.', en: 'Superior thyroid artery (ECA) and inferior thyroid artery (thyrocervical trunk); superior, middle, inferior thyroid veins.'},
    functionSummary: {vi: 'Tiết hormone T3, T4 điều hòa chuyển hóa cơ bản và calcitonin tham gia cân bằng canxi máu.', en: 'Secretes T3 and T4 regulating basal metabolic rate, plus calcitonin assisting calcium homeostasis.'},
  },
  relatedConceptIds: ['ZB_PARATHYROID_SUP_L', 'ZB_PARATHYROID_INF_L', 'FMA7394', 'FMA55099', 'ZB_CN10_L'],
  details: [
    {id: 'tx:FMA9603:lobes', nameVi: 'Hai thùy bên & eo tuyến giáp', nameEn: 'Lateral lobes & isthmus', category: 'subpart', summaryVi: 'Hai thùy hình nón áp sát khí quản và sụn giáp, nối qua eo tuyến giáp trước vòng sụn khí quản II–III.', summaryEn: 'Conical lateral lobes embrace trachea and thyroid cartilage, connected anteriorly by the isthmus over tracheal rings II–III.'},
    {id: 'tx:FMA9603:rln', nameVi: 'Liên quan thần kinh thanh quản quặt ngược', nameEn: 'Recurrent laryngeal nerve relation', category: 'landmark', summaryVi: 'Chạy trong rãnh khí–thực quản phía sau thùy tuyến giáp, bắt chéo ĐM giáp dưới trước khi vào thanh quản.', summaryEn: 'Courses in the tracheoesophageal groove posterior to each lobe, closely intersecting the inferior thyroid artery.', clinicalPearlVi: 'Phải bảo tồn TK thanh quản quặt ngược và 4 tuyến cận giáp khi cắt tuyến giáp.', clinicalPearlEn: 'Thyroidectomy requires preserving recurrent laryngeal nerves and parathyroid glands.'},
    {id: 'tx:FMA9603:vessels', nameVi: 'Hệ mạch nuôi tuyến giáp', nameEn: 'Thyroid vascular supply', category: 'branch', summaryVi: 'Mạch máu dồi dào từ ĐM giáp trên và ĐM giáp dưới (có thể có ĐM giáp giữa đơn độc).', summaryEn: 'Richly vascularized via paired superior and inferior thyroid arteries (occasionally thyroidea ima artery).'},
  ],
})) written++;

for (const [cid, labelVi, labelEn, isSup, side] of [
  ['ZB_PARATHYROID_SUP_L', 'tuyến cận giáp trên trái', 'left superior parathyroid gland', true, 'left'],
  ['ZB_PARATHYROID_SUP_R', 'tuyến cận giáp trên phải', 'right superior parathyroid gland', true, 'right'],
  ['ZB_PARATHYROID_INF_L', 'tuyến cận giáp dưới trái', 'left inferior parathyroid gland', false, 'left'],
  ['ZB_PARATHYROID_INF_R', 'tuyến cận giáp dưới phải', 'right inferior parathyroid gland', false, 'right'],
]) {
  if (writeProfile(cid, {
    system: 'endocrine',
    archetype: 'surface_regions',
    ta2Query: isSup ? 'superior parathyroid gland' : 'inferior parathyroid gland',
    orientationSide: side,
    orientationVi: `${labelVi.charAt(0).toUpperCase() + labelVi.slice(1)} nằm ở mặt sau thùy ${side === 'left' ? 'trái (+X)' : 'phải (−X)'} tuyến giáp.`,
    orientationEn: `${labelEn.charAt(0).toUpperCase() + labelEn.slice(1)} lies on the posterior aspect of the ${side} thyroid lobe.`,
    structuredFacts: {
      location: {
        vi: isSup ? 'Mặt sau 1/3 trên–giữa thùy tuyến giáp, gần chỗ vào ĐM giáp dưới (nguồn gốc túi hầu IV).' : 'Mặt sau cực dưới thùy tuyến giáp, vị trí giải phẫu thay đổi nhiều hơn (nguồn gốc túi hầu III).',
        en: isSup ? 'Posterior mid-superior thyroid lobe near cricothyroid junction (4th pharyngeal pouch origin).' : 'Posterior inferior pole of thyroid lobe; more variable position (3rd pharyngeal pouch origin).',
      },
      morphology: {vi: 'Hạt dẹt hình bầu dục nhỏ kích thước khoảng 5–6 mm, màu vàng nâu nhạt, bọc trong bao riêng.', en: 'Small ovoid gland (~5–6 mm, ~30–50 mg), yellow-tan in color, enclosed in its own fibrous capsule.'},
      relations: {vi: 'Sát bao xơ sau tuyến giáp và gần đường đi TK thanh quản quặt ngược.', en: 'Closely adherent to posterior thyroid capsule near the recurrent laryngeal nerve.'},
      bloodSupply: {vi: 'Chủ yếu từ nhánh nhỏ của ĐM giáp dưới (một phần từ nhánh nối ĐM giáp trên).', en: 'Predominantly supplied by branches of the inferior thyroid artery.'},
      functionSummary: {vi: 'Tiết hormon cận giáp (PTH) làm tăng canxi máu và giảm phosphat máu qua xương, thận, ruột.', en: 'Secretes parathyroid hormone (PTH), raising serum calcium and lowering phosphate via bone, kidney, and gut.'},
    },
    relatedConceptIds: ['FMA9603'],
    details: [
      {id: `tx:${cid}:surg`, nameVi: 'Ý nghĩa ngoại khoa', nameEn: 'Surgical relevance', category: 'landmark', summaryVi: isSup ? 'Vị trí hằng định hơn cặp dưới, thường nằm trên mức bắt chéo ĐM giáp dưới và TK quặt ngược.' : 'Hay lạc chỗ xuống trung thất trên hoặc nằm dọc dây chằng giáp–ức cùng tuyến ức.', summaryEn: isSup ? 'More constant position, usually dorsal/superior to the RLN–inferior thyroid artery crossing.' : 'More variable; may descend into superior mediastinum near the thymus.', clinicalPearlVi: 'Cắt nhầm cả 4 tuyến gây hạ canxi máu cấp (dấu hiệu Chvostek, Trousseau, co giật tetany).', clinicalPearlEn: 'Inadvertent removal or devascularization of all glands leads to acute hypocalcemia and tetany.'},
    ],
  })) written++;
}

// ============================================================================
// 3. RESPIRATORY (Pharynx, Larynx cartilages/ligaments, 5 Lung Lobes, Pleura, Bronchial Tree)
// ============================================================================
const RESP_ITEMS = [
  ['ZB_NASOPHARYNX', 'tỵ hầu (hầu mũi)', 'nasopharynx', 'midline', 'nasopharynx', 'Phía sau ổ mũi, từ nền sọ đến mặt phẳng khẩu cái mềm.', 'Posterior to nasal cavities, from skull base to soft palate level.', 'Chứa hạnh nhân hầu (VA), lỗ hầu vòi nhĩ và gờ vòi ở thành bên.', 'Contains pharyngeal tonsil (adenoid), pharyngeal opening of auditory tube, and torus tubarius.', 'Dẫn khí hô hấp thuần túy (biểu mô trụ giả tầng có lông chuyển), thông tai giữa qua vòi nhĩ.', 'Purely respiratory airway lined by pseudostratified ciliated epithelium; equalizes middle ear pressure.', 'Viêm VA phì đại có thể làm tắc vòi nhĩ gây viêm tai giữa ứ dịch ở trẻ em.', 'Adenoid hypertrophy can obstruct the auditory tube orifice and predispose to otitis media.', ['ZB_AUD_TUBE_L', 'ZB_OROPHARYNX']],
  ['ZB_OROPHARYNX', 'khẩu hầu (hầu miệng)', 'oropharynx', 'midline', 'oropharynx', 'Phía sau khoang miệng, từ khẩu cái mềm đến bờ trên nắp thanh môn.', 'Posterior to oral cavity, spanning soft palate to upper border of epiglottis.', 'Chứa hạnh nhân khẩu cái (amidan) giữa cung khẩu cái–lưỡi và cung khẩu cái–hầu.', 'Houses palatine tonsils within tonsillar fossae between palatoglossal and palatopharyngeal arches.', 'Giao lộ chung của đường hô hấp và đường tiêu hóa; tham gia phản xạ nuốt.', 'Shared conduit for respiration and deglutition; lined by stratified squamous epithelium.', 'Là vị trí thường gặp của viêm amidan và hội chứng ngưng thở khi ngủ.', 'Common site of tonsillitis and obstructive sleep apnea narrowing.', ['ZB_TONSIL_L', 'ZB_TONSIL_R', 'ZB_NASOPHARYNX', 'ZB_LARYNGOPHARYNX']],
  ['ZB_LARYNGOPHARYNX', 'thanh hầu (hầu thanh quản)', 'laryngopharynx', 'midline', 'laryngopharynx', 'Phía sau thanh quản, từ bờ trên nắp thanh môn đến bờ dưới sụn nhẫn (C6).', 'Posterior to larynx, from superior epiglottis margin to inferior border of cricoid cartilage (C6).', 'Liên tiếp thực quản ở C6; hai bên có ngách lê (xoang lê) nơi hay mắc dị vật.', 'Continues into esophagus at C6; flanked bilaterally by piriform recesses.', 'Dẫn thức ăn từ hầu xuống thực quản đồng thời tránh đường vào thanh quản khi nuốt.', 'Channels food bolus toward esophagus around the laryngeal inlet.', 'Ngách lê là vị trí điển hình bị mắc xương cá và là nơi dễ tổn thương nhánh trong TK thanh quản trên.', 'Piriform recess is a classic foreign-body impaction site adjacent to the internal laryngeal nerve.', ['ZB_OROPHARYNX', 'FMA9615', 'FMA55130']],
  ['FMA55130', 'sụn nắp thanh môn', 'epiglottis', 'midline', 'epiglottis', 'Sụn đàn hồi hình lá nằm phía trước–trên lỗ thanh quản, sau gốc lưỡi.', 'Leaf-shaped elastic cartilage positioned superior and posterior to tongue base and hyoid.', 'Cuống sụn gắn vào mặt trong góc sụn giáp bằng dây chằng giáp–nắp thanh môn.', 'Stem attaches to the internal angle of thyroid cartilage via the thyroepiglottic ligament.', 'Gập xuống che kín tiền đình thanh quản khi nuốt để chống sặc thức ăn vào khí quản.', 'Deflects over the laryngeal inlet during swallowing to prevent aspiration.', 'Viêm nắp thanh môn cấp là cấp cứu đường thở nguy hiểm.', 'Acute epiglottitis is a life-threatening upper airway emergency.', ['FMA55099', 'FMA9615']],
  ['FMA55132', 'màng giáp – móng', 'thyrohyoid membrane', 'midline', 'thyrohyoid membrane', 'Căng từ bờ trên sụn giáp lên bờ trên mặt sau thân và sừng lớn xương móng.', 'Fibroelastic sheet spanning upper border of thyroid cartilage to hyoid bone.', 'Phần giữa dày lên thành dây chằng giáp–móng giữa; hai bên bị bó mạch–TK thanh quản trên chọc xuyên.', 'Thickened centrally as median thyrohyoid ligament; pierced laterally by internal laryngeal nerve and superior laryngeal vessels.', 'Treo thanh quản vào xương móng và tham gia nâng thanh quản khi nuốt.', 'Suspends larynx from the hyoid bone while allowing coordinated elevation in swallowing.', 'Lỗ chọc màng là mốc giải phẫu của bó mạch–TK thanh quản trên.', 'Lateral aperture marks entry of superior laryngeal neurovascular bundle.', ['FMA55099', 'ZB_LIG_THYROHYOID_M']],
  ['ZB_LIG_THYROHYOID_M', 'dây chằng giáp – móng giữa', 'median thyrohyoid ligament', 'midline', 'median thyrohyoid ligament', 'Phần giữa dày lên của màng giáp–móng nối khuyết giáp trên với xương móng.', 'Thickened central band of the thyrohyoid membrane connecting thyroid notch to hyoid.', 'Nằm nông ở đường giữa cổ trước, giữa các cơ dưới móng.', 'Lies superficially at the anterior midline between infrahyoid strap muscles.', 'Tăng cường độ bền cho màng giáp–móng theo chiều dọc khi nuốt và phát âm.', 'Reinforces the anterior thyrohyoid suspension during phonation and deglutition.', null, null, ['FMA55132', 'FMA55099']],
  ['ZB_LIG_THYROHYOID_L', 'dây chằng giáp – móng bên trái', 'left lateral thyrohyoid ligament', 'left', 'lateral thyrohyoid ligament', 'Dây sợi nối đỉnh sừng trên sụn giáp trái với đầu sừng lớn xương móng trái.', 'Fibrous cord linking tip of left superior thyroid horn to greater horn of hyoid.', 'Thường chứa một hạt sụn nhỏ (sụn thóc — cartilago triticea).', 'Frequently contains a small elastic triticeal cartilage nodule.', 'Ổn định cạnh bên phức hợp treo sụn giáp – xương móng trái.', 'Stabilizes the lateral laryngeal suspension complex on the left side.', null, null, ['FMA55132']],
  ['ZB_LIG_THYROHYOID_R', 'dây chằng giáp – móng bên phải', 'right lateral thyrohyoid ligament', 'right', 'lateral thyrohyoid ligament', 'Dây sợi nối đỉnh sừng trên sụn giáp phải với đầu sừng lớn xương móng phải.', 'Fibrous cord linking tip of right superior thyroid horn to greater horn of hyoid.', 'Thường chứa một hạt sụn nhỏ (sụn thóc — cartilago triticea).', 'Frequently contains a small elastic triticeal cartilage nodule.', 'Ổn định cạnh bên phức hợp treo sụn giáp – xương móng phải.', 'Stabilizes the lateral laryngeal suspension complex on the right side.', null, null, ['FMA55132']],
  ['FMA55233', 'dây chằng nhẫn – giáp', 'cricothyroid ligament', 'midline', 'cricothyroid ligament', 'Nối bờ trên cung sụn nhẫn với bờ dưới sụn giáp và tạo nón đàn hồi thanh quản.', 'Connects superior arch of cricoid cartilage to inferior thyroid cartilage (conus elasticus).', 'Bờ tự do phía trên dày lên tạo dây chằng thanh âm hai bên.', 'Its thickened superior free border forms the paired vocal ligaments.', 'Giữ vững khớp nhẫn–giáp và tham gia cấu trúc nón đàn hồi vùng hạ thanh môn.', 'Reinforces anterior laryngeal framework and contributes to the vocal fold core.', 'Màng nhẫn–giáp là vị trí mở khí quản cấp cứu (mở màng nhẫn–giáp).', 'Midline site for emergency surgical cricothyrotomy.', ['FMA55099', 'FMA9615', 'ZB_LIG_CRICOTHYROID_M']],
  ['ZB_LIG_CRICOTHYROID_M', 'dây chằng nhẫn – giáp giữa', 'median cricothyroid ligament', 'midline', 'median cricothyroid ligament', 'Dải đàn hồi ở đường giữa cổ trước nối bờ dưới sụn giáp và bờ trên cung sụn nhẫn.', 'Thickened midline elastic band between inferior thyroid notch and cricoid arch.', 'Sờ thấy là hõm nhỏ ngay dưới lồi thanh quản (trái táo Adam).', 'Palpable soft depression immediately inferior to the laryngeal prominence.', 'Neo chắc phía trước sụn giáp và sụn nhẫn.', 'Anchors the anterior thyroid and cricoid cartilages.', 'Mốc giải phẫu sống còn cho thủ thuật mở màng nhẫn–giáp cấp cứu khi tắc đường thở trên.', 'Primary landmark for emergent cricothyrotomy in "cannot intubate, cannot oxygenate" crises.', ['FMA55099', 'FMA9615']],
  ['FMA55237', 'dây chằng nhẫn – giáp giữa', 'median cricothyroid ligament', 'midline', 'median cricothyroid ligament', 'Dải đàn hồi ở đường giữa cổ trước nối bờ dưới sụn giáp và bờ trên cung sụn nhẫn.', 'Thickened midline elastic band between inferior thyroid notch and cricoid arch.', 'Liên tiếp với nón đàn hồi hai bên ở mặt sâu.', 'Continuous laterally with the conus elasticus.', 'Neo chắc phía trước sụn giáp và sụn nhẫn.', 'Anchors the anterior thyroid and cricoid cartilages.', 'Vị trí rạch mở màng nhẫn–giáp cấp cứu.', 'Emergency surgical airway entry landmark.', ['FMA55099', 'FMA9615']],
  ['FMA55244', 'dây chằng thanh âm', 'vocal ligament', 'midline', 'vocal ligament', 'Cặp dải đàn hồi căng từ góc sụn giáp tới mỏm thanh âm của hai sụn phễu.', 'Paired elastic bands stretching from inner thyroid angle to vocal processes of arytenoids.', 'Nằm trong nếp thanh âm thật, giới hạn khe thanh môn.', 'Forms the vibrating fibrous core of each true vocal fold bordering the rima glottidis.', 'Điều chỉnh độ căng và tần số rung tạo âm thanh (phát âm).', 'Vibrates under expiratory airflow to produce phonation.', 'Độ căng dây chằng thanh âm được tinh chỉnh bởi cơ nhẫn–giáp và cơ giáp–phễu.', 'Tension modulated by cricothyroid and thyroarytenoid/vocalis muscles.', ['FMA55099', 'FMA55109']],
  ['FMA55245', 'dây chằng thanh âm phải', 'right vocal ligament', 'right', 'vocal ligament', 'Căng từ mặt trong góc sụn giáp tới mỏm thanh âm sụn phễu phải.', 'Extends from thyroid angle to vocal process of right arytenoid cartilage.', 'Cốt lõi đàn hồi của dây thanh âm thật phải.', 'Elastic fibrous core of the right true vocal fold.', 'Tạo rung động phát âm và khép bảo vệ đường thở.', 'Essential for phonation and airway protection.', null, null, ['FMA55244']],
  ['FMA55246', 'dây chằng thanh âm trái', 'left vocal ligament', 'left', 'vocal ligament', 'Căng từ mặt trong góc sụn giáp tới mỏm thanh âm sụn phễu trái.', 'Extends from thyroid angle to vocal process of left arytenoid cartilage.', 'Cốt lõi đàn hồi của dây thanh âm thật trái.', 'Elastic fibrous core of the left true vocal fold.', 'Tạo rung động phát âm và khép bảo vệ đường thở.', 'Essential for phonation and airway protection.', null, null, ['FMA55244']],
];

for (const [cid, vi, en, side, ta2, locVi, locEn, relVi, relEn, fnVi, fnEn, pVi, pEn, related] of RESP_ITEMS) {
  const sys = conceptById.get(cid) ? partById.get(conceptById.get(cid).elements[0])?.system : 'respiratory';
  if (writeProfile(cid, {
    system: sys || 'respiratory',
    archetype: 'surface_regions',
    ta2Query: ta2,
    orientationSide: side,
    orientationVi: `${vi.charAt(0).toUpperCase() + vi.slice(1)} nằm ở đường thở trên (${side === 'left' ? 'trái +X' : side === 'right' ? 'phải −X' : 'đường giữa'}).`,
    orientationEn: `${en.charAt(0).toUpperCase() + en.slice(1)} within the upper airway (${side}).`,
    structuredFacts: {
      location: {vi: locVi, en: locEn},
      relations: {vi: relVi, en: relEn},
      functionSummary: {vi: fnVi, en: fnEn},
    },
    relatedConceptIds: related,
    details: [
      {id: `tx:${cid}:loc`, nameVi: 'Vị trí & cấu tạo', nameEn: 'Location & structure', category: 'landmark', summaryVi: locVi, summaryEn: locEn},
      {id: `tx:${cid}:rel`, nameVi: 'Liên quan giải phẫu', nameEn: 'Anatomical relations', category: 'layer_zone', summaryVi: relVi, summaryEn: relEn, clinicalPearlVi: pVi || undefined, clinicalPearlEn: pEn || undefined},
    ],
  })) written++;
}

// 5 Lung Lobes + Parents + Pleura + 5 Lobar Bronchi + 5 Segmental Bronchi Groups
const LUNG_LOBES_DATA = [
  {ids: ['ZB_LUNG_RU', 'FMA7333'], vi: 'thùy trên phổi phải', en: 'upper lobe of right lung', side: 'right', locVi: 'Phần trên phổi phải, từ đỉnh phổi xuống khe ngang (ngang xương sườn IV) và phần trên khe chếch.', locEn: 'Superior third of right lung above horizontal fissure (rib IV) and upper oblique fissure.', morphVi: 'Gồm 3 phân thùy phế quản–phổi: đỉnh (SI), sau (SII) và trước (SIII).', morphEn: 'Subdivided into three bronchopulmonary segments: apical (SI), posterior (SII), and anterior (SIII).', fnVi: 'Trao đổi khí oxy và khí cacbonic; được thông khí bởi phế quản thùy trên phải.', fnEn: 'Gas exchange unit ventilated by the right superior lobar bronchus.', related: ['ZB_BRONCH_RU', 'ZB_SEG_BR_RU', 'FMA7309']},
  {ids: ['ZB_LUNG_RM', 'FMA7383'], vi: 'thùy giữa phổi phải', en: 'middle lobe of right lung', side: 'right', locVi: 'Nằm phía trước–dưới phổi phải, kẹp giữa khe ngang ở trên và khe chếch ở dưới–sau.', locEn: 'Anteroinferior wedge of right lung bounded by horizontal fissure above and oblique fissure below.', morphVi: 'Chỉ có ở phổi phải; gồm 2 phân thùy: ngoài (SIV) và trong (SV).', morphEn: 'Unique to the right lung; contains lateral (SIV) and medial (SV) bronchopulmonary segments.', fnVi: 'Trao đổi khí; được thông khí bởi phế quản thùy giữa phải.', fnEn: 'Gas exchange unit ventilated by the right middle lobar bronchus.', related: ['ZB_BRONCH_RM', 'ZB_SEG_BR_RM', 'FMA7309']},
  {ids: ['ZB_LUNG_RL', 'FMA7334'], vi: 'thùy dưới phổi phải', en: 'lower lobe of right lung', side: 'right', locVi: 'Phần sau–dưới phổi phải, nằm dưới khe chếch và tựa lên vòm hoành phải.', locEn: 'Posteroinferior portion of right lung below oblique fissure, resting on right hemidiaphragm.', morphVi: 'Gồm 5 phân thùy: trên (SVI), đáy trong (SVII), đáy trước (SVIII), đáy ngoài (SIX), đáy sau (SX).', morphEn: 'Five segments: superior (SVI), medial (SVII), anterior (SVIII), lateral (SIX), and posterior basal (SX).', fnVi: 'Trao đổi khí chủ yếu vùng nền phổi phải; dị vật dễ rơi vào phế quản thùy dưới phải.', fnEn: 'Major basal gas exchange region; common destination for aspirated foreign bodies.', related: ['ZB_BRONCH_RL', 'ZB_SEG_BR_RL', 'FMA7309']},
  {ids: ['ZB_LUNG_LU', 'FMA7370'], vi: 'thùy trên phổi trái', en: 'upper lobe of left lung', side: 'left', locVi: 'Phần trước–trên phổi trái, trên khe chếch; có khuyết tim và lưỡi phổi (lingula).', locEn: 'Anterosuperior portion of left lung above oblique fissure, featuring cardiac notch and lingula.', morphVi: 'Gồm các phân thùy đỉnh–sau (SI+II), trước (SIII), lưỡi trên (SIV) và lưỡi dưới (SV).', morphEn: 'Contains apicoposterior (SI+II), anterior (SIII), superior lingular (SIV), and inferior lingular (SV) segments.', fnVi: 'Trao đổi khí; tương ứng hợp nhất thùy trên và thùy giữa bên phải.', fnEn: 'Ventilated by left superior lobar bronchus; lingula is homologous to right middle lobe.', related: ['ZB_BRONCH_LU', 'ZB_SEG_BR_LU', 'FMA7310']},
  {ids: ['ZB_LUNG_LL', 'FMA7371'], vi: 'thùy dưới phổi trái', en: 'lower lobe of left lung', side: 'left', locVi: 'Phần sau–dưới phổi trái, dưới khe chếch và tựa lên vòm hoành trái.', locEn: 'Posteroinferior portion of left lung below oblique fissure, resting on left hemidiaphragm.', morphVi: 'Gồm 4–5 phân thùy: trên (SVI) và nhóm đáy (đáy trước–trong, đáy ngoài, đáy sau).', morphEn: 'Superior (SVI) and basal segments (anteromedial, lateral, posterior basal).', fnVi: 'Trao đổi khí vùng nền phổi trái; được thông khí bởi phế quản thùy dưới trái.', fnEn: 'Gas exchange unit ventilated by the left inferior lobar bronchus.', related: ['ZB_BRONCH_LL', 'ZB_SEG_BR_LL', 'FMA7310']},
];

for (const ld of LUNG_LOBES_DATA) {
  for (const cid of ld.ids) {
    if (writeProfile(cid, {
      system: 'respiratory',
      archetype: 'multi_part_organ',
      ta2Query: ld.en,
      orientationSide: ld.side,
      orientationVi: `${ld.vi.charAt(0).toUpperCase() + ld.vi.slice(1)} thuộc phổi ${ld.side === 'left' ? 'trái (+X)' : 'phải (−X)'}.`,
      orientationEn: `${ld.en.charAt(0).toUpperCase() + ld.en.slice(1)} of the ${ld.side} lung.`,
      structuredFacts: {
        location: {vi: ld.locVi, en: ld.locEn},
        morphology: {vi: ld.morphVi, en: ld.morphEn},
        bloodSupply: {vi: 'Cấp máu chức năng từ nhánh ĐM phổi (trao đổi khí) và nuôi dưỡng nhu mô từ ĐM phế quản.', en: 'Functional perfusion from pulmonary artery branches; parenchymal supply from bronchial arteries.'},
        functionSummary: {vi: ld.fnVi, en: ld.fnEn},
      },
      relatedConceptIds: ld.related,
      details: [
        {id: `tx:${cid}:seg`, nameVi: 'Phân thùy phế quản – phổi', nameEn: 'Bronchopulmonary segments', category: 'subpart', summaryVi: ld.morphVi, summaryEn: ld.morphEn},
        {id: `tx:${cid}:pos`, nameVi: 'Vị trí & ranh giới khe', nameEn: 'Position & fissure boundaries', category: 'landmark', summaryVi: ld.locVi, summaryEn: ld.locEn},
      ],
    })) written++;
  }
}

for (const cid of ['FMA9583', 'ZB_PLEURA']) {
  if (writeProfile(cid, {
    system: 'respiratory',
    archetype: 'multi_part_organ',
    ta2Query: 'pleura',
    orientationSide: 'bilateral',
    orientationVi: 'Màng phổi là bao thanh mạc kép lót quanh hai phổi và mặt trong thành ngực.',
    orientationEn: 'Double-layered serous membrane enveloping each lung and lining the thoracic cavity.',
    structuredFacts: {
      location: {vi: 'Khoang màng phổi nằm giữa lá tạng (bám sát nhu mô phổi) và lá thành (lót thành ngực, hoành, trung thất).', en: 'Surrounds each lung with visceral pleura adherent to parenchyma and parietal pleura lining thorax.'},
      morphology: {vi: 'Khoang ảo có áp suất âm chứa lớp dịch thanh mạc mỏng (khoảng 5–15 mL) giúp hai lá trượt êm ái.', en: 'Potential negative-pressure cavity containing thin serous film (~5–15 mL) minimizing friction.'},
      relations: {vi: 'Tạo các ngách sườn–hoành và sườn–trung thất; chọc dịch màng phổi thường ở bờ trên xương sườn.', en: 'Forms costodiaphragmatic and costomediastinal recesses; thoracentesis enters above rib superior margin.'},
      functionSummary: {vi: 'Truyền lực giãn nở của lồng ngực và cơ hoành sang phổi nhờ sức căng bề mặt áp suất âm.', en: 'Couples lung expansion to thoracic wall and diaphragm movement via negative intrapleural pressure.'},
    },
    relatedConceptIds: ['FMA7309', 'FMA7310'],
    details: [
      {id: `tx:${cid}:layers`, nameVi: 'Lá tạng & lá thành', nameEn: 'Visceral & parietal layers', category: 'layer_zone', summaryVi: 'Lá tạng không có cảm giác đau bản thể; lá thành giàu thần kinh gian sườn và thần kinh hoành nên rất nhạy đau.', summaryEn: 'Visceral pleura is autonomic (pain-insensitive); parietal pleura is somatically innervated and pain-sensitive.'},
      {id: `tx:${cid}:recess`, nameVi: 'Ngách sườn – hoành', nameEn: 'Costodiaphragmatic recess', category: 'landmark', summaryVi: 'Nơi thấp nhất của khoang màng phổi, thường đọng dịch đầu tiên khi tràn dịch màng phổi.', summaryEn: 'Dependent pleural gutter where pleural effusions accumulate first.', clinicalPearlVi: 'Tràn khí hoặc tràn dịch màng phổi làm mất áp suất âm gây xẹp phổi.', clinicalPearlEn: 'Air (pneumothorax) or fluid (effusion) disrupts negative pressure and collapses lung tissue.'},
    ],
  })) written++;
}

for (const [cid, vi, en, side, lobar] of [
  ['ZB_BRONCH_RU', 'phế quản thùy trên phổi phải', 'right superior lobar bronchus', 'right', true],
  ['ZB_BRONCH_RM', 'phế quản thùy giữa phổi phải', 'right middle lobar bronchus', 'right', true],
  ['ZB_BRONCH_RL', 'phế quản thùy dưới phổi phải', 'right inferior lobar bronchus', 'right', true],
  ['ZB_BRONCH_LU', 'phế quản thùy trên phổi trái', 'left superior lobar bronchus', 'left', true],
  ['ZB_BRONCH_LL', 'phế quản thùy dưới phổi trái', 'left inferior lobar bronchus', 'left', true],
  ['ZB_SEG_BR_RU', 'phế quản phân thùy thùy trên phổi phải', 'segmental bronchi of right upper lobe', 'right', false],
  ['ZB_SEG_BR_RM', 'phế quản phân thùy thùy giữa phổi phải', 'segmental bronchi of right middle lobe', 'right', false],
  ['ZB_SEG_BR_RL', 'phế quản phân thùy thùy dưới phổi phải', 'segmental bronchi of right lower lobe', 'right', false],
  ['ZB_SEG_BR_LU', 'phế quản phân thùy thùy trên phổi trái', 'segmental bronchi of left upper lobe', 'left', false],
  ['ZB_SEG_BR_LL', 'phế quản phân thùy thùy dưới phổi trái', 'segmental bronchi of left lower lobe', 'left', false],
]) {
  if (writeProfile(cid, {
    system: 'respiratory',
    archetype: 'vascular_neural_tree',
    ta2Query: en,
    orientationSide: side,
    orientationVi: `${vi.charAt(0).toUpperCase() + vi.slice(1)} thuộc cây phế quản ${side === 'left' ? 'trái (+X)' : 'phải (−X)'}.`,
    orientationEn: `${en.charAt(0).toUpperCase() + en.slice(1)} within the ${side} bronchial tree.`,
    structuredFacts: {
      location: {vi: lobar ? 'Tách trực tiếp từ phế quản chính trong vùng rốn phổi và đi vào thùy tương ứng.' : 'Tách từ phế quản thùy đi vào lõi từng phân thùy phế quản–phổi độc lập.', en: lobar ? 'Branches from the main bronchus at the hilum into its corresponding lung lobe.' : 'Branches from the lobar bronchus supplying independent bronchopulmonary segments.'},
      morphology: {vi: 'Thành có các mảnh sụn trong không đều, cơ trơn Reissessen và niêm mạc biểu mô trụ giả tầng có lông chuyển.', en: 'Irregular hyaline cartilage plates, smooth muscle layer, and ciliated pseudostratified respiratory epithelium.'},
      bloodSupply: {vi: 'Nuôi dưỡng bởi các động mạch phế quản tách từ ĐM chủ ngực (hoặc ĐM gian sườn sau phải).', en: 'Supplied by bronchial arteries arising from thoracic aorta or right posterior intercostal artery.'},
      functionSummary: {vi: lobar ? 'Dẫn và phân phối khí từ phế quản chính vào từng thùy phổi.' : 'Dẫn khí đến từng đơn vị phẫu thuật–chức năng độc lập (phân thùy phổi).', en: lobar ? 'Conducts inspired/expired air between main bronchus and lobe.' : 'Ventilates anatomically and surgically resectable bronchopulmonary segments.'},
    },
    relatedConceptIds: ['FMA7394'],
    details: [
      {id: `tx:${cid}:tree`, nameVi: lobar ? 'Phân nhánh thế hệ II' : 'Phân nhánh thế hệ III', nameEn: lobar ? 'Secondary (lobar) division' : 'Tertiary (segmental) division', category: 'branch', summaryVi: lobar ? 'Mỗi phổi phải có 3 phế quản thùy; phổi trái có 2 phế quản thùy.' : 'Mỗi phế quản phân thùy kèm theo 1 nhánh ĐM phổi tạo thành cuống phân thùy độc lập.', summaryEn: lobar ? 'Right lung has 3 lobar bronchi; left lung has 2 lobar bronchi.' : 'Each segmental bronchus accompanies a pulmonary artery branch forming a resectable unit.'},
    ],
  })) written++;
}

// ============================================================================
// 4. SENSORY (Ear: Tympanic, Malleus, Incus, Stapes, Cochlea High-LOD, Vestibule High-LOD, Auditory Tube, Auricle)
// ============================================================================
const EAR_PROFILES = [
  ['TYMP', 'màng nhĩ', 'tympanic membrane', 'tympanic membrane', 'Nằm ở đáy ống tai ngoài, ngăn cách tai ngoài với hòm nhĩ (tai giữa).', 'Set obliquely at the medial end of external acoustic meatus, separating external and middle ear.', 'Màng mỏng bán trong suốt đường kính khoảng 9–10 mm gồm phần căng và phần chùng; cán xương búa bám mặt trong.', 'Thin semitransparent oval membrane (~9–10 mm) with pars tensa and pars flaccida; malleus handle attaches medially.', 'Hứng sóng âm và rung động truyền cơ học vào chuỗi xương con tai giữa.', 'Captures airborne acoustic pressure waves and transfers vibration to the malleus.', 'Soi tai thấy tam giác sáng ở góc phần tư trước–dưới; rách màng nhĩ gây nghe kém dẫn truyền.', 'Cone of light appears anteroinferiorly on otoscopy; perforation causes conductive hearing loss.', ['ZB_MALLEUS_L', 'ZB_MALLEUS_R']],
  ['MALLEUS', 'xương búa', 'malleus', 'malleus', 'Xương con ngoài cùng trong hòm nhĩ (tai giữa), gắn mặt trong màng nhĩ.', 'Most lateral auditory ossicle in the tympanic cavity, attached to the tympanic membrane.', 'Xương con lớn nhất (khoảng 8 mm), gồm chỏm, cổ, cán và hai mỏm (trước, ngoài).', 'Largest ossicle (~8 mm) comprising head, neck, handle (manubrium), anterior and lateral processes.', 'Nhận rung động từ màng nhĩ và truyền qua khớp búa–đe sang xương đe.', 'Transmits tympanic membrane vibrations across the incudomalleolar joint to the incus.', 'Cơ căng màng nhĩ (CN V3) bám vào cán búa giúp giảm biên độ rung khi có tiếng ồn lớn.', 'Tensor tympani (CN V3) pulls the handle medially to dampen loud low-frequency sounds.', ['ZB_TYMP_L', 'ZB_INCUS_L']],
  ['INCUS', 'xương đe', 'incus', 'incus', 'Nằm giữa xương búa và xương bàn đạp trong khoang hòm nhĩ.', 'Middle auditory ossicle articulating between malleus and stapes.', 'Hình răng hàm gồm thân xương, trụ ngắn và trụ dài tận cùng bằng mỏm đậu.', 'Molar-shaped bone with body, short crus, and long crus ending at the lenticular process.', 'Làm đòn bẩy khuếch đại và truyền cơ năng từ xương búa sang xương bàn đạp.', 'Acts as a mechanical lever relaying sound energy from malleus to stapes.', 'Trụ dài xương đe dễ bị tiêu xương do viêm tai giữa mạn hoặc cholesteatoma.', 'The long crus is vulnerable to ischemic necrosis in chronic otitis media.', ['ZB_MALLEUS_L', 'ZB_STAPES_L']],
  ['STAPES', 'xương bàn đạp', 'stapes', 'stapes', 'Xương con trong cùng của tai giữa; nền xương đậy kín cửa sổ bầu dục vào tiền đình.', 'Innermost auditory ossicle; its footplate seats in the oval window of the vestibule.', 'Xương nhỏ nhất cơ thể người (khoảng 3 mm, khoảng 3 mg), gồm chỏm, hai trụ (trước/sau) và nền.', 'Smallest bone in the human body (~3 mm, ~3 mg) with head, anterior/posterior crura, and footplate.', 'Tập trung và khuếch đại áp lực âm thanh (khoảng 20 lần) vào nội dịch/ngoại dịch tai trong.', 'Amplifies acoustic pressure (~20×) into the fluid-filled cochlea via the oval window.', 'Xơ cứng xương bàn đạp (otosclerosis) gây cố định nền xương và điếc dẫn truyền tiến triển.', 'Otosclerosis fixes the stapes footplate in the oval window, causing conductive deafness.', ['ZB_INCUS_L', 'ZB_COCHLEA_L', 'ZB_VESTIBULE_L']],
  ['COCHLEA', 'ốc tai', 'cochlea', 'cochlea', 'Nằm ở phía trước–trong mê đạo xương trong phần đá xương thái dương.', 'Anterior-medial part of the bony labyrinth inside the petrous temporal bone.', 'Xoắn khoảng 2,5–2,75 vòng quanh trụ ốc tai (modiolus), gồm 3 thang: tiền đình, giữa (ống ốc tai) và nhĩ.', 'Coils ~2.5–2.75 turns around the modiolus, enclosing scala vestibuli, scala media, and scala tympani.', 'Chuyển đổi năng lượng cơ học của sóng âm thành xung thần kinh thính giác (cơ quan Corti) gửi theo CN VIII.', 'Transduces fluid sound waves into cochlear neural impulses via hair cells in the organ of Corti.', 'Cơ quan tiếp âm phân tần (tonotopic): đáy ốc tai nghe âm cao, đỉnh ốc tai nghe âm trầm.', 'Tonotopic organization: base encodes high frequencies while apex encodes low frequencies.', ['ZB_VESTIBULE_L', 'ZB_CN8_L', 'ZB_STAPES_L']],
  ['VESTIBULE', 'tiền đình và các ống bán khuyên', 'vestibule and semicircular canals', 'vestibule', 'Nằm sau–ngoài ốc tai trong phần đá xương thái dương (hệ mê đạo xương).', 'Posterior-lateral bony labyrinth inside petrous temporal bone, directly behind the cochlea.', 'Gồm khoang tiền đình trung tâm (soan nang, cầu nang) và 3 ống bán khuyên (trước, sau, ngoài) vuông góc nhau.', 'Central vestibule (utricle, saccule) plus three orthogonal semicircular canals (anterior, posterior, lateral).', 'Cảm nhận gia tốc thẳng, trọng lực (soan nang/cầu nang) và gia tốc góc xoay đầu (3 ống bán khuyên).', 'Detects linear acceleration/gravity (otolith organs) and rotational head acceleration (semicircular canals).', 'Sỏi tai lạc chỗ vào ống bán khuyên sau gây chóng mặt tư thế kịch phát lành tính (BPPV).', 'Dislodged otoconia in the posterior canal cause benign paroxysmal positional vertigo (BPPV).', ['ZB_COCHLEA_L', 'ZB_CN8_L']],
  ['AUD_TUBE', 'vòi nhĩ', 'auditory tube', 'auditory tube', 'Nối thành trước hòm nhĩ (tai giữa) thông xuống thành bên tỵ hầu (hầu mũi).', 'Connects anterior wall of tympanic cavity downward and medially to lateral nasopharynx.', 'Dài khoảng 3,5 cm gồm 1/3 sau–ngoài bằng xương và 2/3 trước–trong bằng sụn–màng.', '~3.5 cm long: posterolateral one-third bony and anteromedial two-thirds cartilaginous.', 'Cân bằng áp suất không khí hai bên màng nhĩ và dẫn lưu dịch tiết tai giữa ra hầu.', 'Equalizes middle ear pressure with atmospheric pressure and drains secretions to nasopharynx.', 'Ở trẻ em vòi nhĩ ngắn, nằm ngang và rộng hơn nên dễ viêm tai giữa ngược dòng từ mũi họng.', 'In children the tube is shorter, wider, and more horizontal, increasing otitis media risk.', ['ZB_NASOPHARYNX', 'ZB_TYMP_L']],
  ['AURICLE', 'loa tai', 'auricle', 'auricle', 'Gắn ở mặt ngoài sọ vùng thái dương, bao quanh lối vào ống tai ngoài.', 'Attached laterally to the temporal region framing the external acoustic meatus.', 'Khung sụn đàn hồi phủ da dính chặt, tạo các gờ đặc trưng: vành tai, đối vành, loa, bình tai, đối bình và dái tai.', 'Elastic cartilage framework covered tightly by skin forming helix, antihelix, concha, tragus, antitragus, and lobule.', 'Thu gom và định hướng sóng âm vào ống tai ngoài, hỗ trợ phân biệt âm trước–sau và trên–dưới.', 'Collects and funnels sound waves into the external canal, aiding spatial sound localization.', 'Tụ máu sụn vành tai không dẫn lưu sớm có thể gây hoại tử sụn biến dạng (“tai súp lơ”).', 'Untreated auricular hematoma deprives perichondrium blood supply causing cauliflower ear deformity.', ['ZB_TYMP_L']],
];

for (const [key, viBase, enBase, ta2, locVi, locEn, morphVi, morphEn, fnVi, fnEn, pVi, pEn, rel] of EAR_PROFILES) {
  for (const side of ['L', 'R']) {
    const cid = `ZB_${key}_${side}`;
    const s = side === 'L' ? 'left' : 'right';
    const vi = `${viBase} ${side === 'L' ? 'trái' : 'phải'}`;
    const en = `${s} ${enBase}`;
    if (writeProfile(cid, {
      system: 'sensory',
      archetype: 'surface_regions',
      ta2Query: ta2,
      orientationSide: s,
      orientationVi: `${vi.charAt(0).toUpperCase() + vi.slice(1)} thuộc cơ quan thính giác – thăng bằng bên ${side === 'L' ? 'trái (+X)' : 'phải (−X)'}.`,
      orientationEn: `${en.charAt(0).toUpperCase() + en.slice(1)} of the ${s} auditory–vestibular apparatus.`,
      structuredFacts: {
        location: {vi: locVi, en: locEn},
        morphology: {vi: morphVi, en: morphEn},
        functionSummary: {vi: fnVi, en: fnEn},
      },
      relatedConceptIds: rel,
      details: [
        {id: `tx:${cid}:morph`, nameVi: 'Hình thể & cấu tạo', nameEn: 'Morphology & structure', category: 'landmark', summaryVi: morphVi, summaryEn: morphEn},
        {id: `tx:${cid}:fn`, nameVi: 'Chức năng & lâm sàng', nameEn: 'Function & clinical note', category: 'layer_zone', summaryVi: fnVi, summaryEn: fnEn, clinicalPearlVi: pVi, clinicalPearlEn: pEn},
      ],
    })) written++;
  }
}

// ============================================================================
// 5. LYMPHATIC (Regional Lymph Node Chains & Palatine Tonsils)
// ============================================================================
const LYMPH_PROFILES = [
  {ids: [['ZB_LN_CERV_DEEP_L', 'chuỗi hạch bạch huyết cổ sâu trái', 'left deep cervical lymph nodes', 'left'], ['ZB_LN_CERV_DEEP_R', 'chuỗi hạch bạch huyết cổ sâu phải', 'right deep cervical lymph nodes', 'right']], ta2: 'deep cervical lymph nodes', locVi: 'Chạy dọc tĩnh mạch cảnh trong dưới cơ ức–đòn–chũm, từ nền sọ tới góc tĩnh mạch.', locEn: 'Along the internal jugular vein deep to sternocleidomastoid from skull base to venous angle.', terVi: 'Nhận dẫn lưu chung của hầu hết vùng đầu–mặt–cổ (trực tiếp hoặc qua nhóm hạch nông) trước khi vào thân cảnh.', terEn: 'Final common drainage pathway for head and neck lymphatics emptying into the jugular trunk.', pearlVi: 'Hạch cảnh–hai thân bụng (amidan) và hạch cảnh–vai móng (lưỡi) là mốc tầm soát di căn ung thư đầu cổ.', pearlEn: 'Jugulodigastric and juguloomohyoid nodes are critical sentinel stations for oral and pharyngeal cancers.'},
  {ids: [['ZB_LN_CERV_SUP_L', 'chuỗi hạch bạch huyết cổ nông trái', 'left superficial cervical lymph nodes', 'left'], ['ZB_LN_CERV_SUP_R', 'chuỗi hạch bạch huyết cổ nông phải', 'right superficial cervical lymph nodes', 'right']], ta2: 'superficial cervical lymph nodes', locVi: 'Nằm nông dọc tĩnh mạch cảnh ngoài và mặt ngoài cơ ức–đòn–chũm.', locEn: 'Superficial along external jugular vein and outer aspect of sternocleidomastoid.', terVi: 'Nhận bạch huyết từ da vùng cổ bên, loa tai sau, tuyến mang tai rồi đổ vào chuỗi hạch cổ sâu.', terEn: 'Drains lateral neck skin, posterior auricle, and parotid region toward deep cervical nodes.'},
  {ids: [['ZB_LN_CERV_ANT', 'chuỗi hạch bạch huyết cổ trước', 'anterior cervical lymph nodes', 'midline']], ta2: 'anterior cervical lymph nodes', locVi: 'Nằm trước và cạnh khí quản, dưới xương móng ở vùng cổ trước.', locEn: 'Located anterior and lateral to trachea and larynx below hyoid bone.', terVi: 'Dẫn lưu bạch huyết từ thanh quản, khí quản đoạn cổ và tuyến giáp.', terEn: 'Drains larynx, cervical trachea, and thyroid gland.'},
  {ids: [['ZB_LN_AX_L', 'chuỗi hạch bạch huyết nách trái', 'left axillary lymph nodes', 'left'], ['ZB_LN_AX_R', 'chuỗi hạch bạch huyết nách phải', 'right axillary lymph nodes', 'right']], ta2: 'axillary lymph nodes', locVi: 'Tập trung trong hố nách quanh tĩnh mạch nách, gồm 5 nhóm (trước, sau, ngoài, trung tâm, đỉnh).', locEn: 'Embedded in axillary fat around axillary vein in five groups (anterior, posterior, lateral, central, apical).', terVi: 'Dẫn lưu toàn bộ chi trên, thành ngực–bụng trên rốn và khoảng 75% bạch huyết tuyến vú.', terEn: 'Drains entire upper limb, upper trunk wall, and ~75% of mammary gland lymph.', pearlVi: 'Là vị trí di căn hạch vùng quan trọng nhất trong phân giai đoạn ung thư vú.', pearlEn: 'Primary regional staging basin for breast carcinoma metastasis.'},
  {ids: [['ZB_LN_MEDIASTINAL', 'chuỗi hạch bạch huyết trung thất', 'mediastinal lymph nodes', 'midline']], ta2: 'mediastinal lymph nodes', locVi: 'Phân bố dọc khí–phế quản, quai ĐM chủ, màng ngoài tim và cạnh thực quản trong trung thất.', locEn: 'Distributed along trachea, bronchi, aortic arch, pericardium, and esophagus in mediastinum.', terVi: 'Dẫn lưu phổi, màng phổi tạng, tim, thực quản đoạn ngực và tuyến ức.', terEn: 'Drains lungs, visceral pleura, heart, thoracic esophagus, and thymus.', pearlVi: 'Hệ thống phân nhóm hạch trung thất (IASLC) giữ vai trò trung tâm trong đánh giá giai đoạn N của ung thư phổi.', pearlEn: 'IASLC mediastinal nodal stations determine N-staging in lung cancer.'},
  {ids: [['ZB_LN_MESENTERIC', 'chuỗi hạch bạch huyết mạc treo', 'mesenteric lymph nodes', 'midline']], ta2: 'mesenteric lymph nodes', locVi: 'Nằm trong lá mạc treo ruột non dọc các nhánh của động mạch mạc treo tràng trên.', locEn: 'Within the mesentery along superior mesenteric artery branches and vascular arcades.', terVi: 'Dẫn lưu hồi–hỗng tràng và hấp thu nhũ trấp giàu lipid về bể dưỡng chấp.', terEn: 'Drains small intestine lymph and lipid-rich chyle into the intestinal trunk and cisterna chyli.'},
  {ids: [['ZB_LN_PARAAORTIC', 'chuỗi hạch bạch huyết cạnh động mạch chủ bụng', 'para-aortic lymph nodes', 'midline']], ta2: 'lumbar lymph nodes', locVi: 'Xếp thành các nhóm trước, bên và sau động mạch chủ bụng từ chạc ba chậu tới cơ hoành.', locEn: 'Pre-aortic, lateral aortic, and retro-aortic chains along the abdominal aorta.', terVi: 'Nhận bạch huyết từ thận, thượng thận, tinh hoàn/buồng trứng và các hạch chậu chung.', terEn: 'Drains kidneys, adrenals, gonads (testes/ovaries), and common iliac chains.'},
  {ids: [['ZB_LN_ILIAC_EXT_L', 'chuỗi hạch bạch huyết chậu ngoài trái', 'left external iliac lymph nodes', 'left'], ['ZB_LN_ILIAC_EXT_R', 'chuỗi hạch bạch huyết chậu ngoài phải', 'right external iliac lymph nodes', 'right']], ta2: 'external iliac lymph nodes', locVi: 'Chạy dọc động–tĩnh mạch chậu ngoài trên eo chậu trên.', locEn: 'Follows external iliac vessels along the pelvic brim.', terVi: 'Nhận bạch huyết từ chuỗi hạch bẹn, thành bụng dưới, phần trước bàng quang và đổ lên hạch chậu chung.', terEn: 'Receives drainage from inguinal nodes, lower abdominal wall, and anterior bladder.'},
  {ids: [['ZB_LN_ILIAC_COM', 'chuỗi hạch bạch huyết chậu chung', 'common iliac lymph nodes', 'midline']], ta2: 'common iliac lymph nodes', locVi: 'Dọc động–tĩnh mạch chậu chung trước đốt sống L4–L5.', locEn: 'Along common iliac vessels anterior to L4–L5 vertebrae.', terVi: 'Trạm trung gian gom bạch huyết từ chuỗi chậu ngoài và chậu trong chuyển lên chuỗi cạnh ĐM chủ bụng.', terEn: 'Intermediate relay receiving external and internal iliac lymph toward para-aortic chains.'},
  {ids: [['ZB_LN_ING_L', 'chuỗi hạch bạch huyết bẹn trái', 'left inguinal lymph nodes', 'left'], ['ZB_LN_ING_R', 'chuỗi hạch bạch huyết bẹn phải', 'right inguinal lymph nodes', 'right']], ta2: 'inguinal lymph nodes', locVi: 'Nằm dưới dây chằng bẹn trong tam giác đùi (gồm nhóm nông và nhóm sâu cạnh TM đùi).', locEn: 'Below the inguinal ligament in the femoral triangle (superficial and deep groups).', terVi: 'Dẫn lưu chi dưới, tầng sinh môn, bìu/âm hộ, hậu môn dưới đường lược và thành bụng dưới rốn.', terEn: 'Drains lower limb, perineum, scrotum/vulva, distal anal canal, and infraumbilical wall.'},
  {ids: [['ZB_TONSIL_L', 'hạnh nhân khẩu cái trái', 'left palatine tonsil', 'left'], ['ZB_TONSIL_R', 'hạnh nhân khẩu cái phải', 'right palatine tonsil', 'right']], ta2: 'palatine tonsil', locVi: 'Nằm trong hố hạnh nhân giữa hai cung khẩu cái–lưỡi và khẩu cái–hầu (eo họng).', locEn: 'Nested in the tonsillar fossa between palatoglossal and palatopharyngeal arches of oropharynx.', terVi: 'Thuộc vòng bạch huyết Waldeyer bảo vệ miễn dịch cửa ngõ hầu miệng; dẫn lưu về hạch cảnh–hai thân bụng.', terEn: 'Part of Waldeyer lymphoid ring providing mucosal immunity; drains to jugulodigastric node.'},
];

for (const lp of LYMPH_PROFILES) {
  for (const [cid, vi, en, side] of lp.ids) {
    if (writeProfile(cid, {
      system: 'lymphatic',
      archetype: 'multi_part_organ',
      ta2Query: lp.ta2,
      orientationSide: side,
      orientationVi: `${vi.charAt(0).toUpperCase() + vi.slice(1)} thuộc hệ bạch huyết vùng (${side === 'left' ? 'trái +X' : side === 'right' ? 'phải −X' : 'đường giữa'}).`,
      orientationEn: `${en.charAt(0).toUpperCase() + en.slice(1)} regional lymphatic station (${side}).`,
      structuredFacts: {
        location: {vi: lp.locVi, en: lp.locEn},
        territory: {vi: lp.terVi, en: lp.terEn},
        functionSummary: {vi: 'Lọc bạch huyết, bẫy kháng nguyên/mầm bệnh và kích hoạt đáp ứng miễn dịch lympho T–B.', en: 'Filters lymph, traps pathogens/antigens, and supports adaptive T/B lymphocyte immune activation.'},
      },
      details: [
        {id: `tx:${cid}:drain`, nameVi: 'Vùng dẫn lưu', nameEn: 'Drainage basin', category: 'layer_zone', summaryVi: lp.terVi, summaryEn: lp.terEn, clinicalPearlVi: lp.pearlVi, clinicalPearlEn: lp.pearlEn},
      ],
    })) written++;
  }
}

// ============================================================================
// 6. MUSCULAR (15 New Muscles from Batch 2A + Buccinator — DIRECT HMU 2025 TABLE MAPPING!)
// ============================================================================
const MUSCLE_EN_TRANSLATIONS = {
  'latissimus dorsi': {
    origin: 'Spinous processes T7–L5, median sacral crest, thoracolumbar fascia, posterior third of iliac crest.',
    insertion: 'Floor of intertubercular sulcus (bicipital groove) of humerus.',
    action: 'Extends, adducts, and medially rotates the humerus at the shoulder joint.',
    innervation: 'Thoracodorsal nerve (C6–C8).',
  },
  'rectus abdominis': {
    origin: 'Pubic crest and pubic symphysis.',
    insertion: 'Costal cartilages V–VII and xiphoid process of sternum.',
    action: 'Flexes trunk anteriorly, compresses abdominal viscera, and supports expiration.',
    innervation: 'Thoracoabdominal nerves (anterior rami of T7–T12).',
  },
  'internal oblique': {
    origin: 'Thoracolumbar fascia, anterior iliac crest, lateral inguinal ligament.',
    insertion: 'Inferior borders of ribs X–XII, linea alba, and pectineal line via conjoint tendon.',
    action: 'Compresses abdomen; bilaterally flexes trunk; unilaterally rotates/bends ipsilaterally.',
    innervation: 'Anterior rami of T7–T12, iliohypogastric, and ilioinguinal nerves.',
  },
  'transversus abdominis': {
    origin: 'Internal surfaces of costal cartilages VII–XII, thoracolumbar fascia, iliac crest, inguinal ligament.',
    insertion: 'Linea alba, pubic crest, and pectineal line via conjoint tendon.',
    action: 'Deepest abdominal wall muscle; compresses and stabilizes abdominal viscera.',
    innervation: 'Anterior rami of T7–T12, iliohypogastric, and ilioinguinal nerves.',
  },
  'quadratus lumborum': {
    origin: 'Iliolumbar ligament and posterior internal lip of iliac crest.',
    insertion: 'Inferior border of rib XII and transverse processes of L1–L4 vertebrae.',
    action: 'Fixes rib XII during inspiration; laterally flexes lumbar spine ipsilaterally.',
    innervation: 'Anterior rami of T12 and L1–L4 spinal nerves.',
  },
  buccinator: {
    origin: 'Alveolar processes of maxilla and mandible and pterygomandibular raphe.',
    insertion: 'Fibers blend into orbicularis oris at the angle of the mouth (modiolus).',
    action: 'Compresses cheek against teeth during chewing, blowing, and whistling.',
    innervation: 'Buccal branch of facial nerve (CN VII).',
  },
  occipitofrontalis: {
    origin: 'Frontal belly: epicranial aponeurosis; occipital belly: superior nuchal line.',
    insertion: 'Frontal belly: skin of eyebrows/forehead; occipital belly: epicranial aponeurosis.',
    action: 'Raises eyebrows, wrinkles forehead horizontally, and retracts scalp.',
    innervation: 'Temporal and posterior auricular branches of facial nerve (CN VII).',
  },
  'orbicularis oculi': {
    origin: 'Medial orbital margin, medial palpebral ligament, and lacrimal bone.',
    insertion: 'Lateral palpebral raphe and skin surrounding the orbital margin.',
    action: 'Closes eyelids gently (palpebral) or tightly (orbital); aids tear drainage.',
    innervation: 'Temporal and zygomatic branches of facial nerve (CN VII).',
  },
  'orbicularis oris': {
    origin: 'Maxilla and mandible midline fibers and interlacing neighboring facial muscles.',
    insertion: 'Skin and mucous membrane surrounding the oral fissure and modiolus.',
    action: 'Closes, purses, and protrudes the lips during speech and eating.',
    innervation: 'Buccal and marginal mandibular branches of facial nerve (CN VII).',
  },
  'zygomaticus major': {
    origin: 'Lateral surface of zygomatic bone.',
    insertion: 'Angle of mouth (modiolus) blending with orbicularis oris.',
    action: 'Draws angle of mouth superolaterally as in smiling.',
    innervation: 'Zygomatic and buccal branches of facial nerve (CN VII).',
  },
  masseter: {
    origin: 'Zygomatic arch and maxillary process of zygomatic bone.',
    insertion: 'Lateral surface of mandibular ramus and angle of mandible.',
    action: 'Powerfully elevates mandible to close jaws; assists protraction.',
    innervation: 'Masseteric branch of mandibular nerve (CN V3).',
  },
  temporalis: {
    origin: 'Temporal fossa floor and deep surface of temporal fascia.',
    insertion: 'Coronoid process and anterior border of mandibular ramus.',
    action: 'Elevates mandible (anterior fibers) and retracts mandible (posterior fibers).',
    innervation: 'Deep temporal branches of mandibular nerve (CN V3).',
  },
  'medial pterygoid': {
    origin: 'Medial surface of lateral pterygoid plate, palatine bone, and maxillary tuberosity.',
    insertion: 'Medial surface of mandibular angle and ramus.',
    action: 'Elevates mandible and assists contralateral grinding movement.',
    innervation: 'Medial pterygoid branch of mandibular nerve (CN V3).',
  },
  'lateral pterygoid': {
    origin: 'Greater wing of sphenoid and lateral surface of lateral pterygoid plate.',
    insertion: 'Pterygoid fovea of mandibular neck and TMJ articular disc/capsule.',
    action: 'Depresses mandible (opens mouth), protrudes jaw, side-to-side chewing.',
    innervation: 'Lateral pterygoid branch of mandibular nerve (CN V3).',
  },
  'extensor digitorum brevis': {
    origin: 'Dorsal lateral surface of calcaneus and inferior extensor retinaculum.',
    insertion: 'Long extensor tendons of toes II–IV (and base of proximal phalanx I).',
    action: 'Assists extension of metatarsophalangeal and IP joints of toes II–IV.',
    innervation: 'Deep fibular (peroneal) nerve (S1–S2).',
  },
};

const MUSCLE_CONCEPT_MAP = [
  ['latissimus dorsi', ['FMA13357', 'ZA_13357_L', 'ZA_13357_R']],
  ['rectus abdominis', ['FMA9628', 'ZA_9628_L', 'ZA_9628_R']],
  ['internal oblique', ['FMA13891', 'ZA_13891_L', 'ZA_13891_R']],
  ['transversus abdominis', ['FMA15570', 'ZA_15570_L', 'ZA_15570_R']],
  ['quadratus lumborum', ['FMA15569', 'ZA_15569_L', 'ZA_15569_R']],
  ['buccinator', ['FMA46838', 'ZB_BUCCINATOR_L', 'ZB_BUCCINATOR_R']],
  ['occipitofrontalis', ['FMA9624', 'ZA_9624_FRONT_L', 'ZA_9624_FRONT_R', 'ZA_9624_OCC_L', 'ZA_9624_OCC_R']],
  ['orbicularis oculi', ['FMA46779', 'ZA_46779_ORB_L', 'ZA_46779_ORB_R', 'ZA_46779_PALP_L', 'ZA_46779_PALP_R']],
  ['orbicularis oris', ['FMA46841', 'ZA_46841_L', 'ZA_46841_R']],
  ['zygomaticus major', ['FMA46810', 'ZA_46810_L', 'ZA_46810_R']],
  ['masseter', ['FMA48996', 'ZA_48996_SUP_L', 'ZA_48996_SUP_R', 'ZA_48996_DEEP_L', 'ZA_48996_DEEP_R']],
  ['temporalis', ['FMA49004', 'ZA_49004_L', 'ZA_49004_R']],
  ['medial pterygoid', ['FMA49011', 'ZA_49011_L', 'ZA_49011_R']],
  ['lateral pterygoid', ['FMA49015', 'ZA_49015_SUP_L', 'ZA_49015_SUP_R', 'ZA_49015_INF_L', 'ZA_49015_INF_R']],
  ['extensor digitorum brevis', ['FMA51140', 'ZA_51140_L', 'ZA_51140_R']],
];

for (const [mKey, cids] of MUSCLE_CONCEPT_MAP) {
  const m = muscleByEn.get(mKey);
  const enData = MUSCLE_EN_TRANSLATIONS[mKey];
  if (!m || !enData) throw new Error(`Missing curated muscle table entry: ${mKey}`);
  const hmuRef = `HMU2025 tr.${m.sourcePage}`;
  for (const cid of cids) {
    const c = conceptById.get(cid);
    if (!c) continue;
    const s = sideInfo(cid, c.name);
    if (writeProfile(cid, {
      system: 'muscular',
      archetype: 'muscle_attachment',
      ta2Query: mKey,
      orientationSide: s.side,
      orientationVi: `${m.nameVi}${s.viAdj ? ' ' + s.viAdj : ''} thuộc hệ cơ (${s.viSideCap}). Nguồn bảng cơ Giải phẫu người YHN 2025 tr.${m.sourcePage}.`,
      orientationEn: `${c.name.charAt(0).toUpperCase() + c.name.slice(1)} (${s.enSideCap}). Attachment data aligned with HMU 2025 p.${m.sourcePage}.`,
      hmu2025Ref: {
        chapter: m.chapter,
        sectionHeading: m.tableTitle || m.nameVi,
        pages: [m.sourcePage],
      },
      defaultSourceRef: hmuRef,
      structuredFacts: {
        origin: {vi: m.origin, en: enData.origin, sourcePage: m.sourcePage},
        insertion: {vi: m.insertion, en: enData.insertion, sourcePage: m.sourcePage},
        action: {vi: m.action, en: enData.action, sourcePage: m.sourcePage},
        innervation: {vi: m.innervation, en: enData.innervation, sourcePage: m.sourcePage},
      },
      details: [
        {id: `tx:${cid}:origin`, nameVi: 'Nguyên ủy', nameEn: 'Origin', category: 'origin', summaryVi: m.origin, summaryEn: enData.origin, sourceRef: hmuRef},
        {id: `tx:${cid}:insertion`, nameVi: 'Bám tận', nameEn: 'Insertion', category: 'insertion', summaryVi: m.insertion, summaryEn: enData.insertion, sourceRef: hmuRef},
        {id: `tx:${cid}:action`, nameVi: 'Động tác & chi phối thần kinh', nameEn: 'Action & innervation', category: 'layer_zone', summaryVi: `${m.action} Chi phối: ${m.innervation}`, summaryEn: `${enData.action} Innervation: ${enData.innervation}`, sourceRef: hmuRef},
      ],
    })) written++;
  }
}

// ============================================================================
// 7. CONNECTIVE / LIGAMENTS & MENISCI (Knee ACL/PCL/MCL/LCL/Menisci, Spine ALL/PLL/Flavum, Shoulder/Elbow/Hip/Ankle)
// ============================================================================
const LIG_PROFILES = [
  {ids: ['FMA44614', 'ZA_44614_L', 'ZA_44614_R'], ta2: 'anterior cruciate ligament', locVi: 'Trong bao khớp gối (ngoài bao hoạt dịch), chạy chếch từ sau–ngoài ra trước–trong.', locEn: 'Intracapsular, extrasynovial knee ligament running obliquely anteromedially.', att1Vi: 'Mặt trong lồi cầu ngoài xương đùi (phần sau–trên).', att1En: 'Posteromedial aspect of the lateral femoral condyle.', att2Vi: 'Vùng gian lồi cầu trước mâm chày.', att2En: 'Anterior intercondylar area of the tibial plateau.', fnVi: 'Ngăn xương chày trượt ra trước so với xương đùi và hạn chế xoay trong quá mức.', fnEn: 'Prevents anterior tibial translation relative to femur and limits rotational instability.', clinVi: 'Chấn thương thể thao hay gặp (đổi hướng đột ngột); khám bằng nghiệm pháp Lachman và ngăn kéo trước.', clinEn: 'Common pivoting sports injury; diagnosed clinically via Lachman and anterior drawer tests.', related: ['FMA24474', 'FMA24475', 'FMA44617', 'FMA44620']},
  {ids: ['FMA44617', 'ZA_44617_L', 'ZA_44617_R'], ta2: 'posterior cruciate ligament', locVi: 'Trong khớp gối, dày và khỏe hơn dây chằng chéo trước, chạy chếch ra trước–trong.', locEn: 'Intracapsular knee ligament, stronger and thicker than ACL, passing anteromedially.', att1Vi: 'Mặt ngoài lồi cầu trong xương đùi.', att1En: 'Lateral aspect of the medial femoral condyle.', att2Vi: 'Vùng gian lồi cầu sau mâm chày.', att2En: 'Posterior intercondylar area of the tibia.', fnVi: 'Ngăn xương chày trượt ra sau so với xương đùi; giữ vững chính khi gấp gối.', fnEn: 'Primary restraint against posterior tibial translation relative to femur.', clinVi: 'Thường rách do chấn thương lực trực tiếp vào mặt trước đầu trên cẳng chân khi gối gấp (va táp-lô).', clinEn: 'Classically injured by dashboard trauma pushing the flexed tibia posteriorly; tested with posterior drawer.', related: ['FMA44614', 'FMA24474']},
  {ids: ['FMA44600', 'ZA_44600_SUP_L', 'ZA_44600_SUP_R', 'ZA_44600_DEEP_L', 'ZA_44600_DEEP_R'], ta2: 'tibial collateral ligament', locVi: 'Dải rộng, dẹt ở mặt trong khớp gối; phần sâu dính chặt vào bao khớp và sụn chêm trong.', locEn: 'Broad flat band along medial knee; deep fibers fuse with capsule and medial meniscus.', att1Vi: 'Mỏm trên lồi cầu trong xương đùi.', att1En: 'Medial epicondyle of femur.', att2Vi: 'Mặt trong đầu trên xương chày (phía sau chân ngỗng).', att2En: 'Medial surface of proximal tibia (deep to pes anserinus).', fnVi: 'Giữ vững khớp gối chống lực vẹo ngoài (valgus).', fnEn: 'Primary restraint against valgus stress at the knee joint.', clinVi: 'Tổn thương lực vẹo ngoài có thể tạo “tam chứng bất hạnh O’Donoghue” (MCL + sụn chêm trong + ACL).', clinEn: 'Valgus trauma may produce the unhappy triad involving MCL, medial meniscus, and ACL.', related: ['FMA44620', 'FMA44614']},
  {ids: ['FMA9660', 'ZA_9660_L', 'ZA_9660_R'], ta2: 'fibular collateral ligament', locVi: 'Dải tròn chắc ở mặt ngoài khớp gối, tách biệt với bao khớp và sụn chêm ngoài.', locEn: 'Cord-like band on lateral knee, distinct from joint capsule and lateral meniscus.', att1Vi: 'Mỏm trên lồi cầu ngoài xương đùi.', att1En: 'Lateral epicondyle of femur.', att2Vi: 'Mặt ngoài chỏm xương mác.', att2En: 'Lateral surface of the head of fibula.', fnVi: 'Giữ vững khớp gối chống lực vẹo trong (varus).', fnEn: 'Primary restraint against varus stress at the knee joint.', clinVi: 'Khám bằng nghiệm pháp kéo vẹo trong (varus stress) ở tư thế gối hơi gấp 20–30°.', clinEn: 'Evaluated with varus stress test at 20–30° of knee flexion.', related: ['FMA44631']},
  {ids: ['FMA44620', 'ZA_44620_L', 'ZA_44620_R'], ta2: 'medial meniscus', locVi: 'Sụn sợi hình chữ C nằm trên mâm chày trong, mặt ngoài dính dây chằng bên chày.', locEn: 'C-shaped fibrocartilage pad on medial tibial plateau, firmly attached to MCL.', att1Vi: 'Sừng trước bám vùng gian lồi cầu trước mâm chày.', att1En: 'Anterior horn attaches to anterior intercondylar area.', att2Vi: 'Sừng sau bám vùng gian lồi cầu sau ngay trước PCL.', att2En: 'Posterior horn attaches anterior to PCL insertion.', fnVi: 'Giảm xóc, phân tán lực nén, tăng độ tương thích và bôi trơn khớp gối.', fnEn: 'Shock absorption, load distribution, joint congruity, and lubrication.', clinVi: 'Ít di động hơn sụn chêm ngoài nên dễ bị rách khi xoay vặn gối chịu lực.', clinEn: 'Less mobile than lateral meniscus and more prone to tearing during twisting loads.', related: ['FMA44600', 'FMA44631']},
  {ids: ['FMA44631', 'ZA_44631_L', 'ZA_44631_R'], ta2: 'lateral meniscus', locVi: 'Sụn sợi hình chữ O (tròn gần kín) trên mâm chày ngoài, không dính dây chằng bên mác.', locEn: 'More circular (O-shaped) fibrocartilage on lateral tibial plateau, free from LCL.', att1Vi: 'Sừng trước bám phía trước gò gian lồi cầu ngoài.', att1En: 'Anterior horn attaches near anterior intercondylar eminence.', att2Vi: 'Sừng sau bám ngay sau gò gian lồi cầu trong/ngoài.', att2En: 'Posterior horn attaches behind intercondylar eminence.', fnVi: 'Giảm xóc, phân phối tải trọng vùng ngoài khớp gối và hỗ trợ lăn–trượt lồi cầu.', fnEn: 'Load transmission, shock absorption, and dynamic stabilization of lateral knee compartment.', clinVi: 'Di động hơn sụn chêm trong nhờ gân cơ khoeo tách rời với LCL.', clinEn: 'More mobile than medial meniscus, separated from LCL by popliteus tendon.', related: ['FMA9660', 'FMA44620']},
  {ids: ['FMA31893'], ta2: 'anterior longitudinal ligament', locVi: 'Chạy dọc mặt trước–bên toàn bộ các thân đốt sống và đĩa đệm từ C1 đến xương cùng.', locEn: 'Runs vertically along anterior/anterolateral vertebral bodies and discs from C1 to sacrum.', att1Vi: 'Củ trước đốt đội (C1) và phần nền xương chẩm.', att1En: 'Anterior tubercle of atlas (C1) and basiocciput.', att2Vi: 'Mặt trước–trên xương cùng.', att2En: 'Anterior superior aspect of sacrum.', fnVi: 'Hạn chế ưỡn quá mức cột sống và chống trượt đĩa đệm ra trước.', fnEn: 'Limits spinal hyperextension and reinforces anterior annulus fibrosus.', clinVi: 'Dây chằng rất chắc; tổn thương thường gặp trong chấn thương giật cổ kiểu “roi da” (whiplash).', clinEn: 'Strongest longitudinal spinal restraint; can fail in severe hyperextension (whiplash) injuries.'},
  {ids: ['FMA31894'], ta2: 'posterior longitudinal ligament', locVi: 'Nằm trong ống sống, áp mặt sau thân đốt sống và đĩa đệm từ C2 đến xương cùng.', locEn: 'Within vertebral canal along posterior vertebral bodies and discs from C2 to sacrum.', att1Vi: 'Liên tiếp màng mái từ thân đốt trục (C2).', att1En: 'Continuous with tectorial membrane from axis (C2).', att2Vi: 'Ống xương cùng.', att2En: 'Floor of sacral canal.', fnVi: 'Hạn chế cúi quá mức cột sống và ngăn đĩa đệm thoát vị thẳng ra sau.', fnEn: 'Limits spinal flexion and partially resists direct posterior disc herniation.', clinVi: 'Do hẹp dần về vùng thắt lưng nên đĩa đệm hay thoát vị lệch sau–bên chèn rễ thần kinh.', clinEn: 'Narrows in lumbar region, predisposing discs to posterolateral herniation toward nerve roots.'},
  {ids: ['FMA76816'], ta2: 'ligamentum flavum', locVi: 'Các lá dây chằng đàn hồi màu vàng căng giữa hai bản đốt sống liên tiếp (từ C2–S1).', locEn: 'Paired yellow elastic bands bridging adjacent vertebral laminae (C2–S1).', att1Vi: 'Bờ dưới mặt trước bản đốt sống trên.', att1En: 'Anterior inferior surface of superior lamina.', att2Vi: 'Bờ trên mặt sau bản đốt sống dưới.', att2En: 'Posterior superior surface of inferior lamina.', fnVi: 'Bảo vệ mặt sau tủy sống, duy trì độ cong sinh lý và hỗ trợ dựng thẳng lưng khi đứng.', fnEn: 'Forms posterior canal wall, preserves lordosis, and assists elastic recoil from flexion.', clinVi: 'Phì đại dây chằng vàng là nguyên nhân thường gặp gây hẹp ống sống thắt lưng ở người lớn tuổi.', clinEn: 'Hypertrophy/buckling contributes to lumbar spinal stenosis in older adults.'},
  {ids: ['ZA_SUPRASPIN_LIG'], ta2: 'supraspinous ligament', locVi: 'Chạy dọc đỉnh các mỏm gai đốt sống từ C7 xuống mào cùng giữa (liên tiếp dây chằng gáy ở cổ).', locEn: 'Spans tips of spinous processes from C7 to median sacral crest (continues as nuchal ligament).', att1Vi: 'Đỉnh mỏm gai C7 và các đốt sống ngực–thắt lưng.', att1En: 'Spinous process apices C7–L5.', att2Vi: 'Mào xương cùng giữa.', att2En: 'Median sacral crest.', fnVi: 'Hạn chế gập cột sống quá mức cùng với dây chằng gian gai.', fnEn: 'Checks excessive vertebral flexion along the posterior tension band.', clinVi: 'Kim chọc dò tủy sống đi xuyên qua da → dây chằng trên gai → gian gai → dây chằng vàng.'},
  {ids: ['ZA_INTERSPIN_LIG'], ta2: 'interspinous ligament', locVi: 'Nằm giữa các mỏm gai liền kề từ gốc đến đỉnh mỏm gai.', locEn: 'Thin fibrous sheets uniting adjacent spinous processes.', att1Vi: 'Bờ dưới mỏm gai đốt sống trên.', att1En: 'Inferior border of superior spinous process.', att2Vi: 'Bờ trên mỏm gai đốt sống dưới.', att2En: 'Superior border of inferior spinous process.', fnVi: 'Kháng lực xé và gập cúi quá mức cột sống.', fnEn: 'Resists hyperflexion and anterior shear between vertebral segments.'},
];

for (const lp of LIG_PROFILES) {
  for (const cid of lp.ids) {
    if (!conceptById.has(cid)) continue;
    const c = conceptById.get(cid);
    const s = sideInfo(cid, c.name);
    if (writeProfile(cid, {
      system: 'connective',
      archetype: 'surface_regions',
      ta2Query: lp.ta2,
      orientationSide: s.side,
      orientationVi: `${viDisplay(cid, c.name)} — cấu trúc dây chằng/sụn chêm giữ vững khớp (${s.viSideCap}).`,
      orientationEn: `${c.name.charAt(0).toUpperCase() + c.name.slice(1)} stabilizing ligament/meniscus (${s.enSideCap}).`,
      structuredFacts: {
        location: {vi: lp.locVi, en: lp.locEn},
        origin: {vi: lp.att1Vi, en: lp.att1En},
        insertion: {vi: lp.att2Vi, en: lp.att2En},
        functionSummary: {vi: lp.fnVi, en: lp.fnEn},
        ...(lp.clinVi ? {relations: {vi: lp.clinVi, en: lp.clinEn}} : {}),
      },
      relatedConceptIds: lp.related ?? [],
      details: [
        {id: `tx:${cid}:att1`, nameVi: 'Điểm bám 1', nameEn: 'Attachment 1', category: 'origin', summaryVi: lp.att1Vi, summaryEn: lp.att1En},
        {id: `tx:${cid}:att2`, nameVi: 'Điểm bám 2', nameEn: 'Attachment 2', category: 'insertion', summaryVi: lp.att2Vi, summaryEn: lp.att2En},
        {id: `tx:${cid}:fn`, nameVi: 'Chức năng giữ vững & lâm sàng', nameEn: 'Stability & clinical note', category: 'landmark', summaryVi: lp.fnVi, summaryEn: lp.fnEn, clinicalPearlVi: lp.clinVi, clinicalPearlEn: lp.clinEn},
      ],
    })) written++;
  }
}

// ============================================================================
// 8. REMAINING HIGH-LOD CONCEPTS (Cardiac 4 + Coccyx + Ext Carotid/Jugular + Dural Sinuses + Renal Pelvis)
// ============================================================================
const EXTRA_PROFILES = [
  ['FMA7240', 'cardiac', 'multi_part_organ', 'septal leaflet of tricuspid valve', 'midline', 'Lá vách van ba lá bám vào vách liên thất, nằm giữa tâm nhĩ phải và tâm thất phải.', 'Septal cusp of tricuspid valve anchoring near the membranous interventricular septum.', 'Đóng kín lỗ nhĩ–thất phải trong thì tâm thu thất phải; sát nút nhĩ–thất (tam giác Koch).', 'Prevents right ventricular systolic regurgitation; directly borders the triangle of Koch and AV node.', 'Mốc giải phẫu quan trọng khi phẫu thuật van ba lá để tránh gây block nhĩ–thất hoàn toàn.', 'Surgeons avoid deep sutures near the septal base to protect the AV node and bundle of His.', ['FMA7088', 'FMA9457']],
  ['FMA7243', 'cardiac', 'multi_part_organ', 'posterior leaflet of mitral valve', 'midline', 'Lá sau (lá thành) van hai lá nhỏ hơn lá trước, gồm ba thùy (P1–P2–P3) dọc vòng van sau.', 'Posterior (mural) mitral leaflet spanning two-thirds of the annulus with P1–P2–P3 scallops.', 'Phối hợp cùng lá trước ngăn máu phụt ngược về tâm nhĩ trái trong thì tâm thu thất trái.', 'Coapts with anterior leaflet to seal the left AV orifice during ventricular systole.', 'Sa thùy P2 là tổn thương thường gặp nhất trong bệnh lý hở van hai lá thoái hóa.', 'P2 scallop prolapse is the most frequent cause of degenerative mitral regurgitation.', ['FMA7088', 'FMA9531']],
  ['FMA9457', 'cardiac', 'multi_part_organ', 'wall of right atrium', 'midline', 'Thành tâm nhĩ phải tạo bờ phải tim, nhận máu từ TM chủ trên, TM chủ dưới và xoang vành.', 'Forms right cardiac border receiving venous return from SVC, IVC, and coronary sinus.', 'Chứa nút xoang nhĩ (SA) ở chỗ nối TM chủ trên và nút nhĩ–thất (AV) ở tam giác Koch.', 'Contains SA pacemaker node at crista terminalis and AV node near septal tricuspid base.', 'Bề mặt trong có phần sau nhẵn (xoang TM chủ) và phần trước gồ ghề (cơ lược).', 'Smooth posterior sinus venarum contrasts with ridged anterior pectinate muscle wall.', ['FMA7088', 'FMA7240']],
  ['FMA9531', 'cardiac', 'multi_part_organ', 'wall of left atrium', 'midline', 'Thành tâm nhĩ trái nằm sau nhất của tim (sát thực quản), nhận máu giàu oxy từ 4 TM phổi.', 'Posterior-most cardiac chamber directly anterior to esophagus, receiving four pulmonary veins.', 'Tiểu nhĩ trái là nơi dễ hình thành huyết khối khi rung nhĩ mạn tính.', 'Left atrial appendage is the most common site of thrombus formation in atrial fibrillation.', 'Siêu âm tim qua thực quản đánh giá rõ nhất thành sau và tiểu nhĩ trái.', 'Transesophageal echocardiography offers optimal imaging of left atrium and appendage.', ['FMA7088', 'FMA7243']],
  ['FMA20229', 'skeletal', 'surface_regions', 'coccyx', 'midline', 'Xương cụt hình tam giác nhỏ ở tận cùng dưới cột sống, gồm 3–5 đốt sống cụt hợp nhất.', 'Small triangular bone terminating the vertebral column, formed by 3–5 fused coccygeal vertebrae.', 'Gắn với đỉnh xương cùng qua khớp cùng–cụt; nơi bám cơ nâng hậu môn và cơ cụt.', 'Articulates with sacral apex; anchors levator ani, coccygeus, and gluteus maximus fibers.', 'Nâng đỡ nhẹ sàn chậu và tham gia phân bố trọng lực khi ngồi.', 'Provides attachment for pelvic floor ligaments/muscles and slight weight support when seated.', ['ZB_CAUDA_EQUINA']],
  ['ZB_RENAL_PELVIS_L', 'urinary', 'multi_part_organ', 'renal pelvis', 'left', 'Bể thận trái hình phễu dẹt nằm trong xoang và rốn thận trái, nối đài thận lớn với niệu quản trái.', 'Funnel-shaped expansion at the left renal hilum collecting urine from major calyces into ureter.', 'Vị trí chỗ nối bể thận–niệu quản là nơi hẹp tự nhiên dễ bị kẹt sỏi thận.', 'Ureteropelvic junction is a physiological narrowing where renal calculi frequently obstruct.', 'Thu gom nước tiểu từ các đài thận đẩy xuống niệu quản bằng nhu động cơ trơn.', 'Channels urine from calyces into ureter via rhythmic smooth muscle peristalsis.', ['FMA7205']],
  ['ZB_RENAL_PELVIS_R', 'urinary', 'multi_part_organ', 'renal pelvis', 'right', 'Bể thận phải hình phễu dẹt nằm trong xoang và rốn thận phải, nối đài thận lớn với niệu quản phải.', 'Funnel-shaped expansion at the right renal hilum collecting urine from major calyces into ureter.', 'Vị trí chỗ nối bể thận–niệu quản là nơi hẹp tự nhiên dễ bị kẹt sỏi thận.', 'Ureteropelvic junction is a physiological narrowing where renal calculi frequently obstruct.', 'Thu gom nước tiểu từ các đài thận đẩy xuống niệu quản bằng nhu động cơ trơn.', 'Channels urine from calyces into ureter via rhythmic smooth muscle peristalsis.', ['FMA7204']],
];

for (const [cid, sys, arch, ta2, side, locVi, locEn, fnVi, fnEn, pVi, pEn, rel] of EXTRA_PROFILES) {
  const c = conceptById.get(cid);
  if (!c) continue;
  if (writeProfile(cid, {
    system: sys,
    archetype: arch,
    ta2Query: ta2,
    orientationSide: side,
    orientationVi: `${viDisplay(cid, c.name)} (${side === 'left' ? 'bên trái +X' : side === 'right' ? 'bên phải −X' : 'đường giữa'}).`,
    orientationEn: `${c.name.charAt(0).toUpperCase() + c.name.slice(1)} (${side}).`,
    structuredFacts: {
      location: {vi: locVi, en: locEn},
      functionSummary: {vi: fnVi, en: fnEn},
    },
    relatedConceptIds: rel,
    details: [
      {id: `tx:${cid}:loc`, nameVi: 'Vị trí & đặc điểm', nameEn: 'Location & features', category: 'landmark', summaryVi: locVi, summaryEn: locEn},
      {id: `tx:${cid}:fn`, nameVi: 'Chức năng & lâm sàng', nameEn: 'Function & clinical note', category: 'layer_zone', summaryVi: fnVi, summaryEn: fnEn, clinicalPearlVi: pVi, clinicalPearlEn: pEn},
    ],
  })) written++;
}

// ============================================================================
// 9. Clean minor OCR artifact in FMA52748.json (Mandible — keeping verified HMU 2025 p.110-111!)
// ============================================================================
const fma52748Path = join(DATA_DIR, 'FMA52748.json');
if (existsSync(fma52748Path)) {
  const doc = JSON.parse(readFileSync(fma52748Path, 'utf8'));
  doc.orientationGuide = {
    side: 'midline',
    summaryVi: 'Xương hàm dưới định hướng theo trục chuẩn: mặt trước +Z, phía đầu +Y. Gồm thân xương hình chữ U và hai ngành hàm đi lên khớp với xương thái dương.',
    summaryEn: 'Mandible oriented to standard anatomical axes: anterior +Z, superior +Y. Comprises U-shaped body and bilateral rami articulating at the TMJ.',
  };
  doc.details = [
    {
      id: 'hmu:mandible-body-1',
      regionCode: 0,
      placementStatus: 'unplaced',
      ta2Id: 'TA2:838',
      nameVi: 'Thân xương hàm dưới',
      nameEn: 'Body of mandible',
      nameLatin: 'Corpus mandibulae',
      category: 'landmark',
      summaryVi: 'Phần ngang cong lồi hình chữ U, gồm nền dày phía dưới và phần huyệt răng mang răng hàm dưới phía trên.',
      summaryEn: 'U-shaped horizontal portion comprising a thick inferior base and superior alveolar arch supporting mandibular teeth.',
      relatedConceptIds: [],
      sourceRef: 'HMU_2025 p.110',
    },
    {
      id: 'hmu:mandible-ramus-2',
      regionCode: 0,
      placementStatus: 'unplaced',
      ta2Id: 'TA2:856',
      nameVi: 'Ngành hàm & góc hàm',
      nameEn: 'Ramus and angle of mandible',
      nameLatin: 'Ramus mandibulae',
      category: 'landmark',
      summaryVi: 'Bản xương đứng ở hai bên mang mỏm vẹt (bám cơ thái dương) và chỏm lồi cầu (khớp thái dương–hàm).',
      summaryEn: 'Vertical bilateral plate bearing the coronoid process (temporalis) and condylar process (TMJ articulation).',
      relatedConceptIds: ['ZA_49004_L', 'ZA_49004_R'],
      sourceRef: 'HMU_2025 p.111',
    },
  ];
  assertCleanVi('FMA52748.orientationGuide.summaryVi', doc.orientationGuide.summaryVi);
  for (const d of doc.details) {
    assertCleanVi(`FMA52748.${d.id}.nameVi`, d.nameVi, {allowLowercaseStart: true});
    assertCleanVi(`FMA52748.${d.id}.summaryVi`, d.summaryVi);
  }
  writeFileSync(fma52748Path, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
  console.log('Cleaned OCR artifacts in FMA52748.json (verified HMU_2025 p.110–111 preserved).');
}

console.log(`Batch 2C Pro-Inspect population complete: wrote/updated ${written} curated profiles.`);
