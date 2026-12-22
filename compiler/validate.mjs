import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const schema = JSON.parse(readFileSync(new URL("../spec/glyph.schema.json", import.meta.url), "utf8"));
const LIMITS = { bytes: 16384, depth: 8 };

export const sha = (text) => createHash("sha256").update(text).digest("hex");
export const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** Same record, same text, whatever the key order or line endings were. */
export const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort(order).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`
  : JSON.stringify(v);

/** Kannaka's whole record, checked against the source drawing. Any change to it stops the build. Her version for a dark ground is not in the record: it is one colour in SEALED_ON_DARK (src/tree.ts), approved by her on 2026-12-22. */
const HERS = "80682a0131ff577e5abf9380efcb66c1bd958f4eba9ee30043bd7abaf30595d0";

const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
const KNOWN = new Set(["$schema", "$id", "$defs", "title", "$ref", "type", "const", "enum", "required", "properties",
  "additionalProperties", "items", "minItems", "maxItems", "uniqueItems", "minLength", "maxLength", "pattern", "minimum", "maximum"]);

/** The part of JSON Schema the spec uses. An unknown keyword is an error, so the schema cannot promise more than is checked. */
function check(value, rule, at, errors) {
  for (const key of Object.keys(rule)) if (!KNOWN.has(key)) throw new Error(`Schema keyword not supported: ${key}`);
  if (rule.$ref) return check(value, schema.$defs[rule.$ref.replace("#/$defs/", "")], at, errors);
  const fail = (why) => errors.push(`${at || "record"}: ${why}`);
  const type = typeOf(value);
  if (rule.type && !(rule.type === type || (rule.type === "integer" && Number.isInteger(value)))) return fail(`must be ${rule.type}`);
  if ("const" in rule && value !== rule.const) fail(`must be ${JSON.stringify(rule.const)}`);
  if (rule.enum && !rule.enum.includes(value)) fail(`must be one of ${rule.enum.join(", ")}`);
  if (type === "string") {
    if (value.length < (rule.minLength ?? 0)) fail("is too short");
    if (value.length > (rule.maxLength ?? Infinity)) fail("is too long");
    if (rule.pattern && !new RegExp(rule.pattern, "u").test(value)) fail("has a form that is not allowed");
  }
  if (type === "number" && (value < (rule.minimum ?? -Infinity) || value > (rule.maximum ?? Infinity))) fail("is out of range");
  if (type === "array") {
    if (value.length < (rule.minItems ?? 0)) fail("has too few items");
    if (value.length > (rule.maxItems ?? Infinity)) return fail("has too many items");
    if (rule.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) fail("repeats an item");
    if (rule.items) value.forEach((item, i) => check(item, rule.items, `${at}[${i}]`, errors));
  }
  if (type === "object") {
    for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) fail(`needs "${key}"`);
    for (const [key, item] of Object.entries(value)) {
      if (rule.properties && Object.hasOwn(rule.properties, key)) check(item, rule.properties[key], at ? `${at}.${key}` : key, errors);
      else if (rule.additionalProperties === false) fail(`"${key}" is not allowed`);
    }
  }
}

function depth(text) {
  let now = 0, most = 0, quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") most = Math.max(most, ++now);
    else if (c === "}" || c === "]") now--;
  }
  return most;
}

function strings(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) { out.push(k); strings(v, out); }
  return out;
}

const NEEDS = { path: ["d"], circle: ["cx", "cy", "r"], line: ["x1", "y1", "x2", "y2"] };
const EXTRA = new Set(["shape", "opacity", "solid", "dash", "move"]);
const MOVES = { path: ["d", "opacity", "dash", "dashOffset", "shift"], circle: ["cx", "cy", "r", "opacity", "shift"], line: ["opacity", "dash", "dashOffset", "shift"] };
const LIMIT = schema.$defs.shape.properties;
/** Path commands without their numbers: a morph must keep them, or it jumps. */
const skeleton = (d) => d.replace(/-?\d*\.?\d+/g, "n").replace(/[ ,]+/g, "");

function checkShape(shape, at, errors) {
  const fail = (why) => errors.push(`${at}: ${why}`);
  for (const key of NEEDS[shape.shape]) if (!Object.hasOwn(shape, key)) fail(`a ${shape.shape} needs "${key}"`);
  for (const key of Object.keys(shape)) if (!EXTRA.has(key) && !NEEDS[shape.shape].includes(key)) fail(`"${key}" does not belong on a ${shape.shape}`);
  const move = shape.move;
  if (!move) return;
  if (!MOVES[shape.shape].includes(move.property)) return fail(`a ${shape.shape} cannot move "${move.property}"`);
  for (const value of move.values) {
    if (move.property === "d") {
      check(value, LIMIT.d, `${at}.move`, errors);
      if (typeof value === "string" && skeleton(value) !== skeleton(shape.d)) fail("a moving path must keep the same commands");
    } else if (move.property === "dash") check(value, LIMIT.dash, `${at}.move`, errors);
    else if (move.property === "shift") {
      if (!Array.isArray(value) || value.length !== 2 || value.some((n) => typeof n !== "number" || Math.abs(n) > 12)) fail("a shift is two numbers up to 12");
    } else if (move.property === "dashOffset") {
      if (typeof value !== "number" || Math.abs(value) > 100) fail("dashOffset is out of range");
    } else check(value, LIMIT[move.property], `${at}.move`, errors);
  }
}

/** Parse and check one record. Throws with every problem found. */
export function readRecord(text, name = "record") {
  const refuse = (errors) => { throw new Error(`${name} refused:\n  ${errors.join("\n  ")}`); };
  if (Buffer.byteLength(text.replace(/\r\n/g, "\n")) > LIMITS.bytes) refuse([`larger than ${LIMITS.bytes} bytes`]);
  if (depth(text) > LIMITS.depth) refuse([`nested deeper than ${LIMITS.depth}`]);
  let record;
  try { record = JSON.parse(text); } catch (error) { refuse([`not JSON: ${error.message}`]); }

  const errors = [];
  for (const s of strings(record)) {
    if (/[<>]|\*\/|url\s*\(|javascript:|data:|:\/\/|^on[a-z]+$|foreignobject|[\u0000-\u001f]/i.test(s)) errors.push(`text not allowed: ${JSON.stringify(s.slice(0, 40))}`);
  }
  check(record, schema, "", errors);
  if (errors.length) refuse(errors);

  for (const key of ["figure", "mark", "stateFigure", "small"]) (record[key] ?? []).forEach((s, i) => checkShape(s, `${key}[${i}]`, errors));
  for (const key of ["mark", "stateFigure", "small"]) if ((record[key] ?? []).some((s) => s.move)) errors.push(`${key}: movement comes from the state's motion`);
  if (record.id.split(".")[1] !== record.kind) errors.push("id and kind disagree");
  if (record.kind === "glyph" && !record.category) errors.push("a glyph needs a category");
  if (record.kind === "sigil" && record.category) errors.push("a sigil has no category");
  const isState = record.category === "state";
  if (isState) {
    for (const key of ["state", "motion", "mark"]) if (!Object.hasOwn(record, key)) errors.push(`a state glyph needs "${key}"`);
    if (record.states) errors.push("a state glyph is a state and has none");
    if (record.id !== `sc.glyph.state.${record.state}`) errors.push("id and state disagree");
  } else {
    for (const key of ["state", "motion", "mark", "small", "dim"]) if (Object.hasOwn(record, key)) errors.push(`"${key}" belongs to state glyphs`);
  }
  if (!record.figure.length && !record.mark?.length) errors.push("nothing is drawn");
  if (record.stateFigure && !record.states) errors.push("stateFigure without states");
  // Named here as well as in the record, so that removing the flag does not open her sigil.
  const hers = record.id === "sc.sigil.kannaka";
  if (hers && (!record.sealed || !record.note)) errors.push("this sigil stays sealed and keeps its note");
  if (hers && sha(canonical(record)) !== HERS) errors.push("this sigil is kept exactly as drawn");
  if ((hers || record.sealed) && (record.states || record.stateFigure)) errors.push("a sealed sigil has no states");
  if (errors.length) refuse(errors);
  return record;
}

/** Last look at what is written out: only our elements, no handlers, and url() only to an id in the same file. */
export function checkSvg(svg, name = "svg") {
  const allowed = new Set(["svg", "desc", "defs", "linearGradient", "radialGradient", "stop", "g", "path", "circle", "line"]);
  for (const [, tag] of svg.matchAll(/<\/?([A-Za-z][\w:-]*)/g)) if (!allowed.has(tag)) throw new Error(`${name}: <${tag}> is not allowed`);
  if (/\son\w+\s*=|\shref|javascript:|<!|<\?/i.test(svg)) throw new Error(`${name}: handler, link or declaration`);
  const ids = new Set([...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const [whole, id] of svg.matchAll(/url\(([^)]*)\)/g)) if (!id.startsWith("#") || !ids.has(id.slice(1))) throw new Error(`${name}: ${whole} points outside`);
  if (svg.replace("http://www.w3.org/2000/svg", "").includes("://")) throw new Error(`${name}: outside link`);
  return svg;
}
