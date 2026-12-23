import { readSources } from "../compiler/build.mjs";
import { canonical } from "../compiler/validate.mjs";
import { STATES } from "../src/types.ts";

export { canonical, STATES };
export const FORMAT = "0.1";

const records = readSources();
/** Every sigil that may carry a state. A sealed sigil takes none, so it is never the thing of an event. */
export const THINGS = records.filter((r) => r.kind === "sigil" && !r.sealed).map((r) => r.id).sort();
export const ACTS = records.filter((r) => r.category === "action").map((r) => r.id).sort();

// A state may be reported only while the library has a glyph that draws it.
const drawn = new Set(records.filter((r) => r.state).map((r) => r.id));
for (const state of STATES) if (!drawn.has(`sc.glyph.state.${state}`)) throw new Error(`No glyph draws the state ${state}`);

/** What a person's action may lead to. */
export const ACT_STATES = {
  "sc.glyph.run": ["pending", "running"],
  "sc.glyph.pause": ["paused"],
  "sc.glyph.stop": ["idle"],
};
for (const id of [...ACTS, ...Object.keys(ACT_STATES)]) {
  if (!ACTS.includes(id) || !ACT_STATES[id]) throw new Error(`Action glyphs and their rules do not match: ${id}`);
}

export const REASONS = ["conflict", "denied", "error", "needs_approval", "needs_input", "offline", "quota", "timeout"];
const REASON_STATES = ["blocked", "failed", "unavailable"];
const KEYS = ["act", "agent", "attempt", "progress", "queue", "reason", "session", "state", "t", "thing", "workflow"];
const whole = (v, least, most) => Number.isSafeInteger(v) && v >= least && v <= most;
// A pattern test or a table lookup alone would take ["s000001"] for "s000001": both turn an array into its text.
const text = (v, pattern) => typeof v === "string" && pattern.test(v);

/** Every rule of SPEC.md that one record can break. Returns what is wrong, in words. */
export function checkEvent(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return ["an event is an object"];
  const errors = [], has = (k) => Object.hasOwn(r, k);
  for (const key of Object.keys(r)) if (!KEYS.includes(key)) errors.push(`"${key}" is not allowed`);
  for (const key of ["session", "state", "t", "thing", "workflow"]) if (!has(key)) errors.push(`needs "${key}"`);
  if (has("session") && !text(r.session, /^s[0-9]{6}$/)) errors.push("session has a form that is not allowed");
  if (has("workflow") && !text(r.workflow, /^w[0-9]{7}$/)) errors.push("workflow has a form that is not allowed");
  if (has("t") && !whole(r.t, 0, Number.MAX_SAFE_INTEGER)) errors.push("t must be a whole number of milliseconds, zero or more");
  if (has("thing") && !THINGS.includes(r.thing)) errors.push("thing must be a sigil that takes states");
  if (has("state") && !STATES.includes(r.state)) errors.push("state is not one of the nine");
  if (has("act") && !(typeof r.act === "string" && Object.hasOwn(ACT_STATES, r.act) && ACT_STATES[r.act].includes(r.state))) errors.push("act does not lead to this state");
  if (has("agent") && !text(r.agent, /^a[0-9]{2}$/)) errors.push("agent has a form that is not allowed");
  if (has("progress")) {
    if (r.state !== "running") errors.push("progress belongs only to running");
    const p = r.progress;
    if (typeof p !== "number" || !(p >= 0 && p <= 1) || Math.round(p * 100) / 100 !== p) errors.push("progress is 0 to 1, in hundredths");
  }
  if (has("attempt") && !(r.state === "pending" && whole(r.attempt, 2, 9))) errors.push("attempt is 2 to 9, on pending");
  if (has("queue") && !(r.state === "pending" && whole(r.queue, 1, 999))) errors.push("queue is 1 to 999, on pending");
  if (has("reason") && !(REASON_STATES.includes(r.state) && REASONS.includes(r.reason))) errors.push("reason is not allowed here");
  return errors;
}

/** One line of a stream to its record. The line must be the canonical text of the record, so the record gives the line back. */
export function readEvent(line, where = "line") {
  const r = JSON.parse(line);
  const errors = checkEvent(r);
  if (!errors.length && canonical(r) !== line) errors.push("is not in canonical form");
  if (errors.length) throw new Error(`${where}: ${errors.join("; ")}`);
  return r;
}

/** A whole stream: every line a valid event, time never going back, and one workflow in one session, on one thing. */
export function readStream(text) {
  if (text && !text.endsWith("\n")) throw new Error("A stream ends with a line break");
  const owner = new Map();
  let last = 0;
  return text.split("\n").slice(0, -1).map((line, i) => {
    const r = readEvent(line, `line ${i + 1}`);
    if (r.t < last) throw new Error(`line ${i + 1}: time goes back`);
    last = r.t;
    const key = `${r.session} ${r.thing} ${r.agent ?? ""}`;
    if ((owner.get(r.workflow) ?? key) !== key) throw new Error(`line ${i + 1}: ${r.workflow} changed its session, thing or agent`);
    owner.set(r.workflow, key);
    return r;
  });
}

const SYMBOL = /^(sc\.sigil\.[a-z0-9]+)\.state\.([a-z]+)(?:\.by\.([a-z]+))?$/;

/** The one-field form: the thing, the state, and the action that caused it if a person did. */
export const toSymbol = (r) => `${r.thing}.state.${r.state}${r.act ? `.by.${r.act.split(".").pop()}` : ""}`;

export function fromSymbol(symbol) {
  const m = SYMBOL.exec(symbol);
  const r = m && { thing: m[1], state: m[2], ...(m[3] && { act: `sc.glyph.${m[3]}` }) };
  if (!r || !THINGS.includes(r.thing) || !STATES.includes(r.state) || (r.act && !(Object.hasOwn(ACT_STATES, r.act) && ACT_STATES[r.act].includes(r.state)))) {
    throw new Error(`Not an event symbol: ${symbol}`);
  }
  return r;
}

/** The symbol without its thing: `running`, `pending.by.run`. Patterns are written in these. */
export const shapeOf = (symbol) => symbol.slice(symbol.indexOf(".state.") + 7);

/** What the symbol leaves out. The symbol and this together are the record. */
export const restOf = ({ thing, state, act, ...rest }) => rest;
export const joinEvent = (symbol, rest) => ({ ...rest, ...fromSymbol(symbol) });
