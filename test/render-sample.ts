// Renders each mechanism through the REAL Renderer (render.ts) under jsdom,
// writing standalone SVG files for visual inspection.
import { JSDOM } from "jsdom";
import * as fs from "fs";

const dom = new JSDOM("<!DOCTYPE html><body></body>");
(global as any).document = dom.window.document;
(global as any).window = dom.window;
(global as any).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
(global as any).activeDocument = dom.window.document;
(global as any).activeWindow = dom.window;

// import AFTER globals exist
import { REGISTRY } from "../src/mechanisms";
import { Renderer } from "../src/render";

const SVGNS = "http://www.w3.org/2000/svg";
const outDir = __dirname + "/svg";
fs.mkdirSync(outDir, { recursive: true });

const phaseFor: Record<string, number> = {
  fourbar: 0.18, slidercrank: 0.2, gears: 0.13, cam: 0.3, pendulum: 0.12, spring: 0.0,
};

for (const [name, Cls] of Object.entries(REGISTRY)) {
  const mech = new Cls({});
  const svg = document.createElementNS(SVGNS, "svg") as unknown as SVGSVGElement;
  const r = new Renderer(svg, mech, { shimmer: 0, roughness: 1.2, strokeWidth: 4, traceColor: mech.traceColor });
  const vb = r.viewBox;
  svg.setAttribute("xmlns", SVGNS);
  svg.setAttribute("width", "440");
  svg.setAttribute("height", `${Math.round(440 * vb.h / vb.w)}`);
  // white background for inspection
  const bg = document.createElementNS(SVGNS, "rect");
  bg.setAttribute("x", `${vb.x}`); bg.setAttribute("y", `${vb.y}`);
  bg.setAttribute("width", `${vb.w}`); bg.setAttribute("height", `${vb.h}`);
  bg.setAttribute("fill", "#ffffff");
  r.drawFrame(phaseFor[name] ?? 0.2, 0);
  svg.insertBefore(bg, svg.firstChild);
  fs.writeFileSync(`${outDir}/${name}.svg`, svg.outerHTML);
  console.log("wrote", `${name}.svg`);
}
