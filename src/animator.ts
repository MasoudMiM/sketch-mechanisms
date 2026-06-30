// Playback + Obsidian lifecycle. MarkdownRenderChild ensures the animation
// loop is cancelled when the block scrolls out of the DOM (Obsidian removes
// off-screen rendered blocks), preventing leaked requestAnimationFrame loops.
import { MarkdownRenderChild } from "obsidian";
import { Mechanism } from "./mechanisms";
import { Renderer, RenderOpts } from "./render";

export interface PlaybackOpts extends RenderOpts {
  speed: number;
  autoplay: boolean;
  size?: number;
  caption?: string;
}

const BASE_PERIOD_MS = 4000;
const SVGNS = "http://www.w3.org/2000/svg";

export class MechanismRenderChild extends MarkdownRenderChild {
  private raf = 0; private startTime = 0; private pausedAt = 0;
  private paused = false; private frame = 0; private lastDraw = 0;
  private renderer!: Renderer; private svg!: SVGSVGElement;

  constructor(containerEl: HTMLElement, private mech: Mechanism, private opts: PlaybackOpts) {
    super(containerEl);
  }

  onload(): void {
    const wrap = this.containerEl.createDiv({ cls: "sketch-mech-container" });
    if (this.opts.size && Number.isFinite(this.opts.size)) {
      wrap.style.setProperty("--smech-width", `${this.opts.size}px`);
    }
    this.svg = activeDocument.createElementNS(SVGNS, "svg");
    this.svg.setAttribute("width", "100%");
    wrap.appendChild(this.svg);
    if (this.opts.caption) wrap.createDiv({ cls: "sketch-mech-caption", text: this.opts.caption });

    this.renderer = new Renderer(this.svg, this.mech, this.opts);
    const vb = this.renderer.viewBox;
    this.svg.setAttribute("height", `${Math.round(440 * vb.h / vb.w)}`);
    this.svg.setAttribute("role", "img");

    const reduced = activeWindow.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.svg.addEventListener("click", () => this.toggle());
    if (this.opts.autoplay && !reduced) this.play();
    else { this.paused = true; this.renderer.drawFrame(0, 0); }
  }

  private play(): void {
    this.paused = false;
    this.startTime = performance.now() - this.pausedAt;
    this.raf = window.requestAnimationFrame(this.tick);
  }

  private toggle(): void {
    if (this.paused) { this.play(); return; }
    this.paused = true;
    this.pausedAt = performance.now() - this.startTime;
    window.cancelAnimationFrame(this.raf);
  }

  private tick = (now: number): void => {
    if (this.paused) return;
    if (now - this.lastDraw >= 33) {           // throttle ~30 fps
      const dur = BASE_PERIOD_MS / Math.max(0.05, this.opts.speed);
      const phase = (((now - this.startTime) / dur) % 1 + 1) % 1;
      this.renderer.drawFrame(phase, this.frame++);
      this.lastDraw = now;
    }
    this.raf = window.requestAnimationFrame(this.tick);
  };

  onunload(): void {
    window.cancelAnimationFrame(this.raf);
  }
}
