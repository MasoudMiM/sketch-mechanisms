import { JSDOM } from "jsdom";
import * as fs from "fs";
const dom = new JSDOM("<!DOCTYPE html><body></body>");
(global as any).document = dom.window.document;
(global as any).window = dom.window;
(global as any).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
(global as any).activeDocument = dom.window.document;
(global as any).activeWindow = dom.window;
import { FourBar } from "../src/mechanisms";
import { Renderer } from "../src/render";
const SVGNS = "http://www.w3.org/2000/svg";
fs.mkdirSync(__dirname + "/svg", { recursive: true });
for (const dark of [false, true]) {
  document.body.className = dark ? "theme-dark" : "theme-light";
  const svg = document.createElementNS(SVGNS, "svg") as unknown as SVGSVGElement;
  const r = new Renderer(svg, new FourBar({}), { shimmer: 0, roughness: 1.2, strokeWidth: 4, traceColor: "red" });
  const vb = r.viewBox;
  svg.setAttribute("xmlns", SVGNS); svg.setAttribute("width", "440");
  svg.setAttribute("height", `${Math.round(440 * vb.h / vb.w)}`);
  const bg = document.createElementNS(SVGNS, "rect");
  bg.setAttribute("x", `${vb.x}`); bg.setAttribute("y", `${vb.y}`);
  bg.setAttribute("width", `${vb.w}`); bg.setAttribute("height", `${vb.h}`);
  bg.setAttribute("fill", dark ? "#1e1e1e" : "#ffffff");
  r.drawFrame(0.18, 0);
  svg.insertBefore(bg, svg.firstChild);
  fs.writeFileSync(`${__dirname}/svg/theme_${dark ? "dark" : "light"}.svg`, svg.outerHTML);
  console.log("wrote theme_" + (dark ? "dark" : "light"));
}
