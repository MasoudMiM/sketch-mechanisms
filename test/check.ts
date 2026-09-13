import * as fs from "fs";
import { Vec, sub, norm, feasibleArc } from "../src/geometry";
import {
  FourBar, SliderCrank, GearPair, Cam, Pendulum, SpringMass, QuickReturn,
  classify, fourbarRange, createMechanism,
} from "../src/mechanisms";

const ref = JSON.parse(fs.readFileSync(__dirname + "/../reference.json", "utf8"));
const phases = [0.0, 0.1, 0.25, 0.5, 0.7, 0.9];
let fails = 0;
const ok = (name: string, cond: boolean, extra = "") => {
  console.log(`  [${cond ? "PASS" : "FAIL"}] ${name}${cond ? "" : "  " + extra}`);
  if (!cond) fails++;
};
const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const closeV = (a: Vec, b: number[], tol: number) => close(a[0], b[0], tol) && close(a[1], b[1], tol);

console.log("1. four-bar coupler point (exact vs Python)");
{
  const fb = new FourBar({});
  phases.forEach((p, i) => ok(`fourbar P @${p}`,
    closeV((fb as any).state(p * 2 * Math.PI)[2], ref.fourbar_P[i], 1e-9)));
}

console.log("2. slider-crank piston (exact vs Python)");
{
  const sc = new SliderCrank({});
  phases.forEach((p, i) => ok(`slider B @${p}`,
    closeV((sc as any).state(p * 2 * Math.PI)[1], ref.slidercrank_B[i], 1e-9)));
}

console.log("3. gear markers, external (exact vs Python)");
{
  const g = new GearPair({});
  phases.forEach((p, i) => {
    const phi = p * 2 * Math.PI, phi2 = g.phase2(phi);
    const m1: Vec = [g.C1[0] + g.R1 * 0.7 * Math.cos(phi), g.C1[1] + g.R1 * 0.7 * Math.sin(phi)];
    const m2: Vec = [g.C2[0] + g.R2 * 0.7 * Math.cos(phi2), g.C2[1] + g.R2 * 0.7 * Math.sin(phi2)];
    ok(`gear m1 @${p}`, closeV(m1, ref.gears_m1[i], 1e-9));
    ok(`gear m2 @${p}`, closeV(m2, ref.gears_m2[i], 1e-9));
  });
}

console.log("4. cam profile + dwell (invariants)");
{
  const c = new Cam({});
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 360; i++) { const r = (c as any).radius(i / 360 * 2 * Math.PI); lo = Math.min(lo, r); hi = Math.max(hi, r); }
  ok("radius min ~ base", close(lo, c.base, 1e-6), `${lo}`);
  ok("radius max ~ base+lift", close(hi, c.base + c.lift, 1e-6), `${hi}`);
  const harm = new Cam({ profile: "harmonic" }), cyc = new Cam({ profile: "cycloidal" });
  ok("harmonic != cycloidal mid-rise",
    Math.abs((harm as any).radius(0.5) - (cyc as any).radius(0.5)) > 1e-3);
  const cd = new Cam({ dwell: 0.4 });
  let top = 0, bot = 0; const Ns = 2000;
  for (let i = 0; i < Ns; i++) { const r = (cd as any).radius(i / Ns * 2 * Math.PI); if (close(r, cd.base + cd.lift, 1e-6)) top++; if (close(r, cd.base, 1e-6)) bot++; }
  ok("dwell≈0.4 → ~20% at top", close(top / Ns, 0.2, 0.03), `${(top / Ns).toFixed(3)}`);
  ok("dwell≈0.4 → ~20% at bottom", close(bot / Ns, 0.2, 0.03), `${(bot / Ns).toFixed(3)}`);
}

console.log("5. pendulum dynamics (undamped invariants)");
{
  const pe = new Pendulum({});
  ok("theta0 matches Python", close(pe.theta0, ref.pendulum_theta0, 1e-9));
  ok("starts at theta0", close(pe.theta[0], pe.theta0, 1e-3));
  const at = (ph: number) => pe.theta[Math.floor(ph * pe.theta.length) % pe.theta.length];
  ok("quarter ~ bottom", close(at(0.25), 0, 3e-2), `${at(0.25)}`);
  ok("half ~ -theta0", close(at(0.5), -pe.theta0, 3e-2));
}

console.log("6. spring-mass (undamped)");
{
  const sm = new SpringMass({});
  ok("amp matches Python", close(sm.amp, ref.spring_amp, 1e-9));
  ok("starts at amplitude", close(sm.x[0], sm.amp, 1e-9));
  ok("half ~ -amp", close(sm.x[Math.floor(sm.x.length / 2)], -sm.amp, 1e-6));
}

console.log("7. new options");
{
  // slider rod_point
  const scMid = new SliderCrank({});
  const [A, B] = (scMid as any).state(0.3 * 2 * Math.PI);
  const mid: Vec = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  ok("rod_point default = midpoint", closeV(scMid.tracePoint(0.3) as Vec, [mid[0], mid[1]], 1e-9));
  const scA = new SliderCrank({ rod_point: [0, 0] });
  ok("rod_point [0,0] = crank end A", closeV(scA.tracePoint(0.3) as Vec, [A[0], A[1]], 1e-9));
  const scOff = new SliderCrank({ rod_point: [0.5, 0.5] });
  const pOff = scOff.tracePoint(0.3) as Vec;
  // perpendicular distance from line AB should equal offset 0.5
  const ab = sub(B, A); const L = norm(ab); const cross = Math.abs((pOff[0] - A[0]) * ab[1] - (pOff[1] - A[1]) * ab[0]) / L;
  ok("rod_point offset = perpendicular distance", close(cross, 0.5, 1e-9), `${cross}`);

  // internal vs external gear geometry + direction
  const ext = new GearPair({});
  const int = new GearPair({ internal: true });
  ok("external center dist = R1+R2", close(norm(ext.C2), ext.R1 + ext.R2, 1e-9));
  ok("internal center dist = R2-R1", close(norm(int.C2), int.R2 - int.R1, 1e-9));
  const dphi = 1e-4;
  const extRate = (ext.phase2(dphi) - ext.phase2(0)) / dphi;
  const intRate = (int.phase2(dphi) - int.phase2(0)) / dphi;
  ok("external gears counter-rotate (rate < 0)", extRate < 0, `${extRate}`);
  ok("internal gears co-rotate (rate > 0)", intRate > 0, `${intRate}`);
  ok("|ratio| = N1/N2 both", close(Math.abs(extRate), ext.N1 / ext.N2, 1e-6) && close(Math.abs(intRate), int.N1 / int.N2, 1e-6));

  // damping decays amplitude
  const pUn = new Pendulum({}); const pDa = new Pendulum({ damping: 0.15 });
  const ampLate = (arr: number[], a: number, b: number) => Math.max(...arr.slice(Math.floor(arr.length * a), Math.floor(arr.length * b)).map(Math.abs));
  ok("undamped pendulum amplitude steady",
    close(ampLate(pUn.theta, 0, 0.2), ampLate(pUn.theta, 0.8, 1), 5e-2));
  ok("damped pendulum amplitude decays",
    ampLate(pDa.theta, 0.7, 1) < 0.6 * ampLate(pDa.theta, 0, 0.3),
    `${ampLate(pDa.theta, 0.7, 1).toFixed(3)} vs ${ampLate(pDa.theta, 0, 0.3).toFixed(3)}`);
  const sDa = new SpringMass({ damping: 0.12 });
  ok("damped spring decays", ampLate(sDa.x, 0.7, 1) < 0.6 * ampLate(sDa.x, 0, 0.3));
}

console.log("8. Grashof classification");
{
  // ground, crank, coupler, rocker
  ok("default (4,1,3.5,3.5) is a crank-rocker", classify(4, 1, 3.5, 3.5) === "crank-rocker",
    classify(4, 1, 3.5, 3.5));
  ok("shortest = ground -> double-crank", classify(1, 3, 3.5, 3.5) === "double-crank",
    classify(1, 3, 3.5, 3.5));
  ok("shortest = coupler -> double-rocker", classify(3.5, 3, 1, 3.5) === "double-rocker",
    classify(3.5, 3, 1, 3.5));
  ok("shortest = rocker -> rocker-crank", classify(3.5, 3, 3.5, 1) === "rocker-crank",
    classify(3.5, 3, 3.5, 1));
  ok("s+l > p+q -> triple-rocker (non-Grashof)", classify(4, 3, 1.5, 1.5) === "triple-rocker",
    classify(4, 3, 1.5, 1.5));
  ok("s+l = p+q -> change-point", classify(3, 1, 2, 2) === "change-point", classify(3, 1, 2, 2));
}

console.log("9. limited-rotation four-bar (the 1.0 crash case)");
{
  // 1.0 threw out of bounds() for anything that could not assemble at all 96
  // sampled angles, killing the whole block. It must now rock instead.
  const nonGrashof = new FourBar({ ground: 4, crank: 3, coupler: 1.5, rocker: 1.5 });
  ok("non-Grashof four-bar constructs", true);
  ok("reports it cannot fully rotate", nonGrashof.range.full === false);
  ok("emits a note for the reader", nonGrashof.notes.length === 1, JSON.stringify(nonGrashof.notes));

  let threw = false, worstErr = 0;
  for (let i = 0; i <= 400; i++) {
    const ph = i / 400;
    try {
      const cmds = nonGrashof.commandsAt(ph);
      const finite = cmds.every((c) => JSON.stringify(c).indexOf("null") < 0);
      if (!finite) threw = true;
      // every pose must be a genuine assembly: |A-B| = coupler, |B-O4| = rocker
      const th = nonGrashof.angleAt(ph);
      const A: Vec = [nonGrashof.r2 * Math.cos(th), nonGrashof.r2 * Math.sin(th)];
      const B = (nonGrashof as any).state(th)[1] as Vec;
      worstErr = Math.max(worstErr,
        Math.abs(norm(sub(B, A)) - nonGrashof.r3),
        Math.abs(norm(sub(B, nonGrashof.O4)) - nonGrashof.r4));
    } catch { threw = true; }
  }
  ok("never throws across a full cycle", !threw);
  ok("every pose is a valid assembly", worstErr < 1e-6, `worst link-length error ${worstErr.toExponential(2)}`);
  ok("bounds() is finite", Object.values(nonGrashof.bounds()).flat().every((v) => Number.isFinite(v)));

  // rocking loops seamlessly: same pose at phase 0 and 1, and it reverses
  ok("phase 0 and 1 coincide (clean loop)",
    close(nonGrashof.angleAt(0), nonGrashof.angleAt(1), 1e-9));
  ok("motion actually reverses (rocks, not rotates)",
    nonGrashof.angleAt(0.25) > nonGrashof.angleAt(0) && nonGrashof.angleAt(0.75) < nonGrashof.angleAt(0.5));

  // closed-form range agrees with a brute-force scan of assemblable angles
  const g = 4, a = 3, b = 1.5, c = 1.5;
  const scan = feasibleArc((th) => {
    const d = Math.hypot(g - a * Math.cos(th), -a * Math.sin(th));
    return d <= b + c && d >= Math.abs(b - c);
  }, 20000);
  const exact = fourbarRange(g, a, b, c)!;
  // the scan may report the same arc wrapped past 2pi, so compare width and
  // mid-angle rather than raw endpoints
  const TAU2 = 2 * Math.PI;
  const wrapDiff = (x: number, y: number) => Math.abs(((x - y) % TAU2 + TAU2 + Math.PI) % TAU2 - Math.PI);
  ok("closed-form range matches numeric scan",
    close(exact.hi - exact.lo, scan!.hi - scan!.lo, 3e-3) &&
    wrapDiff((exact.lo + exact.hi) / 2, (scan!.lo + scan!.hi) / 2) < 3e-3,
    `exact [${exact.lo.toFixed(4)}, ${exact.hi.toFixed(4)}] scan [${scan!.lo.toFixed(4)}, ${scan!.hi.toFixed(4)}]`);

  // Grashof linkages must be untouched: still a full, linear revolution
  const cr = new FourBar({});
  ok("crank-rocker still rotates fully", cr.range.full === true);
  ok("crank-rocker angle is still linear in phase", close(cr.angleAt(0.25), Math.PI / 2, 1e-12));
  ok("crank-rocker emits no notes", cr.notes.length === 0);

  // truly impossible geometry still fails, but with a useful message
  let msg = "";
  try { new FourBar({ ground: 10, crank: 1, coupler: 1, rocker: 1 }); } catch (e) { msg = (e as Error).message; }
  ok("impossible four-bar throws", msg.length > 0);
  ok("...and the message says what to change", /longer coupler or rocker/.test(msg), msg);
  let msg2 = "";
  try { new FourBar({ crank: 0 }); } catch (e) { msg2 = (e as Error).message; }
  ok("zero-length link is rejected", /positive number/.test(msg2), msg2);
}

console.log("10. limited-rotation slider-crank");
{
  const short = new SliderCrank({ crank: 1, rod: 1.2, offset: 0.9 });   // rod < crank + |offset|
  ok("short-rod slider-crank constructs", short.range.full === false);
  ok("emits a note", short.notes.length === 1, JSON.stringify(short.notes));
  let bad = 0;
  for (let i = 0; i <= 400; i++) {
    const th = short.angleAt(i / 400);
    const [A, B] = (short as any).state(th) as [Vec, Vec];
    if (!Number.isFinite(B[0]) || Math.abs(norm(sub(B, A)) - short.L) > 1e-6) bad++;
  }
  ok("rod length is respected at every pose", bad === 0, `${bad} bad poses`);
  const okSlider = new SliderCrank({});
  ok("normal slider-crank unaffected", okSlider.range.full === true && okSlider.notes.length === 0);
  let msg = "";
  try { new SliderCrank({ crank: 1, rod: 0.2, offset: 5 }); } catch (e) { msg = (e as Error).message; }
  ok("unreachable track throws with guidance", /Rod must be at least/.test(msg), msg);
}

console.log("11. quick-return kinematics");
{
  const qr = new QuickReturn({});
  ok("quick-return constructs with defaults", true);
  // crank rotates fully → crank end traces a circle
  const [A0, B0, D0] = (qr as any).state(0);
  const [A1, B1, D1] = (qr as any).state(Math.PI / 2);
  ok("crank end distance = crank length @0", close(norm(A0), qr.crank, 1e-9), `${norm(A0)} vs ${qr.crank}`);
  ok("crank end distance = crank length @π/2", close(norm(A1), qr.crank, 1e-9), `${norm(A1)} vs ${qr.crank}`);
  // ram stays on guide (y = offset)
  ok("ram y = offset @0", close(D0[1], qr.offset, 1e-9));
  ok("ram y = offset @π/2", close(D1[1], qr.offset, 1e-9));
  // lever end distance from C = lever length
  ok("lever end B distance = lever @0", close(norm(sub(B0, qr.C)), qr.lever, 1e-9));
  ok("lever end B distance = lever @π/2", close(norm(sub(B1, qr.C)), qr.lever, 1e-9));
  // connecting rod length preserved
  ok("connecting rod @0", close(norm(sub(B0, D0)), qr.rod, 1e-6), `${norm(sub(B0, D0))} vs ${qr.rod}`);
  ok("connecting rod @π/2", close(norm(sub(B1, D1)), qr.rod, 1e-6), `${norm(sub(B1, D1))} vs ${qr.rod}`);
  // trace point on lever at frac position
  const [A0t, B0t, D0t, cp0] = (qr as any).state(0);
  const ab0 = sub(B0t, qr.C); const L0 = norm(ab0) || 1;
  const expectedCP = [qr.C[0] + (ab0[0] / L0) * qr.lever * qr.cpFrac, qr.C[1] + (ab0[1] / L0) * qr.lever * qr.cpFrac];
  ok("trace point on lever", closeV(cp0, expectedCP, 1e-9));
  // branch 2 places ram on opposite side
  const qr2 = new QuickReturn({ branch: 2 });
  const [D2] = (qr2 as any).state(0);
  ok("branch 2 ram x differs from branch 1",
    Math.abs(D2[0] - D0[0]) > 0.01, `${D2[0]} vs ${D0[0]}`);
  // invalid params rejected
  let msg = "";
  try { new QuickReturn({ crank: -1 }); } catch (e) { msg = (e as Error).message; }
  ok("negative crank rejected", /positive number/.test(msg), msg);
  msg = "";
  try { new QuickReturn({ lever: 0 }); } catch (e) { msg = (e as Error).message; }
  ok("zero lever rejected", /positive number/.test(msg), msg);
  // commands render and bounds are finite
  let finite = [0, 0.33, 0.66, 0.99].every((ph) => {
    const cmds = qr.commandsAt(ph);
    return cmds.length > 0 && Object.values(qr.bounds()).flat().every((v: number) => Number.isFinite(v));
  });
  ok("commandsAt and bounds finite", finite);
}

console.log("12. every mechanism reports notes and survives its own defaults");
{
  for (const type of ["fourbar", "slidercrank", "gears", "cam", "pendulum", "spring", "quickreturn"]) {
    const m = createMechanism({ type });
    const finite = [0, 0.33, 0.66, 0.99].every((ph) =>
      m.commandsAt(ph).length > 0 && Object.values(m.bounds()).flat().every((v) => Number.isFinite(v)));
    ok(`${type}: renders and has notes array`, finite && Array.isArray(m.notes));
  }
}

console.log(fails ? `\n${fails} CHECK(S) FAILED` : "\nALL CHECKS PASSED");
process.exit(fails ? 1 : 0);
