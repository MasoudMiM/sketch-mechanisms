// Screenshot harness: renders the real InsertMechanismModal (with an obsidian
// stub) in a plain browser so headless Chromium can capture it.
// Build: esbuild test/dialog-shot.ts --bundle --format=iife \
//          --alias:obsidian=./test/obsidian-stub.ts --outfile=test/dist/dialog-shot.js
// See scripts/make-screenshots.sh (or the commit that introduced this file).
import "./dom-polyfill";

// render.ts reads theme colors through Obsidian's global accessors.
(window as unknown as Record<string, unknown>).activeDocument = document;
(window as unknown as Record<string, unknown>).activeWindow = window;

import { InsertMechanismModal } from "../src/insert-modal";

const params = new URLSearchParams(location.search);
const settings = {
  shimmer: 0, speed: 1, roughness: 1.2, strokeWidth: 4,
  autoplay: true, trace: true, size: 440, pauseOffscreen: true,
};
const editor = {
  getCursor: () => ({ line: 0, ch: 0 }),
  getLine: () => "",
  replaceSelection: () => { /* harness */ },
};

const modal = new InsertMechanismModal(
  undefined as never, { settings } as never, editor as never,
);
modal.open();

const type = params.get("type");
if (type) {
  const tile = document.querySelector(`.smech-tile[data-type="${type}"]`) as HTMLElement | null;
  tile?.click();
}
for (const [key, value] of params) {
  if (!key.startsWith("slider.")) continue;
  const label = key.slice(7);
  for (const item of Array.from(document.querySelectorAll(".setting-item"))) {
    const name = item.querySelector(".setting-item-name")?.textContent;
    if (name === label) {
      const input = item.querySelector("input[type=range]") as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event("input"));
      break;
    }
  }
}
if (params.get("yaml")) {
  document.querySelector("details.smech-yaml > summary")?.dispatchEvent(
    new MouseEvent("click", { bubbles: true }));
  (document.querySelector("details.smech-yaml") as HTMLDetailsElement | null)?.setAttribute("open", "");
}
