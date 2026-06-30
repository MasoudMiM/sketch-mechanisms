import { JSDOM } from "jsdom";
import * as fs from "fs";
const dom = new JSDOM("<!DOCTYPE html><body class='theme-light'></body>");
(global as any).document = dom.window.document;
(global as any).window = dom.window;
(global as any).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
import { GearPair, Cam, SliderCrank, FourBar, Pendulum } from "../src/mechanisms";
import { Renderer, RenderOpts } from "../src/render";
const SVGNS = "http://www.w3.org/2000/svg";
fs.mkdirSync(__dirname + "/svg", { recursive: true });
function render(name: string, mech: any, phase: number, opts: Partial<RenderOpts> = {}) {
  const svg = document.createElementNS(SVGNS, "svg") as unknown as SVGSVGElement;
  const r = new Renderer(svg, mech, { shimmer: 0, roughness: 1.2, strokeWidth: 4, traceColor: mech.traceColor, ...opts });
  const vb = r.viewBox;
  svg.setAttribute("xmlns", SVGNS); svg.setAttribute("width", "460");
  svg.setAttribute("height", `${Math.round(460 * vb.h / vb.w)}`);
  const bg = document.createElementNS(SVGNS, "rect");
  bg.setAttribute("x", `${vb.x}`); bg.setAttribute("y", `${vb.y}`);
  bg.setAttribute("width", `${vb.w}`); bg.setAttribute("height", `${vb.h}`); bg.setAttribute("fill", "#ffffff");
  r.drawFrame(phase, 0); svg.insertBefore(bg, svg.firstChild);
  fs.writeFileSync(`${__dirname}/svg/${name}.svg`, svg.outerHTML);
  console.log("wrote", name);
}
render("internal_gear", new GearPair({ teeth1: 9, teeth2: 22, internal: true }), 0.05);
render("cam_dwell", new Cam({ dwell: 0.4, profile: "cycloidal", lift: 1.1 }), 0.32);
render("slider_rodpoint", new SliderCrank({ rod_point: [0.3, 0.6] }), 0.2);
render("fourbar_accent", new FourBar({}), 0.18, { accent: "#e64980", trace: false });
render("pendulum_damped", new Pendulum({ damping: 0.12, theta0: 80 }), 0.0);
