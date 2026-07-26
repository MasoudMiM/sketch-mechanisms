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

/** Rotate `p` by `th` radians about `c`. */
export function rotateAbout(p: Vec, c: Vec, th: number): Vec {
  const r = rotate(sub(p, c), th);
  return [r[0] + c[0], r[1] + c[1]];
}

/** A contiguous range of input angles over which a mechanism can assemble. */
export interface AngleRange {
  lo: number;
  hi: number;
  /** true when the input link makes a complete revolution. */
  full: boolean;
}

/** Map animation phase (0..1) to an input angle.
 *  Full-rotation mechanisms sweep 0..2pi linearly; limited ones rock
 *  harmonically between lo and hi, so the motion reverses smoothly at the
 *  toggle positions and still loops seamlessly. */
export function phaseToAngle(phase: number, range: AngleRange): number {
  if (range.full) return phase * 2 * Math.PI;
  const mid = (range.lo + range.hi) / 2;
  // shrink a hair so we never evaluate exactly at a singular toggle position
  const half = ((range.hi - range.lo) / 2) * (1 - 1e-9);
  return mid - half * Math.cos(2 * Math.PI * phase);
}

/** Largest contiguous arc of [0, 2pi) on which `feasible` holds (wraps around).
 *  Used for mechanisms whose assembly limits have no tidy closed form. */
export function feasibleArc(
  feasible: (th: number) => boolean, samples = 2048
): AngleRange | null {
  const TAU_ = 2 * Math.PI;
  const ok: boolean[] = [];
  for (let i = 0; i < samples; i++) ok.push(feasible((i / samples) * TAU_));
  if (ok.every((v) => v)) return { lo: 0, hi: TAU_, full: true };
  if (ok.every((v) => !v)) return null;
  let bestStart = -1, bestLen = 0, curStart = -1, curLen = 0;
  for (let i = 0; i < 2 * samples; i++) {          // second pass handles wrap
    if (ok[i % samples]) {
      if (curLen === 0) curStart = i;
      curLen++;
      if (curLen > bestLen && curLen <= samples) { bestLen = curLen; bestStart = curStart; }
    } else { curLen = 0; }
  }
  const step = TAU_ / samples;
  // inset by one sample on each side: the sampled endpoints may sit just
  // outside the true limit, and the drawing must never hit an unassemblable pose
  return {
    lo: (bestStart + 1) * step,
    hi: (bestStart + bestLen - 2) * step,
    full: false,
  };
}
