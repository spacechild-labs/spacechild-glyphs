"use client";
import {
  createContext, createElement, forwardRef, useCallback, useContext, useEffect, useId, useRef,
} from "react";
import type { ButtonHTMLAttributes, CSSProperties, ReactElement, ReactNode, Ref, SVGProps } from "react";
import { pauseWhenHidden } from "./pause.ts";
import { draw, moves, type DrawOptions, type Node } from "./tree.ts";
import type { GlyphData, MotionSetting } from "./types.ts";

const Motion = createContext<MotionSetting>("system");

/** Sets motion for every glyph inside it. A glyph's own `motion` prop wins. */
export function GlyphMotion({ value, children }: { value: MotionSetting; children?: ReactNode }): ReactElement {
  return createElement(Motion.Provider, { value }, children);
}

type SvgRest = Omit<SVGProps<SVGSVGElement>,
  "ref" | "children" | "dangerouslySetInnerHTML" | "color" | "strokeWidth" | "width" | "height" | "viewBox" | "stroke" | "fill">;

export interface GlyphProps extends DrawOptions, Omit<SvgRest, keyof DrawOptions> {
  glyph: GlyphData;
  className?: string;
  style?: CSSProperties;
}

// Not Object.fromEntries: it is newer than the oldest browsers that show movement.
function pick(from: object, keep: (key: string, value: unknown) => boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(from)) if (keep(key, value)) out[key] = value;
  return out;
}

const toReact = (node: Node, key: number): ReactElement =>
  createElement(node.tag, { key, ...node.attrs }, node.text, ...node.children.map(toReact));

/** What a sealed glyph still takes: identity, names, events and its place on the page. Nothing that redraws it. */
const SEALED_PROPS = /^(id|role|tabIndex|lang|suppressHydrationWarning|aria-.+|on[A-Z].*|data-(?!(state|glyph|sealed|motion)$).+)$/;
const SEALED_STYLE = /^(display|visibility|position|inset.*|top|right|bottom|left|float|zIndex|margin.*|padding.*|boxSizing|(min|max)?(width|height|inlineSize|blockSize)|aspectRatio|flex.*|grid.*|order|(align|justify|place)Self|verticalAlign|cursor|pointerEvents|outline.*)$/i;

function checkSealed(glyph: GlyphData, props: object, style: object | undefined): void {
  const extra = (given: object, allowed: RegExp) => Object.entries(given).filter(([key, value]) => value !== undefined && !allowed.test(key)).map(([key]) => key);
  const asked = [...extra(props, SEALED_PROPS), ...extra(style ?? {}, SEALED_STYLE).map((key) => `style.${key}`)];
  if (asked.length) throw new TypeError(`${glyph.id} is shown only as drawn. Remove: ${asked.join(", ")}`);
}

export const Glyph = forwardRef<SVGSVGElement, GlyphProps>(function Glyph(props, ref: Ref<SVGSVGElement>) {
  const { glyph, state, progress, size, paint, field, color, strokeWidth, aura, motion, ground, layout, title, className, style, ...given } = props;
  // An unset prop or an empty name must not wipe out what the glyph says about itself.
  const rest = pick(given, (key, value) => value !== undefined && !(key === "aria-label" && !value)) as typeof given;
  const inherited = useContext(Motion);
  // useId is stable between server and client; its punctuation is not safe inside url().
  const uid = `scg-${useId().replace(/[^A-Za-z0-9]/g, "_")}`;
  const setting = motion ?? inherited;
  const live = setting !== "off" && moves(glyph, state);

  const node = useRef<SVGSVGElement | null>(null);
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const setRef = useCallback((el: SVGSVGElement | null) => {
    node.current = el;
    if (typeof ref === "function") {
      // A ref may return its own cleanup, as in React 19. It is kept here and not returned, because React 18 warns.
      const undo = cleanup.current;
      cleanup.current = undefined;
      if (!el && undo) return undo();
      const result: unknown = ref(el);
      if (el && typeof result === "function") cleanup.current = result as () => void;
    }
    else if (ref) (ref as { current: SVGSVGElement | null }).current = el;
  }, [ref]);
  useEffect(() => (live && node.current ? pauseWhenHidden(node.current) : undefined), [live]);

  if (glyph.sealed) checkSealed(glyph, rest, style);
  const root = draw(glyph, { state, progress, size, paint, field, color, strokeWidth, aura, motion: setting, ground, layout, title }, uid);
  const { "aria-hidden": hidden, ...drawn } = root.attrs;
  const named = rest["aria-label"] || rest["aria-labelledby"];
  // The data attributes say what was really drawn, so the app cannot overwrite them.
  const facts = pick(drawn, (key) => key.startsWith("data-"));
  return createElement("svg", {
    ...drawn, ...(named ? { role: "img" } : hidden && { "aria-hidden": hidden }), ...rest, ...facts, className: className ? `scg ${className}` : "scg", style, ref: setRef,
  }, ...root.children.map(toReact));
});

export interface GlyphButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label" | "color" | "title">,
    Pick<DrawOptions, "state" | "progress" | "size" | "paint" | "field" | "color" | "strokeWidth" | "motion" | "ground" | "layout"> {
  glyph: GlyphData;
  /** What pressing it does. Always required. */
  label: string;
  /** Show the label as text next to the glyph. */
  showLabel?: boolean;
}

export const GlyphButton = forwardRef<HTMLButtonElement, GlyphButtonProps>(function GlyphButton(props, ref) {
  const { glyph, label, showLabel, state, progress, size, paint, field, color, strokeWidth, motion, ground, layout, className, type, ...rest } = props;
  if (typeof label !== "string" || !label.trim()) throw new TypeError("GlyphButton needs a label");
  return createElement("button", {
    ...rest, ref, type: type ?? "button", className: className ? `scg-button ${className}` : "scg-button",
    ...(showLabel ? {} : { "aria-label": label, title: label }),
  },
    createElement(Glyph, { glyph, state, progress, size, paint, field, color, strokeWidth, motion, ground, layout }),
    showLabel ? createElement("span", null, label) : null);
});

export type { GlyphData, GlyphState, GlyphField, MotionSetting } from "./types.ts";
