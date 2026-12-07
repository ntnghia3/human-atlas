import {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeftRight,
  Brush,
  Camera,
  Copy,
  Download,
  Eraser,
  MapPin,
  Orbit,
  PaintBucket,
  Plus,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {SYSTEMS, type Atlas, type Concept, type Part, type SystemId} from '../anatomy';
import type {Language, MessageKey} from '../localization';
import {createSearchMatcher} from '../search-normalization';
import {
  LOCALIZATION_CATALOG,
  resolveConceptName,
  TERMINOLOGY_OVERLAY,
  TERMINOLOGY_SOURCES,
} from '../terminology';
import {decodeModelResponse} from '../model-download';
import {mirrorConceptData} from './mirror';
import {computeRegionCentroidAndNormal} from './pins';
import {decodeFaceRegionsRle, encodeFaceRegionsRle} from './rle';
import {REGION_PALETTE} from './tissue-materials';
import type {
  DetailCategory,
  DetailInspectEngineHandle,
  ProInspectConceptData,
  ProInspectDetailItem,
  ProInspectIndex,
  StudioPinCapture,
  StudioToolConfig,
  StudioToolMode,
} from './types';

interface Props {
  atlas: Atlas;
  inspectIndex: ProInspectIndex | null;
  concept: Concept;
  data: ProInspectConceptData;
  language: Language;
  t: (key: MessageKey, values?: Record<string, number | string>) => string;
  studioTool: StudioToolConfig;
  selectedDetailId: string | null;
  engineHandle: DetailInspectEngineHandle | null;
  lastPinCapture: StudioPinCapture | null;
  onChangeTool: (next: StudioToolConfig) => void;
  onUpdateData: (next: ProInspectConceptData) => void;
  onSelectDetail: (detailId: string | null, focusCamera?: boolean) => void;
  onSelectStructure: (conceptId: string, partId?: string | null) => void;
  onExit: () => void;
}

const CATEGORIES: DetailCategory[] = [
  'landmark',
  'surface',
  'border',
  'fossa_groove',
  'foramen_canal',
  'articular',
  'origin',
  'insertion',
  'subpart',
  'branch',
  'chamber_valve',
  'layer_zone',
];

async function loadPartRawGeometry(
  atlas: Atlas,
  part: Part,
): Promise<{positions: Float32Array; indices: Uint32Array | null} | null> {
  const chunk = atlas.chunks[part.chunk];
  if (!chunk) return null;
  const compressed = Boolean(chunk.gzip) && typeof DecompressionStream !== 'undefined';
  const res = await fetch(compressed ? chunk.gzip! : chunk.url);
  const buffer = await decodeModelResponse(res, chunk.bytes, compressed);
  return {
    positions: new Float32Array(buffer, part.positions, part.vertexCount * 3),
    indices: new Uint32Array(buffer, part.indices, part.indexCount),
  };
}

function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function LandmarkStudio({
  atlas,
  inspectIndex,
  concept,
  data,
  language,
  t,
  studioTool,
  selectedDetailId,
  engineHandle,
  lastPinCapture,
  onChangeTool,
  onUpdateData,
  onSelectDetail,
  onSelectStructure,
  onExit,
}: Props) {
  const [systemFilter, setSystemFilter] = useState<SystemId | 'all'>('all');
  const [structureQuery, setStructureQuery] = useState('');
  const [termQuery, setTermQuery] = useState('');
  const [checklistFilter, setChecklistFilter] = useState<'all' | 'unplaced' | 'placed'>('all');
  const [statusMessage, setStatusMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const partById = useMemo(() => new Map(atlas.parts.map(p => [p.id, p])), [atlas]);
  const conceptById = useMemo(() => new Map(atlas.concepts.map(c => [c.id, c])), [atlas]);

  const isDetailPlaced = (item: ProInspectDetailItem): boolean => {
    if (item.placementStatus === 'surface_mapped' || item.placementStatus === 'pin_placed' || item.placementStatus === 'subpart_mesh') {
      return true;
    }
    if (item.placementStatus === 'unplaced') return false;
    return Boolean(item.pinLocalPos || (item.partId && item.regionCode > 0));
  };

  const placedCount = useMemo(
    () => data.details.filter(isDetailPlaced).length,
    [data.details],
  );

  const visibleChecklistDetails = useMemo(() => {
    if (checklistFilter === 'unplaced') return data.details.filter(d => !isDetailPlaced(d));
    if (checklistFilter === 'placed') return data.details.filter(isDetailPlaced);
    return data.details;
  }, [checklistFilter, data.details]);

  const activeDetail = useMemo(
    () =>
      data.details.find(d => d.id === selectedDetailId) ??
      data.details.find(d => d.regionCode === studioTool.activeRegionCode && d.regionCode > 0) ??
      visibleChecklistDetails[0] ??
      data.details[0] ??
      null,
    [data.details, selectedDetailId, studioTool.activeRegionCode, visibleChecklistDetails],
  );

  // Apply pin capture when user clicks on 3D surface with Place Pin tool
  const lastAppliedPinRef = useRef<StudioPinCapture | null>(null);
  useEffect(() => {
    if (!lastPinCapture || lastPinCapture === lastAppliedPinRef.current) return;
    lastAppliedPinRef.current = lastPinCapture;
    if (!activeDetail) return;

    // Assign a regionCode > 0 if this unplaced HMU 2025 item didn't have one yet
    let assignedCode = activeDetail.regionCode;
    if (assignedCode <= 0) {
      const usedCodes = new Set(data.details.map(d => d.regionCode));
      assignedCode = 1;
      while (usedCodes.has(assignedCode)) assignedCode++;
    }

    const updatedDetails = data.details.map(item =>
      item.id === activeDetail.id
        ? {
            ...item,
            regionCode: assignedCode,
            placementStatus:
              item.placementStatus === 'surface_mapped'
                ? ('surface_mapped' as const)
                : ('pin_placed' as const),
            pinLocalPos: lastPinCapture.pinLocalPos,
            pinNormal: lastPinCapture.pinNormal,
            idealCameraOffset: lastPinCapture.idealCameraOffset,
            ...(lastPinCapture.partId && !item.partId ? {partId: lastPinCapture.partId} : {}),
          }
        : item,
    );
    onUpdateData({
      ...data,
      coverageTier: 'surface_mapped',
      details: updatedDetails,
    });
    if (assignedCode !== studioTool.activeRegionCode) {
      onChangeTool({...studioTool, activeRegionCode: assignedCode});
    }
    setStatusMessage(t('studio.pinStatusSet'));
  }, [activeDetail, data, lastPinCapture, onChangeTool, onUpdateData, studioTool, t]);

  const structureOptions = useMemo(() => {
    const matcher = createSearchMatcher(structureQuery);
    const results: {concept: Concept; label: string; system: SystemId}[] = [];
    for (const c of atlas.concepts) {
      const firstPart = partById.get(c.elements[0]);
      const sys = firstPart?.system ?? 'skeletal';
      if (systemFilter !== 'all' && sys !== systemFilter) continue;
      const vi = resolveConceptName(c, 'vi', TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES);
      if (
        !structureQuery.trim() ||
        matcher(c.name) ||
        matcher(vi) ||
        matcher(c.id)
      ) {
        results.push({
          concept: c,
          label: language === 'vi' ? `${vi} (${c.name})` : c.name,
          system: sys,
        });
      }
      if (results.length >= 60) break;
    }
    return results;
  }, [atlas.concepts, language, partById, structureQuery, systemFilter]);

  const terminologySuggestions = useMemo(() => {
    const q = termQuery.trim();
    if (!q) return [];
    const matcher = createSearchMatcher(q);
    const matches: {
      conceptId: string;
      english: string;
      vietnamese: string;
      source: string;
    }[] = [];
    for (const rec of Object.values(LOCALIZATION_CATALOG)) {
      if (matcher(rec.english) || matcher(rec.vietnamese) || matcher(rec.conceptId)) {
        const srcIds = 'sourceIds' in rec && rec.sourceIds.length > 0
          ? rec.sourceIds.join(', ')
          : 'Human Atlas Glossary';
        matches.push({
          conceptId: rec.conceptId,
          english: rec.english,
          vietnamese: rec.vietnamese,
          source: srcIds,
        });
        if (matches.length >= 12) break;
      }
    }
    return matches;
  }, [termQuery]);

  const patchActiveDetail = (patch: Partial<ProInspectDetailItem>) => {
    if (!activeDetail) return;
    onUpdateData({
      ...data,
      details: data.details.map(d => (d.id === activeDetail.id ? {...d, ...patch} : d)),
    });
  };

  const addRegion = () => {
    const usedCodes = new Set(data.details.map(d => d.regionCode));
    let nextCode = 1;
    while (usedCodes.has(nextCode)) nextCode++;
    const newItem: ProInspectDetailItem = {
      id: `region-${nextCode}-${Date.now().toString(36)}`,
      regionCode: nextCode,
      ...(data.partId ? {partId: data.partId} : {}),
      nameVi: `Vùng giải phẫu ${nextCode}`,
      nameEn: `Anatomical region ${nextCode}`,
      category: data.inspectArchetype === 'muscle_attachment' ? 'origin' : 'landmark',
      summaryVi: '',
      summaryEn: '',
      relatedConceptIds: [],
      sourceRef: 'HMU2025 · Studio',
    };
    onUpdateData({...data, details: [...data.details, newItem]});
    onSelectDetail(newItem.id, false);
    onChangeTool({...studioTool, activeRegionCode: nextCode});
  };

  const deleteActiveRegion = () => {
    if (!activeDetail) return;
    const removedCode = activeDetail.regionCode;
    const snap = engineHandle?.getExportSnapshot();
    let nextRle = data.faceRegionRle;
    if (snap && removedCode > 0) {
      const updated = new Uint16Array(snap.faceRegions);
      for (let i = 0; i < updated.length; i++) {
        if (updated[i] === removedCode) updated[i] = 0;
      }
      engineHandle?.applyFaceRegions(updated);
      nextRle = encodeFaceRegionsRle(updated);
    }
    const remaining = data.details.filter(d => d.id !== activeDetail.id);
    onUpdateData({...data, details: remaining, faceRegionRle: nextRle});
    onSelectDetail(remaining[0]?.id ?? null, false);
    if (remaining[0]) {
      onChangeTool({...studioTool, activeRegionCode: remaining[0].regionCode});
    }
  };

  const buildCurrentPayload = (): ProInspectConceptData => {
    const snap = engineHandle?.getExportSnapshot();
    if (!snap) return data;
    const paintedCodes = new Set<number>();
    for (let i = 0; i < snap.faceRegions.length; i++) {
      const code = snap.faceRegions[i];
      if (code > 0) paintedCodes.add(code);
    }

    const enrichedDetails: ProInspectDetailItem[] = data.details.map(d => {
      const hasPainted = d.regionCode > 0 && paintedCodes.has(d.regionCode);
      if (hasPainted) {
        const computed = !d.pinLocalPos
          ? computeRegionCentroidAndNormal(
              snap.positions,
              snap.indices,
              snap.faceRegions,
              d.regionCode,
            )
          : null;
        return {
          ...d,
          placementStatus: 'surface_mapped',
          ...(computed
            ? {pinLocalPos: computed.pinLocalPos, pinNormal: computed.pinNormal}
            : {}),
        };
      }
      if (d.pinLocalPos) {
        return {...d, placementStatus: d.placementStatus === 'subpart_mesh' ? 'subpart_mesh' : 'pin_placed'};
      }
      if (d.partId && d.placementStatus === 'subpart_mesh') {
        return d;
      }
      return {...d, placementStatus: 'unplaced'};
    });

    const hasAnyPainted = paintedCodes.size > 0;
    const hasAnyPinned = enrichedDetails.some(d => d.placementStatus === 'pin_placed');
    const coverageTier =
      hasAnyPainted || hasAnyPinned
        ? 'surface_mapped'
        : enrichedDetails.some(d => d.placementStatus === 'subpart_mesh')
          ? 'subpart_interactive'
          : 'textbook_structured';

    return {
      ...data,
      coverageTier,
      details: enrichedDetails,
      ...(hasAnyPainted
        ? {
            faceRegionRle: encodeFaceRegionsRle(snap.faceRegions),
            triangleCount: snap.triangleCount,
          }
        : {}),
    };
  };

  const handleExport = () => {
    const payload = buildCurrentPayload();
    downloadJsonFile(`${payload.conceptId}.json`, payload);
  };

  const handleCopyJson = async () => {
    const payload = buildCurrentPayload();
    try {
      await navigator.clipboard?.writeText(`${JSON.stringify(payload, null, 2)}\n`);
      setStatusMessage(t('studio.copiedJson'));
    } catch {
      downloadJsonFile(`${payload.conceptId}.json`, payload);
    }
  };

  const handleImportJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as ProInspectConceptData;
      if (parsed.faceRegionRle && engineHandle) {
        const snap = engineHandle.getExportSnapshot();
        const decoded = decodeFaceRegionsRle(parsed.faceRegionRle, snap?.triangleCount);
        engineHandle.applyFaceRegions(decoded);
      }
      onUpdateData(parsed);
      onSelectDetail(parsed.details[0]?.id ?? null, false);
    } catch {
      setStatusMessage('Invalid JSON');
    }
  };

  const handleMirrorContralateral = async () => {
    const targetId = data.bilateralPairId ?? inspectIndex?.concepts[concept.id]?.bilateralPairId;
    if (!targetId) {
      setStatusMessage(t('studio.mirrorUnavailable'));
      return;
    }
    const targetConcept = conceptById.get(targetId);
    const targetPart = targetConcept ? partById.get(targetConcept.elements[0]) : undefined;
    const snap = engineHandle?.getExportSnapshot();
    if (!targetConcept || !targetPart || !snap) {
      setStatusMessage(t('studio.mirrorUnavailable'));
      return;
    }

    const targetGeom = await loadPartRawGeometry(atlas, targetPart);
    if (!targetGeom) {
      setStatusMessage(t('studio.mirrorUnavailable'));
      return;
    }

    const currentPayload = buildCurrentPayload();
    const mirrored = mirrorConceptData(currentPayload, targetConcept.id, {
      targetPartId: targetPart.id,
      sourceGeometry: {positions: snap.positions, indices: snap.indices},
      targetGeometry: targetGeom,
      index: inspectIndex ?? undefined,
    });

    downloadJsonFile(`${mirrored.conceptId}.json`, mirrored);
    const targetLabel = resolveConceptName(
      targetConcept,
      language,
      TERMINOLOGY_OVERLAY,
      TERMINOLOGY_SOURCES,
    );
    setStatusMessage(
      t('studio.mirrorDone', {count: mirrored.details.length, target: targetLabel}),
    );
  };

  const handleCaptureCamera = () => {
    if (!activeDetail?.pinLocalPos || !engineHandle) return;
    const offset = engineHandle.getCurrentCameraOffsetForPoint(activeDetail.pinLocalPos);
    if (offset) {
      patchActiveDetail({idealCameraOffset: offset});
    }
  };

  const toolButtons: {mode: StudioToolMode; labelKey: MessageKey; icon: typeof Orbit}[] = [
    {mode: 'orbit', labelKey: 'studio.toolOrbit', icon: Orbit},
    {mode: 'paint', labelKey: 'studio.toolPaint', icon: Brush},
    {mode: 'erase', labelKey: 'studio.toolErase', icon: Eraser},
    {mode: 'flood', labelKey: 'studio.toolFlood', icon: PaintBucket},
    {mode: 'pin', labelKey: 'studio.toolPin', icon: MapPin},
  ];

  return (
    <aside className="landmark-studio-panel glass" aria-label={t('studio.title')}>
      <div className="studio-head">
        <h2>{t('studio.title')}</h2>
        <button
          type="button"
          onClick={onExit}
          aria-label={t('studio.exit')}
          title={t('studio.exit')}
          style={{padding: 6, borderRadius: 7}}
        >
          <X size={16} />
        </button>
      </div>

      <div className="studio-picker" style={{display: 'flex', flexDirection: 'column', gap: 5}}>
        <select
          aria-label={t('studio.selectStructure')}
          value={systemFilter}
          onChange={e => setSystemFilter(e.target.value as SystemId | 'all')}
        >
          <option value="all">{t('studio.systemFilterAll')}</option>
          {SYSTEMS.map(sys => (
            <option key={sys.id} value={sys.id}>
              {sys.name}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={structureQuery}
          onChange={e => setStructureQuery(e.target.value)}
          placeholder={t('studio.searchStructurePlaceholder')}
          aria-label={t('studio.searchStructurePlaceholder')}
        />
        <select
          aria-label={t('studio.selectStructure')}
          value={concept.id}
          onChange={e => onSelectStructure(e.target.value, null)}
        >
          {!structureOptions.some(o => o.concept.id === concept.id) && (
            <option value={concept.id}>
              {resolveConceptName(concept, language, TERMINOLOGY_OVERLAY, TERMINOLOGY_SOURCES)} (
              {concept.id})
            </option>
          )}
          {structureOptions.map(opt => (
            <option key={opt.concept.id} value={opt.concept.id}>
              {opt.label} [{opt.concept.id}]
            </option>
          ))}
        </select>
      </div>

      <div className="studio-tool-grid">
        {toolButtons.map(({mode, labelKey, icon: Icon}) => (
          <button
            key={mode}
            type="button"
            className={studioTool.mode === mode ? 'active' : ''}
            onClick={() => onChangeTool({...studioTool, mode})}
          >
            <Icon size={15} />
            <span>{t(labelKey)}</span>
          </button>
        ))}
      </div>

      <div className="studio-sliders">
        <label>
          <span>{t('studio.brushRadius')}</span>
          <strong>{Math.round(studioTool.brushRadius * 1000)} mm</strong>
        </label>
        <input
          type="range"
          min={3}
          max={60}
          step={1}
          value={Math.round(studioTool.brushRadius * 1000)}
          onChange={e =>
            onChangeTool({...studioTool, brushRadius: Number(e.target.value) / 1000})
          }
        />
        <label>
          <span>{t('studio.angleThreshold')}</span>
          <strong>{studioTool.angleThresholdDeg}°</strong>
        </label>
        <input
          type="range"
          min={5}
          max={90}
          step={1}
          value={studioTool.angleThresholdDeg}
          onChange={e =>
            onChangeTool({...studioTool, angleThresholdDeg: Number(e.target.value)})
          }
        />
        <button
          type="button"
          onClick={() => engineHandle?.undoStudioPaint()}
          style={{
            alignSelf: 'flex-start',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '4px 8px',
            borderRadius: 6,
            border: '1px solid #1825361c',
            background: '#fff',
          }}
        >
          <Undo2 size={13} />
          <span>{t('studio.undo')}</span>
        </button>
      </div>

      <div className="studio-section">
        <div className="studio-section-title">
          <span>
            {t('studio.regionsHeading')} ({data.details.length})
          </span>
          <div style={{display: 'flex', gap: 6}}>
            <button
              type="button"
              onClick={addRegion}
              style={{display: 'inline-flex', alignItems: 'center', gap: 3, color: '#263b48'}}
            >
              <Plus size={13} /> {t('studio.addRegion')}
            </button>
            {activeDetail && (
              <button
                type="button"
                onClick={deleteActiveRegion}
                aria-label={t('studio.deleteRegion')}
                title={t('studio.deleteRegion')}
                style={{color: '#a84740'}}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="studio-checklist-bar">
          <span style={{fontSize: 10, color: '#4d5d6b', fontWeight: 500}}>
            {t('studio.checklistProgress', {placed: placedCount, total: data.details.length})}
          </span>
          <div className="studio-filter-pills">
            {(['all', 'unplaced', 'placed'] as const).map(filterKey => (
              <button
                key={filterKey}
                type="button"
                className={checklistFilter === filterKey ? 'active' : ''}
                onClick={() => setChecklistFilter(filterKey)}
              >
                {t(
                  filterKey === 'all'
                    ? 'studio.filterAll'
                    : filterKey === 'unplaced'
                      ? 'studio.filterUnplaced'
                      : 'studio.filterPlaced',
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="studio-region-list">
          {visibleChecklistDetails.map(item => {
            const placed = isDetailPlaced(item);
            const swatch =
              item.regionCode > 0
                ? REGION_PALETTE[(item.regionCode - 1) % REGION_PALETTE.length]
                : '#9aa7b2';
            const isActive = activeDetail?.id === item.id;
            const statusKey =
              item.placementStatus === 'surface_mapped'
                ? 'studio.status.surface_mapped'
                : item.placementStatus === 'pin_placed'
                  ? 'studio.status.pin_placed'
                  : item.placementStatus === 'subpart_mesh'
                    ? 'studio.status.subpart_mesh'
                    : placed
                      ? 'studio.status.pin_placed'
                      : 'studio.status.unplaced';
            return (
              <button
                key={item.id}
                type="button"
                className={`studio-region-item ${isActive ? 'active' : ''}`}
                onClick={() => {
                  let targetCode = item.regionCode;
                  if (targetCode <= 0) {
                    const usedCodes = new Set(data.details.map(d => d.regionCode));
                    targetCode = 1;
                    while (usedCodes.has(targetCode)) targetCode++;
                    onUpdateData({
                      ...data,
                      details: data.details.map(d =>
                        d.id === item.id ? {...d, regionCode: targetCode} : d,
                      ),
                    });
                  }
                  onSelectDetail(item.id, false);
                  onChangeTool({...studioTool, activeRegionCode: targetCode});
                }}
              >
                <span className="studio-region-swatch" style={{background: swatch}} />
                <span style={{flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                  {item.regionCode > 0 ? `#${item.regionCode} · ` : ''}
                  {language === 'vi' ? item.nameVi : item.nameEn}
                </span>
                <span className={`studio-status-pill ${placed ? 'is-placed' : ''}`}>
                  {t(statusKey)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {activeDetail && (
        <div className="studio-section">
          <div className="studio-form">
            <label>
              <span>{t('studio.terminologySuggest')}</span>
              <input
                type="search"
                value={termQuery}
                onChange={e => setTermQuery(e.target.value)}
                placeholder={t('studio.terminologyPlaceholder')}
              />
            </label>
            {terminologySuggestions.length > 0 && (
              <div className="studio-region-list" style={{maxHeight: 100}}>
                {terminologySuggestions.map(item => (
                  <button
                    key={item.conceptId}
                    type="button"
                    className="studio-region-item"
                    onClick={() => {
                      patchActiveDetail({
                        nameVi: item.vietnamese,
                        nameEn: item.english,
                        fmaId: item.conceptId,
                        sourceRef: item.source,
                      });
                      setTermQuery('');
                    }}
                  >
                    <span>
                      {item.vietnamese} / {item.english}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <label>
              <span>{t('studio.fieldNameVi')}</span>
              <input
                value={activeDetail.nameVi}
                onChange={e => patchActiveDetail({nameVi: e.target.value})}
              />
            </label>
            <label>
              <span>{t('studio.fieldNameEn')}</span>
              <input
                value={activeDetail.nameEn}
                onChange={e => patchActiveDetail({nameEn: e.target.value})}
              />
            </label>
            <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6}}>
              <label>
                <span>{t('studio.fieldLatin')}</span>
                <input
                  value={activeDetail.nameLatin ?? ''}
                  onChange={e => patchActiveDetail({nameLatin: e.target.value || undefined})}
                />
              </label>
              <label>
                <span>{t('studio.fieldTa2')}</span>
                <input
                  value={activeDetail.ta2Id ?? ''}
                  onChange={e => patchActiveDetail({ta2Id: e.target.value || undefined})}
                />
              </label>
            </div>
            <label>
              <span>{t('studio.fieldCategory')}</span>
              <select
                value={activeDetail.category}
                onChange={e => patchActiveDetail({category: e.target.value as DetailCategory})}
              >
                {CATEGORIES.map(cat => (
                  <option key={cat} value={cat}>
                    {t(`proInspect.category.${cat}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t('studio.fieldSummaryVi')}</span>
              <textarea
                value={activeDetail.summaryVi}
                onChange={e => patchActiveDetail({summaryVi: e.target.value})}
              />
            </label>
            <label>
              <span>{t('studio.fieldSummaryEn')}</span>
              <textarea
                value={activeDetail.summaryEn}
                onChange={e => patchActiveDetail({summaryEn: e.target.value})}
              />
            </label>
            <label>
              <span>{t('studio.fieldPearlVi')}</span>
              <input
                value={activeDetail.clinicalPearlVi ?? ''}
                onChange={e =>
                  patchActiveDetail({clinicalPearlVi: e.target.value || undefined})
                }
              />
            </label>
            <label>
              <span>{t('studio.fieldSourceRef')}</span>
              <input
                value={activeDetail.sourceRef}
                onChange={e => patchActiveDetail({sourceRef: e.target.value})}
              />
            </label>

            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6}}>
              <span style={{fontSize: 10, color: '#5b6875'}}>
                {activeDetail.pinLocalPos
                  ? t('studio.pinStatusSet')
                  : t('studio.pinStatusUnset')}
              </span>
              {activeDetail.pinLocalPos && (
                <button
                  type="button"
                  onClick={handleCaptureCamera}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 10,
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid #263b482e',
                  }}
                >
                  <Camera size={12} /> {t('studio.captureCamera')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="studio-section">
        {statusMessage && <p className="studio-status-note">{statusMessage}</p>}
        <div className="studio-actions-row">
          <button type="button" onClick={handleMirrorContralateral}>
            <ArrowLeftRight size={14} /> {t('studio.mirrorBtn')}
          </button>
          <button type="button" className="primary" onClick={handleExport}>
            <Download size={14} /> {t('studio.exportJson')}
          </button>
          <button type="button" onClick={handleCopyJson}>
            <Copy size={14} /> {t('studio.copyJson')}
          </button>
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            <Upload size={14} /> {t('studio.importJson')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) void handleImportJson(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </aside>
  );
}
