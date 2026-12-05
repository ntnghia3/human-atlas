import type {Atlas, Concept, Part} from './anatomy';

export const SAVED_ANATOMY_STORAGE_KEY = 'human-atlas.saved-structures';
const SAVED_ANATOMY_VERSION = 1;

export interface SavedAnatomyEntry {
  conceptId: string;
  partId?: string;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function browserStorage(): StorageLike | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function isAvailableConcept(concept: Concept, parts: ReadonlyMap<string, Part>): boolean {
  return concept.elements.length > 0 && concept.elements.every(id => parts.has(id));
}

function isSavedEntry(value: unknown): value is SavedAnatomyEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.conceptId === 'string'
    && (entry.partId === undefined || typeof entry.partId === 'string');
}

export function validateSavedAnatomy(value: unknown, atlas: Atlas): SavedAnatomyEntry[] {
  if (!Array.isArray(value)) return [];
  const concepts = new Map(atlas.concepts.map(concept => [concept.id, concept]));
  const parts = new Map(atlas.parts.map(part => [part.id, part]));
  const entries: SavedAnatomyEntry[] = [];
  const seen = new Set<string>();

  for (const candidate of value) {
    if (!isSavedEntry(candidate)) continue;
    const concept = concepts.get(candidate.conceptId);
    if (!concept || !isAvailableConcept(concept, parts)) continue;

    let entry: SavedAnatomyEntry = {conceptId: concept.id};
    if (candidate.partId !== undefined) {
      const part = parts.get(candidate.partId);
      if (!part || part.conceptId !== concept.id || !concept.elements.includes(part.id)) continue;
      entry = {...entry, partId: part.id};
    }

    const key = savedAnatomyKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(entry);
  }
  return entries;
}

export function readSavedAnatomy(atlas: Atlas, storage: StorageLike | undefined = browserStorage()): SavedAnatomyEntry[] {
  try {
    const serialized = storage?.getItem(SAVED_ANATOMY_STORAGE_KEY);
    if (!serialized) return [];
    const stored: unknown = JSON.parse(serialized);
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return [];
    const record = stored as Record<string, unknown>;
    if (record.version !== SAVED_ANATOMY_VERSION) return [];
    return validateSavedAnatomy(record.entries, atlas);
  } catch {
    return [];
  }
}

export function writeSavedAnatomy(entries: readonly SavedAnatomyEntry[], storage: StorageLike | undefined = browserStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(SAVED_ANATOMY_STORAGE_KEY, JSON.stringify({version: SAVED_ANATOMY_VERSION, entries}));
    return true;
  } catch {
    return false;
  }
}

export function savedAnatomyKey(entry: SavedAnatomyEntry): string {
  return `${entry.conceptId}\u0000${entry.partId ?? ''}`;
}

export function addSavedAnatomy(entries: readonly SavedAnatomyEntry[], entry: SavedAnatomyEntry): SavedAnatomyEntry[] {
  if (entries.some(saved => savedAnatomyKey(saved) === savedAnatomyKey(entry))) return [...entries];
  return [...entries, entry];
}

export function removeSavedAnatomy(entries: readonly SavedAnatomyEntry[], entry: SavedAnatomyEntry): SavedAnatomyEntry[] {
  const key = savedAnatomyKey(entry);
  return entries.filter(saved => savedAnatomyKey(saved) !== key);
}
