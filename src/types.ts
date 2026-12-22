export const STATES = [
  "idle", "pending", "running", "paused", "blocked",
  "succeeded", "failed", "unavailable", "unknown",
] as const;
export type GlyphState = (typeof STATES)[number];

export const MOTIONS = [
  "rest", "pulse", "orbit", "converge", "expand", "crystallize", "fracture", "transport",
] as const;
export type GlyphMotionName = (typeof MOTIONS)[number];

export type GlyphField = "aurora" | "plasma" | "void" | "ember" | "neon" | "bloom";

/** off: always still. on: always moving. system: follow the reader's reduced motion setting. */
export type MotionSetting = "off" | "on" | "system";

export type ShapeTag = "path" | "circle" | "line";
export type Shape = readonly [ShapeTag, Readonly<Record<string, string | number>>];

export interface StateMark {
  readonly state: GlyphState;
  readonly motion: GlyphMotionName;
  readonly shapes: readonly Shape[];
  /** Drawn at small sizes, where a ring would crowd the figure: in the bottom right corner of the canvas, about 18.72, 18.72. Without it the shapes above are used. */
  readonly small?: readonly Shape[];
  /** The figure steps back behind the mark. */
  readonly dim?: true;
}

export interface GlyphData {
  readonly id: string;
  readonly kind: "sigil" | "glyph";
  readonly name: string;
  readonly means: string;
  readonly field: GlyphField;
  /** shape: the colour spans each stroke, as first drawn. canvas: it spans the whole mark. */
  readonly span: "shape" | "canvas";
  readonly aura?: true;
  readonly turn?: true;
  readonly figure: readonly Shape[];
  /** Set on the generic state glyphs, which are a state. */
  readonly mark?: StateMark;
  readonly states?: Readonly<Partial<Record<GlyphState, StateMark>>>;
  readonly stateFigure?: readonly Shape[];
  /** Drawn one way only: no states, no recolouring. The one exception is a version for a dark ground that its owner approved; see SEALED_ON_DARK. */
  readonly sealed?: true;
  readonly note?: string;
}
