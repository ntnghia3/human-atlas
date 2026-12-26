import type {Atlas, Part, View} from './anatomy';
import type {MessageKey} from './localization';

export const REGION_IDS = [
  'head-neck',
  'thorax',
  'abdomen-pelvis',
  'back-spine',
  'upper-limb',
  'lower-limb',
] as const;

export type RegionId = (typeof REGION_IDS)[number];

export interface AnatomicalRegionConfig {
  id: RegionId;
  labelKey: MessageKey;
  defaultView: View;
}

export const ANATOMICAL_REGIONS: readonly AnatomicalRegionConfig[] = [
  {id: 'head-neck', labelKey: 'regions.headNeck', defaultView: 'three-quarter'},
  {id: 'thorax', labelKey: 'regions.thorax', defaultView: 'three-quarter'},
  {id: 'abdomen-pelvis', labelKey: 'regions.abdomenPelvis', defaultView: 'three-quarter'},
  {id: 'back-spine', labelKey: 'regions.backSpine', defaultView: 'posterior'},
  {id: 'upper-limb', labelKey: 'regions.upperLimb', defaultView: 'three-quarter'},
  {id: 'lower-limb', labelKey: 'regions.lowerLimb', defaultView: 'three-quarter'},
];

const LOWER_LIMB_RE =
  /\b(femur|patella|tibia|fibula|talus|calcaneus|navicular|cuboid|cuneiform(?! cartilage)|metatarsal|tarsal(?! plate)|tibiotalar|tibiocalcaneal|tibionavicular|deltoid ligament|gluteus|gluteal|piriformis|gemellus|quadratus femoris|tensor fasciae latae|quadriceps|hamstring|sartorius|gracilis|pectineus|poplite|gastrocnemius|soleus|plantaris|achilles|calcaneal tendon|iliotibial|plantar|hallucis|saphenous|adductor (?:longus|brevis|magnus)|vastus|biceps femoris|semitendinosus|semimembranosus|perone|fibular|tibialis|rectus femoris|cruciate|meniscus|patellar|ankle|talofibular|calcaneofibular|sciatic|femoral|toenails?|foot)\b/;

const UPPER_LIMB_RE =
  /\b(humerus|radius|ulna|clavicle|scapula|carpal|metacarpal|scaphoid|lunate|pisiform|triquetral|trapezium|trapezoid|capitate|hamate|biceps brachii|triceps brachii|brachialis|brachioradialis|coracobrachialis|deltoid(?! ligament)|supraspinatus|infraspinatus|teres (?:major|minor)|subscapularis|pronator|supinator|flexor carpi|extensor carpi|pollicis|palmar|cephalic vein|basilic vein|axillary|brachial|radial|ulnar|median nerve|glenohumeral|coracoacromial|coracoclavicular|acromioclavicular|annular ligament|forearm|wrist|hand|fingernails?)\b/;

const HEAD_NECK_RE =
  /\b(cervical vertebra|atlas|axis|sternocleidomastoid|platysma|scalene|scalenus|hyoid|digastric|stylohyoid|mylohyoid|geniohyoid|sternohyoid|sternothyroid|thyrohyoid|omohyoid|longus colli|longus capitis|thyroid|parathyroid|cricoid|cuneiform cartilage|laryn|vocal|pharyn|carotid|jugular|subclavian|splenius|obliquus capitis|rectus capitis|skull|crani|frontal|parietal|temporal|occipital|sphenoid|ethmoid|maxilla|mandible|zygomatic|nasal|lacrimal|palatine|vomer|concha|eye|optic|oculomotor|trochlear|abducent|trigeminal|facial|vestibulocochlear|glossopharyngeal|vagus|accessory nerve|hypoglossal|cornea|sclera|iris|retina|lens|ear|auric|tympan|malleus|incus|stapes|cochlea|semicircular|vestibule|labyrinth|brain|cerebr|cerebell|gyrus|sulcus|pons|medulla oblongata|midbrain|thalamus|hypothalamus|hippocampus|amygdala|corpus callosum|cerebral ventricle|lateral ventricle|third ventricle|fourth ventricle|pituitary|pineal|masseter|temporalis|pterygoid|orbicularis|buccinator|tooth|incisor|canine|molar|premolar|tongue|palate|uvula|salivary|parotid|submandibular|sublingual|eyelid|tarsal plate|eyebrow|eyelash|hair of head|lip|cervical lymph nodes?)\b/;

const BACK_SPINE_RE =
  /\b(thoracic vertebra|lumbar vertebra|sacrum|coccyx|intervertebral dis[ck]|anterior longitudinal ligament|posterior longitudinal ligament|ligamentum flavum|supraspinous ligament|interspinous ligament|spinal cord|cauda equina|conus medullaris|erector spinae|iliocostalis|longissimus|spinalis|multifidus|rotator|semispinalis|interspinal|intertransvers|trapezius|rhomboid|levator scapulae|latissimus|serratus posterior)\b/;

const THORAX_RE =
  /\b(rib|costal|sternum|manubrium|xiphoid|heart|atrium|mitral|tricuspid|aortic valve|pulmonary valve|coronary|cardiac|pericardi|lung|bronch|pleura|thymus|pectoral|intercostal|serratus anterior|azygos|hemiazygos|diaphragm|esophag|thoracic aorta|ascending aorta|arch of aorta|superior vena cava|pulmonary|thoracic duct|mediastinal lymph nodes?)\b/;

const ABDOMEN_PELVIS_RE =
  /\b(liver|hepatic|portal|biliary|bile|gallbladder|cystic|stomach|gastric|duoden|jejun|ileum|colon|cecum|appendix|rectum|anal|pancrea|spleen|splenic|kidney|renal|ureter|bladder|urethra|prostate|testis|epididymis|deferent|seminal|bulbourethral|spermatic|penis|corpus cavernosum|corpus spongiosum|adrenal|perine|levator ani|iliac|obturator|hip bone|psoas|iliacus|abdomin|linea alba|inguinal|mesenteric|celiac|abdominal aorta|inferior vena cava|pubic hair)\b/;

export function isFullBodySurfacePart(part: Pick<Part, 'system' | 'bounds'>): boolean {
  return part.system === 'integumentary' && (part.bounds[1][1] - part.bounds[0][1]) > 1.0;
}

/**
 * Classifies an individual anatomical mesh into one of 6 standard anatomical
 * study regions using semantic rules consistent with `audit-medical-accuracy.mjs`
 * plus a calibrated 3D bounding-box centroid fallback.
 */
export function classifyPartRegion(part: Pick<Part, 'name' | 'system' | 'bounds'>): RegionId {
  const n = part.name.toLowerCase();
  const cx = (part.bounds[0][0] + part.bounds[1][0]) * 0.5;
  const cy = (part.bounds[0][1] + part.bounds[1][1]) * 0.5;
  const cz = (part.bounds[0][2] + part.bounds[1][2]) * 0.5;

  if (part.system === 'cardiac') return 'thorax';
  if (part.system === 'nervous' && /\bventricle\b/.test(n)) return 'head-neck';
  if (/\btrachea\b/.test(n)) return cy > 1.43 ? 'head-neck' : 'thorax';
  if (/\bdorsal metacarpal vein\b/.test(n) && cy < 0.25) return 'lower-limb';

  if (LOWER_LIMB_RE.test(n)) return 'lower-limb';
  if (UPPER_LIMB_RE.test(n)) return 'upper-limb';
  if (HEAD_NECK_RE.test(n)) return 'head-neck';
  if (BACK_SPINE_RE.test(n)) return 'back-spine';
  if (THORAX_RE.test(n)) return 'thorax';
  if (ABDOMEN_PELVIS_RE.test(n)) return 'abdomen-pelvis';

  // Spatial fallback calibrated to atlas.json bounds (Y: 0 -> 1.73m)
  if (cy >= 1.525) return 'head-neck';
  if (cy >= 1.435 && Math.abs(cx) < 0.13) return 'head-neck';
  if (cy >= 0.72 && Math.abs(cx) >= 0.16) return 'upper-limb';
  if (cy < 0.83) return 'lower-limb';
  if (cz < -0.025 && cy >= 0.90 && cy < 1.44 && Math.abs(cx) < 0.13) return 'back-spine';
  if (cy >= 1.18) return 'thorax';
  return 'abdomen-pelvis';
}

export interface AtlasRegionIndex {
  partRegionById: Map<string, RegionId>;
  partIdSetsByRegion: Record<RegionId, Set<string>>;
  countsByRegion: Record<RegionId, number>;
}

export function buildAtlasRegionIndex(atlas: Pick<Atlas, 'parts'>): AtlasRegionIndex {
  const partRegionById = new Map<string, RegionId>();
  const partIdSetsByRegion: Record<RegionId, Set<string>> = {
    'head-neck': new Set(),
    thorax: new Set(),
    'abdomen-pelvis': new Set(),
    'back-spine': new Set(),
    'upper-limb': new Set(),
    'lower-limb': new Set(),
  };

  for (const part of atlas.parts) {
    const region = classifyPartRegion(part);
    partRegionById.set(part.id, region);
    partIdSetsByRegion[region].add(part.id);
  }

  const countsByRegion: Record<RegionId, number> = {
    'head-neck': partIdSetsByRegion['head-neck'].size,
    thorax: partIdSetsByRegion.thorax.size,
    'abdomen-pelvis': partIdSetsByRegion['abdomen-pelvis'].size,
    'back-spine': partIdSetsByRegion['back-spine'].size,
    'upper-limb': partIdSetsByRegion['upper-limb'].size,
    'lower-limb': partIdSetsByRegion['lower-limb'].size,
  };

  return {partRegionById, partIdSetsByRegion, countsByRegion};
}
