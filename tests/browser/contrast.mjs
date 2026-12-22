// Measures every stroke of every sigil against a dark and a light ground, as drawn and adjusted for dark.
// Each stroke is rendered alone, and its colour is read from the pixels it covers, with the soft edge taken out.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { openBrowser } from "./browser.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
export const FLOOR = 3, DARK = "#0b1020", LIGHTER = "#1f2937";
const bundle = (await build({ stdin: { resolveDir: root, contents: `import * as all from "./dist/index.js"; window.kit = { all };` }, bundle: true, write: false, format: "iife" })).outputFiles[0].text;

const b = await openBrowser();
try {
  await b.show("<!DOCTYPE html><body></body>"); await b.run(bundle);
  const rows = await b.run(`(async () => { const { all } = kit;
    const lin = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }, lum = ([r, g, b]) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
    const ratio = (a, c) => { const [x, y] = [lum(a), lum(c)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const paint = async (svg, ground, size) => { const i = new Image(); i.src = "data:image/svg+xml," + encodeURIComponent(svg); await i.decode();
      const c = document.createElement("canvas"); c.width = c.height = size; const x = c.getContext("2d"); x.fillStyle = ground; x.fillRect(0, 0, size, size); x.drawImage(i, 0, 0, size, size);
      return x.getImageData(0, 0, size, size).data; };
    const out = [];
    for (const g of Object.values(all).filter(g => g && g.kind === "sigil")) {
      // The measuring copy drops the seal so one stroke can be drawn alone. Nothing here is shipped.
      const open = { ...g, sealed: undefined }, row = { id: g.id, field: g.field, sealed: !!g.sealed, cells: {} };
      for (const ground of ["${DARK}", "#ffffff"]) for (const size of [24, 48]) for (const mode of ["drawn", "dark"]) {
        let low = Infinity, faint = Infinity; const all_ = [];
        for (const shape of g.figure) {
          const bare = [shape[0], Object.fromEntries(Object.entries(shape[1]).filter(([k]) => k !== "opacity" && k !== "className"))];
          const still = [shape[0], Object.fromEntries(Object.entries(shape[1]).filter(([k]) => k !== "className"))];
          const cover = await paint(all.toSvg({ ...open, figure: [bare] }, { size, aura: false, motion: "off", color: "#fff" }), "#000", size);
          const seen = await paint(all.toSvg({ ...open, figure: [still] }, { size, aura: false, motion: "off", ground: g.sealed ? "drawn" : mode }), ground, size), back = rgb(ground);
          for (let k = 0; k < cover.length; k += 4) { const a = cover[k] / 255; if (a < .75) continue;
            const ink = [0, 1, 2].map(n => Math.min(255, Math.max(0, (seen[k + n] - (1 - a) * back[n]) / a))), r = ratio(ink, back); all_.push(r);
            if ("opacity" in shape[1]) { if (r < faint) faint = r; } else if (r < low) low = r; }
        }
        all_.sort((x, y) => x - y);
        row.cells[ground + " " + size + " " + mode] = [low, all_[Math.floor(all_.length / 2)], all_.length, faint === Infinity ? null : faint];
      }
      out.push(row);
    } return out; })()`);
  const f = (n) => n.toFixed(2).padStart(5);
  console.log(`${b.version}. Lowest and middle contrast of each sigil's strokes; "dark" columns are adjusted for a dark ground.`);
  console.log("The lowest is of strokes drawn at full strength. A stroke the artist drew faint is listed apart.");
  for (const ground of [DARK, "#ffffff"]) {
    console.log(`\non ${ground}            24 px drawn   24 px dark    48 px drawn   48 px dark`);
    for (const r of rows) console.log(`${r.id.padEnd(22)} ${[24, 48].flatMap((size) => ["drawn", "dark"].map((mode) => { const [low, mid] = r.cells[`${ground} ${size} ${mode}`]; return `${f(low)} ${f(mid)}`; })).join("   ")}  ${r.field}${r.sealed ? ", sealed: never adjusted" : ""}`);
    for (const r of rows) if (r.cells[`${ground} 24 drawn`][3] !== null) console.log(`${(r.id + ", faint").padEnd(22)} ${[24, 48].flatMap((size) => ["drawn", "dark"].map((mode) => `${f(r.cells[`${ground} ${size} ${mode}`][3])}      `)).join("   ")}`);
  }
  for (const r of rows) for (const size of [24, 48]) {
    const [low, , count] = r.cells[`${DARK} ${size} dark`], [same] = r.cells[`${DARK} ${size} drawn`];
    assert.ok(count > 20, `${r.id}: too few pixels measured`);
    if (r.sealed) assert.equal(low, same, `${r.id} must not change`);
    else assert.ok(low >= FLOOR, `${r.id} at ${size} px on ${DARK}: ${low.toFixed(2)} is under ${FLOOR}`);
  }
  console.log(`\nok  adjusted for dark, every full-strength stroke of the 12 open sigils is at least ${FLOOR}:1 on ${DARK}`);

  // The same through the page's own CSS, read from a picture of the page: the six sigils that are lifted, full-strength strokes only.
  // On a lighter dark surface the built-in colours fall short, and the README gives the page three colours to set. Those are read from the README and measured.
  const css = readFileSync(join(root, "dist/motion.css"), "utf8"), readme = readFileSync(join(root, "README.md"), "utf8");
  const own = [...readme.matchAll(/--scg-(void|ember|bloom):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => `--scg-${m[1]}:${m[2]}`);
  assert.equal(new Set(own).size, 3, "the README no longer gives the three colours for a lighter dark surface");
  const route = async (ground, style) => {
    await b.show(`<!DOCTYPE html><style>${css}</style><body style="margin:0;background:${ground}"><div id="seen" data-scg-ground="dark" style="display:flex;${style}"></div><div id="cover" style="display:flex;background:#000"></div></body>`); await b.run(bundle);
    const names = await b.run(`(() => { const { all } = kit, names = [];
      for (const g of Object.values(all).filter(g => g && g.kind === "sigil" && !g.sealed && ["void", "ember", "bloom"].includes(g.field))) { const full = { ...g, figure: g.figure.filter(s => !("opacity" in s[1])) }, o = { size: 48, aura: false, motion: "off" };
        seen.insertAdjacentHTML("beforeend", all.toSvg(full, { ...o, uid: "a" + names.length })); cover.insertAdjacentHTML("beforeend", all.toSvg(full, { ...o, color: "#fff", uid: "b" + names.length })); names.push(g.name); } return names; })()`);
    const png = (await b.shot({ x: 0, y: 0, width: 48 * names.length, height: 96 })).toString("base64");
    const lows = await b.run(`(async () => { const i = new Image(); i.src = "data:image/png;base64,${png}"; await i.decode();
      const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data;
      const lin = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }, lum = ([r, g, b]) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
      const ratio = (a, c) => { const [p, q] = [lum(a), lum(c)].sort((m, n) => n - m); return (p + .05) / (q + .05); }, back = [d[0], d[1], d[2]], lows = [];
      for (let n = 0; n < ${names.length}; n++) { let low = Infinity, count = 0;
        for (let y = 0; y < 48; y++) for (let px = n * 48; px < n * 48 + 48; px++) { const k = (y * c.width + px) * 4, a = d[k + 48 * c.width * 4] / 255; if (a < .75) continue; count++;
          low = Math.min(low, ratio([0, 1, 2].map(m => Math.min(255, Math.max(0, (d[k + m] - (1 - a) * back[m]) / a))), back)); }
        lows.push(count > 20 ? low : NaN); } return lows; })()`);
    return Object.fromEntries(names.map((name, n) => [name, lows[n]]));
  };
  const show = (row) => Object.entries(row).map(([name, low]) => `${name} ${f(low).trim()}`).join(", ");
  const builtIn = await route(DARK, ""), short = await route(LIGHTER, ""), set = await route(LIGHTER, own.join(";"));
  console.log(`\nthrough the page's CSS, 48 px, lowest of full-strength strokes\n  on ${DARK}, built-in colours:           ${show(builtIn)}\n  on ${LIGHTER}, built-in colours:           ${show(short)}   (outside the promise)\n  on ${LIGHTER}, the README's three colours: ${show(set)}`);
  for (const [name, low] of Object.entries(builtIn)) assert.ok(low >= FLOOR, `${name} through CSS on ${DARK}: ${low}`);
  for (const [name, low] of Object.entries(set)) assert.ok(low >= FLOOR, `${name} with ${own.join(";")} on ${LIGHTER}: ${low}`);
  console.log(`ok  through the page's CSS the floor holds on ${DARK}, and on ${LIGHTER} once the page sets ${own.join("; ")}`);
} finally { await b.close(); }
