import type {Atlas, Concept, Part, SystemId, View} from './anatomy.ts';
import type {MessageKey} from './localization.ts';
import {isFullBodySurfacePart} from './regions.ts';

export const HIGH_YIELD_DECK_IDS = [
  'cranial-nerves',
  'neck-dissection',
  'heart-coronaries',
  'brachial-upper-limb',
  'knee-ligaments',
  'skull-craniofacial',
  'abdomen-viscera',
  'carotid-spine',
] as const;

export type HighYieldDeckId = (typeof HIGH_YIELD_DECK_IDS)[number];

export interface HighYieldDeckConfig {
  id: HighYieldDeckId;
  titleKey: MessageKey;
  subtitleKey: MessageKey;
  defaultView: View;
  match: (concept: Concept, dominantSystem: SystemId) => boolean;
}

const UMBRELLA_RE =
  /\b(bone organ|muscle organ|long bone|short bone|flat bone|irregular bone|sesamoid bone|vascular tree|arterial tree|venous tree|neural tree|lymphatic tree|segment of |anastomosis|system|skeleton|subdivision of|set of|wall of|region of|cavity of|human body|organ component|cardinal body part|musculature|vasculature)\b/i;

const CONCRETE_MULTI_PART_ORGANS = new Set([
  'FMA7088', // heart
  'FMA7197', // liver
  'FMA50801', // brain
  'FMA7195', // lung
  'FMA7310', // left lung
  'FMA7309', // right lung
  'FMA7198', // pancreas
  'FMA7148', // stomach
  'FMA7196', // spleen
  'FMA7203', // kidney
  'FMA7204', // right kidney
  'FMA7205', // left kidney
  'FMA7394', // trachea
  'FMA9603', // thyroid gland
  'FMA7200', // gallbladder
  'FMA7202', // gallbladder
  'FMA15900', // urinary bladder
  'FMA13295', // diaphragm
  'FMA7131', // esophagus
]);

export const HIGH_YIELD_DECKS: readonly HighYieldDeckConfig[] = [
  {
    id: 'cranial-nerves',
    titleKey: 'highYield.cranialNerves.title',
    subtitleKey: 'highYield.cranialNerves.desc',
    defaultView: 'three-quarter',
    match: (concept, sys) =>
      sys === 'nervous'
      && /\b(olfactory|optic|oculomotor|trochlear|trigeminal|abducent|facial|vestibulocochlear|glossopharyngeal|vagus|accessory|hypoglossal)\b/i.test(concept.name)
      && !/\b(canal|foramen|nucleus|nuclei)\b/i.test(concept.name),
  },
  {
    id: 'neck-dissection',
    titleKey: 'highYield.neckDissection.title',
    subtitleKey: 'highYield.neckDissection.desc',
    defaultView: 'three-quarter',
    match: (concept, sys) =>
      ['muscular', 'arterial', 'venous', 'nervous', 'endocrine', 'respiratory'].includes(sys)
      && /\b(sternocleidomastoid|platysma|scalene|scalenus|digastric|stylohyoid|mylohyoid|geniohyoid|sternohyoid|sternothyroid|thyrohyoid|omohyoid|longus colli|longus capitis|thyroid|parathyroid|laryn|pharyn|carotid|internal jugular|external jugular|anterior jugular|subclavian|cervical plexus|phrenic|vagus|hypoglossal|recurrent laryngeal|brachiocephalic)\b/i.test(concept.name),
  },
  {
    id: 'heart-coronaries',
    titleKey: 'highYield.heartCoronaries.title',
    subtitleKey: 'highYield.heartCoronaries.desc',
    defaultView: 'anterior',
    match: (concept, sys) =>
      (sys === 'cardiac'
        || ((sys === 'arterial' || sys === 'venous')
          && /\b(coronary|cardiac|ascending aorta|arch of aorta|pulmonary trunk|pulmonary artery|pulmonary vein|superior vena cava)\b/i.test(concept.name)))
      && !/\b(vascular tree|arterial tree|venous tree|wall of)\b/i.test(concept.name),
  },
  {
    id: 'brachial-upper-limb',
    titleKey: 'highYield.brachialUpperLimb.title',
    subtitleKey: 'highYield.brachialUpperLimb.desc',
    defaultView: 'anterior',
    match: (concept, sys) =>
      (sys === 'nervous'
        && /\b(brachial plexus|musculocutaneous|axillary nerve|radial nerve|median nerve|ulnar nerve|pectoral nerve|suprascapular nerve|thoracodorsal|subscapular nerve|long thoracic|cutaneous nerve of (?:arm|forearm)|interosseous nerve|palmar digital nerve)\b/i.test(concept.name))
      || ((sys === 'arterial' || sys === 'muscular')
        && /\b(axillary artery|brachial artery|radial artery|ulnar artery|biceps brachii|triceps brachii|brachialis|coracobrachialis|deltoid(?! ligament)|supraspinatus|infraspinatus|subscapularis|teres (?:major|minor)|pronator|supinator|brachioradialis)\b/i.test(concept.name)),
  },
  {
    id: 'knee-ligaments',
    titleKey: 'highYield.kneeLigaments.title',
    subtitleKey: 'highYield.kneeLigaments.desc',
    defaultView: 'three-quarter',
    match: (concept, sys) =>
      ['skeletal', 'connective', 'muscular'].includes(sys)
      && /\b(patella|patellar|cruciate|meniscus|tibial collateral|fibular collateral|oblique popliteal|arcuate popliteal|transverse ligament of knee|popliteus|quadriceps|rectus femoris|vastus|biceps femoris|semitendinosus|semimembranosus|sartorius|gracilis|gastrocnemius|plantaris|femur|tibia|fibula)\b/i.test(concept.name)
      && !/\b(branch|artery|vein|nerve|zone of)\b/i.test(concept.name),
  },
  {
    id: 'skull-craniofacial',
    titleKey: 'highYield.skullCraniofacial.title',
    subtitleKey: 'highYield.skullCraniofacial.desc',
    defaultView: 'three-quarter',
    match: (concept, sys) =>
      (sys === 'skeletal'
        && /\b(frontal bone|parietal bone|temporal bone|occipital bone|sphenoid|ethmoid|maxilla|mandible|zygomatic bone|nasal bone|lacrimal bone|palatine bone|vomer|inferior nasal concha|hyoid bone)\b/i.test(concept.name))
      || (sys === 'muscular'
        && /\b(masseter|temporalis|medial pterygoid|lateral pterygoid|orbicularis oculi|orbicularis oris|buccinator|zygomaticus|frontalis|mentalis|nasalis|levator labii|depressor)\b/i.test(concept.name)),
  },
  {
    id: 'abdomen-viscera',
    titleKey: 'highYield.abdomenViscera.title',
    subtitleKey: 'highYield.abdomenViscera.desc',
    defaultView: 'anterior',
    match: (concept, sys) =>
      (sys === 'muscular'
        && /\b(rectus abdominis|external oblique|internal oblique|transversus abdominis|pyramidalis|quadratus lumborum)\b/i.test(concept.name))
      || (sys === 'connective' && /\b(linea alba|inguinal ligament|rectus sheath)\b/i.test(concept.name))
      || (['digestive', 'lymphatic', 'endocrine'].includes(sys)
        && /\b(liver|gallbladder|cystic duct|bile duct|stomach|duodenum|jejunum|ileum|cecum|appendix|ascending colon|transverse colon|descending colon|sigmoid colon|rectum|pancreas|spleen)\b/i.test(concept.name)),
  },
  {
    id: 'carotid-spine',
    titleKey: 'highYield.carotidSpine.title',
    subtitleKey: 'highYield.carotidSpine.desc',
    defaultView: 'three-quarter',
    match: (concept, sys) =>
      (sys === 'arterial'
        && /\b(common carotid|internal carotid|external carotid|vertebral artery|basilar artery|anterior cerebral|middle cerebral|posterior cerebral|superior thyroid|lingual artery|facial artery|occipital artery|maxillary artery|superficial temporal)\b/i.test(concept.name))
      || (['skeletal', 'connective', 'nervous'].includes(sys)
        && /\b(cervical vertebra|thoracic vertebra|lumbar vertebra|atlas|axis|sacrum|coccyx|intervertebral dis[ck]|spinal cord|cauda equina|anterior longitudinal ligament|posterior longitudinal ligament|ligamentum flavum)\b/i.test(concept.name)),
  },
];

export interface ResolvedHighYieldDeck {
  config: HighYieldDeckConfig;
  conceptIds: string[];
  partIds: string[];
  conceptCount: number;
  partCount: number;
}

function dominantSystemForParts(parts: readonly Part[]): SystemId {
  const counts = new Map<SystemId, number>();
  for (const part of parts) {
    counts.set(part.system, (counts.get(part.system) ?? 0) + 1);
  }
  let best: SystemId = parts[0].system;
  let bestCount = -1;
  for (const [sys, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      best = sys;
    }
  }
  return best;
}

export function buildHighYieldDeckIndex(atlas: Pick<Atlas, 'parts' | 'concepts'>): Record<HighYieldDeckId, ResolvedHighYieldDeck> {
  const partMap = new Map(atlas.parts.map(p => [p.id, p]));
  const leafConceptIds = new Set(atlas.parts.map(p => p.conceptId));

  const out = {} as Record<HighYieldDeckId, ResolvedHighYieldDeck>;
  for (const config of HIGH_YIELD_DECKS) {
    const conceptIds: string[] = [];
    const partIdSet = new Set<string>();

    for (const concept of atlas.concepts) {
      if (!concept.elements.length) continue;
      const isConcreteOrgan = CONCRETE_MULTI_PART_ORGANS.has(concept.id);
      if (!isConcreteOrgan && UMBRELLA_RE.test(concept.name)) continue;

      const resolvedParts: Part[] = [];
      let allPresent = true;
      let hasFullBodySkin = false;
      for (const pid of concept.elements) {
        const part = partMap.get(pid);
        if (!part) {
          allPresent = false;
          break;
        }
        if (isFullBodySurfacePart(part)) hasFullBodySkin = true;
        resolvedParts.push(part);
      }
      if (!allPresent || hasFullBodySkin || resolvedParts.length === 0) continue;

      const isLeaf = leafConceptIds.has(concept.id);
      const countOk = isConcreteOrgan
        ? resolvedParts.length <= 90
        : isLeaf
          ? resolvedParts.length <= 25
          : resolvedParts.length <= 12;
      if (!countOk) continue;

      const dominantSystem = dominantSystemForParts(resolvedParts);
      if (!config.match(concept, dominantSystem)) continue;

      conceptIds.push(concept.id);
      for (const pid of concept.elements) partIdSet.add(pid);
    }

    const partIds = [...partIdSet];
    out[config.id] = {
      config,
      conceptIds,
      partIds,
      conceptCount: conceptIds.length,
      partCount: partIds.length,
    };
  }

  return out;
}
