import type {SystemId, View} from '../anatomy.ts';
import type {RegionId} from '../regions.ts';

export type OspeSourceType = 'region' | 'system' | 'saved' | 'mistakes';
export type OspeMode = 'mcq' | 'recall' | 'theory';
export type OspeQuestionCount = 5 | 10 | 20;
export type OspeTimerSeconds = 0 | 30 | 60;
export type OspePhase = 'idle' | 'setup' | 'loading' | 'active' | 'summary';
export type OspeViewMode = 'xray' | 'isolate';
export type OspeAnswerStatus = 'correct' | 'wrong' | 'timeout';

export type OspeTheoryFactKey =
  | 'innervation'
  | 'action'
  | 'origin'
  | 'insertion'
  | 'bloodSupply'
  | 'functionSummary'
  | 'relations'
  | 'originOrRoot'
  | 'territory'
  | 'location';

export interface OspeConfig {
  sourceType: OspeSourceType;
  regionId: RegionId | 'all';
  systemId: SystemId;
  mode: OspeMode;
  questionCount: OspeQuestionCount;
  timerSeconds: OspeTimerSeconds;
}

export interface OspeTargetRef {
  conceptId: string;
  partId?: string;
}

export interface OspeMistakeEntry {
  conceptId: string;
  partId?: string;
  wrongCount: number;
  lastMissedAt: number;
}

export interface OspeCatalogItem {
  key: string;
  conceptId: string;
  partId?: string;
  partIds: string[];
  system: SystemId;
  region: RegionId;
  nameEn: string;
  nameVi: string;
  centroid: [number, number, number];
  maxDim: number;
  preferredView: View;
  side: 'left' | 'right' | 'midline';
  baseNameNormalized: string;
  bilateralPairId?: string;
  isLeaf: boolean;
  isFullBodySkin: boolean;
  spotterEligible: boolean;
}

export interface OspeOption {
  id: string;
  label: string;
  isCorrect: boolean;
  conceptId?: string;
}

export interface OspeQuestion {
  id: string;
  mode: OspeMode;
  conceptId: string;
  partId?: string;
  partIds: string[];
  system: SystemId;
  region: RegionId;
  preferredView: View;
  correctNameEn: string;
  correctNameVi: string;
  options?: OspeOption[];
  theoryFactKey?: OspeTheoryFactKey;
  theoryAnswerText?: string;
}

export interface OspeAnswerRecord {
  questionId: string;
  status: OspeAnswerStatus;
  selectedOptionId?: string;
  elapsedMs: number;
}
