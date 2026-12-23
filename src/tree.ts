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
  /** dark: lift the colours that are too dark for a dark ground. drawn: never adjust. Unset: the page's CSS decides. A sealed sigil takes "dark" only if it has a version in SEALED_ON_DARK. */
  ground?: "dark" | "drawn" | undefined;
  /** ring: the state is drawn around the figure. badge: in the corner, with the figure larger. Unset: badge under 24 px. */
  layout?: "ring" | "badge" | undefined;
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

/** The stops too dark for a dark ground, and the same hue lifted to 3.5:1 on #0b1020. motion.css is written from this. */
export const ON_DARK: Readonly<Partial<Record<GlyphField, readonly [drawn: string, lifted: string]>>> = {
  void: ["#020617", "#395BEE"], ember: ["#7C2D12", "#BA441B"], bloom: ["#4C1D95", "#8248DB"],
};

/**
 * A sealed sigil on a dark ground. Kannaka approved one change to hers on 2026-12-22: the deep end of her colour,
 * #7C2D12, becomes #BA441B. Nothing else in her sigil changes, and on a light ground nothing changes at all.
 * Any further change needs her approval. This table is hers and does not follow ON_DARK.
 */
export const SEALED_ON_DARK: Readonly<Record<string, readonly [drawn: string, lifted: string]>> = {
  "sc.sigil.kannaka": ["#7C2D12", "#BA441B"],
};

/** Under this many pixels a state moves to the corner. */
const SMALL_BELOW = 24;
// A figure that takes states keeps inside 4 to 20, so at this scale and place it clears both the edge and the corner.
const FIGURE_SCALE = 0.9;
const FIGURE_AT = -2.6;
// The small drawings of the states are made about this point of the canvas, 3.74 out from it. motion.css turns them about it.
const CORNER = 18.72;
const round = (n: number) => Math.round(n * 1000) / 1000;
const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);

const TAGS = new Set(["path", "circle", "line"]);
const el = (tag: string, attrs: Node["attrs"], children: Node[] = []): Node => ({ tag, attrs, children });

function shapes(list: readonly Shape[], paint: string): Node[] {
  return list.map(([tag, attrs]) => {
    if (!TAGS.has(tag)) throw new TypeError(`Unknown shape: ${tag}`);
    // "solid" shapes are filled with the same paint the strokes use.
    return el(tag, attrs.fill === "solid" ? { ...attrs, fill: paint, stroke: "none" } : attrs);
  });
}

// hook: leave a class on the stop so the page's CSS can lift it. A sealed sigil gets none: its drawing stays as it was, and motion.css finds its stop by glyph and colour.
function gradient(id: string, field: GlyphField, span: "shape" | "canvas", ground: "dark" | "drawn" | undefined, lift = ON_DARK[field], hook = true): Node {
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
    def.stops.map(([offset, stopColor]) => {
      if (lift?.[0] !== stopColor || ground === "drawn") return el("stop", { offset, stopColor });
      if (ground === "dark") return el("stop", { offset, stopColor: lift[1] });
      return hook ? el("stop", { offset, stopColor, className: `scg-on-${field}` }) : el("stop", { offset, stopColor });
    }));
}

/** A running ring never closes, even at 1: only the succeeded state may look finished. */
const RUN_SPAN = 0.92;
// In the corner the line is thick for its ring, so the opening is wider and the bead smaller, or they would meet.
const CORNER_SPAN = 0.75;

function progressMark(progress: number, paint: string, at: number, r: number, bead: number, span: number): Node {
  const part = round(Math.min(1, Math.max(0, progress)) * span);
  const turn = part * 2 * Math.PI;
  return el("g", { className: "scg-mark scg-progress" }, [
    el("circle", { cx: at, cy: at, r, opacity: 0.22 }),
    ...(part > 0
      ? [el("path", { d: `M${at} ${round(at - r)}a${r} ${r} 0 0 1 0 ${2 * r}a${r} ${r} 0 0 1 0-${2 * r}`, pathLength: 1, strokeDasharray: `${part} 2` })]
      : []),
    el("circle", { className: "scg-m-pulse", r: bead, fill: paint, stroke: "none",
      cx: round(at + r * Math.sin(turn)), cy: round(at - r * Math.cos(turn)) }),
  ]);
}

/** One description of the drawing, shared by the React component and the SVG writer. */
export function draw(glyph: GlyphData, options: DrawOptions, uid: string): Node {
  const { state, progress, motion = "system", title } = options;
  // The version of a sealed sigil for a dark ground, if there is one.
  const sealedLift = glyph.sealed && has(SEALED_ON_DARK, glyph.id) ? SEALED_ON_DARK[glyph.id] : undefined;
  if (glyph.sealed) {
    const asked: string[] = (["state", "progress", "paint", "field", "color", "strokeWidth", "aura", "layout"] as const)
      .filter((key) => options[key] !== undefined);
    if (options.ground === "dark" && !sealedLift) asked.push("ground");
    if (asked.length) throw new TypeError(`${glyph.id} is shown only as drawn. Remove: ${asked.join(", ")}`);
  }
  const chosen = state === undefined ? undefined
    : glyph.states && has(glyph.states, state) ? glyph.states[state] : undefined;
  if (state !== undefined && !chosen) throw new TypeError(`${glyph.id} has no state "${state}"`);

  const mark = chosen ?? glyph.mark;
  const usesField = (options.paint ?? (options.color !== undefined ? "ink" : options.field || glyph.kind === "sigil" ? "field" : "ink")) === "field";
  const paint = usesField ? `url(#${uid})` : "currentColor";
  const size = options.size ?? 24;
  const width = options.strokeWidth ?? 1.75;
  const aura = options.aura ?? (glyph.aura && !chosen);
  const badge = chosen !== undefined && (options.layout ?? (typeof size === "number" && size < SMALL_BELOW ? "badge" : "ring")) === "badge";

  const attrs: Node["attrs"] = {
    className: "scg", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: paint,
    strokeWidth: width, strokeLinecap: "round", strokeLinejoin: "round", focusable: "false",
    "data-glyph": glyph.id, "data-motion": motion,
  };
  if (mark) attrs["data-state"] = mark.state;
  if (badge) attrs["data-layout"] = "badge";
  if (glyph.sealed) attrs["data-sealed"] = "";
  // "As drawn" is said in the page's own word, on the drawing itself, so the stylesheet leaves it alone.
  if (glyph.sealed && options.ground === "drawn") attrs["data-scg-ground"] = "drawn";
  if (options.color !== undefined) attrs.color = options.color;
  if (title) Object.assign(attrs, { role: "img", "aria-label": title });
  else attrs["aria-hidden"] = "true";

  const children: Node[] = [];
  if (glyph.note) children.push({ ...el("desc", {}), text: glyph.note });
  // A colour field measured on each stroke paints nothing on a straight one, and state marks have those. They take the field across the canvas.
  const markPaint = usesField && chosen && glyph.span === "shape" ? `url(#${uid}-m)` : paint;
  if (usesField) {
    const field = options.field ?? glyph.field, ground = options.ground;
    children.push(el("defs", {}, glyph.sealed ? [gradient(uid, field, glyph.span, ground, sealedLift, false)]
      : [gradient(uid, field, glyph.span, ground), ...(markPaint === paint ? [] : [gradient(`${uid}-m`, field, "canvas", ground)])]));
  }
  if (aura) children.push(el("circle", { className: "scg-aura", cx: 12, cy: 12, r: 10, opacity: 0.12, fill: paint }));

  const figure = chosen && !badge ? glyph.stateFigure ?? glyph.figure : glyph.figure;
  if (figure.length) {
    const group: Node["attrs"] = { className: `scg-figure${badge ? " scg-at" : glyph.turn && !mark ? " scg-turn" : ""}` };
    // The figure keeps still here, so a transform on it costs nothing. motion.css measures .scg-at from the canvas corner, as a plain SVG does.
    if (badge) Object.assign(group, { transform: `translate(${FIGURE_AT} ${FIGURE_AT}) scale(${FIGURE_SCALE})`, strokeWidth: round(width / FIGURE_SCALE) });
    if (mark?.dim) group.opacity = badge ? 0.6 : 0.4;
    // Own movement is for the sigil at rest in itself; with a state, only the state moves.
    children.push(el("g", group, shapes(figure, paint).map((node) => {
      if (!chosen || !("className" in node.attrs)) return node;
      const { className: _own, ...rest } = node.attrs;
      return { ...node, attrs: rest };
    })));
  }
  if (mark) {
    // The corner drawing is made in place and is a direct child of the svg: a group around a turning group makes every frame dearer.
    const corner = badge && mark.small ? mark.small : undefined;
    const drawn = mark.state === "running" && typeof progress === "number" && Number.isFinite(progress)
      ? (corner ? progressMark(progress, markPaint, CORNER, 3.74, 1.32, CORNER_SPAN) : progressMark(progress, markPaint, 12, 10, 2.2, RUN_SPAN))
      : (corner ?? mark.shapes).length ? el("g", { className: `scg-mark${corner ? " scg-corner" : ""} scg-m-${mark.motion}` }, shapes(corner ?? mark.shapes, markPaint)) : undefined;
    if (drawn && markPaint !== paint) drawn.attrs.stroke = markPaint;
    if (drawn) children.push(drawn);
  }
  return el("svg", attrs, children);
}

/** True if this drawing has anything that keeps moving and so is worth pausing off screen. */
export function moves(glyph: GlyphData, state?: GlyphState): boolean {
  const mark = (state && glyph.states?.[state]) ?? glyph.mark;
  if (mark) return mark.motion !== "rest" && mark.motion !== "crystallize" && mark.motion !== "fracture";
  return Boolean(glyph.turn || glyph.aura || glyph.figure.some(([, attrs]) => "className" in attrs));
}
