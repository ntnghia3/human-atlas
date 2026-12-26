import type {Atlas, Concept, Part, SystemId} from '../anatomy';
import {
  resolveConceptLocalization,
  resolveConceptName,
  terminologySourceIdentifiers,
  TERMINOLOGY_OVERLAY,
  TERMINOLOGY_SOURCES,
} from '../terminology';
import {classifyInspectArchetype, detectSideFromName, resolvePrimarySystem} from './classify';
import type {
  DetailCategory,
  OrientationGuide,
  ProInspectConceptData,
  ProInspectDetailItem,
  ProInspectIndex,
  ProInspectIndexEntry,
} from './types';

let cachedIndexPromise: Promise<ProInspectIndex> | null = null;
const cachedConceptPromises = new Map<string, Promise<ProInspectConceptData | null>>();

export function loadProInspectIndex(): Promise<ProInspectIndex> {
  if (cachedIndexPromise) return cachedIndexPromise;
  cachedIndexPromise = fetch('/pro-inspect/index.json')
    .then(res => {
      if (!res.ok) throw new Error(`Failed to load pro-inspect index (${res.status})`);
      return res.json() as Promise<ProInspectIndex>;
    })
    .catch(err => {
      cachedIndexPromise = null;
      throw err;
    });
  return cachedIndexPromise;
}

export function loadProInspectConcept(conceptId: string): Promise<ProInspectConceptData | null> {
  const existing = cachedConceptPromises.get(conceptId);
  if (existing) return existing;
  const promise = fetch(`/pro-inspect/${encodeURIComponent(conceptId)}.json`)
    .then(res => {
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Failed to load pro-inspect concept ${conceptId} (${res.status})`);
      return res.json() as Promise<ProInspectConceptData>;
    })
    .catch(() => null);
  cachedConceptPromises.set(conceptId, promise);
  return promise;
}

function defaultOrientationGuide(
  side: 'left' | 'right' | 'midline' | 'bilateral',
  conceptNameEn: string,
  conceptNameVi: string,
): OrientationGuide {
  if (side === 'left') {
    return {
      side: 'left',
      summaryVi: `${conceptNameVi} nằm ở nửa TRÁI cơ thể (+X trong hệ tọa độ giải phẫu). Ở góc nhìn trước (Anterior), bên trái mô hình nằm ở phía phải màn hình.`,
      summaryEn: `${conceptNameEn} belongs to the anatomical LEFT side (+X). In the anterior view, the left side of the body appears on the right side of the screen.`,
    };
  }
  if (side === 'right') {
    return {
      side: 'right',
      summaryVi: `${conceptNameVi} nằm ở nửa PHẢI cơ thể (−X trong hệ tọa độ giải phẫu). Ở góc nhìn trước (Anterior), bên phải mô hình nằm ở phía trái màn hình.`,
      summaryEn: `${conceptNameEn} belongs to the anatomical RIGHT side (−X). In the anterior view, the right side of the body appears on the left side of the screen.`,
    };
  }
  if (side === 'bilateral') {
    return {
      side: 'bilateral',
      summaryVi: `Cấu trúc đối xứng hai bên Trái (+X) và Phải (−X). Dùng nút L/R trên thanh góc nhìn để kiểm tra định hướng.`,
      summaryEn: `Bilateral paired structure spanning both anatomical Left (+X) and Right (−X). Use the L/R camera indicator to orient views.`,
    };
  }
  return {
    side: 'midline',
    summaryVi: `Cấu trúc nằm vùng đường giữa hoặc lệch trục giải phẫu chuẩn. Mặt trước hướng +Z, phía đầu hướng +Y.`,
    summaryEn: `Midline or central anatomical reference structure. Anterior faces +Z and superior faces +Y.`,
  };
}

function buildAutoSubpartDetails(
  concept: Concept,
  conceptParts: readonly Part[],
  atlas: Atlas,
  relatedConceptIds: readonly string[],
): ProInspectDetailItem[] {
  const conceptsById = new Map(atlas.concepts.map(c => [c.id, c]));
  const primarySystem = resolvePrimarySystem(conceptParts, concept);

  return conceptParts.map((part, idx) => {
    const memberConcept = conceptsById.get(part.conceptId) ?? {
      id: part.conceptId,
      name: part.name,
      elements: [part.id],
    };
    const nameEn = memberConcept.name;
    const nameVi = resolveConceptName(memberConcept, 'vi', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES);
    const entry = TERMINOLOGY_OVERLAY[memberConcept.id];
    const ids = terminologySourceIdentifiers(entry, TERMINOLOGY_SOURCES);
    const loc = resolveConceptLocalization(memberConcept);
    const sourceId = loc && 'sourceIds' in loc && loc.sourceIds.length > 0
      ? loc.sourceIds.join(', ')
      : 'BodyParts3D · TA2 / Human Atlas Terminology';

    const cx = (part.bounds[0][0] + part.bounds[1][0]) * 0.5;
    const cy = (part.bounds[0][1] + part.bounds[1][1]) * 0.5;
    const cz = (part.bounds[0][2] + part.bounds[1][2]) * 0.5;
    const radialLen = Math.hypot(cx, cz);
    const pinNormal: [number, number, number] =
      radialLen > 1e-4
        ? [Number((cx / radialLen).toFixed(4)), 0.12, Number((cz / radialLen).toFixed(4))]
        : [0, 0.2, 0.98];

    const category: DetailCategory =
      primarySystem === 'arterial' || primarySystem === 'venous' || primarySystem === 'nervous' || primarySystem === 'lymphatic'
        ? 'branch'
        : /valve|ventricle|atrium|auricle/i.test(nameEn)
          ? 'chamber_valve'
          : 'subpart';

    return {
      id: `part:${part.id}`,
      regionCode: idx + 1,
      partId: part.id,
      placementStatus: 'subpart_mesh',
      ...(ids.ta2 ? {ta2Id: ids.ta2} : {}),
      fmaId: part.conceptId,
      nameVi,
      nameEn,
      ...(entry?.latin?.preferred ? {nameLatin: entry.latin.preferred} : {}),
      category,
      summaryVi: `Thành phần giải phẫu "${nameVi}" thuộc ${resolveConceptName(concept, 'vi', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES)} (${part.system}).`,
      summaryEn: `Anatomical component "${nameEn}" within ${concept.name} (${part.system}).`,
      pinLocalPos: [Number(cx.toFixed(5)), Number(cy.toFixed(5)), Number(cz.toFixed(5))],
      pinNormal,
      relatedConceptIds: [...relatedConceptIds],
      sourceRef: sourceId,
    };
  });
}

export function synthesizeConceptInspectData(
  concept: Concept,
  atlas: Atlas,
  indexEntry: ProInspectIndexEntry | undefined,
  curated: ProInspectConceptData | null,
  selectedPartId?: string | null,
): ProInspectConceptData {
  const partById = new Map(atlas.parts.map(p => [p.id, p]));
  const conceptParts = (
    selectedPartId && partById.has(selectedPartId)
      ? [partById.get(selectedPartId)!]
      : concept.elements.map(id => partById.get(id)).filter((p): p is Part => Boolean(p))
  );

  const system: SystemId = curated?.system ?? indexEntry?.system ?? resolvePrimarySystem(conceptParts, concept);
  const archetype =
    curated?.inspectArchetype ??
    indexEntry?.inspectArchetype ??
    classifyInspectArchetype(concept, conceptParts);
  const side = detectSideFromName(concept.name);
  const nameVi = resolveConceptName(concept, 'vi', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES);
  const related = indexEntry?.relatedConceptIds ?? [];

  if (curated) {
    if (conceptParts.length >= 2 && !curated.faceRegionRle) {
      // Merge curated anatomical highlights with automatic Tier B sub-parts (deduped by partId)
      const coveredPartIds = new Set(
        curated.details.map(d => d.partId).filter((id): id is string => Boolean(id)),
      );
      const autoSubparts = buildAutoSubpartDetails(concept, conceptParts, atlas, related).filter(
        d => !d.partId || !coveredPartIds.has(d.partId),
      );
      return {
        ...curated,
        coverageTier:
          curated.coverageTier ??
          (curated.faceRegionRle ? 'surface_mapped' : 'subpart_interactive'),
        ...(indexEntry?.highLodGlbUrl && !curated.highLodGlbUrl
          ? {highLodGlbUrl: indexEntry.highLodGlbUrl}
          : {}),
        ...(indexEntry?.bilateralPairId && !curated.bilateralPairId
          ? {bilateralPairId: indexEntry.bilateralPairId}
          : {}),
        ...(related.length && !curated.relatedConceptIds?.length
          ? {relatedConceptIds: related}
          : {}),
        orientationGuide:
          curated.orientationGuide ?? defaultOrientationGuide(side, concept.name, nameVi),
        details: [...curated.details, ...autoSubparts],
      };
    }

    return {
      ...curated,
      coverageTier:
        curated.coverageTier ??
        (curated.faceRegionRle
          ? 'surface_mapped'
          : curated.details.some(d => d.partId && d.placementStatus !== 'unplaced')
            ? 'subpart_interactive'
            : 'textbook_structured'),
      ...(indexEntry?.highLodGlbUrl && !curated.highLodGlbUrl
        ? {highLodGlbUrl: indexEntry.highLodGlbUrl}
        : {}),
      ...(indexEntry?.bilateralPairId && !curated.bilateralPairId
        ? {bilateralPairId: indexEntry.bilateralPairId}
        : {}),
      ...(related.length && !curated.relatedConceptIds?.length
        ? {relatedConceptIds: related}
        : {}),
      orientationGuide:
        curated.orientationGuide ?? defaultOrientationGuide(side, concept.name, nameVi),
    };
  }

  const details =
    conceptParts.length >= 2
      ? buildAutoSubpartDetails(concept, conceptParts, atlas, related)
      : [];

  return {
    schemaVersion: 1,
    conceptId: concept.id,
    ...(selectedPartId ? {partId: selectedPartId} : {}),
    system,
    inspectArchetype: archetype,
    coverageTier: details.length > 0 ? 'subpart_interactive' : 'textbook_structured',
    ...(indexEntry?.highLodGlbUrl ? {highLodGlbUrl: indexEntry.highLodGlbUrl} : {}),
    ...(indexEntry?.bilateralPairId ? {bilateralPairId: indexEntry.bilateralPairId} : {}),
    ...(related.length ? {relatedConceptIds: related} : {}),
    orientationGuide: defaultOrientationGuide(side, concept.name, nameVi),
    details,
  };
}
