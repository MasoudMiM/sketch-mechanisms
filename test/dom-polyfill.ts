// Obsidian DOM helpers (createDiv/createEl/…) that the plugin code relies on.
// Loaded first by test/dialog-shot.ts so the real UI code runs unchanged in a
// plain browser.
export {};

interface ObsidianDomOpts {
  cls?: string;
  text?: string;
  attr?: Record<string, string | number>;
}

declare global {
  interface HTMLElement {
    createDiv(opts?: string | ObsidianDomOpts): HTMLElement;
    createEl(tag: string, opts?: string | ObsidianDomOpts): HTMLElement;
    setText(text: string): this;
    addClass(...cls: string[]): this;
    toggleClass(cls: string, on: boolean): this;
    setAttr(name: string, value: string | number): this;
    empty(): void;
  }
}

function build(tag: string, opts?: string | ObsidianDomOpts): HTMLElement {
  const el = document.createElement(tag);
  if (typeof opts === "string") el.className = opts;
  else if (opts) {
    if (opts.cls) el.className = opts.cls;
    if (opts.text) el.textContent = opts.text;
    if (opts.attr) for (const [k, v] of Object.entries(opts.attr)) el.setAttribute(k, String(v));
  }
  return el;
}

Object.defineProperty(HTMLElement.prototype, "createDiv", {
  value(this: HTMLElement, opts?: string | ObsidianDomOpts) {
    const el = build("div", opts);
    this.appendChild(el);
    return el;
  },
});
Object.defineProperty(HTMLElement.prototype, "createEl", {
  value(this: HTMLElement, tag: string, opts?: string | ObsidianDomOpts) {
    const el = build(tag, opts);
    this.appendChild(el);
    return el;
  },
});
Object.defineProperty(HTMLElement.prototype, "setText", {
  value(this: HTMLElement, text: string) { this.textContent = text; return this; },
});
Object.defineProperty(HTMLElement.prototype, "addClass", {
  value(this: HTMLElement, ...cls: string[]) { this.classList.add(...cls); return this; },
});
Object.defineProperty(HTMLElement.prototype, "toggleClass", {
  value(this: HTMLElement, cls: string, on: boolean) { this.classList.toggle(cls, on); return this; },
});
Object.defineProperty(HTMLElement.prototype, "setAttr", {
  value(this: HTMLElement, name: string, value: string | number) { this.setAttribute(name, String(value)); return this; },
});
Object.defineProperty(HTMLElement.prototype, "empty", {
  value(this: HTMLElement) { this.replaceChildren(); },
});
