import { Plugin, parseYaml } from "obsidian";
import { SketchMechSettings, DEFAULT_SETTINGS, SketchMechSettingTab } from "./settings";
import { createMechanism } from "./mechanisms";
import { MechanismRenderChild, PlaybackOpts } from "./animator";

function num(v: unknown, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

export default class SketchMechPlugin extends Plugin {
  settings!: SketchMechSettings;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new SketchMechSettingTab(this.app, this));

    this.registerMarkdownCodeBlockProcessor("mechanism", (source, el, ctx) => {
      try {
        const spec = (parseYaml(source) ?? {}) as Record<string, unknown>;
        if (typeof spec !== "object") throw new Error("block is empty or not valid YAML");
        const mech = createMechanism(spec);
        const opts: PlaybackOpts = {
          shimmer: Math.max(0, Math.min(1, num(spec.shimmer, this.settings.shimmer))),
          speed: num(spec.speed, this.settings.speed),
          roughness: num(spec.roughness, this.settings.roughness),
          strokeWidth: num(spec.strokeWidth ?? spec.stroke_width, this.settings.strokeWidth),
          autoplay: (spec.autoplay as boolean) ?? this.settings.autoplay,
          trace: (spec.trace as boolean) ?? this.settings.trace,
          size: num(spec.size, this.settings.size),
          accent: typeof spec.accent === "string" ? spec.accent : undefined,
          traceColor: mech.traceColor,
          caption: spec.caption as string | undefined,
        };
        ctx.addChild(new MechanismRenderChild(el, mech, opts));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        el.createDiv({
          cls: "sketch-mech-error",
          text: "Sketch Mechanisms — " + msg +
            "\n\nExample:\n```mechanism\ntype: fourbar\nshimmer: 0\n```",
        });
      }
    });
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
