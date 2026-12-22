import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readSources } from "../compiler/build.mjs";
import {
  ACTS, canonical, checkEvent, fromSymbol, joinEvent, readEvent, readStream, REASONS, restOf, shapeOf, STATES, THINGS, toSymbol,
} from "../events/format.mjs";
import { generate, MOTIFS, motifsIn, PATTERNS, SIZES, summary } from "../events/generate.mjs";
import { symbolLines } from "../events/symbols.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../events/${name}`, import.meta.url), "utf8"));
const lock = read("corpus.lock.json");
const { files, truth } = generate({ size: "small" });
const STREAMS = ["train", "validation", "test", "drift"];
const streams = Object.fromEntries(STREAMS.map((name) => [name, readStream(files.get(`${name}.jsonl`))]));
const labels = files.get("labels.jsonl").split("\n").slice(0, -1).map((line) => JSON.parse(line));
const base = { session: "s000001", workflow: "w0000001", t: 0, thing: "sc.sigil.development", state: "running" };

test("the schema names the library's real ids", () => {
  const { properties } = read("event.schema.json");
  const sigils = readSources().filter((r) => r.kind === "sigil");
  assert.deepEqual(properties.thing.enum, sigils.filter((r) => !r.sealed).map((r) => r.id).sort());
  assert.deepEqual(properties.thing.enum, THINGS);
  assert.deepEqual(properties.act.enum, ACTS);
  assert.deepEqual(properties.state.enum, [...STATES]);
  assert.deepEqual(properties.reason.enum, REASONS);
});

test("refuses what the format does not allow", () => {
  const refuses = (change, why) => assert.match(checkEvent({ ...base, ...change }).join("; "), why);
  assert.deepEqual(checkEvent({ ...base, progress: 0.62, agent: "a01" }), []);
  refuses({ thing: "sc.sigil.kannaka" }, /takes states/);
  refuses({ thing: "sc.glyph.run" }, /takes states/);
  refuses({ state: "done" }, /nine/);
  refuses({ t: 1.5 }, /whole number/);
  refuses({ t: -1 }, /whole number/);
  refuses({ note: "hello" }, /not allowed/);
  refuses({ state: "paused", progress: 0.5 }, /only to running/);
  refuses({ progress: 0.123 }, /hundredths/);
  refuses({ progress: 1.2 }, /hundredths/);
  refuses({ act: "sc.glyph.stop" }, /does not lead/);
  refuses({ reason: "timeout" }, /not allowed here/);
  refuses({ attempt: 2 }, /on pending/);
  refuses({ queue: 0, state: "pending" }, /on pending/);
  // A one-element array reads as its text in a pattern test or a table lookup; the schema says string.
  refuses({ session: ["s000001"] }, /session has a form/);
  refuses({ session: [["s000001"]] }, /session has a form/);
  refuses({ workflow: ["w0000001"] }, /workflow has a form/);
  refuses({ agent: ["a01"] }, /agent has a form/);
  refuses({ act: ["sc.glyph.run"] }, /does not lead/);
  refuses({ act: "toString" }, /does not lead/);
  assert.throws(() => readEvent(canonical({ ...base, session: ["s000001"] })), /session has a form/);
  assert.throws(() => fromSymbol("sc.sigil.art.state.running.by.toString"), /Not an event symbol/);
  assert.match(checkEvent({ state: "idle" }).join("; "), /needs "workflow"/);
  assert.throws(() => readEvent(JSON.stringify(base)), /canonical/);
  assert.throws(() => readStream(`${canonical({ ...base, t: 5 })}\n${canonical(base)}\n`), /time goes back/);
  assert.throws(() => readStream(`${canonical(base)}\n${canonical({ ...base, session: "s000002" })}\n`), /changed its session/);
});

test("the symbol follows the written rule and reads back", () => {
  assert.equal(toSymbol(base), "sc.sigil.development.state.running");
  assert.equal(toSymbol({ ...base, state: "pending", act: "sc.glyph.run" }), "sc.sigil.development.state.pending.by.run");
  assert.equal(toSymbol({ ...base, thing: "sc.sigil.web3", state: "idle", act: "sc.glyph.stop" }), "sc.sigil.web3.state.idle.by.stop");
  assert.equal(shapeOf("sc.sigil.web3.state.idle.by.stop"), "idle.by.stop");
  assert.deepEqual(fromSymbol("sc.sigil.art.state.paused.by.pause"), { thing: "sc.sigil.art", state: "paused", act: "sc.glyph.pause" });
  for (const bad of ["sc.sigil.kannaka.state.running", "sc.sigil.art.state.done", "sc.sigil.art.state.running.by.stop", "sc.glyph.run", "sc.sigil.art.running"]) {
    assert.throws(() => fromSymbol(bad), /Not an event symbol/, bad);
  }
});

test("exact records come back, from the line and from symbol plus the rest", () => {
  let withMore = 0;
  for (const name of STREAMS) {
    const lines = files.get(`${name}.jsonl`).split("\n").slice(0, -1);
    lines.forEach((line, i) => {
      const r = streams[name][i];
      assert.equal(canonical(JSON.parse(line)), line);
      assert.equal(canonical(joinEvent(toSymbol(r), restOf(r))), line);
      if (Object.keys(restOf(r)).length > 3) withMore++;
    });
  }
  // The symbol alone is not the record: nearly every event carries more than its ids and time.
  assert.ok(withMore > 8000);
});

test("the same seed gives the same bytes, and they are the locked ones", () => {
  assert.deepEqual([...generate({ size: "small" }).files], [...files]);
  assert.deepEqual(summary(files), lock.sizes.small);
  assert.notEqual(generate({ seed: 2, size: "small" }).files.get("train.jsonl"), files.get("train.jsonl"));
  for (const name of STREAMS) {
    const over = streams[name].length - SIZES.small[name];
    assert.ok(over >= 0 && over < 200, `${name} is ${streams[name].length} events`);
  }
});

test("the full corpus is the locked one", () => {
  const full = generate({ size: "full" });
  assert.deepEqual(summary(full.files), lock.sizes.full);
  for (const id of [/"w[0-9]{7}"/g, /"s[0-9]{6}"/g]) {
    const ids = STREAMS.map((name) => new Set(full.files.get(`${name}.jsonl`).match(id)));
    for (const [i, a] of ids.entries()) for (const b of ids.slice(i + 1)) assert.ok(a.size > 500 && a.isDisjointFrom(b));
  }
});

test("the splits are sealed: no session and no workflow is in two streams", () => {
  for (const key of ["session", "workflow"]) {
    const sets = STREAMS.map((name) => new Set(streams[name].map((r) => r[key])));
    for (const [i, a] of sets.entries()) for (const b of sets.slice(i + 1)) assert.ok(a.isDisjointFrom(b), key);
    assert.equal(new Set(labels.map((l) => l[key])).size, sets.reduce((n, s) => n + s.size, 0));
  }
  for (const name of STREAMS) {
    const mine = labels.filter((l) => l.stream === name);
    assert.deepEqual(new Set(mine.map((l) => l.workflow)), new Set(streams[name].map((r) => r.workflow)));
    assert.equal(mine.length, truth.streams[name].workflows);
  }
});

test("the truth file counts what is really in the streams", () => {
  for (const name of STREAMS) {
    const byWorkflow = Map.groupBy(streams[name], (r) => r.workflow);
    const total = {};
    for (const label of labels.filter((l) => l.stream === name)) {
      const shapes = byWorkflow.get(label.workflow).map((r) => shapeOf(toSymbol(r)));
      const found = motifsIn(shapes);
      assert.deepEqual(found, label.motifs);
      assert.equal(shapes.length, label.events);
      assert.equal(shapes[0], "pending.by.run");
      const planted = { ...PATTERNS[label.pattern].motifs };
      if (label.queued) planted.asked_queued = 1;
      if (label.dismissed) planted.dismissed = 1;
      if (shapes[1] === "running") planted.start = 1;
      assert.deepEqual(found, planted, `${label.workflow} ${label.pattern}`);
      for (const [m, n] of Object.entries(found)) total[m] = (total[m] ?? 0) + n;
    }
    assert.deepEqual(total, truth.streams[name].motifs);
    assert.equal(truth.streams[name].events, streams[name].length);
  }
  assert.deepEqual(Object.keys(truth.motifs), Object.keys(MOTIFS));
});

test("the corpus has every kind of thing it promises", () => {
  const train = streams.train, seen = truth.streams.train.patterns;
  for (const pattern of Object.keys(PATTERNS)) if (pattern !== "blocked_failed") assert.ok(seen[pattern] > 0, pattern);
  assert.ok(seen.lost + seen.flap < 0.02 * truth.streams.train.workflows);
  assert.deepEqual(new Set(train.map((r) => r.state)), new Set(STATES));
  assert.ok(train.some((r) => r.progress > 0 && r.progress < 1));
  assert.ok(train.some((r) => r.attempt === 3) && train.some((r) => r.queue > 1));
  // Agents interleave: somewhere an event of another workflow stands between two events of one.
  const firstLast = new Map();
  train.forEach((r, i) => firstLast.set(r.workflow, [firstLast.get(r.workflow)?.[0] ?? i, i]));
  const broken = [...firstLast].filter(([id, [a, b]]) => train.slice(a, b + 1).some((r) => r.workflow !== id && r.session === train[a].session));
  assert.ok(broken.length > 50);
  // Long idle gaps inside one session.
  const last = new Map();
  let hours = 0;
  for (const r of train) { if (r.t - (last.get(r.session) ?? r.t) > 3600000) hours++; last.set(r.session, r.t); }
  assert.ok(hours > 5);
});

test("the drift stream changes at the recorded point, and nowhere else", () => {
  const { drift } = truth, rows = streams.drift;
  const before = rows.slice(0, drift.first_line - 1), after = rows.slice(drift.first_line - 1);
  assert.equal(before.length, drift.events_before);
  assert.equal(after.length, drift.events_after);
  assert.ok(before.every((r) => r.t < drift.t) && after.every((r) => r.t >= drift.t));
  assert.equal(after[0].session, drift.session);
  const changed = new Set(labels.filter((l) => l.changed).map((l) => l.workflow));
  assert.ok(before.every((r) => !changed.has(r.workflow)) && after.every((r) => changed.has(r.workflow)));
  const fresh = (r) => ["sc.sigil.hardware", "sc.sigil.web3"].includes(r.thing);
  assert.ok(after.some(fresh));
  for (const name of ["train", "validation", "test"]) assert.ok(!streams[name].some(fresh) && !truth.streams[name].motifs.blocked_failed);
  assert.ok(!before.some(fresh) && !labels.some((l) => !l.changed && l.pattern === "blocked_failed"));
  assert.ok(truth.streams.drift.motifs.blocked_failed > 0);
  assert.ok(drift.new_symbols.some((s) => s.startsWith("sc.sigil.web3.")));
  for (const s of drift.new_symbols) assert.ok(!truth.streams.train.symbols[s]);
});

test("the one-field form keeps order, or groups by workflow", () => {
  const text = files.get("test.jsonl");
  const byTime = symbolLines(text).split("\n").slice(0, -1).map((l) => JSON.parse(l));
  assert.deepEqual(byTime.map((r) => r.event), streams.test.map(toSymbol));
  assert.deepEqual(Object.keys(byTime[0]), ["event", "session", "t", "workflow"]);
  const grouped = symbolLines(text, { by: "workflow" }).split("\n").slice(0, -1).map((l) => JSON.parse(l));
  assert.equal(grouped.filter((r, i) => r.workflow !== grouped[i - 1]?.workflow).length, new Set(grouped.map((r) => r.workflow)).size);
  assert.deepEqual(grouped.map((r) => canonical(r)).sort(), byTime.map((r) => canonical(r)).sort());
});

// Set KUTE_BIN to a kute program to run this. Without it the test is skipped, not passed.
test("KUTE's events container gives the same bytes back", { skip: !process.env.KUTE_BIN && "KUTE_BIN is not set" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "glyph-events-"));
  try {
    const kute = (...args) => execFileSync(process.env.KUTE_BIN, args, { encoding: "utf8" });
    writeFileSync(join(dir, "in.jsonl"), files.get("test.jsonl"));
    kute("events", "pack", join(dir, "in.jsonl"), "--output", join(dir, "in.kev"), "--symbol-field", "state", "--time-field", "t", "--group-field", "workflow");
    kute("events", "unpack", join(dir, "in.kev"), "--output", join(dir, "back.jsonl"));
    assert.equal(readFileSync(join(dir, "back.jsonl"), "utf8"), files.get("test.jsonl"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
