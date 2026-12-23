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

  // Small sizes. Nine states of four marks at 16, 20 and 24 px, at 1x and 2x, in one colour, held still.
  // Only Development has states of its own; the other three borrow its states here so that different figures are tried.
  // Difference is changed ink as a share of the lighter picture's ink. Figure ink is a share of the mark drawn alone at that size.
  const small = await b.run(`(async () => { const { all } = kit;
    const ink = async (svg, px) => { const i = new Image(); i.src = "data:image/svg+xml," + encodeURIComponent(svg); await i.decode();
      const c = document.createElement("canvas"); c.width = c.height = px; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, px, px); x.drawImage(i, 0, 0, px, px);
      const d = x.getImageData(0, 0, px, px).data; return Array.from({ length: px * px }, (_, n) => 1 - (.2126 * d[n * 4] + .7152 * d[n * 4 + 1] + .0722 * d[n * 4 + 2]) / 255); };
    const sum = a => a.reduce((x, y) => x + y, 0), out = [], states = all.developmentSigil.states;
    const marks = { development: all.developmentSigil, research: { ...all.researchSigil, states }, web3: { ...all.web3Sigil, states }, art: { ...all.artSigil, states } };
    for (const [name, g] of Object.entries(marks)) for (const size of [16, 20, 24]) for (const dpr of [1, 2]) for (const layout of ["ring", "badge"]) {
      const px = size * dpr, opt = { size, layout, paint: "ink", motion: "off" };
      const pics = await Promise.all(all.STATES.map(s => ink(all.toSvg(g, { ...opt, state: s }), px)));
      let closest = [Infinity, ""], identical = 0, clear = [Infinity, ""];
      pics.forEach((p, i) => pics.forEach((q, j) => { if (j <= i) return; const d = Math.round(100 * sum(p.map((v, n) => Math.abs(v - q[n]))) / Math.min(sum(p), sum(q)));
        const strong = p.filter((v, n) => Math.abs(v - q[n]) > 96 / 255).length; if (strong < clear[0]) clear = [strong, all.STATES[i] + "/" + all.STATES[j]];
        if (p.every((v, n) => v === q[n])) identical++; if (d < closest[0]) closest = [d, all.STATES[i] + "/" + all.STATES[j]]; }));
      const alone = sum(await ink(all.toSvg(g, { size, paint: "ink", motion: "off", aura: false }), px));
      const figure = await Promise.all(all.STATES.map(async s => sum(await ink(all.toSvg({ ...g, states: { [s]: { ...states[s], shapes: [], small: [] } } }, { ...opt, state: s }), px)) / alone));
      const least = dim => Math.round(100 * Math.min(...all.STATES.map((s, i) => !states[s].dim === !dim ? figure[i] : Infinity)));
      out.push({ name, size, dpr, layout, used: all.toSvg(g, { size, state: "running" }).includes('data-layout="badge"') === (layout === "badge"), closest, clear, identical, full: least(false), stepped: least(true) });
    } return out; })()`);
  // clear: device pixels that change strongly between the two closest states at 16 px, 1x. A share of ink alone lets a faint grey smudge pass.
  const SMALL = { differ: 12, full: 75, stepped: 45, clear: 8 };
  for (const r of small) {
    console.log(`${r.used ? "ok " : "   "} ${r.name.padEnd(11)} ${r.size} px ${r.dpr}x ${r.layout.padEnd(5)}${r.used ? " (used)" : "       "}: closest states ${r.closest[1]} ${r.closest[0]}%, figure ink ${r.full}%, stepped back ${r.stepped}%, fewest clearly changed pixels ${r.clear[0]} (${r.clear[1]})`);
    if (!r.used) continue;
    assert.equal(r.identical, 0, `${r.name} ${r.size} px: two states are the same picture`);
    assert.ok(r.closest[0] >= SMALL.differ, `${r.name} ${r.size} px ${r.dpr}x: ${r.closest}`);
    if (r.size === 16 && r.dpr === 1) assert.ok(r.clear[0] >= SMALL.clear, `${r.name} 16 px 1x: ${r.clear[1]} differ in only ${r.clear[0]} clear pixels`);
    if (r.size < 24) assert.ok(r.full >= SMALL.full && r.stepped >= SMALL.stepped, `${r.name} ${r.size} px ${r.dpr}x: the figure is too faint (${r.full}%, ${r.stepped}%)`);
  }
  ok(`nine states of four marks stay apart at 16, 20 and 24 px, 1x and 2x (floor ${SMALL.differ}%), and the figure keeps its ink (floors ${SMALL.full}% and ${SMALL.stepped}%)`);

  // Progress in the corner: even at 1 the ring keeps an opening of at least one device pixel, and is not the picture of blocked or succeeded.
  // The opening is measured on the ring's own circle, drawn four times larger so that single pixels can be counted.
  const progress = await b.run(`(async () => { const { all } = kit, out = [];
    const ink = async (svg, px) => { const i = new Image(); i.src = "data:image/svg+xml," + encodeURIComponent(svg); await i.decode();
      const c = document.createElement("canvas"); c.width = c.height = px; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, px, px); x.drawImage(i, 0, 0, px, px);
      const d = x.getImageData(0, 0, px, px).data; return Array.from({ length: px * px }, (_, n) => 1 - (.2126 * d[n * 4] + .7152 * d[n * 4 + 1] + .0722 * d[n * 4 + 2]) / 255); };
    const strong = (p, q) => p.filter((v, n) => Math.abs(v - q[n]) > 96 / 255).length;
    for (const size of [16, 20]) { const o = { size, paint: "ink", motion: "off" }, at = (extra, px = size) => ink(all.toSvg(all.developmentSigil, { ...o, ...extra }), px);
      const px = size * 4, big = await at({ state: "running", progress: 1 }, px), mid = 18.72 / 24 * px, r = 3.74 / 24 * px;
      const on = Array.from({ length: 360 }, (_, a) => big[Math.round(mid + r * Math.sin(a * Math.PI / 180)) * px + Math.round(mid + r * Math.cos(a * Math.PI / 180))] > .5);
      let open = 0, run = 0; for (let a = 0; a < 720; a++) { run = on[a % 360] ? 0 : run + 1; open = Math.max(open, Math.min(run, 360)); }
      const one = await at({ state: "running", progress: 1 });
      out.push({ size, gap: open / 360 * 2 * Math.PI * r / 4, blocked: strong(one, await at({ state: "blocked" })), succeeded: strong(one, await at({ state: "succeeded" })), none: strong(one, await at({ state: "running", progress: 0 })) }); }
    return out; })()`);
  for (const p of progress) {
    assert.ok(p.gap >= 1, `progress 1 at ${p.size} px: the ring's opening is ${p.gap.toFixed(2)} device pixels`);
    assert.ok(p.blocked >= 5 && p.succeeded >= 10 && p.none >= 5, `progress 1 at ${p.size} px is too near another picture: ${JSON.stringify(p)}`);
  }
  ok(`progress 1 in the corner stays open: ${progress.map((p) => `${p.size} px opening ${p.gap.toFixed(2)} px, clear pixels from blocked ${p.blocked}, succeeded ${p.succeeded}, progress 0 ${p.none}`).join("; ")}`);

  // The state glyphs alone, which keep the ring at every size.
  const grey = await b.run(`(async () => { const { all } = kit;
    const ink = async svg => { const i = new Image(); i.src = "data:image/svg+xml," + encodeURIComponent(svg); await i.decode();
      const c = document.createElement("canvas"); c.width = c.height = 16; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 16, 16); x.drawImage(i, 0, 0, 16, 16);
      const d = x.getImageData(0, 0, 16, 16).data; return Array.from({ length: 256 }, (_, n) => 1 - (.2126 * d[n * 4] + .7152 * d[n * 4 + 1] + .0722 * d[n * 4 + 2]) / 255); };
    const sum = a => a.reduce((x, y) => x + y, 0), pairs = [];
    const pics = await Promise.all(all.STATES.map(s => all.toSvg(Object.values(all).find(g => g?.mark?.state === s), { size: 16 })).map(ink));
    pics.forEach((a, i) => pics.forEach((c, j) => { if (j > i) pairs.push([Math.round(100 * sum(a.map((v, n) => Math.abs(v - c[n]))) / Math.min(sum(a), sum(c))), all.STATES[i] + "/" + all.STATES[j]]); }));
    return pairs.sort((a, b) => a[0] - b[0]).slice(0, 3); })()`);
  assert.ok(grey[0][0] >= 30, String(grey[0]));
  ok(`state glyphs differ at 16 px in grey; closest: ${grey.map(([n, p]) => `${p} ${n}%`).join(", ")}`);

  // A figure that takes states must keep inside 4 to 20, or the small layout would cut it.
  const reach = await b.run(`(() => { const { all } = kit, out = {};
    for (const g of Object.values(all).filter(g => g?.states)) { document.body.insertAdjacentHTML("beforeend", "<div id=reach>" + all.toSvg(g, { motion: "off", aura: false }) + "</div>");
      const r = document.querySelector("#reach .scg-figure").getBBox(); out[g.id] = [r.x, r.y, r.x + r.width, r.y + r.height]; document.getElementById("reach").remove(); } return out; })()`);
  for (const [id, [x1, y1, x2, y2]] of Object.entries(reach)) assert.ok(Math.min(x1, y1) >= 4 && Math.max(x2, y2) <= 20, `${id} reaches ${[x1, y1, x2, y2]}`);
  // And each small state drawing keeps to its corner, about the point motion.css turns it on.
  const corners = await b.run(`(() => { const { all } = kit, out = {};
    for (const s of all.STATES) { document.body.insertAdjacentHTML("beforeend", "<div id=reach>" + all.toSvg(all.developmentSigil, { state: s, size: 16, motion: "off" }) + "</div>");
      const m = document.querySelector("#reach .scg-corner"); if (m) { const r = m.getBBox(); out[s] = [r.x, r.y, r.x + r.width, r.y + r.height]; } document.getElementById("reach").remove(); } return out; })()`);
  assert.equal(Object.keys(corners).length, 7);
  for (const [s, [x1, y1, x2, y2]] of Object.entries(corners)) assert.ok(Math.min(x1, y1) >= 13.4 && Math.max(x2, y2) <= 24.01 && Math.abs((x1 + x2) / 2 - 18.72) < 1, `${s} in the corner reaches ${[x1, y1, x2, y2]}`);
  ok(`figures with states keep inside 4 to 20: ${JSON.stringify(reach)}`);

  // The page says its ground; the nearest word wins. Kannaka's sigil follows the same words, in the one colour she approved; that is checked just below.
  await b.run(`(() => { const { all } = kit, one = (id, attrs, g = all.web3Sigil) => "<div id=" + id + " " + attrs + ">" + all.toSvg(g, { uid: "g" + id }) + "</div>";
    document.body.insertAdjacentHTML("beforeend", "<div id=grounds>" + one("none", "") + one("dark", "data-scg-ground=dark") + one("scheme", "style='color-scheme:dark'") +
      "<div data-scg-ground=dark>" + one("inner", "data-scg-ground=light") + one("her", "", all.kannakaSigil) + "</div><div style='color-scheme:dark'>" + one("off", "data-scg-ground=drawn") + "</div>" +
      "<div id=baked>" + all.toSvg(all.web3Sigil, { uid: "gb", ground: "dark" }) + "</div><div id=kept data-scg-ground=dark>" + all.toSvg(all.web3Sigil, { uid: "gk", ground: "drawn" }) + "</div></div>"); })()`);
  const grounds = await b.run(`Object.fromEntries([...document.querySelectorAll("#grounds [id]:not(svg *)")].filter(e => e.querySelector("stop")).map(e => [e.id, getComputedStyle([...e.querySelectorAll("stop")].pop()).stopColor]))`);
  const lifted = "rgb(57, 91, 238)", asDrawn = "rgb(2, 6, 23)";
  assert.deepEqual(grounds, { none: asDrawn, dark: lifted, scheme: lifted, inner: asDrawn, her: "rgb(186, 68, 27)", off: asDrawn, baked: lifted, kept: asDrawn });
  await b.run(`document.getElementById("grounds").remove()`);
  ok("ground: dark lifts, the page's colour scheme lifts, light and drawn do not, the nearest word wins");

  // Kannaka's sigil. On a dark ground the deep end of her colour is #BA441B. On a light ground, a "drawn" ground, with no word, and in print's own rule, it is #7C2D12 as she drew it.
  // Everything else is read in every case and must be the same as with no stylesheet word at all: the bright end, both crossing strokes at half strength, the aura, the shapes.
  const hers = await b.run(`(() => { const { all, h, ui } = kit, k = all.kannakaSigil; let n = 0;
    const one = (id, attrs, options = {}) => "<div id=" + id + " " + attrs + ">" + all.toSvg(k, { ...options, uid: "k" + n++, motion: "off" }) + "</div>";
    document.body.insertAdjacentHTML("beforeend", "<div id=hers>" + one("none", "") + one("dark", "data-scg-ground=dark") + one("light", "data-scg-ground=light") + one("drawn", "data-scg-ground=drawn") + one("scheme", "style='color-scheme:dark'") +
      "<div data-scg-ground=dark>" + one("lightInDark", "data-scg-ground=light") + one("drawnInDark", "data-scg-ground=drawn") + one("keptInDark", "", { ground: "drawn" }) + "</div>" +
      "<div style='color-scheme:dark'>" + one("lightInScheme", "data-scg-ground=light") + one("keptInScheme", "", { ground: "drawn" }) + "</div>" +
      "<div data-scg-ground=light>" + one("darkInLight", "data-scg-ground=dark") + one("bakedInLight", "", { ground: "dark" }) + "</div>" + one("baked", "", { ground: "dark" }) +
      "<div id=react data-scg-ground=dark></div><div id=reactLight data-scg-ground=light></div></div>");
    kit.hers = ["react", "reactLight"].map(id => kit.createRoot(document.getElementById(id)));
    for (const root of kit.hers) kit.flushSync(() => root.render(h(ui.Glyph, { glyph: k, motion: "off" })));
    const read = e => { const s = [...e.querySelectorAll("stop")].map(x => getComputedStyle(x).stopColor), svg = e.querySelector("svg"), f = [...e.querySelectorAll(".scg-figure > *")];
      return { deep: s[1], rest: JSON.stringify([s.length, s[0], f.map(x => x.tagName + " " + (x.getAttribute("d") || x.getAttribute("r")) + " " + getComputedStyle(x).opacity + " " + getComputedStyle(x).strokeWidth),
        getComputedStyle(e.querySelector(".scg-aura")).opacity, svg.hasAttribute("data-sealed"), svg.hasAttribute("data-state"), svg.querySelector("desc").textContent, getComputedStyle(svg).stroke.replace(/k\\d+|scg-[\\w-]+/, "ID")]) }; };
    return Object.fromEntries([...document.querySelectorAll("#hers [id]:not(svg *)")].filter(e => e.querySelector(":scope > svg")).map(e => [e.id, read(e)])); })()`);
  const deep = "rgb(124, 45, 18)", onDark = "rgb(186, 68, 27)";
  assert.deepEqual(Object.fromEntries(Object.entries(hers).map(([id, seen]) => [id, seen.deep])), {
    none: deep, dark: onDark, light: deep, drawn: deep, scheme: onDark, lightInDark: deep, drawnInDark: deep, keptInDark: deep, lightInScheme: deep, keptInScheme: deep, darkInLight: onDark, bakedInLight: onDark, baked: onDark, react: onDark, reactLight: deep });
  assert.equal(new Set(Object.values(hers).map((seen) => seen.rest)).size, 1, "something other than her deep colour changed: " + JSON.stringify(hers));
  const rest = JSON.parse(hers.none.rest);
  assert.deepEqual(rest.slice(0, 3), [2, "rgb(249, 115, 22)", ["path M12 4l-4 8 4 8 4-8z 1 1.75px", "circle 2 1 1.75px", "path M8 8l8 8 0.5 1.75px", "path M16 8l-8 8 0.5 1.75px"]]);
  assert.deepEqual(rest.slice(3, 6), ["0.12", true, false]);
  // On paper she is as drawn, whatever the page says.
  await b.send("Emulation.setEmulatedMedia", { media: "print" });
  const printed = await b.run(`["dark", "scheme", "baked"].map(id => getComputedStyle([...document.querySelectorAll("#" + id + " stop")].pop()).stopColor)`);
  await b.send("Emulation.setEmulatedMedia", { media: "" });
  assert.deepEqual(printed, [deep, deep, onDark]);
  await b.run(`kit.flushSync(() => kit.hers.forEach(root => root.unmount())); document.getElementById("hers").remove()`);
  ok(`Kannaka's sigil: on a dark ground her deep colour is #BA441B (${onDark}); on light, drawn, no word and paper it is #7C2D12 as drawn; the bright end, the crossing strokes at 0.5, the aura and the shapes are the same in all ${Object.keys(hers).length} cases`);

  // Pictures to look at.
  await b.run(`(() => { const { all } = kit, states = all.developmentSigil.states; let n = 0;
    const marks = [all.developmentSigil, { ...all.researchSigil, states }, { ...all.web3Sigil, states }, { ...all.artSigil, states }];
    const row = (size, layout) => "<div style='display:flex;gap:18px;align-items:center;height:32px'><b style='font:10px sans-serif;width:70px'>" + size + (layout ? " ring" : "") + "</b>" + marks.map(g => "<span style='display:flex;gap:5px;align-items:center'>" +
      all.STATES.map(s => all.toSvg(g, { state: s, size, uid: "a" + n++, motion: "off", paint: "ink", layout })).join("") + "</span>").join("") + "</div>";
    kit.root.unmount(); document.body.innerHTML = "<div id=pic style='width:1080px;background:#fff'>" + [16, 20].map(z => row(z, "ring") + row(z)).join("") + row(24) + "</div>"; })()`);
  const box = await b.run(`(() => { const r = document.getElementById("pic").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
  for (const dpr of [1, 2]) {
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: dpr, mobile: false });
    const real = await b.shot(box);
    save(`small-${dpr}x.png`, real);
    // Enlarge the real pixels, not the vectors.
    if (process.env.GLYPHS_SHOTS) {
      const html = await b.run("document.body.innerHTML"), zoom = 4 / dpr;
      await b.send("Emulation.setDeviceMetricsOverride", { width: 2100, height: 900, deviceScaleFactor: 1, mobile: false });
      await b.show(`<body style="margin:0"><img src="data:image/png;base64,${real.toString("base64")}" style="image-rendering:pixelated;width:${box.width * 2}px">`);
      save(`small-${dpr}x-enlarged.png`, await b.shot({ x: 0, y: 0, width: box.width * 2, height: box.height * 2 }));
      void zoom; await b.show(`<!DOCTYPE html><body style="margin:20px">${html}</body>`);
    }
  }
  await b.send("Emulation.clearDeviceMetricsOverride");

  // The stylesheet only inside a shadow root: the host's colour scheme, a word on the host, and a word inside all reach the glyph.
  await b.show(`<!DOCTYPE html><body><div id="scheme" style="color-scheme:dark"></div><div id="host" data-scg-ground="dark"></div><div id="inside"></div><div id="none"></div><div id="off" style="color-scheme:dark" data-scg-ground="drawn"></div></body>`); await b.run(bundle);
  const shadow = await b.run(`(() => { const { all } = kit, out = {};
    for (const host of document.querySelectorAll("body > div")) { const root = host.attachShadow({ mode: "open" });
      root.innerHTML = "<style>" + ${JSON.stringify(css)} + "</style><div" + (host.id === "inside" ? " data-scg-ground=dark" : "") + ">" + all.toSvg(all.web3Sigil, { uid: "s" + host.id }) + "</div>";
      out[host.id] = getComputedStyle([...root.querySelectorAll("stop")].pop()).stopColor; } return out; })()`);
  assert.deepEqual(shadow, { scheme: lifted, host: lifted, inside: lifted, none: asDrawn, off: asDrawn });
  ok("ground inside a shadow root, with the stylesheet nowhere else: colour scheme, a word on the host and a word inside all work");

  // On paper the ground is white, so a dark page prints the colours as drawn.
  await b.show(`<!DOCTYPE html><style>${css}</style><body><div id="a" data-scg-ground="dark"></div><div id="b" style="color-scheme:dark"></div></body>`); await b.run(bundle);
  await b.run(`(() => { for (const id of ["a", "b"]) document.getElementById(id).innerHTML = kit.all.toSvg(kit.all.web3Sigil, { uid: "p" + id }); })()`);
  const stops = () => b.run(`["a", "b"].map(id => getComputedStyle([...document.getElementById(id).querySelectorAll("stop")].pop()).stopColor)`);
  const onScreen = await stops();
  await b.send("Emulation.setEmulatedMedia", { media: "print" });
  const onPaper = await stops();
  await b.send("Emulation.setEmulatedMedia", { media: "" });
  assert.deepEqual([onScreen, onPaper], [[lifted, lifted], [asDrawn, asDrawn]]);
  ok("print: a dark page prints the colours as drawn");

  // An older engine's JavaScript: without toggleAttribute and Object.fromEntries the component must still draw, pause and unmount.
  await b.show(page);
  await b.run("window.kept = [Element.prototype.toggleAttribute, Object.fromEntries]; delete Element.prototype.toggleAttribute; delete Object.fromEntries; 0"); await b.run(bundle);
  const oldJs = await b.run(`(async () => { const { h, ui, all } = kit, app = document.getElementById("app");
    const tree = h("div", null, ...all.STATES.map(s => h(ui.Glyph, { key: s, glyph: all.developmentSigil, state: s, size: 16, "aria-label": undefined })), h(ui.Glyph, { glyph: all.researchSigil, title: "Research" }), h(ui.GlyphButton, { glyph: all.stopGlyph, label: "Stop" }));
    app.innerHTML = kit.renderToString(tree); const root = kit.hydrateRoot(app, tree); await new Promise(r => setTimeout(r, 300));
    const drawn = app.querySelectorAll("svg.scg").length, paused = typeof Element.prototype.toggleAttribute + " " + typeof Object.fromEntries;
    kit.flushSync(() => root.unmount()); [Element.prototype.toggleAttribute, Object.fromEntries] = kept; return [drawn, paused]; })()`);
  assert.deepEqual([oldJs, b.errors], [[11, "undefined undefined"], []]);
  ok("without toggleAttribute and Object.fromEntries, 11 glyphs still hydrate, watch for pausing and unmount with no error");

  // An old browser: without the guard's feature nothing moves and everything is still drawn.
  await b.show(`<!DOCTYPE html><style>${css.replace("@supports (transform-box:view-box)", "@supports (transform-box:no-such-box)")}</style><body style="margin:0;background:#fff"><div id="old" style="width:96px;height:48px">${read("dist/svg/sigil-development--running.svg").replace('width="24" height="24"', 'width="48" height="48"')}${read("dist/svg/sigil-research.svg").replace('width="24" height="24"', 'width="48" height="48"')}</div>`);
  assert.notEqual(css, css.replace("@supports (transform-box:view-box)", ""));
  const old = [await b.run("document.getAnimations().length"), await inkOf(await b.shot({ x: 0, y: 0, width: 96, height: 48 }))];
  assert.equal(old[0], 0); assert.ok(old[1] > 200, `still pose is blank: ${old[1]}`);
  ok(`a browser without transform-box shows the still pose: 0 moving parts, ${old[1]} drawn pixels`);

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

  // The corner layout must not cost more per frame than the ring it replaces at small sizes. Fifty running glyphs at 16 px, each way in turn.
  const perFrame = { corner: [], ring: [] };
  for (let round = 0; round < 4; round++) for (const [name, layout] of [["corner", "badge"], ["ring", "ring"]]) {
    await b.show(page); await b.run(bundle);
    await b.run(`(async () => { const { all } = kit; document.getElementById("app").innerHTML = Array.from({ length: 50 }, (_, i) => all.toSvg(all.developmentSigil, { state: "running", size: 16, layout: "${layout}", motion: "on", uid: "f" + i })).join(" "); await new Promise(r => setTimeout(r, 300)); })()`);
    const before = await metrics();
    const count = await b.run(`new Promise(done => { let first, n = -1; const tick = t => { first ??= t; n++; t - first < 1500 ? requestAnimationFrame(tick) : done(n); }; requestAnimationFrame(tick); })`);
    perFrame[name].push(((await metrics()).TaskDuration - before.TaskDuration) * 1000 / count);
  }
  // The best round of each: other work on the machine only ever adds time.
  const cost = { corner: Math.min(...perFrame.corner), ring: Math.min(...perFrame.ring) };
  console.log(`cost 50 running at 16 px, CPU 4x slower, main thread per frame: corner ${cost.corner.toFixed(2)} ms (${perFrame.corner.map((n) => n.toFixed(1)).join(", ")}), ring ${cost.ring.toFixed(2)} ms (${perFrame.ring.map((n) => n.toFixed(1)).join(", ")})`);
  // A quarter of slack for a busy machine. The nested svg this replaced cost about 45 percent more.
  assert.ok(cost.corner <= cost.ring * 1.25, `the corner layout costs ${(100 * cost.corner / cost.ring - 100).toFixed(0)}% more per frame than the ring`);
  ok(`the corner layout costs no more per frame than the ring (${(100 * cost.corner / cost.ring - 100).toFixed(0)}%)`);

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
      h("p", null, h(ui.Glyph, { id: "aura", glyph: all.researchSigil, size: 48 }), h(ui.Glyph, { id: "her", glyph: all.kannakaSigil, size: 48 }), h(ui.Glyph, { glyph: all.stopGlyph, size: 48 }), h(ui.Glyph, { id: "borrow", glyph: { ...all.researchSigil, states: all.developmentSigil.states }, state: "blocked", size: 48, motion: "off" }), h(ui.Glyph, { id: "borrow2", glyph: { ...all.researchSigil, states: all.developmentSigil.states }, state: "paused", size: 16, motion: "off" })),
      h("p", { style: { display: "flex", gap: 16 } }, h(ui.GlyphButton, { id: "off", glyph: all.pauseGlyph, label: "Pause", "aria-pressed": false }), h(ui.GlyphButton, { id: "on", glyph: all.pauseGlyph, label: "Pause", "aria-pressed": true }), h(ui.GlyphButton, { id: "focus", glyph: all.pauseGlyph, label: "Pause", "aria-pressed": true })))));
    const probe = document.createElement("i"); probe.style.color = "CanvasText"; document.body.append(probe); const text = getComputedStyle(probe).color; probe.remove();
    const filled = [...document.querySelectorAll('.scg:not([data-sealed]) :not(.scg-aura)')].filter(e => e.getAttribute("fill") && e.getAttribute("fill") !== "none");
    const border = id => { const s = getComputedStyle(document.getElementById(id)); return s.borderTopStyle + " " + s.borderTopWidth; }, box = id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.width, r.height].join(); };
    return { forced: matchMedia("(forced-colors:active)").matches, filled: filled.length, wrong: filled.filter(e => getComputedStyle(e).fill !== text).length,
      auras: [...document.querySelectorAll(".scg:not([data-sealed]) .scg-aura")].filter(e => getComputedStyle(e).display !== "none").length,
      hers: getComputedStyle(document.getElementById("her")).stroke.includes("url("),
      // A state mark on a sigil coloured stroke by stroke carries its own gradient; that too must follow the text colour.
      marks: [...document.querySelectorAll("#borrow .scg-mark, #borrow2 .scg-mark")].map(e => getComputedStyle(e).stroke === text), off: border("off"), on: border("on"), sameSize: box("off") === box("on")}; })()`);
  await hc.run(`document.getElementById("on").focus()`);
  for (const type of ["keyDown", "keyUp"]) await hc.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  seen.focus = await hc.run(`document.activeElement.id + " " + getComputedStyle(document.activeElement).outlineStyle`);
  save("high-contrast.png", await hc.shot({ x: 0, y: 0, width: 620, height: 260 }));
  assert.ok(seen.forced && seen.filled > 10, JSON.stringify(seen));
  assert.deepEqual({ ...seen, filled: 0 }, { forced: true, filled: 0, wrong: 0, auras: 0, hers: true, marks: [true, true], off: "none 0px", on: "solid 2px", sameSize: true, focus: "focus solid" });
  ok(`high contrast: ${seen.filled} filled parts follow the text colour, pressed has a border, Kannaka's is untouched`);
} finally { await hc.close(); }
