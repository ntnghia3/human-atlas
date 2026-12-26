import type {SystemId} from '../anatomy.ts';
import {HIGH_YIELD_DECK_IDS, type HighYieldDeckId} from '../high-yield-decks.ts';
import type {Language} from '../localization.ts';
import {REGION_IDS, type RegionId} from '../regions.ts';
import {OSPE_SYSTEM_ORDER} from './engine.ts';
import type {
  OspeConfig,
  OspeMode,
  OspeQuestionCount,
  OspeSourceType,
  OspeTimerSeconds,
} from './types.ts';

export const SHAREABLE_OSPE_SOURCES = ['region', 'system', 'deck'] as const;
export type ShareableOspeSourceType = (typeof SHAREABLE_OSPE_SOURCES)[number];

const VALID_MODES = new Set<string>(['mcq', 'recall', 'theory']);
const VALID_SOURCES = new Set<string>(SHAREABLE_OSPE_SOURCES);
const VALID_REGIONS = new Set<string>(['all', ...REGION_IDS]);
const VALID_SYSTEMS = new Set<string>(OSPE_SYSTEM_ORDER);
const VALID_DECKS = new Set<string>(HIGH_YIELD_DECK_IDS);
const VALID_COUNTS = new Set<number>([5, 10, 20]);
const VALID_TIMERS = new Set<number>([0, 30, 60]);
const ALLOWED_PARAMS = new Set<string>(['ospe', 'm', 's', 'f', 'n', 't', 'seed', 'rs', 'rt']);

export interface OspeChallengePayload {
  mode: OspeMode;
  sourceType: ShareableOspeSourceType;
  regionId: RegionId | 'all';
  systemId: SystemId;
  deckId: HighYieldDeckId;
  questionCount: OspeQuestionCount;
  timerSeconds: OspeTimerSeconds;
  seed: number;
  refScore?: number;
  refTotal?: number;
}

export type OspeChallengeLinkResult =
  | {status: 'none'}
  | {status: 'invalid'}
  | {status: 'valid'; challenge: OspeChallengePayload};

export function isShareableOspeSource(sourceType: OspeSourceType): sourceType is ShareableOspeSourceType {
  return VALID_SOURCES.has(sourceType);
}

export function buildChallengePayloadFromConfig(
  config: OspeConfig,
  seed: number,
  ref?: {score: number; total: number},
): OspeChallengePayload | null {
  if (!isShareableOspeSource(config.sourceType)) return null;
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffffff) return null;
  const payload: OspeChallengePayload = {
    mode: config.mode,
    sourceType: config.sourceType,
    regionId: config.regionId,
    systemId: config.systemId,
    deckId: config.deckId,
    questionCount: config.questionCount,
    timerSeconds: config.timerSeconds,
    seed: seed >>> 0,
  };
  if (
    ref
    && Number.isInteger(ref.score)
    && Number.isInteger(ref.total)
    && ref.total >= 1
    && ref.total <= config.questionCount
    && ref.score >= 0
    && ref.score <= ref.total
  ) {
    payload.refScore = ref.score;
    payload.refTotal = ref.total;
  }
  return payload;
}

export function challengePayloadToConfig(payload: OspeChallengePayload): OspeConfig {
  return {
    sourceType: payload.sourceType,
    regionId: payload.regionId,
    systemId: payload.systemId,
    deckId: payload.deckId,
    mode: payload.mode,
    questionCount: payload.questionCount,
    timerSeconds: payload.timerSeconds,
  };
}

export function createOspeChallengeHash(payload: OspeChallengePayload): string {
  const params = new URLSearchParams();
  params.set('ospe', '1');
  params.set('m', payload.mode);
  params.set('s', payload.sourceType);
  const filterValue =
    payload.sourceType === 'region'
      ? payload.regionId
      : payload.sourceType === 'system'
        ? payload.systemId
        : payload.deckId;
  params.set('f', filterValue);
  params.set('n', String(payload.questionCount));
  params.set('t', String(payload.timerSeconds));
  params.set('seed', String(payload.seed >>> 0));
  if (payload.refScore !== undefined) {
    params.set('rs', String(payload.refScore));
    if (payload.refTotal !== undefined && payload.refTotal !== payload.questionCount) {
      params.set('rt', String(payload.refTotal));
    }
  }
  return `#${params.toString()}`;
}

export function createOspeChallengeUrl(currentUrl: string, payload: OspeChallengePayload): string {
  const url = new URL(currentUrl);
  // Strip preview flag so shared challenge links never leak ?pro=1.
  url.searchParams.delete('pro');
  url.hash = createOspeChallengeHash(payload);
  return url.toString();
}

function parseStrictUnsignedInt(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const val = Number(raw);
  if (!Number.isSafeInteger(val) || val < 0) return null;
  return val;
}

export function parseOspeChallengeHash(hash: string): OspeChallengeLinkResult {
  const source = hash.startsWith('#') ? hash.slice(1) : hash;
  if (source !== 'ospe' && !source.startsWith('ospe=') && !source.startsWith('ospe&')) {
    return {status: 'none'};
  }
  if (!source.startsWith('ospe=')) return {status: 'invalid'};

  const params = new URLSearchParams(source);
  const keys = [...params.keys()];
  if (keys.some(key => !ALLOWED_PARAMS.has(key))) return {status: 'invalid'};
  for (const key of new Set(keys)) {
    if (params.getAll(key).length !== 1) return {status: 'invalid'};
  }

  if (params.get('ospe') !== '1') return {status: 'invalid'};
  const mode = params.get('m');
  const sourceType = params.get('s');
  const filterValue = params.get('f');
  const count = parseStrictUnsignedInt(params.get('n'));
  const timer = parseStrictUnsignedInt(params.get('t'));
  const seed = parseStrictUnsignedInt(params.get('seed'));

  if (
    !mode || !VALID_MODES.has(mode)
    || !sourceType || !VALID_SOURCES.has(sourceType)
    || !filterValue
    || count === null || !VALID_COUNTS.has(count)
    || timer === null || !VALID_TIMERS.has(timer)
    || seed === null || seed < 1 || seed > 0xffffffff
  ) {
    return {status: 'invalid'};
  }

  let regionId: RegionId | 'all' = 'all';
  let systemId: SystemId = 'skeletal';
  let deckId: HighYieldDeckId = 'heart-coronaries';

  if (sourceType === 'region') {
    if (!VALID_REGIONS.has(filterValue)) return {status: 'invalid'};
    regionId = filterValue as RegionId | 'all';
  } else if (sourceType === 'system') {
    if (!VALID_SYSTEMS.has(filterValue)) return {status: 'invalid'};
    systemId = filterValue as SystemId;
  } else {
    if (!VALID_DECKS.has(filterValue)) return {status: 'invalid'};
    deckId = filterValue as HighYieldDeckId;
  }

  let refScore: number | undefined;
  let refTotal: number | undefined;
  if (params.has('rs')) {
    const parsedScore = parseStrictUnsignedInt(params.get('rs'));
    const parsedTotal = params.has('rt') ? parseStrictUnsignedInt(params.get('rt')) : count;
    if (
      parsedScore === null
      || parsedTotal === null
      || parsedTotal < 1
      || parsedTotal > count
      || parsedScore > parsedTotal
    ) {
      return {status: 'invalid'};
    }
    refScore = parsedScore;
    refTotal = parsedTotal;
  } else if (params.has('rt')) {
    return {status: 'invalid'};
  }

  return {
    status: 'valid',
    challenge: {
      mode: mode as OspeMode,
      sourceType: sourceType as ShareableOspeSourceType,
      regionId,
      systemId,
      deckId,
      questionCount: count as OspeQuestionCount,
      timerSeconds: timer as OspeTimerSeconds,
      seed,
      ...(refScore !== undefined ? {refScore, refTotal} : {}),
    },
  };
}

export function buildOspeChallengeShareText(
  url: string,
  score: number,
  total: number,
  language: Language,
): string {
  if (language === 'vi') {
    return `Mình vừa đạt ${score}/${total} ở bài chạy trạm OSPE 3D. Thử làm đúng bộ đề này xem bạn vượt được không: ${url}`;
  }
  return `I just scored ${score}/${total} on this 3D OSPE station quiz. Try the exact same question set: ${url}`;
}
