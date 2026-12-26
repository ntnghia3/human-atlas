import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const ATLAS_PATH = path.join(ROOT, 'public/models/atlas.json');
const MODELS_DIR = path.join(ROOT, 'public/models');
const PRO_INSPECT_INDEX_PATH = path.join(ROOT, 'data/pro-inspect/index.json');
const CURATED_MUSCLES_PATH = path.join(ROOT, 'data/pro-inspect/curated-muscle-tables.json');
const LOCALIZATION_PATH = path.join(ROOT, 'data/terminology/research/m04b2i/localization-catalog.json');

const OUT_MD_PATH = path.join(ROOT, 'docs/en-vi/MEDICAL_ACCURACY_MASTER_AUDIT.md');
const OUT_JSON_PATH = path.join(ROOT, 'data/audit/medical-upgrade-backlog.json');

const SYSTEM_ORDER = [
  'skeletal',
  'connective',
  'muscular',
  'nervous',
  'cardiac',
  'arterial',
  'venous',
  'lymphatic',
  'respiratory',
  'digestive',
  'urinary',
  'reproductive',
  'endocrine',
  'sensory',
  'integumentary',
];

const SYSTEM_LABELS_VI = {
  skeletal: 'Hệ xương',
  connective: 'Khớp / Dây chằng / Mô liên kết',
  muscular: 'Hệ cơ',
  nervous: 'Hệ thần kinh',
  cardiac: 'Tim',
  arterial: 'Động mạch',
  venous: 'Tĩnh mạch',
  lymphatic: 'Hệ bạch huyết',
  respiratory: 'Hệ hô hấp',
  digestive: 'Hệ tiêu hóa',
  urinary: 'Hệ tiết niệu',
  reproductive: 'Hệ sinh dục (nam)',
  endocrine: 'Hệ nội tiết',
  sensory: 'Cơ quan giác quan',
  integumentary: 'Bề mặt cơ thể (da)',
};

const REGION_DEFS = [
  {id: 'head-face', labelVi: 'Đầu–Mặt'},
  {id: 'neck', labelVi: 'Cổ'},
  {id: 'thorax', labelVi: 'Ngực'},
  {id: 'abdomen-pelvis', labelVi: 'Bụng–Chậu'},
  {id: 'back-spine', labelVi: 'Lưng–Cột sống'},
  {id: 'upper-limb', labelVi: 'Chi trên'},
  {id: 'lower-limb', labelVi: 'Chi dưới'},
];

const MIDLINE_SINGLE_MUSCLES = new Set([
  'diaphragm',
  'external anal sphincter',
  'external urethral sphincter',
]);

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
  iliopsoas: ['psoas major', 'iliacus'],
  'lumbricals of foot': ['lumbrical of right foot', 'lumbrical of left foot'],
  'lumbricals of hand': ['lumbrical of right hand', 'lumbrical of left hand'],
  'triceps surae': ['gastrocnemius', 'soleus'],
};

// Inherently asymmetric visceral organs/vessels where anatomical position naturally crosses/sits off midline
const VISCERAL_ASYMMETRY_RE =
  /\b(coronary|cardiac|ventricle|atrium|auricle|aortic valve|pulmonary valve|mitral|tricuspid|conus artery|marginal vein|posterior interventricular|hepatic|liver|portal|biliary|bile|cystic|gastric|gastro-?epiploic|duoden|pancrea|splenic|celiac|mesenteric|colic|colica|sigmoid|cecal|appendic|azygos|hemiazygos|brachiocephalic)\b/i;

// Unpaired / organ-specific asymmetric bilateral-named structures (normal anatomy, not missing mirror error)
const NORMAL_ASYMMETRIC_RE =
  /\b(middle lobe of right lung|hepatic|liver|portal|biliary|bile|cystic|caudate lobe|quadrate lobe|coronary|marginal branch|marginal vein|conus artery|posterior interventricular|anterior interventricular|circumflex|diagonal branch|obtuse marginal|sinuatrial|atrioventricular|septal branch|ventricular branch|atrial branch|cusp of|leaflet of|papillary muscle|gastric|gastro-?epiploic|gastroduodenal|pancrea|duoden|splenic|jejunal|ileal|colic|appendicular|cecal|sigmoid|rectal|azygos|hemiazygos|brachiocephalic trunk|cardiac vein|duct of caudate|tricuspid|mitral|lingula|cardiac notch|oblique fissure|horizontal fissure)\b/i;

// Core Curriculum Checklist for the 14 non-muscular systems (muscular uses all 134 YHN 2025 muscles!)
const CORE_CHECKLIST = {
  skeletal: [
    {id: 'sk-frontal', group: 'Hộp sọ', nameVi: 'Xương trán', nameEn: 'Frontal bone', re: /\bfrontal bone\b/i},
    {id: 'sk-parietal', group: 'Hộp sọ', nameVi: 'Xương đỉnh (T/P)', nameEn: 'Parietal bone', re: /\bparietal bone\b/i, bilateral: true},
    {id: 'sk-temporal', group: 'Hộp sọ', nameVi: 'Xương thái dương (T/P)', nameEn: 'Temporal bone', re: /\btemporal bone\b/i, bilateral: true},
    {id: 'sk-occipital', group: 'Hộp sọ', nameVi: 'Xương chẩm', nameEn: 'Occipital bone', re: /\boccipital bone\b/i},
    {id: 'sk-sphenoid', group: 'Hộp sọ', nameVi: 'Xương bướm', nameEn: 'Sphenoid bone', re: /\bsphenoid bone\b/i},
    {id: 'sk-ethmoid', group: 'Hộp sọ', nameVi: 'Xương sàng', nameEn: 'Ethmoid bone', re: /\bethmoid\b/i},
    {id: 'sk-maxilla', group: 'Khối mặt', nameVi: 'Xương hàm trên (T/P)', nameEn: 'Maxilla', re: /\bmaxilla\b/i, bilateral: true},
    {id: 'sk-mandible', group: 'Khối mặt', nameVi: 'Xương hàm dưới', nameEn: 'Mandible', re: /\bmandible\b/i},
    {id: 'sk-zygomatic', group: 'Khối mặt', nameVi: 'Xương gò má (T/P)', nameEn: 'Zygomatic bone', re: /\bzygomatic bone\b/i, bilateral: true},
    {id: 'sk-nasal', group: 'Khối mặt', nameVi: 'Xương mũi (T/P)', nameEn: 'Nasal bone', re: /\bnasal bone\b/i, bilateral: true},
    {id: 'sk-lacrimal', group: 'Khối mặt', nameVi: 'Xương lệ (T/P)', nameEn: 'Lacrimal bone', re: /\blacrimal bone\b/i, bilateral: true},
    {id: 'sk-palatine', group: 'Khối mặt', nameVi: 'Xương khẩu cái (T/P)', nameEn: 'Palatine bone', re: /\bpalatine bone\b/i, bilateral: true},
    {id: 'sk-vomer', group: 'Khối mặt', nameVi: 'Xương lá mía', nameEn: 'Vomer', re: /\bvomer\b/i},
    {id: 'sk-inf-concha', group: 'Khối mặt', nameVi: 'Xương xoăn mũi dưới (T/P)', nameEn: 'Inferior nasal concha', re: /\binferior nasal concha\b/i, bilateral: true},
    {id: 'sk-hyoid', group: 'Cổ', nameVi: 'Xương móng', nameEn: 'Hyoid bone', re: /\bhyoid bone\b/i},
    {id: 'sk-cerv-vert', group: 'Cột sống', nameVi: 'Đốt sống cổ (C1–C7)', nameEn: 'Cervical vertebrae', re: /\b(atlas|axis|cervical vertebra)\b/i, minCount: 7},
    {id: 'sk-thor-vert', group: 'Cột sống', nameVi: 'Đốt sống ngực (T1–T12)', nameEn: 'Thoracic vertebrae', re: /\bthoracic vertebra\b/i, minCount: 12},
    {id: 'sk-lumb-vert', group: 'Cột sống', nameVi: 'Đốt sống thắt lưng (L1–L5)', nameEn: 'Lumbar vertebrae', re: /\blumbar vertebra\b/i, minCount: 5},
    {id: 'sk-sacrum', group: 'Cột sống', nameVi: 'Xương cùng', nameEn: 'Sacrum', re: /\bsacrum\b/i},
    {id: 'sk-coccyx', group: 'Cột sống', nameVi: 'Xương cụt', nameEn: 'Coccyx', re: /\bcoccyx\b/i},
    {id: 'sk-iv-disc', group: 'Cột sống', nameVi: 'Đĩa đệm gian đốt sống', nameEn: 'Intervertebral discs', re: /\bintervertebral dis[ck]\b/i},
    {id: 'sk-sternum', group: 'Lồng ngực', nameVi: 'Xương ức (cán/thân/mũi kiếm)', nameEn: 'Sternum', re: /\b(sternum|manubrium|xiphoid)\b/i},
    {id: 'sk-ribs', group: 'Lồng ngực', nameVi: '12 đôi xương sườn (24 mảnh)', nameEn: 'Ribs (12 pairs)', re: /\brib\b/i, minCount: 24},
    {id: 'sk-costal-cart', group: 'Lồng ngực', nameVi: 'Sụn sườn', nameEn: 'Costal cartilages', re: /\bcostal cartilage\b/i, minCount: 14},
    {id: 'sk-clavicle', group: 'Chi trên', nameVi: 'Xương đòn (T/P)', nameEn: 'Clavicle', re: /\bclavicle\b/i, bilateral: true},
    {id: 'sk-scapula', group: 'Chi trên', nameVi: 'Xương vai (T/P)', nameEn: 'Scapula', re: /\bscapula\b/i, bilateral: true},
    {id: 'sk-humerus', group: 'Chi trên', nameVi: 'Xương cánh tay (T/P)', nameEn: 'Humerus', re: /\bhumerus\b/i, bilateral: true},
    {id: 'sk-radius', group: 'Chi trên', nameVi: 'Xương quay (T/P)', nameEn: 'Radius', re: /\bradius\b/i, bilateral: true},
    {id: 'sk-ulna', group: 'Chi trên', nameVi: 'Xương trụ (T/P)', nameEn: 'Ulna', re: /\bulna\b/i, bilateral: true},
    {id: 'sk-hand', group: 'Chi trên', nameVi: 'Xương cổ tay / bàn / đốt ngón tay', nameEn: 'Carpals, metacarpals, hand phalanges', re: /\b(scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate|metacarpal|phalanx.*hand|hand.*phalanx)\b/i, minCount: 20},
    {id: 'sk-hip', group: 'Chi dưới', nameVi: 'Xương chậu (T/P)', nameEn: 'Hip bone', re: /\bhip bone\b/i, bilateral: true},
    {id: 'sk-femur', group: 'Chi dưới', nameVi: 'Xương đùi (T/P)', nameEn: 'Femur', re: /\bfemur\b/i, bilateral: true},
    {id: 'sk-patella', group: 'Chi dưới', nameVi: 'Xương bánh chè (T/P)', nameEn: 'Patella', re: /\bpatella\b/i, bilateral: true},
    {id: 'sk-tibia', group: 'Chi dưới', nameVi: 'Xương chày (T/P)', nameEn: 'Tibia', re: /\btibia\b/i, bilateral: true},
    {id: 'sk-fibula', group: 'Chi dưới', nameVi: 'Xương mác (T/P)', nameEn: 'Fibula', re: /\bfibula\b/i, bilateral: true},
    {id: 'sk-foot', group: 'Chi dưới', nameVi: 'Xương cổ chân / bàn / đốt ngón chân', nameEn: 'Tarsals, metatarsals, foot phalanges', re: /\b(talus|calcaneus|navicular|cuboid|cuneiform|metatarsal|phalanx.*foot|foot.*phalanx)\b/i, minCount: 20},
  ],
  connective: [
    {id: 'co-iv-disc', group: 'Cột sống', nameVi: 'Đĩa đệm gian đốt sống', nameEn: 'Intervertebral discs', re: /\bintervertebral dis[ck]\b/i},
    {id: 'co-spine-lig', group: 'Cột sống', nameVi: 'Dây chằng cột sống (ALL/PLL/vàng)', nameEn: 'Spinal ligaments (ALL/PLL/flavum)', re: /\b(anterior longitudinal ligament|posterior longitudinal ligament|ligamentum flavum|supraspinous ligament|interspinous ligament)\b/i},
    {id: 'co-shoulder', group: 'Khớp vai', nameVi: 'Bao khớp & dây chằng vai', nameEn: 'Shoulder joint capsule & ligaments', re: /\b(glenohumeral|coracoacromial|coracoclavicular|acromioclavicular|shoulder.*capsule)\b/i},
    {id: 'co-elbow', group: 'Khớp khuỷu', nameVi: 'Dây chằng bên khuỷu / vòng quay', nameEn: 'Elbow collateral & annular ligaments', re: /\b(annular ligament|ulnar collateral ligament|radial collateral ligament)\b/i},
    {id: 'co-wrist-ret', group: 'Cổ tay–Cẳng tay', nameVi: 'Mạc giữ gân gấp cổ tay', nameEn: 'Flexor retinaculum of wrist', re: /\bflexor retinaculum.*wrist\b/i, bilateral: true},
    {id: 'co-iom-forearm', group: 'Cổ tay–Cẳng tay', nameVi: 'Màng gian cốt cẳng tay', nameEn: 'Interosseous membrane of forearm', re: /\binterosseous membrane.*forearm\b/i, bilateral: true},
    {id: 'co-hip', group: 'Khớp háng', nameVi: 'Bao khớp & dây chằng chậu–đùi', nameEn: 'Hip capsule & iliofemoral ligament', re: /\b(iliofemoral|ischiofemoral|pubofemoral|ligament of head of femur|hip.*capsule)\b/i},
    {id: 'co-acl', group: 'Khớp gối', nameVi: 'Dây chằng chéo trước (ACL)', nameEn: 'Anterior cruciate ligament', re: /\banterior cruciate ligament\b/i},
    {id: 'co-pcl', group: 'Khớp gối', nameVi: 'Dây chằng chéo sau (PCL)', nameEn: 'Posterior cruciate ligament', re: /\bposterior cruciate ligament\b/i},
    {id: 'co-knee-coll', group: 'Khớp gối', nameVi: 'Dây chằng bên chày / bên mác (MCL/LCL)', nameEn: 'Tibial & fibular collateral ligaments', re: /\b(tibial collateral|fibular collateral|medial collateral.*knee|lateral collateral.*knee)\b/i},
    {id: 'co-meniscus', group: 'Khớp gối', nameVi: 'Sụn chêm trong & ngoài', nameEn: 'Medial & lateral menisci', re: /\bmeniscus\b/i},
    {id: 'co-patellar-lig', group: 'Khớp gối', nameVi: 'Dây chằng bánh chè', nameEn: 'Patellar ligament', re: /\bpatellar ligament\b/i},
    {id: 'co-ankle-lig', group: 'Khớp cổ chân', nameVi: 'Dây chằng cổ chân (deltoid/ATFL)', nameEn: 'Ankle ligaments (deltoid/talofibular)', re: /\b(deltoid ligament|talofibular|calcaneofibular)\b/i},
    {id: 'co-achilles', group: 'Gân–Mạc chi dưới', nameVi: 'Gân gót (Achilles)', nameEn: 'Calcaneal tendon', re: /\bcalcaneal tendon\b/i, bilateral: true},
    {id: 'co-itb', group: 'Gân–Mạc chi dưới', nameVi: 'Dải chậu–chày', nameEn: 'Iliotibial tract', re: /\biliotibial tract\b/i, bilateral: true},
    {id: 'co-iom-leg', group: 'Gân–Mạc chi dưới', nameVi: 'Màng gian cốt cẳng chân', nameEn: 'Interosseous membrane of leg', re: /\binterosseous membrane.*leg\b/i, bilateral: true},
    {id: 'co-plantar', group: 'Gân–Mạc chi dưới', nameVi: 'Dây chằng / cân gan chân', nameEn: 'Long plantar ligament / aponeurosis', re: /\b(long plantar ligament|plantar aponeurosis)\b/i, bilateral: true},
    {id: 'co-linea-alba', group: 'Thân mình–Cổ', nameVi: 'Đường trắng giữa bụng', nameEn: 'Linea alba', re: /\blinea alba\b/i},
    {id: 'co-larynx-lig', group: 'Thanh quản–Cổ', nameVi: 'Màng & dây chằng thanh quản / nhẫn–giáp', nameEn: 'Thyrohyoid/cricothyroid/vocal ligaments', re: /\b(thyrohyoid (membrane|ligament)|cricothyroid ligament|vocal ligament)\b/i},
    {id: 'co-stylohyoid-lig', group: 'Thanh quản–Cổ', nameVi: 'Dây chằng trâm–móng', nameEn: 'Stylohyoid ligament', re: /\bstylohyoid ligament\b/i, bilateral: true},
  ],
  nervous: [
    {id: 'nv-frontal-lobe', group: 'Đại não', nameVi: 'Thùy trán / hồi não trán', nameEn: 'Frontal lobe / gyri', re: /\bfrontal\b.*\b(lobe|gyrus)\b|\bprecentral gyrus\b/i},
    {id: 'nv-parietal-lobe', group: 'Đại não', nameVi: 'Thùy đỉnh / hồi não đỉnh', nameEn: 'Parietal lobe / gyri', re: /\b(parietal.*(?:lobe|gyrus)|postcentral gyrus|angular gyrus|supramarginal gyrus)\b/i},
    {id: 'nv-temporal-lobe', group: 'Đại não', nameVi: 'Thùy thái dương / hồi não', nameEn: 'Temporal lobe / gyri', re: /\btemporal\b.*\b(lobe|gyrus)\b/i},
    {id: 'nv-occipital-lobe', group: 'Đại não', nameVi: 'Thùy chẩm / hồi não', nameEn: 'Occipital lobe / gyri', re: /\b(occipital.*(?:lobe|gyrus)|cuneus|lingual gyrus|calcarine)\b/i},
    {id: 'nv-insula', group: 'Đại não', nameVi: 'Thùy đảo (Insula)', nameEn: 'Insula', re: /\binsula\b/i},
    {id: 'nv-corpus-callosum', group: 'Chất trắng & Nhân', nameVi: 'Thể chai', nameEn: 'Corpus callosum', re: /\bcorpus callosum\b/i},
    {id: 'nv-thalamus', group: 'Gian não & Nhân nền', nameVi: 'Đồi thị / hạ đồi / nhân nền', nameEn: 'Thalamus / hypothalamus / basal ganglia', re: /\b(thalamus|hypothalamus|caudate nucleus|putamen|globus pallidus|lentiform)\b/i},
    {id: 'nv-cerebellum', group: 'Tiểu não', nameVi: 'Tiểu não', nameEn: 'Cerebellum', re: /\bcerebell(um|ar)\b/i},
    {id: 'nv-midbrain', group: 'Thân não', nameVi: 'Trung não', nameEn: 'Midbrain (mesencephalon)', re: /\b(midbrain|mesencephalon|cerebral peduncle|colliculus)\b/i},
    {id: 'nv-pons', group: 'Thân não', nameVi: 'Cầu não', nameEn: 'Pons', re: /\bpons\b/i},
    {id: 'nv-medulla', group: 'Thân não', nameVi: 'Hành não', nameEn: 'Medulla oblongata', re: /\bmedulla oblongata\b/i},
    {id: 'nv-spinal-cord', group: 'Tủy sống', nameVi: 'Tủy sống & chùm đuôi ngựa', nameEn: 'Spinal cord & cauda equina', re: /\b(spinal cord|cauda equina|conus medullaris)\b/i},
    {id: 'nv-cn1', group: '12 đôi dây TK sọ', nameVi: 'CN I — Thần kinh khứu giác', nameEn: 'Olfactory nerve (CN I)', re: /\bolfactory (nerve|bulb|tract)\b/i},
    {id: 'nv-cn2', group: '12 đôi dây TK sọ', nameVi: 'CN II — Thần kinh thị giác', nameEn: 'Optic nerve (CN II)', re: /\boptic nerve\b/i, bilateral: true},
    {id: 'nv-cn3', group: '12 đôi dây TK sọ', nameVi: 'CN III — Thần kinh vận nhãn', nameEn: 'Oculomotor nerve (CN III)', re: /\boculomotor nerve\b/i, bilateral: true},
    {id: 'nv-cn4', group: '12 đôi dây TK sọ', nameVi: 'CN IV — Thần kinh ròng rọc', nameEn: 'Trochlear nerve (CN IV)', re: /\btrochlear nerve\b/i, bilateral: true},
    {id: 'nv-cn5', group: '12 đôi dây TK sọ', nameVi: 'CN V — Thần kinh sinh ba', nameEn: 'Trigeminal nerve (CN V)', re: /\b(trigeminal|ophthalmic|maxillary|mandibular) nerve\b/i},
    {id: 'nv-cn6', group: '12 đôi dây TK sọ', nameVi: 'CN VI — Thần kinh vận nhãn ngoài', nameEn: 'Abducent nerve (CN VI)', re: /\babducen[st] nerve\b/i},
    {id: 'nv-cn7', group: '12 đôi dây TK sọ', nameVi: 'CN VII — Thần kinh mặt', nameEn: 'Facial nerve (CN VII)', re: /\bfacial nerve\b/i},
    {id: 'nv-cn8', group: '12 đôi dây TK sọ', nameVi: 'CN VIII — Thần kinh tiền đình–ốc tai', nameEn: 'Vestibulocochlear nerve (CN VIII)', re: /\bvestibulocochlear nerve\b/i},
    {id: 'nv-cn9', group: '12 đôi dây TK sọ', nameVi: 'CN IX — Thần kinh thiệt hầu', nameEn: 'Glossopharyngeal nerve (CN IX)', re: /\bglossopharyngeal nerve\b/i},
    {id: 'nv-cn10', group: '12 đôi dây TK sọ', nameVi: 'CN X — Thần kinh lang thang', nameEn: 'Vagus nerve (CN X)', re: /\bvagus nerve\b/i},
    {id: 'nv-cn11', group: '12 đôi dây TK sọ', nameVi: 'CN XI — Thần kinh phụ', nameEn: 'Accessory nerve (CN XI)', re: /\baccessory nerve\b/i},
    {id: 'nv-cn12', group: '12 đôi dây TK sọ', nameVi: 'CN XII — Thần kinh hạ thiệt', nameEn: 'Hypoglossal nerve (CN XII)', re: /\bhypoglossal nerve\b/i},
    {id: 'nv-phrenic', group: 'Đám rối & Chi', nameVi: 'Thần kinh hoành / đám rối cổ', nameEn: 'Phrenic nerve / cervical plexus', re: /\b(phrenic nerve|cervical plexus)\b/i},
    {id: 'nv-brachial', group: 'Đám rối & Chi', nameVi: 'Đám rối cánh tay', nameEn: 'Brachial plexus', re: /\bbrachial plexus\b/i},
    {id: 'nv-median', group: 'Đám rối & Chi', nameVi: 'Thần kinh giữa', nameEn: 'Median nerve', re: /\bmedian nerve\b/i},
    {id: 'nv-ulnar', group: 'Đám rối & Chi', nameVi: 'Thần kinh trụ', nameEn: 'Ulnar nerve', re: /\bulnar nerve\b/i},
    {id: 'nv-radial', group: 'Đám rối & Chi', nameVi: 'Thần kinh quay', nameEn: 'Radial nerve', re: /\bradial nerve\b/i},
    {id: 'nv-axillary', group: 'Đám rối & Chi', nameVi: 'Thần kinh nách', nameEn: 'Axillary nerve', re: /\baxillary nerve\b/i},
    {id: 'nv-femoral', group: 'Đám rối & Chi', nameVi: 'Thần kinh đùi', nameEn: 'Femoral nerve', re: /\bfemoral nerve\b/i},
    {id: 'nv-obturator', group: 'Đám rối & Chi', nameVi: 'Thần kinh bịt', nameEn: 'Obturator nerve', re: /\bobturator nerve\b/i},
    {id: 'nv-sciatic', group: 'Đám rối & Chi', nameVi: 'Thần kinh tọa (ngồi)', nameEn: 'Sciatic nerve', re: /\bsciatic nerve\b/i},
    {id: 'nv-tibial', group: 'Đám rối & Chi', nameVi: 'Thần kinh chày', nameEn: 'Tibial nerve', re: /\btibial nerve\b/i},
    {id: 'nv-fibular', group: 'Đám rối & Chi', nameVi: 'Thần kinh mác chung', nameEn: 'Common fibular (peroneal) nerve', re: /\b(common fibular|common peroneal) nerve\b/i},
  ],
  cardiac: [
    {id: 'ca-ra', group: 'Buồng tim', nameVi: 'Tâm nhĩ phải (thành/buồng)', nameEn: 'Right atrium', re: /\bright atrium\b/i},
    {id: 'ca-la', group: 'Buồng tim', nameVi: 'Tâm nhĩ trái (thành/buồng)', nameEn: 'Left atrium', re: /\bleft atrium\b/i},
    {id: 'ca-rv', group: 'Buồng tim', nameVi: 'Tâm thất phải (buồng)', nameEn: 'Right ventricle', re: /\bright ventricle\b/i},
    {id: 'ca-lv', group: 'Buồng tim', nameVi: 'Tâm thất trái (buồng/cơ)', nameEn: 'Left ventricle', re: /\b(left ventricle|wall of ventricle)\b/i},
    {id: 'ca-septum', group: 'Buồng tim', nameVi: 'Vách liên thất / liên nhĩ', nameEn: 'Interventricular / interatrial septum', re: /\b(interventricular septum|interatrial septum)\b/i},
    {id: 'ca-tricuspid', group: 'Van tim', nameVi: 'Van ba lá', nameEn: 'Tricuspid valve', re: /\btricuspid valve\b/i},
    {id: 'ca-pulmonary', group: 'Van tim', nameVi: 'Van động mạch phổi', nameEn: 'Pulmonary valve', re: /\bpulmonary valve\b/i},
    {id: 'ca-mitral', group: 'Van tim', nameVi: 'Van hai lá', nameEn: 'Mitral valve', re: /\bmitral valve\b/i},
    {id: 'ca-aortic', group: 'Van tim', nameVi: 'Van động mạch chủ', nameEn: 'Aortic valve', re: /\baortic valve\b/i},
    {id: 'ca-papillary', group: 'Cơ tim', nameVi: 'Cơ nhú & thừng gân', nameEn: 'Papillary muscles & chordae tendineae', re: /\bpapillary muscle\b/i},
    {id: 'ca-pericardium', group: 'Màng ngoài tim', nameVi: 'Màng ngoài tim (ngoại tâm mạc)', nameEn: 'Pericardium', re: /\bpericardi(um|al)\b/i},
    {id: 'ca-conduction', group: 'Dẫn truyền', nameVi: 'Hệ dẫn truyền tim (nút SA/AV, bó His)', nameEn: 'Cardiac conduction system', re: /\b(sinuatrial|atrioventricular node|his|purkinje|conduction)\b/i},
  ],
  arterial: [
    {id: 'ar-aorta-asc', group: 'Động mạch chủ', nameVi: 'ĐM chủ lên & quai ĐM chủ', nameEn: 'Ascending aorta & aortic arch', re: /\b(ascending aorta|arch of aorta|aortic arch)\b/i},
    {id: 'ar-aorta-desc', group: 'Động mạch chủ', nameVi: 'ĐM chủ ngực & ĐM chủ bụng', nameEn: 'Thoracic & abdominal aorta', re: /\b(thoracic aorta|abdominal aorta|descending aorta)\b/i},
    {id: 'ar-coronary-l', group: 'ĐM vành', nameVi: 'ĐM vành trái (LCA)', nameEn: 'Left coronary artery', re: /\bleft coronary artery\b/i},
    {id: 'ar-coronary-r', group: 'ĐM vành', nameVi: 'ĐM vành phải (RCA)', nameEn: 'Right coronary artery', re: /\bright coronary artery\b/i},
    {id: 'ar-bct', group: 'Đầu–Cổ', nameVi: 'Thân ĐM cánh tay–đầu', nameEn: 'Brachiocephalic trunk', re: /\bbrachiocephalic (trunk|artery)\b/i},
    {id: 'ar-carotid-c', group: 'Đầu–Cổ', nameVi: 'ĐM cảnh chung (T/P)', nameEn: 'Common carotid artery', re: /\bcommon carotid artery\b/i, bilateral: true},
    {id: 'ar-carotid-i', group: 'Đầu–Cổ', nameVi: 'ĐM cảnh trong (T/P)', nameEn: 'Internal carotid artery', re: /\binternal carotid artery\b/i, bilateral: true},
    {id: 'ar-carotid-e', group: 'Đầu–Cổ', nameVi: 'ĐM cảnh ngoài (T/P)', nameEn: 'External carotid artery', re: /\bexternal carotid artery\b/i, bilateral: true},
    {id: 'ar-vertebral', group: 'Vòng Willis & Não', nameVi: 'ĐM đốt sống & ĐM nền', nameEn: 'Vertebral & basilar arteries', re: /\b(vertebral artery|basilar artery)\b/i},
    {id: 'ar-willis', group: 'Vòng Willis & Não', nameVi: 'ĐM não trước / giữa / sau', nameEn: 'ACA / MCA / PCA (Circle of Willis)', re: /\b(anterior cerebral|middle cerebral|posterior cerebral) artery\b/i},
    {id: 'ar-subclavian', group: 'Chi trên', nameVi: 'ĐM dưới đòn (T/P)', nameEn: 'Subclavian artery', re: /\bsubclavian artery\b/i, bilateral: true},
    {id: 'ar-axillary-brach', group: 'Chi trên', nameVi: 'ĐM nách & ĐM cánh tay', nameEn: 'Axillary & brachial arteries', re: /\b(axillary artery|brachial artery)\b/i},
    {id: 'ar-rad-uln', group: 'Chi trên', nameVi: 'ĐM quay & ĐM trụ', nameEn: 'Radial & ulnar arteries', re: /\b(radial artery|ulnar artery)\b/i},
    {id: 'ar-celiac', group: 'Tạng bụng', nameVi: 'Thân tạng (gan, lách, vị trái)', nameEn: 'Celiac trunk', re: /\b(celiac trunk|coeliac|common hepatic artery|splenic artery)\b/i},
    {id: 'ar-mesenteric', group: 'Tạng bụng', nameVi: 'ĐM mạc treo tràng trên & dưới', nameEn: 'SMA & IMA', re: /\b(superior mesenteric artery|inferior mesenteric artery)\b/i},
    {id: 'ar-renal', group: 'Tạng bụng', nameVi: 'ĐM thận (T/P)', nameEn: 'Renal artery', re: /\brenal artery\b/i, bilateral: true},
    {id: 'ar-iliac', group: 'Chậu–Chi dưới', nameVi: 'ĐM chậu chung / trong / ngoài', nameEn: 'Common / internal / external iliac', re: /\b(common iliac|internal iliac|external iliac) artery\b/i},
    {id: 'ar-fem-pop', group: 'Chậu–Chi dưới', nameVi: 'ĐM đùi & ĐM khoeo', nameEn: 'Femoral & popliteal arteries', re: /\b(femoral artery|popliteal artery)\b/i},
    {id: 'ar-tibial', group: 'Chậu–Chi dưới', nameVi: 'ĐM chày trước / sau', nameEn: 'Anterior & posterior tibial arteries', re: /\b(anterior tibial|posterior tibial) artery\b/i},
    {id: 'ar-pulmonary', group: 'Tuần hoàn phổi', nameVi: 'Thân & ĐM phổi (T/P)', nameEn: 'Pulmonary trunk & arteries', re: /\bpulmonary (trunk|artery)\b/i},
  ],
  venous: [
    {id: 'vn-svc', group: 'Hệ tĩnh mạch chủ', nameVi: 'TM chủ trên (SVC)', nameEn: 'Superior vena cava', re: /\bsuperior vena cava\b/i},
    {id: 'vn-ivc', group: 'Hệ tĩnh mạch chủ', nameVi: 'TM chủ dưới (IVC)', nameEn: 'Inferior vena cava', re: /\binferior vena cava\b/i},
    {id: 'vn-bcv', group: 'Đầu–Cổ', nameVi: 'TM cánh tay–đầu (T/P)', nameEn: 'Brachiocephalic vein', re: /\bbrachiocephalic vein\b/i, bilateral: true},
    {id: 'vn-jugular-i', group: 'Đầu–Cổ', nameVi: 'TM cảnh trong (T/P)', nameEn: 'Internal jugular vein', re: /\binternal jugular vein\b/i, bilateral: true},
    {id: 'vn-jugular-e', group: 'Đầu–Cổ', nameVi: 'TM cảnh ngoài (T/P)', nameEn: 'External jugular vein', re: /\bexternal jugular vein\b/i, bilateral: true},
    {id: 'vn-dural', group: 'Nội sọ', nameVi: 'Xoang TM màng cứng', nameEn: 'Dural venous sinuses', re: /\b(sagittal sinus|transverse sinus|sigmoid sinus|cavernous sinus|straight sinus)\b/i},
    {id: 'vn-subclavian', group: 'Chi trên', nameVi: 'TM dưới đòn & TM nách', nameEn: 'Subclavian & axillary veins', re: /\b(subclavian vein|axillary vein)\b/i},
    {id: 'vn-sup-arm', group: 'Chi trên', nameVi: 'TM đầu & TM nền (nông chi trên)', nameEn: 'Cephalic & basilic veins', re: /\b(cephalic vein|basilic vein)\b/i},
    {id: 'vn-azygos', group: 'Thành ngực', nameVi: 'TM đơn & TM bán đơn', nameEn: 'Azygos & hemiazygos veins', re: /\b(azygos|hemiazygos) vein\b/i},
    {id: 'vn-portal', group: 'Hệ cửa', nameVi: 'TM cửa & TM gan', nameEn: 'Portal & hepatic veins', re: /\b(portal vein|hepatic vein)\b/i},
    {id: 'vn-renal', group: 'Bụng–Chậu', nameVi: 'TM thận (T/P)', nameEn: 'Renal vein', re: /\brenal vein\b/i, bilateral: true},
    {id: 'vn-iliac', group: 'Bụng–Chậu', nameVi: 'TM chậu chung / trong / ngoài', nameEn: 'Iliac veins', re: /\b(common iliac|internal iliac|external iliac) vein\b/i},
    {id: 'vn-fem-sap', group: 'Chi dưới', nameVi: 'TM đùi / khoeo / hiển lớn', nameEn: 'Femoral, popliteal & saphenous veins', re: /\b(femoral vein|popliteal vein|saphenous vein)\b/i},
    {id: 'vn-pulm', group: 'Tuần hoàn phổi', nameVi: 'TM phổi (T/P)', nameEn: 'Pulmonary veins', re: /\bpulmonary vein\b/i},
    {id: 'vn-cor-sinus', group: 'Tim', nameVi: 'Xoang TM vành', nameEn: 'Coronary sinus', re: /\bcoronary sinus\b/i},
  ],
  lymphatic: [
    {id: 'ly-spleen', group: 'Tạng bạch huyết', nameVi: 'Lách', nameEn: 'Spleen', re: /\bspleen\b/i},
    {id: 'ly-thymus', group: 'Tạng bạch huyết', nameVi: 'Tuyến ức (T/P)', nameEn: 'Thymus', re: /\bthymus\b/i},
    {id: 'ly-thoracic-duct', group: 'Ống bạch huyết', nameVi: 'Ống ngực', nameEn: 'Thoracic duct', re: /\bthoracic duct\b/i},
    {id: 'ly-right-duct', group: 'Ống bạch huyết', nameVi: 'Ống bạch huyết phải', nameEn: 'Right lymphatic duct', re: /\bright lymphatic duct\b/i},
    {id: 'ly-cerv-nodes', group: 'Hạch bạch huyết', nameVi: 'Chuỗi hạch cổ', nameEn: 'Cervical lymph nodes', re: /\bcervical lymph nodes?\b/i},
    {id: 'ly-ax-nodes', group: 'Hạch bạch huyết', nameVi: 'Hạch nách', nameEn: 'Axillary lymph nodes', re: /\baxillary lymph nodes?\b/i},
    {id: 'ly-ing-nodes', group: 'Hạch bạch huyết', nameVi: 'Hạch bẹn', nameEn: 'Inguinal lymph nodes', re: /\binguinal lymph nodes?\b/i},
    {id: 'ly-med-mes-nodes', group: 'Hạch bạch huyết', nameVi: 'Hạch trung thất / mạc treo', nameEn: 'Mediastinal / mesenteric lymph nodes', re: /\b(mediastinal|mesenteric) lymph nodes?\b/i},
  ],
  respiratory: [
    {id: 'rs-nasal', group: 'Đường hô hấp trên', nameVi: 'Sụn mũi & khoang mũi', nameEn: 'Nasal cartilages / cavity', re: /\bnasal cartilage\b|\bnasal cavity\b/i},
    {id: 'rs-pharynx', group: 'Đường hô hấp trên', nameVi: 'Hầu (tỵ–khẩu–thanh hầu)', nameEn: 'Pharynx', re: /\b(pharynx|nasopharynx|oropharynx|laryngopharynx)\b/i},
    {id: 'rs-larynx-cart', group: 'Thanh quản', nameVi: 'Sụn giáp / sụn nhẫn / nắp thanh môn / sụn phễu', nameEn: 'Laryngeal cartilages', re: /\b(thyroid cartilage|cricoid cartilage|epiglottis|arytenoid)\b/i},
    {id: 'rs-trachea', group: 'Đường hô hấp dưới', nameVi: 'Khí quản', nameEn: 'Trachea', re: /\btrachea\b/i},
    {id: 'rs-main-bronchi', group: 'Đường hô hấp dưới', nameVi: 'Phế quản chính (T/P)', nameEn: 'Main bronchi', re: /\bmain bronchus\b/i, bilateral: true},
    {id: 'rs-lobar-bronchi', group: 'Đường hô hấp dưới', nameVi: 'Phế quản thùy / phân thùy', nameEn: 'Lobar / segmental bronchi', re: /\b(lobar|segmental) bronchus\b/i},
    {id: 'rs-lung-r-upper', group: 'Phổi phải (3 thùy)', nameVi: 'Thùy trên phổi phải', nameEn: 'Upper lobe of right lung', re: /\bupper.*right lung\b|\bright.*upper.*bronchus\b/i},
    {id: 'rs-lung-r-mid', group: 'Phổi phải (3 thùy)', nameVi: 'Thùy giữa phổi phải', nameEn: 'Middle lobe of right lung', re: /\bmiddle.*right lung\b|\bmiddle lobar bronchus\b/i},
    {id: 'rs-lung-r-low', group: 'Phổi phải (3 thùy)', nameVi: 'Thùy dưới phổi phải', nameEn: 'Lower lobe of right lung', re: /\blower.*right lung\b/i},
    {id: 'rs-lung-l', group: 'Phổi trái (2 thùy)', nameVi: 'Phổi trái (thùy trên & dưới)', nameEn: 'Left lung lobes', re: /\bleft lung\b/i},
    {id: 'rs-pleura', group: 'Màng phổi', nameVi: 'Màng phổi (tạng / thành)', nameEn: 'Pleura', re: /\bpleura\b/i},
  ],
  digestive: [
    {id: 'dg-tongue', group: 'Khoang miệng', nameVi: 'Lưỡi & khoang miệng', nameEn: 'Tongue / oral cavity', re: /\b(tongue|palate|uvula)\b/i},
    {id: 'dg-teeth', group: 'Khoang miệng', nameVi: 'Răng (cửa, nanh, tiền hàm, hàm)', nameEn: 'Teeth', re: /\b(incisor|canine|premolar|molar|tooth)\b/i},
    {id: 'dg-salivary', group: 'Tuyến nước bọt', nameVi: 'Tuyến mang tai / dưới hàm / dưới lưỡi', nameEn: 'Salivary glands', re: /\b(parotid|submandibular|sublingual) gland\b/i},
    {id: 'dg-esophagus', group: 'Ống tiêu hóa', nameVi: 'Thực quản', nameEn: 'Esophagus', re: /\besophagus\b|\boesophagus\b/i},
    {id: 'dg-stomach', group: 'Ống tiêu hóa', nameVi: 'Dạ dày', nameEn: 'Stomach', re: /\bstomach\b/i},
    {id: 'dg-duodenum', group: 'Ruột non', nameVi: 'Tá tràng', nameEn: 'Duodenum', re: /\bduodenum\b/i},
    {id: 'dg-jejunum', group: 'Ruột non', nameVi: 'Hỗng tràng', nameEn: 'Jejunum', re: /\bjejunum\b/i},
    {id: 'dg-ileum', group: 'Ruột non', nameVi: 'Hồi tràng', nameEn: 'Ileum', re: /\bileum\b/i},
    {id: 'dg-cecum', group: 'Ruột già', nameVi: 'Manh tràng & ruột thừa', nameEn: 'Cecum & appendix', re: /\b(cecum|caecum|appendix)\b/i},
    {id: 'dg-colon', group: 'Ruột già', nameVi: 'Đại tràng (lên / ngang / xuống / sigma)', nameEn: 'Colon', re: /\b(ascending|transverse|descending|sigmoid) colon\b/i},
    {id: 'dg-rectum', group: 'Ruột già', nameVi: 'Trực tràng & ống hậu môn', nameEn: 'Rectum & anal canal', re: /\b(rectum|anal canal)\b/i},
    {id: 'dg-liver', group: 'Tuyến phụ', nameVi: 'Gan (phân thùy & đường mật)', nameEn: 'Liver', re: /\bliver\b/i},
    {id: 'dg-gallbladder', group: 'Tuyến phụ', nameVi: 'Túi mật & ống mật chủ', nameEn: 'Gallbladder & bile duct', re: /\b(gallbladder|common bile duct|cystic duct|hepatic duct)\b/i},
    {id: 'dg-pancreas', group: 'Tuyến phụ', nameVi: 'Tụy', nameEn: 'Pancreas', re: /\bpancreas\b/i},
  ],
  urinary: [
    {id: 'ur-kidney-r', group: 'Đường tiết niệu trên', nameVi: 'Thận phải', nameEn: 'Right kidney', re: /\bright kidney\b/i},
    {id: 'ur-kidney-l', group: 'Đường tiết niệu trên', nameVi: 'Thận trái', nameEn: 'Left kidney', re: /\bleft kidney\b/i},
    {id: 'ur-pelvis', group: 'Đường tiết niệu trên', nameVi: 'Bể thận & đài thận', nameEn: 'Renal pelvis & calyces', re: /\b(renal pelvis|calyx|calyces)\b/i},
    {id: 'ur-ureter', group: 'Đường tiết niệu trên', nameVi: 'Niệu quản (T/P)', nameEn: 'Ureter', re: /\bureter\b/i, bilateral: true},
    {id: 'ur-bladder', group: 'Đường tiết niệu dưới', nameVi: 'Bàng quang', nameEn: 'Urinary bladder', re: /\burinary bladder\b/i},
    {id: 'ur-urethra', group: 'Đường tiết niệu dưới', nameVi: 'Niệu đạo', nameEn: 'Urethra', re: /\burethra\b/i},
  ],
  reproductive: [
    {id: 'rp-testis', group: 'Tinh hoàn & Đường dẫn', nameVi: 'Tinh hoàn (T/P)', nameEn: 'Testis', re: /\btestis\b/i, bilateral: true},
    {id: 'rp-epididymis', group: 'Tinh hoàn & Đường dẫn', nameVi: 'Mào tinh hoàn (T/P)', nameEn: 'Epididymis', re: /\bepididymis\b/i, bilateral: true},
    {id: 'rp-vas', group: 'Tinh hoàn & Đường dẫn', nameVi: 'Ống dẫn tinh (T/P)', nameEn: 'Deferent duct', re: /\bdeferent duct|vas deferens\b/i, bilateral: true},
    {id: 'rp-seminal', group: 'Tuyến phụ', nameVi: 'Túi tinh (T/P)', nameEn: 'Seminal vesicle', re: /\bseminal vesicle\b/i, bilateral: true},
    {id: 'rp-prostate', group: 'Tuyến phụ', nameVi: 'Tuyến tiền liệt', nameEn: 'Prostate', re: /\bprostate\b/i},
    {id: 'rp-bulbo', group: 'Tuyến phụ', nameVi: 'Tuyến hành–niệu đạo (Cowper)', nameEn: 'Bulbourethral gland', re: /\bbulbourethral\b/i},
    {id: 'rp-spermatic', group: 'Đường dẫn', nameVi: 'Thừng tinh', nameEn: 'Spermatic cord', re: /\bspermatic cord\b/i},
    {id: 'rp-penis', group: 'Cơ quan ngoài', nameVi: 'Dương vật (vật hang, vật xốp, quy đầu)', nameEn: 'Penis structures', re: /\b(corpus cavernosum|corpus spongiosum|glans penis)\b/i},
  ],
  endocrine: [
    {id: 'en-pituitary', group: 'Trung ương', nameVi: 'Tuyến yên', nameEn: 'Pituitary gland', re: /\bpituitary gland\b/i},
    {id: 'en-pineal', group: 'Trung ương', nameVi: 'Tuyến tùng', nameEn: 'Pineal body', re: /\bpineal\b/i},
    {id: 'en-thyroid', group: 'Vùng cổ', nameVi: 'Tuyến giáp', nameEn: 'Thyroid gland', re: /\bthyroid gland\b/i},
    {id: 'en-parathyroid', group: 'Vùng cổ', nameVi: 'Tuyến cận giáp', nameEn: 'Parathyroid glands', re: /\bparathyroid\b/i},
    {id: 'en-adrenal', group: 'Sau phúc mạc', nameVi: 'Tuyến thượng thận (T/P)', nameEn: 'Adrenal gland', re: /\badrenal gland\b/i, bilateral: true},
    {id: 'en-pancreas', group: 'Đa hệ (Nội/Tiêu hóa)', nameVi: 'Tụy (tụy nội tiết)', nameEn: 'Pancreas (endocrine)', re: /\bpancreas\b/i, allowCrossSystem: true},
    {id: 'en-thymus', group: 'Đa hệ (Nội/Bạch huyết)', nameVi: 'Tuyến ức', nameEn: 'Thymus', re: /\bthymus\b/i, allowCrossSystem: true},
  ],
  sensory: [
    {id: 'sn-eyeball', group: 'Thị giác', nameVi: 'Nhãn cầu / củng mạc / giác mạc', nameEn: 'Eyeball / sclera / cornea', re: /\b(eyeball|sclera|cornea)\b/i},
    {id: 'sn-lens', group: 'Thị giác', nameVi: 'Thủy tinh thể', nameEn: 'Lens of eye', re: /\blens\b/i},
    {id: 'sn-retina', group: 'Thị giác', nameVi: 'Mống mắt / võng mạc / hắc mạc', nameEn: 'Iris / retina / choroid', re: /\b(iris|retina|choroid)\b/i},
    {id: 'sn-lacrimal', group: 'Thị giác', nameVi: 'Bộ lệ (tuyến lệ, túi lệ)', nameEn: 'Lacrimal apparatus', re: /\blacrimal (gland|sac|duct)\b/i},
    {id: 'sn-eyelid', group: 'Thị giác', nameVi: 'Mí mắt / sụn mi', nameEn: 'Eyelids / tarsal plates', re: /\b(eyelid|tarsal plate|conjunctiva)\b/i},
    {id: 'sn-ext-ear', group: 'Thính giác–Thăng bằng', nameVi: 'Tai ngoài / loa tai / ống tai', nameEn: 'External ear / auricle', re: /\b(auricle|external acoustic|pinna)\b/i},
    {id: 'sn-tympanic', group: 'Thính giác–Thăng bằng', nameVi: 'Màng nhĩ', nameEn: 'Tympanic membrane', re: /\btympanic membrane\b/i},
    {id: 'sn-ossicles', group: 'Thính giác–Thăng bằng', nameVi: 'Xương con tai giữa (búa/đe/bàn đạp)', nameEn: 'Auditory ossicles', re: /\b(malleus|incus|stapes)\b/i},
    {id: 'sn-inner-ear', group: 'Thính giác–Thăng bằng', nameVi: 'Tai trong (ốc tai / ống bán khuyên / tiền đình)', nameEn: 'Inner ear (cochlea/labyrinth)', re: /\b(cochlea|semicircular|vestibule|labyrinth)\b/i},
    {id: 'sn-olf-gust', group: 'Khứu–Vị giác', nameVi: 'Cơ quan khứu giác / vị giác', nameEn: 'Olfactory / gustatory structures', re: /\b(olfactory|papillae of tongue|taste)\b/i},
  ],
  integumentary: [
    {id: 'in-skin', group: 'Lớp phủ', nameVi: 'Da toàn thân', nameEn: 'Skin', re: /\bskin\b/i},
    {id: 'in-hair', group: 'Phần phụ da', nameVi: 'Tóc', nameEn: 'Hair of head', re: /\bhair of head\b/i},
    {id: 'in-eyebrow', group: 'Phần phụ da', nameVi: 'Lông mày / lông mi', nameEn: 'Eyebrow / eyelash', re: /\b(eyebrow|eyelash)\b/i},
    {id: 'in-nails', group: 'Phần phụ da', nameVi: 'Móng tay / móng chân', nameEn: 'Nails', re: /\b(nails?|fingernails?|toenails?)\b/i},
  ],
};

function fmtInt(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function escCell(s) {
  return String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function detectSide(name) {
  const lower = String(name || '').toLowerCase();
  const hasL = /\bleft\b/.test(lower);
  const hasR = /\bright\b/.test(lower);
  if (hasL && !hasR) return 'left';
  if (hasR && !hasL) return 'right';
  if (hasL && hasR) return 'both';
  return 'none';
}

function normalizePairKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(left|right)\b/g, '<SIDE>')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeEn(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b(left|right|muscle|muscles)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function classifyRegion(part, cx, cy, cz) {
  const n = part.name.toLowerCase();
  // Priority anatomical cues first
  if (/\b(femur|patella|tibia|fibula|talus|calcaneus|metatarsal|tarsal|gluteus|gluteal|quadriceps|hamstring|sartorius|gracilis|poplite|gastrocnemius|soleus|achilles|calcaneal tendon|iliotibial|plantar|hallucis|saphenous|adductor (?:longus|brevis|magnus)|vastus|biceps femoris|semitendinosus|semimembranosus|perone|fibular|tibialis|rectus femoris)\b/.test(n)) {
    return 'lower-limb';
  }
  if (/\b(humerus|radius|ulna|clavicle|scapula|carpal|metacarpal|scaphoid|lunate|pisiform|triquetral|trapezium|trapezoid|capitate|hamate|biceps brachii|triceps brachii|brachialis|brachioradialis|coracobrachialis|deltoid|supraspinatus|infraspinatus|teres (?:major|minor)|subscapularis|pronator|supinator|flexor carpi|extensor carpi|pollicis|palmar|cephalic vein|basilic vein|axillary|brachial|radial|ulnar|interosseous membrane.*forearm|retinaculum.*wrist)\b/.test(n)) {
    return 'upper-limb';
  }
  if (/\b(cervical vertebra|atlas|axis|sternocleidomastoid|platysma|scalene|scalenus|hyoid|digastric|stylohyoid|mylohyoid|geniohyoid|sternohyoid|sternothyroid|thyrohyoid|omohyoid|longus colli|longus capitis|thyroid|cricoid|laryn|trachea|vocal|pharyn|carotid|jugular|subclavian|splenius|obliquus capitis|rectus capitis)\b/.test(n)) {
    return 'neck';
  }
  if (/\b(skull|crani|frontal|parietal|temporal|occipital|sphenoid|ethmoid|maxilla|mandible|zygomatic|nasal|lacrimal|palatine|vomer|concha|eye|optic|oculomotor|trochlear|abducent|trigeminal|facial|cornea|sclera|iris|retina|lens|ear|auric|tympan|cochlea|brain|cerebr|cerebell|gyrus|sulcus|pons|medulla oblongata|midbrain|thalamus|hippocampus|ventricle|pituitary|pineal|masseter|temporalis|pterygoid|orbicularis|buccinator|tooth|incisor|canine|molar|premolar|tongue|palate|eyelid|tarsal plate|brow|hair of head|lip)\b/.test(n)) {
    return 'head-face';
  }
  if (/\b(thoracic vertebra|lumbar vertebra|sacrum|coccyx|erector spinae|iliocostalis|longissimus|spinalis|multifidus|rotator|semispinalis|interspinal|intertransvers|trapezius|rhomboid|levator scapulae|latissimus|serratus posterior)\b/.test(n)) {
    return 'back-spine';
  }
  if (/\b(rib|costal|sternum|manubrium|xiphoid|heart|atrium|ventricle|mitral|tricuspid|aortic valve|pulmonary valve|coronary|lung|bronch|pleura|pericardi|thymus|pectoral|intercostal|azygos|hemiazygos|diaphragm|esophag|thoracic aorta|superior vena cava|pulmonary)\b/.test(n)) {
    return 'thorax';
  }
  if (/\b(liver|hepatic|portal|biliary|bile|gallbladder|cystic|stomach|gastric|duoden|jejun|ileum|colon|cecum|appendix|rectum|anal|pancrea|spleen|splenic|kidney|renal|ureter|bladder|urethra|prostate|testis|epididymis|deferent|seminal|penis|adrenal|perine|levator ani|iliac|obturator|hip bone|psoas|iliacus|abdomin|linea alba|inguinal|mesenteric|celiac)\b/.test(n)) {
    return 'abdomen-pelvis';
  }
  // Spatial fallback calibrated to atlas.json [0, 1.73]
  if (cy >= 1.525) return 'head-face';
  if (cy >= 1.435 && Math.abs(cx) < 0.10) return 'neck';
  if (cy >= 0.72 && Math.abs(cx) >= 0.16) return 'upper-limb';
  if (cy < 0.83) return 'lower-limb';
  if (cz < -0.025 && cy >= 0.90 && cy < 1.44 && Math.abs(cx) < 0.13) return 'back-spine';
  if (cy >= 1.18) return 'thorax';
  return 'abdomen-pelvis';
}

function classifyMuscleGroup(m) {
  const t = `${m.chapter || ''} ${m.tableTitle || ''} ${m.nameVi || ''} ${m.nameEn || ''}`.toLowerCase();
  if (/nhai|masseter|temporalis|pterygoid/.test(t)) return 'Cơ nhai';
  if (/mặt|facial|orbicularis|buccinator|zygomatic|occipitofrontalis|nasalis|mentalis|risorius|depressor|levator labii|corrugator|procerus|auricular/.test(t)) return 'Cơ mặt';
  if (/cổ|móng|bậc thang|gáy|sternocleidomastoid|scalene|scalenus|hyoid|digastric|platysma|longus|rectus capitis|obliquus capitis/.test(t)) return 'Cơ cổ';
  if (/bụng|abdominis|oblique|quadratus lumborum|cremaster/.test(t)) return 'Thành bụng';
  if (/đáy chậu|perine|bulbospongiosus|ischiocavernosus|levator ani|coccygeus|sphincter/.test(t)) return 'Đáy chậu';
  if (/lưng|dựng sống|trapezius|latissimus|rhomboid|levator scapulae|splenius|erector|semispinalis|multifidus|serratus posterior/.test(t)) return 'Vùng lưng';
  if (/ngực|pectoralis|intercostal|subclavius|serratus anterior|diaphragm|hoành|transversus thoracis/.test(t)) return 'Thành ngực & hoành';
  if (/vai|cánh tay|cẳng tay|bàn tay|chi trên|deltoid|biceps brachii|triceps brachii|brachialis|coracobrachialis|supraspinatus|infraspinatus|teres|subscapularis|pronator|supinator|pollicis|digitorum|digiti minimi|lumbrical.*hand|palmar|carpi|anconeus/.test(t)) return 'Chi trên';
  return 'Chi dưới';
}

function checkSystemMisclassification(part) {
  const n = part.name.toLowerCase();
  const sys = part.system;
  if (/\bcostal cartilage\b/.test(n) && sys === 'skeletal') {
    return {expected: 'connective / skeletal-cartilage', severity: 'P2', reason: 'Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng).'};
  }
  if (/\b(cricoid|thyroid|arytenoid|nasal) cartilage\b|\bepiglottis\b/.test(n) && sys === 'respiratory') {
    return {expected: 'respiratory / connective-cartilage', severity: 'P2', reason: 'Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng).'};
  }
  if (/\b(tendon|ligament|aponeurosis|fascia|retinaculum|membrane)\b/.test(n) && !['connective', 'cardiac', 'sensory', 'nervous', 'arterial', 'venous'].includes(sys)) {
    return {expected: 'connective', severity: 'P1', reason: 'Cấu trúc gân/dây chằng/cân mạc nằm ngoài hệ connective.'};
  }
  if (/\b(artery|arteriole)\b/.test(n) && sys !== 'arterial') {
    return {expected: 'arterial', severity: 'P1', reason: 'Cấu trúc có nhãn động mạch nhưng nằm ngoài hệ arterial.'};
  }
  if (/\bvein\b/.test(n) && sys !== 'venous' && !/\b(valve|sinus)\b/.test(n)) {
    return {expected: 'venous', severity: 'P1', reason: 'Cấu trúc có nhãn tĩnh mạch nhưng nằm ngoài hệ venous.'};
  }
  if (/\bnerve\b/.test(n) && sys !== 'nervous' && !/\b(groove|foramen|canal|branch of.*artery|vein)\b/.test(n)) {
    return {expected: 'nervous', severity: 'P1', reason: 'Cấu trúc có nhãn thần kinh nhưng nằm ngoài hệ nervous.'};
  }
  if (/\b(valve|cusp|leaflet)\b/.test(n) && sys !== 'cardiac' && !/\b(vein|lymph|ileocecal)\b/.test(n)) {
    return {expected: 'cardiac', severity: 'P1', reason: 'Cấu trúc van tim nằm ngoài hệ cardiac.'};
  }
  if (/\b(lymph node|thoracic duct|lymphatic)\b/.test(n) && sys !== 'lymphatic') {
    return {expected: 'lymphatic', severity: 'P1', reason: 'Cấu trúc bạch huyết nằm ngoài hệ lymphatic.'};
  }
  if (/\b(thyroid gland|parathyroid|adrenal gland|pituitary|pineal)\b/.test(n) && sys !== 'endocrine') {
    return {expected: 'endocrine', severity: 'P1', reason: 'Tuyến nội tiết nằm ngoài hệ endocrine.'};
  }
  return null;
}

function loadChunkBuffers(atlas) {
  return atlas.chunks.map((c, idx) => {
    const filePath = path.join(ROOT, 'public', c.url.replace(/^\//, ''));
    if (!fs.existsSync(filePath)) {
      console.warn(`Warning: missing ${filePath}; falling back to bounding-box midpoints for chunk ${idx}`);
      return null;
    }
    const raw = fs.readFileSync(filePath);
    return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  });
}

function computePartCentroid(part, chunkBuffers) {
  const buf = chunkBuffers[part.chunk];
  if (buf && part.vertexCount > 0 && part.positions + part.vertexCount * 12 <= buf.byteLength) {
    const pos = new Float32Array(buf, part.positions, part.vertexCount * 3);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let i = 0; i < part.vertexCount; i++) {
      sx += pos[i * 3];
      sy += pos[i * 3 + 1];
      sz += pos[i * 3 + 2];
    }
    return [sx / part.vertexCount, sy / part.vertexCount, sz / part.vertexCount, true];
  }
  return [
    (part.bounds[0][0] + part.bounds[1][0]) * 0.5,
    (part.bounds[0][1] + part.bounds[1][1]) * 0.5,
    (part.bounds[0][2] + part.bounds[1][2]) * 0.5,
    false,
  ];
}

function main() {
  const atlas = JSON.parse(fs.readFileSync(ATLAS_PATH, 'utf8'));
  const proIndex = JSON.parse(fs.readFileSync(PRO_INSPECT_INDEX_PATH, 'utf8'));
  const curatedMuscles = JSON.parse(fs.readFileSync(CURATED_MUSCLES_PATH, 'utf8'));
  const locCatalog = JSON.parse(fs.readFileSync(LOCALIZATION_PATH, 'utf8'));

  const chunkBuffers = loadChunkBuffers(atlas);
  const usingTrueVertices = chunkBuffers.every(Boolean);

  const locByConcept = new Map();
  for (const rec of locCatalog.records || []) {
    locByConcept.set(rec.conceptId, rec);
  }

  // Enrich all 2,234 parts
  const parts = atlas.parts.map(p => {
    const [cx, cy, cz, fromVerts] = computePartCentroid(p, chunkBuffers);
    const dx = Math.abs(p.bounds[1][0] - p.bounds[0][0]);
    const dy = Math.abs(p.bounds[1][1] - p.bounds[0][1]);
    const dz = Math.abs(p.bounds[1][2] - p.bounds[0][2]);
    const dims = [dx, dy, dz].sort((a, b) => a - b);
    const flatness = dims[0] / Math.max(dims[2], 1e-6);
    const tris = Math.round(p.indexCount / 3);
    const side = detectSide(p.name);
    const region = classifyRegion(p, cx, cy, cz);
    const loc = locByConcept.get(p.conceptId);
    return {
      ...p,
      cx,
      cy,
      cz,
      fromVerts,
      dxMm: dx * 1000,
      dyMm: dy * 1000,
      dzMm: dz * 1000,
      flatness,
      tris,
      side,
      region,
      viName: loc?.vietnamese || '',
    };
  });

  // =========================================================================
  // MODULE 1 — P0 Laterality Geometry Check & System Misclassification
  // =========================================================================
  const axialParts = parts.filter(
    p =>
      p.system === 'skeletal' &&
      /\b(vertebra|sternum|manubrium|xiphoid|sacrum|coccyx)\b/i.test(p.name) &&
      p.side === 'none',
  );
  const xMid =
    axialParts.length > 0
      ? axialParts.reduce((sum, p) => sum + p.cx, 0) / axialParts.length
      : 0;
  const LATERALITY_THRESHOLD = 0.005; // 5 mm
  const PAIR_SWAP_THRESHOLD = 0.002; // 2 mm

  const p0SomaticFlips = [];
  const reviewVisceralAsymmetry = [];
  const reviewMidlineCrossing = [];
  let lateralityScanned = 0;

  for (const p of parts) {
    if (p.side !== 'left' && p.side !== 'right') continue;
    lateralityScanned++;
    // Anatomical convention verified in atlas: Left = +X, Right = -X
    const wrong =
      (p.side === 'left' && p.cx < xMid - LATERALITY_THRESHOLD) ||
      (p.side === 'right' && p.cx > xMid + LATERALITY_THRESHOLD);
    if (!wrong) continue;

    const crossesMidline = p.bounds[0][0] < xMid && p.bounds[1][0] > xMid;
    const isVisceral = VISCERAL_ASYMMETRY_RE.test(p.name) || p.system === 'cardiac';
    const record = {
      partId: p.id,
      conceptId: p.conceptId,
      system: p.system,
      nameEn: p.name,
      nameVi: p.viName,
      labeledSide: p.side,
      centroidX: Number(p.cx.toFixed(4)),
      offsetFromMidMm: Number(((p.cx - xMid) * 1000).toFixed(1)),
      boundsX: [Number(p.bounds[0][0].toFixed(4)), Number(p.bounds[1][0].toFixed(4))],
      crossesMidline,
    };

    if (isVisceral) {
      reviewVisceralAsymmetry.push(record);
    } else if (crossesMidline) {
      reviewMidlineCrossing.push(record);
    } else {
      p0SomaticFlips.push(record);
    }
  }

  // System misclassification audit
  const systemMisclassifications = [];
  for (const p of parts) {
    const issue = checkSystemMisclassification(p);
    if (issue) {
      systemMisclassifications.push({
        partId: p.id,
        conceptId: p.conceptId,
        currentSystem: p.system,
        expectedSystem: issue.expected,
        severity: issue.severity,
        nameEn: p.name,
        reason: issue.reason,
      });
    }
  }

  // =========================================================================
  // MODULE 2 — P0 Bilateral Symmetry Audit across all 15 systems
  // =========================================================================
  const pairGroups = new Map();
  for (const p of parts) {
    if (p.side !== 'left' && p.side !== 'right') continue;
    const key = `${p.system}::${normalizePairKey(p.name)}`;
    if (!pairGroups.has(key)) {
      pairGroups.set(key, {
        system: p.system,
        baseKey: normalizePairKey(p.name),
        left: [],
        right: [],
      });
    }
    pairGroups.get(key)[p.side].push(p);
  }

  const p0PairSwaps = [];
  const p0OneSided = [];
  const normalAsymmetric = [];
  const countMismatches = [];
  const triAsymmetries = [];

  for (const g of pairGroups.values()) {
    const leftCount = g.left.length;
    const rightCount = g.right.length;
    const leftTris = g.left.reduce((s, p) => s + p.tris, 0);
    const rightTris = g.right.reduce((s, p) => s + p.tris, 0);

    if (leftCount > 0 && rightCount > 0) {
      const lx = g.left.reduce((s, p) => s + p.cx, 0) / leftCount;
      const rx = g.right.reduce((s, p) => s + p.cx, 0) / rightCount;
      if (lx < rx - PAIR_SWAP_THRESHOLD) {
        p0PairSwaps.push({
          system: g.system,
          baseName: g.baseKey,
          leftMeanX: Number(lx.toFixed(4)),
          rightMeanX: Number(rx.toFixed(4)),
          leftIds: g.left.map(p => p.id),
          rightIds: g.right.map(p => p.id),
        });
      }
      if (leftCount !== rightCount) {
        countMismatches.push({
          system: g.system,
          baseName: g.baseKey,
          sampleName: g.left[0].name.replace(/\bleft\b/i, '(L/R)'),
          leftCount,
          rightCount,
          leftTris,
          rightTris,
          leftIds: g.left.map(p => p.id),
          rightIds: g.right.map(p => p.id),
        });
      }
      const ratio = Math.max(leftTris, rightTris) / Math.max(Math.min(leftTris, rightTris), 1);
      if (ratio > 2.0) {
        triAsymmetries.push({
          system: g.system,
          baseName: g.baseKey,
          sampleName: g.left[0].name.replace(/\bleft\b/i, '(L/R)'),
          leftCount,
          rightCount,
          leftTris,
          rightTris,
          ratio: Number(ratio.toFixed(2)),
          leftIds: g.left.map(p => p.id),
          rightIds: g.right.map(p => p.id),
        });
      }
    } else {
      const presentSide = leftCount > 0 ? 'left' : 'right';
      const missingSide = presentSide === 'left' ? 'right' : 'left';
      const presentParts = leftCount > 0 ? g.left : g.right;
      const entry = {
        system: g.system,
        baseName: g.baseKey,
        sampleName: presentParts[0].name,
        sampleVi: presentParts[0].viName,
        presentSide,
        missingSide,
        partCount: presentParts.length,
        totalTris: leftCount > 0 ? leftTris : rightTris,
        partIds: presentParts.map(p => p.id),
      };
      if (NORMAL_ASYMMETRIC_RE.test(presentParts[0].name) || g.system === 'cardiac') {
        normalAsymmetric.push(entry);
      } else {
        p0OneSided.push(entry);
      }
    }
  }

  p0OneSided.sort((a, b) => a.system.localeCompare(b.system) || b.totalTris - a.totalTris);
  countMismatches.sort((a, b) => a.system.localeCompare(b.system) || Math.abs(b.leftCount - b.rightCount) - Math.abs(a.leftCount - a.rightCount));
  triAsymmetries.sort((a, b) => b.ratio - a.ratio);

  // =========================================================================
  // MODULE 3 — P1 Core Curriculum Checklist across ALL 15 systems
  // =========================================================================
  const muscularParts = parts.filter(p => p.system === 'muscular');
  const curatedMuscleAudit = curatedMuscles.muscles.map(m => {
    const keys = [m.nameEn, ...(m.aliases || [])].map(normalizeEn).filter(Boolean);
    let directHits = muscularParts.filter(p => {
      const pn = normalizeEn(p.name);
      return keys.some(k => pn === k || pn.includes(k));
    });
    if (m.nameEn.toLowerCase().includes('oblique') && /bụng/i.test(m.nameVi)) {
      directHits = directHits.filter(p => p.bounds[1][1] < 1.30);
    }
    if (m.nameEn.toLowerCase() === 'transversus abdominis') {
      directHits = directHits.filter(p => p.name.toLowerCase().includes('abdomin'));
    }
    if (m.nameEn.toLowerCase() === 'transversus thoracis') {
      directHits = directHits.filter(p => p.name.toLowerCase().includes('thorac'));
    }
    if (m.nameEn.toLowerCase() === 'rectus abdominis') {
      directHits = directHits.filter(p => p.name.toLowerCase().includes('abdomin'));
    }
    const compositeTerms = COMPOSITE_COMPONENTS[m.nameEn.toLowerCase()];
    const compositeHits = compositeTerms
      ? muscularParts.filter(p => compositeTerms.some(t => p.name.toLowerCase().includes(t)))
      : [];
    const mergedGenericHit =
      m.nameEn.toLowerCase() === 'superficial transverse perineal muscle'
        ? muscularParts.find(p => p.name.toLowerCase() === 'superficial perineal muscle')
        : undefined;
    const isMidline = MIDLINE_SINGLE_MUSCLES.has(m.nameEn.toLowerCase());
    const effectiveHits = compositeHits.length > 0 ? compositeHits : directHits;
    const hasL = effectiveHits.some(p => p.side === 'left');
    const hasR = effectiveHits.some(p => p.side === 'right');

    let status = 'present';
    if (compositeHits.length > 0) status = 'present';
    else if (mergedGenericHit) status = 'partial';
    else if (directHits.length === 0) status = 'missing';
    else if (!isMidline && hasL !== hasR) status = 'partial';
    else if (directHits.length === 1 && !isMidline && !hasL && !hasR) status = 'partial';

    return {
      group: classifyMuscleGroup(m),
      nameVi: m.nameVi,
      nameEn: m.nameEn,
      status,
      isComposite: compositeHits.length > 0,
      partCount: effectiveHits.length,
      hasL,
      hasR,
    };
  });

  const muscleGroupSummary = new Map();
  for (const r of curatedMuscleAudit) {
    if (!muscleGroupSummary.has(r.group)) {
      muscleGroupSummary.set(r.group, {group: r.group, total: 0, present: 0, partial: 0, missing: 0});
    }
    const row = muscleGroupSummary.get(r.group);
    row.total++;
    row[r.status]++;
  }

  const curriculumBySystem = {};
  for (const sysId of SYSTEM_ORDER) {
    if (sysId === 'muscular') {
      const total = curatedMuscleAudit.length;
      const present = curatedMuscleAudit.filter(r => r.status === 'present').length;
      const partial = curatedMuscleAudit.filter(r => r.status === 'partial').length;
      const missing = curatedMuscleAudit.filter(r => r.status === 'missing');
      const coveragePct = Number((((present + partial * 0.5) / total) * 100).toFixed(1));
      curriculumBySystem[sysId] = {
        total,
        present,
        partial,
        missingCount: missing.length,
        coveragePct,
        groups: [...muscleGroupSummary.values()],
        missingItems: missing.map(m => ({nameVi: m.nameVi, nameEn: m.nameEn, group: m.group})),
        partialItems: curatedMuscleAudit
          .filter(r => r.status === 'partial')
          .map(m => ({nameVi: m.nameVi, nameEn: m.nameEn, group: m.group, reason: m.hasL && !m.hasR ? 'Chỉ có bên Trái' : !m.hasL && m.hasR ? 'Chỉ có bên Phải' : 'Bị gộp 1 mảnh'})),
      };
      continue;
    }

    const list = CORE_CHECKLIST[sysId] || [];
    const items = list.map(item => {
      const primaryHits = parts.filter(p => p.system === sysId && item.re.test(p.name));
      const crossHits = parts.filter(p => p.system !== sysId && item.re.test(p.name));
      const allHits = primaryHits.length > 0 ? primaryHits : crossHits;
      const hasL = allHits.some(p => p.side === 'left');
      const hasR = allHits.some(p => p.side === 'right');

      let status = 'missing';
      let note = 'Chưa có trong atlas.json';
      if (primaryHits.length > 0) {
        if (item.bilateral && hasL !== hasR) {
          status = 'partial';
          note = hasL ? 'Chỉ có bên Trái' : 'Chỉ có bên Phải';
        } else if (item.minCount && primaryHits.length < item.minCount) {
          status = 'partial';
          note = `Có ${primaryHits.length}/${item.minCount} mảnh`;
        } else {
          status = 'present';
          note = `${primaryHits.length} mảnh`;
        }
      } else if (crossHits.length > 0) {
        status = item.allowCrossSystem ? 'present' : 'partial';
        const sysList = [...new Set(crossHits.map(p => p.system))].join(', ');
        note = `Nằm ở hệ khác: ${sysList} (${crossHits.length} mảnh)`;
      }

      return {...item, status, note, hitCount: allHits.length};
    });

    const total = items.length;
    const present = items.filter(i => i.status === 'present').length;
    const partial = items.filter(i => i.status === 'partial').length;
    const missing = items.filter(i => i.status === 'missing');
    const coveragePct = total > 0 ? Number((((present + partial * 0.5) / total) * 100).toFixed(1)) : 0;

    curriculumBySystem[sysId] = {
      total,
      present,
      partial,
      missingCount: missing.length,
      coveragePct,
      missingItems: missing.map(m => ({nameVi: m.nameVi, nameEn: m.nameEn, group: m.group})),
      partialItems: items
        .filter(m => m.status === 'partial')
        .map(m => ({nameVi: m.nameVi, nameEn: m.nameEn, group: m.group, reason: m.note})),
    };
  }

  // =========================================================================
  // MODULE 4 — P1/P2 Mesh Fidelity across 7 Anatomical Regions
  // =========================================================================
  const regionStats = REGION_DEFS.map(def => {
    const rParts = parts.filter(p => p.region === def.id);
    const lt300 = rParts.filter(p => p.tris < 300);
    const flat12 = rParts.filter(p => p.flatness < 0.12);
    const both = rParts.filter(p => p.tris < 300 && p.flatness < 0.12);
    const flagged = rParts.filter(p => p.tris < 300 || p.flatness < 0.12);
    const worst = [...rParts]
      .sort((a, b) => a.tris - b.tris || a.flatness - b.flatness)
      .slice(0, 8)
      .map(p => ({
        partId: p.id,
        system: p.system,
        nameEn: p.name,
        tris: p.tris,
        flatness: Number(p.flatness.toFixed(2)),
      }));
    return {
      regionId: def.id,
      labelVi: def.labelVi,
      totalParts: rParts.length,
      totalTris: rParts.reduce((s, p) => s + p.tris, 0),
      lt300Count: lt300.length,
      lt300Pct: rParts.length ? Number(((lt300.length / rParts.length) * 100).toFixed(1)) : 0,
      flat12Count: flat12.length,
      flat12Pct: rParts.length ? Number(((flat12.length / rParts.length) * 100).toFixed(1)) : 0,
      bothCount: both.length,
      flaggedCount: flagged.length,
      worstParts: worst,
    };
  });

  // =========================================================================
  // MODULE 5 — Terminology Confidence & Pro-Inspect Coverage (3,432 concepts)
  // =========================================================================
  const terminologyBySystem = {};
  for (const sysId of SYSTEM_ORDER) {
    terminologyBySystem[sysId] = {
      system: sysId,
      totalConcepts: 0,
      verified: 0,
      provisionalSourced: 0,
      provisionalTranslated: 0,
      detailedJson: 0,
      structuredFacts: 0,
      surfaceMapped: 0,
      subpartInteractive: 0,
      textbookStructured: 0,
      uncoveredProInspect: 0,
    };
  }

  for (const c of atlas.concepts) {
    const pi = proIndex.concepts[c.id];
    const sysId = pi?.system ?? 'skeletal';
    const row = terminologyBySystem[sysId] ?? terminologyBySystem.skeletal;
    row.totalConcepts++;

    const loc = locByConcept.get(c.id);
    if (loc?.evidenceStatus === 'VERIFIED' || loc?.verified === true) row.verified++;
    else if (loc?.evidenceStatus === 'PROVISIONAL_SOURCED') row.provisionalSourced++;
    else row.provisionalTranslated++;

    if (pi?.hasDetailedJson) row.detailedJson++;
    else row.uncoveredProInspect++;

    if (pi?.hasStructuredFacts) row.structuredFacts++;
    if (pi?.coverageTier === 'surface_mapped') row.surfaceMapped++;
    else if (pi?.coverageTier === 'subpart_interactive') row.subpartInteractive++;
    else if (pi?.coverageTier === 'textbook_structured') row.textbookStructured++;
  }

  // Overall totals
  const totalParts = parts.length;
  const totalTris = parts.reduce((s, p) => s + p.tris, 0);
  const totalConcepts = atlas.concepts.length;
  const totalVerified = Object.values(terminologyBySystem).reduce((s, r) => s + r.verified, 0);
  const totalStructuredFacts = Object.values(terminologyBySystem).reduce((s, r) => s + r.structuredFacts, 0);
  const totalDetailedJson = Object.values(terminologyBySystem).reduce((s, r) => s + r.detailedJson, 0);
  const totalLt300 = parts.filter(p => p.tris < 300).length;
  const totalFlat12 = parts.filter(p => p.flatness < 0.12).length;

  // Build prioritized machine-readable upgrade backlog for Blender / Z-Anatomy Pass 2
  const upgradeBacklog = [];
  for (const f of p0SomaticFlips) {
    upgradeBacklog.push({
      priority: 'P0',
      category: 'laterality_somatic_flip',
      system: f.system,
      targetEn: f.nameEn,
      partIds: [f.partId],
      action: `Verify and swap Left/Right coordinates (labeled ${f.labeledSide}, centroid X=${f.centroidX}m).`,
    });
  }
  for (const sw of p0PairSwaps) {
    upgradeBacklog.push({
      priority: 'P0',
      category: 'laterality_pair_swap',
      system: sw.system,
      targetEn: sw.baseName,
      partIds: [...sw.leftIds, ...sw.rightIds],
      action: `Swap inverted bilateral pair (left X=${sw.leftMeanX}m < right X=${sw.rightMeanX}m).`,
    });
  }
  for (const o of p0OneSided) {
    upgradeBacklog.push({
      priority: 'P0',
      category: 'bilateral_missing_side',
      system: o.system,
      targetEn: o.sampleName,
      targetVi: o.sampleVi,
      partIds: o.partIds,
      missingSide: o.missingSide,
      action: `Mirror X from ${o.presentSide} side (${o.partCount} part(s), ${o.totalTris} tris) or import Z-Anatomy ${o.missingSide} mesh.`,
    });
  }
  for (const sysId of SYSTEM_ORDER) {
    const cur = curriculumBySystem[sysId];
    for (const mi of cur.missingItems) {
      upgradeBacklog.push({
        priority: 'P1',
        category: 'missing_core_structure',
        system: sysId,
        group: mi.group,
        targetEn: mi.nameEn,
        targetVi: mi.nameVi,
        action: 'Import high-LOD anatomically verified Z-Anatomy mesh (both L/R if paired).',
      });
    }
  }
  for (const asym of triAsymmetries) {
    upgradeBacklog.push({
      priority: 'P1',
      category: 'triangle_asymmetry_gt_2x',
      system: asym.system,
      targetEn: asym.sampleName,
      partIds: [...asym.leftIds, ...asym.rightIds],
      ratio: asym.ratio,
      action: `Re-symmetrize L/R mesh density (currently ${asym.leftTris}L vs ${asym.rightTris}R, ratio ${asym.ratio}x).`,
    });
  }
  for (const mm of countMismatches) {
    upgradeBacklog.push({
      priority: 'P2',
      category: 'subpart_count_mismatch',
      system: mm.system,
      targetEn: mm.sampleName,
      partIds: [...mm.leftIds, ...mm.rightIds],
      action: `Harmonize L/R sub-part segmentation (currently ${mm.leftCount}L vs ${mm.rightCount}R).`,
    });
  }

  // Write JSON Backlog
  const backlogJson = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    sourceFiles: [
      'public/models/atlas.json',
      'public/models/body-*.bin',
      'data/pro-inspect/index.json',
      'data/pro-inspect/curated-muscle-tables.json',
      'data/terminology/research/m04b2i/localization-catalog.json',
    ],
    summary: {
      totalParts,
      totalConcepts,
      totalTriangles: totalTris,
      usingTrueVertexCentroids: usingTrueVertices,
      axialReferenceParts: axialParts.length,
      midSagittalX: Number(xMid.toFixed(6)),
      lateralityPartsScanned: lateralityScanned,
      p0SomaticFlips: p0SomaticFlips.length,
      p0PairSwaps: p0PairSwaps.length,
      reviewVisceralAsymmetry: reviewVisceralAsymmetry.length,
      reviewMidlineCrossing: reviewMidlineCrossing.length,
      p0OneSidedBilateral: p0OneSided.length,
      normalAsymmetricCount: normalAsymmetric.length,
      subpartCountMismatches: countMismatches.length,
      triangleAsymmetriesGt2x: triAsymmetries.length,
      systemMisclassifications: systemMisclassifications.length,
      lowPolyLt300: totalLt300,
      flatLt012: totalFlat12,
      terminologyVerified: totalVerified,
      proInspectDetailedJson: totalDetailedJson,
      proInspectStructuredFacts: totalStructuredFacts,
    },
    p0Laterality: {
      somaticFlips: p0SomaticFlips,
      pairSwaps: p0PairSwaps,
      visceralAsymmetryReview: reviewVisceralAsymmetry,
      midlineCrossingReview: reviewMidlineCrossing,
    },
    p0Symmetry: {
      oneSidedMissing: p0OneSided,
      normalAsymmetricReview: normalAsymmetric,
      countMismatches,
      triangleAsymmetriesGt2x: triAsymmetries,
    },
    systemMisclassifications,
    curriculumCoverageBySystem: curriculumBySystem,
    meshFidelityByRegion: regionStats,
    terminologyConfidenceBySystem: terminologyBySystem,
    upgradeBacklog,
  };

  fs.mkdirSync(path.dirname(OUT_JSON_PATH), {recursive: true});
  fs.writeFileSync(OUT_JSON_PATH, JSON.stringify(backlogJson, null, 2), 'utf8');

  // =========================================================================
  // Render Markdown Master Audit Report
  // =========================================================================
  const lines = [];
  lines.push('# Báo cáo Tổng Kiểm toán Độ Chính Xác Y Khoa Toàn Thân (15 Hệ Cơ Quan)');
  lines.push('');
  lines.push('> **Nguồn dữ liệu kiểm toán (100% trong Git):** `public/models/atlas.json`, `public/models/body-0..14.bin`, `data/pro-inspect/index.json`, `data/pro-inspect/curated-muscle-tables.json`, `data/terminology/research/m04b2i/localization-catalog.json`.');
  lines.push('> - Sinh tự động bởi: `node scripts/audit-medical-accuracy.mjs`');
  lines.push('> - Danh mục kỹ thuật máy đọc (Đợt 2 Blender/Z-Anatomy): `data/audit/medical-upgrade-backlog.json`');
  lines.push('');
  lines.push('## Tóm tắt Điều hành (Executive Summary)');
  lines.push('');
  lines.push(`- **Quy mô Atlas:** **${fmtInt(totalParts)}** mảnh 3D · **${fmtInt(totalConcepts)}** concepts · **${fmtInt(totalTris)}** tam giác (tâm hình học: ${usingTrueVertices ? 'tính từ **100% đỉnh thật** trong `body-*.bin`' : 'fallback tâm BB'}).`);
  lines.push(`- **Trục mặt phẳng đứng dọc giữa ($X_{mid}$):** **\`${xMid.toFixed(6)} m\`** (tính từ **${axialParts.length}** xương trục không phân bên: cột sống/ức/cùng/cụt; quy ước: **Trái = \`+X\`, Phải = \`-X\`**).`);
  lines.push(`- **P0 — Lỗi Sai Trái/Phải (Somatic flip / Pair swap):** **${p0SomaticFlips.length}** lỗi đảo bên xương/cơ/thần kinh + **${p0PairSwaps.length}** cặp đối xứng bị đảo thứ tự X (**${reviewVisceralAsymmetry.length}** mục giải phẫu tạng lệch trục tự nhiên như tim/gan/dạ dày & **${reviewMidlineCrossing.length}** cấu trúc vắt qua đường giữa được tách riêng để duyệt y khoa).`);
  lines.push(`- **P0 — Khuyết Cặp Đối Xứng (15 hệ):** **${p0OneSided.length}** cấu trúc chỉ có 1 bên cần đối xứng/bổ sung (**${normalAsymmetric.length}** cấu trúc bất đối xứng sinh lý bình thường như thùy giữa phổi phải/nhánh mạch vành/nhánh gan), **${countMismatches.length}** cặp lệch số mảnh con, **${triAsymmetries.length}** cặp chênh lệch số tam giác **\`> 2.0×\`**.`);
  lines.push(`- **Phân loại hệ cần rà soát:** **${systemMisclassifications.length}** mảnh có nhãn gán chéo nhóm mô (phần lớn là sụn sườn/sụn thanh quản cần tách vật liệu sụn, đã xử lý trong shader PBR mới).`);
  lines.push(`- **Chất lượng hình học (7 vùng):** **${fmtInt(totalLt300)}** mảnh \`< 300\` tam giác (${((totalLt300 / totalParts) * 100).toFixed(1)}%) · **${fmtInt(totalFlat12)}** mảnh phẳng \`flatness < 0.12\` (${((totalFlat12 / totalParts) * 100).toFixed(1)}%).`);
  lines.push(`- **Độ tin cậy Thuật ngữ & Pro-Inspect:** **${fmtInt(totalVerified)} / ${fmtInt(totalConcepts)}** concepts \`VERIFIED\` (${((totalVerified / totalConcepts) * 100).toFixed(1)}%) · **${fmtInt(totalDetailedJson)}** có JSON chi tiết · **${fmtInt(totalStructuredFacts)}** có dữ liệu YHN 2025 (\`structuredFacts\`).`);
  lines.push('');

  // Overview table across all 15 systems
  lines.push('## Bảng Tổng quan 15 Hệ Cơ quan (P0 + Độ phủ Giáo trình + Thuật ngữ)');
  lines.push('');
  lines.push('| Hệ cơ quan | Mảnh 3D | Concepts | P0 Khuyết 1 bên | Lệch mảnh L/R | Lệch Tris >2× | Độ phủ cốt lõi (%) | Đạt / Một phần / Thiếu | Thuật ngữ Verified (%) | Pro-Inspect JSON |');
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: | ---: |');
  for (const sysId of SYSTEM_ORDER) {
    const pCount = parts.filter(p => p.system === sysId).length;
    const osCount = p0OneSided.filter(x => x.system === sysId).length;
    const mmCount = countMismatches.filter(x => x.system === sysId).length;
    const taCount = triAsymmetries.filter(x => x.system === sysId).length;
    const cur = curriculumBySystem[sysId];
    const term = terminologyBySystem[sysId];
    const vPct = term.totalConcepts ? ((term.verified / term.totalConcepts) * 100).toFixed(1) : '0.0';
    lines.push(
      `| **${SYSTEM_LABELS_VI[sysId]}** (\`${sysId}\`) | ${fmtInt(pCount)} | ${fmtInt(term.totalConcepts)} | ${osCount} | ${mmCount} | ${taCount} | **${cur.coveragePct.toFixed(1)}%** | ${cur.present} / ${cur.partial} / ${cur.missingCount} | ${term.verified} (${vPct}%) | ${term.detailedJson}/${term.totalConcepts} |`,
    );
  }
  lines.push('');

  // SECTION 1: Laterality
  lines.push('---');
  lines.push('');
  lines.push('## 1. Kiểm toán P0 — Sai Trái/Phải theo Tọa Độ 3D Thật (Laterality Geometry)');
  lines.push('');
  lines.push(`- Đã quét **${fmtInt(lateralityScanned)}** mảnh có nhãn \`left\` hoặc \`right\` (ngưỡng cảnh báo lệch tâm hình học: \`> 5.0 mm\` sang bên đối diện tính từ $X_{mid} = ${xMid.toFixed(6)}\\text{ m}$).`);
  lines.push(`- **P0 — Đảo bên trực tiếp (somatic, không vắt đường giữa):** **${p0SomaticFlips.length}** mảnh.`);
  lines.push(`- **P0 — Cặp Trái/Phải đảo thứ tự X (\`meanX(left) < meanX(right)\`):** **${p0PairSwaps.length}** cặp.`);
  lines.push('');
  if (p0SomaticFlips.length > 0) {
    lines.push('### 1A. Danh sách P0 Somatic Flip');
    lines.push('| Part ID | Concept | Hệ | Nhãn | Tên tiếng Anh | Tâm X (m) | Lệch (mm) |');
    lines.push('| :--- | :--- | :--- | :---: | :--- | ---: | ---: |');
    for (const f of p0SomaticFlips) {
      lines.push(`| \`${f.partId}\` | \`${f.conceptId}\` | \`${f.system}\` | ${f.labeledSide} | ${escCell(f.nameEn)} | ${f.centroidX} | ${f.offsetFromMidMm} |`);
    }
    lines.push('');
  }
  if (p0PairSwaps.length > 0) {
    lines.push('### 1B. Danh sách P0 Pair Swap');
    lines.push('| Hệ | Cấu trúc | Mean X Trái | Mean X Phải | Part IDs |');
    lines.push('| :--- | :--- | ---: | ---: | :--- |');
    for (const sw of p0PairSwaps) {
      lines.push(`| \`${sw.system}\` | ${escCell(sw.baseName)} | ${sw.leftMeanX} | ${sw.rightMeanX} | \`${[...sw.leftIds, ...sw.rightIds].join(', ')}\` |`);
    }
    lines.push('');
  }
  lines.push(`### 1C. Tạng lệch trục sinh lý & vắt đường giữa cần duyệt y khoa (${reviewVisceralAsymmetry.length + reviewMidlineCrossing.length} mục)`);
  lines.push('');
  lines.push('> Ghi chú y khoa: Tim nằm lệch trái (`+X`), gan nằm lệch phải (`-X`), một số nhánh mạch vành/cửa/vị mạc nối xuất phát từ bên này và vòng sang bên đối diện nên tâm hình học nằm lệch phía so với $X_{mid}$ cơ thể là **bình thường về mặt giải phẫu**; tuy nhiên các mục dưới đây vẫn được liệt kê để chuyên gia xác nhận lại nhãn.');
  lines.push('');
  lines.push('| Loại | Part ID | Hệ | Nhãn | Tên tiếng Anh | Tâm X (m) | Vắt qua $X_{mid}$ |');
  lines.push('| :--- | :--- | :--- | :---: | :--- | ---: | :---: |');
  for (const r of [...reviewMidlineCrossing, ...reviewVisceralAsymmetry].slice(0, 45)) {
    const tag = r.crossesMidline ? 'Vắt giữa' : 'Tạng lệch trục';
    lines.push(`| ${tag} | \`${r.partId}\` | \`${r.system}\` | ${r.labeledSide} | ${escCell(r.nameEn)} | ${r.centroidX} | ${r.crossesMidline ? 'Có' : 'Không'} |`);
  }
  if (reviewVisceralAsymmetry.length + reviewMidlineCrossing.length > 45) {
    lines.push(`| ... | *Xem đầy đủ ${reviewVisceralAsymmetry.length + reviewMidlineCrossing.length} mục trong \`data/audit/medical-upgrade-backlog.json\`* | | | | | |`);
  }
  lines.push('');

  lines.push(`### 1D. Kiểm tra Gán chéo hệ / nhóm mô (${systemMisclassifications.length} mảnh)`);
  lines.push('');
  lines.push('| Mức | Part ID | Hệ hiện tại | Nhóm chuẩn | Tên tiếng Anh | Ghi chú |');
  lines.push('| :---: | :--- | :--- | :--- | :--- | :--- |');
  for (const mc of systemMisclassifications) {
    lines.push(`| ${mc.severity} | \`${mc.partId}\` | \`${mc.currentSystem}\` | \`${mc.expectedSystem}\` | ${escCell(mc.nameEn)} | ${escCell(mc.reason)} |`);
  }
  lines.push('');

  // SECTION 2: Bilateral Symmetry
  lines.push('---');
  lines.push('');
  lines.push('## 2. Kiểm toán P0 — Khuyết Cặp Đối Xứng trên cả 15 Hệ');
  lines.push('');
  lines.push(`### 2A. Cấu trúc đối xứng bị thiếu 1 bên — P0 (${p0OneSided.length} cấu trúc)`);
  lines.push('');
  lines.push('| Hệ | Cấu trúc (EN) | Tên VI | Có bên | Thiếu bên | Số mảnh | Tam giác | Part IDs |');
  lines.push('| :--- | :--- | :--- | :---: | :---: | ---: | ---: | :--- |');
  for (const o of p0OneSided) {
    lines.push(`| \`${o.system}\` | ${escCell(o.sampleName)} | ${escCell(o.sampleVi || '—')} | ${o.presentSide === 'left' ? 'Trái' : 'Phải'} | **${o.missingSide === 'left' ? 'Trái' : 'Phải'}** | ${o.partCount} | ${fmtInt(o.totalTris)} | \`${o.partIds.join(', ')}\` |`);
  }
  lines.push('');

  lines.push(`### 2B. Cặp lệch số lượng mảnh con L/R (${countMismatches.length} cặp)`);
  lines.push('');
  lines.push('| Hệ | Cấu trúc | Số mảnh (T / P) | Tam giác (T / P) |');
  lines.push('| :--- | :--- | :---: | :---: |');
  for (const mm of countMismatches) {
    lines.push(`| \`${mm.system}\` | ${escCell(mm.sampleName)} | ${mm.leftCount} / ${mm.rightCount} | ${fmtInt(mm.leftTris)} / ${fmtInt(mm.rightTris)} |`);
  }
  lines.push('');

  lines.push(`### 2C. Cặp chênh lệch số tam giác > 2.0× (${triAsymmetries.length} cặp)`);
  lines.push('');
  lines.push('| Hệ | Cấu trúc | Mảnh (T / P) | Tam giác (T / P) | Tỷ lệ |');
  lines.push('| :--- | :--- | :---: | :---: | ---: |');
  for (const ta of triAsymmetries) {
    lines.push(`| \`${ta.system}\` | ${escCell(ta.sampleName)} | ${ta.leftCount} / ${ta.rightCount} | ${fmtInt(ta.leftTris)} / ${fmtInt(ta.rightTris)} | **${ta.ratio.toFixed(2)}×** |`);
  }
  lines.push('');
  lines.push(`*Ghi chú: Đã tách riêng **${normalAsymmetric.length}** cấu trúc bất đối xứng sinh lý bình thường (thùy giữa phổi phải, nhánh mạch vành, phân thùy/ống mật gan, v.v.) vào \`p0Symmetry.normalAsymmetricReview\` trong JSON backlog.*`);
  lines.push('');

  // SECTION 3: Core Curriculum Checklist
  lines.push('---');
  lines.push('');
  lines.push('## 3. Kiểm toán P1 — Độ phủ Giáo trình Cốt lõi theo từng Hệ (YHN 2025 / TA)');
  lines.push('');
  for (const sysId of SYSTEM_ORDER) {
    const cur = curriculumBySystem[sysId];
    lines.push(`### ${SYSTEM_LABELS_VI[sysId]} (\`${sysId}\`) — Độ phủ: **${cur.coveragePct.toFixed(1)}%** (${cur.present} đủ / ${cur.partial} một phần / ${cur.missingCount} thiếu trên tổng ${cur.total})`);
    if (cur.groups) {
      lines.push('');
      lines.push('| Nhóm cơ (YHN 2025) | Tổng | Đủ | Một phần | Thiếu |');
      lines.push('| :--- | ---: | ---: | ---: | ---: |');
      for (const g of cur.groups) {
        lines.push(`| ${g.group} | ${g.total} | ${g.present} | ${g.partial} | ${g.missing} |`);
      }
    }
    if (cur.missingItems.length > 0) {
      lines.push('');
      lines.push(`**Đang thiếu (${cur.missingItems.length}):** ` + cur.missingItems.map(m => `${m.nameVi} (*${m.nameEn}*)`).join('; ') + '.');
    } else {
      lines.push('');
      lines.push('**Đang thiếu:** Không có mục cốt lõi nào thiếu hoàn toàn.');
    }
    if (cur.partialItems.length > 0) {
      lines.push('');
      lines.push(`**Một phần / cần hoàn thiện (${cur.partialItems.length}):** ` + cur.partialItems.map(m => `${m.nameVi} (${m.reason})`).join('; ') + '.');
    }
    lines.push('');
  }

  // SECTION 4: Mesh Fidelity by 7 Anatomical Regions
  lines.push('---');
  lines.push('');
  lines.push('## 4. Kiểm toán P1/P2 — Chất lượng Hình học theo 7 Vùng Giải phẫu');
  lines.push('');
  lines.push('| Vùng giải phẫu | Số mảnh | Tổng tam giác | `< 300` tris | Flat `< 0.12` | Cả 2 lỗi | Tổng gắn cờ | Ví dụ mảnh thô nhất |');
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |');
  for (const r of regionStats) {
    const sample = r.worstParts.slice(0, 3).map(w => `${w.nameEn} (${w.tris}t, f=${w.flatness})`).join(', ');
    lines.push(`| **${r.labelVi}** | ${fmtInt(r.totalParts)} | ${fmtInt(r.totalTris)} | ${fmtInt(r.lt300Count)} (${r.lt300Pct}%) | ${fmtInt(r.flat12Count)} (${r.flat12Pct}%) | ${fmtInt(r.bothCount)} | **${fmtInt(r.flaggedCount)}** | ${escCell(sample)} |`);
  }
  lines.push('');

  // SECTION 5: Terminology Confidence & Pro-Inspect Coverage
  lines.push('---');
  lines.push('');
  lines.push('## 5. Kiểm toán Độ Tin Cậy Thuật Ngữ & Hồ sơ Pro-Inspect (`3,432` Concepts)');
  lines.push('');
  lines.push('| Hệ cơ quan | Concepts | `VERIFIED` | `PROV_SOURCED` | `PROV_TRANSLATED` | Có JSON Pro-Inspect | Có YHN 2025 Facts | Surface / Subpart / Textbook | Chưa có JSON |');
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |');
  for (const sysId of SYSTEM_ORDER) {
    const t = terminologyBySystem[sysId];
    const vPct = t.totalConcepts ? ((t.verified / t.totalConcepts) * 100).toFixed(1) : '0.0';
    lines.push(
      `| **${SYSTEM_LABELS_VI[sysId]}** (\`${sysId}\`) | ${fmtInt(t.totalConcepts)} | ${t.verified} (${vPct}%) | ${t.provisionalSourced} | ${t.provisionalTranslated} | ${t.detailedJson} | ${t.structuredFacts} | ${t.surfaceMapped} / ${t.subpartInteractive} / ${t.textbookStructured} | ${t.uncoveredProInspect} |`,
    );
  }
  lines.push(`| **Tổng cộng (15 hệ)** | **${fmtInt(totalConcepts)}** | **${fmtInt(totalVerified)} (${((totalVerified / totalConcepts) * 100).toFixed(1)}%)** | **${fmtInt(Object.values(terminologyBySystem).reduce((s, r) => s + r.provisionalSourced, 0))}** | **${fmtInt(Object.values(terminologyBySystem).reduce((s, r) => s + r.provisionalTranslated, 0))}** | **${fmtInt(totalDetailedJson)}** | **${fmtInt(totalStructuredFacts)}** | — | **${fmtInt(totalConcepts - totalDetailedJson)}** |`);
  lines.push('');

  fs.mkdirSync(path.dirname(OUT_MD_PATH), {recursive: true});
  fs.writeFileSync(OUT_MD_PATH, lines.join('\n'), 'utf8');

  console.log(`Generated ${path.relative(ROOT, OUT_MD_PATH)} (${lines.length} lines).`);
  console.log(`Generated ${path.relative(ROOT, OUT_JSON_PATH)} (${upgradeBacklog.length} prioritized backlog items).`);
  console.log(
    `Summary: xMid=${xMid.toFixed(6)}m | P0 somatic flips=${p0SomaticFlips.length} | P0 pair swaps=${p0PairSwaps.length} | P0 one-sided=${p0OneSided.length} | visceral review=${reviewVisceralAsymmetry.length} | midline review=${reviewMidlineCrossing.length} | count mismatch=${countMismatches.length} | tri asym >2x=${triAsymmetries.length} | misclass=${systemMisclassifications.length}`,
  );
}

main();
