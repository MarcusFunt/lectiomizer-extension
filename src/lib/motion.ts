export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function motionScrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

export type MotionRect = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;

/** Invert the new box to the currently visible box before playing a transform. */
export function inverseTransform(from: MotionRect, to: MotionRect): string | null {
  if (to.width <= 0 || to.height <= 0 || from.width <= 0 || from.height <= 0) return null;
  const x = from.left - to.left;
  const y = from.top - to.top;
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return null;
  return `translate(${x}px, ${y}px) scale(${sx}, ${sy})`;
}
