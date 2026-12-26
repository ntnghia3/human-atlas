import type {Atlas, Part, SystemId, View} from '../anatomy.ts';
import {buildHighYieldDeckIndex, type HighYieldDeckId} from '../high-yield-decks.ts';
import type {Language} from '../localization.ts';
import {buildAtlasRegionIndex, isFullBodySurfacePart, type AtlasRegionIndex, type RegionId} from '../regions.ts';
import type {SavedAnatomyEntry} from '../saved-anatomy.ts';
import {resolveConceptName, TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES} from '../terminology.ts';
import type {ProInspectConceptData, ProInspectIndex, StructuredFactField} from '../pro-inspect/types.ts';
import type {
  OspeCatalogItem,
  OspeConfig,
  OspeMistakeEntry,
  OspeMode,
  OspeOption,
  OspeQuestion,
  OspeTargetRef,
  OspeTheoryFactKey,
} from './types.ts';

export const OSPE_MISTAKES_STORAGE_KEY = 'human-atlas.ospe-mistakes';
const OSPE_MISTAKES_VERSION = 1;

export const OSPE_SYSTEM_ORDER: readonly SystemId[] = [
  'skeletal',
  'muscular',
  'connective',
  'nervous',
  'cardiac',
  'arterial',
  'venous',
  'respiratory',
  'digestive',
  'urinary',
  'sensory',
  'endocrine',
  'lymphatic',
  'reproductive',
  'integumentary',
];

export const DEFAULT_OSPE_CONFIG: OspeConfig = {
  sourceType: 'region',
  regionId: 'all',
  systemId: 'skeletal',
  deckId: 'heart-coronaries',
  mode: 'mcq',
  questionCount: 5,
  timerSeconds: 0,
};

export function createMulberry32(seed: number): () => number {
  let state = (Math.floor(seed) >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateRandomOspeSeed(): number {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return 100000 + (buf[0] % 99900000);
    }
  } catch {
    // Fall back to Math.random when crypto is unavailable.
  }
  return 100000 + Math.floor(Math.random() * 99900000);
}

export function resolveOspeOptionLabel(option: OspeOption, language: Language): string {
  return (language === 'vi' ? option.labelVi : option.labelEn) || option.label;
}

export function arePartsLoaded(
  partIds: readonly string[],
  partChunkById: ReadonlyMap<string, number>,
  loadedChunks: ReadonlySet<number>,
): boolean {
  if (!partIds.length) return true;
  for (const pid of partIds) {
    const chunk = partChunkById.get(pid);
    if (chunk !== undefined && !loadedChunks.has(chunk)) return false;
  }
  return true;
}

export function stepOspeTimer(remaining: number | null): {next: number | null; timedOut: boolean} {
  if (remaining === null) return {next: null, timedOut: false};
  if (remaining <= 0) return {next: 0, timedOut: true};
  return {next: Math.max(0, remaining - 1), timedOut: false};
}

export const THEORY_FACT_PRIORITY: readonly OspeTheoryFactKey[] = [
  'innervation',
  'action',
  'origin',
  'insertion',
  'bloodSupply',
  'functionSummary',
  'relations',
  'originOrRoot',
  'territory',
  'location',
];

const UMBRELLA_CONCEPT_RE =
  /\b(bone organ|muscle organ|long bone|short bone|flat bone|irregular bone|sesamoid bone|vascular tree|segment of |anastomosis|system|skeleton|subdivision of|set of|wall of|region of|cavity of|human body|organ component|tissue|cardinal body part|trunk|limb|body proper|musculature|vasculature|venous tree|arterial tree|neural tree|nerve plexus|lymphatic tree)\b/i;

const RAW_CODE_RE = /\b(?:ZA_|ZB_|FMA\d+)|\b(?:undefined|NaN)\b/;

const POSTERIOR_NAME_RE =
  /\b(trapezius|latissimus|rhomboid|levator scapulae|erector spinae|iliocostalis|longissimus|spinalis|multifidus|rotator|semispinalis|splenius|infraspinatus|teres (?:major|minor)|gluteus|gluteal|hamstring|biceps femoris|semitendinosus|semimembranosus|gastrocnemius|soleus|achilles|calcaneal tendon|poplite|triceps brachii|olecranon|scapula|occipital|sacrum|coccyx|spinous process|thoracic vertebra|lumbar vertebra|spinal cord|cauda equina|sciatic|suboccipital|quadratus lumborum)\b/i;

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
  'FMA13889', // pituitary gland
  'FMA7200', // gallbladder
  'FMA15900', // urinary bladder
  'FMA13295', // diaphragm
  'FMA7131', // esophagus
]);

const OCR_HEADING_STUB_RE =
  /(?:kích thước,\s*hình thể và liên quan|cấp máu,\s*dẫn lưu bạch huyết và chi phối thần kinh|dẫn lưu tĩnh mạch,\s*bạch huyết và thần kinh|^vi\s*tr[íi]\b|^v[ịi]\s*tr[íi],\s*h[ìi]nh\s*th[ểe]|^h[ìi]nh\s*th[ểe]\s*ngo[àa]i$|^h[ìi]nh\s*th[ểe]\s*trong$|^đại\s*cương$|^cấu\s*tạo$|^giải\s*phẫu$|^nguyên\s*ủy\s*của\s+[^.,;:]{0,48}$|^tận\s*cùng\s*của\s+[^.,;:]{0,48}$)/i;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function browserStorage(): StorageLike | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function ospeTargetKey(target: OspeTargetRef): string {
  return `${target.conceptId}\u0000${target.partId ?? ''}`;
}

export function normalizeOptionLabel(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function detectConceptSide(nameEn: string): 'left' | 'right' | 'midline' {
  const n = nameEn.toLowerCase();
  const hasLeft = /\bleft\b/.test(n);
  const hasRight = /\bright\b/.test(n);
  if (hasLeft && !hasRight) return 'left';
  if (hasRight && !hasLeft) return 'right';
  return 'midline';
}

export function stripSideTokens(nameEn: string): string {
  return nameEn
    .toLowerCase()
    .replace(/\b(?:left|right)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isOspeMistakeValid(value: unknown): value is OspeMistakeEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.conceptId === 'string'
    && (entry.partId === undefined || typeof entry.partId === 'string')
    && typeof entry.wrongCount === 'number'
    && Number.isFinite(entry.wrongCount)
    && entry.wrongCount > 0
    && typeof entry.lastMissedAt === 'number'
    && Number.isFinite(entry.lastMissedAt);
}

export function validateOspeMistakes(value: unknown, atlas: Atlas): OspeMistakeEntry[] {
  if (!Array.isArray(value)) return [];
  const concepts = new Map(atlas.concepts.map(c => [c.id, c]));
  const parts = new Map(atlas.parts.map(p => [p.id, p]));
  const out: OspeMistakeEntry[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!isOspeMistakeValid(raw)) continue;
    const concept = concepts.get(raw.conceptId);
    if (!concept || concept.elements.length === 0) continue;
    if (!concept.elements.every(id => parts.has(id))) continue;
    if (raw.partId !== undefined) {
      const part = parts.get(raw.partId);
      if (!part || part.conceptId !== concept.id) continue;
    }
    const key = ospeTargetKey(raw);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      conceptId: raw.conceptId,
      ...(raw.partId !== undefined ? {partId: raw.partId} : {}),
      wrongCount: Math.max(1, Math.round(raw.wrongCount)),
      lastMissedAt: raw.lastMissedAt,
    });
  }
  return out;
}

export function readOspeMistakes(
  atlas: Atlas,
  storage: StorageLike | undefined = browserStorage(),
): OspeMistakeEntry[] {
  try {
    const raw = storage?.getItem(OSPE_MISTAKES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
    const record = parsed as Record<string, unknown>;
    if (record.version !== OSPE_MISTAKES_VERSION) return [];
    return validateOspeMistakes(record.entries, atlas);
  } catch {
    return [];
  }
}

export function writeOspeMistakes(
  entries: readonly OspeMistakeEntry[],
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(
      OSPE_MISTAKES_STORAGE_KEY,
      JSON.stringify({version: OSPE_MISTAKES_VERSION, entries}),
    );
    return true;
  } catch {
    return false;
  }
}

export function recordOspeMistake(
  entries: readonly OspeMistakeEntry[],
  target: OspeTargetRef,
  now = Date.now(),
): OspeMistakeEntry[] {
  const key = ospeTargetKey(target);
  const idx = entries.findIndex(e => ospeTargetKey(e) === key);
  if (idx >= 0) {
    const next = [...entries];
    next[idx] = {
      ...next[idx],
      wrongCount: next[idx].wrongCount + 1,
      lastMissedAt: now,
    };
    return next;
  }
  return [
    ...entries,
    {
      conceptId: target.conceptId,
      ...(target.partId !== undefined ? {partId: target.partId} : {}),
      wrongCount: 1,
      lastMissedAt: now,
    },
  ];
}

export function clearOspeMistake(
  entries: readonly OspeMistakeEntry[],
  target: OspeTargetRef,
): OspeMistakeEntry[] {
  const key = ospeTargetKey(target);
  const filtered = entries.filter(e => ospeTargetKey(e) !== key);
  return filtered.length === entries.length ? [...entries] : filtered;
}

function computePartsMetrics(parts: readonly Part[]): {
  centroid: [number, number, number];
  maxDim: number;
  dominantSystem: SystemId;
  hasFullBodySkin: boolean;
} {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const sysCounts = new Map<SystemId, number>();
  let hasFullBodySkin = false;

  for (const p of parts) {
    minX = Math.min(minX, p.bounds[0][0]);
    minY = Math.min(minY, p.bounds[0][1]);
    minZ = Math.min(minZ, p.bounds[0][2]);
    maxX = Math.max(maxX, p.bounds[1][0]);
    maxY = Math.max(maxY, p.bounds[1][1]);
    maxZ = Math.max(maxZ, p.bounds[1][2]);
    sysCounts.set(p.system, (sysCounts.get(p.system) ?? 0) + 1);
    if (isFullBodySurfacePart(p)) hasFullBodySkin = true;
  }

  let dominantSystem: SystemId = parts[0].system;
  let bestCount = -1;
  for (const [sys, count] of sysCounts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      dominantSystem = sys;
    }
  }

  return {
    centroid: [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5],
    maxDim: Math.max(maxX - minX, maxY - minY, maxZ - minZ),
    dominantSystem,
    hasFullBodySkin,
  };
}

function dominantRegionForParts(parts: readonly Part[], regionIndex: AtlasRegionIndex): RegionId {
  const counts = new Map<RegionId, number>();
  for (const p of parts) {
    const r = regionIndex.partRegionById.get(p.id);
    if (!r) continue;
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  let best: RegionId = 'thorax';
  let bestCount = -1;
  for (const [r, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      best = r;
    }
  }
  return best;
}

function choosePreferredView(nameEn: string, region: RegionId, centroid: [number, number, number]): View {
  if (region === 'back-spine') return 'posterior';
  if (POSTERIOR_NAME_RE.test(nameEn)) return 'posterior';
  if (centroid[2] < -0.045) return 'posterior';
  return 'three-quarter';
}

function hasCleanLabel(nameVi: string, nameEn: string): boolean {
  const vi = nameVi.trim();
  const en = nameEn.trim();
  if (!vi || !en) return false;
  if (RAW_CODE_RE.test(vi) || RAW_CODE_RE.test(en)) return false;
  return true;
}

export function buildOspeCatalog(
  atlas: Atlas,
  regionIndex?: AtlasRegionIndex | null,
  inspectIndex?: ProInspectIndex | null,
): OspeCatalogItem[] {
  const regIdx = regionIndex ?? buildAtlasRegionIndex(atlas);
  const partMap = new Map(atlas.parts.map(p => [p.id, p]));
  const leafConceptIds = new Set(atlas.parts.map(p => p.conceptId));
  const items: OspeCatalogItem[] = [];

  for (const concept of atlas.concepts) {
    if (!concept.elements.length) continue;
    const parts: Part[] = [];
    let allPresent = true;
    for (const pid of concept.elements) {
      const part = partMap.get(pid);
      if (!part) {
        allPresent = false;
        break;
      }
      parts.push(part);
    }
    if (!allPresent || parts.length === 0) continue;

    const metrics = computePartsMetrics(parts);
    const region = dominantRegionForParts(parts, regIdx);
    const nameEn = concept.name.trim();
    const nameVi = resolveConceptName(concept, 'vi', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES).trim();
    const isLeaf = leafConceptIds.has(concept.id);
    const isConcreteOrgan = CONCRETE_MULTI_PART_ORGANS.has(concept.id);
    const isUmbrella = !isConcreteOrgan && UMBRELLA_CONCEPT_RE.test(nameEn);
    const countOk = isConcreteOrgan ? parts.length <= 90 : (isLeaf ? parts.length <= 25 : parts.length <= 12);
    const hasClean = hasCleanLabel(nameVi, nameEn);
    const side = detectConceptSide(nameEn);

    items.push({
      key: ospeTargetKey({conceptId: concept.id}),
      conceptId: concept.id,
      partIds: concept.elements,
      system: metrics.dominantSystem,
      region,
      nameEn,
      nameVi,
      centroid: metrics.centroid,
      maxDim: metrics.maxDim,
      preferredView: choosePreferredView(nameEn, region, metrics.centroid),
      side,
      baseNameNormalized: stripSideTokens(nameEn),
      bilateralPairId: inspectIndex?.concepts[concept.id]?.bilateralPairId,
      isLeaf,
      isFullBodySkin: metrics.hasFullBodySkin,
      spotterEligible:
        hasClean
        && metrics.maxDim >= 0.002
        && !metrics.hasFullBodySkin
        && !isUmbrella
        && countOk
        && (isLeaf || isConcreteOrgan || parts.length === 1),
    });
  }

  return items;
}

export function resolveTargetCatalogItem(
  target: OspeTargetRef,
  atlas: Atlas,
  catalogByConceptId: ReadonlyMap<string, OspeCatalogItem>,
  regionIndex: AtlasRegionIndex,
  inspectIndex?: ProInspectIndex | null,
): OspeCatalogItem | null {
  if (!target.partId) {
    return catalogByConceptId.get(target.conceptId) ?? null;
  }
  const part = atlas.parts.find(p => p.id === target.partId);
  const concept = atlas.concepts.find(c => c.id === target.conceptId);
  if (!part || !concept) return null;
  const partConcept = atlas.concepts.find(c => c.id === part.conceptId) ?? {id: part.conceptId, name: part.name, elements: [part.id]};
  const metrics = computePartsMetrics([part]);
  const region = regionIndex.partRegionById.get(part.id) ?? 'thorax';
  const nameEn = partConcept.name.trim();
  const nameVi = resolveConceptName(partConcept, 'vi', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES).trim();
  return {
    key: ospeTargetKey(target),
    conceptId: target.conceptId,
    partId: target.partId,
    partIds: [part.id],
    system: part.system,
    region,
    nameEn,
    nameVi,
    centroid: metrics.centroid,
    maxDim: metrics.maxDim,
    preferredView: choosePreferredView(nameEn, region, metrics.centroid),
    side: detectConceptSide(nameEn),
    baseNameNormalized: stripSideTokens(nameEn),
    bilateralPairId: inspectIndex?.concepts[partConcept.id]?.bilateralPairId,
    isLeaf: true,
    isFullBodySkin: metrics.hasFullBodySkin,
    spotterEligible: !metrics.hasFullBodySkin && hasCleanLabel(nameVi, nameEn),
  };
}

function labelForItem(item: OspeCatalogItem, language: Language): string {
  return language === 'vi' ? item.nameVi : item.nameEn;
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function centroidDistance(a: OspeCatalogItem, b: OspeCatalogItem): number {
  return Math.hypot(
    a.centroid[0] - b.centroid[0],
    a.centroid[1] - b.centroid[1],
    a.centroid[2] - b.centroid[2],
  );
}

/**
 * Selects 3 unique spatial distractors for `target` and returns a shuffled array
 * of 4 options (1 correct + 3 distractors).
 * Priority:
 *  1) Bilateral Left/Right counterpart when available
 *  2) Nearest structures in 3D space belonging to the same anatomical system
 *  3) Nearest structures in the same region, then the whole eligible catalog
 */
export function selectSpatialDistractors(
  target: OspeCatalogItem,
  catalog: readonly OspeCatalogItem[],
  language: Language,
  count = 3,
  rng: () => number = Math.random,
): OspeOption[] {
  const allowIntegumentary = target.system === 'integumentary';
  const targetDisplay = labelForItem(target, language);
  const usedDisplay = new Set<string>([normalizeOptionLabel(targetDisplay)]);
  const usedVi = new Set<string>([normalizeOptionLabel(target.nameVi)]);
  const usedEn = new Set<string>([normalizeOptionLabel(target.nameEn)]);
  const chosen: OspeCatalogItem[] = [];

  const tryAdd = (candidate: OspeCatalogItem): boolean => {
    if (candidate.conceptId === target.conceptId && candidate.partId === target.partId) return false;
    if (!allowIntegumentary && candidate.system === 'integumentary') return false;
    if (candidate.isFullBodySkin) return false;
    const disp = labelForItem(candidate, language);
    if (!hasCleanLabel(candidate.nameVi, candidate.nameEn)) return false;
    const nDisp = normalizeOptionLabel(disp);
    const nVi = normalizeOptionLabel(candidate.nameVi);
    const nEn = normalizeOptionLabel(candidate.nameEn);
    if (!nDisp || usedDisplay.has(nDisp) || usedVi.has(nVi) || usedEn.has(nEn)) return false;
    usedDisplay.add(nDisp);
    usedVi.add(nVi);
    usedEn.add(nEn);
    chosen.push(candidate);
    return true;
  };

  // Pool of eligible distractors
  const pool = catalog.filter(
    item =>
      item.spotterEligible
      || (allowIntegumentary && item.system === 'integumentary' && !item.isFullBodySkin && hasCleanLabel(item.nameVi, item.nameEn)),
  );

  // 1) Bilateral pair counterpart
  if (chosen.length < count && (target.bilateralPairId || target.side !== 'midline')) {
    const pair = pool.find(item => {
      if (target.bilateralPairId && item.conceptId === target.bilateralPairId) return true;
      return (
        target.side !== 'midline'
        && item.side !== 'midline'
        && item.side !== target.side
        && item.system === target.system
        && item.baseNameNormalized === target.baseNameNormalized
      );
    });
    if (pair) tryAdd(pair);
  }

  // 2) Same system sorted by 3D distance
  if (chosen.length < count) {
    const sameSystem = pool
      .filter(item => item.system === target.system)
      .map(item => ({item, dist: centroidDistance(target, item)}))
      .sort((a, b) => a.dist - b.dist || a.item.key.localeCompare(b.item.key));
    for (const {item} of sameSystem) {
      if (tryAdd(item) && chosen.length >= count) break;
    }
  }

  // 3) Same region fallback
  if (chosen.length < count) {
    const sameRegion = pool
      .filter(item => item.region === target.region)
      .map(item => ({item, dist: centroidDistance(target, item)}))
      .sort((a, b) => a.dist - b.dist || a.item.key.localeCompare(b.item.key));
    for (const {item} of sameRegion) {
      if (tryAdd(item) && chosen.length >= count) break;
    }
  }

  // 4) Whole catalog fallback
  if (chosen.length < count) {
    const rest = pool
      .map(item => ({item, dist: centroidDistance(target, item)}))
      .sort((a, b) => a.dist - b.dist || a.item.key.localeCompare(b.item.key));
    for (const {item} of rest) {
      if (tryAdd(item) && chosen.length >= count) break;
    }
  }

  const options: OspeOption[] = [
    {
      id: `opt:${target.key}`,
      label: targetDisplay,
      labelEn: target.nameEn,
      labelVi: target.nameVi,
      isCorrect: true,
      conceptId: target.conceptId,
    },
    ...chosen.map(item => ({
      id: `opt:${item.key}`,
      label: labelForItem(item, language),
      labelEn: item.nameEn,
      labelVi: item.nameVi,
      isCorrect: false,
      conceptId: item.conceptId,
    })),
  ];

  return shuffleInPlace(options, rng);
}

export function getSourceCandidatePool(
  config: Pick<OspeConfig, 'sourceType' | 'regionId' | 'systemId'> & {deckId?: HighYieldDeckId},
  catalog: readonly OspeCatalogItem[],
  atlas: Atlas,
  regionIndex: AtlasRegionIndex,
  savedStructures: readonly SavedAnatomyEntry[],
  mistakes: readonly OspeMistakeEntry[],
  inspectIndex?: ProInspectIndex | null,
  customTargets?: readonly OspeTargetRef[] | null,
): OspeCatalogItem[] {
  const catalogByConceptId = new Map(catalog.map(item => [item.conceptId, item]));

  if (customTargets && customTargets.length > 0) {
    const seen = new Set<string>();
    const out: OspeCatalogItem[] = [];
    for (const t of customTargets) {
      const item = resolveTargetCatalogItem(t, atlas, catalogByConceptId, regionIndex, inspectIndex);
      if (!item || seen.has(item.key)) continue;
      seen.add(item.key);
      out.push(item);
    }
    return out;
  }

  if (config.sourceType === 'deck') {
    const deckId = config.deckId ?? 'heart-coronaries';
    const deck = buildHighYieldDeckIndex(atlas)[deckId];
    if (!deck) return [];
    const seen = new Set<string>();
    const out: OspeCatalogItem[] = [];
    for (const conceptId of deck.conceptIds) {
      const item = resolveTargetCatalogItem({conceptId}, atlas, catalogByConceptId, regionIndex, inspectIndex);
      if (!item || item.isFullBodySkin || !hasCleanLabel(item.nameVi, item.nameEn) || seen.has(item.key)) continue;
      seen.add(item.key);
      out.push(item);
    }
    return out;
  }

  if (config.sourceType === 'saved') {
    const seen = new Set<string>();
    const out: OspeCatalogItem[] = [];
    for (const entry of savedStructures) {
      const item = resolveTargetCatalogItem(entry, atlas, catalogByConceptId, regionIndex, inspectIndex);
      if (!item || seen.has(item.key)) continue;
      seen.add(item.key);
      out.push(item);
    }
    return out;
  }

  if (config.sourceType === 'mistakes') {
    const seen = new Set<string>();
    const out: OspeCatalogItem[] = [];
    for (const entry of mistakes) {
      const item = resolveTargetCatalogItem(entry, atlas, catalogByConceptId, regionIndex, inspectIndex);
      if (!item || seen.has(item.key)) continue;
      seen.add(item.key);
      out.push(item);
    }
    return out;
  }

  if (config.sourceType === 'system') {
    const allowInteg = config.systemId === 'integumentary';
    return catalog.filter(item => {
      if (item.system !== config.systemId) return false;
      if (allowInteg) return !item.isFullBodySkin && hasCleanLabel(item.nameVi, item.nameEn) && item.maxDim >= 0.002;
      return item.spotterEligible;
    });
  }

  // region (or whole body)
  return catalog.filter(item => {
    if (!item.spotterEligible) return false;
    if (config.regionId === 'all') return true;
    return item.region === config.regionId;
  });
}

export function countEligibleStructures(
  config: Pick<OspeConfig, 'sourceType' | 'regionId' | 'systemId' | 'mode'> & {deckId?: HighYieldDeckId},
  catalog: readonly OspeCatalogItem[],
  atlas: Atlas,
  regionIndex: AtlasRegionIndex,
  savedStructures: readonly SavedAnatomyEntry[],
  mistakes: readonly OspeMistakeEntry[],
  inspectIndex?: ProInspectIndex | null,
): number {
  const pool = getSourceCandidatePool(config, catalog, atlas, regionIndex, savedStructures, mistakes, inspectIndex);
  if (config.mode !== 'theory') return pool.length;
  if (!inspectIndex) return 0;
  return pool.filter(item => Boolean(inspectIndex.concepts[item.conceptId]?.hasStructuredFacts)).length;
}

export function generateSpotterQuestions(params: {
  config: OspeConfig;
  catalog: readonly OspeCatalogItem[];
  atlas: Atlas;
  regionIndex: AtlasRegionIndex;
  language: Language;
  savedStructures: readonly SavedAnatomyEntry[];
  mistakes: readonly OspeMistakeEntry[];
  inspectIndex?: ProInspectIndex | null;
  customTargets?: readonly OspeTargetRef[] | null;
  seed?: number;
  rng?: () => number;
}): OspeQuestion[] {
  const rng = params.rng ?? createMulberry32(params.seed ?? generateRandomOspeSeed());
  const pool = getSourceCandidatePool(
    params.config,
    params.catalog,
    params.atlas,
    params.regionIndex,
    params.savedStructures,
    params.mistakes,
    params.inspectIndex,
    params.customTargets,
  );
  if (pool.length === 0) return [];

  const shuffled = shuffleInPlace([...pool], rng);
  const targetCount = Math.min(params.config.questionCount, shuffled.length);
  const questions: OspeQuestion[] = [];
  const distractorMode: OspeMode = params.config.mode === 'recall' ? 'recall' : 'mcq';

  for (const item of shuffled) {
    if (questions.length >= targetCount) break;
    let options: OspeOption[] | undefined;
    if (distractorMode === 'mcq') {
      options = selectSpatialDistractors(item, params.catalog, params.language, 3, rng);
      if (options.length < 4) continue;
    }
    questions.push({
      id: `q:${distractorMode}:${item.key}:${questions.length}`,
      mode: distractorMode,
      conceptId: item.conceptId,
      ...(item.partId ? {partId: item.partId} : {}),
      partIds: item.partIds,
      system: item.system,
      region: item.region,
      preferredView: item.preferredView,
      correctNameEn: item.nameEn,
      correctNameVi: item.nameVi,
      ...(options ? {options} : {}),
    });
  }

  return questions;
}

/**
 * Cleans and condenses a raw textbook structuredFact string for use as a concise MCQ choice.
 * Returns null if the string is empty, contains raw codes, or is only a heading stub.
 */
export function cleanStructuredFactText(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/\s+/g, ' ').replace(/^[\s\-•·:;]+|[\s,;]+$/g, '').trim();
  if (cleaned.length < 12) return null;
  if (RAW_CODE_RE.test(cleaned)) return null;
  if (OCR_HEADING_STUB_RE.test(cleaned)) return null;

  // Prefer first complete sentence if concise enough
  const firstSentenceMatch = cleaned.match(/^(.{18,145}?[.!?])(?:\s|$)/);
  if (firstSentenceMatch) return firstSentenceMatch[1].trim();

  if (cleaned.length <= 145) return cleaned;

  const cut = cleaned.slice(0, 140);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > 60 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, '');
  return `${trimmed}…`;
}

function factPrefixKey(text: string): string {
  return normalizeOptionLabel(text).slice(0, 36);
}

function extractFactText(field: StructuredFactField | undefined, language: Language): string | null {
  if (!field) return null;
  const raw = language === 'vi' ? field.vi : field.en;
  return cleanStructuredFactText(raw);
}

export async function generateTheoryQuestions(params: {
  config: OspeConfig;
  catalog: readonly OspeCatalogItem[];
  atlas: Atlas;
  regionIndex: AtlasRegionIndex;
  language: Language;
  savedStructures: readonly SavedAnatomyEntry[];
  mistakes: readonly OspeMistakeEntry[];
  inspectIndex: ProInspectIndex;
  fetchConcept?: (conceptId: string) => Promise<ProInspectConceptData | null>;
  seed?: number;
  rng?: () => number;
}): Promise<OspeQuestion[]> {
  const rng = params.rng ?? createMulberry32(params.seed ?? generateRandomOspeSeed());
  const fetchConcept = params.fetchConcept ?? (async (conceptId: string) => {
    try {
      const res = await fetch(`/pro-inspect/${encodeURIComponent(conceptId)}.json`);
      if (!res.ok) return null;
      return (await res.json()) as ProInspectConceptData;
    } catch {
      return null;
    }
  });
  const rawPool = getSourceCandidatePool(
    params.config,
    params.catalog,
    params.atlas,
    params.regionIndex,
    params.savedStructures,
    params.mistakes,
    params.inspectIndex,
  );
  const factPool = rawPool.filter(item => Boolean(params.inspectIndex.concepts[item.conceptId]?.hasStructuredFacts));
  if (factPool.length === 0) return [];

  const shuffledTargets = shuffleInPlace([...factPool], rng);
  const targetSample = shuffledTargets.slice(0, Math.min(params.config.questionCount * 2 + 8, shuffledTargets.length));
  const targetSystems = new Set(targetSample.map(i => i.system));

  // Build distractor donor pool from the same systems (plus general fallback)
  const targetIds = new Set(targetSample.map(i => i.conceptId));
  const donorCandidates = shuffleInPlace(
    Object.values(params.inspectIndex.concepts)
      .filter(c => c.hasStructuredFacts && !targetIds.has(c.conceptId))
      .sort((a, b) => a.conceptId.localeCompare(b.conceptId)),
    rng,
  );
  const sameSysDonors = donorCandidates.filter(c => targetSystems.has(c.system)).slice(0, 28);
  const extraDonors = sameSysDonors.length < 20
    ? donorCandidates.filter(c => !targetSystems.has(c.system)).slice(0, 20 - sameSysDonors.length)
    : [];

  const idsToFetch = [
    ...new Set([
      ...targetSample.map(i => i.conceptId),
      ...sameSysDonors.map(c => c.conceptId),
      ...extraDonors.map(c => c.conceptId),
    ]),
  ];

  const fetchedEntries = await Promise.all(
    idsToFetch.map(async id => ({id, data: await fetchConcept(id)})),
  );
  const loadedMap = new Map<string, ProInspectConceptData>();
  for (const {id, data} of fetchedEntries) {
    if (data?.structuredFacts) loadedMap.set(id, data);
  }

  // Index cleaned bilingual facts by key -> list of {conceptId, system, text, textVi, textEn, norm, prefix}
  const factBank = new Map<OspeTheoryFactKey, {conceptId: string; system: SystemId; text: string; textVi: string; textEn: string; norm: string; prefix: string}[]>();
  for (const key of THEORY_FACT_PRIORITY) factBank.set(key, []);
  for (const [conceptId, data] of loadedMap.entries()) {
    const facts = data.structuredFacts;
    if (!facts) continue;
    for (const key of THEORY_FACT_PRIORITY) {
      const cleanedVi = extractFactText(facts[key], 'vi');
      const cleanedEn = extractFactText(facts[key], 'en');
      const cleaned = params.language === 'vi' ? cleanedVi : cleanedEn;
      if (!cleaned) continue;
      factBank.get(key)!.push({
        conceptId,
        system: data.system,
        text: cleaned,
        textVi: cleanedVi ?? cleaned,
        textEn: cleanedEn ?? cleaned,
        norm: normalizeOptionLabel(cleaned),
        prefix: factPrefixKey(cleaned),
      });
    }
  }

  const questions: OspeQuestion[] = [];
  for (const item of targetSample) {
    if (questions.length >= params.config.questionCount) break;
    const data = loadedMap.get(item.conceptId);
    const facts = data?.structuredFacts;
    if (!facts) continue;

    // Pick a fact key that has at least 3 distinct distractors available
    const candidateKeys = shuffleInPlace([...THEORY_FACT_PRIORITY], rng);
    let pickedKey: OspeTheoryFactKey | null = null;
    let pickedCorrectText: string | null = null;
    let pickedCorrectVi: string | null = null;
    let pickedCorrectEn: string | null = null;
    let pickedDistractors: {conceptId: string; text: string; textVi: string; textEn: string}[] = [];

    for (const key of candidateKeys) {
      const correctVi = extractFactText(facts[key], 'vi');
      const correctEn = extractFactText(facts[key], 'en');
      const correctText = params.language === 'vi' ? correctVi : correctEn;
      if (!correctText) continue;
      const bank = factBank.get(key) ?? [];
      const usedNorm = new Set<string>([normalizeOptionLabel(correctText)]);
      const usedPrefix = new Set<string>([factPrefixKey(correctText)]);
      const distractors: {conceptId: string; text: string; textVi: string; textEn: string}[] = [];

      const sameSys = shuffleInPlace(bank.filter(b => b.conceptId !== item.conceptId && b.system === item.system), rng);
      const otherSys = shuffleInPlace(bank.filter(b => b.conceptId !== item.conceptId && b.system !== item.system), rng);

      for (const entry of [...sameSys, ...otherSys]) {
        if (usedNorm.has(entry.norm) || usedPrefix.has(entry.prefix)) continue;
        usedNorm.add(entry.norm);
        usedPrefix.add(entry.prefix);
        distractors.push({conceptId: entry.conceptId, text: entry.text, textVi: entry.textVi, textEn: entry.textEn});
        if (distractors.length >= 3) break;
      }

      if (distractors.length === 3) {
        pickedKey = key;
        pickedCorrectText = correctText;
        pickedCorrectVi = correctVi ?? correctText;
        pickedCorrectEn = correctEn ?? correctText;
        pickedDistractors = distractors;
        break;
      }
    }

    if (!pickedKey || !pickedCorrectText || pickedDistractors.length < 3) continue;

    const options = shuffleInPlace<OspeOption>(
      [
        {
          id: `topt:${item.key}:${pickedKey}:ok`,
          label: pickedCorrectText,
          labelVi: pickedCorrectVi ?? pickedCorrectText,
          labelEn: pickedCorrectEn ?? pickedCorrectText,
          isCorrect: true,
          conceptId: item.conceptId,
        },
        ...pickedDistractors.map((d, idx) => ({
          id: `topt:${item.key}:${pickedKey}:${idx}:${d.conceptId}`,
          label: d.text,
          labelVi: d.textVi,
          labelEn: d.textEn,
          isCorrect: false,
          conceptId: d.conceptId,
        })),
      ],
      rng,
    );

    questions.push({
      id: `q:theory:${item.key}:${pickedKey}:${questions.length}`,
      mode: 'theory',
      conceptId: item.conceptId,
      ...(item.partId ? {partId: item.partId} : {}),
      partIds: item.partIds,
      system: item.system,
      region: item.region,
      preferredView: item.preferredView,
      correctNameEn: item.nameEn,
      correctNameVi: item.nameVi,
      options,
      theoryFactKey: pickedKey,
      theoryAnswerText: pickedCorrectText,
      theoryAnswerTextVi: pickedCorrectVi ?? pickedCorrectText,
      theoryAnswerTextEn: pickedCorrectEn ?? pickedCorrectText,
    });
  }

  return questions;
}

export async function generateOspeQuestions(params: {
  config: OspeConfig;
  catalog: readonly OspeCatalogItem[];
  atlas: Atlas;
  regionIndex: AtlasRegionIndex;
  language: Language;
  savedStructures: readonly SavedAnatomyEntry[];
  mistakes: readonly OspeMistakeEntry[];
  inspectIndex?: ProInspectIndex | null;
  customTargets?: readonly OspeTargetRef[] | null;
  fetchConcept?: (conceptId: string) => Promise<ProInspectConceptData | null>;
  seed?: number;
}): Promise<{seed: number; questions: OspeQuestion[]}> {
  const seed = params.seed ?? generateRandomOspeSeed();
  if (params.config.mode === 'theory' && !params.customTargets && params.inspectIndex) {
    const questions = await generateTheoryQuestions({
      ...params,
      inspectIndex: params.inspectIndex,
      seed,
    });
    return {seed, questions};
  }
  const questions = generateSpotterQuestions({
    ...params,
    seed,
  });
  return {seed, questions};
}
