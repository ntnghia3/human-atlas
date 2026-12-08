import type {Atlas, Concept, Part, SystemId} from '../anatomy.ts';
import type {
  InspectArchetype,
  ProInspectCoverageTier,
  ProInspectIndex,
  ProInspectIndexEntry,
} from './types.ts';

const VASCULAR_NEURAL_PATTERN =
  /\b(nerve|nerves|plexus|trunk|branch|branches|ramus|rami|ganglion|ganglia|root|roots|cord|cords|tract|tracts|bundle|fasciculus|pathway|fiber|fibers|filament|artery|arteries|vein|veins|vessel|vessels|duct|lymphatic)\b/i;

const SOLID_CNS_PATTERN =
  /\b(brain|cerebrum|cerebral hemisphere|cerebellum|brainstem|pons|medulla oblongata|midbrain|thalamus|hypothalamus|hippocampus|amygdala|basal ganglia|putamen|caudate|globus pallidus|corpus callosum|ventricle)\b/i;

const CONNECTIVE_ATTACHMENT_PATTERN =
  /\b(tendon|aponeurosis|ligament|fascia|tract|retinaculum|sheath)\b/i;

export function detectSideFromName(name: string): 'left' | 'right' | 'midline' | 'bilateral' {
  const hasLeft = /\bleft\b/i.test(name);
  const hasRight = /\bright\b/i.test(name);
  if (hasLeft && hasRight) return 'bilateral';
  if (hasLeft) return 'left';
  if (hasRight) return 'right';
  return 'midline';
}

export function normalizeBilateralKey(name: string): string | null {
  const side = detectSideFromName(name);
  if (side !== 'left' && side !== 'right') return null;
  return name
    .toLowerCase()
    .replace(/\b(left|right)\b/gi, '<SIDE>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolvePrimarySystem(
  conceptParts: readonly Part[],
  concept?: Pick<Concept, 'id' | 'name'>,
): SystemId {
  if (conceptParts.length === 0) return 'skeletal';
  const counts = new Map<SystemId, number>();
  for (const part of conceptParts) {
    counts.set(part.system, (counts.get(part.system) ?? 0) + 1);
  }
  if (concept && !VASCULAR_NEURAL_PATTERN.test(concept.name)) {
    const name = concept.name;
    if (
      (concept.id === 'FMA7088' ||
        /\b(?:heart|pericardium|myocardium|endocardium|epicardium)\b/i.test(name)) &&
      (counts.has('cardiac') || concept.id === 'FMA7088')
    ) {
      return 'cardiac';
    }
    if (
      /\b(?:lung|pulmopleural|bronchopulmonary|bronchus|trachea|larynx|respiratory\s+(?:system|tract))\b/i.test(
        name,
      ) &&
      (counts.has('respiratory') || /\bbronchopulmonary\b/i.test(name))
    ) {
      return 'respiratory';
    }
    if (
      /\b(?:liver|lobe\s+of\s+liver|stomach|esophagus|pancreas|alimentary|gastrointestinal)\b/i.test(
        name,
      ) &&
      counts.has('digestive')
    ) {
      return 'digestive';
    }
    if (/\bendocrine\s+system\b/i.test(name) && counts.has('endocrine')) {
      return 'endocrine';
    }
  }
  let best = conceptParts[0].system;
  let bestCount = -1;
  for (const part of conceptParts) {
    const count = counts.get(part.system) ?? 0;
    if (count > bestCount) {
      bestCount = count;
      best = part.system;
    }
  }
  return best;
}

export function classifyInspectArchetype(concept: Pick<Concept, 'id' | 'name' | 'elements'>, conceptParts: readonly Part[]): InspectArchetype {
  const primarySystem = resolvePrimarySystem(conceptParts, concept);

  if (primarySystem === 'arterial' || primarySystem === 'venous' || primarySystem === 'lymphatic') {
    return 'vascular_neural_tree';
  }
  if (primarySystem === 'nervous') {
    if (VASCULAR_NEURAL_PATTERN.test(concept.name) || !SOLID_CNS_PATTERN.test(concept.name)) {
      return 'vascular_neural_tree';
    }
    return conceptParts.length >= 2 ? 'multi_part_organ' : 'surface_regions';
  }

  if (primarySystem === 'muscular') {
    return 'muscle_attachment';
  }
  if (primarySystem === 'connective' && CONNECTIVE_ATTACHMENT_PATTERN.test(concept.name)) {
    return 'muscle_attachment';
  }

  if (conceptParts.length >= 2) {
    return 'multi_part_organ';
  }

  return 'surface_regions';
}

function conceptCenterX(conceptParts: readonly Part[]): number {
  if (conceptParts.length === 0) return 0;
  let sum = 0;
  for (const p of conceptParts) {
    sum += (p.bounds[0][0] + p.bounds[1][0]) * 0.5;
  }
  return sum / conceptParts.length;
}

export function detectBilateralPairs(atlas: Atlas): Map<string, string> {
  const partById = new Map(atlas.parts.map(p => [p.id, p]));
  const conceptById = new Map(atlas.concepts.map(c => [c.id, c]));
  const partsByConcept = new Map<string, Part[]>();
  for (const c of atlas.concepts) {
    partsByConcept.set(c.id, c.elements.map(id => partById.get(id)).filter((p): p is Part => Boolean(p)));
  }

  const buckets = new Map<string, {left: Concept[]; right: Concept[]}>();
  for (const c of atlas.concepts) {
    const side = detectSideFromName(c.name);
    if (side !== 'left' && side !== 'right') continue;
    const key = normalizeBilateralKey(c.name);
    if (!key) continue;
    const sys = resolvePrimarySystem(partsByConcept.get(c.id) ?? [], c);
    const bucketKey = `${sys}::${key}`;
    let entry = buckets.get(bucketKey);
    if (!entry) {
      entry = {left: [], right: []};
      buckets.set(bucketKey, entry);
    }
    entry[side].push(c);
  }

  const pairs = new Map<string, string>();
  for (const {left, right} of buckets.values()) {
    if (left.length !== 1 || right.length !== 1) continue;
    const lConcept = left[0];
    const rConcept = right[0];
    const lx = conceptCenterX(partsByConcept.get(lConcept.id) ?? []);
    const rx = conceptCenterX(partsByConcept.get(rConcept.id) ?? []);
    // Validate anatomical left (+X) vs right (-X) when sufficiently separated
    if (Math.abs(lx - rx) > 0.005 && lx <= rx) continue;
    pairs.set(lConcept.id, rConcept.id);
    pairs.set(rConcept.id, lConcept.id);
  }

  // Fallback for M-suffix mirrored part IDs (e.g. FJ1383M <-> FJ1383)
  for (const part of atlas.parts) {
    if (!part.id.endsWith('M')) continue;
    const mirrorPart = partById.get(part.id.slice(0, -1));
    if (!mirrorPart) continue;
    const cA = conceptById.get(part.conceptId);
    const cB = conceptById.get(mirrorPart.conceptId);
    if (!cA || !cB || cA.id === cB.id) continue;
    if (pairs.has(cA.id) || pairs.has(cB.id)) continue;
    if (cA.elements.length !== 1 || cB.elements.length !== 1) continue;
    if (part.system !== mirrorPart.system) continue;
    pairs.set(cA.id, cB.id);
    pairs.set(cB.id, cA.id);
  }

  return pairs;
}

function boxDistanceSq(aMin: readonly number[], aMax: readonly number[], bMin: readonly number[], bMax: readonly number[]): number {
  let d = 0;
  for (let axis = 0; axis < 3; axis++) {
    const gap = Math.max(0, aMin[axis] - bMax[axis], bMin[axis] - aMax[axis]);
    d += gap * gap;
  }
  return d;
}

export function computeRelatedConceptIds(
  atlas: Atlas,
  concept: Concept,
  conceptParts: readonly Part[],
  maxCount = 6,
): string[] {
  if (conceptParts.length === 0) return [];
  const primarySystem = resolvePrimarySystem(conceptParts, concept);

  const cMin = [Infinity, Infinity, Infinity];
  const cMax = [-Infinity, -Infinity, -Infinity];
  for (const p of conceptParts) {
    for (let k = 0; k < 3; k++) {
      cMin[k] = Math.min(cMin[k], p.bounds[0][k]);
      cMax[k] = Math.max(cMax[k], p.bounds[1][k]);
    }
  }

  const conceptSizeById = new Map(atlas.concepts.map(c => [c.id, c.elements.length]));
  const preferredSystems = new Set<SystemId>(
    primarySystem === 'muscular'
      ? ['skeletal', 'connective']
      : primarySystem === 'skeletal'
        ? ['muscular', 'connective']
        : primarySystem === 'connective'
          ? ['skeletal', 'muscular']
          : primarySystem === 'cardiac'
            ? ['arterial', 'venous', 'respiratory']
            : [primarySystem],
  );

  const candidates = new Map<string, number>();
  const maxDistSq = 0.015 * 0.015;
  for (const part of atlas.parts) {
    if (part.conceptId === concept.id) continue;
    if (part.system === 'integumentary') continue;
    const targetSize = conceptSizeById.get(part.conceptId) ?? 999;
    if (targetSize > 40) continue;

    const dSq = boxDistanceSq(cMin, cMax, part.bounds[0], part.bounds[1]);
    if (dSq > maxDistSq) continue;

    const systemWeight = preferredSystems.has(part.system) ? 0 : 0.0002;
    const score = dSq + systemWeight;
    const prev = candidates.get(part.conceptId);
    if (prev === undefined || score < prev) {
      candidates.set(part.conceptId, score);
    }
  }

  return [...candidates.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, maxCount)
    .map(([id]) => id);
}

export interface ProInspectIndexDetailMeta {
  system?: SystemId;
  inspectArchetype?: InspectArchetype;
  coverageTier: ProInspectCoverageTier;
  detailCount: number;
  placedDetailCount: number;
  hasStructuredFacts: boolean;
  relatedConceptIds?: string[];
}

export function buildProInspectIndex(
  atlas: Atlas,
  detailedConceptIds: ReadonlySet<string>,
  glbMap?: ReadonlyMap<string, string>,
  detailMetaMap?: ReadonlyMap<string, ProInspectIndexDetailMeta>,
): ProInspectIndex {
  const partById = new Map(atlas.parts.map(p => [p.id, p]));
  const bilateralPairs = detectBilateralPairs(atlas);

  const byArchetype: Record<InspectArchetype, number> = {
    surface_regions: 0,
    multi_part_organ: 0,
    muscle_attachment: 0,
    vascular_neural_tree: 0,
  };
  const bySystem: Record<SystemId, number> = {
    skeletal: 0,
    muscular: 0,
    cardiac: 0,
    sensory: 0,
    arterial: 0,
    venous: 0,
    nervous: 0,
    respiratory: 0,
    digestive: 0,
    urinary: 0,
    lymphatic: 0,
    endocrine: 0,
    reproductive: 0,
    integumentary: 0,
    connective: 0,
  };
  const byCoverageTier: Record<ProInspectCoverageTier, number> = {
    surface_mapped: 0,
    subpart_interactive: 0,
    textbook_structured: 0,
  };

  let tierBAutoCount = 0;
  let detailedJsonCount = 0;
  let structuredFactsCount = 0;
  const concepts: Record<string, ProInspectIndexEntry> = {};

  for (const concept of atlas.concepts) {
    const conceptParts = concept.elements
      .map(id => partById.get(id))
      .filter((p): p is Part => Boolean(p));
    const meta = detailMetaMap?.get(concept.id);
    const system = meta?.system ?? resolvePrimarySystem(conceptParts, concept);
    const inspectArchetype = meta?.inspectArchetype ?? classifyInspectArchetype(concept, conceptParts);
    const tierBAutoEnabled = conceptParts.length >= 2;
    const hasDetailedJson = detailedConceptIds.has(concept.id);
    const bilateralPairId = bilateralPairs.get(concept.id);
    const side = detectSideFromName(concept.name);
    const highLodGlbUrl = glbMap?.get(concept.id);
    const fallbackRelated = computeRelatedConceptIds(atlas, concept, conceptParts, 6);

    const relatedConceptIds = meta?.relatedConceptIds?.length
      ? [...new Set([...meta.relatedConceptIds, ...fallbackRelated])].slice(0, 6)
      : fallbackRelated;

    byArchetype[inspectArchetype]++;
    bySystem[system]++;
    if (tierBAutoEnabled) tierBAutoCount++;
    if (hasDetailedJson) detailedJsonCount++;
    if (meta) {
      byCoverageTier[meta.coverageTier]++;
      if (meta.hasStructuredFacts) structuredFactsCount++;
    }

    concepts[concept.id] = {
      conceptId: concept.id,
      system,
      inspectArchetype,
      ...(meta
        ? {
            coverageTier: meta.coverageTier,
            detailCount: meta.detailCount,
            placedDetailCount: meta.placedDetailCount,
            hasStructuredFacts: meta.hasStructuredFacts,
          }
        : {}),
      partCount: conceptParts.length,
      tierBAutoEnabled,
      hasDetailedJson,
      ...(highLodGlbUrl ? {highLodGlbUrl} : {}),
      ...(bilateralPairId ? {bilateralPairId} : {}),
      ...(side !== 'midline' ? {side} : {}),
      relatedConceptIds,
    };
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    totalConcepts: atlas.concepts.length,
    totalParts: atlas.parts.length,
    summary: {
      byArchetype,
      bySystem,
      ...(detailMetaMap ? {byCoverageTier, structuredFactsCount} : {}),
      tierBAutoCount,
      bilateralPairCount: Math.floor(bilateralPairs.size / 2),
      detailedJsonCount,
    },
    concepts,
  };
}
