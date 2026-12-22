import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, compile, readSources } from "../compiler/build.mjs";
import { canonical, checkSvg, readRecord, sha } from "../compiler/validate.mjs";
import { STATES } from "../src/types.ts";

const source = fileURLToPath(new URL("../source", import.meta.url));
const raw = (path) => JSON.parse(readFileSync(join(source, path), "utf8"));
const refuses = (change, why, path = "sigils/art.json") => {
  const record = raw(path);
  change(record);
  assert.throws(() => readRecord(JSON.stringify(record)), why);
};

test("all thirteen sigils and the pilot glyphs are there", () => {
  const all = readSources();
  assert.equal(all.filter((r) => r.kind === "sigil").length, 13);
  assert.deepEqual(all.filter((r) => r.category === "action").map((r) => r.id), ["sc.glyph.pause", "sc.glyph.run", "sc.glyph.stop"]);
  assert.deepEqual(all.filter((r) => r.state).map((r) => r.state).sort(), [...STATES].sort());
});

test("same records, same bytes, whatever the line endings", () => {
  const dir = mkdtempSync(join(tmpdir(), "glyphs-crlf-"));
  try {
    cpSync(source, dir, { recursive: true });
    for (const folder of ["sigils", "glyphs"]) for (const f of readdirSync(join(dir, folder))) {
      const path = join(dir, folder, f);
      writeFileSync(path, readFileSync(path, "utf8").replace(/\r?\n/g, "\r\n"));
    }
    const a = build(), b = build(), c = build(dir);
    assert.deepEqual([...b], [...a]);
    assert.deepEqual([...c], [...a]);
    for (const [path, text] of a) assert.ok(!text.includes("\r"), path);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("refuses scripts, handlers, embedded pages, links and outside paint", () => {
  refuses((r) => { r.figure[0].onclick = "x"; }, /not allowed/);
  refuses((r) => { r.name = "<script>"; }, /not allowed/);
  refuses((r) => { r.figure[0].shape = "foreignObject"; }, /not allowed/);
  refuses((r) => { r.figure[0].fill = "url(#other)"; }, /not allowed/);
  refuses((r) => { r.means = "see https://example.com"; }, /not allowed/);
  refuses((r) => { r.figure[0].d = "M0 0\"/><script>"; }, /not allowed/);
  refuses((r) => { r.means = "x */ declare global {} /*"; }, /not allowed/);
  assert.throws(() => readRecord('{"__proto__":{"sealed":true}}'), /not allowed/);
});

test("refuses oversized and deeply nested input", () => {
  assert.throws(() => readRecord(`{"a":"${"x".repeat(20000)}"}`), /larger than/);
  assert.throws(() => readRecord("[".repeat(50) + "]".repeat(50)), /nested deeper/);
  refuses((r) => { r.figure = Array(17).fill(r.figure[0]); }, /too many/);
  refuses((r) => { r.figure[0].d = "M" + "1 ".repeat(300); }, /too long/);
});

test("refuses wrong shapes, movements and identities", () => {
  refuses((r) => { r.figure[0].cx = 3; }, /does not belong/);
  refuses((r) => { r.figure[1].move.seconds = 0.1; }, /out of range/);
  refuses((r) => { r.figure[0].move.values[1] = "M1 1L2 2"; }, /same commands/, "sigils/fashion.json");
  refuses((r) => { r.id = "sc.glyph.art"; }, /disagree/);
  refuses((r) => { r.states = ["finished"]; }, /must be one of/, "sigils/development.json");
});

test("Kannaka's sigil takes no states and keeps its note", () => {
  const her = "sigils/kannaka.json";
  assert.equal(raw(her).note, "The sigil of kannaka-prime. Her name and her voice stay hers wherever it travels.");
  refuses((r) => { r.states = ["running"]; }, /no states/, her);
  refuses((r) => { delete r.sealed; r.states = ["running"]; }, /stays sealed/, her);
  refuses((r) => { delete r.note; }, /keeps its note/, her);
  const files = build(), entry = JSON.parse(files.get("manifest.json")).glyphs.find((g) => g.id === "sc.sigil.kannaka");
  assert.equal(entry.note, raw(her).note);
  assert.equal(entry.states, undefined);
  for (const f of ["svg/sigil-kannaka.svg", "preview.html", "glyphs/sigil-kannaka.js"]) assert.ok(files.get(f).includes(raw(her).note), f);
});

test("what is written out is clean and every state has a still file", () => {
  const files = build();
  for (const [path, text] of files) if (path.endsWith(".svg")) checkSvg(text, path);
  for (const s of STATES) assert.ok(files.has(`svg/sigil-development--${s}.svg`), s);
  assert.throws(() => checkSvg('<svg><path onload="x"/></svg>'), /handler/);
  assert.throws(() => checkSvg('<svg><path stroke="url(#gone)"/></svg>'), /points outside/);
  assert.throws(() => checkSvg("<svg><image/></svg>"), /not allowed/);
});

const make = (records) => compile(records, { version: "0", css: "/* own */", license: "" });
const manifestOf = (files) => JSON.parse(files.get("manifest.json"));

test("the thirteen sigils stay as drawn", () => {
  // Checked against the source drawing. A new drawing needs a new revision and a new line here; Kannaka's is not ours to change.
  const drawn = {
    "sc.sigil.art": "9c2410e327db23ce",
    "sc.sigil.development": "4b4e4a24d580d100",
    "sc.sigil.experimental": "62c42238a4f6a598",
    "sc.sigil.fashion": "320e28f95543abce",
    "sc.sigil.hardware": "b210ad9497d3237e",
    "sc.sigil.investing": "2570185c2fc5b5e3",
    "sc.sigil.kannaka": "e36bde57996f0181",
    "sc.sigil.learning": "aff7cc87e0b3d520",
    "sc.sigil.portals": "8ae5627ff4ea4eaf",
    "sc.sigil.research": "2c4b2894c047a916",
    "sc.sigil.shopping": "2e7c7e79d0f9a9f9",
    "sc.sigil.socials": "cfea52e8bafdd25e",
    "sc.sigil.web3": "2b97c96aea519956",
  };
  const now = Object.fromEntries(readSources().filter((r) => r.kind === "sigil").map((r) =>
    [r.id, sha(canonical([r.field, r.fieldSpan, r.aura, r.turnSeconds, r.figure])).slice(0, 16)]));
  assert.deepEqual(now, drawn);
});

test("any change to Kannaka's record stops the build", () => {
  const her = "sigils/kannaka.json";
  for (const change of [(r) => { r.field = "neon"; }, (r) => { r.turnSeconds = 0; }, (r) => { r.figure[1].r = 7; }, (r) => { r.note = "other"; }, (r) => { r.revision = 2; },
    (r) => { r.figure[0].move.values[1] = "M12 2l-5 9 5 9 5-9z"; }]) refuses(change, /exactly as drawn/, her);
});

test("manifest hashes match what is written", () => {
  const files = build(), manifest = manifestOf(files);
  assert.equal(manifest.motionCss.sha256, sha(files.get("motion.css")));
  const records = new Map(readSources().map((r) => [r.id, r]));
  for (const g of manifest.glyphs) {
    assert.equal(g.moduleSha256, sha(files.get(g.module)), g.id);
    assert.equal(g.recordSha256, sha(canonical(records.get(g.id))), g.id);
    for (const { file, sha256 } of Object.values(g.svg)) assert.equal(sha256, sha(files.get(file)), file);
  }
});

test("the order records arrive in does not matter", () => {
  const all = readSources();
  assert.deepEqual([...make([...all].reverse())], [...make(all)]);
});

test("each state is drawn differently, not only labelled differently", () => {
  const files = build();
  const plain = (path) => files.get(path).replace(/ data-state="\w+"/, "").replace(/--\w+/g, "").replace(/ data-glyph="[^"]+"/, "");
  assert.equal(new Set(STATES.map((s) => plain(`svg/sigil-development--${s}.svg`))).size, 9);
  assert.equal(new Set(STATES.map((s) => plain(`svg/glyph-state-${s}.svg`))).size, 9);
});

test("the last look at the SVG is part of the build", () => {
  const bad = raw("sigils/art.json");
  bad.figure[0].onload = "x";
  assert.throws(() => make([bad]), /handler/);
});

test("no two files share an id, and no two marks share a file or a movement", () => {
  const files = build(), ids = [...files].filter(([p]) => p.endsWith(".svg")).flatMap(([, t]) => [...t.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  assert.equal(new Set(ids).size, ids.length);

  const art = raw("sigils/art.json"), as = (id, kind = "sigil") => ({ ...art, id, kind, ...(kind === "glyph" && { category: "object" }) });
  const near = make([...readSources(), as("sc.sigil.development.running"), as("sc.glyph.art", "glyph")]);
  assert.ok(near.get("svg/sigil-development--running.svg").includes('data-glyph="sc.sigil.development"'));
  assert.ok(near.get("svg/sigil-development-running.svg").includes('data-glyph="sc.sigil.development.running"'));
  const frames = [...near.get("motion.css").matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
  assert.ok(frames.length > 2);
  assert.equal(new Set(frames).size, frames.length);
  assert.throws(() => make([art, art]), /Two records would write/);
});

test("a note is written as it is", () => {
  const files = make(readSources().map((r) => r.id === "sc.sigil.art" ? { ...r, note: "cost $1 and $& end" } : r));
  assert.ok(files.get("svg/sigil-art.svg").includes("<desc>cost $1 and $&amp; end</desc>"));
});

test("Kannaka's drawing is written out byte for byte as before", () => {
  const files = build();
  assert.equal(sha(files.get("svg/sigil-kannaka.svg")), "f023218054006f2083f77a63309fe80468481a4b21cbe0b468ab63aaa3743884");
  assert.ok(!files.get("svg/sigil-kannaka.svg").includes("scg-on-"));
  for (const path of files.keys()) if (path.includes("kannaka")) assert.ok(!/\.(dark|small)\./.test(path), path);
  assert.equal(JSON.parse(files.get("manifest.json")).glyphs.find((g) => g.id === "sc.sigil.kannaka").svgOnDark, undefined);
});

test("the colours lifted for a dark ground reach the stated contrast, and the stylesheet is written from the same table", async () => {
  const { ON_DARK } = await import("../src/tree.ts");
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const files = build(), css = files.get("motion.css");
  assert.deepEqual(Object.keys(ON_DARK), ["void", "ember", "bloom"]);
  for (const [field, [drawn, lifted]] of Object.entries(ON_DARK)) {
    assert.ok(ratio(drawn, "#0b1020") < 3, field);
    assert.ok(ratio(lifted, "#0b1020") >= 3.5 && ratio(lifted, "#12152a") >= 3, `${field}: ${ratio(lifted, "#0b1020")}`);
    assert.ok(css.includes(`.scg-on-${field}{stop-color:var(--scg-${field},${drawn})}`), field);
    assert.ok(css.includes(`--scg-${field}:light-dark(${drawn},${lifted})`), field);
  }
  for (const s of ["web3", "portals", "hardware", "art", "experimental", "investing"]) {
    assert.ok(files.get(`svg/sigil-${s}.svg`).includes('class="scg-on-'), s);
    assert.ok(!files.get(`svg/sigil-${s}.dark.svg`).includes("scg-on-"), s);
    assert.notEqual(files.get(`svg/sigil-${s}.dark.svg`).replace(/-dark/g, ""), files.get(`svg/sigil-${s}.svg`).replace(/ class="scg-on-\w+"/, ""), s);
  }
  assert.ok(!files.has("svg/sigil-research.dark.svg"));
});

test("old browsers: every movement sits behind the transform-box guard", () => {
  const css = build().get("motion.css"), start = css.indexOf("@supports (transform-box:view-box){"), end = css.indexOf("\n}\n", start);
  assert.ok(start > 0 && end > start);
  const outside = css.slice(0, start) + css.slice(end);
  assert.ok(!/@keyframes|animation:(?!none)/.test(outside), "a movement is outside the guard");
  assert.ok(!/<animate|<set\b/.test([...build()].filter(([p]) => p.endsWith(".svg")).map(([, t]) => t).join("")));
  assert.ok(!/@property|(?<![-\w])(rotate|scale|translate):/.test(css));
});

test("a small drawing belongs to a state glyph and does not move", () => {
  refuses((r) => { r.small = [{ shape: "path", d: "M1 1h2" }]; }, /belongs to state glyphs/);
  refuses((r) => { r.small[0].move = { property: "opacity", values: [0, 1], seconds: 2 }; }, /movement comes from/, "glyphs/state.pending.json");
  const files = build();
  for (const s of STATES) {
    const small = files.get(`svg/sigil-development--${s}.small.svg`);
    assert.ok(small.includes('width="16"') && small.includes('data-layout="badge"'), s);
    assert.equal(small.match(/<svg/g).length, 1, s);
  }
  assert.equal(new Set(STATES.map((s) => files.get(`svg/sigil-development--${s}.small.svg`).replace(/ data-state="\w+"/, "").replace(/--\w+/g, ""))).size, 9);
});

test("the stylesheet reaches a shadow root, prints as drawn, and high contrast takes a mark's own gradient", () => {
  const css = build().get("motion.css"), drawn = "--scg-void:#020617;--scg-ember:#7C2D12;--scg-bloom:#4C1D95", lifted = "--scg-void:#395BEE;--scg-ember:#BA441B;--scg-bloom:#8248DB";
  assert.ok(css.includes(":root,:host{--scg-void:light-dark("));
  assert.ok(css.includes(`:host([data-scg-ground=dark]){${lifted}}`) && css.includes(`:host([data-scg-ground=light]),:host([data-scg-ground=drawn]){${drawn}}`));
  // :host stands in rules of its own, so a browser that does not know it still reads the others.
  assert.ok(css.includes(`\n[data-scg-ground=dark]{${lifted}}\n`) && css.includes(`@media print{:root,[data-scg-ground]{${drawn}}:host,:host([data-scg-ground]){${drawn}}}`));
  assert.ok(css.indexOf("@media print") > css.indexOf("[data-scg-ground=dark]"));
  assert.ok(css.includes('.scg:not([data-sealed]) [stroke^="url("]{stroke:CanvasText}'));
});

test("the written steps can be followed: no command that needs a file the repository lacks", () => {
  const root = new URL("../", import.meta.url), text = (p) => readFileSync(new URL(p, root), "utf8");
  let lock = true; try { text("package-lock.json"); } catch { lock = false; }
  for (const doc of ["docs/RELEASE.md", "README.md"]) if (!lock) assert.doesNotMatch(text(doc), /npm ci\b/, `${doc} says npm ci, which needs a package-lock.json`);
  assert.match(text(".gitignore"), /^release\/$/m);
  // The note on React belongs to the React section.
  const readme = text("README.md");
  assert.ok(readme.indexOf("identifierPrefix") > readme.indexOf("## React") && readme.indexOf("identifierPrefix") < readme.indexOf("## Small sizes"));
});
