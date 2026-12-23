// Runs on the built package: npm run build first.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement as h, version } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { developmentSigil, kannakaSigil, runGlyph, STATES, stateRunningGlyph, stopGlyph, toSvg } from "../dist/index.js";
import { Glyph, GlyphButton, GlyphMotion } from "../dist/react.js";

const html = (...args) => renderToStaticMarkup(h(...args));

test(`decorative by default, named when asked (React ${version})`, () => {
  assert.match(html(Glyph, { glyph: runGlyph }), /aria-hidden="true"/);
  const named = html(Glyph, { glyph: runGlyph, title: "Run" });
  assert.match(named, /role="img"/);
  assert.match(named, /aria-label="Run"/);
  assert.doesNotMatch(named, /aria-hidden/);
});

test("each copy has its own gradient id, the same on every server render", () => {
  const page = () => renderToString(h("div", null, h(Glyph, { glyph: developmentSigil }), h(Glyph, { glyph: developmentSigil })));
  const ids = [...page().matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  for (const id of ids) { assert.match(id, /^[\w-]+$/); assert.ok(page().includes(`url(#${id})`)); }
  assert.equal(page(), page());
});

test("size, class, style and colour go through", () => {
  const out = html(Glyph, { glyph: runGlyph, size: 40, className: "mine", style: { opacity: 0.5 }, color: "teal", "data-x": "1" });
  for (const part of ['width="40"', 'class="scg mine"', 'style="opacity:0.5"', 'color="teal"', 'stroke="currentColor"', 'data-x="1"']) assert.ok(out.includes(part), part);
});

test("states: known ones draw, others are refused", () => {
  const seen = new Set(STATES.map((state) => html(Glyph, { glyph: developmentSigil, state })));
  assert.equal(seen.size, 9);
  assert.throws(() => html(Glyph, { glyph: runGlyph, state: "running" }), /no state/);
  assert.throws(() => html(Glyph, { glyph: developmentSigil, state: "toString" }), /no state/);
});

test("Kannaka's sigil refuses states and recolouring in both renderers", () => {
  for (const extra of [{ state: "running" }, { progress: 0.5 }, { color: "red" }, { paint: "ink" }, { field: "neon" }, { strokeWidth: 4 }, { aura: false }]) {
    assert.throws(() => html(Glyph, { glyph: kannakaSigil, ...extra }), /only as drawn/);
    assert.throws(() => toSvg(kannakaSigil, extra), /only as drawn/);
  }
  for (const extra of [{ stroke: "red" }, { fill: "blue" }, { opacity: 0.2 }, { filter: "blur(2px)" }, { strokeLinecap: "butt" }, { strokeDasharray: "1 2" }, { viewBox: "0 0 9 9" },
    { transform: "scale(-1)" }, { "data-state": "failed" }, { "data-glyph": "x" }, { style: { stroke: "lime" } }, { style: { strokeWidth: 4 } }, { style: { filter: "grayscale(1)" } }, { style: { opacity: 0.2 } }]) {
    assert.throws(() => html(Glyph, { glyph: kannakaSigil, ...extra }), /only as drawn/, JSON.stringify(extra));
  }
  const placed = html(Glyph, { glyph: kannakaSigil, id: "k", "data-sealed": undefined, "data-test": "1", stroke: undefined, onClick() {}, "aria-describedby": "n", style: { marginTop: 4, minWidth: 20 } });
  for (const part of ['data-sealed=""', 'data-glyph="sc.sigil.kannaka"', 'id="k"', 'data-test="1"', "margin-top:4px"]) assert.ok(placed.includes(part), part);
  assert.ok(html(Glyph, { glyph: kannakaSigil, size: 64, motion: "off" }).includes("M12 4l-4 8 4 8 4-8z"));
});

test("progress is the app's number and never looks finished", () => {
  const at = (progress, state = "running") => toSvg(developmentSigil, { state, progress });
  assert.match(at(0.5), /stroke-dasharray="0.46 2"/);
  assert.equal(at(7), at(1));
  assert.match(at(1), /stroke-dasharray="0.92 2"/);
  assert.equal(at(NaN), toSvg(developmentSigil, { state: "running" }));
  assert.equal(at(1, "failed"), toSvg(developmentSigil, { state: "failed" }));
  assert.match(html(Glyph, { glyph: stateRunningGlyph, progress: 0.5 }), /0.46 2/);
});

test("GlyphButton is a real button and needs a label", () => {
  const out = html(GlyphButton, { glyph: stopGlyph, label: "Stop agent", disabled: true });
  assert.match(out, /^<button/);
  for (const part of ['type="button"', 'aria-label="Stop agent"', "disabled", 'aria-hidden="true"']) assert.ok(out.includes(part), part);
  assert.throws(() => html(GlyphButton, { glyph: stopGlyph }), /needs a label/);
  assert.throws(() => html(GlyphButton, { glyph: stopGlyph, label: "  " }), /needs a label/);
  assert.match(html(GlyphButton, { glyph: stopGlyph, label: "Stop", showLabel: true }), /<span>Stop<\/span>/);
});

test("motion setting is inherited and can be overridden", () => {
  const out = html(GlyphMotion, { value: "off" }, h(Glyph, { glyph: runGlyph }), h(Glyph, { glyph: runGlyph, motion: "on" }));
  assert.match(out, /data-motion="off".*data-motion="on"/);
});

test("text given to toSvg is escaped and ids are checked", () => {
  assert.ok(toSvg(runGlyph, { title: '"><script>' }).includes('aria-label="&quot;&gt;&lt;script&gt;"'));
  assert.throws(() => toSvg(runGlyph, { uid: 'a"b' }), /Bad uid/);
});

test("Kannaka's note is in every drawing of her sigil", () => {
  const desc = `<desc>${kannakaSigil.note}</desc>`;
  for (const out of [html(Glyph, { glyph: kannakaSigil }), html(Glyph, { glyph: kannakaSigil, title: "Kannaka" }), html(GlyphButton, { glyph: kannakaSigil, label: "Kannaka" }), toSvg(kannakaSigil)]) {
    assert.equal(out.split(desc).length, 2);
  }
});

test("aria-label and aria-labelledby name a glyph; unset ones change nothing", () => {
  for (const extra of [{ "aria-label": "Failed" }, { "aria-labelledby": "x" }]) {
    const out = html(Glyph, { glyph: runGlyph, ...extra });
    assert.doesNotMatch(out, /aria-hidden/);
    assert.match(out, /role="img"/);
  }
  for (const extra of [{ "aria-label": "" }, { "aria-label": undefined, "aria-hidden": undefined }]) {
    assert.match(html(Glyph, { glyph: runGlyph, ...extra }), /aria-hidden="true"/);
    assert.match(html(Glyph, { glyph: runGlyph, title: "Run", ...extra }), /aria-label="Run"/);
  }
});

test("the drawn state cannot be relabelled from outside", () => {
  assert.match(html(Glyph, { glyph: developmentSigil, state: "failed", "data-state": "succeeded" }), /data-state="failed"/);
});

test("the manifest lists every built file with its hash", () => {
  const dist = new URL("../dist/", import.meta.url), { files } = JSON.parse(readFileSync(new URL("manifest.json", dist), "utf8"));
  const there = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length;
  assert.equal(Object.keys(files).length, there - 1);
  for (const path of ["glyphs/marks.js", "index.js", "react.js", "tree.js", "preview.html"]) assert.ok(files[path], path);
  for (const [path, hash] of Object.entries(files)) assert.equal(createHash("sha256").update(readFileSync(new URL(path, dist))).digest("hex"), hash, path);
});

test("small sizes put the state in the corner; the layout can be chosen", () => {
  const at = (props) => html(Glyph, { glyph: developmentSigil, state: "running", ...props });
  assert.match(at({ size: 16 }), /data-layout="badge"/);
  assert.match(at({ size: 20 }), /data-layout="badge"/);
  assert.doesNotMatch(at({ size: 24 }), /data-layout/);
  assert.doesNotMatch(at({ size: "1em" }), /data-layout/);
  assert.doesNotMatch(at({ size: 16, layout: "ring" }), /data-layout/);
  assert.match(at({ size: 48, layout: "badge" }), /data-layout="badge"/);
  // The whole figure, not the one set smaller for the ring.
  assert.ok(at({ size: 16 }).includes("M6 6h10v10") && at({ size: 24 }).includes("M7.75 7.75h8.5v8.5"));
  assert.equal(new Set(STATES.map((state) => toSvg(developmentSigil, { state, size: 16 }).replace(/ data-state="\w+"/, ""))).size, 9);
  // In the corner the opening is wider and the bead smaller than on the ring, so that at 1 they do not meet.
  const full = toSvg(developmentSigil, { state: "running", size: 16, progress: 1 });
  assert.match(full, /stroke-dasharray="0.75 2"/);
  assert.match(full, /<circle class="scg-m-pulse" r="1.32"/);
  assert.match(toSvg(developmentSigil, { state: "running", size: 16, progress: 0.5 }), /stroke-dasharray="0.375 2"/);
  assert.doesNotMatch(html(Glyph, { glyph: developmentSigil, size: 16 }), /data-layout/);
  assert.doesNotMatch(html(Glyph, { glyph: stateRunningGlyph, size: 16 }), /data-layout/);
});

test("ground: unset leaves a hook for the page, dark and drawn write the colour in", async () => {
  const { web3Sigil } = await import("../dist/index.js");
  assert.match(toSvg(web3Sigil), /stop-color="#020617" class="scg-on-void"/);
  assert.match(toSvg(web3Sigil, { ground: "dark" }), /stop-color="#395BEE"\/>/);
  assert.match(toSvg(web3Sigil, { ground: "drawn" }), /stop-color="#020617"\/>/);
  assert.match(html(Glyph, { glyph: web3Sigil, ground: "dark" }), /stop-color="#395BEE"/);
  assert.equal(toSvg(developmentSigil, { ground: "dark" }), toSvg(developmentSigil, { ground: "drawn" }));
  assert.throws(() => toSvg(kannakaSigil, { layout: "badge" }), /only as drawn/);
  assert.throws(() => html(Glyph, { glyph: kannakaSigil, layout: "badge" }), /only as drawn/);
  assert.doesNotMatch(html(Glyph, { glyph: kannakaSigil }), /scg-on-/);
});

test("Kannaka's sigil on a dark ground: her deep colour is #BA441B and nothing else differs; light and drawn are exactly as drawn", () => {
  const uid = "scg-sigil-kannaka", drawn = toSvg(kannakaSigil, { uid }), file = (name) => readFileSync(new URL(`../dist/svg/${name}`, import.meta.url), "utf8").trim();
  // With no word about the ground, the drawing is the file she has always had, byte for byte.
  assert.equal(drawn, file("sigil-kannaka.svg"));
  assert.equal(createHash("sha256").update(drawn + "\n").digest("hex"), "f023218054006f2083f77a63309fe80468481a4b21cbe0b468ab63aaa3743884");
  assert.ok(drawn.includes('<stop offset="0%" stop-color="#F97316"/><stop offset="100%" stop-color="#7C2D12"/>'));

  // Dark: that one stop, and only it.
  const dark = toSvg(kannakaSigil, { uid, ground: "dark" });
  assert.equal(dark, drawn.replace('stop-color="#7C2D12"', 'stop-color="#BA441B"'));
  assert.notEqual(dark, drawn);
  assert.equal(toSvg(kannakaSigil, { uid: "scg-sigil-kannaka-dark", ground: "dark" }), file("sigil-kannaka.dark.svg"));

  // Drawn: every colour as she drew it, and the drawing says so in the page's own word, so a dark page leaves it alone.
  const kept = toSvg(kannakaSigil, { uid, ground: "drawn" });
  assert.equal(kept, drawn.replace(' data-sealed=""', ' data-sealed="" data-scg-ground="drawn"'));
  assert.notEqual(kept, drawn);

  // React draws the same three.
  // React closes each shape with an end tag; written the short way here so one check reads both.
  const short = (markup) => markup.replace(/><\/(stop|path|circle)>/g, "/>");
  const react = (extra) => short(html(Glyph, { glyph: kannakaSigil, ...extra }));
  assert.match(react({}), /stop-color="#F97316"\/><stop offset="100%" stop-color="#7C2D12"\/>/);
  assert.match(react({ ground: "dark" }), /stop-color="#F97316"\/><stop offset="100%" stop-color="#BA441B"\/>/);
  assert.match(react({ ground: "drawn" }), /stop-color="#F97316"\/><stop offset="100%" stop-color="#7C2D12"\/>/);
  assert.match(react({ ground: "drawn" }), /data-scg-ground="drawn"/);
  assert.doesNotMatch(react({}) + react({ ground: "dark" }), /data-scg-ground/);
  assert.equal(react({ ground: "dark" }).replace("#BA441B", "#7C2D12"), react({}));
  assert.match(html(GlyphButton, { glyph: kannakaSigil, label: "Kannaka", ground: "dark" }), /stop-color="#BA441B"/);

  for (const out of [drawn, dark, kept, react({}), react({ ground: "dark" }), react({ ground: "drawn" })]) {
    // Her crossing strokes stay at half strength, and she stays sealed, with her note, her aura and no state.
    assert.equal(out.match(/<path d="M8 8l8 8" opacity="0.5"\/><path d="M16 8l-8 8" opacity="0.5"\/>/g).length, 1);
    assert.equal(out.match(/opacity="0.5"/g).length, 2);
    assert.match(out, /data-sealed=""/);
    assert.match(out, /class="scg-aura" cx="12" cy="12" r="10" opacity="0.12"/);
    assert.ok(out.includes(`<desc>${kannakaSigil.note}</desc>`));
    assert.doesNotMatch(out, /data-state|scg-on-|scg-mark/);
    assert.equal(out.match(/stop-color/g).length, 2);
  }
  // A dark ground opens nothing else: states and other colours are refused as before, with or without it.
  for (const extra of [{ state: "running" }, { color: "red" }, { paint: "ink" }, { field: "neon" }, { strokeWidth: 4 }, { aura: false }, { progress: 0.5 }, { layout: "ring" }]) {
    for (const ground of ["dark", "drawn"]) {
      assert.throws(() => toSvg(kannakaSigil, { ...extra, ground }), /only as drawn/, JSON.stringify(extra));
      assert.throws(() => html(Glyph, { glyph: kannakaSigil, ...extra, ground }), /only as drawn/, JSON.stringify(extra));
    }
  }
  assert.equal(kannakaSigil.states, undefined);
  assert.equal(kannakaSigil.sealed, true);
  // A sealed mark that is not hers has no dark version to ask for.
  const other = { ...kannakaSigil, id: "sc.sigil.other" };
  assert.throws(() => toSvg(other, { ground: "dark" }), /only as drawn\. Remove: ground/);
  assert.equal(toSvg(other, { uid, ground: "drawn" }).replace("sc.sigil.other", "sc.sigil.kannaka"), kept);
});

test("a state mark on a sigil coloured stroke by stroke takes its field across the canvas", async () => {
  const { researchSigil } = await import("../dist/index.js");
  const out = toSvg({ ...researchSigil, states: developmentSigil.states }, { state: "blocked", uid: "r" });
  assert.match(out, /<linearGradient id="r-m" gradientUnits="userSpaceOnUse"/);
  assert.match(out, /<g class="scg-mark scg-m-rest" stroke="url\(#r-m\)">/);
});

test("in the corner the state is a direct child of the drawing, with no svg or group around it", () => {
  // A nested svg, or any group around the turning ring, makes each frame cost about half as much again.
  for (const state of STATES.filter((s) => s !== "idle")) {
    const out = toSvg(developmentSigil, { state, size: 16 });
    assert.equal(out.match(/<svg/g).length, 1, state);
    assert.match(out, /<\/g><g class="scg-mark[^>]*>(?:<(?:path|circle|line)[^>]*\/>)+<\/g><\/svg>$/, state);
    if (state !== "unavailable") assert.match(out, /class="scg-mark scg-corner /, state);
  }
  assert.match(toSvg(developmentSigil, { state: "running", size: 16, progress: 0.4 }), /<\/g><g class="scg-mark scg-progress">/);
  const css = readFileSync(new URL("../dist/motion.css", import.meta.url), "utf8");
  assert.ok(css.includes(".scg .scg-corner{transform-origin:18.72px 18.72px}") && css.includes(".scg .scg-at{transform-origin:0 0}"));
});

test("the built modules keep to what the oldest browsers with movement can run", () => {
  const dist = new URL("../dist/", import.meta.url);
  const files = readdirSync(dist, { recursive: true }).map(String).filter((f) => f.endsWith(".js"));
  assert.ok(files.length > 25);
  for (const file of files) {
    const code = readFileSync(new URL(file.replace(/\\/g, "/"), dist), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    // ES2017 syntax, and no call newer than Chrome 64, Firefox 55 or Safari 11.
    for (const [what, found] of [["?.", /\?\.(?!\d)/], ["??", /\?\?/], ["object spread", /\{\s*\.\.\./], ["toggleAttribute", /\.toggleAttribute\(/], ["Object.fromEntries", /Object\.fromEntries/],
      ["Object.hasOwn", /Object\.hasOwn\(/], ["flat or flatMap", /\.flat(Map)?\(/], [".at()", /\.at\(/], ["replaceAll", /\.replaceAll\(/], ["matchAll", /\.matchAll\(/]]) assert.ok(!found.test(code), `${file} uses ${what}`);
  }
});

test("the type files point at the built modules, and old resolvers find an entry", () => {
  const dist = new URL("../dist/", import.meta.url);
  for (const file of readdirSync(dist).filter((f) => f.endsWith(".d.ts"))) assert.doesNotMatch(readFileSync(new URL(file, dist), "utf8"), /from\s+"[^"]+\.ts"/, file);
  assert.match(readFileSync(new URL("react.d.ts", dist), "utf8"), /from "\.\/tree\.js"/);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  for (const path of [pkg.main, pkg.types, ...Object.values(pkg.typesVersions["*"]).flat()]) assert.ok(readFileSync(new URL(`../${path}`, import.meta.url)).length, path);
});
