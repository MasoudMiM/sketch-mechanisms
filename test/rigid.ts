// Renderer-level checks for the 1.1 caching work, under jsdom:
//   1. the SVG transform used for rigid bodies reproduces the data-space rotation
//   2. unchanged commands re-use their DOM node instead of being regenerated
//   3. caching does not change what is drawn
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!DOCTYPE html><body class='theme-light'></body>");
(global as any).document = dom.window.document;
(global as any).window = dom.window;
(global as any).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
(global as any).activeDocument = dom.window.document;
(global as any).activeWindow = dom.window;

import { Vec, rotateAbout } from "../src/geometry";
import { createMechanism, MechSpec } from "../src/mechanisms";
import { Renderer } from "../src/render";

const SVGNS = "http://www.w3.org/2000/svg";
let fails = 0;
const ok = (name: string, cond: boolean, extra = "") => {
  console.log(`  [${cond ? "PASS" : "FAIL"}] ${name}${cond ? "" : "  " + extra}`);
  if (!cond) fails++;
};
const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

function makeRenderer(spec: MechSpec, shimmer = 0) {
  const mech = createMechanism(spec);
  const svg = document.createElementNS(SVGNS, "svg") as unknown as SVGSVGElement;
  const r = new Renderer(svg, mech, { shimmer, roughness: 1.2, strokeWidth: 4, traceColor: mech.traceColor });
  return { mech, svg, r };
}

console.log("1. rigid transform reproduces the data-space rotation");
{
  const { r } = makeRenderer({ type: "cam" });
  const P = (p: Vec): Vec => (r as any).P(p);
  const cases: { p: Vec; c: Vec; a: number }[] = [
    { p: [1, 0], c: [0, 0], a: Math.PI / 2 },
    { p: [2, -1], c: [0, 0], a: -0.7 },
    { p: [0.4, 1.9], c: [1.2, -0.3], a: 2.4 },
    { p: [-3, 0.5], c: [0.7, 0.7], a: 5.1 },
  ];
  for (const { p, c, a } of cases) {
    // what the renderer emits, e.g. "rotate(-90 0 0)"
    const t: string = (r as any).rigidTransform(c, a);
    const m = /^rotate\(([-\d.e]+) ([-\d.e]+) ([-\d.e]+)\)$/.exec(t);
    if (!m) { ok(`transform parses (${t})`, false); continue; }
    const deg = parseFloat(m[1]), cx = parseFloat(m[2]), cy = parseFloat(m[3]);
    // apply the SVG rotate matrix (y-down, clockwise-positive) to the base point
    const base = P(p);
    const rad = (deg * Math.PI) / 180, cs = Math.cos(rad), sn = Math.sin(rad);
    const dx = base[0] - cx, dy = base[1] - cy;
    const got: Vec = [cx + dx * cs - dy * sn, cy + dx * sn + dy * cs];
    // ground truth: rotate in data space first, then map to render space
    const want = P(rotateAbout(p, c, a));
    ok(`rotate a=${a.toFixed(2)} about [${c}]`,
      close(got[0], want[0], 1e-9) && close(got[1], want[1], 1e-9),
      `got ${got.map((v) => v.toFixed(3))} want ${want.map((v) => v.toFixed(3))}`);
  }
}

console.log("2. rigid outlines match the pre-refactor geometry exactly");
{
  // Ground truth = the original per-frame outline builders, called directly.
  // If the rigid/base representation drifted from them, the drawing changed.
  const gearCase = (spec: MechSpec) => {
    const mech: any = createMechanism(spec);
    let worst = 0, checked = 0;
    for (const phase of [0.0, 0.17, 0.5, 0.83]) {
      const phi = phase * 2 * Math.PI, phi2 = mech.phase2(phi);
      const cmds = mech.commandsAt(phase).filter((c: any) => c.kind === "path" && c.rigid);
      const truth = [
        mech.outline(mech.C1, mech.R1, mech.N1, phi),
        mech.outline(mech.C2, mech.R2, mech.N2, phi2, mech.internal),
      ];
      cmds.forEach((c: any, k: number) => {
        const got = c.points.map((p: Vec) => rotateAbout(p, c.rigid.c, c.rigid.a));
        got.forEach((p: Vec, i: number) => {
          worst = Math.max(worst, Math.hypot(p[0] - truth[k][i][0], p[1] - truth[k][i][1]));
        });
        checked++;
      });
    }
    ok(`gears${spec.internal ? " (internal)" : ""}: outline matches original builder`,
      checked === 8 && worst < 1e-12, `checked ${checked}, worst ${worst.toExponential(2)}`);
  };
  gearCase({ type: "gears" });
  gearCase({ type: "gears", internal: true });

  const cam: any = createMechanism({ type: "cam", dwell: 0.3 });
  let worst = 0, checked = 0;
  for (const phase of [0.0, 0.17, 0.5, 0.83]) {
    const theta = phase * 2 * Math.PI;
    const truth = cam.outline(theta);
    for (const c of cam.commandsAt(phase).filter((c: any) => c.kind === "path" && c.rigid)) {
      c.points.map((p: Vec) => rotateAbout(p, c.rigid.c, c.rigid.a)).forEach((p: Vec, i: number) => {
        worst = Math.max(worst, Math.hypot(p[0] - truth[i][0], p[1] - truth[i][1]));
      });
      checked++;
    }
  }
  ok("cam: profile matches original builder", checked === 4 && worst < 1e-12,
    `checked ${checked}, worst ${worst.toExponential(2)}`);
}

console.log("3. unchanged commands re-use their DOM node");
{
  const { svg, r } = makeRenderer({ type: "gears" });
  r.drawFrame(0.10, 0);
  const first = Array.from(svg.children);
  r.drawFrame(0.35, 1);
  const second = Array.from(svg.children);
  ok("same node count across frames", first.length === second.length, `${first.length} vs ${second.length}`);
  const reused = second.filter((n) => first.includes(n)).length;
  // only the two rotating marker spokes actually move; everything else re-uses
  ok("only genuinely-changed commands are rebuilt", reused === second.length - 2,
    `${reused}/${second.length} re-used`);
  const rigidFirst = first.filter((n) => n.hasAttribute("transform"));
  const rigidSecond = second.filter((n) => n.hasAttribute("transform"));
  ok("the two expensive gear outlines are re-used",
    rigidSecond.length === 2 && rigidSecond.every((n) => rigidFirst.includes(n)));

  // shimmer must defeat the cache: strokes have to re-roll every frame
  const lively = makeRenderer({ type: "gears" }, 1);
  lively.r.drawFrame(0.1, 0);
  const l1 = Array.from(lively.svg.children);
  lively.r.drawFrame(0.1, 1);
  const l2 = Array.from(lively.svg.children);
  ok("shimmer=1 bypasses the cache", l2.filter((n) => l1.includes(n)).length === 0);
}

console.log("4. caching does not change the drawing");
{
  for (const spec of [{ type: "gears" }, { type: "cam" }, { type: "fourbar" }, { type: "slidercrank" }] as MechSpec[]) {
    const warm = makeRenderer(spec);
    for (let i = 0; i < 12; i++) warm.r.drawFrame(i / 12, i);   // build up cache state
    warm.r.drawFrame(0.4, 12);
    const cold = makeRenderer(spec);
    cold.r.drawFrame(0.4, 0);                                    // fresh, nothing cached
    ok(`${spec.type}${spec.internal ? " (internal)" : ""}: warm frame identical to cold frame`,
      warm.svg.innerHTML === cold.svg.innerHTML);
  }
}

console.log(fails ? `\n${fails} CHECK(S) FAILED` : "\nALL CHECKS PASSED");
process.exit(fails ? 1 : 0);
