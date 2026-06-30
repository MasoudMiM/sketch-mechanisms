import { JSDOM } from "jsdom";
const dom = new JSDOM("<!DOCTYPE html><body></body>");
(global as any).document = dom.window.document;
(global as any).window = dom.window;
(global as any).getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
(global as any).activeDocument = dom.window.document;
(global as any).activeWindow = dom.window;
import { FourBar } from "../src/mechanisms";
import { Renderer } from "../src/render";
const SVGNS = "http://www.w3.org/2000/svg";
function frameHTML(shimmer: number, frame: number): string {
  const svg = document.createElementNS(SVGNS, "svg") as unknown as SVGSVGElement;
  const r = new Renderer(svg, new FourBar({}), { shimmer, roughness: 1.2, strokeWidth: 4, traceColor: "red" });
  r.drawFrame(0.2, frame);   // SAME phase, different frame
  return svg.innerHTML;
}
const stable0 = frameHTML(0, 0), stable1 = frameHTML(0, 1);
const lively0 = frameHTML(1, 0), lively1 = frameHTML(1, 1);
let fails = 0;
const ok = (n: string, c: boolean) => { console.log(`  [${c ? "PASS" : "FAIL"}] ${n}`); if (!c) fails++; };
ok("shimmer=0: identical strokes across frames (stable)", stable0 === stable1);
ok("shimmer=1: strokes differ across frames (lively)", lively0 !== lively1);
console.log(fails ? "\nFAILED" : "\nALL PASSED");
process.exit(fails ? 1 : 0);
