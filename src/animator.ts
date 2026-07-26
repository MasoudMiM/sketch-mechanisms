// Playback + Obsidian lifecycle. MarkdownRenderChild ensures the animation
// loop is cancelled when the block scrolls out of the DOM (Obsidian removes
// off-screen rendered blocks), preventing leaked requestAnimationFrame loops.
//
// Beyond that, playback is suspended whenever the drawing cannot be seen: off
// screen (IntersectionObserver) or in a hidden tab/window. A note holding a
// dozen mechanisms should not keep a laptop warm while you read the text.
import { MarkdownRenderChild } from "obsidian";
import { Mechanism } from "./mechanisms";
import { Renderer, RenderOpts } from "./render";

export interface PlaybackOpts extends RenderOpts {
  speed: number;
  autoplay: boolean;
  size?: number;
  caption?: string;
  /** Short description of the drawing, for screen readers. */
  describe?: string;
  /** Remarks from the mechanism (e.g. "the crank rocks instead of rotating"). */
  notes?: string[];
  /** Suspend playback while the drawing is off screen (default true). */
  pauseOffscreen?: boolean;
}

const BASE_PERIOD_MS = 4000;
const SVGNS = "http://www.w3.org/2000/svg";
const DEFAULT_SIZE = 440;

export class MechanismRenderChild extends MarkdownRenderChild {
  private raf = 0;
  private startedAt = 0;
  private elapsed = 0;          // animation time consumed so far, ms
  private running = false;
  private userPaused = false;   // explicit play/pause by the reader
  private onScreen = true;      // visibility of the block itself
  private frame = 0;
  private lastDraw = 0;
  private renderer!: Renderer;
  private svg!: SVGSVGElement;
  private wrap!: HTMLElement;
  private win!: Window;
  private observer?: IntersectionObserver;
  private reduced!: MediaQueryList;

  constructor(containerEl: HTMLElement, private mech: Mechanism, private opts: PlaybackOpts) {
    super(containerEl);
  }

  onload(): void {
    // use the window this block actually lives in, so pop-out windows animate
    this.win = this.containerEl.win;
    const doc = this.containerEl.doc;

    this.wrap = this.containerEl.createDiv({ cls: "sketch-mech-container" });
    const size = this.opts.size && Number.isFinite(this.opts.size) ? this.opts.size : DEFAULT_SIZE;
    this.wrap.style.setProperty("--smech-width", `${size}px`);

    this.svg = doc.createElementNS(SVGNS, "svg");
    this.svg.setAttribute("width", "100%");
    this.wrap.appendChild(this.svg);

    if (this.opts.caption) this.wrap.createDiv({ cls: "sketch-mech-caption", text: this.opts.caption });
    for (const note of this.opts.notes ?? []) {
      this.wrap.createDiv({ cls: "sketch-mech-note", text: note });
    }

    this.renderer = new Renderer(this.svg, this.mech, this.opts);
    const vb = this.renderer.viewBox;
    this.svg.setAttribute("height", `${Math.round(size * vb.h / vb.w)}`);

    // accessibility: the drawing is an image, the wrapper is the play/pause control
    const desc = this.opts.describe ?? "mechanism";
    this.svg.setAttribute("role", "img");
    this.svg.setAttribute("aria-label", `Animated ${desc}`);
    this.wrap.setAttr("tabindex", "0");
    this.wrap.setAttr("role", "button");
    this.wrap.setAttr("aria-label", `${desc} animation: play or pause`);

    this.registerDomEvent(this.wrap, "click", () => this.toggle());
    this.registerDomEvent(this.wrap, "keydown", (ev: KeyboardEvent) => {
      if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); this.toggle(); }
    });
    this.registerDomEvent(doc, "visibilitychange", () => this.sync());

    this.reduced = this.win.matchMedia("(prefers-reduced-motion: reduce)");
    this.userPaused = !this.opts.autoplay;

    // Window here is the plain DOM Window type, which does not carry the
    // IntersectionObserver constructor; look it up on the pop-out window so the
    // observer belongs to the right document.
    const IO = (this.win as unknown as { IntersectionObserver?: typeof IntersectionObserver })
      .IntersectionObserver;
    if (this.opts.pauseOffscreen !== false && IO) {
      this.onScreen = false;   // until the observer tells us otherwise
      const observer = new IO((entries) => {
        this.onScreen = entries.some((e) => e.isIntersecting);
        this.sync();
      }, { rootMargin: "120px" });
      observer.observe(this.wrap);
      this.observer = observer;
    }

    this.renderer.drawFrame(0, 0);   // always show something immediately
    this.sync();
  }

  /** Should we be animating right now? */
  private get shouldRun(): boolean {
    return !this.userPaused && this.onScreen && !this.reduced.matches
      && !this.containerEl.doc.hidden;
  }

  private sync(): void {
    if (this.shouldRun) this.start(); else this.stop();
    this.wrap.setAttr("aria-pressed", this.userPaused ? "true" : "false");
  }

  private start(): void {
    if (this.running) return;
    this.running = true;
    this.startedAt = performance.now() - this.elapsed;
    this.raf = this.win.requestAnimationFrame(this.tick);
  }

  private stop(): void {
    if (!this.running) return;
    this.running = false;
    this.elapsed = performance.now() - this.startedAt;   // resume where we left off
    this.win.cancelAnimationFrame(this.raf);
  }

  private toggle(): void {
    this.userPaused = !this.userPaused;
    this.sync();
  }

  private tick = (now: number): void => {
    if (!this.running) return;
    if (now - this.lastDraw >= 33) {           // throttle ~30 fps
      const dur = BASE_PERIOD_MS / Math.max(0.05, this.opts.speed);
      const phase = (((now - this.startedAt) / dur) % 1 + 1) % 1;
      this.renderer.drawFrame(phase, this.frame++);
      this.lastDraw = now;
    }
    this.raf = this.win.requestAnimationFrame(this.tick);
  };

  onunload(): void {
    this.running = false;
    this.win?.cancelAnimationFrame(this.raf);
    this.observer?.disconnect();
  }
}
