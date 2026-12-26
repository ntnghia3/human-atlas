import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MeshoptSimplifier} from 'meshoptimizer';
import {
  appendNewChunk,
  computeCentroid,
  computeNormalOrientationScore,
  computeSmoothNormals,
  DEFAULT_MID_SAGITTAL_X,
  encodeNormalsToInt16,
  ensureOutwardWinding,
  loadAtlasManifest,
  readPartMesh,
} from './lib/atlas-binary.mjs';
import {
  applyAnisotropicToPositions,
  applyPiecewiseAxisAlignment,
  applyTransformToPositions,
  boneAnchorPoints,
  fitAnisotropicBoneFit,
  fitSimilarityTransform,
  positionsCentroid,
} from './lib/alignment.mjs';
import {
  compactMesh,
  evaluateZAnatomyMesh,
  mergeEvaluatedMeshes,
  openBlendFile,
} from './lib/blend-reader.mjs';
import {writeGlb} from './lib/glb-writer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(ROOT, 'public/models');
const ATLAS_PATH = path.join(MODELS_DIR, 'atlas.json');
const HIGH_LOD_DIR = path.join(MODELS_DIR, 'high-lod');
const LOC_CATALOG_PATH = path.join(ROOT, 'data/terminology/research/m04b2i/localization-catalog.json');
const ZA_DIR = path.join(ROOT, '.local-sources/z-anatomy');
const DEFAULT_BLEND_PATH = path.join(ROOT, '.local-sources/Z-Anatomy/Z-Anatomy/Startup.blend');

// Batch 2B: Exact concept IDs created ONLY by Batch 2B (safe to reset idempotently)
const BATCH_2B_CONCEPT_PREFIX = 'ZB_';
const BATCH_2B_PART_PREFIX = 'ZB';
const BATCH_2B_STANDALONE_CONCEPTS = new Set([
  'FMA46787', // olfactory nerve
  'FMA50867', // abducent nerve
  'FMA50868', // facial nerve
  'FMA50869', // vestibulocochlear nerve
  'FMA50870', // glossopharyngeal nerve
  'FMA5731',  // vagus nerve
  'FMA5906',  // brachial plexus
  'FMA7334',  // lower lobe of right lung
  'FMA7195',  // lung
  'FMA9583',  // pleura
  'FMA9603',  // thyroid gland
  'FMA46838', // buccinator
  'FMA20229', // coccyx
]);

// ============================================================================
// BATCH 2B SPECIFICATION TABLES (100% verified present in Startup.blend)
// ============================================================================

const BILATERAL_CRANIAL_NERVES = [
  {zaBase: 'Olfactory nerve (I)', partL: 'ZB0001', partR: 'ZB0002', cidL: 'ZB_CN1_L', cidR: 'ZB_CN1_R', parentId: 'FMA46787', parentEn: 'olfactory nerve', parentVi: 'dây thần kinh khứu giác', nameL: 'Left olfactory nerve', nameR: 'Right olfactory nerve', viL: 'dây thần kinh khứu giác trái', viR: 'dây thần kinh khứu giác phải', minRadius: 0.00085, radiusScale: 1.35, maxTris: 900},
  {zaBase: 'Abducens nerve (VI)', partL: 'ZB0003', partR: 'ZB0004', cidL: 'ZB_CN6_L', cidR: 'ZB_CN6_R', parentId: 'FMA50867', parentEn: 'abducent nerve', parentVi: 'dây thần kinh vận nhãn ngoài', nameL: 'Left abducent nerve', nameR: 'Right abducent nerve', viL: 'dây thần kinh vận nhãn ngoài trái', viR: 'dây thần kinh vận nhãn ngoài phải', minRadius: 0.0008, radiusScale: 1.35, maxTris: 900},
  {zaBase: 'Facial nerve (VII)', partL: 'ZB0005', partR: 'ZB0006', cidL: 'ZB_CN7_L', cidR: 'ZB_CN7_R', parentId: 'FMA50868', parentEn: 'facial nerve', parentVi: 'dây thần kinh mặt', nameL: 'Left facial nerve', nameR: 'Right facial nerve', viL: 'dây thần kinh mặt trái', viR: 'dây thần kinh mặt phải', minRadius: 0.0008, radiusScale: 1.3, maxTris: 1400},
  {zaBase: 'Vestibulocochlear nerve (VIII)', partL: 'ZB0007', partR: 'ZB0008', cidL: 'ZB_CN8_L', cidR: 'ZB_CN8_R', parentId: 'FMA50869', parentEn: 'vestibulocochlear nerve', parentVi: 'dây thần kinh tiền đình – ốc tai', nameL: 'Left vestibulocochlear nerve', nameR: 'Right vestibulocochlear nerve', viL: 'dây thần kinh tiền đình – ốc tai trái', viR: 'dây thần kinh tiền đình – ốc tai phải', minRadius: 0.00085, radiusScale: 1.35, maxTris: 900},
  {zaBase: 'Glossopharyngeal nerve (IX)', partL: 'ZB0009', partR: 'ZB0010', cidL: 'ZB_CN9_L', cidR: 'ZB_CN9_R', parentId: 'FMA50870', parentEn: 'glossopharyngeal nerve', parentVi: 'dây thần kinh thiệt hầu', nameL: 'Left glossopharyngeal nerve', nameR: 'Right glossopharyngeal nerve', viL: 'dây thần kinh thiệt hầu trái', viR: 'dây thần kinh thiệt hầu phải', minRadius: 0.0008, radiusScale: 1.3, maxTris: 1100},
  {zaBase: 'Vagus nerve (X)', partL: 'ZB0011', partR: 'ZB0012', cidL: 'ZB_CN10_L', cidR: 'ZB_CN10_R', parentId: 'FMA5731', parentEn: 'vagus nerve', parentVi: 'dây thần kinh lang thang', nameL: 'Left vagus nerve', nameR: 'Right vagus nerve', viL: 'dây thần kinh lang thang trái', viR: 'dây thần kinh lang thang phải', minRadius: 0.00095, radiusScale: 1.35, maxTris: 1800},
  {zaBase: 'Accessory nerve (XI)', partL: 'ZB0013', partR: 'ZB0014', cidL: 'ZB_CN11_L', cidR: 'ZB_CN11_R', parentId: 'ZB_CN11', parentEn: 'accessory nerve', parentVi: 'dây thần kinh phụ', nameL: 'Left accessory nerve', nameR: 'Right accessory nerve', viL: 'dây thần kinh phụ trái', viR: 'dây thần kinh phụ phải', minRadius: 0.00085, radiusScale: 1.3, maxTris: 1200},
  {zaBase: 'Hypoglossal nerve (XII)', partL: 'ZB0015', partR: 'ZB0016', cidL: 'ZB_CN12_L', cidR: 'ZB_CN12_R', parentId: 'ZB_CN12', parentEn: 'hypoglossal nerve', parentVi: 'dây thần kinh hạ thiệt', nameL: 'Left hypoglossal nerve', nameR: 'Right hypoglossal nerve', viL: 'dây thần kinh hạ thiệt trái', viR: 'dây thần kinh hạ thiệt phải', minRadius: 0.00085, radiusScale: 1.3, maxTris: 1100},
];

const BRACHIAL_PLEXUS_BASES = [
  'Roots of brachial plexus',
  'Superior trunk of brachial plexus',
  'Middle trunk of brachial plexus',
  'Inferior trunk of brachial plexus',
  'Anterior division of superior trunk of brachial plexus',
  'Anterior division of middle trunk of brachial plexus',
  'Anterior division of inferior trunk of brachial plexus',
  'Posterior division of superior trunk of brachial plexus',
  'Posterior division of middle trunk of brachial plexus',
  'Posterior division of inferior trunk of brachial plexus',
  'Posterior cord of brachial plexus',
];

const BILATERAL_LIMB_NERVES = [
  {zaBase: 'Axillary nerve', partL: 'ZB0021', partR: 'ZB0022', cidL: 'ZB_N_AXILLARY_L', cidR: 'ZB_N_AXILLARY_R', nameL: 'Left axillary nerve', nameR: 'Right axillary nerve', viL: 'dây thần kinh nách trái', viR: 'dây thần kinh nách phải', region: 'upper-limb', minRadius: 0.0012, radiusScale: 1.4, maxTris: 1000},
  {zaBase: 'Musculocutaneous nerve', partL: 'ZB0023', partR: 'ZB0024', cidL: 'ZB_N_MUSCULOCUT_L', cidR: 'ZB_N_MUSCULOCUT_R', nameL: 'Left musculocutaneous nerve', nameR: 'Right musculocutaneous nerve', viL: 'dây thần kinh cơ bì trái', viR: 'dây thần kinh cơ bì phải', region: 'upper-limb', minRadius: 0.0012, radiusScale: 1.4, maxTris: 1100},
  {zaBase: 'Median nerve', partL: 'ZB0025', partR: 'ZB0026', cidL: 'ZB_N_MEDIAN_L', cidR: 'ZB_N_MEDIAN_R', nameL: 'Left median nerve', nameR: 'Right median nerve', viL: 'dây thần kinh giữa trái', viR: 'dây thần kinh giữa phải', region: 'upper-limb', minRadius: 0.0014, radiusScale: 1.5, maxTris: 1400},
  {zaBase: 'Ulnar nerve', partL: 'ZB0027', partR: 'ZB0028', cidL: 'ZB_N_ULNAR_L', cidR: 'ZB_N_ULNAR_R', nameL: 'Left ulnar nerve', nameR: 'Right ulnar nerve', viL: 'dây thần kinh trụ trái', viR: 'dây thần kinh trụ phải', region: 'upper-limb', minRadius: 0.0014, radiusScale: 1.5, maxTris: 1400},
  {zaBase: 'Radial nerve', partL: 'ZB0029', partR: 'ZB0030', cidL: 'ZB_N_RADIAL_L', cidR: 'ZB_N_RADIAL_R', nameL: 'Left radial nerve', nameR: 'Right radial nerve', viL: 'dây thần kinh quay trái', viR: 'dây thần kinh quay phải', region: 'upper-limb', minRadius: 0.0014, radiusScale: 1.5, maxTris: 1400},
  {zaBase: 'Femoral nerve', partL: 'ZB0031', partR: 'ZB0032', cidL: 'ZB_N_FEMORAL_L', cidR: 'ZB_N_FEMORAL_R', nameL: 'Left femoral nerve', nameR: 'Right femoral nerve', viL: 'dây thần kinh đùi trái', viR: 'dây thần kinh đùi phải', region: 'lower-limb', minRadius: 0.0016, radiusScale: 1.5, maxTris: 1400},
  {zaBase: 'Obturator nerve', partL: 'ZB0033', partR: 'ZB0034', cidL: 'ZB_N_OBTURATOR_L', cidR: 'ZB_N_OBTURATOR_R', nameL: 'Left obturator nerve', nameR: 'Right obturator nerve', viL: 'dây thần kinh bịt trái', viR: 'dây thần kinh bịt phải', region: 'lower-limb', minRadius: 0.0013, radiusScale: 1.4, maxTris: 1000},
  {zaBase: 'Sciatic nerve', partL: 'ZB0035', partR: 'ZB0036', cidL: 'ZB_N_SCIATIC_L', cidR: 'ZB_N_SCIATIC_R', nameL: 'Left sciatic nerve', nameR: 'Right sciatic nerve', viL: 'dây thần kinh ngồi (tọa) trái', viR: 'dây thần kinh ngồi (tọa) phải', region: 'lower-limb', minRadius: 0.0032, radiusScale: 2.2, maxTris: 1400},
  {zaBase: 'Tibial nerve', partL: 'ZB0037', partR: 'ZB0038', cidL: 'ZB_N_TIBIAL_L', cidR: 'ZB_N_TIBIAL_R', nameL: 'Left tibial nerve', nameR: 'Right tibial nerve', viL: 'dây thần kinh chày trái', viR: 'dây thần kinh chày phải', region: 'lower-limb', minRadius: 0.0018, radiusScale: 1.6, maxTris: 1300},
  {zaBase: 'Common fibular nerve', partL: 'ZB0039', partR: 'ZB0040', cidL: 'ZB_N_FIBULAR_L', cidR: 'ZB_N_FIBULAR_R', nameL: 'Left common fibular nerve', nameR: 'Right common fibular nerve', viL: 'dây thần kinh mác chung trái', viR: 'dây thần kinh mác chung phải', region: 'lower-limb', minRadius: 0.0015, radiusScale: 1.5, maxTris: 1100},
];

const RESPIRATORY_LOBES = [
  {zaName: 'Superior lobe of right lung', partId: 'ZB0101', cid: 'ZB_LUNG_RU', parentIds: ['FMA7333', 'FMA7309', 'FMA7195'], nameEn: 'Upper lobe of right lung', vi: 'thùy trên phổi phải', maxTris: 2600, exportGlb: true},
  {zaName: 'Middle lobe of right lung', partId: 'ZB0102', cid: 'ZB_LUNG_RM', parentIds: ['FMA7383', 'FMA7309', 'FMA7195'], nameEn: 'Middle lobe of right lung', vi: 'thùy giữa phổi phải', maxTris: 2200},
  {zaName: 'Inferior lobe of right lung', partId: 'ZB0103', cid: 'ZB_LUNG_RL', parentIds: ['FMA7334', 'FMA7309', 'FMA7195'], nameEn: 'Lower lobe of right lung', vi: 'thùy dưới phổi phải', maxTris: 2600},
  {zaName: 'Superior lobe of left lung', partId: 'ZB0104', cid: 'ZB_LUNG_LU', parentIds: ['FMA7370', 'FMA7310', 'FMA7195'], nameEn: 'Upper lobe of left lung', vi: 'thùy trên phổi trái', maxTris: 2600, exportGlb: true},
  {zaName: 'Inferior lobe of left lung', partId: 'ZB0105', cid: 'ZB_LUNG_LL', parentIds: ['FMA7371', 'FMA7310', 'FMA7195'], nameEn: 'Lower lobe of left lung', vi: 'thùy dưới phổi trái', maxTris: 2600},
];

const LOBAR_BRONCHI_CURVES = [
  {zaName: 'Right superior lobar bronchus', partId: 'ZB0111', cid: 'ZB_BRONCH_RU', nameEn: 'Right superior lobar bronchus', vi: 'phế quản thùy trên phổi phải', minRadius: 0.0028, maxTris: 1100},
  {zaName: 'Middle lobar bronchus.r', partId: 'ZB0112', cid: 'ZB_BRONCH_RM', nameEn: 'Right middle lobar bronchus', vi: 'phế quản thùy giữa phổi phải', minRadius: 0.0024, maxTris: 1000},
  {zaName: 'Right inferior lobar bronchus', partId: 'ZB0113', cid: 'ZB_BRONCH_RL', nameEn: 'Right inferior lobar bronchus', vi: 'phế quản thùy dưới phổi phải', minRadius: 0.0028, maxTris: 1100},
  {zaName: 'Left superior lobar bronchus', partId: 'ZB0114', cid: 'ZB_BRONCH_LU', nameEn: 'Left superior lobar bronchus', vi: 'phế quản thùy trên phổi trái', minRadius: 0.0028, maxTris: 1100},
  {zaName: 'Left inferior lobar bronchus', partId: 'ZB0115', cid: 'ZB_BRONCH_LL', nameEn: 'Left inferior lobar bronchus', vi: 'phế quản thùy dưới phổi trái', minRadius: 0.0028, maxTris: 1100},
];

const SEGMENTAL_BRONCHI_GROUPS = [
  {
    partId: 'ZB0121', cid: 'ZB_SEG_BR_RU', nameEn: 'Segmental bronchi of right upper lobe', vi: 'phế quản phân thùy thùy trên phổi phải',
    curves: ['Apical segmental bronchus of right lung (BI)', 'Posterior segmental bronchus of right lung (BII)', 'Anterior segmental bronchus of right lung (BIII)'],
    maxTris: 2400,
  },
  {
    partId: 'ZB0122', cid: 'ZB_SEG_BR_RM', nameEn: 'Segmental bronchi of right middle lobe', vi: 'phế quản phân thùy thùy giữa phổi phải',
    curves: ['Lateral segmental bronchus of right lung (BIV)', 'Medial segmental bronchus of right lung (BV)'],
    maxTris: 1800,
  },
  {
    partId: 'ZB0123', cid: 'ZB_SEG_BR_RL', nameEn: 'Segmental bronchi of right lower lobe', vi: 'phế quản phân thùy thùy dưới phổi phải',
    curves: ['Superior segmental bronchus of right lung (BVI)', 'Medial basal segmental bronchus of right lung (BVII)', 'Anterior basal segmental bronchus of right lung (BVIII)', 'Lateral basal segmental bronchus of right lung (BIX)', 'Posterior basal segmental bronchus of right lung (BX)'],
    maxTris: 2800,
  },
  {
    partId: 'ZB0124', cid: 'ZB_SEG_BR_LU', nameEn: 'Segmental bronchi of left upper lobe', vi: 'phế quản phân thùy thùy trên phổi trái',
    curves: ['Apicoposterior segmental bronchus of left lung (BI+BII)', 'Anterior segmental bronchus of left lung (BIII)', 'Superior lingular segmental bronchus of left lung (BIV)', 'Inferior lingular segmental bronchus of left lung (BV)'],
    maxTris: 2600,
  },
  {
    partId: 'ZB0125', cid: 'ZB_SEG_BR_LL', nameEn: 'Segmental bronchi of left lower lobe', vi: 'phế quản phân thùy thùy dưới phổi trái',
    curves: ['Superior segmental bronchus of left lung (BVI)', 'Medial basal segmental bronchus of left lung (BVII)', 'Anterior basal segmental bronchus of left lung (BVIII)', 'Lateral basal segmental bronchus of left lung (BIX)', 'Posterior basal segmental bronchus of left lung (BX)'],
    maxTris: 2800,
  },
];

const AURICLE_PARTS = [
  'Helix',
  'Antihelix',
  'Concha of auricle',
  'Tragus',
  'Antitragus',
  'Lobule of auricle',
  'Crura of antihelix',
  'Apex of auricle',
  'Auricular tubercle',
];

const SENSORY_EAR_BILATERAL = [
  {zaBase: 'Tympanic membrane', partL: 'ZB0201', partR: 'ZB0202', cidL: 'ZB_TYMP_L', cidR: 'ZB_TYMP_R', nameL: 'Left tympanic membrane', nameR: 'Right tympanic membrane', viL: 'màng nhĩ trái', viR: 'màng nhĩ phải', maxTris: 1200, minThickness: 0.0006},
  {zaBase: 'Malleus', partL: 'ZB0203', partR: 'ZB0204', cidL: 'ZB_MALLEUS_L', cidR: 'ZB_MALLEUS_R', nameL: 'Left malleus', nameR: 'Right malleus', viL: 'xương búa trái', viR: 'xương búa phải', maxTris: 1400},
  {zaBase: 'Incus', partL: 'ZB0205', partR: 'ZB0206', cidL: 'ZB_INCUS_L', cidR: 'ZB_INCUS_R', nameL: 'Left incus', nameR: 'Right incus', viL: 'xương đe trái', viR: 'xương đe phải', maxTris: 1200},
  {zaBase: 'Stapes', partL: 'ZB0207', partR: 'ZB0208', cidL: 'ZB_STAPES_L', cidR: 'ZB_STAPES_R', nameL: 'Left stapes', nameR: 'Right stapes', viL: 'xương bàn đạp trái', viR: 'xương bàn đạp phải', maxTris: 1400},
  {zaBase: 'Cochlea', partL: 'ZB0209', partR: 'ZB0210', cidL: 'ZB_COCHLEA_L', cidR: 'ZB_COCHLEA_R', nameL: 'Left cochlea', nameR: 'Right cochlea', viL: 'ốc tai trái', viR: 'ốc tai phải', maxTris: 1800, exportGlbLeft: true},
  {zaBase: 'Vestibule', partL: 'ZB0211', partR: 'ZB0212', cidL: 'ZB_VESTIBULE_L', cidR: 'ZB_VESTIBULE_R', nameL: 'Left vestibule and semicircular canals', nameR: 'Right vestibule and semicircular canals', viL: 'tiền đình và các ống bán khuyên trái', viR: 'tiền đình và các ống bán khuyên phải', maxTris: 2200, exportGlbLeft: true},
  {zaBase: 'Auditory tube', partL: 'ZB0213', partR: 'ZB0214', cidL: 'ZB_AUD_TUBE_L', cidR: 'ZB_AUD_TUBE_R', nameL: 'Left auditory tube', nameR: 'Right auditory tube', viL: 'vòi nhĩ trái', viR: 'vòi nhĩ phải', maxTris: 0, maxSubsurfLevels: 2},
];

const LYMPH_NODE_CHAINS = [
  {partId: 'ZB0301', cid: 'ZB_LN_CERV_DEEP_L', nameEn: 'Left deep cervical lymph nodes', vi: 'chuỗi hạch bạch huyết cổ sâu trái', region: 'neck-larynx', meshes: ['Lateral superior jugular node.l', 'Anterior inferior jugular nodes.l', 'Inferior deep lateral cervical nodes.l'], maxTris: 1600},
  {partId: 'ZB0302', cid: 'ZB_LN_CERV_DEEP_R', nameEn: 'Right deep cervical lymph nodes', vi: 'chuỗi hạch bạch huyết cổ sâu phải', region: 'neck-larynx', meshes: ['Lateral superior jugular node.r', 'Anterior inferior jugular nodes.r', 'Inferior deep lateral cervical nodes.r'], maxTris: 1600},
  {partId: 'ZB0303', cid: 'ZB_LN_CERV_SUP_L', nameEn: 'Left superficial cervical lymph nodes', vi: 'chuỗi hạch bạch huyết cổ nông trái', region: 'neck-larynx', meshes: ['Superficial lateral cervical nodes.l', 'Infra-auricular nodes.l', 'Mastoid nodes.l'], maxTris: 1200},
  {partId: 'ZB0304', cid: 'ZB_LN_CERV_SUP_R', nameEn: 'Right superficial cervical lymph nodes', vi: 'chuỗi hạch bạch huyết cổ nông phải', region: 'neck-larynx', meshes: ['Superficial lateral cervical nodes.r', 'Infra-auricular nodes.r', 'Mastoid nodes.r'], maxTris: 1200},
  {partId: 'ZB0305', cid: 'ZB_LN_CERV_ANT', nameEn: 'Anterior cervical lymph nodes', vi: 'chuỗi hạch bạch huyết cổ trước', region: 'neck-larynx', meshes: ['Superficial anterior cervical nodes', 'Paratracheal cervical nodes'], maxTris: 1200},
  {partId: 'ZB0306', cid: 'ZB_LN_AX_L', nameEn: 'Left axillary lymph nodes', vi: 'chuỗi hạch bạch huyết nách trái', region: 'upper-limb.l', meshes: ['Anterior axillary nodes.l', 'Posterior axillary nodes.l', 'Lateral axillary nodes.l', 'Central axillary nodes.l', 'Apical axillary nodes.l'], maxTris: 2000},
  {partId: 'ZB0307', cid: 'ZB_LN_AX_R', nameEn: 'Right axillary lymph nodes', vi: 'chuỗi hạch bạch huyết nách phải', region: 'upper-limb.r', meshes: ['Anterior axillary nodes.r', 'Posterior axillary nodes.r', 'Lateral axillary nodes.r', 'Central axillary nodes.r', 'Apical axillary nodes.r'], maxTris: 2000},
  {partId: 'ZB0308', cid: 'ZB_LN_MEDIASTINAL', nameEn: 'Mediastinal lymph nodes', vi: 'chuỗi hạch bạch huyết trung thất', region: 'thorax-airway', meshes: ['Superior tracheobronchial nodes', 'Inferior tracheobronchial nodes', 'Paratracheal thoracic nodes', 'Brachiocephalic nodes', 'Prepericardial nodes', 'Lateral pericardial nodes', 'Juxta-oesophageal nodes'], maxTris: 2800},
  {partId: 'ZB0309', cid: 'ZB_LN_MESENTERIC', nameEn: 'Mesenteric lymph nodes', vi: 'chuỗi hạch bạch huyết mạc treo', region: 'abdomen-retro', meshes: ['Central superior mesenteric nodes', 'Paracolic superior mesenteric nodes', 'Juxta-intestinal mesenteric nodes', 'Coeliac nodes'], maxTris: 2400},
  {partId: 'ZB0310', cid: 'ZB_LN_PARAAORTIC', nameEn: 'Para-aortic lymph nodes', vi: 'chuỗi hạch bạch huyết cạnh động mạch chủ bụng', region: 'abdomen-retro', meshes: ['Pre-aortic nodes', 'Lateral aortic nodes', 'Retro-aortic nodes', 'Subaortic nodes', 'Intermediate lumbar nodes'], maxTris: 2200},
  {partId: 'ZB0311', cid: 'ZB_LN_ILIAC_EXT_L', nameEn: 'Left external iliac lymph nodes', vi: 'chuỗi hạch bạch huyết chậu ngoài trái', region: 'abdomen-retro', meshes: ['Intermediate external iliac nodes.l', 'Medial external iliac nodes.l'], maxTris: 1400},
  {partId: 'ZB0312', cid: 'ZB_LN_ILIAC_EXT_R', nameEn: 'Right external iliac lymph nodes', vi: 'chuỗi hạch bạch huyết chậu ngoài phải', region: 'abdomen-retro', meshes: ['Intermediate external iliac nodes.r', 'Medial external iliac nodes.r'], maxTris: 1400},
  {partId: 'ZB0313', cid: 'ZB_LN_ILIAC_COM', nameEn: 'Common iliac lymph nodes', vi: 'chuỗi hạch bạch huyết chậu chung', region: 'abdomen-retro', meshes: ['Intermediate common iliac nodes', 'Lateral common iliac nodes', 'Medial common iliac nodes'], maxTris: 1800},
  {partId: 'ZB0314', cid: 'ZB_LN_ING_L', nameEn: 'Left inguinal lymph nodes', vi: 'chuỗi hạch bạch huyết bẹn trái', region: 'lower-limb.l', meshes: ['Superolateral superficial inguinal nodes.l', 'Superomedial superficial inguinal nodes.l', 'Inferior superficial inguinal nodes.l', '(Proximal deep inguinal node).l', '(Intermediate deep inguinal node).l'], maxTris: 1800},
  {partId: 'ZB0315', cid: 'ZB_LN_ING_R', nameEn: 'Right inguinal lymph nodes', vi: 'chuỗi hạch bạch huyết bẹn phải', region: 'lower-limb.r', meshes: ['Superolateral superficial inguinal nodes.r', 'Superomedial superficial inguinal nodes.r', 'Inferior superficial inguinal nodes.r', '(Proximal deep inguinal node).r', '(Intermediate deep inguinal node).r'], maxTris: 1800},
  {partId: 'ZB0316', cid: 'ZB_TONSIL_L', nameEn: 'Left palatine tonsil', vi: 'hạnh nhân khẩu cái trái', region: 'neck-larynx', meshes: ['Palatine tonsil.l'], maxTris: 800},
  {partId: 'ZB0317', cid: 'ZB_TONSIL_R', nameEn: 'Right palatine tonsil', vi: 'hạnh nhân khẩu cái phải', region: 'neck-larynx', meshes: ['Palatine tonsil.r'], maxTris: 800},
];

// Multi-system High-LOD GLB exports (existing atlas concepts upgraded with Z-Anatomy detail)
const HIGH_LOD_EXISTING_CONCEPTS = [
  {conceptId: 'FMA52748', label: 'Mandible', region: 'head-face', meshes: ['Mandible'], maxTris: 12000, color: [0.87, 0.84, 0.72, 1], roughness: 0.50},
  {
    conceptId: 'FMA67944', label: 'Cerebellum', region: 'cranial-base',
    meshes: [
      'Anterior quadrangular lobule.l', 'Anterior quadrangular lobule.r',
      'Posterior quadrangular lobule.l', 'Posterior quadrangular lobule.r',
      'Superior semilunar lobule.l', 'Superior semilunar lobule.r',
      'Inferior semilunar lobule.l', 'Inferior semilunar lobule.r',
      'Biventral lobule.l', 'Biventral lobule.r',
      'Gracile lobule.l', 'Gracile lobule.r',
      'Tonsil of cerebellum.l', 'Tonsil of cerebellum.r',
      'Flocculus.l', 'Flocculus.r',
      'Lingula of cerebellum', 'Nodule of vermis', 'Pyramis of vermis',
      'Tuber of vermis', 'Uvula of vermis', 'Culmen', 'Declive', 'Folium of vermis', 'Central lobule',
    ],
    maxTris: 12000, color: [0.76, 0.60, 0.53, 1], roughness: 0.38,
  },
  {conceptId: 'FMA7243', label: 'Posterior leaflet of mitral valve', region: 'thorax-heart', meshes: ['Posterior leaflet of left atrioventricular valve'], maxTris: 10000, color: [0.80, 0.75, 0.70, 1], roughness: 0.32},
  {conceptId: 'FMA7240', label: 'Septal leaflet of tricuspid valve', region: 'thorax-heart', meshes: ['Septal leaflet of right atrioventricular valve'], maxTris: 10000, color: [0.80, 0.75, 0.70, 1], roughness: 0.32},
  {conceptId: 'FMA9457', label: 'Wall of right atrium', region: 'thorax-heart', meshes: ['Right atrium'], maxTris: 10000, color: [0.70, 0.38, 0.35, 1], roughness: 0.34},
  {conceptId: 'FMA9531', label: 'Wall of left atrium', region: 'thorax-heart', meshes: ['Left atrium'], maxTris: 10000, color: [0.70, 0.38, 0.35, 1], roughness: 0.34},
  {conceptId: 'FMA7204', label: 'Right kidney', region: 'abdomen-retro', meshes: ['Kidney.r'], maxTris: 9000, color: [0.68, 0.41, 0.33, 1], roughness: 0.34},
  {conceptId: 'FMA7205', label: 'Left kidney', region: 'abdomen-retro', meshes: ['Kidney.l'], maxTris: 9000, color: [0.68, 0.41, 0.33, 1], roughness: 0.34},
  {conceptId: 'FMA13408', label: 'Right sternocleidomastoid', region: 'neck-larynx', meshes: ['Sternocleidomastoid muscle.r'], maxTris: 10000, color: [0.66, 0.36, 0.31, 1], roughness: 0.50},
];

// ============================================================================
// HELPERS
// ============================================================================

function resetPreviouslyIngested2B(atlas, locCatalog) {
  const removePartIds = new Set();
  for (const p of atlas.parts) {
    if (p.id.startsWith(BATCH_2B_PART_PREFIX)) {
      removePartIds.add(p.id);
    }
  }
  if (removePartIds.size === 0 && atlas.chunks.length <= 16) return;

  atlas.parts = atlas.parts.filter(p => !removePartIds.has(p.id));
  while (atlas.chunks.length > 16) {
    const removed = atlas.chunks.pop();
    const binPath = path.join(MODELS_DIR, path.basename(removed.url));
    if (fs.existsSync(binPath)) fs.rmSync(binPath, {force: true});
    if (removed.gzip) {
      const gzPath = path.join(MODELS_DIR, path.basename(removed.gzip));
      if (fs.existsSync(gzPath)) fs.rmSync(gzPath, {force: true});
    }
  }

  const keepConcepts = [];
  const droppedConceptIds = new Set();
  for (const c of atlas.concepts) {
    if (c.id.startsWith(BATCH_2B_CONCEPT_PREFIX) || BATCH_2B_STANDALONE_CONCEPTS.has(c.id)) {
      droppedConceptIds.add(c.id);
      continue;
    }
    const filtered = c.elements.filter(id => !removePartIds.has(id));
    if (filtered.length === 0) {
      droppedConceptIds.add(c.id);
    } else {
      c.elements = filtered;
      keepConcepts.push(c);
    }
  }
  atlas.concepts = keepConcepts;

  if (locCatalog) {
    locCatalog.records = locCatalog.records.filter(r => !droppedConceptIds.has(r.conceptId));
    locCatalog.totalConcepts = locCatalog.records.length;
  }
}

function getAtlasPartPositions(atlas, re, chunkCache, systemFilter = null) {
  const hits = atlas.parts.filter(p => (!systemFilter || p.system === systemFilter) && re.test(p.name));
  if (hits.length === 0) return null;
  let total = 0;
  const arrs = hits.map(p => {
    const m = readPartMesh(atlas, p.id, MODELS_DIR, chunkCache);
    total += m.positions.length;
    return m.positions;
  });
  const merged = new Float32Array(total);
  let off = 0;
  for (const a of arrs) { merged.set(a, off); off += a.length; }
  return merged;
}

function buildBatch2BAlignmentSuite(atlas, blend, chunkCache) {
  const cacheZa = new Map();
  const zaPos = name => {
    if (!cacheZa.has(name)) {
      const raw = blend.readRawMeshGeometry(name);
      cacheZa.set(name, raw ? raw.positions : null);
    }
    return cacheZa.get(name);
  };
  const cacheAt = new Map();
  const atPos = (key, re, sys = null) => {
    if (!cacheAt.has(key)) cacheAt.set(key, getAtlasPartPositions(atlas, re, chunkCache, sys));
    return cacheAt.get(key);
  };

  const fitFromSpecs = (specs, {useAniso = true, useExtrema = false, allowRotation = true} = {}) => {
    const src = [], dst = [], names = [];
    for (const [zaName, atRe, sys = 'skeletal', y0 = 0, y1 = 1] of specs) {
      const zp = zaPos(zaName);
      const ap = atPos(`${sys}:${atRe.source}`, atRe, sys);
      if (!zp || !ap) continue;
      if (useExtrema) {
        const zPts = boneAnchorPoints(zp, y0, y1);
        const aPts = boneAnchorPoints(ap, y0, y1);
        if (zPts && aPts) {
          for (let i = 0; i < zPts.length; i++) { src.push(zPts[i]); dst.push(aPts[i]); }
          names.push(zaName);
        }
      } else {
        const zc = positionsCentroid(zp, y0, y1);
        const ac = positionsCentroid(ap, y0, y1);
        if (zc && ac) { src.push(zc); dst.push(ac); names.push(zaName); }
      }
    }
    const xf = useAniso
      ? fitAnisotropicBoneFit(src, dst)
      : fitSimilarityTransform(src, dst, {allowRotation});
    const cSrc = [], cDst = [];
    for (const [zaName, atRe, sys = 'skeletal', y0 = 0, y1 = 1] of specs) {
      const zp = zaPos(zaName);
      const ap = atPos(`${sys}:${atRe.source}`, atRe, sys);
      if (!zp || !ap) continue;
      const zc = positionsCentroid(zp, y0, y1);
      const ac = positionsCentroid(ap, y0, y1);
      if (zc && ac) { cSrc.push(zc); cDst.push(ac); }
    }
    let cSq = 0;
    for (let i = 0; i < cSrc.length; i++) {
      const tp = useAniso
        ? applyAnisotropicToPositions(xf, new Float32Array(cSrc[i]))
        : applyTransformToPositions(xf, new Float32Array(cSrc[i]));
      cSq += ((tp[0] - cDst[i][0]) ** 2 + (tp[1] - cDst[i][1]) ** 2 + (tp[2] - cDst[i][2]) ** 2) * 1e6;
    }
    xf.centroidRmseMm = cSrc.length ? Number(Math.sqrt(cSq / cSrc.length).toFixed(2)) : 0;
    xf.anchors = names;
    return xf;
  };

  const buildChain = specs => {
    const samples = [];
    for (const [label, zaName, atRe, sys = 'skeletal', y0 = 0, y1 = 1] of specs) {
      const zp = zaPos(zaName);
      const ap = atPos(`${sys}:${atRe.source}`, atRe, sys);
      if (!zp || !ap) continue;
      const zc = positionsCentroid(zp, y0, y1);
      const ac = positionsCentroid(ap, y0, y1);
      if (zc && ac) {
        samples.push({label, srcX: zc[0], srcY: zc[1], srcZ: zc[2], dstX: ac[0], dstY: ac[1], dstZ: ac[2]});
      }
    }
    return samples;
  };

  const regional = {
    'head-face': fitFromSpecs([
      ['Frontal bone', /^Frontal bone$/i],
      ['Occipital bone', /^Occipital bone$/i],
      ['Mandible', /^Mandible$/i],
      ['Maxilla.l', /^Left maxilla$/i],
      ['Maxilla.r', /^Right maxilla$/i],
      ['Zygomatic bone.l', /^Left zygomatic bone$/i],
      ['Zygomatic bone.r', /^Right zygomatic bone$/i],
      ['Temporal bone.l', /^Left temporal bone$/i],
      ['Temporal bone.r', /^Right temporal bone$/i],
    ]),
    'cranial-base': fitFromSpecs([
      ['Frontal bone', /^Frontal bone$/i],
      ['Occipital bone', /^Occipital bone$/i],
      ['Sphenoid bone', /^Sphenoid bone$/i],
      ['Temporal bone.l', /^Left temporal bone$/i],
      ['Temporal bone.r', /^Right temporal bone$/i],
      ['Maxilla.l', /^Left maxilla$/i],
      ['Maxilla.r', /^Right maxilla$/i],
      ['Mandible', /^Mandible$/i],
    ]),
    'temporal-ear.l': fitFromSpecs([
      ['Temporal bone.l', /^Left temporal bone$/i],
    ], {useAniso: false, useExtrema: true, allowRotation: false}),
    'temporal-ear.r': fitFromSpecs([
      ['Temporal bone.r', /^Right temporal bone$/i],
    ], {useAniso: false, useExtrema: true, allowRotation: false}),
    'neck-larynx': fitFromSpecs([
      ['Hyoid bone', /^Hyoid bone$/i],
      ['Thyroid cartilage', /^Thyroid cartilage$/i, 'respiratory'],
      ['Cricoid cartilage', /^Cricoid cartilage$/i, 'respiratory'],
      ['Atlas (C1)', /^Atlas$/i],
      ['Axis (C2)', /^Axis$/i],
      ['Vertebra C4', /^Fourth cervical vertebra$/i],
      ['Vertebra C6', /^Sixth cervical vertebra$/i],
      ['Vertebra C7', /^Seventh cervical vertebra$/i],
      ['Manubrium of sternum', /^Manubrium$/i],
    ]),
    'thorax-airway': fitFromSpecs([
      ['Trachea', /^Trachea$/i, 'respiratory'],
      ['Body of sternum', /^Body of sternum$/i],
      ['Manubrium of sternum', /^Manubrium$/i],
      ['Vertebra T1', /^First thoracic vertebra$/i],
      ['Vertebra T4', /^Fourth thoracic vertebra$/i],
      ['Vertebra T8', /^Eighth thoracic vertebra$/i],
      ['Vertebra T12', /^Twelfth thoracic vertebra$/i],
      ['First rib.l', /^Left first rib$/i],
      ['First rib.r', /^Right first rib$/i],
      ['Fourth rib.l', /^Left fourth rib$/i],
      ['Fourth rib.r', /^Right fourth rib$/i],
      ['Eighth rib.l', /^Left eighth rib$/i],
      ['Eighth rib.r', /^Right eighth rib$/i],
    ]),
    'thorax-heart': fitFromSpecs([
      ['Right atrium', /^Wall of right atrium$/i, 'cardiac'],
      ['Left atrium', /^Wall of left atrium$/i, 'cardiac'],
      ['Right ventricle', /^Cavity of right ventricle$/i, 'cardiac'],
      ['Left ventricle', /^Cavity of left ventricle$/i, 'cardiac'],
    ], {useAniso: true}),
    'abdomen-retro': fitFromSpecs([
      ['Vertebra T12', /^Twelfth thoracic vertebra$/i],
      ['Vertebra L1', /^First lumbar vertebra$/i],
      ['Vertebra L3', /^Third lumbar vertebra$/i],
      ['Vertebra L5', /^Fifth lumbar vertebra$/i],
      ['Sacrum', /^Sacrum$/i],
      ['Hip bone.l', /^Left hip bone$/i],
      ['Hip bone.r', /^Right hip bone$/i],
      ['Kidney.l', /^Left kidney$/i, 'urinary'],
      ['Kidney.r', /^Right kidney$/i, 'urinary'],
    ]),
    'hand.l': fitFromSpecs([
      ['First metacarpal bone.l', /^First metacarpal bone of left hand$|^Left first metacarpal bone$/i],
      ['Third metacarpal bone.l', /^Third metacarpal bone of left hand$|^Left third metacarpal bone$/i],
      ['Fifth metacarpal bone.l', /^Fifth metacarpal bone of left hand$|^Left fifth metacarpal bone$/i],
      ['Radius.l', /^Left radius$/i, 'skeletal', 0.0, 0.18],
      ['Ulna.l', /^Left ulna$/i, 'skeletal', 0.0, 0.18],
    ]),
    'hand.r': fitFromSpecs([
      ['First metacarpal bone.r', /^First metacarpal bone of right hand$|^Right first metacarpal bone$/i],
      ['Third metacarpal bone.r', /^Third metacarpal bone of right hand$|^Right third metacarpal bone$/i],
      ['Fifth metacarpal bone.r', /^Fifth metacarpal bone of right hand$|^Right fifth metacarpal bone$/i],
      ['Radius.r', /^Right radius$/i, 'skeletal', 0.0, 0.18],
      ['Ulna.r', /^Right ulna$/i, 'skeletal', 0.0, 0.18],
    ]),
    'foot.l': fitFromSpecs([
      ['Talus.l', /^Left talus$/i],
      ['Calcaneus.l', /^Left calcaneus$/i],
      ['First metatarsal bone.l', /^Left first metatarsal bone$|^First metatarsal bone of left foot$/i],
      ['Fifth metatarsal bone.l', /^Left fifth metatarsal bone$|^Fifth metatarsal bone of left foot$/i],
    ]),
    'foot.r': fitFromSpecs([
      ['Talus.r', /^Right talus$/i],
      ['Calcaneus.r', /^Right calcaneus$/i],
      ['First metatarsal bone.r', /^Right first metatarsal bone$|^First metatarsal bone of right foot$/i],
      ['Fifth metatarsal bone.r', /^Right fifth metatarsal bone$|^Fifth metatarsal bone of right foot$/i],
    ]),
  };

  // Fallback for hand if metacarpal regex missed
  for (const side of ['l', 'r']) {
    const label = side === 'l' ? 'Left' : 'Right';
    if (regional[`hand.${side}`].anchors.length < 3) {
      regional[`hand.${side}`] = fitFromSpecs([
        [`Radius.${side}`, new RegExp(`^${label} radius$`, 'i'), 'skeletal', 0, 0.25],
        [`Ulna.${side}`, new RegExp(`^${label} ulna$`, 'i'), 'skeletal', 0, 0.25],
        [`First metacarpal bone.${side}`, new RegExp(`${label}.*first.*metacarpal|first.*metacarpal.*${label}`, 'i')],
        [`Third metacarpal bone.${side}`, new RegExp(`${label}.*third.*metacarpal|third.*metacarpal.*${label}`, 'i')],
        [`Fifth metacarpal bone.${side}`, new RegExp(`${label}.*fifth.*metacarpal|fifth.*metacarpal.*${label}`, 'i')],
      ]);
    }
    if (regional[`foot.${side}`].anchors.length < 3) {
      regional[`foot.${side}`] = fitFromSpecs([
        [`Talus.${side}`, new RegExp(`^${label} talus$`, 'i')],
        [`Calcaneus.${side}`, new RegExp(`^${label} calcaneus$`, 'i')],
        [`First metatarsal bone.${side}`, new RegExp(`${label}.*first.*metatarsal|first.*metatarsal.*${label}`, 'i')],
        [`Fifth metatarsal bone.${side}`, new RegExp(`${label}.*fifth.*metatarsal|fifth.*metatarsal.*${label}`, 'i')],
      ]);
    }
  }

  const spineSamples = buildChain([
    ['C1', 'Atlas (C1)', /^Atlas$/i],
    ['C2', 'Axis (C2)', /^Axis$/i],
    ['C3', 'Vertebra C3', /^Third cervical vertebra$/i],
    ['C4', 'Vertebra C4', /^Fourth cervical vertebra$/i],
    ['C5', 'Vertebra C5', /^Fifth cervical vertebra$/i],
    ['C6', 'Vertebra C6', /^Sixth cervical vertebra$/i],
    ['C7', 'Vertebra C7', /^Seventh cervical vertebra$/i],
    ['T1', 'Vertebra T1', /^First thoracic vertebra$/i],
    ['T2', 'Vertebra T2', /^Second thoracic vertebra$/i],
    ['T3', 'Vertebra T3', /^Third thoracic vertebra$/i],
    ['T4', 'Vertebra T4', /^Fourth thoracic vertebra$/i],
    ['T5', 'Vertebra T5', /^Fifth thoracic vertebra$/i],
    ['T6', 'Vertebra T6', /^Sixth thoracic vertebra$/i],
    ['T7', 'Vertebra T7', /^Seventh thoracic vertebra$/i],
    ['T8', 'Vertebra T8', /^Eighth thoracic vertebra$/i],
    ['T9', 'Vertebra T9', /^Ninth thoracic vertebra$/i],
    ['T10', 'Vertebra T10', /^Tenth thoracic vertebra$/i],
    ['T11', 'Vertebra T11', /^Eleventh thoracic vertebra$/i],
    ['T12', 'Vertebra T12', /^Twelfth thoracic vertebra$/i],
    ['L1', 'Vertebra L1', /^First lumbar vertebra$/i],
    ['L2', 'Vertebra L2', /^Second lumbar vertebra$/i],
    ['L3', 'Vertebra L3', /^Third lumbar vertebra$/i],
    ['L4', 'Vertebra L4', /^Fourth lumbar vertebra$/i],
    ['L5', 'Vertebra L5', /^Fifth lumbar vertebra$/i],
    ['S1', 'Sacrum', /^Sacrum$/i],
  ]);

  const makeUpperLimbChain = (side, label) => buildChain([
    ['clavicle', `Clavicle.${side}`, new RegExp(`^${label} clavicle$`, 'i')],
    ['scapula', `Scapula.${side}`, new RegExp(`^${label} scapula$`, 'i')],
    ['hum-prox', `Humerus.${side}`, new RegExp(`^${label} humerus$`, 'i'), 'skeletal', 0.72, 1.0],
    ['hum-mid', `Humerus.${side}`, new RegExp(`^${label} humerus$`, 'i'), 'skeletal', 0.35, 0.65],
    ['hum-dist', `Humerus.${side}`, new RegExp(`^${label} humerus$`, 'i'), 'skeletal', 0.0, 0.25],
    ['rad-prox', `Radius.${side}`, new RegExp(`^${label} radius$`, 'i'), 'skeletal', 0.72, 1.0],
    ['rad-mid', `Radius.${side}`, new RegExp(`^${label} radius$`, 'i'), 'skeletal', 0.35, 0.65],
    ['rad-dist', `Radius.${side}`, new RegExp(`^${label} radius$`, 'i'), 'skeletal', 0.0, 0.25],
  ]);

  const makeLowerLimbChain = (side, label) => buildChain([
    ['hip', `Hip bone.${side}`, new RegExp(`^${label} hip bone$`, 'i'), 'skeletal', 0.35, 1.0],
    ['fem-prox', `Femur.${side}`, new RegExp(`^${label} femur$`, 'i'), 'skeletal', 0.75, 1.0],
    ['fem-mid', `Femur.${side}`, new RegExp(`^${label} femur$`, 'i'), 'skeletal', 0.35, 0.65],
    ['fem-dist', `Femur.${side}`, new RegExp(`^${label} femur$`, 'i'), 'skeletal', 0.0, 0.25],
    ['tib-prox', `Tibia.${side}`, new RegExp(`^${label} tibia$`, 'i'), 'skeletal', 0.75, 1.0],
    ['tib-mid', `Tibia.${side}`, new RegExp(`^${label} tibia$`, 'i'), 'skeletal', 0.35, 0.65],
    ['tib-dist', `Tibia.${side}`, new RegExp(`^${label} tibia$`, 'i'), 'skeletal', 0.0, 0.25],
    ['talus', `Talus.${side}`, new RegExp(`^${label} talus$`, 'i')],
  ]);

  const chains = {
    spine: spineSamples,
    'upper-limb.l': makeUpperLimbChain('l', 'Left'),
    'upper-limb.r': makeUpperLimbChain('r', 'Right'),
    'lower-limb.l': makeLowerLimbChain('l', 'Left'),
    'lower-limb.r': makeLowerLimbChain('r', 'Right'),
  };

  return {regional, chains};
}

function applyRegion(positions, regionKey, alignment) {
  if (alignment.chains[regionKey]) {
    return applyPiecewiseAxisAlignment(positions, alignment.chains[regionKey]);
  }
  const xf = alignment.regional[regionKey] ?? alignment.regional['cranial-base'];
  return xf.type === 'aniso'
    ? applyAnisotropicToPositions(xf, positions)
    : applyTransformToPositions(xf, positions);
}

function simplifyWebLod(positions, indices, maxTris, errorLimit = 0.025, lockBorder = true) {
  const curTris = indices.length / 3;
  if (!maxTris || curTris <= maxTris) {
    return compactMesh(positions, indices);
  }
  const targetIdx = Math.max(96, Math.floor(maxTris) * 3);
  const flags = lockBorder ? ['LockBorder'] : [];
  const [simplified] = MeshoptSimplifier.simplify(
    indices,
    positions,
    3,
    targetIdx,
    errorLimit,
    flags,
  );
  if (simplified.length < 3) {
    return compactMesh(positions, indices);
  }
  const result = compactMesh(positions, simplified);
  const fixed = ensureOutwardWinding(result.positions, result.indices);
  result.indices = fixed.indices;
  result.normals = computeSmoothNormals(result.positions, result.indices);
  return result;
}

function ensureConcept(atlas, conceptId, name, elementsToAdd) {
  let c = atlas.concepts.find(x => x.id === conceptId);
  if (!c) {
    c = {id: conceptId, name, elements: []};
    atlas.concepts.push(c);
  }
  const set = new Set(c.elements);
  for (const el of elementsToAdd) {
    if (!set.has(el)) {
      c.elements.push(el);
      set.add(el);
    }
  }
  return c;
}

function upsertLocRecord(locCatalog, conceptId, english, vietnamese, sourceNote) {
  const idx = locCatalog.records.findIndex(r => r.conceptId === conceptId);
  if (idx >= 0) {
    locCatalog.records[idx].english = english;
    return;
  }
  locCatalog.records.push({
    conceptId,
    english,
    vietnamese,
    evidenceStatus: 'PROVISIONAL_TRANSLATED',
    translationMethod: 'GENERATED_TRANSLATION',
    sourceRefs: [],
    componentEvidence: [],
    compositionRuleId: null,
    blockers: [],
    variants: [],
    verified: false,
    provenance: [],
    generatedFromVerifiedLexicon: false,
    generationMethod: 'CURATED_ZANATOMY_BATCH_2B',
    ruleOrReasoningSummary: sourceNote,
    qualityFindings: [],
    sourceDisposition: 'NO_SAFE_TRANSLATION_CANDIDATE',
  });
}

// ============================================================================
// MAIN
// ============================================================================

async function main() {
  await MeshoptSimplifier.ready;
  if (!fs.existsSync(DEFAULT_BLEND_PATH)) {
    throw new Error(`Z-Anatomy .blend file not found: ${DEFAULT_BLEND_PATH}`);
  }

  const atlas = loadAtlasManifest(ATLAS_PATH);
  const locCatalog = JSON.parse(fs.readFileSync(LOC_CATALOG_PATH, 'utf8'));

  // Idempotent reset for Batch 2B ONLY (body-0..15.bin and Batch 2A stay 100% untouched)
  resetPreviouslyIngested2B(atlas, locCatalog);

  const chunkCache = new Map();
  console.log(`[1/6] Loading ${path.relative(ROOT, DEFAULT_BLEND_PATH)}...`);
  const blend = openBlendFile(DEFAULT_BLEND_PATH);
  console.log(`      Parsed ${blend.version} | ${blend.totalMeshObjects} meshes | ${blend.totalCurveObjects} curves.`);

  console.log('[2/6] Computing Batch 2B local regional & piecewise bone-anchored alignments...');
  const alignment = buildBatch2BAlignmentSuite(atlas, blend, chunkCache);
  const alignReport = {
    schemaVersion: 1,
    midSagittalX: DEFAULT_MID_SAGITTAL_X,
    regional: Object.fromEntries(
      Object.entries(alignment.regional).map(([k, v]) => [k, {
        anchors: v.anchors,
        centroidRmseMm: v.centroidRmseMm,
        extremaRmseMm: v.rmseMm,
        scale: v.scale ?? Number(v.s?.toFixed(5)),
      }]),
    ),
    chains: Object.fromEntries(
      Object.entries(alignment.chains).map(([k, v]) => [k, {levels: v.length}]),
    ),
  };
  fs.mkdirSync(ZA_DIR, {recursive: true});
  fs.writeFileSync(path.join(ZA_DIR, 'alignment-report-2b.json'), JSON.stringify(alignReport, null, 2), 'utf8');
  for (const [k, v] of Object.entries(alignReport.regional)) {
    console.log(`      Region ${k.padEnd(15)}: centroid RMSE = ${v.centroidRmseMm.toFixed(2).padStart(5)} mm | anchors = ${v.anchors.length}`);
  }
  for (const [k, v] of Object.entries(alignReport.chains)) {
    console.log(`      Chain  ${k.padEnd(15)}: ${v.levels} bone levels`);
  }

  const newEntries = [];
  const addedPartIds = [];
  const highLodExported = [];
  fs.mkdirSync(HIGH_LOD_DIR, {recursive: true});

  const registerPart = ({partId, conceptId, nameEn, vi, system, positions, indices, parentIds = [], parentMeta = null, side = null, sourceNote, maxTris = 2000, errorLimit = 0.025, lockBorder = true, exportGlb = false, glbColor = null, glbRoughness = 0.4}) => {
    const fixedHi = ensureOutwardWinding(positions, indices);
    const highPos = positions;
    const highIdx = fixedHi.indices;
    const highNorm = computeSmoothNormals(highPos, highIdx);
    const web = simplifyWebLod(highPos, highIdx, maxTris, errorLimit, lockBorder);
    const score = computeNormalOrientationScore(web.positions, web.normals, web.indices);
    if (score < 0.85) {
      throw new Error(`Orientation check FAILED for ${partId} (${nameEn}): orientScore=${score.toFixed(3)} < 0.85`);
    }
    const c = computeCentroid(web.positions);
    if (side === 'left' && c[0] <= DEFAULT_MID_SAGITTAL_X) {
      console.warn(`      LATERALITY WARNING: ${partId} (${nameEn}) cx=${c[0].toFixed(4)}m for left`);
    }
    if (side === 'right' && c[0] >= DEFAULT_MID_SAGITTAL_X) {
      console.warn(`      LATERALITY WARNING: ${partId} (${nameEn}) cx=${c[0].toFixed(4)}m for right`);
    }
    newEntries.push({
      id: partId,
      name: nameEn,
      conceptId,
      system,
      positions: web.positions,
      normalsFloat: web.normals,
      normalsInt16: encodeNormalsToInt16(web.normals),
      indices: web.indices,
    });
    addedPartIds.push(partId);
    ensureConcept(atlas, conceptId, nameEn.toLowerCase(), [partId]);
    upsertLocRecord(locCatalog, conceptId, nameEn.toLowerCase(), vi, sourceNote);
    for (const pid of parentIds) {
      const existing = atlas.concepts.find(x => x.id === pid);
      if (existing) {
        if (!existing.elements.includes(partId)) existing.elements.push(partId);
      } else if (parentMeta && parentMeta[pid]) {
        ensureConcept(atlas, pid, parentMeta[pid].en, [partId]);
        upsertLocRecord(locCatalog, pid, parentMeta[pid].en, parentMeta[pid].vi, 'Z-Anatomy (CC BY-SA 4.0) Batch 2B parent concept.');
      }
    }
    if (exportGlb) {
      const glbName = `${conceptId}.glb`;
      const glbBytes = writeGlb(path.join(HIGH_LOD_DIR, glbName), {
        name: nameEn,
        positions: highPos,
        normals: highNorm,
        indices: highIdx,
        baseColor: glbColor ?? [0.74, 0.72, 0.68, 1],
        roughness: glbRoughness,
      });
      highLodExported.push({conceptId, url: `/models/high-lod/${glbName}`, tris: highIdx.length / 3, bytes: glbBytes});
    }
    console.log(
      `      [${system.slice(0, 4)}] ${partId} ${nameEn.padEnd(46)} | ${(highIdx.length / 3).toString().padStart(5)} -> ${(web.indices.length / 3).toString().padStart(4)} tris | orient=${score.toFixed(3)} | cx=${c[0].toFixed(4)}m`,
    );
  };

  const evalMesh = (zaName, opts = {}) => {
    const raw = blend.readRawMeshGeometry(zaName);
    if (!raw) throw new Error(`Missing mesh in .blend: ${zaName}`);
    return evaluateZAnatomyMesh(raw, opts);
  };

  const evalCurve = (zaName, opts = {}) => {
    const cur = blend.readCurveGeometry(zaName, opts);
    if (!cur) throw new Error(`Missing curve in .blend: ${zaName}`);
    return cur;
  };

  // ========================================================================
  // 1. NERVOUS SYSTEM
  // ========================================================================
  console.log('[3/6] Ingesting Batch 2B Nervous System (8 CN pairs, Brachial Plexus, 10 limb nerves, Cauda equina, Spinal dura & roots)...');
  for (const spec of BILATERAL_CRANIAL_NERVES) {
    const parentMeta = {[spec.parentId]: {en: spec.parentEn, vi: spec.parentVi}};
    for (const side of ['l', 'r']) {
      const isL = side === 'l';
      // Z-Anatomy's 'Vagus nerve (X).r' bundles the unpaired abdominal gastric/celiac plexus
      // crossing far to +X; mirror the symmetric cervical/thoracic vagus trunk from .l instead.
      const useMirrorFromLeft = spec.zaBase === 'Vagus nerve (X)' && !isL;
      const cur = evalCurve(`${spec.zaBase}.${useMirrorFromLeft ? 'l' : side}`, {radialSegments: 8, curveSteps: 6, minRadius: spec.minRadius, radiusScale: spec.radiusScale});
      let pos = applyRegion(cur.positions, 'cranial-base', alignment);
      let idx = cur.indices;
      if (useMirrorFromLeft) {
        const mp = new Float32Array(pos.length);
        for (let i = 0; i < pos.length; i += 3) {
          mp[i] = 2 * DEFAULT_MID_SAGITTAL_X - pos[i];
          mp[i + 1] = pos[i + 1];
          mp[i + 2] = pos[i + 2];
        }
        const mi = new Uint32Array(idx.length);
        for (let i = 0; i < idx.length; i += 3) {
          mi[i] = idx[i];
          mi[i + 1] = idx[i + 2];
          mi[i + 2] = idx[i + 1];
        }
        pos = mp;
        idx = mi;
      }
      registerPart({
        partId: isL ? spec.partL : spec.partR,
        conceptId: isL ? spec.cidL : spec.cidR,
        nameEn: isL ? spec.nameL : spec.nameR,
        vi: isL ? spec.viL : spec.viR,
        system: 'nervous',
        positions: pos,
        indices: idx,
        parentIds: [spec.parentId],
        parentMeta,
        side: isL ? 'left' : 'right',
        sourceNote: useMirrorFromLeft
          ? `Mirrored across xMid=${DEFAULT_MID_SAGITTAL_X}m from Z-Anatomy '${spec.zaBase}.l' (avoids unpaired abdominal vagal plexus crossing in .r).`
          : `Z-Anatomy (CC BY-SA 4.0) curve '${spec.zaBase}.${side}' aligned via cranial-base.`,
        maxTris: spec.maxTris,
      });
    }
  }

  // Brachial plexus (merged bilateral curves)
  for (const side of ['l', 'r']) {
    const isL = side === 'l';
    const pieces = BRACHIAL_PLEXUS_BASES.map(base =>
      evalCurve(`${base}.${side}`, {radialSegments: 7, curveSteps: 5, minRadius: 0.0014, radiusScale: 1.5}),
    );
    const merged = mergeEvaluatedMeshes(pieces);
    const pos = applyRegion(merged.positions, `upper-limb.${side}`, alignment);
    registerPart({
      partId: isL ? 'ZB0017' : 'ZB0018',
      conceptId: isL ? 'ZB_BRACH_PLEX_L' : 'ZB_BRACH_PLEX_R',
      nameEn: isL ? 'Left brachial plexus' : 'Right brachial plexus',
      vi: isL ? 'đám rối thần kinh cánh tay trái' : 'đám rối thần kinh cánh tay phải',
      system: 'nervous',
      positions: pos,
      indices: merged.indices,
      parentIds: ['FMA5906'],
      parentMeta: {FMA5906: {en: 'brachial plexus', vi: 'đám rối thần kinh cánh tay'}},
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) brachial plexus curves (.${side}) aligned via upper-limb.${side}.`,
      maxTris: 2400,
    });
  }

  // 10 Major Limb Nerves
  for (const spec of BILATERAL_LIMB_NERVES) {
    for (const side of ['l', 'r']) {
      const isL = side === 'l';
      const cur = evalCurve(`${spec.zaBase}.${side}`, {radialSegments: 8, curveSteps: 5, minRadius: spec.minRadius, radiusScale: spec.radiusScale});
      const pos = applyRegion(cur.positions, `${spec.region}.${side}`, alignment);
      registerPart({
        partId: isL ? spec.partL : spec.partR,
        conceptId: isL ? spec.cidL : spec.cidR,
        nameEn: isL ? spec.nameL : spec.nameR,
        vi: isL ? spec.viL : spec.viR,
        system: 'nervous',
        positions: pos,
        indices: cur.indices,
        side: isL ? 'left' : 'right',
        sourceNote: `Z-Anatomy (CC BY-SA 4.0) curve '${spec.zaBase}.${side}' aligned via piecewise ${spec.region}.${side}.`,
        maxTris: spec.maxTris,
      });
    }
  }

  // Cauda equina, Spinal dura, Spinal nerve roots
  {
    const cur = evalCurve('Cauda equina', {radialSegments: 6, curveSteps: 5, minRadius: 0.0009, radiusScale: 1.25});
    registerPart({
      partId: 'ZB0041', conceptId: 'ZB_CAUDA_EQUINA', nameEn: 'Cauda equina', vi: 'chùm đuôi ngựa',
      system: 'nervous', positions: applyRegion(cur.positions, 'spine', alignment), indices: cur.indices,
      sourceNote: "Z-Anatomy (CC BY-SA 4.0) 'Cauda equina' aligned via piecewise spine.", maxTris: 2200,
    });
    const dura = evalMesh('Spinal dura', {maxSubsurfLevels: 0, forceSolidify: false});
    registerPart({
      partId: 'ZB0042', conceptId: 'ZB_SPINAL_DURA', nameEn: 'Spinal dura mater', vi: 'màng cứng tủy sống',
      system: 'nervous', positions: applyRegion(dura.positions, 'spine', alignment), indices: dura.indices,
      sourceNote: "Z-Anatomy (CC BY-SA 4.0) 'Spinal dura' aligned via piecewise spine.", maxTris: 3200, errorLimit: 0.08, lockBorder: false,
    });
    for (const side of ['l', 'r']) {
      const isL = side === 'l';
      const merged = mergeEvaluatedMeshes([
        evalCurve(`Anterior root of spinal nerve.${side}`, {radialSegments: 6, curveSteps: 4, minRadius: 0.0009, radiusScale: 1.2}),
        evalCurve(`Posterior root of spinal nerve.${side}`, {radialSegments: 6, curveSteps: 4, minRadius: 0.0009, radiusScale: 1.2}),
      ]);
      registerPart({
        partId: isL ? 'ZB0043' : 'ZB0044',
        conceptId: isL ? 'ZB_SPINAL_ROOTS_L' : 'ZB_SPINAL_ROOTS_R',
        nameEn: isL ? 'Left spinal nerve roots' : 'Right spinal nerve roots',
        vi: isL ? 'rễ thần kinh sống trái' : 'rễ thần kinh sống phải',
        system: 'nervous',
        positions: applyRegion(merged.positions, 'spine', alignment),
        indices: merged.indices,
        side: isL ? 'left' : 'right',
        sourceNote: `Z-Anatomy (CC BY-SA 4.0) spinal nerve roots (.${side}) aligned via piecewise spine.`,
        maxTris: 2200,
      });
    }
  }

  // ========================================================================
  // 2. RESPIRATORY + LARYNGEAL LIGAMENTS (CONNECTIVE)
  // ========================================================================
  console.log('[4/6] Ingesting Respiratory (Pharynx, 5 Lung lobes, Pleura, Lobar/Segmental bronchi), Laryngeal ligaments, Sensory (Ear), Lymphatic...');
  for (const [zaName, partId, cid, nameEn, vi] of [
    ['Nasopharynx', 'ZB0106', 'ZB_NASOPHARYNX', 'Nasopharynx', 'tỵ hầu'],
    ['Oropharynx', 'ZB0107', 'ZB_OROPHARYNX', 'Oropharynx', 'khẩu hầu'],
    ['Laryngopharynx', 'ZB0108', 'ZB_LARYNGOPHARYNX', 'Laryngopharynx', 'thanh hầu'],
  ]) {
    const m = evalMesh(zaName, {minLigamentThickness: 0.0014, maxSubsurfLevels: 2, forceSolidify: true});
    registerPart({
      partId, conceptId: cid, nameEn, vi, system: 'respiratory',
      positions: applyRegion(m.positions, 'neck-larynx', alignment), indices: m.indices,
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) '${zaName}' aligned via neck-larynx.`, maxTris: 1600,
    });
  }

  const lungParentMeta = {
    FMA7195: {en: 'lung', vi: 'phổi'},
    FMA7334: {en: 'lower lobe of right lung', vi: 'thùy dưới phổi phải'},
  };
  for (const spec of RESPIRATORY_LOBES) {
    const m = evalMesh(spec.zaName, {maxSubsurfLevels: 1});
    registerPart({
      partId: spec.partId, conceptId: spec.cid, nameEn: spec.nameEn, vi: spec.vi,
      system: 'respiratory', positions: applyRegion(m.positions, 'thorax-airway', alignment), indices: m.indices,
      parentIds: spec.parentIds, parentMeta: lungParentMeta,
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) '${spec.zaName}' aligned via thorax-airway.`,
      maxTris: spec.maxTris,
      exportGlb: Boolean(spec.exportGlb),
      glbColor: [0.76, 0.56, 0.58, 1],
      glbRoughness: 0.42,
    });
  }

  {
    const pleura = evalMesh('Pleura', {minLigamentThickness: 0.0012, maxSubsurfLevels: 1, forceSolidify: true});
    registerPart({
      partId: 'ZB0109', conceptId: 'ZB_PLEURA', nameEn: 'Pleura', vi: 'màng phổi',
      system: 'respiratory', positions: applyRegion(pleura.positions, 'thorax-airway', alignment), indices: pleura.indices,
      parentIds: ['FMA9583'], parentMeta: {FMA9583: {en: 'pleura', vi: 'màng phổi'}},
      sourceNote: "Z-Anatomy (CC BY-SA 4.0) 'Pleura' aligned via thorax-airway.", maxTris: 3000,
    });
  }

  for (const spec of LOBAR_BRONCHI_CURVES) {
    const cur = evalCurve(spec.zaName, {radialSegments: 16, curveSteps: 10, minRadius: spec.minRadius, radiusScale: 1.0});
    registerPart({
      partId: spec.partId, conceptId: spec.cid, nameEn: spec.nameEn, vi: spec.vi,
      system: 'respiratory', positions: applyRegion(cur.positions, 'thorax-airway', alignment), indices: cur.indices,
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) curve '${spec.zaName}' aligned via thorax-airway.`, maxTris: spec.maxTris,
    });
  }

  for (const spec of SEGMENTAL_BRONCHI_GROUPS) {
    const pieces = spec.curves.map(nm => evalCurve(nm, {radialSegments: 8, curveSteps: 5, minRadius: 0.0012, radiusScale: 1.0}));
    const merged = mergeEvaluatedMeshes(pieces);
    registerPart({
      partId: spec.partId, conceptId: spec.cid, nameEn: spec.nameEn, vi: spec.vi,
      system: 'respiratory', positions: applyRegion(merged.positions, 'thorax-airway', alignment), indices: merged.indices,
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) segmental bronchi curves aligned via thorax-airway.`, maxTris: spec.maxTris,
    });
  }

  // Laryngeal ligaments (connective) — Median cricothyroid ligament is already a sculpted 3D shell
  for (const [zaName, partId, cid, nameEn, vi, side, doSolidify] of [
    ['Median thyrohyoid ligament', 'ZB0131', 'ZB_LIG_THYROHYOID_M', 'Median thyrohyoid ligament', 'dây chằng giáp – móng giữa', null, false],
    ['Lateral thyrohyoid ligament.l', 'ZB0132', 'ZB_LIG_THYROHYOID_L', 'Left lateral thyrohyoid ligament', 'dây chằng giáp – móng bên trái', 'left', false],
    ['Lateral thyrohyoid ligament.r', 'ZB0133', 'ZB_LIG_THYROHYOID_R', 'Right lateral thyrohyoid ligament', 'dây chằng giáp – móng bên phải', 'right', false],
    ['Median cricothyroid ligament', 'ZB0134', 'ZB_LIG_CRICOTHYROID_M', 'Median cricothyroid ligament', 'dây chằng nhẫn – giáp giữa', null, false],
  ]) {
    const m = evalMesh(zaName, {minLigamentThickness: 0.0012, maxSubsurfLevels: 1, forceSolidify: doSolidify});
    registerPart({
      partId, conceptId: cid, nameEn, vi, system: 'connective',
      positions: applyRegion(m.positions, 'neck-larynx', alignment), indices: m.indices, side,
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) '${zaName}' aligned via neck-larynx.`, maxTris: 1400,
    });
  }

  // ========================================================================
  // 3. SENSORY (MIDDLE, INNER & EXTERNAL EAR)
  // ========================================================================
  for (const spec of SENSORY_EAR_BILATERAL) {
    for (const side of ['l', 'r']) {
      const isL = side === 'l';
      const m = evalMesh(`${spec.zaBase}.${side}`, {
        minLigamentThickness: spec.minThickness ?? 0.0008,
        maxSubsurfLevels: spec.maxSubsurfLevels ?? 1,
        forceSolidify: Boolean(spec.minThickness),
      });
      registerPart({
        partId: isL ? spec.partL : spec.partR,
        conceptId: isL ? spec.cidL : spec.cidR,
        nameEn: isL ? spec.nameL : spec.nameR,
        vi: isL ? spec.viL : spec.viR,
        system: 'sensory',
        positions: applyRegion(m.positions, `temporal-ear.${side}`, alignment),
        indices: m.indices,
        side: isL ? 'left' : 'right',
        sourceNote: `Z-Anatomy (CC BY-SA 4.0) '${spec.zaBase}.${side}' aligned via temporal-ear.${side}.`,
        maxTris: spec.maxTris,
        errorLimit: spec.errorLimit ?? 0.025,
        exportGlb: Boolean(isL && spec.exportGlbLeft),
        glbColor: [0.76, 0.84, 0.88, 1],
        glbRoughness: 0.28,
      });
    }
  }

  // Merged external ear auricle (L/R)
  for (const side of ['l', 'r']) {
    const isL = side === 'l';
    const pieces = AURICLE_PARTS.map(nm => evalMesh(`${nm}.${side}`, {maxSubsurfLevels: 1}));
    const merged = mergeEvaluatedMeshes(pieces);
    registerPart({
      partId: isL ? 'ZB0215' : 'ZB0216',
      conceptId: isL ? 'ZB_AURICLE_L' : 'ZB_AURICLE_R',
      nameEn: isL ? 'Left auricle' : 'Right auricle',
      vi: isL ? 'loa tai trái' : 'loa tai phải',
      system: 'sensory',
      positions: applyRegion(merged.positions, `temporal-ear.${side}`, alignment),
      indices: merged.indices,
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) external ear auricle parts (.${side}) aligned via temporal-ear.${side}.`,
      maxTris: 2400,
    });
  }

  // ========================================================================
  // 4. LYMPHATIC SYSTEM (REGIONAL NODE CHAINS + PALATINE TONSILS)
  // ========================================================================
  for (const spec of LYMPH_NODE_CHAINS) {
    const pieces = spec.meshes.map(nm => evalMesh(nm, {maxSubsurfLevels: 0}));
    const merged = mergeEvaluatedMeshes(pieces);
    const side = spec.cid.endsWith('_L') ? 'left' : spec.cid.endsWith('_R') ? 'right' : null;
    registerPart({
      partId: spec.partId, conceptId: spec.cid, nameEn: spec.nameEn, vi: spec.vi,
      system: 'lymphatic',
      positions: applyRegion(merged.positions, spec.region, alignment),
      indices: merged.indices,
      side,
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) lymphoid organs aligned via ${spec.region}.`,
      maxTris: spec.maxTris,
    });
  }

  // ========================================================================
  // 5. ENDOCRINE, MUSCULAR (BUCCINATOR), SKELETAL, VASCULAR, URINARY, INTEGUMENTARY
  // ========================================================================
  console.log('[5/6] Ingesting Endocrine, Buccinator, Coccyx, External Carotid/Jugular, Dural Sinuses, Renal Pelvis, Nails, and High-LOD GLBs...');
  {
    const thyroid = evalMesh('Thyroid gland', {minLigamentThickness: 0.0022, maxSubsurfLevels: 2, forceSolidify: true});
    registerPart({
      partId: 'ZB0401', conceptId: 'FMA9603', nameEn: 'Thyroid gland', vi: 'tuyến giáp',
      system: 'endocrine', positions: applyRegion(thyroid.positions, 'neck-larynx', alignment), indices: thyroid.indices,
      sourceNote: "Z-Anatomy (CC BY-SA 4.0) 'Thyroid gland' (Mirror+Subsurf+Solidify) aligned via neck-larynx.",
      maxTris: 2200, exportGlb: true, glbColor: [0.76, 0.56, 0.52, 1], glbRoughness: 0.34,
    });
    for (const [zaName, partId, cid, nameEn, vi, side] of [
      ['Superior parathyroid gland.l', 'ZB0402', 'ZB_PARATHYROID_SUP_L', 'Left superior parathyroid gland', 'tuyến cận giáp trên trái', 'left'],
      ['Superior parathyroid gland.r', 'ZB0403', 'ZB_PARATHYROID_SUP_R', 'Right superior parathyroid gland', 'tuyến cận giáp trên phải', 'right'],
      ['Inferior parathyroid gland.l', 'ZB0404', 'ZB_PARATHYROID_INF_L', 'Left inferior parathyroid gland', 'tuyến cận giáp dưới trái', 'left'],
      ['Inferior parathyroid gland.r', 'ZB0405', 'ZB_PARATHYROID_INF_R', 'Right inferior parathyroid gland', 'tuyến cận giáp dưới phải', 'right'],
    ]) {
      const m = evalMesh(zaName, {minLigamentThickness: 0.002, maxSubsurfLevels: 2, forceSolidify: true});
      registerPart({
        partId, conceptId: cid, nameEn, vi, system: 'endocrine',
        positions: applyRegion(m.positions, 'neck-larynx', alignment), indices: m.indices, side,
        sourceNote: `Z-Anatomy (CC BY-SA 4.0) '${zaName}' aligned via neck-larynx.`, maxTris: 600,
      });
    }
  }

  // Buccinator (Batch 2A synonym recovery: "Bucinator" in Z-Anatomy)
  for (const side of ['l', 'r']) {
    const isL = side === 'l';
    const m = evalMesh(`Bucinator.${side}`, {maxSubsurfLevels: 1});
    registerPart({
      partId: isL ? 'ZB0411' : 'ZB0412',
      conceptId: isL ? 'ZB_BUCCINATOR_L' : 'ZB_BUCCINATOR_R',
      nameEn: isL ? 'Left buccinator' : 'Right buccinator',
      vi: isL ? 'cơ mút trái' : 'cơ mút phải',
      system: 'muscular',
      positions: applyRegion(m.positions, 'head-face', alignment),
      indices: m.indices,
      parentIds: ['FMA46838'], parentMeta: {FMA46838: {en: 'buccinator', vi: 'cơ mút'}},
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) 'Bucinator.${side}' aligned via head-face.`, maxTris: 1400,
    });
  }

  // Coccyx (closes Skeletal to 100%)
  {
    const m = evalMesh('Coccyx', {maxSubsurfLevels: 1});
    registerPart({
      partId: 'ZB0421', conceptId: 'FMA20229', nameEn: 'Coccyx', vi: 'xương cụt',
      system: 'skeletal', positions: applyRegion(m.positions, 'spine', alignment), indices: m.indices,
      sourceNote: "Z-Anatomy (CC BY-SA 4.0) 'Coccyx' aligned via piecewise spine.", maxTris: 1600,
    });
  }

  // External carotid artery (closes Arterial to 100%)
  for (const side of ['l', 'r']) {
    const isL = side === 'l';
    const cur = evalCurve(`External carotid artery.${side}`, {radialSegments: 8, curveSteps: 5, minRadius: 0.0018, radiusScale: 1.0});
    registerPart({
      partId: isL ? 'ZB0431' : 'ZB0432',
      conceptId: isL ? 'ZB_EXT_CAROTID_L' : 'ZB_EXT_CAROTID_R',
      nameEn: isL ? 'Left external carotid artery' : 'Right external carotid artery',
      vi: isL ? 'động mạch cảnh ngoài trái' : 'động mạch cảnh ngoài phải',
      system: 'arterial', positions: applyRegion(cur.positions, 'neck-larynx', alignment), indices: cur.indices,
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) curve 'External carotid artery.${side}' aligned via neck-larynx.`, maxTris: 1200,
    });
  }

  // External jugular vein & Dural venous sinuses (closes Venous to 100%)
  for (const side of ['l', 'r']) {
    const isL = side === 'l';
    const cur = evalCurve(`External jugular vein.${side}`, {radialSegments: 8, curveSteps: 5, minRadius: 0.0022, radiusScale: 1.0});
    registerPart({
      partId: isL ? 'ZB0441' : 'ZB0442',
      conceptId: isL ? 'ZB_EXT_JUGULAR_L' : 'ZB_EXT_JUGULAR_R',
      nameEn: isL ? 'Left external jugular vein' : 'Right external jugular vein',
      vi: isL ? 'tĩnh mạch cảnh ngoài trái' : 'tĩnh mạch cảnh ngoài phải',
      system: 'venous', positions: applyRegion(cur.positions, 'neck-larynx', alignment), indices: cur.indices,
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) curve 'External jugular vein.${side}' aligned via neck-larynx.`, maxTris: 1200,
    });
  }
  for (const [zaName, partId, cid, nameEn, vi, side] of [
    ['Superior sagittal sinus', 'ZB0443', 'ZB_SINUS_SUP_SAG', 'Superior sagittal sinus', 'xoang tĩnh mạch dọc trên', null],
    ['Inferior sagittal sinus', 'ZB0444', 'ZB_SINUS_INF_SAG', 'Inferior sagittal sinus', 'xoang tĩnh mạch dọc dưới', null],
    ['Straight sinus', 'ZB0445', 'ZB_SINUS_STRAIGHT', 'Straight sinus', 'xoang tĩnh mạch thẳng', null],
    ['Transverse sinus.l', 'ZB0446', 'ZB_SINUS_TRANS_L', 'Left transverse sinus', 'xoang tĩnh mạch ngang trái', 'left'],
    ['Transverse sinus.r', 'ZB0447', 'ZB_SINUS_TRANS_R', 'Right transverse sinus', 'xoang tĩnh mạch ngang phải', 'right'],
    ['Sigmoid sinus.l', 'ZB0448', 'ZB_SINUS_SIGMOID_L', 'Left sigmoid sinus', 'xoang tĩnh mạch xích-ma trái', 'left'],
    ['Sigmoid sinus.r', 'ZB0449', 'ZB_SINUS_SIGMOID_R', 'Right sigmoid sinus', 'xoang tĩnh mạch xích-ma phải', 'right'],
  ]) {
    const cur = evalCurve(zaName, {radialSegments: 8, curveSteps: 6, minRadius: 0.0022, radiusScale: 1.0});
    registerPart({
      partId, conceptId: cid, nameEn, vi, system: 'venous',
      positions: applyRegion(cur.positions, 'cranial-base', alignment), indices: cur.indices, side,
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) curve '${zaName}' aligned via cranial-base.`, maxTris: 1200,
    });
  }
  for (const side of ['l', 'r']) {
    const isL = side === 'l';
    const m = evalMesh(`Cavernous sinus.${side}`, {maxSubsurfLevels: 1});
    registerPart({
      partId: isL ? 'ZB0450' : 'ZB0451',
      conceptId: isL ? 'ZB_SINUS_CAV_L' : 'ZB_SINUS_CAV_R',
      nameEn: isL ? 'Left cavernous sinus' : 'Right cavernous sinus',
      vi: isL ? 'xoang tĩnh mạch hang trái' : 'xoang tĩnh mạch hang phải',
      system: 'venous', positions: applyRegion(m.positions, 'cranial-base', alignment), indices: m.indices,
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) 'Cavernous sinus.${side}' aligned via cranial-base.`, maxTris: 1000,
    });
  }

  // Renal pelvis (closes Urinary to 100%)
  for (const side of ['l', 'r']) {
    const isL = side === 'l';
    const m = evalMesh(`Renal pelvis.${side}`, {maxSubsurfLevels: 1});
    registerPart({
      partId: isL ? 'ZB0461' : 'ZB0462',
      conceptId: isL ? 'ZB_RENAL_PELVIS_L' : 'ZB_RENAL_PELVIS_R',
      nameEn: isL ? 'Left renal pelvis' : 'Right renal pelvis',
      vi: isL ? 'bể thận trái' : 'bể thận phải',
      system: 'urinary', positions: applyRegion(m.positions, 'abdomen-retro', alignment), indices: m.indices,
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) 'Renal pelvis.${side}' aligned via abdomen-retro.`, maxTris: 1600,
    });
  }

  // Nails (closes Integumentary to 100%)
  for (const side of ['l', 'r']) {
    const isL = side === 'l';
    const fn = evalMesh(`Nail plate.${side}`, {minLigamentThickness: 0.0008, maxSubsurfLevels: 1, forceSolidify: true});
    registerPart({
      partId: isL ? 'ZB0471' : 'ZB0472',
      conceptId: isL ? 'ZB_FINGERNAILS_L' : 'ZB_FINGERNAILS_R',
      nameEn: isL ? 'Left fingernails' : 'Right fingernails',
      vi: isL ? 'móng tay trái' : 'móng tay phải',
      system: 'integumentary', positions: applyRegion(fn.positions, `hand.${side}`, alignment), indices: fn.indices,
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) 'Nail plate.${side}' aligned via hand.${side}.`, maxTris: 1200,
    });
    const tn = evalMesh(`Nail plate (foot).${side}`, {minLigamentThickness: 0.0008, maxSubsurfLevels: 1, forceSolidify: true});
    registerPart({
      partId: isL ? 'ZB0473' : 'ZB0474',
      conceptId: isL ? 'ZB_TOENAILS_L' : 'ZB_TOENAILS_R',
      nameEn: isL ? 'Left toenails' : 'Right toenails',
      vi: isL ? 'móng chân trái' : 'móng chân phải',
      system: 'integumentary', positions: applyRegion(tn.positions, `foot.${side}`, alignment), indices: tn.indices,
      side: isL ? 'left' : 'right',
      sourceNote: `Z-Anatomy (CC BY-SA 4.0) 'Nail plate (foot).${side}' aligned via foot.${side}.`, maxTris: 1200,
    });
  }

  // Export multi-system High-LOD GLBs for existing atlas concepts
  for (const spec of HIGH_LOD_EXISTING_CONCEPTS) {
    const pieces = spec.meshes.map(nm => evalMesh(nm, {maxSubsurfLevels: 1}));
    const merged = pieces.length === 1 ? pieces[0] : mergeEvaluatedMeshes(pieces);
    const alignedPos = applyRegion(merged.positions, spec.region, alignment);
    const simplified = simplifyWebLod(alignedPos, merged.indices, spec.maxTris, 0.015);
    const glbName = `${spec.conceptId}.glb`;
    const glbBytes = writeGlb(path.join(HIGH_LOD_DIR, glbName), {
      name: spec.label,
      positions: simplified.positions,
      normals: simplified.normals,
      indices: simplified.indices,
      baseColor: spec.color,
      roughness: spec.roughness,
    });
    highLodExported.push({conceptId: spec.conceptId, url: `/models/high-lod/${glbName}`, tris: simplified.indices.length / 3, bytes: glbBytes});
    console.log(`      [glb ] ${glbName.padEnd(18)} ${spec.label.padEnd(36)} | ${(simplified.indices.length / 3).toString().padStart(5)} tris | ${(glbBytes / 1024).toFixed(1)} KB`);
  }

  // Register every new part in the 4 universal body concepts so max(concept.elements.length) === atlas.parts.length
  for (const uid of ['FMA61775', 'FMA62955', 'FMA67135', 'FMA67165']) {
    const uc = atlas.concepts.find(c => c.id === uid);
    if (uc) {
      const set = new Set(uc.elements);
      for (const id of addedPartIds) {
        if (!set.has(id)) { uc.elements.push(id); set.add(id); }
      }
    }
  }

  atlas.scope = `Adult male reference anatomy · 2,234 BodyParts3D + 96 Batch 2A + ${addedPartIds.length} Batch 2B Z-Anatomy meshes`;

  console.log(`[6/6] Appending chunk body-${atlas.chunks.length}.bin (+ .gz) with ${newEntries.length} Batch 2B meshes...`);
  const chunkResult = appendNewChunk(atlas, newEntries, MODELS_DIR, {
    compress: true,
    writeAtlas: true,
    atlasPath: ATLAS_PATH,
  });

  locCatalog.totalConcepts = locCatalog.records.length;
  fs.writeFileSync(LOC_CATALOG_PATH, `${JSON.stringify(locCatalog, null, 2)}\n`, 'utf8');

  const allGlbFiles = fs.readdirSync(HIGH_LOD_DIR).filter(f => f.endsWith('.glb'));
  const totalGlbBytes = allGlbFiles.reduce((sum, f) => sum + fs.statSync(path.join(HIGH_LOD_DIR, f)).size, 0);

  console.log(
    `DONE: body-${chunkResult.chunkIndex}.bin (${(chunkResult.chunkMeta.bytes / 1e6).toFixed(2)} MB raw, ${(chunkResult.chunkMeta.gzipBytes / 1e6).toFixed(2)} MB gz) | ` +
    `addedParts=${addedPartIds.length} | totalParts=${atlas.parts.length} | totalConcepts=${atlas.concepts.length} | totalTriangles=${atlas.triangles.toLocaleString()} | ` +
    `newGlbs=${highLodExported.length} (${(highLodExported.reduce((s, g) => s + g.bytes, 0) / 1e6).toFixed(2)} MB) | ` +
    `totalHighLodDir=${allGlbFiles.length} files (${(totalGlbBytes / 1e6).toFixed(2)} MB).`,
  );
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
