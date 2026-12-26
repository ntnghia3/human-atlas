export const MODEL_CACHE_NAME = 'ha-models-v1';

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

export interface PwaCacheStats {
  cachedChunks: number;
  totalChunks: number;
  cachedHighLod: number;
  estimatedBytes: number;
}

function readIsProd(): boolean {
  try {
    const env = (import.meta as {env?: Record<string, unknown>}).env;
    return Boolean(env?.PROD) && !Boolean(env?.DEV);
  } catch {
    return false;
  }
}

export function shouldRegisterServiceWorker(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (!readIsProd()) return false;
  if (!('serviceWorker' in navigator)) return false;
  if (!window.isSecureContext) return false;
  return true;
}

export async function registerPwaServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!shouldRegisterServiceWorker()) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', {scope: '/'});
  } catch {
    return null;
  }
}

export async function readPwaCacheStats(totalChunks = 17): Promise<PwaCacheStats> {
  const empty: PwaCacheStats = {cachedChunks: 0, totalChunks, cachedHighLod: 0, estimatedBytes: 0};
  if (typeof window === 'undefined' || !('caches' in window)) return empty;
  try {
    const cache = await window.caches.open(MODEL_CACHE_NAME);
    const keys = await cache.keys();
    const chunkIndices = new Set<number>();
    const highLodUrls = new Set<string>();
    let estimatedBytes = 0;

    for (const req of keys) {
      let pathname = '';
      try {
        pathname = new URL(req.url).pathname;
      } catch {
        continue;
      }
      const chunkMatch = pathname.match(/\/models\/body-(\d+)\.bin(?:\.gz)?$/);
      if (chunkMatch) {
        chunkIndices.add(Number(chunkMatch[1]));
      } else if (/\/models\/high-lod\/[^/]+\.glb$/.test(pathname)) {
        highLodUrls.add(pathname);
      }
      try {
        const res = await cache.match(req);
        const lenHeader = res?.headers.get('content-length');
        if (lenHeader) {
          const parsed = Number(lenHeader);
          if (Number.isFinite(parsed) && parsed > 0) estimatedBytes += parsed;
        }
      } catch {
        // Skip header read errors cleanly.
      }
    }

    return {
      cachedChunks: chunkIndices.size,
      totalChunks,
      cachedHighLod: highLodUrls.size,
      estimatedBytes,
    };
  } catch {
    return empty;
  }
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
    const nav = window.navigator as Navigator & {standalone?: boolean};
    return Boolean(nav.standalone);
  } catch {
    return false;
  }
}

export function formatCompactBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
