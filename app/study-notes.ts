export const STUDY_NOTES_STORAGE_KEY = 'human-atlas.study-notes';
const STUDY_NOTES_VERSION = 1;
export const MAX_STUDY_NOTE_LENGTH = 1000;

export interface StudyNoteEntry {
  conceptId: string;
  text: string;
  updatedAt: number;
}

export type StudyNotesMap = Record<string, StudyNoteEntry>;

export type AnatomyReportCategory = 'geometry' | 'vietnamese' | 'missing_detail';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function browserStorage(): StorageLike | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function sanitizeStudyNotes(value: unknown): StudyNotesMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const out: StudyNotesMap = {};
  for (const [key, raw] of Object.entries(record)) {
    if (!key || !raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const entry = raw as Record<string, unknown>;
    if (typeof entry.text !== 'string') continue;
    const text = entry.text.trim().slice(0, MAX_STUDY_NOTE_LENGTH);
    if (!text) continue;
    const conceptId = typeof entry.conceptId === 'string' && entry.conceptId.trim()
      ? entry.conceptId.trim()
      : key;
    const updatedAt = typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt)
      ? entry.updatedAt
      : 0;
    out[conceptId] = {conceptId, text, updatedAt};
  }
  return out;
}

export function readStudyNotes(storage: StorageLike | undefined = browserStorage()): StudyNotesMap {
  try {
    const raw = storage?.getItem(STUDY_NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    if (record.version !== STUDY_NOTES_VERSION) return {};
    return sanitizeStudyNotes(record.notes);
  } catch {
    return {};
  }
}

export function writeStudyNotes(
  notes: StudyNotesMap,
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(
      STUDY_NOTES_STORAGE_KEY,
      JSON.stringify({version: STUDY_NOTES_VERSION, notes}),
    );
    return true;
  } catch {
    return false;
  }
}

export function setStudyNote(
  notes: StudyNotesMap,
  conceptId: string,
  text: string,
  now = Date.now(),
): StudyNotesMap {
  const id = conceptId.trim();
  if (!id) return {...notes};
  const cleaned = text.trim().slice(0, MAX_STUDY_NOTE_LENGTH);
  if (!cleaned) return deleteStudyNote(notes, id);
  return {
    ...notes,
    [id]: {
      conceptId: id,
      text: cleaned,
      updatedAt: now,
    },
  };
}

export function deleteStudyNote(notes: StudyNotesMap, conceptId: string): StudyNotesMap {
  if (!(conceptId in notes)) return {...notes};
  const next = {...notes};
  delete next[conceptId];
  return next;
}

export function hasStudyNote(notes: StudyNotesMap, conceptId: string): boolean {
  return Boolean(notes[conceptId]?.text?.trim());
}

export function buildAnatomyReportText(params: {
  categoryLabel: string;
  conceptId: string;
  partId?: string | null;
  nameVi: string;
  nameEn: string;
  systemName: string;
  shareUrl: string;
  description: string;
}): string {
  const lines = [
    '[Human Atlas 3D - Anatomy Report]',
    `Category: ${params.categoryLabel}`,
    `Concept ID: ${params.conceptId}${params.partId ? ` (Part: ${params.partId})` : ''}`,
    `Vietnamese: ${params.nameVi || '-'}`,
    `English: ${params.nameEn || '-'}`,
    `System: ${params.systemName || '-'}`,
    `Link: ${params.shareUrl}`,
  ];
  const note = params.description.trim();
  if (note) lines.push(`Note: ${note}`);
  return lines.join('\n');
}
