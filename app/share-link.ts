import type {Atlas, Concept, Part, View} from './anatomy';

export const SHARE_VIEWS = ['three-quarter', 'anterior', 'posterior', 'left-lateral', 'right-lateral'] as const;
export type ShareView = (typeof SHARE_VIEWS)[number];

export type ShareLinkResult =
  | {status: 'none'}
  | {status: 'invalid'}
  | {status: 'unavailable'}
  | {status: 'valid'; concept: Concept; part: Part | null; view: ShareView; isolate: boolean; xray: boolean};

const SHARE_PARAMETERS = new Set(['ha', 'c', 'p', 'view', 'i', 'x']);

export function shareViewForState(view: View | null): ShareView {
  // Free rotation has no matching preset; shared links predictably fall back to three-quarter.
  return SHARE_VIEWS.includes(view as ShareView) ? view as ShareView : 'three-quarter';
}

export function createShareHash(conceptId: string, partId: string | undefined, view: ShareView, isolate: boolean, xray = false): string {
  const parameters = new URLSearchParams();
  parameters.set('ha', '1');
  parameters.set('c', conceptId);
  if (partId) parameters.set('p', partId);
  parameters.set('view', view);
  parameters.set('i', isolate ? '1' : '0');
  if (xray && !isolate) parameters.set('x', '1');
  return `#${parameters.toString()}`;
}

export function createShareUrl(currentUrl: string, conceptId: string, partId: string | undefined, view: ShareView, isolate: boolean, xray = false): string {
  const url = new URL(currentUrl);
  url.hash = createShareHash(conceptId, partId, view, isolate, xray);
  return url.toString();
}

export function parseShareHash(hash: string, atlas: Atlas): ShareLinkResult {
  const source = hash.startsWith('#') ? hash.slice(1) : hash;
  if (source !== 'ha' && !source.startsWith('ha=') && !source.startsWith('ha&')) return {status: 'none'};
  if (!source.startsWith('ha=')) return {status: 'invalid'};

  const parameters = new URLSearchParams(source);
  const keys = [...parameters.keys()];
  if (keys.some(key => !SHARE_PARAMETERS.has(key))) return {status: 'invalid'};
  for (const key of new Set(keys)) if (parameters.getAll(key).length !== 1) return {status: 'invalid'};

  if (parameters.get('ha') !== '1') return {status: 'invalid'};
  const conceptId = parameters.get('c');
  const partId = parameters.get('p');
  const view = parameters.get('view');
  const isolateValue = parameters.get('i');
  const xrayValue = parameters.get('x');
  if (!conceptId || (parameters.has('p') && !partId) || !view || !SHARE_VIEWS.includes(view as ShareView) || (isolateValue !== '0' && isolateValue !== '1') || (parameters.has('x') && xrayValue !== '0' && xrayValue !== '1')) {
    return {status: 'invalid'};
  }

  const concept = atlas.concepts.find(candidate => candidate.id === conceptId);
  const parts = new Map(atlas.parts.map(part => [part.id, part]));
  if (!concept || concept.elements.length === 0 || concept.elements.some(id => !parts.has(id))) {
    return {status: 'unavailable'};
  }

  let part: Part | null = null;
  if (partId) {
    part = parts.get(partId) ?? null;
    if (!part || part.conceptId !== concept.id || !concept.elements.includes(part.id)) return {status: 'unavailable'};
  }

  return {status: 'valid', concept, part, view: view as ShareView, isolate: isolateValue === '1', xray: isolateValue !== '1' && xrayValue === '1'};
}
