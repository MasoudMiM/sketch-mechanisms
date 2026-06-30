import * as fs from "fs";
import { Vec, sub, norm } from "../src/geometry";
import { FourBar, SliderCrank, GearPair, Cam, Pendulum, SpringMass } from "../src/mechanisms";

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

console.log(fails ? `\n${fails} CHECK(S) FAILED` : "\nALL CHECKS PASSED");
process.exit(fails ? 1 : 0);
