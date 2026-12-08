import type {SystemId} from '../anatomy.ts';

export type InspectArchetype =
  | 'surface_regions'
  | 'multi_part_organ'
  | 'muscle_attachment'
  | 'vascular_neural_tree';

export type DetailCategory =
  | 'landmark'
  | 'surface'
  | 'border'
  | 'fossa_groove'
  | 'foramen_canal'
  | 'articular'
  | 'origin'
  | 'insertion'
  | 'subpart'
  | 'branch'
  | 'chamber_valve'
  | 'layer_zone';

export type ProInspectCoverageTier =
  | 'surface_mapped'
  | 'subpart_interactive'
  | 'textbook_structured';

export type DetailPlacementStatus =
  | 'surface_mapped'
  | 'subpart_mesh'
  | 'pin_placed'
  | 'unplaced';

export interface StructuredFactField {
  vi: string;
  en?: string;
  sourcePage?: number;
}

export interface ProInspectStructuredFacts {
  origin?: StructuredFactField;
  insertion?: StructuredFactField;
  innervation?: StructuredFactField;
  action?: StructuredFactField;
  bloodSupply?: StructuredFactField;
  originOrRoot?: StructuredFactField;
  course?: StructuredFactField;
  branches?: StructuredFactField;
  territory?: StructuredFactField;
  location?: StructuredFactField;
  morphology?: StructuredFactField;
  relations?: StructuredFactField;
  functionSummary?: StructuredFactField;
}

export interface Hmu2025Ref {
  chapter: string;
  sectionHeading: string;
  pages: number[];
}

export interface OrientationGuide {
  side?: 'left' | 'right' | 'midline' | 'bilateral';
  summaryVi: string;
  summaryEn: string;
  landmarksVi?: string[];
  landmarksEn?: string[];
}

export interface ProInspectDetailItem {
  id: string;
  regionCode: number;
  partId?: string;
  placementStatus?: DetailPlacementStatus;
  ta2Id?: string;
  fmaId?: string;
  nameVi: string;
  nameEn: string;
  nameLatin?: string;
  category: DetailCategory;
  summaryVi: string;
  summaryEn: string;
  pinLocalPos?: [number, number, number];
  pinNormal?: [number, number, number];
  idealCameraOffset?: [number, number, number];
  relatedConceptIds: string[];
  clinicalPearlVi?: string;
  clinicalPearlEn?: string;
  sourceRef: string;
}

export interface ProInspectConceptData {
  schemaVersion: 1;
  conceptId: string;
  partId?: string;
  system: SystemId;
  inspectArchetype: InspectArchetype;
  coverageTier?: ProInspectCoverageTier;
  highLodGlbUrl?: string;
  bilateralPairId?: string;
  orientationGuide?: OrientationGuide;
  structuredFacts?: ProInspectStructuredFacts;
  hmu2025Ref?: Hmu2025Ref;
  relatedConceptIds?: string[];
  details: ProInspectDetailItem[];
  faceRegionRle?: number[];
  partFaceRegionRle?: Record<string, number[]>;
  triangleCount?: number;
}

export interface ProInspectIndexEntry {
  conceptId: string;
  system: SystemId;
  inspectArchetype: InspectArchetype;
  coverageTier?: ProInspectCoverageTier;
  detailCount?: number;
  placedDetailCount?: number;
  hasStructuredFacts?: boolean;
  partCount: number;
  tierBAutoEnabled: boolean;
  hasDetailedJson: boolean;
  highLodGlbUrl?: string;
  bilateralPairId?: string;
  side?: 'left' | 'right' | 'midline' | 'bilateral';
  relatedConceptIds: string[];
}

export interface ProInspectIndex {
  schemaVersion: 1;
  generatedAt: string;
  totalConcepts: number;
  totalParts: number;
  summary: {
    byArchetype: Record<InspectArchetype, number>;
    bySystem: Record<SystemId, number>;
    byCoverageTier?: Record<ProInspectCoverageTier, number>;
    structuredFactsCount?: number;
    tierBAutoCount: number;
    bilateralPairCount: number;
    detailedJsonCount: number;
  };
  concepts: Record<string, ProInspectIndexEntry>;
}

export interface DetailInspectLayers {
  showAllPins: boolean;
  showAttachments: boolean;
  showRelatedGhosts: boolean;
}

export interface ProjectedPin {
  detailId: string;
  x: number;
  y: number;
  anchorX?: number;
  anchorY?: number;
  opacity: number;
  visible: boolean;
  selected: boolean;
  hovered: boolean;
  label: string;
  category: DetailCategory;
}

export type StudioToolMode = 'orbit' | 'paint' | 'erase' | 'flood' | 'pin';

export interface StudioToolConfig {
  mode: StudioToolMode;
  activeRegionCode: number;
  brushRadius: number;
  angleThresholdDeg: number;
}

export interface StudioPinCapture {
  pinLocalPos: [number, number, number];
  pinNormal: [number, number, number];
  idealCameraOffset: [number, number, number];
  partId?: string;
}

export interface DetailInspectSnapshot {
  partId?: string;
  triangleCount: number;
  faceRegions: Uint16Array;
  positions: Float32Array;
  indices: Uint32Array | null;
}

export interface DetailInspectEngineHandle {
  getExportSnapshot: () => DetailInspectSnapshot | null;
  applyFaceRegions: (regions: Uint16Array) => void;
  getCurrentCameraOffsetForPoint: (point: [number, number, number]) => [number, number, number] | null;
  undoStudioPaint: () => boolean;
  canUndoStudioPaint: () => boolean;
}
