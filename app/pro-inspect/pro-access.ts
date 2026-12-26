import type {OspeConfig} from '../ospe/types.ts';

const DEV_PRO_STORAGE_KEY = 'human-atlas.dev-pro-preview';
export const PRO_LICENSE_STORAGE_KEY = 'human-atlas.pro-license';
export const DEVICE_ID_STORAGE_KEY = 'human-atlas.device-id';

const LICENSE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LICENSE_KEY_RE = /^HA-PRO-([ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4})-([ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4})$/;
const OFFLINE_CHECKSUM_SALT = 'HA_PRO_V1_BETA_2026';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface StoredProLicense {
  version: 1;
  key: string;
  mode: 'offline' | 'online';
  kind?: 'beta' | 'offline' | 'online';
  label?: string;
  activatedAt: number;
  expiresAt?: number;
  token?: string;
}

export type OfflineKeyValidationResult =
  | {valid: true; normalized: string; kind: 'beta' | 'offline'}
  | {valid: false; normalized: string; errorCode: 'empty' | 'format' | 'invalid'};

export type ProActivationResult =
  | {ok: true; license: StoredProLicense}
  | {ok: false; errorCode: 'empty' | 'format' | 'invalid' | 'network'; message?: string};

export interface ProAccessState {
  isPro: boolean;
  source: 'online-key' | 'offline-key' | 'preview' | 'none';
  license: StoredProLicense | null;
  previewEnabled: boolean;
}

function browserStorage(): StorageLike | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function isDevEnvironment(): boolean {
  try {
    return Boolean((import.meta as {env?: {DEV?: boolean}}).env?.DEV);
  } catch {
    return false;
  }
}

export function isStudioUrlEnabled(): boolean {
  if (!isDevEnvironment() || typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('studio') === '1';
  } catch {
    return false;
  }
}

export function readDevProPreview(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const param = new URLSearchParams(window.location.search).get('pro');
    if (param === '1' || param === 'true') {
      writeDevProPreview(true);
      return true;
    }
    if (param === '0' || param === 'false') {
      writeDevProPreview(false);
      return false;
    }
    return window.localStorage.getItem(DEV_PRO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearProQueryParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('pro')) return;
    url.searchParams.delete('pro');
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, '', next);
  } catch {
    // Ignore history API errors in restricted environments.
  }
}

export function writeDevProPreview(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEV_PRO_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function readProVerifyUrl(override?: string): string {
  if (override !== undefined) return override.trim();
  try {
    const env = (import.meta as {env?: Record<string, unknown>}).env;
    const val = env?.VITE_PRO_VERIFY_URL;
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

export function computeOfflineKeyChecksum(body4: string): string {
  const input = `${OFFLINE_CHECKSUM_SALT}:${body4.toUpperCase()}`;
  let h1 = 2166136261 >>> 0;
  let h2 = 33554467 >>> 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 ^= ch + i * 17;
    h2 = Math.imul(h2, 2246822519) >>> 0;
  }
  const combined = ((h1 ^ (h2 >>> 5)) >>> 0);
  const chars: string[] = [];
  for (let i = 0; i < 4; i++) {
    const idx = ((combined >>> (i * 5)) ^ ((h2 >>> (i * 7)) & 31)) & 31;
    chars.push(LICENSE_ALPHABET[idx]);
  }
  return chars.join('');
}

export function createOfflineProKey(body4: string): string {
  const clean = body4.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/.test(clean)) {
    throw new Error(`Invalid offline key body: "${body4}" (must be 4 chars from ${LICENSE_ALPHABET})`);
  }
  return `HA-PRO-${clean}-${computeOfflineKeyChecksum(clean)}`;
}

const BETA_BODIES = ['BETA', 'HMU2', 'MED2'] as const;
export const BETA_PRO_KEYS: readonly string[] = BETA_BODIES.map(body => createOfflineProKey(body));
const BETA_PRO_KEY_SET = new Set<string>(BETA_PRO_KEYS);

export function normalizeProLicenseKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function validateOfflineProKey(rawKey: string): OfflineKeyValidationResult {
  const normalized = normalizeProLicenseKey(rawKey);
  if (!normalized) return {valid: false, normalized, errorCode: 'empty'};
  const match = LICENSE_KEY_RE.exec(normalized);
  if (!match) return {valid: false, normalized, errorCode: 'format'};
  const [, body4, sig4] = match;
  const expected = computeOfflineKeyChecksum(body4);
  if (sig4 !== expected) return {valid: false, normalized, errorCode: 'invalid'};
  return {
    valid: true,
    normalized,
    kind: BETA_PRO_KEY_SET.has(normalized) ? 'beta' : 'offline',
  };
}

export function getOrCreateDeviceId(storage: StorageLike | undefined = browserStorage()): string {
  try {
    const existing = storage?.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const randPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    const nextId = `ha-dev-${randPart.slice(0, 20)}`;
    storage?.setItem(DEVICE_ID_STORAGE_KEY, nextId);
    return nextId;
  } catch {
    return `ha-dev-ephemeral-${Date.now().toString(36)}`;
  }
}

export function readStoredProLicense(
  storage: StorageLike | undefined = browserStorage(),
  now = Date.now(),
): StoredProLicense | null {
  try {
    const raw = storage?.getItem(PRO_LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const rec = parsed as Record<string, unknown>;
    if (rec.version !== 1 || typeof rec.key !== 'string') return null;
    if (rec.mode !== 'offline' && rec.mode !== 'online') return null;
    if (typeof rec.activatedAt !== 'number' || !Number.isFinite(rec.activatedAt)) return null;
    if (rec.expiresAt !== undefined) {
      if (typeof rec.expiresAt !== 'number' || !Number.isFinite(rec.expiresAt)) return null;
      if (rec.expiresAt <= now) return null;
    }
    if (rec.mode === 'offline') {
      const check = validateOfflineProKey(rec.key);
      if (!check.valid) return null;
      return {
        version: 1,
        key: check.normalized,
        mode: 'offline',
        kind: check.kind,
        ...(typeof rec.label === 'string' ? {label: rec.label} : {}),
        activatedAt: rec.activatedAt,
        ...(typeof rec.expiresAt === 'number' ? {expiresAt: rec.expiresAt} : {}),
      };
    }
    return {
      version: 1,
      key: normalizeProLicenseKey(rec.key),
      mode: 'online',
      kind: 'online',
      ...(typeof rec.label === 'string' ? {label: rec.label} : {}),
      activatedAt: rec.activatedAt,
      ...(typeof rec.expiresAt === 'number' ? {expiresAt: rec.expiresAt} : {}),
      ...(typeof rec.token === 'string' ? {token: rec.token} : {}),
    };
  } catch {
    return null;
  }
}

export function writeStoredProLicense(
  license: StoredProLicense,
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(PRO_LICENSE_STORAGE_KEY, JSON.stringify(license));
    return true;
  } catch {
    return false;
  }
}

export function deactivateProLicense(storage: StorageLike | undefined = browserStorage()): void {
  try {
    storage?.removeItem(PRO_LICENSE_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export async function activateProLicenseKey(
  rawKey: string,
  options: {
    verifyUrl?: string;
    storage?: StorageLike;
    fetchImpl?: typeof fetch;
    now?: number;
  } = {},
): Promise<ProActivationResult> {
  const storage = options.storage ?? browserStorage();
  const normalized = normalizeProLicenseKey(rawKey);
  if (!normalized) return {ok: false, errorCode: 'empty'};

  const verifyUrl = readProVerifyUrl(options.verifyUrl);
  const now = options.now ?? Date.now();

  if (verifyUrl) {
    const fetchFn = options.fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') return {ok: false, errorCode: 'network'};
    try {
      const deviceId = getOrCreateDeviceId(storage);
      const response = await fetchFn(verifyUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({key: normalized, deviceId}),
      });
      const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (!response.ok || !data || data.valid !== true) {
        const message = typeof data?.message === 'string' ? data.message : undefined;
        return {ok: false, errorCode: 'invalid', message};
      }
      const expiresAt = typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt)
        ? data.expiresAt
        : undefined;
      const license: StoredProLicense = {
        version: 1,
        key: normalized,
        mode: 'online',
        kind: 'online',
        ...(typeof data.label === 'string' ? {label: data.label} : {}),
        ...(typeof data.token === 'string' ? {token: data.token} : {}),
        ...(expiresAt !== undefined ? {expiresAt} : {}),
        activatedAt: now,
      };
      writeStoredProLicense(license, storage);
      return {ok: true, license};
    } catch {
      return {ok: false, errorCode: 'network'};
    }
  }

  const check = validateOfflineProKey(normalized);
  if (!check.valid) return {ok: false, errorCode: check.errorCode};
  const license: StoredProLicense = {
    version: 1,
    key: check.normalized,
    mode: 'offline',
    kind: check.kind,
    activatedAt: now,
  };
  writeStoredProLicense(license, storage);
  return {ok: true, license};
}

export function resolveProAccessState(storage: StorageLike | undefined = browserStorage()): ProAccessState {
  const license = readStoredProLicense(storage);
  const previewEnabled = readDevProPreview();
  if (license) {
    return {
      isPro: true,
      source: license.mode === 'online' ? 'online-key' : 'offline-key',
      license,
      previewEnabled,
    };
  }
  return {
    isPro: previewEnabled,
    source: previewEnabled ? 'preview' : 'none',
    license: null,
    previewEnabled,
  };
}

export function isOspeConfigProOnly(
  config: Pick<OspeConfig, 'mode' | 'sourceType' | 'questionCount'>,
): boolean {
  return (
    config.mode === 'theory'
    || config.sourceType === 'saved'
    || config.sourceType === 'mistakes'
    || config.questionCount > 5
  );
}
