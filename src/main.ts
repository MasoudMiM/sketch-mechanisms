import { Editor, Notice, Plugin, parseYaml } from "obsidian";
import { SketchMechSettings, DEFAULT_SETTINGS, SketchMechSettingTab } from "./settings";
import { createMechanism, MechSpec } from "./mechanisms";
import { MechanismRenderChild, PlaybackOpts } from "./animator";
import { InsertMechanismModal } from "./insert-modal";

const DESCRIPTIONS: Record<string, string> = {
  fourbar: "four-bar linkage",
  slidercrank: "slider-crank mechanism",
  gears: "gear pair",
  cam: "cam and follower",
  pendulum: "pendulum",
  spring: "spring-mass system",
  quickreturn: "Whitworth quick-return mechanism",
};

function num(v: unknown, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

export default class SketchMechPlugin extends Plugin {
  settings!: SketchMechSettings;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new SketchMechSettingTab(this.app, this));

    this.addCommand({
      id: "insert-mechanism",
      name: "Insert mechanism",
      editorCallback: (editor: Editor) => {
        new InsertMechanismModal(this.app, this, editor).open();
      },
    });
    this.addRibbonIcon("cog", "Insert mechanism", () => {
      const editor = this.app.workspace.activeEditor?.editor;
      if (!editor) { new Notice("Open a note to insert a mechanism into."); return; }
      new InsertMechanismModal(this.app, this, editor).open();
    });

    this.registerMarkdownCodeBlockProcessor("mechanism", (source, el, ctx) => {
      try {
        const raw: unknown = (parseYaml(source) as unknown) ?? {};
        if (typeof raw !== "object" || raw === null) throw new Error("block is empty or not valid YAML");
        const spec = raw as MechSpec;
        const mech = createMechanism(spec);
        const opts: PlaybackOpts = {
          shimmer: Math.max(0, Math.min(1, num(spec.shimmer, this.settings.shimmer))),
          speed: num(spec.speed, this.settings.speed),
          roughness: num(spec.roughness, this.settings.roughness),
          strokeWidth: num(spec.strokeWidth ?? spec.stroke_width, this.settings.strokeWidth),
          autoplay: spec.autoplay ?? this.settings.autoplay,
          trace: spec.trace ?? this.settings.trace,
          size: num(spec.size, this.settings.size),
          accent: typeof spec.accent === "string" ? spec.accent : undefined,
          traceColor: mech.traceColor,
          caption: typeof spec.caption === "string" ? spec.caption : undefined,
          describe: DESCRIPTIONS[String(spec.type ?? "").toLowerCase()] ?? "mechanism",
          notes: mech.notes,
          pauseOffscreen: this.settings.pauseOffscreen,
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
    const data = (await this.loadData()) as Partial<SketchMechSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data ?? {});
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
