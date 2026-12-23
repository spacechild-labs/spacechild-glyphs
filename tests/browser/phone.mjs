// Phone sizes in a desktop Chromium: small screens, sharp pixels, touch and a slowed processor.
// This is emulation. It is not a phone, and it is not Safari.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { openBrowser } from "./browser.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (p) => readFileSync(join(root, p), "utf8");
const css = read("dist/motion.css"), gallery = read("dist/preview.html");
const bundle = (await build({
  stdin: { resolveDir: root, contents: `
    import * as React from "react"; import { createRoot } from "react-dom/client"; import { flushSync } from "react-dom";
    import * as all from "./dist/index.js"; import * as ui from "./dist/react.js";
    window.kit = { React, createRoot, flushSync, all, ui, h: React.createElement };` },
  bundle: true, write: false, format: "iife", minify: true, define: { "process.env.NODE_ENV": '"production"' },
})).outputFiles[0].text;
const page = `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body style="margin:12px"><div id="app"></div></body>`;
const save = (name, data) => process.env.GLYPHS_SHOTS && writeFileSync(join(process.env.GLYPHS_SHOTS, name), data);
const ok = (text) => console.log(`ok  ${text}`);
const TAP = 44;

const b = await openBrowser({ width: 390, height: 844 });
try {
  console.log(`${b.version}, phone emulation`);
  const phone = async (width, height, scale) => {
    await b.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: true });
    await b.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  };
  const tap = async (x, y) => {
    await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await b.run("new Promise(r => setTimeout(r, 80))");
  };

  for (const [width, height] of [[360, 640], [390, 844]]) for (const scale of [2, 3]) {
    const name = `${width}x${height} at ${scale}x`;
    await phone(width, height, scale);

    // The gallery: nothing wider than the screen except what scrolls inside its own box, and nothing cut off.
    await b.show(gallery);
    const layout = await b.run(`(() => { const wide = innerWidth, out = { wide, page: document.documentElement.scrollWidth, coarse: matchMedia("(any-pointer:coarse)").matches, dpr: devicePixelRatio, cut: [], smallTaps: [] };
      for (const e of document.querySelectorAll("main *")) { if (e.closest(".scroll") || e.closest("svg") && e.tagName !== "svg") continue; const r = e.getBoundingClientRect(); if (r.width && (r.right > wide + .5 || r.left < -.5)) out.cut.push(e.tagName + "." + e.className); }
      for (const e of document.querySelectorAll("fieldset label")) { const r = e.getBoundingClientRect(); if (r.width < ${TAP} || r.height < ${TAP}) out.smallTaps.push([r.width, r.height]); }
      out.scrollers = [...document.querySelectorAll(".scroll")].filter(e => e.scrollWidth > e.clientWidth).length; return out; })()`);
    assert.equal(layout.dpr, scale); assert.ok(layout.coarse, "touch emulation did not give a coarse pointer");
    assert.ok(layout.page <= layout.wide, `${name}: the page is ${layout.page} wide on a ${layout.wide} screen`);
    assert.deepEqual(layout.cut, [], name); assert.deepEqual(layout.smallTaps, [], name);
    // A tap on "off" stills the gallery.
    const off = await b.run(`(() => { const r = document.querySelector('[name=motion][value=off]').closest("label").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, document.getAnimations().length]; })()`);
    await tap(off[0], off[1]);
    const stilled = await b.run(`(async () => { for (let i = 0; i < 40 && document.getAnimations().length; i++) await new Promise(r => setTimeout(r, 50)); return document.getAnimations().length + " " + document.querySelector("[name=motion]:checked").value; })()`);
    assert.ok(off[2] > 0 && stilled === "0 off", `${name}: tapping off left ${stilled} of ${off[2]} moving`);
    ok(`${name}: gallery fits (${layout.page} of ${layout.wide} px), ${layout.scrollers} tables scroll in their own box, motion choices are ${TAP} px, a tap on "off" stills ${off[2]} parts`);
    if (scale === 3) {
      save(`phone-${width}-top.png`, await b.shot({ x: 0, y: 0, width, height }));
      const y = await b.run(`[...document.querySelectorAll("h2")].find(h => h.textContent === "Small sizes").getBoundingClientRect().top + scrollY`);
      save(`phone-${width}-small.png`, await b.shot({ x: 0, y, width, height: height * 1.6 }));
    }

    // Pressable glyphs: the React button and the plain one from the HTML example.
    await b.show(page); await b.run(bundle);
    const targets = await b.run(`(() => { const { h, ui, all } = kit; window.pressed = 0;
      kit.flushSync(() => kit.createRoot(document.getElementById("app")).render(h("p", { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
        h(ui.GlyphButton, { glyph: all.stopGlyph, label: "Stop", onClick: () => pressed++ }), h(ui.GlyphButton, { glyph: all.pauseGlyph, label: "Pause", size: 16 }),
        h(ui.GlyphButton, { glyph: all.developmentSigil, state: "running", label: "Build", size: 20 }), h(ui.GlyphButton, { glyph: all.runGlyph, label: "Run", showLabel: true }))));
      document.body.insertAdjacentHTML("beforeend", '<button type="button" class="scg-button" aria-label="Stop">' + all.toSvg(all.stopGlyph, { size: 16 }) + "</button>");
      return [...document.querySelectorAll(".scg-button")].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }); })()`);
    for (const [, , w, h] of targets) assert.ok(w >= TAP && h >= TAP, `${name}: a button is ${w} by ${h}`);
    await tap(targets[0][0] + targets[0][2] / 2, targets[0][1] + targets[0][3] / 2);
    assert.equal(await b.run("pressed"), 1, `${name}: the tap did not press`);
    ok(`${name}: ${targets.length} pressable glyphs are at least ${TAP} px (smallest ${Math.min(...targets.map((t) => Math.min(t[2], t[3])))}), and a tap presses`);
  }

  // Frame rate of 50 running glyphs with the processor slowed, and reduced motion.
  await b.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await b.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const fifty = `(async () => { const { h, ui, all } = kit;
    kit.createRoot(document.getElementById("app")).render(h("div", { style: { display: "flex", flexWrap: "wrap", gap: 8 } }, ...Array.from({ length: 50 }, (_, i) => h(ui.Glyph, { key: i, size: SIZE, glyph: all.developmentSigil, state: "running" }))));
    await new Promise(r => setTimeout(r, 600)); return document.getAnimations().length; })()`;
  const rates = [];
  for (const [width, height, scale] of [[360, 640, 2], [390, 844, 3]]) for (const size of [24, 16]) for (const rate of [4, 6]) {
    await phone(width, height, scale);
    await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await b.send("Emulation.setCPUThrottlingRate", { rate });
    await b.show(page); await b.run(bundle);
    const moving = await b.run(fifty.replace("SIZE", size));
    const before = await metrics();
    const frames = await b.run(`new Promise(done => { const t = []; const tick = n => { t.push(n); n - t[0] < 2500 ? requestAnimationFrame(tick) : done(t.slice(1).map((v, i) => v - t[i])); }; requestAnimationFrame(tick); })`);
    const after = await metrics();
    frames.sort((x, y) => x - y);
    const fps = 1000 * frames.length / frames.reduce((x, y) => x + y);
    rates.push(fps);
    assert.equal(moving, 50);
    console.log(`cost 50 running at ${size} px, ${width}x${height} at ${scale}x, CPU ${rate}x slower: ${fps.toFixed(0)} fps, p95 frame ${frames[Math.floor(frames.length * 0.95)].toFixed(1)} ms, main thread per frame ${((after.TaskDuration - before.TaskDuration) * 1000 / frames.length).toFixed(2)} ms`);
  }
  // Reported, not held to 60: a slowed desktop is only a rough stand-in. It must not fall apart.
  assert.ok(Math.min(...rates) >= 8, `50 running glyphs fell to ${Math.min(...rates).toFixed(0)} fps`);
  await b.send("Emulation.setCPUThrottlingRate", { rate: 1 });

  await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await b.show(page); await b.run(bundle);
  const reduced = [await b.run(fifty.replace("SIZE", 24))];
  await b.show(gallery); reduced.push(await b.run("document.getAnimations().length"));
  assert.deepEqual(reduced, [0, 0]);
  ok("reduced motion on a phone: 50 running glyphs and the whole gallery stand still");
  assert.deepEqual(b.errors, []);
} finally { await b.close(); }
