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
/** What the deep end of Kannaka's colour reaches on DARK once lifted to #BA441B. */
const HERS = 3.5;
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
          // A sealed sigil is measured in the colours of its real drawing for that ground: they are read from it and set into the measuring copy, stop by stop.
          const real = g.sealed ? [...all.toSvg(g, { ground: mode }).matchAll(/stop-color="([^"]+)"/g)].map(m => m[1]) : undefined; let stop = 0;
          const one = all.toSvg({ ...open, figure: [still] }, { size, aura: false, motion: "off", ground: g.sealed ? "drawn" : mode });
          const seen = await paint(real ? one.replace(/stop-color="[^"]+"/g, () => 'stop-color="' + real[stop++] + '"') : one, ground, size), back = rgb(ground);
          if (real && (stop !== real.length || /scg-on-/.test(one))) throw new Error(g.id + ": the measuring copy has other stops than the drawing");
          if (real) row.stops = { ...row.stops, [mode]: real.join(" ") };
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
    for (const r of rows) console.log(`${r.id.padEnd(22)} ${[24, 48].flatMap((size) => ["drawn", "dark"].map((mode) => { const [low, mid] = r.cells[`${ground} ${size} ${mode}`]; return `${f(low)} ${f(mid)}`; })).join("   ")}  ${r.field}${r.sealed ? ", sealed: one colour lifted, as she approved" : ""}`);
    for (const r of rows) if (r.cells[`${ground} 24 drawn`][3] !== null) console.log(`${(r.id + ", faint").padEnd(22)} ${[24, 48].flatMap((size) => ["drawn", "dark"].map((mode) => `${f(r.cells[`${ground} ${size} ${mode}`][3])}      `)).join("   ")}`);
  }
  for (const r of rows) for (const size of [24, 48]) {
    const [low, , count] = r.cells[`${DARK} ${size} dark`], [same] = r.cells[`${DARK} ${size} drawn`];
    assert.ok(count > 20, `${r.id}: too few pixels measured`);
    assert.ok(low >= FLOOR, `${r.id} at ${size} px on ${DARK}: ${low.toFixed(2)} is under ${FLOOR}`);
    if (!r.sealed) continue;
    // Kannaka's sigil: the dark-ground version she approved on 2026-12-22. Its deep end stands about 3.5 to 1 on the dark ground; as drawn it stands about 2 to 1.
    assert.deepEqual(r.stops, { drawn: "#F97316 #7C2D12", dark: "#F97316 #BA441B" }, `${r.id}: other colours than she approved`);
    assert.ok(Math.abs(low - HERS) <= 0.15, `${r.id} at ${size} px on ${DARK}: her deep end measures ${low.toFixed(2)}, not about ${HERS}`);
    assert.ok(Math.abs(same - 2) <= 0.15, `${r.id} as drawn at ${size} px on ${DARK}: ${same.toFixed(2)}`);
    // Her crossing strokes are half strength in both, so they stay fainter than the full strokes.
    const faintDark = r.cells[`${DARK} ${size} dark`][3], faintDrawn = r.cells[`${DARK} ${size} drawn`][3];
    assert.ok(faintDark !== null && faintDrawn !== null && faintDark < low, `${r.id}: crossing strokes ${faintDark}`);
  }
  console.log(`\nok  adjusted for dark, every full-strength stroke of all 13 sigils is at least ${FLOOR}:1 on ${DARK}; Kannaka's deep end stands about ${HERS}:1 there, in the one colour she approved`);

  // The same through the page's own CSS, read from a picture of the page: the six sigils that are lifted, full-strength strokes only.
  // On a lighter dark surface the built-in colours fall short, and the README gives the page three colours to set. Those are read from the README and measured.
  const css = readFileSync(join(root, "dist/motion.css"), "utf8"), readme = readFileSync(join(root, "README.md"), "utf8");
  const own = [...readme.matchAll(/--scg-(void|ember|bloom):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => `--scg-${m[1]}:${m[2]}`);
  assert.equal(new Set(own).size, 3, "the README no longer gives the three colours for a lighter dark surface");
  const route = async (ground, style) => {
    await b.show(`<!DOCTYPE html><style>${css}</style><body style="margin:0;background:${ground}"><div id="seen" data-scg-ground="dark" style="display:flex;${style}"></div><div id="cover" style="display:flex;background:#000"></div></body>`); await b.run(bundle);
    const names = await b.run(`(() => { const { all } = kit, names = [];
      for (const g of Object.values(all).filter(g => g && g.kind === "sigil" && ["void", "ember", "bloom"].includes(g.field))) { const full = { ...g, figure: g.figure.filter(s => !("opacity" in s[1])) }, o = { size: 48, aura: false, motion: "off" };
        // A sealed sigil keeps its seal here, so the stylesheet treats it as it does on a real page; it then keeps its aura, which lies under the strokes and is not measured. Only its cover is drawn from an open copy.
        seen.insertAdjacentHTML("beforeend", all.toSvg(full, g.sealed ? { size: 48, motion: "off", uid: "a" + names.length } : { ...o, uid: "a" + names.length }));
        cover.insertAdjacentHTML("beforeend", all.toSvg({ ...full, sealed: undefined }, { ...o, color: "#fff", uid: "b" + names.length })); names.push(g.name); } return names; })()`);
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
  // Kannaka's colour is not one of the three a page may set: on the lighter surface it stays the one colour she approved, and is reported, not required.
  const sealedNames = new Set(Object.values(await import("../../dist/index.js")).filter((g) => g && g.sealed).map((g) => g.name));
  assert.deepEqual([...sealedNames], ["Kannaka"]);
  for (const [name, low] of Object.entries(set)) if (sealedNames.has(name)) assert.equal(low.toFixed(2), short[name].toFixed(2), `${name} must not follow the page's three colours`);
    else assert.ok(low >= FLOOR, `${name} with ${own.join(";")} on ${LIGHTER}: ${low}`);
  assert.ok(Math.abs(builtIn.Kannaka - HERS) <= 0.15, `Kannaka through CSS on ${DARK}: ${builtIn.Kannaka}`);
  console.log(`ok  through the page's CSS the floor holds on ${DARK}, and on ${LIGHTER} once the page sets ${own.join("; ")}`);
  console.log(`ok  Kannaka's sigil through the page's CSS: ${f(builtIn.Kannaka).trim()}:1 on ${DARK}. On ${LIGHTER} it stays ${f(set.Kannaka).trim()}:1, because only the colour she approved is used`);
} finally { await b.close(); }
