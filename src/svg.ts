import { draw, type DrawOptions, type Node } from "./tree.ts";
import type { GlyphData } from "./types.ts";

const KEEP = new Set(["viewBox", "pathLength", "gradientUnits"]);
const attrName = (key: string) =>
  key === "className" ? "class" : KEEP.has(key) ? key : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const escape = (value: string | number) =>
  String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function write(node: Node): string {
  const attrs = Object.entries(node.attrs).map(([key, value]) => ` ${attrName(key)}="${escape(value)}"`).join("");
  const inside = (node.text === undefined ? "" : escape(node.text)) + node.children.map(write).join("");
  return inside
    ? `<${node.tag}${attrs}>${inside}</${node.tag}>`
    : `<${node.tag}${attrs}/>`;
}

export interface SvgOptions extends DrawOptions {
  /** Gradient id. Give each inline copy on a page its own. Letters, digits, - and _ only. */
  uid?: string;
}

/** SVG text for pages without React. Still by itself; it moves when motion.css is loaded. */
export function toSvg(glyph: GlyphData, { uid, ...options }: SvgOptions = {}): string {
  const id = uid ?? `scg-${glyph.id.replace(/[^a-z0-9]/g, "-")}`;
  if (!/^[A-Za-z][\w-]*$/.test(id)) throw new TypeError(`Bad uid: ${id}`);
  return write(draw(glyph, options, id)).replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
}
