// Drawable command vocabulary shared by mechanisms and the renderer.
import { Vec, rotateAbout } from "./geometry";

// Semantic palette keys; the renderer resolves these to theme-aware colors.
export type Color = "ink" | "blue" | "green" | "red" | "grey" | "paper" | "plate";

export type DrawCmd =
  | { kind: "link"; p: Vec; q: Vec; color: Color; lw: number }
  | { kind: "circle"; c: Vec; r: number; color: Color; lw: number; fill?: Color }
  | {
      kind: "path"; points: Vec[]; color: Color; lw: number; closed: boolean; fill?: Color;
      /** Rigid-body hint: `points` are the shape at angle 0 and the drawn shape
       *  is those points rotated by `a` about `c`. Lets the renderer generate
       *  the (expensive) sketchy outline once and re-use it every frame. */
      rigid?: { c: Vec; a: number };
    }
  | { kind: "pin"; p: Vec; color: Color }
  | { kind: "ground"; p: Vec; color: Color }
  | { kind: "spring"; p: Vec; q: Vec; color: Color; coils: number }
  | { kind: "block"; center: Vec; w: number; h: number; color: Color; fill?: Color }
  | { kind: "dot"; p: Vec; color: Color }
  | { kind: "guide"; p: Vec; q: Vec; color: Color };

/** Key points of a command, used for bounding-box computation. */
export function cmdPoints(c: DrawCmd): Vec[] {
  switch (c.kind) {
    case "link": case "spring": case "guide": return [c.p, c.q];
    case "pin": case "ground": case "dot": return [c.p];
    case "circle": return [[c.c[0] - c.r, c.c[1] - c.r], [c.c[0] + c.r, c.c[1] + c.r]];
    case "path": return c.rigid ? c.points.map((p) => rotateAbout(p, c.rigid!.c, c.rigid!.a)) : c.points;
    case "block": return [
      [c.center[0] - c.w / 2, c.center[1] - c.h / 2],
      [c.center[0] + c.w / 2, c.center[1] + c.h / 2],
    ];
  }
}

// convenience constructors
export const link = (p: Vec, q: Vec, color: Color = "ink", lw = 4): DrawCmd => ({ kind: "link", p, q, color, lw });
export const circle = (c: Vec, r: number, color: Color = "ink", lw = 3, fill?: Color): DrawCmd => ({ kind: "circle", c, r, color, lw, fill });
export const path = (points: Vec[], color: Color = "ink", lw = 3, closed = false, fill?: Color, rigid?: { c: Vec; a: number }): DrawCmd => ({ kind: "path", points, color, lw, closed, fill, rigid });
export const pin = (p: Vec, color: Color = "ink"): DrawCmd => ({ kind: "pin", p, color });
export const ground = (p: Vec, color: Color = "ink"): DrawCmd => ({ kind: "ground", p, color });
export const spring = (p: Vec, q: Vec, color: Color = "ink", coils = 7): DrawCmd => ({ kind: "spring", p, q, color, coils });
export const block = (center: Vec, w: number, h: number, color: Color = "ink", fill: Color = "paper"): DrawCmd => ({ kind: "block", center, w, h, color, fill });
export const dot = (p: Vec, color: Color = "red"): DrawCmd => ({ kind: "dot", p, color });
export const guide = (p: Vec, q: Vec, color: Color = "grey"): DrawCmd => ({ kind: "guide", p, q, color });
