// Renders DrawCmd[] into an <svg> using rough.js for the hand-drawn look.
// All drawing happens in a scaled "render space" (~680 units across) because
// rough.js's roughness/randomness/fill parameters are tuned for pixel-scale
// coordinates, not the small data-unit coordinates the mechanisms use.
import rough from "roughjs";
import { Options } from "roughjs/bin/core";
import { Vec } from "./geometry";
import { DrawCmd, Color } from "./commands";
import { Mechanism } from "./mechanisms";

const SVGNS = "http://www.w3.org/2000/svg";
const RENDER_DIAG = 680; // target scene diagonal in render units

export interface RenderOpts {
  shimmer: number;
  roughness: number;
  strokeWidth: number; // baseline = 4
  traceColor: Color;
  trace?: boolean;     // show the path (default true)
  accent?: string;     // override the primary (blue) color, e.g. "#e64980"
}

interface Accent { stroke: string; fill: string; }
interface Palette {
  ink: string; paper: string; grey: string;
  accent: Record<string, Accent>;
}

function isDark(): boolean {
  return activeDocument.body.classList.contains("theme-dark");
}

// Read theme variables from document.body (reliably themed) with theme-aware
// fallbacks, and pick accent colors that stay legible on each background.
function palette(dark: boolean): Palette {
  const cs = activeWindow.getComputedStyle(activeDocument.body);
  const v = (name: string, fb: string) => (cs.getPropertyValue(name).trim() || fb);
  return {
    ink: v("--text-normal", dark ? "#dcddde" : "#1e1e1e"),
    paper: v("--background-primary", dark ? "#1e1e1e" : "#ffffff"),
    grey: v("--text-faint", dark ? "#5c5c5c" : "#9aa0a6"),
    accent: dark
      ? {
          blue: { stroke: "#4dabf7", fill: "#4dabf755" },
          green: { stroke: "#51cf66", fill: "#51cf6655" },
          red: { stroke: "#ff922b", fill: "#ff922b" },
        }
      : {
          blue: { stroke: "#1971c2", fill: "#4dabf755" },
          green: { stroke: "#2f9e44", fill: "#40c05755" },
          red: { stroke: "#e8590c", fill: "#e8590c" },
        },
  };
}

export class Renderer {
  private rc: ReturnType<typeof rough.svg>;
  private pal!: Palette;
  private dark: boolean;
  private S: number;
  private amp: number; private pinR: number; private groundS: number;
  private springW: number; private dotR: number;
  private trace: (Vec | null)[] = [];
  viewBox: { x: number; y: number; w: number; h: number };

  constructor(private svg: SVGSVGElement, private mech: Mechanism, private opts: RenderOpts) {
    this.rc = rough.svg(svg);
    this.dark = isDark();
    this.setPalette();
    const b = mech.bounds();
    const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
    const diag = Math.hypot(w, h) || 1;
    this.S = RENDER_DIAG / diag;            // scale data -> render units
    const pad = 0.10 * RENDER_DIAG;
    this.amp = 0.006 * RENDER_DIAG;
    this.pinR = this.amp * 2.6; this.groundS = this.amp * 5.5;
    this.springW = this.amp * 7; this.dotR = this.amp * 1.9;
    this.viewBox = {
      x: b.min[0] * this.S - pad, y: -b.max[1] * this.S - pad,
      w: w * this.S + 2 * pad, h: h * this.S + 2 * pad,
    };
    svg.setAttribute("viewBox", `${this.viewBox.x} ${this.viewBox.y} ${this.viewBox.w} ${this.viewBox.h}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    const N = 240;
    for (let i = 0; i < N; i++) this.trace.push(mech.tracePoint(i / N));
  }

  // data point -> render coords (y flipped)
  private P(p: Vec): Vec { return [p[0] * this.S, -p[1] * this.S]; }

  private setPalette() {
    this.pal = palette(this.dark);
    if (this.opts.accent) {
      const a = this.opts.accent;
      const fill = /^#[0-9a-fA-F]{6}$/.test(a) ? a + "66" : a;
      this.pal.accent.blue = { stroke: a, fill };
    }
  }
  private strokeOf(c: Color): string {
    return c in this.pal.accent ? this.pal.accent[c].stroke : c === "grey" ? this.pal.grey : this.pal.ink;
  }
  private fillOf(c: Color): string {
    if (c === "plate") return this.dark ? "rgba(173,181,189,0.20)" : "rgba(73,80,87,0.13)";
    return c in this.pal.accent ? this.pal.accent[c].fill : c === "paper" ? this.pal.paper : this.pal.ink;
  }

  private seed(idx: number, frame: number): number {
    return 1000 + idx * 7 + Math.floor(frame * this.opts.shimmer);
  }
  private base(idx: number, frame: number, color: Color, lw: number): Options {
    return {
      stroke: this.strokeOf(color), strokeWidth: lw * (this.opts.strokeWidth / 4) * 1.15,
      roughness: this.opts.roughness, bowing: 1, seed: this.seed(idx, frame),
    };
  }

  private svgLine(p: Vec, q: Vec, stroke: string, dash = false) {
    const a = this.P(p), b = this.P(q);
    const el = activeDocument.createElementNS(SVGNS, "line");
    el.setAttribute("x1", `${a[0]}`); el.setAttribute("y1", `${a[1]}`);
    el.setAttribute("x2", `${b[0]}`); el.setAttribute("y2", `${b[1]}`);
    el.setAttribute("stroke", stroke); el.setAttribute("stroke-width", `${this.amp * 0.5}`);
    if (dash) el.setAttribute("stroke-dasharray", `${this.amp * 3} ${this.amp * 2.4}`);
    el.setAttribute("stroke-linecap", "round");
    this.svg.appendChild(el);
  }
  private polyline(pts: Vec[], stroke: string, width: number, opacity = 1) {
    const el = activeDocument.createElementNS(SVGNS, "polyline");
    el.setAttribute("points", pts.map((p) => { const f = this.P(p); return `${f[0]},${f[1]}`; }).join(" "));
    el.setAttribute("fill", "none"); el.setAttribute("stroke", stroke);
    el.setAttribute("stroke-width", `${width}`); el.setAttribute("stroke-linecap", "round");
    el.setAttribute("stroke-linejoin", "round"); el.setAttribute("opacity", `${opacity}`);
    this.svg.appendChild(el);
  }

  private drawCmd(c: DrawCmd, idx: number, frame: number) {
    switch (c.kind) {
      case "link": {
        const a = this.P(c.p), b = this.P(c.q);
        this.svg.appendChild(this.rc.line(a[0], a[1], b[0], b[1], this.base(idx, frame, c.color, c.lw)));
        break;
      }
      case "circle": {
        const a = this.P(c.c); const opt: Options = this.base(idx, frame, c.color, c.lw);
        if (c.fill) { opt.fill = this.fillOf(c.fill); opt.fillStyle = "solid"; }
        this.svg.appendChild(this.rc.circle(a[0], a[1], 2 * c.r * this.S, opt));
        break;
      }
      case "path": {
        const pts = c.points.map((p) => this.P(p)) as [number, number][];
        const opt: Options = this.base(idx, frame, c.color, c.lw);
        if (c.fill) { opt.fill = this.fillOf(c.fill); opt.fillStyle = "solid"; }
        this.svg.appendChild(c.closed ? this.rc.polygon(pts, opt) : this.rc.linearPath(pts, opt));
        break;
      }
      case "pin": {
        const a = this.P(c.p); const opt: Options = this.base(idx, frame, c.color, 2.4);
        opt.fill = this.pal.paper; opt.fillStyle = "solid";
        this.svg.appendChild(this.rc.circle(a[0], a[1], 2 * this.pinR, opt));
        break;
      }
      case "ground": {
        const a = this.P(c.p); const opt: Options = this.base(idx, frame, c.color, 2.4);
        opt.fill = this.pal.paper; opt.fillStyle = "solid";
        this.svg.appendChild(this.rc.circle(a[0], a[1], 2 * this.pinR, opt));
        const s = this.groundS, baseY = a[1] + s * 1.5;
        const tri: [number, number][] = [[a[0] - s, baseY], [a[0] + s, baseY], [a[0], a[1]]];
        this.svg.appendChild(this.rc.polygon(tri, this.base(idx, frame, c.color, 2)));
        for (let i = 0; i < 5; i++) {
          const x = a[0] - s + i * (2 * s / 4);
          const el = activeDocument.createElementNS(SVGNS, "line");
          el.setAttribute("x1", `${x}`); el.setAttribute("y1", `${baseY}`);
          el.setAttribute("x2", `${x - s * 0.55}`); el.setAttribute("y2", `${baseY + s * 0.7}`);
          el.setAttribute("stroke", this.strokeOf(c.color)); el.setAttribute("stroke-width", `${this.amp * 0.45}`);
          el.setAttribute("stroke-linecap", "round");
          this.svg.appendChild(el);
        }
        break;
      }
      case "spring": {
        const p = this.P(c.p), q = this.P(c.q);
        const v: Vec = [q[0] - p[0], q[1] - p[1]];
        const L = Math.hypot(v[0], v[1]) || 1; const tx: Vec = [v[0] / L, v[1] / L];
        const nx: Vec = [-tx[1], tx[0]]; const lead = 0.14; const nz = c.coils * 2;
        const pts: Vec[] = [p];
        for (let i = 0; i <= nz; i++) {
          const f = lead + (1 - 2 * lead) * i / nz;
          const side = (i === 0 || i === nz) ? 0 : (i % 2 === 0 ? this.springW : -this.springW);
          pts.push([p[0] + f * L * tx[0] + side * nx[0], p[1] + f * L * tx[1] + side * nx[1]]);
        }
        pts.push(q);
        const el = activeDocument.createElementNS(SVGNS, "polyline");
        el.setAttribute("points", pts.map((pp) => `${pp[0]},${pp[1]}`).join(" "));
        el.setAttribute("fill", "none"); el.setAttribute("stroke", this.strokeOf(c.color));
        el.setAttribute("stroke-width", `${2.6 * (this.opts.strokeWidth / 4) * 1.15}`);
        el.setAttribute("stroke-linecap", "round"); el.setAttribute("stroke-linejoin", "round");
        this.svg.appendChild(el);
        break;
      }
      case "block": {
        const sc = this.P(c.center); const w = c.w * this.S, h = c.h * this.S;
        const opt: Options = this.base(idx, frame, c.color, 3);
        opt.fill = c.fill ? this.fillOf(c.fill) : this.pal.paper; opt.fillStyle = "solid";
        this.svg.appendChild(this.rc.rectangle(sc[0] - w / 2, sc[1] - h / 2, w, h, opt));
        break;
      }
      case "dot": {
        const a = this.P(c.p);
        this.svg.appendChild(this.rc.circle(a[0], a[1], 2 * this.dotR,
          { fill: this.strokeOf(c.color), fillStyle: "solid", stroke: this.pal.paper, strokeWidth: 1.6, roughness: 0.6, seed: 42 }));
        break;
      }
      case "guide":
        this.svgLine(c.p, c.q, this.pal.grey, true);
        break;
    }
  }

  drawFrame(phase: number, frame: number) {
    // re-read palette if the user toggled the theme
    const nowDark = isDark();
    if (nowDark !== this.dark) { this.dark = nowDark; this.setPalette(); }

    while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);
    const showTrace = this.opts.trace !== false;
    const hasTrace = showTrace && this.trace.some((t) => t);
    if (hasTrace) {
      const full = this.trace.filter((t): t is Vec => !!t);
      this.polyline(full, this.strokeOf(this.opts.traceColor), this.amp * 0.9, 0.22);
      const upto = Math.max(1, Math.floor(phase * this.trace.length));
      const part = this.trace.slice(0, upto).filter((t): t is Vec => !!t);
      if (part.length > 1) this.polyline(part, this.strokeOf(this.opts.traceColor), this.amp * 1.8, 1);
    }
    this.mech.commandsAt(phase).forEach((c, i) => this.drawCmd(c, i, frame));
  }
}
