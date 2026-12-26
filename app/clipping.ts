import {Box3, Plane, Vector3} from 'three';
import type {ClipAxis, ClippingState} from './anatomy.ts';

export const DEFAULT_CLIPPING_STATE: ClippingState = {
  axis: 'off',
  position: 0.5,
  flip: false,
};

export const CLIP_AXES: readonly ClipAxis[] = ['off', 'axial', 'sagittal', 'coronal'];

const BOUNDS_MARGIN = 0.004;
const HIT_EPSILON = 1e-4;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * Computes a Three.js clipping plane for the requested anatomical axis inside `bounds`.
 * Returns `null` when clipping is disabled or `bounds` is empty.
 *
 * Three.js keeps points where `plane.distanceToPoint(p) >= 0` (i.e., `normal · p + constant >= 0`).
 */
export function computeClippingPlane(
  clip: ClippingState,
  bounds: Box3,
  outPlane: Plane = new Plane(),
): Plane | null {
  if (clip.axis === 'off' || bounds.isEmpty()) return null;
  const pos = clamp01(Number.isFinite(clip.position) ? clip.position : 0.5);
  const flip = Boolean(clip.flip);

  if (clip.axis === 'axial') {
    const minY = bounds.min.y - BOUNDS_MARGIN;
    const maxY = bounds.max.y + BOUNDS_MARGIN;
    const y = minY + (maxY - minY) * pos;
    return flip
      ? outPlane.set(new Vector3(0, 1, 0), -y)
      : outPlane.set(new Vector3(0, -1, 0), y);
  }

  if (clip.axis === 'sagittal') {
    const minX = bounds.min.x - BOUNDS_MARGIN;
    const maxX = bounds.max.x + BOUNDS_MARGIN;
    const x = minX + (maxX - minX) * pos;
    return flip
      ? outPlane.set(new Vector3(1, 0, 0), -x)
      : outPlane.set(new Vector3(-1, 0, 0), x);
  }

  // coronal (Z axis)
  const minZ = bounds.min.z - BOUNDS_MARGIN;
  const maxZ = bounds.max.z + BOUNDS_MARGIN;
  const z = minZ + (maxZ - minZ) * pos;
  return flip
    ? outPlane.set(new Vector3(0, 0, 1), -z)
    : outPlane.set(new Vector3(0, 0, -1), z);
}

/**
 * Returns the nearest raycast intersection that has not been discarded by `clipPlane`.
 */
export function firstUnclippedHit<T extends {point: Vector3; distance: number}>(
  hits: readonly T[],
  clipPlane: Plane | null,
): T | null {
  if (!hits.length) return null;
  if (!clipPlane) return hits[0];
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i];
    if (clipPlane.distanceToPoint(hit.point) >= -HIT_EPSILON) {
      return hit;
    }
  }
  return null;
}

export function isSameClippingState(a?: ClippingState, b?: ClippingState): boolean {
  const sa = a ?? DEFAULT_CLIPPING_STATE;
  const sb = b ?? DEFAULT_CLIPPING_STATE;
  return sa.axis === sb.axis && sa.flip === sb.flip && Math.abs(sa.position - sb.position) < 1e-4;
}
