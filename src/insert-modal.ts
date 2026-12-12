// "Insert mechanism" dialog: pick a type, tune its options, watch a live
// preview, and insert a minimal `mechanism` code block at the cursor.
//
// Design principles:
// - Progressive disclosure: only the chosen type's parameters are shown;
//   playback & style options live in a collapsed section.
// - Immediate feedback: every change re-renders the animated preview, and
//   invalid geometry shows the mechanism's own explanation inline instead of
//   failing on insert.
// - Minimal output: the written block contains only keys that differ from the
//   mechanism defaults (and the user's global settings), like a hand-written one.
// - Accessible: the type picker is a keyboard-navigable radiogroup, the
//   preview can be paused, and reduced-motion users start paused.
import { App, Editor, Modal, Notice, Setting } from "obsidian";
import { createMechanism, MechSpec } from "./mechanisms";
import { Renderer, RenderOpts } from "./render";
import {
  FieldDef, FieldValue, MECH_TYPES, appearanceFields, buildYaml, defaultValues,
} from "./schema";
import type SketchMechPlugin from "./main";

const SVGNS = "http://www.w3.org/2000/svg";
const BASE_PERIOD_MS = 4000;

/** Small self-contained animation loop for the preview pane. */
class MiniPlayer {
  private raf = 0;
  private frame = 0;
  private startedAt = 0;
  private lastDraw = 0;
  private renderer: Renderer | null = null;
  playing = false;

  constructor(private svg: SVGSVGElement, private speed: () => number,
    private onState: (playing: boolean) => void) {}

  setMech(mech: ReturnType<typeof createMechanism>, opts: RenderOpts): void {
    this.renderer = new Renderer(this.svg, mech, opts);
    const vb = this.renderer.viewBox;
    this.svg.setAttribute("height", String(Math.round(320 * vb.h / vb.w)));
    this.renderer.drawFrame(0, this.frame++);
  }

  private tick = (now: number): void => {
    if (!this.playing) return;
    if (now - this.lastDraw >= 33) {
      const dur = BASE_PERIOD_MS / Math.max(0.05, this.speed());
      const phase = (((now - this.startedAt) / dur) % 1 + 1) % 1;
      this.renderer?.drawFrame(phase, this.frame++);
      this.lastDraw = now;
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  toggle(): void {
    this.playing = !this.playing;
    if (this.playing) {
      this.startedAt = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    } else {
      cancelAnimationFrame(this.raf);
    }
    this.onState(this.playing);
  }

  destroy(): void {
    this.playing = false;
    cancelAnimationFrame(this.raf);
  }
}

export class InsertMechanismModal extends Modal {
  private typeId = MECH_TYPES[0].id;
  private values: Record<string, FieldValue> = defaultValues(MECH_TYPES[0].fields);
  private appearanceValues: Record<string, FieldValue>;
  /** The user's global settings at open time — the block stays minimal by
   *  omitting appearance keys that already match them. */
  private appearanceDefaults: Record<string, FieldValue>;
  private appearanceDefs: FieldDef[];
  private valid = true;

  private formEl!: HTMLElement;
  private detailsEl!: HTMLElement;
  private yamlEl!: HTMLElement;
  private errorEl!: HTMLElement;
  private playBtn!: HTMLButtonElement;
  private insertBtn!: HTMLButtonElement;
  private tiles = new Map<string, HTMLElement>();
  private player: MiniPlayer | null = null;
  private rebuildTimer = 0;

  constructor(app: App, private plugin: SketchMechPlugin, private editor: Editor) {
    super(app);
    const d = {
      ...plugin.settings,
      accent: "", caption: "",
    };
    this.appearanceDefs = appearanceFields(d);
    this.appearanceValues = defaultValues(this.appearanceDefs);
    this.appearanceDefaults = { ...this.appearanceValues };
  }

  onOpen(): void {
    const { contentEl } = this;
    this.titleEl.setText("Insert mechanism");
    contentEl.addClass("smech-modal");

    const layout = contentEl.createDiv({ cls: "smech-layout" });

    const form = layout.createDiv({ cls: "smech-form" });
    form.createDiv({ cls: "smech-section-title", text: "Mechanism" });
    const grid = form.createDiv({ cls: "smech-types", attr: { role: "radiogroup", "aria-label": "Mechanism type" } });
    for (const m of MECH_TYPES) this.tiles.set(m.id, this.buildTile(grid, m.id, m.name, m.blurb));

    form.createDiv({ cls: "smech-section-title", text: "Parameters" });
    this.formEl = form.createDiv({ cls: "smech-fields" });
    this.detailsEl = form.createEl("details", { cls: "smech-details" });
    this.detailsEl.createEl("summary", { text: "Appearance & playback" });
    const appearanceHolder = this.detailsEl.createDiv();
    for (const f of this.appearanceDefs) this.addField(appearanceHolder, f, this.appearanceValues);

    const side = layout.createDiv({ cls: "smech-side" });
    const previewWrap = side.createDiv({ cls: "smech-preview" });
    const svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("width", "100%");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Live preview of the mechanism");
    previewWrap.appendChild(svg);
    this.errorEl = side.createDiv({ cls: "smech-preview-error" });

    this.player = new MiniPlayer(svg, () => Number(this.appearanceValues.speed) || 1,
      (playing) => this.syncPlayBtn(playing));

    const controls = side.createDiv({ cls: "smech-preview-controls" });
    this.playBtn = controls.createEl("button", { cls: "mod-btn smech-play", text: "Pause" });
    this.playBtn.addEventListener("click", () => this.player?.toggle());
    previewWrap.addEventListener("click", () => this.player?.toggle());

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (this.appearanceValues.autoplay === true && !reduced) this.player.toggle();
    this.syncPlayBtn(this.player.playing);

    previewWrap.addEventListener("click", () => this.player?.toggle());

    const yamlSummary = side.createEl("details", { cls: "smech-yaml" });
    yamlSummary.createEl("summary", { text: "Code you are about to insert" });
    this.yamlEl = yamlSummary.createEl("pre", { cls: "smech-yaml-code" });

    const buttons = contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = buttons.createEl("button", { cls: "mod-btn", text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    this.insertBtn = buttons.createEl("button", { cls: "mod-btn mod-cta", text: "Insert" });
    this.insertBtn.addEventListener("click", () => this.insert());

    this.syncTiles(null);
    this.renderForm();
    this.rebuildPreview();
  }

  onClose(): void {
    clearTimeout(this.rebuildTimer);
    this.player?.destroy();
    this.player = null;
    this.contentEl.empty();
  }

  // --- type picker ------------------------------------------------------------

  private buildTile(grid: HTMLElement, id: string, name: string, blurb: string): HTMLElement {
    const tile = grid.createDiv({ cls: "smech-tile", attr: { role: "radio" } });
    tile.dataset.type = id;
    tile.createDiv({ cls: "smech-tile-name", text: name });
    tile.createDiv({ cls: "smech-tile-blurb", text: blurb });
    tile.addEventListener("click", () => this.selectType(id));
    tile.addEventListener("keydown", (ev) => this.onTileKey(ev, id));
    return tile;
  }

  private syncTiles(focus: string | null): void {
    for (const [id, tile] of this.tiles) {
      const on = id === this.typeId;
      tile.toggleClass("is-selected", on);
      tile.setAttr("aria-checked", on ? "true" : "false");
      tile.setAttr("tabindex", id === (focus ?? this.typeId) ? "0" : "-1");
    }
  }

  private onTileKey(ev: KeyboardEvent, id: string): void {
    const ids = MECH_TYPES.map((m) => m.id);
    const i = ids.indexOf(id);
    let next: number | null = null;
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") next = (i + 1) % ids.length;
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") next = (i - 1 + ids.length) % ids.length;
    else if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      this.selectType(id);
      return;
    } else return;
    ev.preventDefault();
    this.selectType(ids[next]);
    this.tiles.get(ids[next])?.focus();
  }

  private selectType(id: string): void {
    if (id === this.typeId) return;
    this.typeId = id;
    const type = MECH_TYPES.find((m) => m.id === id)!;
    this.values = defaultValues(type.fields);
    this.syncTiles(null);
    this.renderForm();
    this.rebuildPreview();
  }

  // --- form -------------------------------------------------------------------

  private activeFields(): FieldDef[] {
    return MECH_TYPES.find((m) => m.id === this.typeId)!.fields;
  }

  private renderForm(): void {
    this.formEl.empty();
    for (const f of this.activeFields()) this.addField(this.formEl, f, this.values);
  }

  private addField(parent: HTMLElement, f: FieldDef, store: Record<string, FieldValue>): void {
    const make = (label: string, desc?: string) => {
      const st = new Setting(parent).setName(label);
      if (desc) st.setDesc(desc);
      return st;
    };
    const changed = () => { this.onValuesChanged(); };

    switch (f.kind) {
      case "slider": {
        const st = make(f.label, f.desc);
        st.addSlider((sl) => sl
          .setLimits(f.min, f.max, f.step)
          .setValue(Number(store[f.key]))
          .setDynamicTooltip()
          .onChange((v) => { store[f.key] = f.integer ? Math.round(v) : v; changed(); }));
        break;
      }
      case "toggle": {
        const st = make(f.label, f.desc);
        st.addToggle((tg) => tg
          .setValue(Boolean(store[f.key]))
          .onChange((v) => { store[f.key] = v; changed(); }));
        break;
      }
      case "select": {
        const st = make(f.label, f.desc);
        st.addDropdown((dd) => {
          for (const c of f.choices) dd.addOption(c.value, c.label);
          dd.setValue(String(store[f.key]))
            .onChange((v) => { store[f.key] = v; changed(); });
        });
        break;
      }
      case "text": {
        const st = make(f.label, f.desc);
        st.addText((tx) => tx
          .setPlaceholder(f.placeholder ?? "")
          .setValue(String(store[f.key]))
          .onChange((v) => { store[f.key] = v; changed(); }));
        break;
      }
      case "point": {
        const cur = ((store[f.key] as [number, number] | undefined) ?? f.def).slice() as [number, number];
        store[f.key] = cur;
        for (const [idx, sub] of [[0, f.a], [1, f.b]] as [0 | 1, typeof f.a][]) {
          if (sub.max <= sub.min) continue;   // fixed component: no control shown
          const st = new Setting(parent).setName(sub.label).setClass("smech-sub");
          st.addSlider((sl) => sl
            .setLimits(sub.min, sub.max, sub.step)
            .setValue(cur[idx])
            .setDynamicTooltip()
            .onChange((v) => { cur[idx] = v; changed(); }));
        }
        break;
      }
    }
  }

  private onValuesChanged(): void {
    clearTimeout(this.rebuildTimer);
    this.rebuildTimer = window.setTimeout(() => this.rebuildPreview(), 90);
  }

  // --- preview & yaml -----------------------------------------------------------

  private currentSpec(): MechSpec {
    const spec = { type: this.typeId, ...this.values, ...this.appearanceValues } as MechSpec & Record<string, unknown>;
    for (const [k, v] of Object.entries(spec)) {
      if (typeof v === "string" && v.trim() === "") delete spec[k as keyof MechSpec];
    }
    if (spec.branch !== undefined) spec.branch = Number(spec.branch);
    return spec;
  }

  private currentYaml(): string {
    const fields = [...this.activeFields(), ...this.appearanceDefs];
    const merged: Record<string, FieldValue> = { ...this.values, ...this.appearanceValues };
    const base: Record<string, FieldValue> = {};
    for (const f of this.activeFields()) base[f.key] = f.def;
    Object.assign(base, this.appearanceDefaults);
    return buildYaml(this.typeId, fields, merged, base);
  }

  private rebuildPreview(): void {
    if (!this.player) return;
    const yaml = this.currentYaml();
    this.yamlEl.setText(yaml);
    const spec = this.currentSpec();
    try {
      const mech = createMechanism(spec);
      const opts: RenderOpts = {
        shimmer: Math.max(0, Math.min(1, Number(spec.shimmer ?? 0))),
        roughness: Number(spec.roughness ?? 1.2),
        strokeWidth: Number(spec.strokeWidth ?? 4),
        traceColor: mech.traceColor,
        trace: spec.trace !== false,
        accent: typeof spec.accent === "string" ? spec.accent : undefined,
      };
      this.player.setMech(mech, opts);
      this.errorEl.setText("");
      this.errorEl.toggleClass("is-visible", false);
      this.valid = true;
    } catch (e) {
      this.errorEl.setText(e instanceof Error ? e.message : String(e));
      this.errorEl.toggleClass("is-visible", true);
      this.valid = false;
    }
    this.insertBtn.disabled = !this.valid;
    this.insertBtn.toggleClass("is-disabled", !this.valid);
  }

  private syncPlayBtn(playing: boolean): void {
    this.playBtn.setText(playing ? "Pause" : "Play");
    this.playBtn.setAttr("aria-pressed", playing ? "true" : "false");
  }

  // --- insert -----------------------------------------------------------------

  private insert(): void {
    if (!this.valid) return;
    const yaml = this.currentYaml();
    const cursor = this.editor.getCursor();
    const atLineStart = cursor.ch === 0;
    const prevBlank = cursor.line === 0 || this.editor.getLine(cursor.line - 1).trim() === "";
    const prefix = atLineStart && prevBlank ? "" : atLineStart ? "\n" : "\n\n";
    this.editor.replaceSelection(`${prefix}\`\`\`mechanism\n${yaml}\n\`\`\`\n`);
    new Notice("Mechanism inserted.");
    this.close();
  }
}
