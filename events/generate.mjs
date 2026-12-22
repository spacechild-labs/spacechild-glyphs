import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { canonical, checkEvent, FORMAT, shapeOf, THINGS, toSymbol } from "./format.mjs";

/** Made-up workflows. Nothing here was observed: every number below is an invention, chosen to look like work. */

export const SEED = 1;
/** Events asked for in each stream. A stream ends with the session that reaches the number, so it runs a little over. */
export const SIZES = {
  small: { train: 5000, validation: 1000, test: 1000, drift: 2000 },
  full: { train: 200000, validation: 20000, test: 20000, drift: 40000 },
};
const STREAMS = ["train", "validation", "test", "drift"];

const sha = (text) => createHash("sha256").update(text).digest("hex");

// Whole numbers only, so the same seed gives the same bytes on any machine.
function random(seed, name) {
  let a = 2166136261;
  for (const c of `${seed}:${name}`) a = Math.imul(a ^ c.codePointAt(0), 16777619);
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return (x ^ (x >>> 14)) >>> 0;
  };
  const int = (least, most) => least + (next() % (most - least + 1));
  return {
    int,
    chance: (permille) => next() % 1000 < permille,
    pick: (list) => list[next() % list.length],
    /** One key of a table of weights. */
    weighted(table) {
      const keys = Object.keys(table);
      let at = int(1, keys.reduce((sum, k) => sum + table[k], 0));
      for (const k of keys) if ((at -= table[k]) <= 0) return k;
    },
  };
}

/** Recurring pieces, written without the thing. A pattern plants them; the truth file counts them. */
export const MOTIFS = {
  start: ["pending.by.run", "running"],
  asked_queued: ["pending.by.run", "pending"],
  retry: ["failed", "pending", "running"],
  pause_resume: ["paused.by.pause", "running.by.run"],
  answered: ["blocked", "running"],
  blocked_stopped: ["blocked", "idle.by.stop"],
  came_back: ["unavailable", "pending", "running"],
  cancelled: ["running", "idle.by.stop"],
  lost: ["unavailable", "unknown"],
  flap: ["unavailable", "pending", "unavailable"],
  dismissed: ["succeeded", "idle"],
  blocked_failed: ["blocked", "failed"],
};

/** Each pattern in words, and the motifs it always holds. `start`, `asked_queued` and `dismissed` depend on the workflow: see its label. */
export const PATTERNS = {
  straight: { reads: "asked, running, succeeded", motifs: {} },
  retry: { reads: "fails once, tries again, succeeds", motifs: { retry: 1 } },
  gave_up: { reads: "fails three times and stops", motifs: { retry: 2 } },
  pause_resume: { reads: "a person pauses it, then runs it again", motifs: { pause_resume: 1 } },
  blocked_answered: { reads: "waits for a person, gets the answer, finishes", motifs: { answered: 1 } },
  blocked_stopped: { reads: "waits for a person, who stops it", motifs: { blocked_stopped: 1 } },
  unavailable_back: { reads: "cannot be reached at first, then runs", motifs: { came_back: 1 } },
  cancelled: { reads: "a person stops it while it runs", motifs: { cancelled: 1 } },
  lost: { reads: "rare: goes out of reach and its state is never learned", motifs: { lost: 1 } },
  flap: { reads: "rare: out of reach three times, then fails", motifs: { flap: 2 } },
  blocked_failed: { reads: "after the change only: waits for a person, then times out", motifs: { blocked_failed: 1 } },
};

const MIX = {
  straight: 640, retry: 90, gave_up: 25, pause_resume: 60, blocked_answered: 60, blocked_stopped: 20,
  unavailable_back: 50, cancelled: 48, lost: 4, flap: 3,
};
const thing = (steps, progress, pace, mix = {}) => ({ steps, progress, pace, mix: { ...MIX, ...mix } });
/** How each thing behaves: how many running events a full run has, whether it knows its progress, how slow it is, what goes wrong. */
export const PROFILES = {
  "sc.sigil.art": thing([2, 6], true, 6, { pause_resume: 100 }),
  "sc.sigil.development": thing([3, 3], true, 4, { retry: 160, gave_up: 50 }),
  "sc.sigil.experimental": thing([1, 8], false, 3, { retry: 200, gave_up: 120, lost: 10 }),
  "sc.sigil.fashion": thing([2, 4], true, 2),
  "sc.sigil.investing": thing([2, 2], true, 1, { blocked_answered: 180, unavailable_back: 120 }),
  "sc.sigil.learning": thing([5, 5], true, 5),
  "sc.sigil.portals": thing([1, 3], false, 1, { unavailable_back: 220, flap: 15, lost: 15 }),
  "sc.sigil.research": thing([4, 9], false, 8, { pause_resume: 140, cancelled: 80 }),
  "sc.sigil.shopping": thing([1, 1], false, 1, { blocked_answered: 300, blocked_stopped: 90 }),
  "sc.sigil.socials": thing([1, 2], false, 1, { cancelled: 100 }),
  // These two are seen only after the change in the drift stream.
  "sc.sigil.hardware": thing([4, 4], true, 5, { gave_up: 100 }),
  "sc.sigil.web3": thing([2, 2], false, 2, { unavailable_back: 200 }),
};
// A renamed or retired sigil stops the generator here.
for (const id of Object.keys(PROFILES)) if (!THINGS.includes(id)) throw new Error(`${id} is not a sigil that takes states`);

const pool = (counts, from = 1) => Object.entries(counts)
  .flatMap(([id, n]) => Array.from({ length: n }, () => id))
  .map((id, i) => ({ agent: `a${String(from + i).padStart(2, "0")}`, thing: `sc.sigil.${id}` }));
const AGENTS = pool({ development: 6, research: 4, art: 3, learning: 3, shopping: 3, socials: 3, investing: 2, portals: 2, experimental: 2, fashion: 2 });
const NEW_AGENTS = pool({ web3: 2, hardware: 2, development: 1 }, AGENTS.length + 1);

/** What is different after the change in the drift stream. */
export const CHANGES = [
  { kind: "rate", what: "sc.sigil.development fails and retries far more often", before: "retry 160, gave_up 50 in 1000", after: "retry 420, gave_up 110 in 1000" },
  { kind: "order", what: "on every thing, most workflows that wait for a person now time out: blocked is followed by failed, which never happened before", before: "blocked_failed 0", after: "blocked_failed takes four fifths of blocked_answered" },
  { kind: "new_symbols", what: "two sigils and five agents not seen before start work", things: ["sc.sigil.hardware", "sc.sigil.web3"], agents: NEW_AGENTS.map((a) => a.agent) },
  { kind: "timing", what: "every running step takes twice as long. Only the times show it: the symbols are the same", before: "1x", after: "2x" },
];

function changed(profile, id) {
  const mix = { ...profile.mix };
  if (id === "sc.sigil.development") Object.assign(mix, { retry: 420, gave_up: 110 });
  mix.blocked_failed = Math.round(mix.blocked_answered * 0.8);
  mix.blocked_answered -= mix.blocked_failed;
  return { ...profile, mix, slow: 2 };
}

/** One workflow as steps: a state, the wait before it, and the extra fields. */
function workflow(rng, profile) {
  const pattern = rng.weighted(profile.mix);
  const pace = profile.pace * (profile.slow ?? 1);
  const steps = [];
  const add = (state, wait, extra) => steps.push({ state, wait, ...extra });
  const full = rng.int(...profile.steps);
  const part = () => rng.int(1, full);
  let done = 0;
  // Running events `from` to `to` of a run that has `full` of them.
  const run = (from, to, first = rng.int(150, 2500)) => {
    for (let i = from; i <= to; i++) {
      const percent = Math.min(100, Math.max(done + 1, Math.round((100 * i) / (full + 1)) + rng.int(-3, 3)));
      add("running", i === from ? first : rng.int(300, 3000) * pace, profile.progress && { progress: (done = percent) / 100 });
    }
  };
  const fail = (reason) => add("failed", rng.int(200, 4000) * pace, { reason });
  const again = (attempt) => { done = 0; add("pending", rng.int(500, 5000) * (attempt - 1), { attempt }); };
  const stop = (least, most) => add("idle", rng.int(least, most), { act: "sc.glyph.stop" });
  const succeed = () => add("succeeded", rng.int(300, 3000) * pace);
  const failure = () => rng.pick(["error", "error", "timeout", "conflict", "denied"]);

  add("pending", 0, { act: "sc.glyph.run" });
  let queued = 0;
  if (pattern === "unavailable_back" || pattern === "flap") {
    const reason = rng.pick(["offline", "offline", "quota"]);
    for (let i = pattern === "flap" ? 3 : 1; i > 0; i--) {
      add("unavailable", rng.int(100, 30000), { reason });
      if (i > 1 || pattern !== "flap") add("pending", rng.int(5000, 120000));
    }
  } else if (rng.chance(180)) {
    let place = rng.int(1, 12);
    add("pending", rng.int(50, 400), { queue: place });
    queued = 1;
    if (place > 1 && rng.chance(400)) { add("pending", rng.int(500, 8000), { queue: rng.int(1, place - 1) }); queued = 2; }
  }

  if (pattern === "straight" || pattern === "unavailable_back") { run(1, full); succeed(); }
  if (pattern === "retry") { run(1, part()); fail(failure()); again(2); run(1, full); succeed(); }
  if (pattern === "gave_up") {
    for (const attempt of [1, 2, 3]) { if (attempt > 1) again(attempt); run(1, part()); fail(failure()); }
  }
  if (pattern === "pause_resume") {
    const at = part();
    run(1, at);
    add("paused", rng.int(300, 20000), { act: "sc.glyph.pause" });
    add("running", rng.int(2000, 600000), { act: "sc.glyph.run", ...(profile.progress && { progress: done / 100 }) });
    run(at + 1, full, rng.int(300, 3000) * pace);
    succeed();
  }
  if (pattern.startsWith("blocked")) {
    const at = part();
    run(1, at);
    add("blocked", rng.int(300, 3000) * pace, { reason: rng.pick(["needs_input", "needs_approval"]) });
    if (pattern === "blocked_answered") { run(Math.min(at + 1, full), full, rng.int(4000, 900000)); succeed(); }
    if (pattern === "blocked_stopped") stop(5000, 300000);
    if (pattern === "blocked_failed") add("failed", rng.int(600000, 900000), { reason: "timeout" });
  }
  if (pattern === "cancelled") { run(1, part()); stop(500, 15000); }
  if (pattern === "lost") { run(1, part()); add("unavailable", rng.int(1000, 30000), { reason: "offline" }); add("unknown", rng.int(60000, 600000)); }
  if (pattern === "flap") add("failed", rng.int(1000, 10000), { reason: "timeout" });

  const dismissed = steps.at(-1).state === "succeeded" && rng.chance(120);
  if (dismissed) add("idle", rng.int(20000, 3600000));
  return { pattern, queued, dismissed, steps };
}

const gap = (rng) => {
  const kind = rng.int(1, 100);
  // Mostly a short breath between bursts; now and then hours of nothing.
  return kind <= 70 ? rng.int(20000, 300000) : kind <= 92 ? rng.int(300000, 3600000)
    : kind <= 99 ? rng.int(3600000, 21600000) : rng.int(28800000, 72000000);
};

const count = (into, key, by = 1) => { into[key] = (into[key] ?? 0) + by; };
const sorted = (table) => Object.fromEntries(Object.keys(table).sort().map((k) => [k, table[k]]));

/** How often each motif stands inside a run of shapes. Overlaps count. */
export function motifsIn(shapes) {
  const found = {};
  for (const [name, motif] of Object.entries(MOTIFS)) {
    for (let i = 0; i + motif.length <= shapes.length; i++) if (motif.every((s, n) => shapes[i + n] === s)) count(found, name);
  }
  return found;
}

function stream(name, target, seed, ids) {
  const rng = random(seed, name);
  const events = [], labels = [];
  let sessionStart = 0, latest = 0, change = null;
  const before = name === "drift" ? Math.floor(target / 2) : Infinity;

  while (events.length < target) {
    const after = events.length >= before;
    if (after && !change) {
      // A clean cut: the first changed session starts after everything before it has ended.
      sessionStart = latest + rng.int(60000, 600000);
      change = { t: sessionStart, events_before: events.length, session: ids.session + 1, workflow: ids.workflow + 1 };
    }
    const session = ++ids.session;
    const all = after ? [...AGENTS, ...NEW_AGENTS] : AGENTS;
    const here = [];
    for (let n = rng.int(1, 4); here.length < n;) { const a = rng.pick(all); if (!here.includes(a)) here.push(a); }
    const free = new Map(here.map((a) => [a, 0]));
    let at = sessionStart;
    for (let burst = rng.int(1, 6); burst > 0; burst--) {
      let ready = here.filter((a) => free.get(a) <= at);
      if (!ready.length) { at = Math.min(...free.values()) + 1000; ready = here.filter((a) => free.get(a) <= at); }
      for (let n = rng.int(1, Math.min(3, ready.length)); n > 0; n--) {
        const who = ready.splice(rng.int(0, ready.length - 1), 1)[0];
        const profile = after ? changed(PROFILES[who.thing], who.thing) : PROFILES[who.thing];
        const made = workflow(rng, profile);
        const id = ++ids.workflow;
        let t = at + rng.int(0, 4000);
        const symbols = made.steps.map(({ state, wait, ...extra }, order) => {
          t += order ? Math.max(1, wait) : 0;
          const record = {
            session: `s${String(session).padStart(6, "0")}`, workflow: `w${String(id).padStart(7, "0")}`,
            t, thing: who.thing, agent: who.agent, state, ...extra,
          };
          events.push({ t, session, id, order, record });
          return toSymbol(record);
        });
        free.set(who, t);
        latest = Math.max(latest, t);
        labels.push({
          stream: name, session: `s${String(session).padStart(6, "0")}`, workflow: `w${String(id).padStart(7, "0")}`,
          thing: who.thing, agent: who.agent, pattern: made.pattern, queued: made.queued, dismissed: made.dismissed,
          events: symbols.length, motifs: sorted(motifsIn(symbols.map(shapeOf))), ...(name === "drift" && { changed: after }),
        });
      }
      at += gap(rng);
    }
    // Sessions overlap: the next one starts within four minutes of this one starting.
    sessionStart += rng.int(0, 240000);
  }

  events.sort((a, b) => a.t - b.t || a.session - b.session || a.id - b.id || a.order - b.order);
  for (const e of events) {
    const errors = checkEvent(e.record);
    if (errors.length) throw new Error(`The generator wrote a bad event: ${errors.join("; ")}`);
  }
  const text = events.map((e) => `${canonical(e.record)}\n`).join("");

  const patterns = {}, motifs = {}, symbols = {};
  for (const l of labels) { count(patterns, l.pattern); for (const [m, n] of Object.entries(l.motifs)) count(motifs, m, n); }
  for (const e of events) count(symbols, toSymbol(e.record));
  const pad = (n, width) => String(n).padStart(width, "0");
  return {
    text, labels,
    about: {
      events: events.length, sessions: new Set(labels.map((l) => l.session)).size, workflows: labels.length,
      last_t: events.at(-1).t, bytes: Buffer.byteLength(text), sha256: sha(text),
      patterns: sorted(patterns), motifs: sorted(motifs), symbols: sorted(symbols),
    },
    change: change && {
      ...change, session: `s${pad(change.session, 6)}`, workflow: `w${pad(change.workflow, 7)}`,
      first_line: change.events_before + 1, events_after: events.length - change.events_before, changes: CHANGES,
    },
  };
}

/** The whole corpus in memory: a map of file name to text. The same seed and size give the same bytes. */
export function generate({ seed = SEED, size = "small" } = {}) {
  if (!SIZES[size]) throw new Error(`Size is small or full, not ${size}`);
  const ids = { session: 0, workflow: 0 }, files = new Map(), streams = {}, labels = [];
  let drift;
  for (const name of STREAMS) {
    const made = stream(name, SIZES[size][name], seed, ids);
    files.set(`${name}.jsonl`, made.text);
    streams[name] = made.about;
    labels.push(...made.labels);
    if (made.change) drift = made.change;
  }
  const seen = new Set(["train", "validation", "test"].flatMap((name) => Object.keys(streams[name].symbols)));
  drift.new_symbols = Object.keys(streams.drift.symbols).filter((s) => !seen.has(s));
  const truth = {
    format: FORMAT, seed, size,
    note: "Made up by events/generate.mjs. No person or app was observed.",
    symbol_rule: "thing + '.state.' + state, then '.by.' + the last part of act when act is there",
    motifs: MOTIFS, patterns: PATTERNS, profiles: PROFILES,
    agents: Object.fromEntries([...AGENTS, ...NEW_AGENTS].map((a) => [a.agent, a.thing])),
    streams, drift,
  };
  files.set("labels.jsonl", labels.map((l) => `${canonical(l)}\n`).join(""));
  files.set("truth.json", `${JSON.stringify(truth, null, 2)}\n`);
  return { files, truth };
}

/** What the lock file holds for one size: enough to tell that a rebuilt corpus is the same one. */
export function summary(files) {
  return Object.fromEntries([...files].map(([name, text]) => [name, {
    bytes: Buffer.byteLength(text), ...(name.endsWith(".jsonl") && { lines: text.split("\n").length - 1 }), sha256: sha(text),
  }]));
}

const LOCK = fileURLToPath(new URL("corpus.lock.json", import.meta.url));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const option = (name, otherwise) => (args.includes(name) ? args[args.indexOf(name) + 1] : otherwise);
  if (args.includes("--lock")) {
    const lock = { format: FORMAT, seed: SEED, sizes: {} };
    for (const size of Object.keys(SIZES)) lock.sizes[size] = summary(generate({ size }).files);
    writeFileSync(LOCK, `${JSON.stringify(lock, null, 2)}\n`);
    console.log(`wrote ${LOCK}`);
  } else {
    const size = option("--size", "small"), seed = Number(option("--seed", SEED));
    const out = option("--out", fileURLToPath(new URL("out", import.meta.url)));
    if (!Number.isSafeInteger(seed)) throw new Error("The seed is a whole number");
    const { files } = generate({ seed, size });
    mkdirSync(out, { recursive: true });
    for (const [name, text] of files) writeFileSync(join(out, name), text);
    const made = summary(files);
    for (const [name, f] of Object.entries(made)) console.log(`${name.padEnd(18)}${String(f.lines ?? "").padStart(8)} lines${String(f.bytes).padStart(10)} bytes  ${f.sha256}`);
    if (seed === SEED) {
      const same = canonical(JSON.parse(readFileSync(LOCK, "utf8")).sizes[size]) === canonical(made);
      console.log(same ? "matches corpus.lock.json" : "DOES NOT MATCH corpus.lock.json");
      if (!same) process.exitCode = 1;
    }
  }
}
