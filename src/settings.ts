import { App, PluginSettingTab, Setting } from "obsidian";
import type SketchMechPlugin from "./main";

export interface SketchMechSettings {
  shimmer: number;
  speed: number;
  roughness: number;
  strokeWidth: number;
  autoplay: boolean;
  trace: boolean;
  size: number;
  pauseOffscreen: boolean;
}

export const DEFAULT_SETTINGS: SketchMechSettings = {
  shimmer: 0,
  speed: 1,
  roughness: 1.2,
  strokeWidth: 4,
  autoplay: true,
  trace: true,
  size: 440,
  pauseOffscreen: true,
};

export class SketchMechSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: SketchMechPlugin) { super(app, plugin); }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Default shimmer")
      .setDesc('0 = stable strokes, 1 = lively (re-drawn each frame). A per-block "shimmer:" key overrides this.')
      .addSlider((s) => s.setLimits(0, 1, 0.05).setValue(this.plugin.settings.shimmer)
        .onChange(async (v) => { this.plugin.settings.shimmer = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Default speed")
      .setDesc("Animation speed multiplier.")
      .addSlider((s) => s.setLimits(0.25, 3, 0.25).setValue(this.plugin.settings.speed)
        .onChange(async (v) => { this.plugin.settings.speed = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Roughness")
      .setDesc("How sketchy the strokes are (0 = clean, 3 = very rough).")
      .addSlider((s) => s.setLimits(0, 3, 0.1).setValue(this.plugin.settings.roughness)
        .onChange(async (v) => { this.plugin.settings.roughness = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Stroke width")
      .setDesc("Baseline line thickness.")
      .addSlider((s) => s.setLimits(1, 8, 0.5).setValue(this.plugin.settings.strokeWidth)
        .onChange(async (v) => { this.plugin.settings.strokeWidth = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Show trace by default")
      .setDesc('Draw the path of the highlighted point. A per-block "trace:" key overrides this.')
      .addToggle((t) => t.setValue(this.plugin.settings.trace)
        .onChange(async (v) => { this.plugin.settings.trace = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Default size")
      .setDesc("Maximum drawing width in pixels.")
      .addSlider((s) => s.setLimits(200, 800, 20).setValue(this.plugin.settings.size)
        .onChange(async (v) => { this.plugin.settings.size = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Pause when off screen")
      .setDesc("Stop animating drawings you cannot see. Recommended, especially on mobile and in long notes.")
      .addToggle((t) => t.setValue(this.plugin.settings.pauseOffscreen)
        .onChange(async (v) => { this.plugin.settings.pauseOffscreen = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Autoplay")
      .setDesc("Play automatically (respects your reduced-motion setting). Click any drawing to play/pause.")
      .addToggle((t) => t.setValue(this.plugin.settings.autoplay)
        .onChange(async (v) => { this.plugin.settings.autoplay = v; await this.plugin.saveSettings(); }));
  }
}
