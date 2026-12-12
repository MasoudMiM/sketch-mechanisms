// The seven mechanisms (pure logic, no DOM — unit-testable in node).
import {
  Vec, add, sub, scale, norm, rotate, circleCircle,
  AngleRange, phaseToAngle, feasibleArc,
} from "./geometry";
import {
  DrawCmd, cmdPoints, link, circle, path, pin, ground, spring, block, dot, guide, Color,
} from "./commands";

export interface MechSpec {
  type?: string;
  // four-bar
  ground?: number; crank?: number; coupler?: number; rocker?: number;
  branch?: number; coupler_point?: [number, number];
  // slider-crank
  rod?: number; offset?: number; rod_point?: [number, number];
  // gears
  teeth1?: number; teeth2?: number; module?: number; tooth?: number; internal?: boolean;
  // cam
  base?: number; lift?: number; profile?: string; dwell?: number;
  // pendulum
  length?: number; g?: number; bob?: number; theta0?: number;
  // pendulum / spring
  damping?: number;
  // quick-return
  lever?: number;
  // spring
  m?: number; k?: number; amp?: number; rest?: number; mass_size?: number;
  // display / playback (read by the plugin, ignored by mechanisms)
  shimmer?: number; speed?: number; roughness?: number;
  strokeWidth?: number; stroke_width?: number;
  autoplay?: boolean; trace?: boolean; size?: number; accent?: string; caption?: string;
}

export interface Bounds { min: Vec; max: Vec; }

export interface Mechanism {
  commandsAt(phase: number): DrawCmd[];
  tracePoint(phase: number): Vec | null;
  traceColor: Color;
  bounds(): Bounds;
  /** Human-readable remarks about the mechanism as configured (e.g. that the
   *  crank rocks instead of rotating). Shown under the drawing. */
  notes: string[];
}

const TAU = 2 * Math.PI;
const wrap = (x: number) => ((x % TAU) + TAU) % TAU;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

abstract class Base implements Mechanism {
  traceColor: Color = "red";
  notes: string[] = [];
  abstract commandsAt(phase: number): DrawCmd[];
  tracePoint(_phase: number): Vec | null { return null; }
  bounds(samples = 96): Bounds {
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    const acc = (p: Vec) => {
      minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]);
      maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]);
    };
    for (let i = 0; i < samples; i++) {
      const ph = i / samples;
      for (const c of this.commandsAt(ph)) for (const p of cmdPoints(c)) acc(p);
      const t = this.tracePoint(ph);
      if (t) acc(t);
    }
    return { min: [minx, miny], max: [maxx, maxy] };
  }
}

// --- 1. four-bar ------------------------------------------------------------

/** Grashof classification of a four-bar from its four link lengths. */
export type Grashof =
  | "crank-rocker" | "double-crank" | "double-rocker" | "rocker-crank"
  | "change-point" | "triple-rocker";

export function classify(ground: number, crank: number, coupler: number, rocker: number): Grashof {
  const links = [ground, crank, coupler, rocker];
  const s = Math.min(...links), l = Math.max(...links);
  const sum = links.reduce((a, b) => a + b, 0);
  const pq = sum - s - l;                       // the two intermediate links
  if (Math.abs(s + l - pq) < 1e-12) return "change-point";
  if (s + l > pq) return "triple-rocker";        // non-Grashof: nothing rotates fully
  const shortest = links.indexOf(s);             // 0 ground, 1 crank, 2 coupler, 3 rocker
  return shortest === 0 ? "double-crank"
    : shortest === 1 ? "crank-rocker"
    : shortest === 2 ? "double-rocker"
    : "rocker-crank";
}

/** Crank angles at which a four-bar can be assembled.
 *  |A-O4| = sqrt(g^2 + a^2 - 2 g a cos(th)) must lie in [|b-c|, b+c]. */
export function fourbarRange(ground: number, crank: number, coupler: number, rocker: number): AngleRange | null {
  const g = ground, a = crank, b = coupler, c = rocker;
  if (!(g > 0 && a > 0 && b > 0 && c > 0)) return null;
  const K = (d: number) => (g * g + a * a - d * d) / (2 * g * a);
  const cl = (x: number) => Math.max(-1, Math.min(1, x));
  const th0 = Math.acos(cl(K(Math.abs(b - c))));  // lower limit (rocker folded)
  const th1 = Math.acos(cl(K(b + c)));            // upper limit (coupler+rocker straight)
  if (th1 - th0 < 1e-9) return null;              // never assembles
  const full = th0 <= 1e-9 && th1 >= Math.PI - 1e-9;
  if (full) return { lo: 0, hi: 2 * Math.PI, full: true };
  // when th0 is 0 the two circuits join at th = 0, giving one wide arc
  return th0 <= 1e-9 ? { lo: -th1, hi: th1, full: false } : { lo: th0, hi: th1, full: false };
}

export class FourBar extends Base {
  O2: Vec = [0, 0]; O4: Vec; r2: number; r3: number; r4: number;
  branch: number; cpFrac: number; cpOff: number;
  range: AngleRange; grashof: Grashof;
  constructor(o: MechSpec = {}) {
    super();
    const ground_ = o.ground ?? 4, crank = o.crank ?? 1, coupler = o.coupler ?? 3.5,
      rocker = o.rocker ?? 3.5;
    for (const [name, v] of [["ground", ground_], ["crank", crank], ["coupler", coupler], ["rocker", rocker]] as [string, number][]) {
      if (!(v > 0) || !Number.isFinite(v)) throw new Error(`four-bar: "${name}" must be a positive number (got ${v})`);
    }
    this.O4 = [ground_, 0];
    this.r2 = crank; this.r3 = coupler; this.r4 = rocker;
    this.branch = o.branch ?? 1;
    const cp = o.coupler_point ?? [0.45, 1.4];
    this.cpFrac = cp[0]; this.cpOff = cp[1];

    this.grashof = classify(ground_, crank, coupler, rocker);
    const range = fourbarRange(ground_, crank, coupler, rocker);
    if (!range) {
      throw new Error(
        `four-bar cannot be assembled: with ground ${ground_} and crank ${crank}, ` +
        `the coupler (${coupler}) and rocker (${rocker}) can never bridge the gap. ` +
        `Try a longer coupler or rocker, or a shorter ground.`);
    }
    this.range = range;
    if (!range.full) {
      const deg = (x: number) => Math.round((x * 180) / Math.PI);
      this.notes.push(
        `${this.grashof}: the crank cannot fully rotate, so it rocks between ` +
        `${deg(range.lo)}\u00b0 and ${deg(range.hi)}\u00b0.`);
    }
  }
  /** Crank angle at a given animation phase. */
  angleAt(phase: number): number { return phaseToAngle(phase, this.range); }
  private state(th: number): [Vec, Vec, Vec] {
    const A = add(this.O2, [this.r2 * Math.cos(th), this.r2 * Math.sin(th)]);
    let B = circleCircle(A, this.r3, this.O4, this.r4, this.branch);
    if (!B) {
      // exactly at (or a hair past) a toggle position: fall back to the
      // collinear pose rather than failing the whole block
      const d = sub(this.O4, A); const L = norm(d) || 1;
      B = add(A, scale(d, this.r3 / L));
    }
    const ab = sub(B, A); const L = norm(ab) || 1;
    const t: Vec = [ab[0] / L, ab[1] / L]; const n: Vec = [-t[1], t[0]];
    const P = add(add(A, scale(ab, this.cpFrac)), scale(n, this.cpOff));
    return [A, B, P];
  }
  commandsAt(phase: number): DrawCmd[] {
    const [A, B, P] = this.state(this.angleAt(phase));
    return [
      link(this.O2, A, "blue"),
      path([A, B, P], "ink", 2.4, true, "plate"),
      link(this.O4, B),
      ground(this.O2), ground(this.O4), pin(A), pin(B), dot(P),
    ];
  }
  tracePoint(phase: number): Vec { return this.state(this.angleAt(phase))[2]; }
}

// --- 2. slider-crank --------------------------------------------------------
export class SliderCrank extends Base {
  O: Vec = [0, 0]; r: number; L: number; e: number; rodFrac: number; rodOff: number;
  range: AngleRange;
  constructor(o: MechSpec = {}) {
    super();
    this.r = o.crank ?? 1; this.L = o.rod ?? 3.2; this.e = o.offset ?? 0;
    if (!(this.r > 0) || !(this.L > 0)) {
      throw new Error(`slider-crank: "crank" and "rod" must be positive (got crank ${this.r}, rod ${this.L})`);
    }
    const rp = o.rod_point ?? [0.5, 0];
    this.rodFrac = rp[0]; this.rodOff = rp[1];
    // the rod can reach the slider track only while |offset - r sin(th)| <= rod
    const reach = (th: number) => Math.abs(this.e - this.r * Math.sin(th)) <= this.L;
    const range = feasibleArc(reach);
    if (!range) {
      throw new Error(
        `slider-crank cannot be assembled: a rod of ${this.L} can never reach a ` +
        `track offset ${this.e} from a crank of ${this.r}. ` +
        `Rod must be at least crank + |offset| = ${(this.r + Math.abs(this.e)).toFixed(2)} for full rotation.`);
    }
    this.range = range;
    if (!range.full) {
      const deg = (x: number) => Math.round((x * 180) / Math.PI);
      this.notes.push(
        `The rod (${this.L}) is shorter than crank + |offset| (${(this.r + Math.abs(this.e)).toFixed(2)}), ` +
        `so the crank rocks between ${deg(range.lo)}\u00b0 and ${deg(range.hi)}\u00b0 instead of rotating.`);
    }
  }
  angleAt(phase: number): number { return phaseToAngle(phase, this.range); }
  private state(th: number): [Vec, Vec] {
    const A = add(this.O, [this.r * Math.cos(th), this.r * Math.sin(th)]);
    const disc = this.L * this.L - (this.e - A[1]) * (this.e - A[1]);
    const Bx = A[0] + Math.sqrt(Math.max(disc, 0));
    return [A, [Bx, this.e]];
  }
  private rodPoint(A: Vec, B: Vec): Vec {
    const ab = sub(B, A); const L = norm(ab) || 1;
    const u: Vec = [ab[0] / L, ab[1] / L]; const n: Vec = [-u[1], u[0]];
    return add(add(A, scale(ab, this.rodFrac)), scale(n, this.rodOff));
  }
  commandsAt(phase: number): DrawCmd[] {
    const [A, B] = this.state(this.angleAt(phase));
    const xLo = this.O[0] - this.r - 0.4, xHi = this.O[0] + this.r + this.L + 0.6;
    return [
      guide([xLo, this.e], [xHi, this.e]),
      link(this.O, A, "blue"), link(A, B),
      block(B, 0.9, 0.7, "ink"), ground(this.O), pin(A),
      dot(this.rodPoint(A, B)),
    ];
  }
  tracePoint(phase: number): Vec {
    const [A, B] = this.state(this.angleAt(phase));
    return this.rodPoint(A, B);
  }
}

// --- 3. gear pair (external or internal/ring) -------------------------------
export class GearPair extends Base {
  N1: number; N2: number; tooth: number; R1: number; R2: number;
  C1: Vec = [0, 0]; C2: Vec; internal: boolean;
  private base1!: Vec[]; private base2!: Vec[];
  constructor(o: MechSpec = {}) {
    super();
    this.N1 = o.teeth1 ?? 16; this.N2 = o.teeth2 ?? 10;
    const m = o.module ?? 0.26; this.tooth = o.tooth ?? 0.09;
    this.R1 = m * this.N1 / 2; this.R2 = m * this.N2 / 2;
    this.internal = !!o.internal;
    if (this.internal) {
      // ensure ring (gear2) is the larger one
      if (this.R2 < this.R1) { [this.R1, this.R2] = [this.R2, this.R1]; [this.N1, this.N2] = [this.N2, this.N1]; }
      this.C2 = [this.R2 - this.R1, 0];   // planet rolls inside the ring
    } else {
      this.C2 = [this.R1 + this.R2, 0];
    }
    // Both gear bodies are rigid: build the sketchy outline once at angle 0 and
    // let the renderer rotate it, instead of regenerating it every frame.
    this.base1 = this.outline(this.C1, this.R1, this.N1, 0);
    this.base2 = this.outline(this.C2, this.R2, this.N2, 0, this.internal);
  }
  private outline(center: Vec, R: number, N: number, phase: number, invert = false): Vec[] {
    const sign = invert ? -1 : 1;
    const Ra = R * (1 + sign * this.tooth), Rd = R * (1 - sign * this.tooth);
    const prof: [number, number][] = [[0, Rd], [0.2, Rd], [0.32, Ra], [0.68, Ra], [0.8, Rd]];
    const step = TAU / N; const pts: Vec[] = [];
    for (let j = 0; j < N; j++) {
      const a0 = phase + step * j;
      for (const [f, r] of prof) {
        const a = a0 + f * step;
        pts.push([center[0] + r * Math.cos(a), center[1] + r * Math.sin(a)]);
      }
    }
    pts.push(pts[0]);
    return pts;
  }
  phase2(phi: number): number {
    // internal mesh: same rotation direction; external: opposite
    return this.internal
      ? phi * this.N1 / this.N2 + Math.PI / this.N2
      : -phi * this.N1 / this.N2 + Math.PI / this.N2;
  }
  commandsAt(phase: number): DrawCmd[] {
    const phi = phase * TAU;
    const phi2 = this.phase2(phi);
    const m1 = add(this.C1, scale([Math.cos(phi), Math.sin(phi)], this.R1 * 0.7));
    const cmds: DrawCmd[] = [
      path(this.base1, "ink", 3, true, "blue", { c: this.C1, a: phi }),
      link(this.C1, m1, "ink", 2.4),
      circle(this.C1, this.R1 * 0.16),
      ground(this.C1),
    ];
    if (this.internal) {
      cmds.push(path(this.base2, "green", 3, true, undefined, { c: this.C2, a: phi2 }));
      cmds.push(circle(this.C2, this.R2 * (1 + this.tooth) * 1.1, "ink", 3));
      cmds.push(ground(this.C2));
    } else {
      const m2 = add(this.C2, scale([Math.cos(phi2), Math.sin(phi2)], this.R2 * 0.7));
      cmds.push(path(this.base2, "ink", 3, true, "green", { c: this.C2, a: phi2 }));
      cmds.push(link(this.C2, m2, "ink", 2.4));
      cmds.push(circle(this.C2, this.R2 * 0.16));
      cmds.push(ground(this.C2));
    }
    return cmds;
  }
}

// --- 4. cam + follower (profile + dwell) ------------------------------------
export class Cam extends Base {
  O: Vec = [0, 0]; base: number; lift: number; rod: number;
  dwell: number; profile: string;
  private baseOutline!: Vec[];
  constructor(o: MechSpec = {}) {
    super();
    this.base = o.base ?? 1; this.lift = o.lift ?? 0.9; this.rod = o.rod ?? 1.6;
    this.dwell = clamp(o.dwell ?? 0, 0, 0.9);
    this.profile = (o.profile ?? "harmonic").toLowerCase();
    this.baseOutline = this.outline(0);   // rigid: rotated by the renderer
  }
  private ease(t: number): number {
    return this.profile === "cycloidal"
      ? t - Math.sin(TAU * t) / TAU
      : 0.5 * (1 - Math.cos(Math.PI * t));
  }
  private disp(phi: number): number {  // follower displacement in [0, lift]
    let u = wrap(phi) / TAU;
    const rise = (1 - this.dwell) / 2, dh = this.dwell / 2, fall = (1 - this.dwell) / 2;
    if (u < rise) return this.ease(u / rise) * this.lift;
    u -= rise; if (u < dh) return this.lift;
    u -= dh; if (u < fall) return (1 - this.ease(u / fall)) * this.lift;
    return 0;
  }
  private radius(phi: number): number { return this.base + this.disp(phi); }
  private outline(theta: number): Vec[] {
    const pts: Vec[] = [];
    for (let i = 0; i < 72; i++) {
      const beta = TAU * i / 71;
      const r = this.radius(beta);
      pts.push(add(this.O, rotate([r * Math.cos(beta), r * Math.sin(beta)], theta)));
    }
    return pts;
  }
  commandsAt(phase: number): DrawCmd[] {
    const theta = phase * TAU;
    const lift = this.radius(wrap(Math.PI / 2 - theta));
    const contact = add(this.O, [0, lift]);
    const tip = add(contact, [0, this.rod]);
    const marker = add(this.O, scale([Math.cos(theta), Math.sin(theta)], this.base * 0.55));
    const gx = this.base + this.lift + 0.5;
    return [
      guide([-0.45, 0], [-0.45, gx + this.rod]), guide([0.45, 0], [0.45, gx + this.rod]),
      path(this.baseOutline, "ink", 3, true, "blue", { c: this.O, a: theta }),
      link(this.O, marker, "ink", 2.2), link(contact, tip),
      block([tip[0], tip[1] + 0.18], 1.1, 0.36, "ink"),
      circle(contact, 0.16, "red", 3, "red"),
      ground(this.O),
    ];
  }
}

// --- RK4 integrator ---------------------------------------------------------
function integrate(
  deriv: (t: number, y: number[]) => number[], y0: number[], t1: number, dt: number
): { t: number[]; y: number[][] } {
  const ts: number[] = [0]; const ys: number[][] = [y0.slice()];
  let y = y0.slice(); let t = 0;
  while (t < t1) {
    const k1 = deriv(t, y);
    const k2 = deriv(t + dt / 2, y.map((v, i) => v + dt / 2 * k1[i]));
    const k3 = deriv(t + dt / 2, y.map((v, i) => v + dt / 2 * k2[i]));
    const k4 = deriv(t + dt, y.map((v, i) => v + dt * k3[i]));
    y = y.map((v, i) => v + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    t += dt; ts.push(t); ys.push(y);
  }
  return { t: ts, y: ys };
}

// --- 5. pendulum (ODE, optional damping) ------------------------------------
export class Pendulum extends Base {
  P0: Vec = [0, 0]; L: number; g: number; bob: number;
  theta0: number; damping: number; theta: number[];
  constructor(o: MechSpec = {}) {
    super();
    this.L = o.length ?? 2; this.g = o.g ?? 9.81; this.bob = o.bob ?? 0.28;
    this.theta0 = (o.theta0 ?? 70) * Math.PI / 180;
    this.damping = Math.max(0, o.damping ?? 0);
    this.theta = this.solve();
  }
  private solve(): number[] {
    const dt = 0.001; const w0 = Math.sqrt(this.g / this.L); const damped = this.damping > 0;
    const t1 = damped ? 6 * (TAU / w0) : 30;
    const sol = integrate(
      (_t, y) => [y[1], -(this.g / this.L) * Math.sin(y[0]) - 2 * this.damping * w0 * y[1]],
      [this.theta0, 0], t1, dt);
    let period: number, M: number;
    if (damped) { period = t1; M = 160; }
    else {
      const cross: number[] = [];
      for (let i = 1; i < sol.t.length; i++) {
        if (Math.sign(sol.y[i][1]) !== Math.sign(sol.y[i - 1][1]) && i > 1) cross.push(sol.t[i]);
        if (cross.length >= 2) break;
      }
      period = cross.length >= 2 ? cross[1] : TAU * Math.sqrt(this.L / this.g); M = 120;
    }
    const out: number[] = [];
    for (let i = 0; i < M; i++) {
      const idx = Math.min(sol.t.length - 1, Math.round((period * i / M) / dt));
      out.push(sol.y[idx][0]);
    }
    return out;
  }
  private bobXY(th: number): Vec { return add(this.P0, [this.L * Math.sin(th), -this.L * Math.cos(th)]); }
  commandsAt(phase: number): DrawCmd[] {
    const th = this.theta[Math.floor(phase * this.theta.length) % this.theta.length];
    const b = this.bobXY(th);
    return [link(this.P0, b), circle(b, this.bob, "ink", 3, "blue"), ground(this.P0), pin(this.P0)];
  }
  tracePoint(phase: number): Vec {
    return this.bobXY(this.theta[Math.floor(phase * this.theta.length) % this.theta.length]);
  }
}

// --- 6. spring-mass (optional damping) --------------------------------------
export class SpringMass extends Base {
  m: number; k: number; amp: number; rest: number; ms: number; damping: number;
  anchor: Vec = [0, 0]; x: number[];
  constructor(o: MechSpec = {}) {
    super();
    this.m = o.m ?? 1; this.k = o.k ?? 12; this.amp = o.amp ?? 0.8;
    this.rest = o.rest ?? 2.2; this.ms = o.mass_size ?? 0.7;
    this.damping = clamp(o.damping ?? 0, 0, 0.99);
    const w = Math.sqrt(this.k / this.m); this.x = [];
    if (this.damping > 0) {
      const wd = w * Math.sqrt(1 - this.damping * this.damping); const M = 160; const T = 6 * TAU / w;
      for (let i = 0; i < M; i++) {
        const t = T * i / M;
        this.x.push(this.amp * Math.exp(-this.damping * w * t) * Math.cos(wd * t));
      }
    } else {
      const M = 120;
      for (let i = 0; i < M; i++) this.x.push(this.amp * Math.cos(TAU * i / M));
    }
  }
  commandsAt(phase: number): DrawCmd[] {
    const xv = this.x[Math.floor(phase * this.x.length) % this.x.length];
    const my = -(this.rest + xv);
    const massC: Vec = [0, my + this.ms / 2];
    const springEnd: Vec = [0, my + this.ms];
    const cmds: DrawCmd[] = [link([-1, 0], [1, 0], "ink", 3.5)];
    for (let j = 0; j < 6; j++) cmds.push(guide([-1 + j * 0.4, 0], [-1 + j * 0.4 - 0.25, 0.3]));
    cmds.push(spring(this.anchor, springEnd, "ink", 8));
    cmds.push(block(massC, this.ms * 1.4, this.ms, "ink", "blue"));
    cmds.push(pin(this.anchor));
    return cmds;
  }
}

// --- 7. Whitworth quick-return -------------------------------------------------

/** Whitworth quick-return mechanism. A driving crank rotates fully, an oscillating
 *  lever rocks, and the ram translates with a slow cutting stroke and a fast return. */
export class QuickReturn extends Base {
  O: Vec = [0, 0]; C: Vec; crank: number; lever: number; rod: number; offset: number;
  branch: number; cpFrac: number;
  constructor(o: MechSpec = {}) {
    super();
    const ground = o.ground ?? 4;
    this.crank = o.crank ?? 1;
    this.lever = o.lever ?? 3.5;
    this.rod = o.rod ?? 3;
    this.offset = o.offset ?? 0;
    this.branch = o.branch ?? 1;
    this.cpFrac = (o.coupler_point ?? [0.5, 0])[0];
    this.C = [ground, 0];
    for (const [name, v] of [["crank", this.crank], ["lever", this.lever], ["rod", this.rod]] as [string, number][]) {
      if (!(v > 0) || !Number.isFinite(v)) {
        throw new Error(`quick-return: "${name}" must be a positive number (got ${v})`);
      }
    }
  }
  private state(th: number): [Vec, Vec, Vec, Vec] {
    const A: Vec = [this.crank * Math.cos(th), this.crank * Math.sin(th)];
    const phi = Math.atan2(A[1] - this.C[1], A[0] - this.C[0]);
    const B: Vec = [this.C[0] + this.lever * Math.cos(phi), this.C[1] + this.lever * Math.sin(phi)];
    const dy = B[1] - this.offset;
    const disc = this.rod * this.rod - dy * dy;
    const dx = Math.sqrt(Math.max(disc, 0));
    const D: Vec = [this.branch === 1 ? B[0] + dx : B[0] - dx, this.offset];
    const cp: Vec = [this.C[0] + this.lever * this.cpFrac * Math.cos(phi),
                     this.C[1] + this.lever * this.cpFrac * Math.sin(phi)];
    return [A, B, D, cp];
  }
  commandsAt(phase: number): DrawCmd[] {
    const th = phase * TAU;
    const [A, B, D, cp] = this.state(th);
    const gx = D[0];
    return [
      link(this.O, A, "blue"),
      pin(A), ground(this.O),
      link(this.C, B, "green"),
      ground(this.C),
      link(B, D),
      block(D, 0.9, 0.7, "ink"),
      guide([gx - 1.5, this.offset], [gx + 1.5, this.offset]),
      dot(cp),
    ];
  }
  tracePoint(phase: number): Vec { return this.state(phase * TAU)[3]; }
}

export const REGISTRY: Record<string, new (o: MechSpec) => Mechanism> = {
  fourbar: FourBar, slidercrank: SliderCrank, gears: GearPair,
  cam: Cam, pendulum: Pendulum, spring: SpringMass, quickreturn: QuickReturn,
};

export function createMechanism(spec: MechSpec): Mechanism {
  const type = String(spec.type ?? "").toLowerCase();
  const Cls = REGISTRY[type];
  if (!Cls) throw new Error(`unknown mechanism type "${spec.type}". Options: ${Object.keys(REGISTRY).join(", ")}`);
  return new Cls(spec);
}
