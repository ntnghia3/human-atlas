import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MeshoptSimplifier} from 'meshoptimizer';
import {
  appendNewChunk,
  computeBounds,
  computeCentroid,
  computeNormalOrientationScore,
  computeSmoothNormals,
  DEFAULT_MID_SAGITTAL_X,
  encodeNormalsToInt16,
  ensureOutwardWinding,
  loadAtlasManifest,
  mirrorMeshAcrossX,
  readPartMesh,
  saveAtlasManifest,
} from './lib/atlas-binary.mjs';
import {
  applyAnisotropicToPositions,
  applyPiecewiseSpineAlignment,
  applyTransformToPositions,
  boneAnchorPoints,
  fitAnisotropicBoneFit,
  fitSimilarityTransform,
  positionsCentroid,
} from './lib/alignment.mjs';
import {
  compactMesh,
  evaluateZAnatomyMesh,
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

const LONGUS_COLLI_MIRROR_SPECS = [
  {
    srcId: 'FJ1557',
    newId: 'FJ1557M',
    nameEn: 'Inferior oblique part of right longus colli',
    conceptId: 'FMA46287',
    conceptName: 'inferior oblique part of right longus colli',
    vi: 'phần chéo dưới cơ dài cổ phải',
    parentConceptIds: ['FMA46279', 'FMA46281'],
  },
  {
    srcId: 'FJ1600',
    newId: 'FJ1600M',
    nameEn: 'Superior oblique part of right longus colli',
    conceptId: 'FMA46283',
    conceptName: 'superior oblique part of right longus colli',
    vi: 'phần chéo trên cơ dài cổ phải',
    parentConceptIds: ['FMA46279', 'FMA46280'],
  },
  {
    srcId: 'FJ1601',
    newId: 'FJ1601M',
    nameEn: 'Vertical intermediate part of right longus colli',
    conceptId: 'FMA46285',
    conceptName: 'vertical intermediate part of right longus colli',
    vi: 'phần thẳng cơ dài cổ phải',
    parentConceptIds: ['FMA46279', 'FMA46282'],
  },
];

// Batch 2A: 14 missing YHN 2025 muscles present in Z-Anatomy Startup.blend
// (Note: quadratus plantae is already in BodyParts3D as flexor accessorius FJ1412/FJ1412M;
// buccinator, bulbospongiosus, ischiocavernosus, deep transverse perineal, external urethral sphincter
// do not exist as mesh objects in Z-Anatomy Startup.blend.)
const BATCH_2A_MUSCLES = [
  {
    zaBase: 'Latissimus dorsi muscle',
    parentConceptId: 'FMA13357',
    parentNameEn: 'latissimus dorsi',
    parentVi: 'cơ lưng rộng',
    leftConceptId: 'ZA_13357_L',
    rightConceptId: 'ZA_13357_R',
    leftPartId: 'ZA0001',
    rightPartId: 'ZA0002',
    leftNameEn: 'Left latissimus dorsi',
    rightNameEn: 'Right latissimus dorsi',
    leftVi: 'cơ lưng rộng trái',
    rightVi: 'cơ lưng rộng phải',
    region: 'trunk-back',
    maxTris: 3200,
    exportGlb: true,
  },
  {
    zaBase: 'Rectus abdominis muscle',
    parentConceptId: 'FMA9628',
    parentNameEn: 'rectus abdominis',
    parentVi: 'cơ thẳng bụng',
    leftConceptId: 'ZA_9628_L',
    rightConceptId: 'ZA_9628_R',
    leftPartId: 'ZA0003',
    rightPartId: 'ZA0004',
    leftNameEn: 'Left rectus abdominis',
    rightNameEn: 'Right rectus abdominis',
    leftVi: 'cơ thẳng bụng trái',
    rightVi: 'cơ thẳng bụng phải',
    region: 'abdomen',
    maxTris: 2800,
    exportGlb: true,
  },
  {
    zaBase: 'Internal abdominal oblique muscle',
    parentConceptId: 'FMA13891',
    parentNameEn: 'internal oblique muscle of abdomen',
    parentVi: 'cơ chéo bụng trong',
    leftConceptId: 'ZA_13891_L',
    rightConceptId: 'ZA_13891_R',
    leftPartId: 'ZA0005',
    rightPartId: 'ZA0006',
    leftNameEn: 'Left internal oblique muscle of abdomen',
    rightNameEn: 'Right internal oblique muscle of abdomen',
    leftVi: 'cơ chéo bụng trong trái',
    rightVi: 'cơ chéo bụng trong phải',
    region: 'abdomen',
    maxTris: 3000,
    exportGlb: true,
  },
  {
    zaBase: 'Transversus abdominis muscle',
    parentConceptId: 'FMA15570',
    parentNameEn: 'transversus abdominis',
    parentVi: 'cơ ngang bụng',
    leftConceptId: 'ZA_15570_L',
    rightConceptId: 'ZA_15570_R',
    leftPartId: 'ZA0007',
    rightPartId: 'ZA0008',
    leftNameEn: 'Left transversus abdominis',
    rightNameEn: 'Right transversus abdominis',
    leftVi: 'cơ ngang bụng trái',
    rightVi: 'cơ ngang bụng phải',
    region: 'abdomen',
    maxTris: 3000,
    exportGlb: true,
  },
  {
    zaBase: 'Quadratus lumborum muscle',
    parentConceptId: 'FMA15569',
    parentNameEn: 'quadratus lumborum',
    parentVi: 'cơ vuông thắt lưng',
    leftConceptId: 'ZA_15569_L',
    rightConceptId: 'ZA_15569_R',
    leftPartId: 'ZA0009',
    rightPartId: 'ZA0010',
    leftNameEn: 'Left quadratus lumborum',
    rightNameEn: 'Right quadratus lumborum',
    leftVi: 'cơ vuông thắt lưng trái',
    rightVi: 'cơ vuông thắt lưng phải',
    region: 'abdomen',
    maxTris: 1800,
  },
  {
    zaBase: 'Frontalis muscle',
    parentConceptId: 'FMA9624',
    parentNameEn: 'occipitofrontalis',
    parentVi: 'cơ chẩm - trán',
    leftConceptId: 'ZA_9624_FRONT_L',
    rightConceptId: 'ZA_9624_FRONT_R',
    leftPartId: 'ZA0011',
    rightPartId: 'ZA0012',
    leftNameEn: 'Left frontal belly of occipitofrontalis',
    rightNameEn: 'Right frontal belly of occipitofrontalis',
    leftVi: 'bụng trán cơ chẩm - trán trái',
    rightVi: 'bụng trán cơ chẩm - trán phải',
    region: 'head-face',
    maxTris: 1600,
  },
  {
    zaBase: 'Occipitalis muscle',
    parentConceptId: 'FMA9624',
    parentNameEn: 'occipitofrontalis',
    parentVi: 'cơ chẩm - trán',
    leftConceptId: 'ZA_9624_OCC_L',
    rightConceptId: 'ZA_9624_OCC_R',
    leftPartId: 'ZA0013',
    rightPartId: 'ZA0014',
    leftNameEn: 'Left occipital belly of occipitofrontalis',
    rightNameEn: 'Right occipital belly of occipitofrontalis',
    leftVi: 'bụng chẩm cơ chẩm - trán trái',
    rightVi: 'bụng chẩm cơ chẩm - trán phải',
    region: 'head-face',
    maxTris: 1400,
  },
  {
    zaBase: 'Orbital part of orbicularis oculi',
    parentConceptId: 'FMA46779',
    parentNameEn: 'orbicularis oculi',
    parentVi: 'cơ vòng mắt',
    leftConceptId: 'ZA_46779_ORB_L',
    rightConceptId: 'ZA_46779_ORB_R',
    leftPartId: 'ZA0015',
    rightPartId: 'ZA0016',
    leftNameEn: 'Orbital part of left orbicularis oculi',
    rightNameEn: 'Orbital part of right orbicularis oculi',
    leftVi: 'phần ổ mắt cơ vòng mắt trái',
    rightVi: 'phần ổ mắt cơ vòng mắt phải',
    region: 'head-face',
    maxTris: 1400,
  },
  {
    zaBase: 'Palpebral part of orbicularis oculi',
    parentConceptId: 'FMA46779',
    parentNameEn: 'orbicularis oculi',
    parentVi: 'cơ vòng mắt',
    leftConceptId: 'ZA_46779_PALP_L',
    rightConceptId: 'ZA_46779_PALP_R',
    leftPartId: 'ZA0017',
    rightPartId: 'ZA0018',
    leftNameEn: 'Palpebral part of left orbicularis oculi',
    rightNameEn: 'Palpebral part of right orbicularis oculi',
    leftVi: 'phần mi mắt cơ vòng mắt trái',
    rightVi: 'phần mi mắt cơ vòng mắt phải',
    region: 'head-face',
    maxTris: 1200,
  },
  {
    zaBase: 'Orbicularis oris muscle',
    parentConceptId: 'FMA46841',
    parentNameEn: 'orbicularis oris',
    parentVi: 'cơ vòng miệng',
    leftConceptId: 'ZA_46841_L',
    rightConceptId: 'ZA_46841_R',
    leftPartId: 'ZA0019',
    rightPartId: 'ZA0020',
    leftNameEn: 'Left orbicularis oris',
    rightNameEn: 'Right orbicularis oris',
    leftVi: 'cơ vòng miệng trái',
    rightVi: 'cơ vòng miệng phải',
    region: 'head-face',
    maxTris: 1400,
  },
  {
    zaBase: 'Zygomaticus major muscle',
    parentConceptId: 'FMA46810',
    parentNameEn: 'zygomaticus major',
    parentVi: 'cơ gò má lớn',
    leftConceptId: 'ZA_46810_L',
    rightConceptId: 'ZA_46810_R',
    leftPartId: 'ZA0021',
    rightPartId: 'ZA0022',
    leftNameEn: 'Left zygomaticus major',
    rightNameEn: 'Right zygomaticus major',
    leftVi: 'cơ gò má lớn trái',
    rightVi: 'cơ gò má lớn phải',
    region: 'head-face',
    maxTris: 1000,
  },
  {
    zaBase: 'Superficial part of masseter',
    parentConceptId: 'FMA48996',
    parentNameEn: 'masseter',
    parentVi: 'cơ cắn',
    leftConceptId: 'ZA_48996_SUP_L',
    rightConceptId: 'ZA_48996_SUP_R',
    leftPartId: 'ZA0023',
    rightPartId: 'ZA0024',
    leftNameEn: 'Superficial part of left masseter',
    rightNameEn: 'Superficial part of right masseter',
    leftVi: 'phần nông cơ cắn trái',
    rightVi: 'phần nông cơ cắn phải',
    region: 'head-face',
    maxTris: 1400,
  },
  {
    zaBase: 'Deep part of masseter',
    parentConceptId: 'FMA48996',
    parentNameEn: 'masseter',
    parentVi: 'cơ cắn',
    leftConceptId: 'ZA_48996_DEEP_L',
    rightConceptId: 'ZA_48996_DEEP_R',
    leftPartId: 'ZA0025',
    rightPartId: 'ZA0026',
    leftNameEn: 'Deep part of left masseter',
    rightNameEn: 'Deep part of right masseter',
    leftVi: 'phần sâu cơ cắn trái',
    rightVi: 'phần sâu cơ cắn phải',
    region: 'head-face',
    maxTris: 1200,
  },
  {
    zaBase: 'Temporalis muscle',
    parentConceptId: 'FMA49004',
    parentNameEn: 'temporalis',
    parentVi: 'cơ thái dương',
    leftConceptId: 'ZA_49004_L',
    rightConceptId: 'ZA_49004_R',
    leftPartId: 'ZA0027',
    rightPartId: 'ZA0028',
    leftNameEn: 'Left temporalis',
    rightNameEn: 'Right temporalis',
    leftVi: 'cơ thái dương trái',
    rightVi: 'cơ thái dương phải',
    region: 'head-face',
    maxTris: 2400,
    exportGlb: true,
  },
  {
    zaBase: 'Medial pterygoid muscle',
    parentConceptId: 'FMA49011',
    parentNameEn: 'medial pterygoid',
    parentVi: 'cơ chân bướm trong',
    leftConceptId: 'ZA_49011_L',
    rightConceptId: 'ZA_49011_R',
    leftPartId: 'ZA0029',
    rightPartId: 'ZA0030',
    leftNameEn: 'Left medial pterygoid',
    rightNameEn: 'Right medial pterygoid',
    leftVi: 'cơ chân bướm trong trái',
    rightVi: 'cơ chân bướm trong phải',
    region: 'head-face',
    maxTris: 1200,
  },
  {
    zaBase: 'Superior head of lateral pterygoid muscle',
    parentConceptId: 'FMA49015',
    parentNameEn: 'lateral pterygoid',
    parentVi: 'cơ chân bướm ngoài',
    leftConceptId: 'ZA_49015_SUP_L',
    rightConceptId: 'ZA_49015_SUP_R',
    leftPartId: 'ZA0031',
    rightPartId: 'ZA0032',
    leftNameEn: 'Superior head of left lateral pterygoid',
    rightNameEn: 'Superior head of right lateral pterygoid',
    leftVi: 'đầu trên cơ chân bướm ngoài trái',
    rightVi: 'đầu trên cơ chân bướm ngoài phải',
    region: 'head-face',
    maxTris: 1000,
  },
  {
    zaBase: 'Inferior head of lateral pterygoid muscle',
    parentConceptId: 'FMA49015',
    parentNameEn: 'lateral pterygoid',
    parentVi: 'cơ chân bướm ngoài',
    leftConceptId: 'ZA_49015_INF_L',
    rightConceptId: 'ZA_49015_INF_R',
    leftPartId: 'ZA0033',
    rightPartId: 'ZA0034',
    leftNameEn: 'Inferior head of left lateral pterygoid',
    rightNameEn: 'Inferior head of right lateral pterygoid',
    leftVi: 'đầu dưới cơ chân bướm ngoài trái',
    rightVi: 'đầu dưới cơ chân bướm ngoài phải',
    region: 'head-face',
    maxTris: 1000,
  },
  {
    zaBase: 'Extensor digitorum brevis',
    parentConceptId: 'FMA51140',
    parentNameEn: 'extensor digitorum brevis',
    parentVi: 'cơ duỗi các ngón chân ngắn',
    leftConceptId: 'ZA_51140_L',
    rightConceptId: 'ZA_51140_R',
    leftPartId: 'ZA0035',
    rightPartId: 'ZA0036',
    leftNameEn: 'Left extensor digitorum brevis',
    rightNameEn: 'Right extensor digitorum brevis',
    leftVi: 'cơ duỗi các ngón chân ngắn trái',
    rightVi: 'cơ duỗi các ngón chân ngắn phải',
    region: 'foot',
    maxTris: 1600,
  },
];

// Batch 2A: Major missing connective tissue structures (ligaments, capsules, menisci)
const BATCH_2A_CONNECTIVE_MIDLINE = [
  {
    zaName: 'Anterior longitudinal ligament',
    partId: 'ZA0101',
    conceptId: 'FMA31893',
    nameEn: 'Anterior longitudinal ligament',
    vi: 'dây chằng dọc trước',
    region: 'spine',
    maxTris: 2600,
    minThickness: 0.0022,
  },
  {
    zaName: 'Posterior longitudinal ligament',
    partId: 'ZA0102',
    conceptId: 'FMA31894',
    nameEn: 'Posterior longitudinal ligament',
    vi: 'dây chằng dọc sau',
    region: 'spine',
    maxTris: 2600,
    minThickness: 0.002,
  },
  {
    zaName: 'Ligamenta flava',
    partId: 'ZA0103',
    conceptId: 'FMA76816',
    nameEn: 'Ligamentum flavum',
    vi: 'dây chằng vàng',
    region: 'spine',
    maxTris: 3000,
    minThickness: 0.0022,
  },
  {
    zaName: 'Supraspinous ligament',
    partId: 'ZA0104',
    conceptId: 'ZA_SUPRASPIN_LIG',
    nameEn: 'Supraspinous ligament',
    vi: 'dây chằng trên gai',
    region: 'spine',
    maxTris: 2200,
    minThickness: 0.0022,
  },
  {
    zaName: 'Interspinous ligaments',
    partId: 'ZA0105',
    conceptId: 'ZA_INTERSPIN_LIG',
    nameEn: 'Interspinous ligament',
    vi: 'dây chằng gian gai',
    region: 'spine',
    maxTris: 2600,
    minThickness: 0.002,
  },
];

const BATCH_2A_CONNECTIVE_BILATERAL = [
  // Shoulder
  {zaBase: 'Articular capsule of glenohumeral joint', leftPartId: 'ZA0111', rightPartId: 'ZA0112', leftConceptId: 'ZA_SH_CAP_L', rightConceptId: 'ZA_SH_CAP_R', leftNameEn: 'Articular capsule of left glenohumeral joint', rightNameEn: 'Articular capsule of right glenohumeral joint', leftVi: 'bao khớp ổ chảo - cánh tay trái', rightVi: 'bao khớp ổ chảo - cánh tay phải', region: 'shoulder', maxTris: 2000, minThickness: 0.0018},
  {zaBase: 'Superior glenohumeral ligament', leftPartId: 'ZA0113', rightPartId: 'ZA0114', leftConceptId: 'ZA_SGHL_L', rightConceptId: 'ZA_SGHL_R', leftNameEn: 'Left superior glenohumeral ligament', rightNameEn: 'Right superior glenohumeral ligament', leftVi: 'dây chằng ổ chảo - cánh tay trên trái', rightVi: 'dây chằng ổ chảo - cánh tay trên phải', region: 'shoulder', maxTris: 800, minThickness: 0.002},
  {zaBase: 'Middle glenohumeral ligament', leftPartId: 'ZA0115', rightPartId: 'ZA0116', leftConceptId: 'ZA_MGHL_L', rightConceptId: 'ZA_MGHL_R', leftNameEn: 'Left middle glenohumeral ligament', rightNameEn: 'Right middle glenohumeral ligament', leftVi: 'dây chằng ổ chảo - cánh tay giữa trái', rightVi: 'dây chằng ổ chảo - cánh tay giữa phải', region: 'shoulder', maxTris: 800, minThickness: 0.002},
  {zaBase: 'Inferior glenohumeral ligament', leftPartId: 'ZA0117', rightPartId: 'ZA0118', leftConceptId: 'ZA_IGHL_L', rightConceptId: 'ZA_IGHL_R', leftNameEn: 'Left inferior glenohumeral ligament', rightNameEn: 'Right inferior glenohumeral ligament', leftVi: 'dây chằng ổ chảo - cánh tay dưới trái', rightVi: 'dây chằng ổ chảo - cánh tay dưới phải', region: 'shoulder', maxTris: 800, minThickness: 0.002},
  {zaBase: 'Coraco-acromial ligament', leftPartId: 'ZA0119', rightPartId: 'ZA0120', leftConceptId: 'ZA_CA_LIG_L', rightConceptId: 'ZA_CA_LIG_R', leftNameEn: 'Left coracoacromial ligament', rightNameEn: 'Right coracoacromial ligament', leftVi: 'dây chằng quạ - cùng vai trái', rightVi: 'dây chằng quạ - cùng vai phải', region: 'shoulder', maxTris: 800, minThickness: 0.002},
  {zaBase: 'Acromioclavicular ligament', leftPartId: 'ZA0121', rightPartId: 'ZA0122', leftConceptId: 'ZA_AC_LIG_L', rightConceptId: 'ZA_AC_LIG_R', leftNameEn: 'Left acromioclavicular ligament', rightNameEn: 'Right acromioclavicular ligament', leftVi: 'dây chằng cùng vai - đòn trái', rightVi: 'dây chằng cùng vai - đòn phải', region: 'shoulder', maxTris: 800, minThickness: 0.002},
  // Elbow
  {zaBase: 'Annular ligament of radius', leftPartId: 'ZA0123', rightPartId: 'ZA0124', leftConceptId: 'ZA_ANN_RAD_L', rightConceptId: 'ZA_ANN_RAD_R', leftNameEn: 'Annular ligament of left radius', rightNameEn: 'Annular ligament of right radius', leftVi: 'dây chằng vòng xương quay trái', rightVi: 'dây chằng vòng xương quay phải', region: 'elbow', maxTris: 1000, minThickness: 0.0018},
  {zaBase: 'Ulnar collateral ligament', leftPartId: 'ZA0125', rightPartId: 'ZA0126', leftConceptId: 'ZA_UCL_ELBOW_L', rightConceptId: 'ZA_UCL_ELBOW_R', leftNameEn: 'Left ulnar collateral ligament of elbow', rightNameEn: 'Right ulnar collateral ligament of elbow', leftVi: 'dây chằng bên trụ khớp khuỷu trái', rightVi: 'dây chằng bên trụ khớp khuỷu phải', region: 'elbow', maxTris: 800, minThickness: 0.002},
  {zaBase: 'Radial collateral ligament', leftPartId: 'ZA0127', rightPartId: 'ZA0128', leftConceptId: 'ZA_RCL_ELBOW_L', rightConceptId: 'ZA_RCL_ELBOW_R', leftNameEn: 'Left radial collateral ligament of elbow', rightNameEn: 'Right radial collateral ligament of elbow', leftVi: 'dây chằng bên quay khớp khuỷu trái', rightVi: 'dây chằng bên quay khớp khuỷu phải', region: 'elbow', maxTris: 800, minThickness: 0.002},
  // Hip
  {zaBase: 'Descending part of iliofemoral ligament', leftPartId: 'ZA0129', rightPartId: 'ZA0130', leftConceptId: 'ZA_ILF_DESC_L', rightConceptId: 'ZA_ILF_DESC_R', leftNameEn: 'Descending part of left iliofemoral ligament', rightNameEn: 'Descending part of right iliofemoral ligament', leftVi: 'phần xuống dây chằng chậu - đùi trái', rightVi: 'phần xuống dây chằng chậu - đùi phải', region: 'hip', maxTris: 1000, minThickness: 0.0025},
  {zaBase: 'Transverse part of iliofemoral ligament', leftPartId: 'ZA0131', rightPartId: 'ZA0132', leftConceptId: 'ZA_ILF_TRANS_L', rightConceptId: 'ZA_ILF_TRANS_R', leftNameEn: 'Transverse part of left iliofemoral ligament', rightNameEn: 'Transverse part of right iliofemoral ligament', leftVi: 'phần ngang dây chằng chậu - đùi trái', rightVi: 'phần ngang dây chằng chậu - đùi phải', region: 'hip', maxTris: 1000, minThickness: 0.0025},
  {zaBase: 'Ischiofemoral ligament', leftPartId: 'ZA0133', rightPartId: 'ZA0134', leftConceptId: 'ZA_ISCHF_L', rightConceptId: 'ZA_ISCHF_R', leftNameEn: 'Left ischiofemoral ligament', rightNameEn: 'Right ischiofemoral ligament', leftVi: 'dây chằng ngồi - đùi trái', rightVi: 'dây chằng ngồi - đùi phải', region: 'hip', maxTris: 1000, minThickness: 0.0025},
  {zaBase: 'Pubofemoral ligament', leftPartId: 'ZA0135', rightPartId: 'ZA0136', leftConceptId: 'ZA_PUBOF_L', rightConceptId: 'ZA_PUBOF_R', leftNameEn: 'Left pubofemoral ligament', rightNameEn: 'Right pubofemoral ligament', leftVi: 'dây chằng mu - đùi trái', rightVi: 'dây chằng mu - đùi phải', region: 'hip', maxTris: 1000, minThickness: 0.0022},
  // Knee (ACL, PCL, MCL, LCL, Menisci)
  {zaBase: 'Anterior cruciate ligament', parentConceptId: 'FMA44614', parentNameEn: 'anterior cruciate ligament', parentVi: 'dây chằng chéo trước', leftPartId: 'ZA0137', rightPartId: 'ZA0138', leftConceptId: 'ZA_44614_L', rightConceptId: 'ZA_44614_R', leftNameEn: 'Left anterior cruciate ligament', rightNameEn: 'Right anterior cruciate ligament', leftVi: 'dây chằng chéo trước trái', rightVi: 'dây chằng chéo trước phải', region: 'knee', maxTris: 1200, minThickness: 0.0018, exportGlb: true},
  {zaBase: 'Posterior cruciate ligament', parentConceptId: 'FMA44617', parentNameEn: 'posterior cruciate ligament', parentVi: 'dây chằng chéo sau', leftPartId: 'ZA0139', rightPartId: 'ZA0140', leftConceptId: 'ZA_44617_L', rightConceptId: 'ZA_44617_R', leftNameEn: 'Left posterior cruciate ligament', rightNameEn: 'Right posterior cruciate ligament', leftVi: 'dây chằng chéo sau trái', rightVi: 'dây chằng chéo sau phải', region: 'knee', maxTris: 1200, minThickness: 0.0018, exportGlb: true},
  {zaBase: 'Superficial part of tibial collateral ligament', parentConceptId: 'FMA44600', parentNameEn: 'tibial collateral ligament', parentVi: 'dây chằng bên chày', leftPartId: 'ZA0141', rightPartId: 'ZA0142', leftConceptId: 'ZA_44600_SUP_L', rightConceptId: 'ZA_44600_SUP_R', leftNameEn: 'Superficial part of left tibial collateral ligament', rightNameEn: 'Superficial part of right tibial collateral ligament', leftVi: 'phần nông dây chằng bên chày trái', rightVi: 'phần nông dây chằng bên chày phải', region: 'knee', maxTris: 1000, minThickness: 0.0022},
  {zaBase: 'Deep part of tibial collateral ligament', parentConceptId: 'FMA44600', parentNameEn: 'tibial collateral ligament', parentVi: 'dây chằng bên chày', leftPartId: 'ZA0143', rightPartId: 'ZA0144', leftConceptId: 'ZA_44600_DEEP_L', rightConceptId: 'ZA_44600_DEEP_R', leftNameEn: 'Deep part of left tibial collateral ligament', rightNameEn: 'Deep part of right tibial collateral ligament', leftVi: 'phần sâu dây chằng bên chày trái', rightVi: 'phần sâu dây chằng bên chày phải', region: 'knee', maxTris: 1000, minThickness: 0.0022},
  {zaBase: 'Fibular collateral ligament', parentConceptId: 'FMA9660', parentNameEn: 'fibular collateral ligament', parentVi: 'dây chằng bên mác', leftPartId: 'ZA0145', rightPartId: 'ZA0146', leftConceptId: 'ZA_9660_L', rightConceptId: 'ZA_9660_R', leftNameEn: 'Left fibular collateral ligament', rightNameEn: 'Right fibular collateral ligament', leftVi: 'dây chằng bên mác trái', rightVi: 'dây chằng bên mác phải', region: 'knee', maxTris: 1000, minThickness: 0.0025},
  {zaBase: 'Medial meniscus', parentConceptId: 'FMA44620', parentNameEn: 'medial meniscus', parentVi: 'sụn chêm trong', leftPartId: 'ZA0147', rightPartId: 'ZA0148', leftConceptId: 'ZA_44620_L', rightConceptId: 'ZA_44620_R', leftNameEn: 'Left medial meniscus', rightNameEn: 'Right medial meniscus', leftVi: 'sụn chêm trong trái', rightVi: 'sụn chêm trong phải', region: 'knee', maxTris: 1400, minThickness: 0.002},
  {zaBase: 'Lateral meniscus', parentConceptId: 'FMA44631', parentNameEn: 'lateral meniscus', parentVi: 'sụn chêm ngoài', leftPartId: 'ZA0149', rightPartId: 'ZA0150', leftConceptId: 'ZA_44631_L', rightConceptId: 'ZA_44631_R', leftNameEn: 'Left lateral meniscus', rightNameEn: 'Right lateral meniscus', leftVi: 'sụn chêm ngoài trái', rightVi: 'sụn chêm ngoài phải', region: 'knee', maxTris: 1400, minThickness: 0.002},
  // Ankle (ATFL, PTFL, CFL, Deltoid parts)
  {zaBase: 'Anterior talofibular ligament', leftPartId: 'ZA0151', rightPartId: 'ZA0152', leftConceptId: 'ZA_ATFL_L', rightConceptId: 'ZA_ATFL_R', leftNameEn: 'Left anterior talofibular ligament', rightNameEn: 'Right anterior talofibular ligament', leftVi: 'dây chằng sên - mác trước trái', rightVi: 'dây chằng sên - mác trước phải', region: 'foot', maxTris: 800, minThickness: 0.0022},
  {zaBase: 'Posterior talofibular ligament', leftPartId: 'ZA0153', rightPartId: 'ZA0154', leftConceptId: 'ZA_PTFL_L', rightConceptId: 'ZA_PTFL_R', leftNameEn: 'Left posterior talofibular ligament', rightNameEn: 'Right posterior talofibular ligament', leftVi: 'dây chằng sên - mác sau trái', rightVi: 'dây chằng sên - mác sau phải', region: 'foot', maxTris: 800, minThickness: 0.0022},
  {zaBase: 'Calcaneofibular ligament', leftPartId: 'ZA0155', rightPartId: 'ZA0156', leftConceptId: 'ZA_CFL_L', rightConceptId: 'ZA_CFL_R', leftNameEn: 'Left calcaneofibular ligament', rightNameEn: 'Right calcaneofibular ligament', leftVi: 'dây chằng gót - mác trái', rightVi: 'dây chằng gót - mác phải', region: 'foot', maxTris: 800, minThickness: 0.0022},
  {zaBase: 'Posterior tibiotalar ligament', leftPartId: 'ZA0157', rightPartId: 'ZA0158', leftConceptId: 'ZA_DELT_PT_L', rightConceptId: 'ZA_DELT_PT_R', leftNameEn: 'Left posterior tibiotalar part of deltoid ligament', rightNameEn: 'Right posterior tibiotalar part of deltoid ligament', leftVi: 'phần chày - sên sau dây chằng delta trái', rightVi: 'phần chày - sên sau dây chằng delta phải', region: 'foot', maxTris: 800, minThickness: 0.0022},
  {zaBase: 'Tibiocalcaneal ligament', leftPartId: 'ZA0159', rightPartId: 'ZA0160', leftConceptId: 'ZA_DELT_TC_L', rightConceptId: 'ZA_DELT_TC_R', leftNameEn: 'Left tibiocalcaneal part of deltoid ligament', rightNameEn: 'Right tibiocalcaneal part of deltoid ligament', leftVi: 'phần chày - gót dây chằng delta trái', rightVi: 'phần chày - gót dây chằng delta phải', region: 'foot', maxTris: 800, minThickness: 0.0022},
  {zaBase: 'Tibionavicular ligament', leftPartId: 'ZA0161', rightPartId: 'ZA0162', leftConceptId: 'ZA_DELT_TN_L', rightConceptId: 'ZA_DELT_TN_R', leftNameEn: 'Left tibionavicular part of deltoid ligament', rightNameEn: 'Right tibionavicular part of deltoid ligament', leftVi: 'phần chày - ghe dây chằng delta trái', rightVi: 'phần chày - ghe dây chằng delta phải', region: 'foot', maxTris: 800, minThickness: 0.0022},
];

function parseCliArgs() {
  const args = process.argv.slice(2);
  const out = {blend: DEFAULT_BLEND_PATH, useBlender: false, skipInventory: false};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--blend' && args[i + 1]) out.blend = path.resolve(args[++i]);
    else if (args[i] === '--use-blender') out.useBlender = true;
    else if (args[i] === '--skip-inventory') out.skipInventory = true;
  }
  return out;
}

function findBlenderExecutable() {
  const probe = spawnSync('blender', ['--version'], {encoding: 'utf8'});
  if (probe.status === 0) return 'blender';
  return null;
}

function resetPreviouslyIngested(atlas, locCatalog) {
  const removePartIds = new Set();
  for (const p of atlas.parts) {
    if (p.id.startsWith('ZA') || ['FJ1557M', 'FJ1600M', 'FJ1601M'].includes(p.id)) {
      removePartIds.add(p.id);
    }
  }
  if (removePartIds.size === 0 && atlas.chunks.length === 15) return;

  // Keep only original BodyParts3D chunks 0..14
  atlas.parts = atlas.parts.filter(p => !removePartIds.has(p.id));
  while (atlas.chunks.length > 15) {
    const removed = atlas.chunks.pop();
    const binPath = path.join(MODELS_DIR, path.basename(removed.url));
    if (fs.existsSync(binPath)) fs.rmSync(binPath, {force: true});
    if (removed.gzip) {
      const gzPath = path.join(MODELS_DIR, path.basename(removed.gzip));
      if (fs.existsSync(gzPath)) fs.rmSync(gzPath, {force: true});
    }
  }

  // Strip removed part IDs from existing concepts and drop concepts that become empty
  const keepConcepts = [];
  const droppedConceptIds = new Set();
  for (const c of atlas.concepts) {
    if (c.id.startsWith('ZA_') || ['FMA46283', 'FMA46285', 'FMA46287'].includes(c.id)) {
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

function getAtlasBonePositions(atlas, re, chunkCache) {
  const hits = atlas.parts.filter(p => p.system === 'skeletal' && re.test(p.name));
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

function getZaBonePositions(blend, zaName) {
  const raw = blend.readRawMeshGeometry(zaName);
  return raw ? raw.positions : null;
}

function buildAlignmentSuite(atlas, blend, chunkCache) {
  const cacheZa = new Map();
  const zaPos = name => {
    if (!cacheZa.has(name)) cacheZa.set(name, getZaBonePositions(blend, name));
    return cacheZa.get(name);
  };
  const cacheAt = new Map();
  const atPos = (key, re) => {
    if (!cacheAt.has(key)) cacheAt.set(key, getAtlasBonePositions(atlas, re, chunkCache));
    return cacheAt.get(key);
  };

  const globalPairs = [
    ['Femur.l', /^Left femur$/i],
    ['Femur.r', /^Right femur$/i],
    ['Tibia.l', /^Left tibia$/i],
    ['Tibia.r', /^Right tibia$/i],
    ['Hip bone.l', /^Left hip bone$/i],
    ['Hip bone.r', /^Right hip bone$/i],
    ['Clavicle.l', /^Left clavicle$/i],
    ['Clavicle.r', /^Right clavicle$/i],
    ['Scapula.l', /^Left scapula$/i],
    ['Scapula.r', /^Right scapula$/i],
    ['Frontal bone', /^Frontal bone$/i],
    ['Occipital bone', /^Occipital bone$/i],
    ['Mandible', /^Mandible$/i],
    ['Body of sternum', /^Body of sternum$/i],
    ['Sacrum', /^Sacrum$/i],
    ['Patella.l', /^Left patella$/i],
    ['Patella.r', /^Right patella$/i],
  ];

  const fitFromSpecs = (specs, {useAniso = false, useExtrema = false, allowRotation = true} = {}) => {
    const src = [], dst = [], names = [];
    for (const [zaName, atRe, y0 = 0, y1 = 1] of specs) {
      const zp = zaPos(zaName);
      const ap = atPos(atRe.source, atRe);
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
    // Also report centroid-only RMSE so bone anchor alignment is transparently measured
    const cSrc = [], cDst = [];
    for (const [zaName, atRe, y0 = 0, y1 = 1] of specs) {
      const zp = zaPos(zaName);
      const ap = atPos(atRe.source, atRe);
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

  const global = fitFromSpecs(globalPairs);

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
    ], {useAniso: true}),
    'trunk-back': fitFromSpecs([
      ['Body of sternum', /^Body of sternum$/i],
      ['Scapula.l', /^Left scapula$/i],
      ['Scapula.r', /^Right scapula$/i],
      ['Clavicle.l', /^Left clavicle$/i],
      ['Clavicle.r', /^Right clavicle$/i],
      ['Sacrum', /^Sacrum$/i],
      ['Hip bone.l', /^Left hip bone$/i],
      ['Hip bone.r', /^Right hip bone$/i],
      ['Vertebra T12', /^Twelfth thoracic vertebra$/i],
      ['Vertebra L3', /^Third lumbar vertebra$/i],
    ], {useAniso: true}),
    abdomen: fitFromSpecs([
      ['Body of sternum', /^Body of sternum$/i],
      ['Sacrum', /^Sacrum$/i],
      ['Hip bone.l', /^Left hip bone$/i],
      ['Hip bone.r', /^Right hip bone$/i],
      ['Vertebra T10', /^Tenth thoracic vertebra$/i],
      ['Vertebra L1', /^First lumbar vertebra$/i],
      ['Vertebra L3', /^Third lumbar vertebra$/i],
      ['Vertebra L5', /^Fifth lumbar vertebra$/i],
    ], {useAniso: true}),
    'shoulder.l': fitFromSpecs([
      ['Scapula.l', /^Left scapula$/i],
      ['Clavicle.l', /^Left clavicle$/i],
      ['Humerus.l', /^Left humerus$/i, 0.72, 1.0],
    ], {useAniso: true}),
    'shoulder.r': fitFromSpecs([
      ['Scapula.r', /^Right scapula$/i],
      ['Clavicle.r', /^Right clavicle$/i],
      ['Humerus.r', /^Right humerus$/i, 0.72, 1.0],
    ], {useAniso: true}),
    'elbow.l': fitFromSpecs([
      ['Humerus.l', /^Left humerus$/i, 0.0, 0.28],
      ['Radius.l', /^Left radius$/i, 0.72, 1.0],
      ['Ulna.l', /^Left ulna$/i, 0.72, 1.0],
    ], {useAniso: true}),
    'elbow.r': fitFromSpecs([
      ['Humerus.r', /^Right humerus$/i, 0.0, 0.28],
      ['Radius.r', /^Right radius$/i, 0.72, 1.0],
      ['Ulna.r', /^Right ulna$/i, 0.72, 1.0],
    ], {useAniso: true}),
    'hip.l': fitFromSpecs([
      ['Hip bone.l', /^Left hip bone$/i, 0.0, 0.65],
      ['Femur.l', /^Left femur$/i, 0.72, 1.0],
    ], {useAniso: true}),
    'hip.r': fitFromSpecs([
      ['Hip bone.r', /^Right hip bone$/i, 0.0, 0.65],
      ['Femur.r', /^Right femur$/i, 0.72, 1.0],
    ], {useAniso: true}),
    'knee.l': fitFromSpecs([
      ['Femur.l', /^Left femur$/i, 0.0, 0.22],
      ['Tibia.l', /^Left tibia$/i, 0.78, 1.0],
      ['Patella.l', /^Left patella$/i],
      ['Fibula.l', /^Left fibula$/i, 0.80, 1.0],
    ], {useAniso: true}),
    'knee.r': fitFromSpecs([
      ['Femur.r', /^Right femur$/i, 0.0, 0.22],
      ['Tibia.r', /^Right tibia$/i, 0.78, 1.0],
      ['Patella.r', /^Right patella$/i],
      ['Fibula.r', /^Right fibula$/i, 0.80, 1.0],
    ], {useAniso: true}),
    'foot.l': fitFromSpecs([
      ['Tibia.l', /^Left tibia$/i, 0.0, 0.2],
      ['Fibula.l', /^Left fibula$/i, 0.0, 0.2],
      ['Talus.l', /^Left talus$/i],
      ['Calcaneus.l', /^Left calcaneus$/i],
    ], {useAniso: true}),
    'foot.r': fitFromSpecs([
      ['Tibia.r', /^Right tibia$/i, 0.0, 0.2],
      ['Fibula.r', /^Right fibula$/i, 0.0, 0.2],
      ['Talus.r', /^Right talus$/i],
      ['Calcaneus.r', /^Right calcaneus$/i],
    ], {useAniso: true}),
  };

  // Piecewise vertebral level samples for spinal ligaments (C1..S1)
  const vertebraPairs = [
    ['Atlas (C1)', /^Atlas$/i],
    ['Axis (C2)', /^Axis$/i],
    ['Vertebra C3', /^Third cervical vertebra$/i],
    ['Vertebra C4', /^Fourth cervical vertebra$/i],
    ['Vertebra C5', /^Fifth cervical vertebra$/i],
    ['Vertebra C6', /^Sixth cervical vertebra$/i],
    ['Vertebra C7', /^Seventh cervical vertebra$/i],
    ['Vertebra T1', /^First thoracic vertebra$/i],
    ['Vertebra T2', /^Second thoracic vertebra$/i],
    ['Vertebra T3', /^Third thoracic vertebra$/i],
    ['Vertebra T4', /^Fourth thoracic vertebra$/i],
    ['Vertebra T5', /^Fifth thoracic vertebra$/i],
    ['Vertebra T6', /^Sixth thoracic vertebra$/i],
    ['Vertebra T7', /^Seventh thoracic vertebra$/i],
    ['Vertebra T8', /^Eighth thoracic vertebra$/i],
    ['Vertebra T9', /^Ninth thoracic vertebra$/i],
    ['Vertebra T10', /^Tenth thoracic vertebra$/i],
    ['Vertebra T11', /^Eleventh thoracic vertebra$/i],
    ['Vertebra T12', /^Twelfth thoracic vertebra$/i],
    ['Vertebra L1', /^First lumbar vertebra$/i],
    ['Vertebra L2', /^Second lumbar vertebra$/i],
    ['Vertebra L3', /^Third lumbar vertebra$/i],
    ['Vertebra L4', /^Fourth lumbar vertebra$/i],
    ['Vertebra L5', /^Fifth lumbar vertebra$/i],
    ['Sacrum', /^Sacrum$/i],
  ];
  const spineSamples = [];
  for (const [zaName, atRe] of vertebraPairs) {
    const zp = zaPos(zaName);
    const ap = atPos(atRe.source, atRe);
    if (!zp || !ap) continue;
    const zc = positionsCentroid(zp);
    const ac = positionsCentroid(ap);
    if (zc && ac) {
      spineSamples.push({
        label: zaName,
        srcX: zc[0], srcY: zc[1], srcZ: zc[2],
        dstX: ac[0], dstY: ac[1], dstZ: ac[2],
      });
    }
  }

  return {global, regional, spineSamples};
}

function applyRegionTransform(positions, regionKey, alignment) {
  if (regionKey === 'spine') {
    return applyPiecewiseSpineAlignment(positions, alignment.spineSamples);
  }
  const xf = alignment.regional[regionKey] ?? alignment.global;
  return xf.type === 'aniso'
    ? applyAnisotropicToPositions(xf, positions)
    : applyTransformToPositions(xf, positions);
}

function simplifyWebLod(positions, indices, maxTris) {
  const curTris = indices.length / 3;
  if (!maxTris || curTris <= maxTris) {
    return compactMesh(positions, indices);
  }
  const targetIdx = Math.max(96, Math.floor(maxTris) * 3);
  const [simplified] = MeshoptSimplifier.simplify(
    indices,
    positions,
    3,
    targetIdx,
    0.02,
    ['LockBorder'],
  );
  if (simplified.length < 3) {
    return compactMesh(positions, indices);
  }
  const result = compactMesh(positions, simplified);
  // Ensure winding stays outward after simplification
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

function makeProvisionalLocRecord(conceptId, english, vietnamese, sourceNote) {
  return {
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
    generationMethod: 'CURATED_ZANATOMY_BATCH_2A',
    ruleOrReasoningSummary: sourceNote,
    qualityFindings: [],
    sourceDisposition: 'NO_SAFE_TRANSLATION_CANDIDATE',
  };
}

function upsertLocRecord(locCatalog, record) {
  const idx = locCatalog.records.findIndex(r => r.conceptId === record.conceptId);
  if (idx >= 0) {
    locCatalog.records[idx].english = record.english;
    return;
  }
  locCatalog.records.push(record);
}

async function main() {
  const opts = parseCliArgs();
  await MeshoptSimplifier.ready;

  if (!fs.existsSync(opts.blend)) {
    throw new Error(`Z-Anatomy .blend file not found at: ${opts.blend}`);
  }

  const blender = opts.useBlender ? findBlenderExecutable() : null;
  if (opts.useBlender && !blender) {
    console.warn('blender.exe not found in PATH; falling back to pure Node.js .blend SDNA reader.');
  }

  const atlas = loadAtlasManifest(ATLAS_PATH);
  const locCatalog = JSON.parse(fs.readFileSync(LOC_CATALOG_PATH, 'utf8'));

  // Make script cleanly idempotent
  resetPreviouslyIngested(atlas, locCatalog);

  const chunkCache = new Map();
  console.log(`[1/6] Loading ${path.relative(ROOT, opts.blend)} via pure Node.js SDNA reader...`);
  const blend = openBlendFile(opts.blend);
  console.log(`      Parsed ${blend.version} | ${blend.totalMeshObjects} mesh objects.`);

  if (!opts.skipInventory) {
    fs.mkdirSync(ZA_DIR, {recursive: true});
    const inv = blend.buildInventory();
    const invPath = path.join(ZA_DIR, 'inventory.json');
    fs.writeFileSync(invPath, JSON.stringify({
      schemaVersion: 1,
      sourceBlend: opts.blend,
      extractor: 'scripts/lib/blend-reader.mjs',
      totalObjects: inv.length,
      cleanMeshObjects: inv.filter(x => !x.isOverlay).length,
      objects: inv,
    }, null, 2), 'utf8');
    console.log(`[2/6] Wrote inventory (${inv.length} meshes, ${inv.filter(x => !x.isOverlay).length} clean) -> ${path.relative(ROOT, invPath)}`);
  } else {
    console.log('[2/6] Skipping inventory export (--skip-inventory).');
  }

  console.log('[3/6] Computing global + regional bone-anchored similarity alignments...');
  const alignment = buildAlignmentSuite(atlas, blend, chunkCache);
  const alignReport = {
    schemaVersion: 1,
    midSagittalX: DEFAULT_MID_SAGITTAL_X,
    globalRmseMm: alignment.global.rmseMm,
    globalScale: Number(alignment.global.s.toFixed(6)),
    regional: Object.fromEntries(
      Object.entries(alignment.regional).map(([k, v]) => [k, {
        anchors: v.anchors,
        scale: v.scale,
        rmseMm: v.rmseMm,
        centroidRmseMm: v.centroidRmseMm,
      }]),
    ),
    spineVertebraLevelsAligned: alignment.spineSamples.length,
  };
  fs.mkdirSync(ZA_DIR, {recursive: true});
  fs.writeFileSync(path.join(ZA_DIR, 'alignment-report.json'), JSON.stringify(alignReport, null, 2), 'utf8');
  console.log(`      Global RMSE: ${alignReport.globalRmseMm} mm (scale=${alignReport.globalScale})`);
  for (const [k, v] of Object.entries(alignReport.regional)) {
    console.log(`      Region ${k.padEnd(11)}: centroid RMSE = ${v.centroidRmseMm.toFixed(2)} mm | extrema RMSE = ${v.rmseMm.toFixed(2)} mm | anchors = ${v.anchors.length}`);
  }
  console.log(`      Spine piecewise: ${alignReport.spineVertebraLevelsAligned} vertebral levels aligned.`);

  const newEntries = [];
  const addedPartIds = [];
  const highLodExported = [];
  fs.mkdirSync(HIGH_LOD_DIR, {recursive: true});

  // Group A: Mirror-X right longus colli (resolves all 3 muscular P0 one-sided errors!)
  console.log('[4/6] Mirroring Right longus colli (FJ1557M, FJ1600M, FJ1601M) across xMid = -0.000702m...');
  for (const spec of LONGUS_COLLI_MIRROR_SPECS) {
    const src = readPartMesh(atlas, spec.srcId, MODELS_DIR, chunkCache);
    const mirrored = mirrorMeshAcrossX(src, DEFAULT_MID_SAGITTAL_X, {recomputeNormals: true});
    const score = computeNormalOrientationScore(mirrored.positions, mirrored.normalsFloat, mirrored.indices);
    if (score <= 0.5) throw new Error(`${spec.newId}: bad normal orientation score ${score}`);
    newEntries.push({
      id: spec.newId,
      name: spec.nameEn,
      conceptId: spec.conceptId,
      system: 'muscular',
      positions: mirrored.positions,
      normalsFloat: mirrored.normalsFloat,
      normalsInt16: mirrored.normalsInt16,
      indices: mirrored.indices,
    });
    addedPartIds.push(spec.newId);
    ensureConcept(atlas, spec.conceptId, spec.conceptName, [spec.newId]);
    for (const pid of spec.parentConceptIds) {
      const parent = atlas.concepts.find(c => c.id === pid);
      if (parent && !parent.elements.includes(spec.newId)) parent.elements.push(spec.newId);
    }
    upsertLocRecord(
      locCatalog,
      makeProvisionalLocRecord(
        spec.conceptId,
        spec.conceptName,
        spec.vi,
        `Exact sagittal mirror across xMid=${DEFAULT_MID_SAGITTAL_X}m from BodyParts3D ${spec.srcId}.`,
      ),
    );
    console.log(`      ${spec.newId} <- ${spec.srcId} | ${mirrored.indexCount / 3} tris | orient=${score.toFixed(3)} | cx=${computeCentroid(mirrored.positions)[0].toFixed(4)}m`);
  }

  // Group B: 14 missing YHN 2025 muscles (bilateral)
  console.log('[5/6] Extracting & simplifying Z-Anatomy Batch 2A muscles + connective tissue...');
  const processBilateral = (spec, system) => {
    const sides = [
      {suffix: '.l', side: 'left', partId: spec.leftPartId, conceptId: spec.leftConceptId, nameEn: spec.leftNameEn, vi: spec.leftVi},
      {suffix: '.r', side: 'right', partId: spec.rightPartId, conceptId: spec.rightConceptId, nameEn: spec.rightNameEn, vi: spec.rightVi},
    ];
    let leftMesh = null;
    for (const s of sides) {
      const zaName = `${spec.zaBase}${s.suffix}`;
      const raw = blend.readRawMeshGeometry(zaName);
      if (!raw) {
        console.warn(`      MISSING in .blend: ${zaName}`);
        continue;
      }
      const regionKey = alignment.regional[`${spec.region}.${s.suffix.slice(1)}`]
        ? `${spec.region}.${s.suffix.slice(1)}`
        : spec.region;

      let pos, idx, norm, highPos, highNorm, highIdx;
      const evaluated = evaluateZAnatomyMesh(raw, {
        minLigamentThickness: spec.minThickness ?? 0.0018,
        maxSubsurfLevels: system === 'connective' ? 2 : 1,
        forceSolidify: system === 'connective',
      });

      highPos = applyRegionTransform(evaluated.positions, regionKey, alignment);
      const fixedHi = ensureOutwardWinding(highPos, evaluated.indices);
      highIdx = fixedHi.indices;
      highNorm = computeSmoothNormals(highPos, highIdx);

      // Verify exact laterality relative to mid-sagittal plane
      const c = computeCentroid(highPos);
      if ((s.side === 'left' && c[0] <= DEFAULT_MID_SAGITTAL_X) || (s.side === 'right' && c[0] >= DEFAULT_MID_SAGITTAL_X)) {
        console.warn(`      LATERALITY WARNING: ${zaName} centroidX=${c[0].toFixed(4)}m for side=${s.side}`);
      }

      const web = simplifyWebLod(highPos, highIdx, spec.maxTris);
      pos = web.positions;
      idx = web.indices;
      norm = web.normals;

      const score = computeNormalOrientationScore(pos, norm, idx);
      if (s.side === 'left') leftMesh = {pos, norm, idx};

      newEntries.push({
        id: s.partId,
        name: s.nameEn,
        conceptId: s.conceptId,
        system,
        positions: pos,
        normalsFloat: norm,
        normalsInt16: encodeNormalsToInt16(norm),
        indices: idx,
      });
      addedPartIds.push(s.partId);
      ensureConcept(atlas, s.conceptId, s.nameEn.toLowerCase(), [s.partId]);
      if (spec.parentConceptId) {
        ensureConcept(atlas, spec.parentConceptId, spec.parentNameEn, [s.partId]);
        upsertLocRecord(
          locCatalog,
          makeProvisionalLocRecord(
            spec.parentConceptId,
            spec.parentNameEn,
            spec.parentVi,
            'Z-Anatomy (CC BY-SA 4.0) Batch 2A geometry ingestion.',
          ),
        );
      }
      upsertLocRecord(
        locCatalog,
        makeProvisionalLocRecord(
          s.conceptId,
          s.nameEn.toLowerCase(),
          s.vi,
          `Z-Anatomy (CC BY-SA 4.0) '${zaName}' aligned via ${regionKey}.`,
        ),
      );

      if (spec.exportGlb) {
        const glbName = `${s.conceptId}.glb`;
        const glbPath = path.join(HIGH_LOD_DIR, glbName);
        const glbBytes = writeGlb(glbPath, {
          name: s.nameEn,
          positions: highPos,
          normals: highNorm,
          indices: highIdx,
          baseColor: system === 'muscular' ? [0.66, 0.36, 0.31, 1] : [0.68, 0.76, 0.73, 1],
          roughness: system === 'muscular' ? 0.58 : 0.45,
        });
        highLodExported.push({conceptId: s.conceptId, url: `/models/high-lod/${glbName}`, tris: highIdx.length / 3, bytes: glbBytes});
      }

      console.log(
        `      [${system.slice(0, 4)}] ${s.partId} ${s.nameEn.padEnd(46)} | ${(highIdx.length / 3).toString().padStart(5)} -> ${(idx.length / 3).toString().padStart(4)} tris | orient=${score.toFixed(3)} | cx=${c[0].toFixed(4)}m`,
      );
    }
    void leftMesh;
  };

  for (const spec of BATCH_2A_MUSCLES) {
    processBilateral(spec, 'muscular');
  }

  for (const spec of BATCH_2A_CONNECTIVE_MIDLINE) {
    const raw = blend.readRawMeshGeometry(spec.zaName);
    if (!raw) {
      console.warn(`      MISSING in .blend: ${spec.zaName}`);
      continue;
    }
    const evaluated = evaluateZAnatomyMesh(raw, {
      minLigamentThickness: spec.minThickness ?? 0.002,
      maxSubsurfLevels: 2,
      forceSolidify: true,
    });
    const highPos = applyRegionTransform(evaluated.positions, spec.region, alignment);
    const fixedHi = ensureOutwardWinding(highPos, evaluated.indices);
    const web = simplifyWebLod(highPos, fixedHi.indices, spec.maxTris);
    const score = computeNormalOrientationScore(web.positions, web.normals, web.indices);
    newEntries.push({
      id: spec.partId,
      name: spec.nameEn,
      conceptId: spec.conceptId,
      system: 'connective',
      positions: web.positions,
      normalsFloat: web.normals,
      normalsInt16: encodeNormalsToInt16(web.normals),
      indices: web.indices,
    });
    addedPartIds.push(spec.partId);
    ensureConcept(atlas, spec.conceptId, spec.nameEn.toLowerCase(), [spec.partId]);
    upsertLocRecord(
      locCatalog,
      makeProvisionalLocRecord(
        spec.conceptId,
        spec.nameEn.toLowerCase(),
        spec.vi,
        `Z-Anatomy (CC BY-SA 4.0) '${spec.zaName}' aligned via piecewise spine (${alignment.spineSamples.length} vertebral levels).`,
      ),
    );
    console.log(
      `      [conn] ${spec.partId} ${spec.nameEn.padEnd(46)} | ${(fixedHi.indices.length / 3).toString().padStart(5)} -> ${(web.indices.length / 3).toString().padStart(4)} tris | orient=${score.toFixed(3)}`,
    );
  }

  for (const spec of BATCH_2A_CONNECTIVE_BILATERAL) {
    processBilateral(spec, 'connective');
  }

  // Register every new part in universal concepts so max(concept.elements.length) === atlas.parts.length
  for (const uid of ['FMA61775', 'FMA62955', 'FMA67135', 'FMA67165']) {
    const uc = atlas.concepts.find(c => c.id === uid);
    if (uc) {
      const set = new Set(uc.elements);
      for (const id of addedPartIds) {
        if (!set.has(id)) { uc.elements.push(id); set.add(id); }
      }
    }
  }

  // Update atlas metadata scope accurately
  atlas.source = 'BodyParts3D + Z-Anatomy';
  atlas.scope = `Adult male reference anatomy · 2,234 BodyParts3D + ${addedPartIds.length} Z-Anatomy/mirrored meshes`;

  console.log(`[6/6] Appending chunk body-${atlas.chunks.length}.bin (+ .gz) with ${newEntries.length} new meshes...`);
  const chunkResult = appendNewChunk(atlas, newEntries, MODELS_DIR, {
    compress: true,
    writeAtlas: true,
    atlasPath: ATLAS_PATH,
  });

  locCatalog.totalConcepts = locCatalog.records.length;
  fs.writeFileSync(LOC_CATALOG_PATH, `${JSON.stringify(locCatalog, null, 2)}\n`, 'utf8');

  console.log(
    `DONE: body-${chunkResult.chunkIndex}.bin (${(chunkResult.chunkMeta.bytes / 1e6).toFixed(2)} MB raw, ${(chunkResult.chunkMeta.gzipBytes / 1e6).toFixed(2)} MB gz) | ` +
    `totalParts=${atlas.parts.length} | totalConcepts=${atlas.concepts.length} | totalTriangles=${atlas.triangles.toLocaleString()} | ` +
    `highLodGlbs=${highLodExported.length} (${(highLodExported.reduce((s, g) => s + g.bytes, 0) / 1e6).toFixed(2)} MB).`,
  );
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
