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
