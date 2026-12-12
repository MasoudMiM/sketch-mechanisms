// Minimal stand-in for the `obsidian` module, used only by the screenshot
// harness (test/dialog-shot.ts). It reproduces the DOM structure Obsidian's
// Setting builder produces so the plugin's real UI code renders faithfully.
/* eslint-disable @typescript-eslint/no-explicit-any */
export class App {}

export class Notice {
  constructor(text: string) {
    const el = document.body.appendChild(document.createElement("div"));
    el.className = "notice";
    el.textContent = text;
    setTimeout(() => el.remove(), 4000);
  }
}

export class Modal {
  modalEl: HTMLElement;
  titleEl: HTMLElement;
  contentEl: HTMLElement;

  constructor(_app: App) {
    this.modalEl = document.createElement("div");
    this.modalEl.className = "modal";
    this.titleEl = document.createElement("div");
    this.titleEl.className = "modal-title";
    this.contentEl = document.createElement("div");
    this.contentEl.className = "modal-content";
    this.modalEl.appendChild(this.titleEl);
    this.modalEl.appendChild(this.contentEl);
    document.body.appendChild(this.modalEl);
  }

  open(): void { this.onOpen(); }
  close(): void { this.onClose(); this.modalEl.remove(); }
  onOpen(): void { /* overridden */ }
  onClose(): void { /* overridden */ }
}

class SettingSlider {
  private input = document.createElement("input");
  private num = document.createElement("input");

  constructor() {
    this.input.type = "range";
    this.input.className = "slider-input";
    this.num.type = "text";
    this.num.className = "slider-number";
    this.num.readOnly = true;
  }
  setLimits(min: number, max: number, step: number): this {
    this.input.min = String(min); this.input.max = String(max); this.input.step = String(step);
    return this;
  }
  setValue(v: number): this {
    this.input.value = String(v); this.num.value = String(v);
    return this;
  }
  setDynamicTooltip(): this { return this; }
  onChange(fn: (v: number) => void): this {
    this.input.addEventListener("input", () => {
      const v = Number(this.input.value);
      this.num.value = String(v);
      fn(v);
    });
    return this;
  }
  /** Exposed so the harness can drive sliders. */
  get elements(): [HTMLElement, HTMLElement] {
    return [this.input as unknown as HTMLElement, this.num as unknown as HTMLElement];
  }
}

export class Setting {
  settingEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    this.settingEl = document.createElement("div");
    this.settingEl.className = "setting-item";
    const info = document.createElement("div");
    info.className = "setting-item-info";
    const name = document.createElement("div");
    name.className = "setting-item-name";
    const desc = document.createElement("div");
    desc.className = "setting-item-description";
    desc.style.display = "none";
    info.appendChild(name);
    info.appendChild(desc);
    const control = document.createElement("div");
    control.className = "setting-item-control";
    this.settingEl.appendChild(info);
    this.settingEl.appendChild(control);
    containerEl.appendChild(this.settingEl);
  }
  setName(name: string): this {
    this.settingEl.querySelector(".setting-item-name")!.textContent = name;
    return this;
  }
  setDesc(desc: string): this {
    const el = this.settingEl.querySelector(".setting-item-description")!;
    el.style.display = "";
    el.textContent = desc;
    return this;
  }
  setClass(cls: string): this { this.settingEl.classList.add(cls); return this; }

  addSlider(cb: (s: SettingSlider) => SettingSlider): this {
    const s = cb(new SettingSlider());
    const [input, num] = s.elements;
    this.settingEl.querySelector(".setting-item-control")!.appendChild(input);
    this.settingEl.querySelector(".setting-item-control")!.appendChild(num);
    return this;
  }
  addToggle(cb: (t: { setValue: (v: boolean) => any; onChange: (fn: (v: boolean) => void) => void }) => void): this {
    const label = document.createElement("label");
    label.className = "checkbox-container";
    const input = document.createElement("input");
    input.type = "checkbox";
    label.appendChild(input);
    this.settingEl.querySelector(".setting-item-control")!.appendChild(label);
    const self: { setValue: (v: boolean) => any; onChange: (fn: (v: boolean) => void) => void } = {
      setValue: (v: boolean) => { input.checked = v; return self; },
      onChange: (f) => { input.addEventListener("input", () => f(input.checked)); return self; },
    };
    cb(self);
    return this;
  }
  addDropdown(cb: (d: { addOption: (v: string, l: string) => void; setValue: (v: string) => any; onChange: (fn: (v: string) => void) => void }) => void): this {
    const select = document.createElement("select");
    select.className = "dropdown";
    const self: { addOption: (v: string, l: string) => void; setValue: (v: string) => any; onChange: (fn: (v: string) => void) => void } = {
      addOption: (v, l) => {
        const o = document.createElement("option");
        o.value = v; o.textContent = l;
        select.appendChild(o);
        return self;
      },
      setValue: (v: string) => { select.value = v; return self; },
      onChange: (f) => { select.addEventListener("change", () => f(select.value)); return self; },
    };
    cb(self);
    this.settingEl.querySelector(".setting-item-control")!.appendChild(select);
    return this;
  }
  addText(cb: (t: { setPlaceholder: (p: string) => any; setValue: (v: string) => any; onChange: (fn: (v: string) => void) => void }) => void): this {
    const input = document.createElement("input");
    input.type = "text";
    const self: { setPlaceholder: (p: string) => any; setValue: (v: string) => any; onChange: (fn: (v: string) => void) => void } = {
      setPlaceholder: (p: string) => { input.placeholder = p; return self; },
      setValue: (v: string) => { input.value = v; return self; },
      onChange: (f) => { input.addEventListener("input", () => f(input.value)); return self; },
    };
    cb(self);
    this.settingEl.querySelector(".setting-item-control")!.appendChild(input);
    return this;
  }
}
