/**
 * Normalize user input for matching only. This must never be used to create or
 * replace a canonical Vietnamese medical term.
 */
export function normalizeSearchText(value: string): string {
  return normalizeSearchTextPreservingAccents(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSearchTextPreservingAccents(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSearchVariants(value: string): {accentPreserving: string; accentInsensitive: string} {
  const accentPreserving = normalizeSearchTextPreservingAccents(value);
  return {
    accentPreserving,
    accentInsensitive: accentPreserving
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd'),
  };
}
