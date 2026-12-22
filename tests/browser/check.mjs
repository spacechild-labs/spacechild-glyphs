// Runs the built package in a real browser. Pictures go to the folder in GLYPHS_SHOTS, if set.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { openBrowser } from "./browser.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (p) => readFileSync(join(root, p), "utf8");
const css = read("dist/motion.css");
const bundle = (await build({
  stdin: { resolveDir: root, contents: `
    import * as React from "react"; import { createRoot, hydrateRoot } from "react-dom/client"; import { flushSync } from "react-dom";
    import { renderToString } from "react-dom/server.browser";
    import * as all from "./dist/index.js"; import * as ui from "./dist/react.js";
    window.kit = { React, createRoot, hydrateRoot, flushSync, renderToString, all, ui, h: React.createElement };` },
  bundle: true, write: false, format: "iife", minify: true, define: { "process.env.NODE_ENV": '"development"' },
})).outputFiles[0].text;
const page = `<!DOCTYPE html><meta charset="utf-8"><style>${css}</style><body style="margin:20px"><div id="app"></div></body>`;
const b = await openBrowser();
const motionPref = (value) => b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });
const save = (name, data) => process.env.GLYPHS_SHOTS && writeFileSync(join(process.env.GLYPHS_SHOTS, name), data);
/** Pixels that are clearly not white, counted from a screenshot. */
const inkOf = (png) => b.run(`(async () => { const i = new Image(); i.src = "data:image/png;base64,${png.toString("base64")}"; await i.decode();
  const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (Math.min(d[k], d[k + 1], d[k + 2]) < 200) n++; return n; })()`);
const ok = (text) => console.log(`ok  ${text}`);

try {
  console.log(`${b.version}, React ${JSON.parse(read("node_modules/react/package.json")).version}`);
  await motionPref("no-preference");
  await b.show(page); await b.run(bundle);

  // Server HTML, then hydration, with many copies.
  const ids = await b.run(`(async () => {
    const { h, ui, all } = kit, app = document.getElementById("app");
    const tree = h("div", null, ...Array.from({ length: 20 }, (_, i) => h(ui.Glyph, { key: i, glyph: i % 2 ? all.developmentSigil : all.researchSigil })));
    app.innerHTML = kit.renderToString(tree);
    const before = app.innerHTML;
    kit.root = kit.hydrateRoot(app, tree); await new Promise(r => setTimeout(r, 100));
    const ids = [...document.querySelectorAll("[id^=scg]")].map(e => e.id);
    return { count: ids.length, unique: new Set(ids).size, same: before === app.innerHTML,
      wired: [...document.querySelectorAll("svg.scg")].every(s => s.getAttribute("stroke") === "url(#" + s.querySelector("[id]").id + ")") };
  })()`);
  assert.deepEqual(ids, { count: 20, unique: 20, same: true, wired: true });
  assert.deepEqual(b.errors, []);
  ok("20 server-rendered copies hydrate cleanly, no id clash");

  // Reduced motion, and the setting over it.
  const running = (motion) => b.run(`(async () => { const { h, ui, all } = kit;
    kit.flushSync(() => kit.root.render(h(ui.GlyphMotion, { value: "${motion}" }, ...Object.entries(all).filter(([, g]) => g && g.figure).map(([k, g]) => h(ui.Glyph, { key: k, glyph: g })),
      ...all.STATES.map(s => h(ui.Glyph, { key: s, glyph: all.developmentSigil, state: s })), h(ui.Glyph, { key: "p", glyph: all.developmentSigil, state: "running", progress: .5 }))));
    await new Promise(r => setTimeout(r, 60)); return document.getAnimations().length; })()`);
  const seen = {};
  for (const pref of ["no-preference", "reduce"]) for (const setting of ["system", "on", "off"]) { await motionPref(pref); seen[`${pref}/${setting}`] = await running(setting); }
  assert.ok(seen["no-preference/system"] > 0 && seen["no-preference/on"] > 0 && seen["reduce/on"] > 0);
  assert.equal(seen["reduce/system"], 0); assert.equal(seen["no-preference/off"], 0); assert.equal(seen["reduce/off"], 0);
  ok(`motion setting, moving parts: ${JSON.stringify(seen)}`);
  await motionPref("no-preference");

  // Off screen and hidden tab.
  const pausing = await b.run(`(async () => { const { h, ui, all } = kit, wait = ms => new Promise(r => setTimeout(r, ms));
    kit.flushSync(() => kit.root.render(h("div", null, h(ui.Glyph, { id: "near", glyph: all.developmentSigil, state: "running" }), h("div", { style: { height: 3000 } }), h(ui.Glyph, { id: "far", glyph: all.developmentSigil, state: "running" }))));
    const look = () => ["near", "far"].map(id => document.getElementById(id).getAnimations({ subtree: true })[0].playState);
    
    const settle = async (want) => { for (let i = 0; i < 60 && String(look()) !== want; i++) await wait(50); return look(); };
    const out = { top: await settle("running,paused") };
    scrollTo(0, 4000); out.bottom = await settle("paused,running"); scrollTo(0, 0); await settle("running,paused");
    Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); out.hidden = look();
    delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); out.back = look();
    return out; })()`);
  assert.deepEqual(pausing, { top: ["running", "paused"], bottom: ["paused", "running"], hidden: ["paused", "paused"], back: ["running", "paused"] });
  ok("pauses off screen and in a hidden tab (hidden tab is simulated)");

  // The button answers the keyboard; the ref arrives.
  const button = await b.run(`(async () => { const { h, ui, all } = kit; window.pressed = 0; const ref = kit.React.createRef(), svg = kit.React.createRef();
    kit.flushSync(() => kit.root.render(h("div", null, h(ui.GlyphButton, { glyph: all.stopGlyph, label: "Stop agent", ref, onClick: () => pressed++ }), h(ui.Glyph, { glyph: all.runGlyph, ref: svg }))));
    ref.current.focus(); return [ref.current.tagName, svg.current.tagName, document.activeElement === ref.current]; })()`);
  assert.deepEqual(button, ["BUTTON", "svg", true]);
  for (const type of ["keyDown", "keyUp"]) await b.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  assert.equal(await b.run("pressed"), 1);
  const names = (await b.send("Accessibility.getFullAXTree")).nodes.filter((n) => n.role?.value === "button").map((n) => n.name.value);
  assert.deepEqual(names, ["Stop agent"]);
  ok("GlyphButton: focus, Enter key, accessible name");

  // The callback ref gets the element, then its own cleanup runs instead of a call with null.
  const refs = await b.run(`(() => { const { h, ui, all } = kit, log = [];
    const own = el => { log.push(el ? "el" : "null"); return () => log.push("cleanup"); }, plain = el => { log.push(el ? "plain el" : "plain null"); };
    kit.flushSync(() => kit.root.render(h("div", null, h(ui.Glyph, { glyph: all.runGlyph, ref: own }), h(ui.Glyph, { glyph: all.runGlyph, ref: plain }))));
    kit.flushSync(() => kit.root.render(null)); return log; })()`);
  assert.deepEqual(refs, ["el", "plain el", "cleanup", "plain null"]); assert.deepEqual(b.errors, []);
  ok("a ref's own cleanup runs on unmount");

  // A hidden copy of one file must not blank a visible copy of another.
  await b.run(`kit.flushSync(() => kit.root.render(null))`);
  const still = read("dist/svg/sigil-development.svg"), states = JSON.parse(read("dist/manifest.json")).glyphs.find((g) => g.id === "sc.sigil.development").svg;
  await b.show(`<!DOCTYPE html><style>${css}</style><body style="margin:0;background:#fff"><div style="display:none">${still}</div><div id="v" style="width:48px;height:48px">${read(`dist/${states.running.file}`).replace('width="24" height="24"', 'width="48" height="48"')}</div>`);
  const seenInk = await inkOf(await b.shot({ x: 0, y: 0, width: 48, height: 48 }));
  assert.ok(seenInk > 100, `visible copy is blank: ${seenInk}`);
  ok(`a hidden copy of the still file leaves the running file visible (${seenInk} drawn pixels)`);
  await b.show(page); await b.run(bundle); await b.run(`kit.root = kit.createRoot(document.getElementById("app")); 0`);

  // Every pair of still states at 16 px in grey. Difference is changed ink as a share of the lighter mark's ink.
  const grey = await b.run(`(async () => { const { all } = kit;
    const ink = async svg => { const i = new Image(); i.src = "data:image/svg+xml," + encodeURIComponent(svg); await i.decode();
      const c = document.createElement("canvas"); c.width = c.height = 16; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 16, 16); x.drawImage(i, 0, 0, 16, 16);
      const d = x.getImageData(0, 0, 16, 16).data; return Array.from({ length: 256 }, (_, n) => 1 - (.2126 * d[n * 4] + .7152 * d[n * 4 + 1] + .0722 * d[n * 4 + 2]) / 255); };
    const sum = a => a.reduce((x, y) => x + y, 0), out = {};
    for (const [name, draw] of [["development, ink", s => all.toSvg(all.developmentSigil, { state: s, size: 16, paint: "ink" })], ["development, field", s => all.toSvg(all.developmentSigil, { state: s, size: 16 })],
      ["state marks", s => all.toSvg(Object.values(all).find(g => g?.mark?.state === s), { size: 16 })]]) {
      const pics = await Promise.all(all.STATES.map(draw).map(ink)), pairs = [];
      pics.forEach((a, i) => pics.forEach((c, j) => { if (j > i) pairs.push([Math.round(100 * sum(a.map((v, n) => Math.abs(v - c[n]))) / Math.min(sum(a), sum(c))), all.STATES[i] + "/" + all.STATES[j]]); }));
      out[name] = pairs.sort((a, b) => a[0] - b[0]).slice(0, 3);
    } return out; })()`);
  for (const [name, closest] of Object.entries(grey)) {
    assert.ok(closest[0][0] >= 30, `${name}: ${closest[0]}`);
    ok(`states differ at 16 px in grey, ${name}; closest: ${closest.map(([n, p]) => `${p} ${n}%`).join(", ")}`);
  }

  // Pictures to look at.
  await b.run(`(() => { const { all } = kit; const row = (size, f) => "<div style='display:flex;gap:12px;align-items:center;margin:8px;filter:grayscale(1)'>" + all.STATES.map(s => f(s, size)).join("") + "</div>";
    kit.root.unmount(); document.body.innerHTML = "<div id=pic style='width:380px;background:#fff'>" + [16, 24].map(z => row(z, (s, size) => all.toSvg(all.developmentSigil, { state: s, size, uid: "a" + s + size, motion: "off", paint: "ink" })) + row(z, (s, size) => all.toSvg(Object.values(all).find(g => g?.mark?.state === s), { size, motion: "off" }))).join("") + "</div>"; })()`);
  const box = await b.run(`(() => { const r = document.getElementById("pic").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
  save("grey-1x.png", await b.shot(box));
  // Enlarge the real 1x pixels, not the vectors.
  const small = (await b.shot(box)).toString("base64");
  await b.show(`<body style="margin:0"><img src="data:image/png;base64,${small}" style="image-rendering:pixelated;width:${box.width * 4}px">`);
  save("grey-1x-enlarged.png", await b.shot({ x: 0, y: 0, width: box.width * 4, height: box.height * 4 }));

  // Cost of 50 glyphs over three seconds.
  await b.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await b.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  for (const rate of [1, 4]) for (const [name, props] of [["still", `{motion:"off"}`], ["50 running", `{state:"running",motion:"on"}`], ["50 sigils as drawn", null]]) {
    await b.send("Emulation.setCPUThrottlingRate", { rate });
    await b.show(page); await b.run(bundle);
    await b.run(`(async () => { const { h, ui, all } = kit; window.renders = 0;
      const sigils = Object.values(all).filter(g => g?.kind === "sigil");
      kit.createRoot(document.getElementById("app")).render(h(kit.React.Profiler, { id: "x", onRender: () => renders++ }, ...Array.from({ length: 50 }, (_, i) => h(ui.Glyph, { key: i, size: 24, ...(${props ? `{glyph: all.developmentSigil, ...${props}}` : `{glyph: sigils[i % 13], motion: "on"}`}) }))));
      await new Promise(r => setTimeout(r, 600)); })()`);
    const before = await metrics();
    const frames = await b.run(`new Promise(done => { const t = []; const tick = n => { t.push(n); n - t[0] < 3000 ? requestAnimationFrame(tick) : done(t.slice(1).map((v, i) => v - t[i])); }; requestAnimationFrame(tick); })`);
    const after = await metrics();
    frames.sort((x, y) => x - y);
    const per = (key) => ((after[key] - before[key]) * 1000 / frames.length).toFixed(2);
    assert.equal(await b.run("renders"), 1);
    console.log(`cost ${name}, CPU ${rate}x slower: ${(1000 * frames.length / frames.reduce((x, y) => x + y)).toFixed(0)} fps, p95 frame ${frames[Math.floor(frames.length * 0.95)].toFixed(1)} ms, main thread per frame ${per("TaskDuration")} ms (style ${per("RecalcStyleDuration")}, layout ${per("LayoutDuration")}), React renders 1`);
  }

  // The gallery itself.
  await b.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await b.show(read("dist/preview.html"));
  const gallery = await b.run(`(() => { const ids = [...document.querySelectorAll("[id]")].map(e => e.id); return [ids.length, new Set(ids).size]; })()`);
  assert.equal(gallery[0], gallery[1]); assert.deepEqual(b.errors, []);
  ok(`preview.html: ${gallery[0]} ids, none shared, no errors`);
} finally { await b.close(); }

// Real high contrast, not emulation: emulation still paints box-shadow. Black on white and white on black both follow the system.
const hc = await openBrowser({ args: ["--force-high-contrast"] });
try {
  await hc.show(page); await hc.run(bundle);
  const seen = await hc.run(`(() => { const { h, ui, all } = kit, root = kit.createRoot(document.getElementById("app"));
    kit.flushSync(() => root.render(h("div", null,
      h("p", null, ...all.STATES.map(s => h(ui.Glyph, { key: s, glyph: all.developmentSigil, state: s, size: 48, motion: "off" }))),
      h("p", null, h(ui.Glyph, { id: "aura", glyph: all.researchSigil, size: 48 }), h(ui.Glyph, { id: "her", glyph: all.kannakaSigil, size: 48 }), h(ui.Glyph, { glyph: all.stopGlyph, size: 48 })),
      h("p", { style: { display: "flex", gap: 16 } }, h(ui.GlyphButton, { id: "off", glyph: all.pauseGlyph, label: "Pause", "aria-pressed": false }), h(ui.GlyphButton, { id: "on", glyph: all.pauseGlyph, label: "Pause", "aria-pressed": true }), h(ui.GlyphButton, { id: "focus", glyph: all.pauseGlyph, label: "Pause", "aria-pressed": true })))));
    const probe = document.createElement("i"); probe.style.color = "CanvasText"; document.body.append(probe); const text = getComputedStyle(probe).color; probe.remove();
    const filled = [...document.querySelectorAll('.scg:not([data-sealed]) :not(.scg-aura)')].filter(e => e.getAttribute("fill") && e.getAttribute("fill") !== "none");
    const border = id => { const s = getComputedStyle(document.getElementById(id)); return s.borderTopStyle + " " + s.borderTopWidth; }, box = id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.width, r.height].join(); };
    return { forced: matchMedia("(forced-colors:active)").matches, filled: filled.length, wrong: filled.filter(e => getComputedStyle(e).fill !== text).length,
      auras: [...document.querySelectorAll(".scg:not([data-sealed]) .scg-aura")].filter(e => getComputedStyle(e).display !== "none").length,
      hers: getComputedStyle(document.getElementById("her")).stroke.includes("url("), off: border("off"), on: border("on"), sameSize: box("off") === box("on")}; })()`);
  await hc.run(`document.getElementById("on").focus()`);
  for (const type of ["keyDown", "keyUp"]) await hc.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  seen.focus = await hc.run(`document.activeElement.id + " " + getComputedStyle(document.activeElement).outlineStyle`);
  save("high-contrast.png", await hc.shot({ x: 0, y: 0, width: 620, height: 260 }));
  assert.ok(seen.forced && seen.filled > 10, JSON.stringify(seen));
  assert.deepEqual({ ...seen, filled: 0 }, { forced: true, filled: 0, wrong: 0, auras: 0, hers: true, off: "none 0px", on: "solid 2px", sameSize: true, focus: "focus solid" });
  ok(`high contrast: ${seen.filled} filled parts follow the text colour, pressed has a border, Kannaka's is untouched`);
} finally { await hc.close(); }
