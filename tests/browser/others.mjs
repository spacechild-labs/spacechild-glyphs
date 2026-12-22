// The checks that need no Chromium-only tool, run in every browser found on this machine: Chromium, Firefox, WebKit.
// Nothing is downloaded. A browser that is not here is named and skipped.
// Firefox is driven over its own WebDriver BiDi port. WebKit needs its driver: safaridriver on macOS, WebKitWebDriver on Linux.
// Browsers that Playwright has already put on the machine are found too; its WebKit build is driven over its inspector pipe.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { openBrowser } from "./browser.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const css = readFileSync(join(root, "dist/motion.css"), "utf8");
const bundle = (await build({ stdin: { resolveDir: root, contents: `import * as all from "./dist/index.js"; window.kit = { all };` }, bundle: true, write: false, format: "iife", minify: true })).outputFiles[0].text;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const find = (...paths) => paths.find((p) => p && existsSync(p));
// Where Playwright keeps the browsers it installed, newest first. Only looked at, never filled.
const CACHES = [process.env.PLAYWRIGHT_BROWSERS_PATH, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "ms-playwright"), join(homedir(), ".cache/ms-playwright"), join(homedir(), "Library/Caches/ms-playwright")].filter((p) => p && existsSync(p));
const cached = (prefix, ...inside) => CACHES.flatMap((dir) => readdirSync(dir).filter((f) => f.startsWith(prefix)).sort().reverse().flatMap((f) => inside.map((rest) => join(dir, f, rest))));

/** What the library leans on. Printed for each browser, so a gap is seen and not guessed. */
const FEATURES = {
  "transform-box:view-box": `CSS.supports("transform-box:view-box")`,
  "d:path() in CSS": `CSS.supports('d:path("M0 0")')`,
  "r, cx, cy in CSS": `CSS.supports("r:2px") && CSS.supports("cx:2px")`,
  "custom properties": `CSS.supports("--a:0")`,
  "light-dark()": `CSS.supports("color:light-dark(#000,#fff)")`,
  "color-mix()": `CSS.supports("color:color-mix(in srgb,red 10%,transparent)")`,
  ":is()": `CSS.supports("selector(:is(a,b))")`,
  ":focus-visible": `CSS.supports("selector(:focus-visible)")`,
  "prefers-reduced-motion": `matchMedia("(prefers-reduced-motion)").media !== "not all"`,
  "any-pointer": `matchMedia("(any-pointer:coarse),(any-pointer:fine),(any-pointer:none)").matches`,
  "forced-colors": `matchMedia("(forced-colors:none),(forced-colors:active)").matches`,
  "IntersectionObserver": `typeof IntersectionObserver === "function"`,
};

/** A browser here is { name, load(html), run(expression) }. run gives back the awaited value, through JSON. */
async function portable(browser) {
  const ok = (text) => console.log(`ok  ${browser.name}: ${text}`);
  await browser.load(`<!DOCTYPE html><meta charset="utf-8"><style>${css}</style><body style="margin:0;background:#fff"><div id="app"></div><script>${bundle.replace(/<\/script/g, "<\\/script")}</script></body>`);
  const agent = await browser.run("navigator.userAgent");
  const has = await browser.run(`({ ${Object.entries(FEATURES).map(([name, test]) => `${JSON.stringify(name)}: (() => { try { return !!(${test}); } catch { return false; } })()`).join(", ")} })`);
  console.log(`    ${browser.name}: ${agent}`);
  console.log(`    ${browser.name} lacks: ${Object.entries(has).filter(([, yes]) => !yes).map(([name]) => name).join(", ") || "nothing on the list"}`);

  const ink = `const ink = async (svg, px) => { const i = new Image(); i.src = "data:image/svg+xml," + encodeURIComponent(svg); await i.decode();
    const c = document.createElement("canvas"); c.width = c.height = px; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, px, px); x.drawImage(i, 0, 0, px, px);
    const d = x.getImageData(0, 0, px, px).data; return Array.from({ length: px * px }, (_, n) => 1 - (.2126 * d[n * 4] + .7152 * d[n * 4 + 1] + .0722 * d[n * 4 + 2]) / 255); }, sum = a => a.reduce((x, y) => x + y, 0);`;

  const blank = await browser.run(`(async () => { ${ink} const { all } = kit, out = [];
    for (const g of Object.values(all).filter(g => g && g.figure)) { const drawn = sum(await ink(all.toSvg(g, { size: 48, motion: "off" }), 48)); if (!(drawn > 8)) out.push(g.id + " " + drawn); } return out; })()`);
  assert.deepEqual(blank, [], `${browser.name}: these draw nothing`);
  ok("all 25 marks draw their still pose as an image");

  const apart = await browser.run(`(async () => { ${ink} const { all } = kit, out = [];
    for (const [size, layout] of [[16, "badge"], [20, "badge"], [24, "ring"]]) { const pics = await Promise.all(all.STATES.map(s => ink(all.toSvg(all.developmentSigil, { state: s, size, layout, paint: "ink", motion: "off" }), size)));
      let low = Infinity; pics.forEach((p, i) => pics.forEach((q, j) => { if (j > i) low = Math.min(low, 100 * sum(p.map((v, n) => Math.abs(v - q[n]))) / Math.min(sum(p), sum(q))); })); out.push(Math.round(low)); } return out; })()`);
  assert.ok(Math.min(...apart) >= 12, `${browser.name}: states too close: ${apart}`);
  ok(`nine states stay apart at 16, 20 and 24 px in one colour (closest pairs ${apart.join(", ")}%)`);

  const moving = await browser.run(`(async () => { const { all } = kit, app = document.getElementById("app");
    app.innerHTML = all.toSvg(all.developmentSigil, { state: "running", size: 48, motion: "on", uid: "m1" }) + all.toSvg(all.developmentSigil, { state: "running", size: 16, motion: "on", uid: "m2" }) + all.toSvg(all.researchSigil, { size: 48, motion: "on", uid: "m3" });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const origin = [...document.querySelectorAll(".scg-m-orbit")].map(e => getComputedStyle(e).transformOrigin), on = document.getAnimations().length;
    app.setAttribute("data-scg-motion", "off"); const off = document.getAnimations().length; app.removeAttribute("data-scg-motion");
    return { on, off, origin, guarded: !CSS.supports("transform-box:view-box") }; })()`);
  assert.equal(moving.off, 0, `${browser.name}: motion off still moves`);
  if (moving.guarded) { assert.equal(moving.on, 0); ok("no transform-box here, so everything stands in its still pose"); }
  else {
    assert.ok(moving.on >= 3, `${browser.name}: nothing moves`);
    // The turning point is the middle of the canvas for the ring, and the middle of the corner drawing (18.72) for the small one.
    assert.deepEqual(moving.origin.map((o) => o.split(" ").map((n) => Math.round(parseFloat(n)))), [[12, 12], [19, 19]], `${browser.name}: the ring would turn about the wrong point`);
    ok(`motion: ${moving.on} parts move, the ring turns about its own middle, and motion off stops all`);
  }

  // In the corner the figure and the state are placed by a transform. With the stylesheet loaded they must sit where the plain drawing puts them,
  // and the bead must stay on its ring while it turns. Sizes are for a 48 px mark: two pixels to a unit.
  const corner = await browser.run(`(async () => { const { all } = kit, app = document.getElementById("app");
    app.innerHTML = all.toSvg(all.developmentSigil, { state: "running", size: 48, layout: "badge", motion: "on", uid: "c1" });
    const s = app.firstChild, at = () => { const o = s.getBoundingClientRect(), f = s.querySelector(".scg-figure").getBoundingClientRect(), d = s.querySelector(".scg-mark circle").getBoundingClientRect();
      return [f.left - o.left, f.right - o.left, d.left + d.width / 2 - o.left, d.top + d.height / 2 - o.top]; };
    const first = at(); await new Promise(r => setTimeout(r, 900)); return [first, at(), getComputedStyle(s.querySelector(".scg-figure")).transformOrigin]; })()`);
  for (const [left, right, x, y] of corner.slice(0, 2)) {
    // Browsers differ on how much of the line's width the box takes in; the middle is the same in all.
    assert.ok(Math.abs((left + right) / 2 - 14.6) < 0.6 && right - left > 17 && right - left < 24, `${browser.name}: the small figure sits at ${left} to ${right}`);
    assert.ok(Math.abs(Math.hypot(x - 37.44, y - 37.44) - 7.48) < 0.6, `${browser.name}: the corner bead left its ring: ${x}, ${y}`);
  }
  if (!moving.guarded) assert.ok(Math.hypot(corner[0][2] - corner[1][2], corner[0][3] - corner[1][3]) > 1, `${browser.name}: the corner ring did not turn`);
  ok(`corner layout: the figure and the state sit in place with the stylesheet loaded${moving.guarded ? "" : ", and the bead keeps to its ring as it turns"}`);

  // Shapes that change: the path of one sigil and the dot of another are read twice while they move. Reported; a browser that cannot do it keeps the still pose.
  const shapes = await browser.run(`(async () => { const { all } = kit, app = document.getElementById("app"), out = {};
    app.innerHTML = Object.values(all).filter(g => g && g.kind === "sigil").map((g, i) => all.toSvg(g, { size: 48, motion: "on", uid: "s" + i })).join("");
    const read = () => { const seen = {}; for (const e of app.querySelectorAll("[class*=scg-sigil-]")) { const c = getComputedStyle(e); for (const p of ["d", "r", "cx", "cy"]) if (c[p] !== undefined) (seen[p] ||= []).push(c[p]); } return seen; };
    const a = read(); await new Promise(r => setTimeout(r, 1200)); const b = read();
    for (const p of Object.keys(a)) out[p] = a[p].some((v, i) => v !== b[p][i]); return out; })()`);
  console.log(`    ${browser.name} moves in CSS: ${["d", "r", "cx", "cy"].map((p) => `${p} ${shapes[p] ? "yes" : "no"}`).join(", ")}`);

  const ground = await browser.run(`(() => { const { all } = kit, app = document.getElementById("app");
    app.innerHTML = "<div data-scg-ground=dark>" + all.toSvg(all.web3Sigil, { uid: "g1" }) + all.toSvg(all.kannakaSigil, { uid: "g2" }) + "</div><div data-scg-ground=drawn>" + all.toSvg(all.web3Sigil, { uid: "g3" }) + "</div>" +
      "<div style='color-scheme:dark'>" + all.toSvg(all.web3Sigil, { uid: "g4" }) + all.toSvg(all.kannakaSigil, { uid: "g5" }) + "</div><div>" + all.toSvg(all.web3Sigil, { uid: "g6" }) + "</div>";
    return [...app.querySelectorAll("svg")].map(s => getComputedStyle([...s.querySelectorAll("stop")].pop()).stopColor.replace(/\\s/g, "")); })()`);
  // Kannaka's deep colour is lifted on a dark ground to the one colour she approved, by the same words.
  assert.deepEqual(ground, ["rgb(57,91,238)", "rgb(186,68,27)", "rgb(2,6,23)", has["light-dark()"] ? "rgb(57,91,238)" : "rgb(2,6,23)", has["light-dark()"] ? "rgb(186,68,27)" : "rgb(124,45,18)", "rgb(2,6,23)"], `${browser.name}: ground`);
  const hers = await browser.run(`(() => { const { all } = kit, app = document.getElementById("app");
    app.innerHTML = all.toSvg(all.kannakaSigil, { uid: "h1" }) + "<div data-scg-ground=dark><div data-scg-ground=light>" + all.toSvg(all.kannakaSigil, { uid: "h2" }) + "</div><div data-scg-ground=drawn>" + all.toSvg(all.kannakaSigil, { uid: "h3" }) + "</div>" +
      all.toSvg(all.kannakaSigil, { uid: "h4", ground: "drawn" }) + all.toSvg(all.kannakaSigil, { uid: "h5" }) + "</div>" + all.toSvg(all.kannakaSigil, { uid: "h6", ground: "dark" });
    return [...app.querySelectorAll("svg")].map(s => [...s.querySelectorAll("stop")].map(e => getComputedStyle(e).stopColor.replace(/\\s/g, "")).concat([...s.querySelectorAll("path[opacity]")].map(e => getComputedStyle(e).opacity)).join(" ")); })()`);
  const asDrawn = "rgb(249,115,22) rgb(124,45,18) 0.5 0.5", onDark = "rgb(249,115,22) rgb(186,68,27) 0.5 0.5";
  assert.deepEqual(hers, [asDrawn, asDrawn, asDrawn, asDrawn, onDark, onDark], `${browser.name}: Kannaka's sigil`);
  ok(`a dark ground lifts the void field, ${has["light-dark()"] ? "so does the page's own dark colour scheme, " : ""}drawn and no word leave it; Kannaka's deep colour is #BA441B on a dark ground and as drawn on light, drawn and no word, with her bright end and half-strength strokes the same`);
}

const profileDir = (name) => mkdtempSync(join(tmpdir(), `glyphs-${name}-`));
const clear = async (dir) => { for (let i = 0; i < 20; i++) try { rmSync(dir, { recursive: true, force: true }); return; } catch { await wait(300); } };

async function chromium() {
  const b = await openBrowser();
  return { name: "Chromium", load: (html) => b.show(html), run: (expression) => b.run(expression), close: () => b.close() };
}

const FIREFOX = find(process.env.GLYPHS_FIREFOX, "C:/Program Files/Mozilla Firefox/firefox.exe", "C:/Program Files (x86)/Mozilla Firefox/firefox.exe",
  "/Applications/Firefox.app/Contents/MacOS/firefox", "/usr/bin/firefox", "/usr/bin/firefox-esr", "/snap/bin/firefox",
  ...cached("firefox-", "firefox/firefox.exe", "firefox/firefox", "firefox/Nightly.app/Contents/MacOS/firefox"));

/** Firefox over WebDriver BiDi, which it serves itself. No geckodriver. */
async function firefox() {
  const profile = profileDir("firefox");
  writeFileSync(join(profile, "user.js"), 'user_pref("remote.active-protocols", 1);\nuser_pref("datareporting.policy.dataSubmissionEnabled", false);\nuser_pref("app.update.enabled", false);\n');
  const child = spawn(FIREFOX, ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "0", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const stop = async () => { child.kill(); await clear(profile); };
  try {
    const url = await new Promise((done, fail) => {
      let text = ""; const timer = setTimeout(() => fail(new Error("Firefox did not open its BiDi port")), 30000);
      child.stderr.on("data", (d) => { text += d; const m = text.match(/WebDriver BiDi listening on (ws:\/\/\S+)/); if (m) { clearTimeout(timer); done(m[1]); } });
      child.on("exit", () => fail(new Error("Firefox closed")));
    });
    const socket = new WebSocket(`${url}/session`);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error("no BiDi socket")); });
    let next = 0; const calls = new Map();
    socket.onmessage = ({ data }) => { const m = JSON.parse(data), call = calls.get(m.id); if (!call) return; calls.delete(m.id); m.type === "error" ? call.fail(new Error(`${m.error}: ${m.message}`)) : call.done(m.result); };
    const send = (method, params = {}) => new Promise((done, fail) => { calls.set(++next, { done, fail }); socket.send(JSON.stringify({ id: next, method, params })); });
    await send("session.new", { capabilities: {} });
    const context = (await send("browsingContext.getTree")).contexts[0].context;
    const run = async (expression) => {
      const r = await send("script.evaluate", { expression: `(async () => JSON.stringify(await (${expression})))()`, target: { context }, awaitPromise: true });
      if (r.type !== "success") throw new Error(r.exceptionDetails?.text ?? "script failed");
      return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
    };
    return { name: "Firefox", run, load: (html) => loadByWriting(run, html), async close() { try { await send("browser.close"); } catch { /* gone */ } socket.close(); await wait(500); await stop(); } };
  } catch (error) { await stop(); throw error; }
}

const WEBKIT_DRIVER = find(process.env.GLYPHS_WEBKIT_DRIVER, "/usr/bin/safaridriver", "/usr/bin/WebKitWebDriver", "/usr/libexec/webkit2gtk-4.1/WebKitWebDriver", "/usr/libexec/webkit2gtk-4.0/WebKitWebDriver");

/** WebKit over the plain WebDriver protocol of its own driver. On macOS, Safari must allow remote automation first. */
async function webkit() {
  const port = 4500 + Math.floor(Math.random() * 400);
  const child = spawn(WEBKIT_DRIVER, WEBKIT_DRIVER.includes("safaridriver") ? ["-p", String(port)] : [`--port=${port}`], { stdio: "ignore" });
  const call = async (method, path, body) => {
    const r = await (await fetch(`http://127.0.0.1:${port}${path}`, { method, ...(body && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) })).json();
    if (r.value?.error) throw new Error(`${r.value.error}: ${r.value.message}`);
    return r.value;
  };
  try {
    let session;
    for (let i = 0; i < 50 && !session; i++) { await wait(200); try { session = (await call("POST", "/session", { capabilities: { alwaysMatch: {} } })).sessionId; } catch (error) { if (i === 49) throw error; } }
    const at = `/session/${session}`;
    await call("POST", `${at}/timeouts`, { script: 60000 });
    await call("POST", `${at}/url`, { url: "about:blank" });
    const run = async (expression) => {
      const out = await call("POST", `${at}/execute/async`, { script: `const done = arguments[arguments.length - 1]; (async () => JSON.stringify(await (${expression})))().then(v => done({ v }), e => done({ e: String(e) }));`, args: [] });
      if (out.e) throw new Error(out.e);
      return out.v === undefined ? undefined : JSON.parse(out.v);
    };
    return { name: "WebKit", run, load: (html) => loadByWriting(run, html), async close() { try { await call("DELETE", at); } catch { /* gone */ } child.kill(); } };
  } catch (error) { child.kill(); throw error; }
}

const WEBKIT_PIPE = find(process.env.GLYPHS_WEBKIT, ...cached("webkit-", "Playwright.exe", "pw_run.sh"));

/** Playwright's WebKit build, spoken to over two extra pipes: messages are JSON ended by a zero byte. Tried on Windows only. */
async function webkitPipe() {
  const profile = profileDir("webkit");
  const child = spawn(WEBKIT_PIPE, ["--inspector-pipe", "--headless", `--user-data-dir=${profile}`, "--no-startup-window"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  let text = "", next = 0; const calls = new Map(), pages = [];
  child.stdio[4].on("data", (data) => {
    text += data.toString("utf8");
    for (let end; (end = text.indexOf("\0")) >= 0; text = text.slice(end + 1)) {
      let m = JSON.parse(text.slice(0, end));
      if (m.method === "Target.targetCreated" && m.params.targetInfo.type === "page") pages.push({ target: m.params.targetInfo.targetId, proxy: m.pageProxyId });
      if (m.method === "Target.dispatchMessageFromTarget") m = JSON.parse(m.params.message);
      const call = calls.get(m.id); if (!call) continue;
      calls.delete(m.id); m.error ? call.fail(new Error(m.error.message)) : call.done(m.result);
    }
  });
  const send = (method, params = {}, pageProxyId) => new Promise((done, fail) => { calls.set(++next, { done, fail }); child.stdio[3].write(JSON.stringify({ id: next, method, params, ...(pageProxyId && { pageProxyId }) }) + "\0"); });
  const stop = async () => { try { await Promise.race([send("Playwright.close"), wait(2000)]); } catch { /* gone */ } await wait(300); child.kill(); await clear(profile); };
  try {
    await Promise.race([send("Playwright.enable"), wait(20000).then(() => { throw new Error("WebKit did not answer"); })]);
    await send("Playwright.createPage", { browserContextId: (await send("Playwright.createContext")).browserContextId });
    for (let i = 0; i < 100 && !pages.length; i++) await wait(100);
    if (!pages.length) throw new Error("WebKit opened no page");
    const page = pages[0];
    const inPage = (method, params) => new Promise((done, fail) => { const id = ++next; calls.set(id, { done, fail });
      send("Target.sendMessageToTarget", { targetId: page.target, message: JSON.stringify({ id, method, params }) }, page.proxy).catch(fail); });
    const now = async (expression) => { const r = await inPage("Runtime.evaluate", { expression, returnByValue: true }); if (r.wasThrown) throw new Error(r.result.description); return r.result.value; };
    // This protocol does not wait for a promise, so the page keeps the answer and is asked for it.
    const run = async (expression) => {
      await now(`window.__scg = {}; (async () => JSON.stringify(await (${expression})))().then(v => { __scg = { v } }, e => { __scg = { e: String(e) } }); 1`);
      for (let i = 0; i < 600; i++) { const out = JSON.parse(await now("JSON.stringify(window.__scg || { e: 'the page went away' })")); if (out.e) throw new Error(out.e); if ("v" in out) return out.v === undefined ? undefined : JSON.parse(out.v); if (Object.keys(out).length) return undefined; await wait(50); }
      throw new Error("the page did not answer");
    };
    return { name: "WebKit", run, load: (html) => loadByWriting(run, html), close: stop };
  } catch (error) { await stop(); throw error; }
}

/** Replace the page with our own, then wait until its script has run. */
async function loadByWriting(run, html) {
  await run(`(() => { setTimeout(() => { document.open(); document.write(${JSON.stringify(html)}); document.close(); }, 0); return 1; })()`);
  for (let i = 0; i < 100; i++) { await wait(100); try { if (await run(`typeof kit === "object" && document.readyState === "complete"`)) return; } catch { /* between pages */ } }
  throw new Error("the test page did not load");
}

const found = [["Chromium", true, chromium],
  ["Firefox", FIREFOX, firefox, "Firefox was not found on this machine (looked in the usual places; set GLYPHS_FIREFOX)"],
  ["WebKit", WEBKIT_DRIVER || WEBKIT_PIPE, WEBKIT_DRIVER ? webkit : webkitPipe, "no WebKit was found on this machine: safaridriver comes with macOS, WebKitWebDriver with WebKitGTK on Linux (set GLYPHS_WEBKIT_DRIVER), and a WebKit build installed by Playwright is used if there is one (set GLYPHS_WEBKIT)"]];
let failed = false;
for (const [name, there, open, why] of found) {
  if (!there) { console.log(`skip ${name}: ${why}. Not run.`); continue; }
  let browser;
  try { browser = await open(); await portable(browser); }
  catch (error) { failed = true; console.log(`FAIL ${name}: ${error.message}`); }
  finally { await browser?.close(); }
}
if (failed) process.exitCode = 1;
