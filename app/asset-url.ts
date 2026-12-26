export function readAssetBaseUrl(override?: string): string {
  const raw = override !== undefined
    ? override
    : (() => {
        try {
          const env = (import.meta as {env?: Record<string, unknown>}).env;
          const val = env?.VITE_ASSET_BASE_URL;
          return typeof val === 'string' ? val : '';
        } catch {
          return '';
        }
      })();
  return raw.trim().replace(/\/+$/, '');
}

export function resolveModelAssetUrl(relativePath: string, baseUrlOverride?: string): string {
  const trimmed = relativePath.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const base = readAssetBaseUrl(baseUrlOverride);
  return base ? `${base}${normalized}` : normalized;
}
