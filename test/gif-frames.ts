import { JSDOM } from "jsdom";
import * as fs from "fs";
const dom = new JSDOM("<!DOCTYPE html><body class='theme-light'></body>");
(global as any).document = dom.window.document;
(global as any).window = dom.window;
(global as any).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
(global as any).activeDocument = dom.window.document;
(global as any).activeWindow = dom.window;
import { createMechanism, MechSpec } from "../src/mechanisms";
import { Renderer } from "../src/render";
const SVGNS = "http://www.w3.org/2000/svg";

const SET: { name: string; spec: MechSpec }[] = [
  { name: "fourbar", spec: { type: "fourbar", caption: "" } },
  { name: "slidercrank", spec: { type: "slidercrank" } },
  { name: "gears", spec: { type: "gears" } },
  { name: "cam", spec: { type: "cam", dwell: 0.25 } },
  { name: "pendulum", spec: { type: "pendulum", theta0: 75 } },
  { name: "spring", spec: { type: "spring" } },
];
const F = 30, W = 300;
for (const { name, spec } of SET) {
  const dir = `${__dirname}/frames/${name}`;
  fs.mkdirSync(dir, { recursive: true });
  const mech = createMechanism(spec);
  const svg = document.createElementNS(SVGNS, "svg") as unknown as SVGSVGElement;
  const r = new Renderer(svg, mech, { shimmer: 0, roughness: 1.2, strokeWidth: 4, traceColor: mech.traceColor });
  const vb = r.viewBox;
  svg.setAttribute("xmlns", SVGNS);
  svg.setAttribute("width", `${W}`);
  svg.setAttribute("height", `${Math.round(W * vb.h / vb.w)}`);
  for (let i = 0; i < F; i++) {
    r.drawFrame(i / F, i);
    fs.writeFileSync(`${dir}/${String(i).padStart(3, "0")}.svg`, svg.outerHTML);
  }
  console.log("frames:", name);
}
