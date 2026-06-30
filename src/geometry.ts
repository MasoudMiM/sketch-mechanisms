// 2D geometry helpers (pure, no DOM — unit-testable in node).
export type Vec = [number, number];

export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
export const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s];
export const norm = (a: Vec): number => Math.hypot(a[0], a[1]);

export function rotate(p: Vec, th: number): Vec {
  const c = Math.cos(th), s = Math.sin(th);
  return [c * p[0] - s * p[1], s * p[0] + c * p[1]];
}

/** Intersection of two circles; `branch` (+1/-1) selects the solution.
 *  Returns null when the circles do not intersect (linkage cannot assemble). */
export function circleCircle(
  c1: Vec, r1: number, c2: Vec, r2: number, branch = 1
): Vec | null {
  const d = norm(sub(c2, c1));
  if (d === 0 || d > r1 + r2 || d < Math.abs(r1 - r2)) return null;
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(r1 * r1 - a * a, 0));
  const u: Vec = [(c2[0] - c1[0]) / d, (c2[1] - c1[1]) / d];
  const mid: Vec = [c1[0] + a * u[0], c1[1] + a * u[1]];
  const perp: Vec = [-u[1], u[0]];
  return [mid[0] + branch * h * perp[0], mid[1] + branch * h * perp[1]];
}
