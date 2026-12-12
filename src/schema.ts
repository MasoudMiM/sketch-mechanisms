// Declarative description of every mechanism type and its options. The insert
// dialog builds its form from this, and the YAML block it writes is just the
// fields the user actually changed from the defaults — so a hand-written and
// a dialog-generated block look the same.
export type FieldValue = number | boolean | string | [number, number];

export interface SliderField {
  key: string; label: string; desc?: string; kind: "slider";
  min: number; max: number; step: number; def: number; integer?: boolean;
}
export interface ToggleField {
  key: string; label: string; desc?: string; kind: "toggle"; def: boolean;
}
export interface SelectField {
  key: string; label: string; desc?: string; kind: "select"; def: string;
  choices: { value: string; label: string }[];
}
export interface PointField {
  key: string; label: string; desc?: string; kind: "point"; def: [number, number];
  a: { label: string; min: number; max: number; step: number };
  b: { label: string; min: number; max: number; step: number };
}
export interface TextField {
  key: string; label: string; desc?: string; kind: "text"; def: string; placeholder?: string;
}
export type FieldDef = SliderField | ToggleField | SelectField | PointField | TextField;

export interface MechType {
  id: string;
  name: string;
  blurb: string;
  fields: FieldDef[];
}

/** Round to 4 decimals so 0.30000000000000004 never reaches a note. */
export function fmt(n: number): string {
  return String(Math.round(n * 1e4) / 1e4);
}

const s = (key: string, label: string, min: number, max: number, step: number, def: number,
  desc?: string, integer = false): SliderField =>
  ({ key, label, min, max, step, def, desc, kind: "slider", integer });
const t = (key: string, label: string, def: boolean, desc?: string): ToggleField =>
  ({ key, label, def, desc, kind: "toggle" });
const sel = (key: string, label: string, def: string, choices: [string, string][], desc?: string): SelectField =>
  ({ key, label, def, desc, kind: "select", choices: choices.map(([value, l]) => ({ value, label: l })) });

const BRANCH = sel("branch", "Assembly mode", "1",
  [["1", "Open"], ["-1", "Crossed"]],
  "Which of the two ways the linkage can be put together to draw.");

export const MECH_TYPES: MechType[] = [
  {
    id: "fourbar", name: "Four-bar linkage", blurb: "Crank, coupler and rocker over a fixed ground",
    fields: [
      s("ground", "Ground", 0.5, 10, 0.1, 4, "Distance between the two fixed pivots."),
      s("crank", "Crank", 0.1, 5, 0.1, 1, "The driven (short) link."),
      s("coupler", "Coupler", 0.1, 10, 0.1, 3.5, "The floating link carrying the traced point."),
      s("rocker", "Rocker", 0.1, 10, 0.1, 3.5, "The output link."),
      {
        key: "coupler_point", label: "Traced point", kind: "point", def: [0.45, 1.4],
        desc: "Where the red point sits on the coupler.",
        a: { label: "Along coupler", min: -1, max: 2, step: 0.05 },
        b: { label: "Perpendicular offset", min: -3, max: 3, step: 0.05 },
      },
      BRANCH,
    ],
  },
  {
    id: "slidercrank", name: "Slider-crank", blurb: "Rotary crank driving a sliding piston",
    fields: [
      s("crank", "Crank", 0.1, 5, 0.1, 1, "The driven rotating link."),
      s("rod", "Rod", 0.1, 10, 0.1, 3.2, "Connecting rod to the slider."),
      s("offset", "Offset", -5, 5, 0.1, 0, "Vertical offset of the slider track."),
      {
        key: "rod_point", label: "Traced point", kind: "point", def: [0.5, 0],
        desc: "Where the red point sits on the rod.",
        a: { label: "Along rod", min: -1, max: 2, step: 0.05 },
        b: { label: "Perpendicular offset", min: -3, max: 3, step: 0.05 },
      },
    ],
  },
  {
    id: "gears", name: "Gear pair", blurb: "Meshing external gears, or a ring and pinion",
    fields: [
      s("teeth1", "Teeth · gear 1", 2, 60, 1, 16, "Tooth count of the first gear.", true),
      s("teeth2", "Teeth · gear 2", 2, 60, 1, 10, "Tooth count of the second gear.", true),
      s("module", "Module", 0.05, 1, 0.01, 0.26, "Tooth size; pitch radius = module × teeth / 2."),
      t("internal", "Ring gear", false, "The larger gear becomes an internal ring."),
    ],
  },
  {
    id: "cam", name: "Cam + follower", blurb: "Rotating cam lifting a follower with a chosen curve",
    fields: [
      s("base", "Base radius", 0.2, 5, 0.05, 1, "Radius of the base circle."),
      s("lift", "Lift", 0.05, 5, 0.05, 0.9, "How far the follower rises."),
      s("rod", "Follower rod", 0.2, 5, 0.05, 1.6, "Length of the follower rod."),
      sel("profile", "Profile", "harmonic",
        [["harmonic", "Harmonic"], ["cycloidal", "Cycloidal"]],
        "Rise/fall easing of the cam profile."),
      s("dwell", "Dwell", 0, 0.9, 0.05, 0, "Fraction of the cycle held at top and bottom."),
    ],
  },
  {
    id: "pendulum", name: "Pendulum", blurb: "Large-angle swing, integrated with RK4",
    fields: [
      s("length", "Length", 0.2, 10, 0.1, 2, "Rod length."),
      s("theta0", "Start angle (°)", -170, 170, 1, 70, "Initial angle from vertical."),
      s("g", "Gravity", 0.5, 25, 0.1, 9.81, "Try 1.62 for the Moon."),
      s("damping", "Damping", 0, 1, 0.05, 0, "0 = undamped; >0 decays, then restarts each loop."),
    ],
  },
  {
    id: "spring", name: "Spring-mass", blurb: "Mass bouncing on a spring",
    fields: [
      s("m", "Mass", 0.1, 10, 0.1, 1, "Mass of the block."),
      s("k", "Stiffness", 1, 100, 0.5, 12, "Spring constant."),
      s("amp", "Amplitude", 0.05, 3, 0.05, 0.8, "Oscillation amplitude."),
      s("damping", "Damping ratio", 0, 0.99, 0.01, 0, "0 = undamped; >0 decays, then restarts each loop."),
    ],
  },
  {
    id: "quickreturn", name: "Quick-return", blurb: "Whitworth linkage: slow stroke, fast return",
    fields: [
      s("ground", "Ground", 1, 10, 0.1, 4, "Distance between the crank pivot and the lever pivot."),
      s("crank", "Crank", 0.1, 5, 0.1, 1, "The driving crank."),
      s("lever", "Lever", 0.5, 10, 0.1, 3.5, "The oscillating lever."),
      s("rod", "Rod", 0.5, 10, 0.1, 3, "Rod from the lever tip to the ram."),
      s("offset", "Ram offset", -5, 5, 0.1, 0, "Vertical offset of the ram track."),
      {
        key: "coupler_point", label: "Traced point", kind: "point", def: [0.5, 0],
        desc: "Where the red point sits on the lever.",
        a: { label: "Along lever", min: -1, max: 2, step: 0.05 },
        b: { label: "Perpendicular offset", min: 0, max: 0, step: 1 },
      },
      BRANCH,
    ],
  },
];

export interface AppearanceDefaults {
  shimmer: number; speed: number; roughness: number; strokeWidth: number;
  autoplay: boolean; trace: boolean; size: number; accent: string; caption: string;
}

/** Playback & style fields, shared by every type. The dialog seeds their
 *  defaults from the plugin settings so the block stays minimal. */
export function appearanceFields(d: AppearanceDefaults): FieldDef[] {
  return [
    s("speed", "Speed", 0.25, 3, 0.25, d.speed, "Playback speed multiplier."),
    s("shimmer", "Shimmer", 0, 1, 0.05, d.shimmer, "0 = stable strokes, 1 = lively (strokes re-drawn each frame)."),
    s("roughness", "Roughness", 0, 3, 0.1, d.roughness, "How sketchy the lines are."),
    s("strokeWidth", "Stroke width", 1, 8, 0.5, d.strokeWidth, "Baseline line thickness."),
    s("size", "Size", 200, 800, 20, d.size, "Maximum drawing width in pixels."),
    t("autoplay", "Autoplay", d.autoplay, "Start playing automatically (always pauses under reduced motion)."),
    t("trace", "Show trace", d.trace, "Draw the path traced by the highlighted point."),
    sel("accent", "Accent colour", "", [
      ["", "Theme default"], ["#e64980", "Pink"], ["#7950f2", "Purple"], ["#f59f00", "Amber"], ["#20c997", "Teal"],
    ], "Recolour the primary element."),
    {
      key: "caption", label: "Caption", kind: "text", def: "", placeholder: "e.g. Fig. 3 — inline engine",
      desc: "Small line of text under the drawing.",
    },
  ];
}

const eq = (a: FieldValue, b: FieldValue): boolean =>
  Array.isArray(a) && Array.isArray(b) ? a[0] === b[0] && a[1] === b[1] : a === b;

function yamlValue(v: FieldValue): string {
  if (typeof v === "number") return fmt(v);
  if (typeof v === "string") {
    // numeric-looking dropdown values (e.g. branch: 1) must not be quoted
    return /^-?\d+(\.\d+)?$/.test(v) ? v : `"${v.replace(/"/g, '\\"')}"`;
  }
  return String(v);
}

/** Only keys that differ from the baseline are emitted, so generated blocks
 *  match the minimal style of the README examples. */
export function buildYaml(typeId: string, fields: FieldDef[], values: Record<string, FieldValue>,
  baseline: Record<string, FieldValue>): string {
  const lines: string[] = [`type: ${typeId}`];
  for (const f of fields) {
    const v = values[f.key];
    if (v === undefined || eq(v, baseline[f.key] ?? defaultOf(f))) continue;
    if (typeof v === "string" && v.trim() === "") continue;
    if (f.kind === "point") {
      const p = v as [number, number];
      lines.push(`${f.key}: [${fmt(p[0])}, ${fmt(p[1])}]`);
    } else lines.push(`${f.key}: ${yamlValue(v)}`);
  }
  return lines.join("\n");
}

export function defaultOf(f: FieldDef): FieldValue {
  return f.def;
}

export function defaultValues(fields: FieldDef[]): Record<string, FieldValue> {
  const v: Record<string, FieldValue> = {};
  for (const f of fields) v[f.key] = defaultOf(f);
  return v;
}
