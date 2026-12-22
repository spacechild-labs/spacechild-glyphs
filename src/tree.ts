import type { GlyphData, GlyphField, GlyphState, MotionSetting, Shape } from "./types.ts";

export interface Node {
  tag: string;
  attrs: Record<string, string | number>;
  children: Node[];
  text?: string;
}

export interface DrawOptions {
  state?: GlyphState | undefined;
  /** 0 to 1, from the app. Drawn only while running. */
  progress?: number | undefined;
  size?: number | string | undefined;
  /** field: the glyph's gradient. ink: currentColor. Sigils default to field, glyphs to ink. */
  paint?: "field" | "ink" | undefined;
  field?: GlyphField | undefined;
  color?: string | undefined;
  strokeWidth?: number | undefined;
  aura?: boolean | undefined;
  motion?: MotionSetting | undefined;
  /** Accessible name. Without it the mark is decoration and hidden from assistive tech. */
  title?: string | undefined;
}

type Stop = readonly [string, string];
const linear = (x1: number, y1: number, x2: number, y2: number, ...stops: Stop[]) => ({ line: [x1, y1, x2, y2], stops });
const radial = (...stops: Stop[]) => ({ line: undefined, stops });

const FIELDS: Record<GlyphField, { line: number[] | undefined; stops: Stop[] }> = {
  aurora: linear(0, 0, 1, 1, ["0%", "#6EE7F9"], ["50%", "#A78BFA"], ["100%", "#34D399"]),
  plasma: linear(0, 1, 1, 0, ["0%", "#F472B6"], ["100%", "#FBBF24"]),
  void: radial(["0%", "#6366F1"], ["100%", "#020617"]),
  ember: linear(0, 0, 0, 1, ["0%", "#F97316"], ["100%", "#7C2D12"]),
  neon: linear(0, 0, 1, 0, ["0%", "#22D3EE"], ["100%", "#0EA5E9"]),
  bloom: radial(["0%", "#F0ABFC"], ["100%", "#4C1D95"]),
};

const TAGS = new Set(["path", "circle", "line"]);
const el = (tag: string, attrs: Node["attrs"], children: Node[] = []): Node => ({ tag, attrs, children });

function shapes(list: readonly Shape[], paint: string): Node[] {
  return list.map(([tag, attrs]) => {
    if (!TAGS.has(tag)) throw new TypeError(`Unknown shape: ${tag}`);
    // "solid" shapes are filled with the same paint the strokes use.
    return el(tag, attrs.fill === "solid" ? { ...attrs, fill: paint, stroke: "none" } : attrs);
  });
}

function gradient(id: string, field: GlyphField, span: "shape" | "canvas"): Node {
  const def = FIELDS[field];
  if (!def) throw new TypeError(`Unknown field: ${field}`);
  const canvas = span === "canvas";
  const attrs: Node["attrs"] = { id };
  if (canvas) attrs.gradientUnits = "userSpaceOnUse";
  if (def.line) {
    const [x1, y1, x2, y2] = def.line.map((n) => (canvas ? n * 24 : n)) as [number, number, number, number];
    Object.assign(attrs, { x1, y1, x2, y2 });
  } else if (canvas) {
    Object.assign(attrs, { cx: 12, cy: 12, r: 12 });
  }
  return el(def.line ? "linearGradient" : "radialGradient", attrs,
    def.stops.map(([offset, stopColor]) => el("stop", { offset, stopColor })));
}

/** A running ring never closes, even at 1: only the succeeded state may look finished. */
const RUN_SPAN = 0.92;

function progressMark(progress: number, paint: string): Node {
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const part = round(Math.min(1, Math.max(0, progress)) * RUN_SPAN);
  const turn = part * 2 * Math.PI;
  return el("g", { className: "scg-mark scg-progress" }, [
    el("circle", { cx: 12, cy: 12, r: 10, opacity: 0.22 }),
    ...(part > 0
      ? [el("path", { d: "M12 2a10 10 0 0 1 0 20a10 10 0 0 1 0-20", pathLength: 1, strokeDasharray: `${part} 2` })]
      : []),
    el("circle", { className: "scg-m-pulse", r: 2.2, fill: paint, stroke: "none",
      cx: round(12 + 10 * Math.sin(turn)), cy: round(12 - 10 * Math.cos(turn)) }),
  ]);
}

/** One description of the drawing, shared by the React component and the SVG writer. */
export function draw(glyph: GlyphData, options: DrawOptions, uid: string): Node {
  const { state, progress, motion = "system", title } = options;
  if (glyph.sealed) {
    const asked = (["state", "progress", "paint", "field", "color", "strokeWidth", "aura"] as const)
      .filter((key) => options[key] !== undefined);
    if (asked.length) throw new TypeError(`${glyph.id} is shown only as drawn. Remove: ${asked.join(", ")}`);
  }
  const chosen = state === undefined ? undefined
    : glyph.states && Object.hasOwn(glyph.states, state) ? glyph.states[state] : undefined;
  if (state !== undefined && !chosen) throw new TypeError(`${glyph.id} has no state "${state}"`);

  const mark = chosen ?? glyph.mark;
  const usesField = (options.paint ?? (options.color !== undefined ? "ink" : options.field || glyph.kind === "sigil" ? "field" : "ink")) === "field";
  const paint = usesField ? `url(#${uid})` : "currentColor";
  const size = options.size ?? 24;
  const width = options.strokeWidth ?? 1.75;
  const aura = options.aura ?? (glyph.aura && !chosen);

  const attrs: Node["attrs"] = {
    className: "scg", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: paint,
    strokeWidth: width, strokeLinecap: "round", strokeLinejoin: "round", focusable: "false",
    "data-glyph": glyph.id, "data-motion": motion,
  };
  if (mark) attrs["data-state"] = mark.state;
  if (glyph.sealed) attrs["data-sealed"] = "";
  if (options.color !== undefined) attrs.color = options.color;
  if (title) Object.assign(attrs, { role: "img", "aria-label": title });
  else attrs["aria-hidden"] = "true";

  const children: Node[] = [];
  if (glyph.note) children.push({ ...el("desc", {}), text: glyph.note });
  if (usesField) children.push(el("defs", {}, [gradient(uid, options.field ?? glyph.field, glyph.span)]));
  if (aura) children.push(el("circle", { className: "scg-aura", cx: 12, cy: 12, r: 10, opacity: 0.12, fill: paint }));

  const figure = chosen ? glyph.stateFigure ?? glyph.figure : glyph.figure;
  if (figure.length) {
    const group: Node["attrs"] = { className: `scg-figure${glyph.turn && !mark ? " scg-turn" : ""}` };
    if (mark?.dim) group.opacity = 0.4;
    // Own movement is for the sigil at rest in itself; with a state, only the state moves.
    children.push(el("g", group, shapes(figure, paint).map((node) => {
      if (!chosen || !("className" in node.attrs)) return node;
      const { className: _own, ...rest } = node.attrs;
      return { ...node, attrs: rest };
    })));
  }
  if (mark) {
    if (mark.state === "running" && typeof progress === "number" && Number.isFinite(progress)) {
      children.push(progressMark(progress, paint));
    } else if (mark.shapes.length) {
      children.push(el("g", { className: `scg-mark scg-m-${mark.motion}` }, shapes(mark.shapes, paint)));
    }
  }
  return el("svg", attrs, children);
}

/** True if this drawing has anything that keeps moving and so is worth pausing off screen. */
export function moves(glyph: GlyphData, state?: GlyphState): boolean {
  const mark = (state && glyph.states?.[state]) ?? glyph.mark;
  if (mark) return mark.motion !== "rest" && mark.motion !== "crystallize" && mark.motion !== "fracture";
  return Boolean(glyph.turn || glyph.aura || glyph.figure.some(([, attrs]) => "className" in attrs));
}
