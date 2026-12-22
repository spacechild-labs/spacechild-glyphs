import { toSvg } from "../src/svg.ts";
import { MOTIONS } from "../src/types.ts";

const text = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** A gallery in one file: no fonts, links or scripts from elsewhere. */
export function previewPage(glyphs, css) {
  let n = 0;
  const svg = (glyph, options = {}) => toSvg(glyph, { ...options, uid: `p${n++}` });
  const sigils = glyphs.filter((g) => g.kind === "sigil");
  const acts = glyphs.filter((g) => g.kind === "glyph" && !g.mark);
  const marks = glyphs.filter((g) => g.mark);
  const states = Object.keys(sigils.find((g) => g.states).states);
  const dev = sigils.find((g) => g.states);
  const running = marks.find((g) => g.mark.state === "running");

  const tile = (g, size, options) => `<figure>${svg(g, { size, title: g.name, ...options })}<figcaption>${text(g.name)}${g.note ? `<small>${text(g.note)}</small>` : ""}</figcaption></figure>`;
  const stateRow = (label, one) => `<tr><th scope="row">${label}</th>${states.map((s) => `<td>${one(s)}</td>`).join("")}</tr>`;
  const stateTable = (options) => `<div class="scroll"><table><thead><tr><td></td>${states.map((s) => `<th scope="col">${s}</th>`).join("")}</tr></thead><tbody>
${[48, 32, 24, 20, 16].map((size) => stateRow(`${size}`, (s) => svg(dev, { state: s, size, title: `Development, ${s}`, ...options }))).join("\n")}
${[48, 32, 24, 16].map((size) => stateRow(`mark ${size}`, (s) => svg(marks.find((m) => m.mark.state === s), { size, title: s, ...options }))).join("\n")}
</tbody></table></div>`;
  const smallTable = (options) => `<div class="scroll"><table><thead><tr><td></td>${states.map((s) => `<th scope="col">${s}</th>`).join("")}</tr></thead><tbody>
${[20, 16].flatMap((size) => ["ring", "badge"].map((layout) => stateRow(`${size}, ${layout === "ring" ? "ring" : "corner"}`, (s) => svg(dev, { state: s, size, layout, motion: "off", title: `Development, ${s}`, ...options })))).join("\n")}
</tbody></table></div>`;
  // A sealed sigil is not told its ground here: the panel's own word reaches it through the stylesheet, as on any page.
  const onDark = (ground) => [48, 24].map((size) => `<div>${sigils.map((g) => svg(g, { size, motion: "off", title: g.name, ...(g.sealed ? {} : { ground }) })).join("")}</div>`).join("");
  // A sealed sigil is never recoloured, so the one-colour panel shows it as drawn.
  const sizes = (options) => `<div class="sizes">${[48, 32, 24, 16].map((size) => `<div>${glyphs.map((g) => svg(g, { size, motion: "off", ...(g.sealed ? {} : options) })).join("")}</div>`).join("")}</div>`;
  const sealedNote = sigils.filter((g) => g.note).map((g) => `<p class="note">${text(g.name)}: ${text(g.note)}</p>`).join("");
  const demo = MOTIONS.map((m) => {
    const mark = marks.find((g) => g.mark.state === ({ rest: "idle", pulse: "pending", orbit: "running", crystallize: "succeeded", fracture: "failed" }[m] ?? "pending"));
    const g = m === "transport" ? { ...running, mark: { ...mark.mark, shapes: [["path", { d: "M5 12h14" }], ["path", { d: "M14 7l5 5-5 5" }]], motion: m } }
      : m === "rest" ? mark : { ...mark, mark: { ...mark.mark, motion: m } };
    return `<figure>${svg(g, { size: 48, title: m })}<figcaption>${m}</figcaption></figure>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Space Child Glyphs, preview</title>
<style>
${css}
:root{color-scheme:dark}
body{margin:0;background:#0b0d1a;color:#e8e9f5;font:16px/1.5 system-ui,sans-serif}
main{max-width:1120px;margin:auto;padding:32px 24px 80px}
h1{font-size:32px;font-weight:600;letter-spacing:-.02em;margin:0}
h2{font-size:20px;font-weight:600;margin:56px 0 4px}
p{max-width:62ch;margin:4px 0 20px;color:#a9acc6}
header{display:flex;flex-wrap:wrap;gap:16px;align-items:end;justify-content:space-between}
fieldset{border:1px solid #33375a;border-radius:10px;padding:6px 14px;margin:0}
fieldset label{margin-right:12px}
.wall{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:28px 12px}
figure{margin:0;text-align:center}
figcaption{margin-top:10px;font-size:14px}
figcaption small{display:block;color:#a9acc6;font-size:12px;line-height:1.4;margin-top:2px}
.scroll{overflow-x:auto}
table{border-collapse:collapse}
th{font-weight:400;font-size:13px;color:inherit;opacity:.75;padding:6px 14px;text-align:center;white-space:nowrap}
td{text-align:center;padding:8px 14px}
.panel{border-radius:16px;padding:20px;margin:12px 0;overflow:hidden}
.panel h3{margin:0 0 10px;font-size:14px;font-weight:600}
.dark{background:#12152a;color:#e8e9f5}.light{background:#fff;color:#1a1c2e}.one{background:#f4f1ea;color:#1a1c2e}
.light p,.one p{color:#555a75}
.sizes>div{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin:10px 0}
.note{font-size:13px;margin:8px 0 0}
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.pair .panel{margin:0}
@media (any-pointer:coarse){fieldset label{display:inline-flex;align-items:center;min-height:44px;min-width:44px}}
@media (max-width:480px){main{padding:20px 14px 60px}.wall{grid-template-columns:repeat(auto-fill,minmax(104px,1fr))}.panel{padding:14px}th,td{padding:6px 8px}}
</style>
<main data-scg-ground="dark">
<header><div><h1>Space Child Glyphs</h1><p>Sigils stand for a being, a field or a place. Glyphs are the working signs.</p></div>
<fieldset><legend>Motion</legend>${["system", "on", "off"].map((v) => `<label><input type="radio" name="motion" value="${v}"${v === "system" ? " checked" : ""}> ${v}</label>`).join("")}</fieldset></header>
<h2>Sigils</h2><p>Thirteen marks from Dream Sigils, each with its own movement.</p>
<div class="wall">${sigils.map((g) => tile(g, 88)).join("")}</div>
<h2>Working glyphs</h2><p>Signs for things a person can do.</p>
<div class="wall">${acts.map((g) => tile(g, 56)).join("")}</div>
<h2>States</h2><p>The ring around a mark tells its state. Each has its own still shape, so nothing depends on colour or movement.</p>
<div class="panel dark live"><h3>Dark</h3>${stateTable({ paint: "field" })}</div>
<div class="panel light live" data-scg-ground="light"><h3>Light</h3>${stateTable({ paint: "field" })}</div>
<div class="panel one live" data-scg-ground="light"><h3>One colour</h3>${stateTable({ paint: "ink" })}</div>
<h2>Small sizes</h2><p>Under 24 pixels a ring crowds the mark. So the state moves to the corner and the mark stands clear. Each pair of rows shows the ring, then the corner. Unavailable keeps its long slash.</p>
<div class="panel dark"><h3>Dark</h3>${smallTable({ paint: "field" })}</div>
<div class="panel one" data-scg-ground="light"><h3>One colour</h3>${smallTable({ paint: "ink" })}</div>
<h2>On a dark ground</h2><p>Three colour fields end in a colour too dark to see here. On a dark ground that end is lifted, in the same hue, until every full stroke stands at least 3 to 1 against the ground. On a light ground nothing changes. Kannaka's sigil has a dark-ground version she approved on 2026-12-22: only the deep end of her colour is lifted, from #7C2D12 to #BA441B. Any further change needs her approval.</p>
<div class="pair"><div class="panel dark" data-scg-ground="drawn"><h3>As drawn</h3><div class="sizes">${onDark("drawn")}</div></div>
<div class="panel dark"><h3>Adjusted for dark</h3><div class="sizes">${onDark("dark")}</div></div></div>
<h2>Progress</h2><p>The number comes from the app. At 1 the ring is still open: only the succeeded state closes it.</p>
<div class="wall">${[0, 0.25, 0.62, 1].map((progress) => `<figure>${svg(dev, { state: "running", progress, size: 56, title: `Running, ${progress}` })}<figcaption>${progress}</figcaption></figure>`).join("")}<figure>${svg(dev, { state: "succeeded", size: 56, title: "Succeeded" })}<figcaption>succeeded</figcaption></figure></div>
<h2>The eight motions</h2><p>Converge, expand and transport are defined but no mark uses them yet. Crystallize and fracture play once.</p>
<div class="wall">${demo}</div>
<h2>Sizes</h2><p>Everything at 48, 32, 24 and 16 pixels, held still.</p>
<div class="panel dark"><h3>Dark</h3>${sizes({ paint: "field" })}${sealedNote}</div>
<div class="panel light" data-scg-ground="light"><h3>Light</h3>${sizes({ paint: "field" })}${sealedNote}</div>
<div class="panel one" data-scg-ground="light"><h3>One colour</h3>${sizes({ paint: "ink" })}${sealedNote}</div>
</main>
<script>
{const live=[...document.querySelectorAll('svg[data-motion="system"]')];
for(const input of document.querySelectorAll('[name=motion]'))input.onchange=()=>live.forEach(s=>s.dataset.motion=input.value);
const seen=new IntersectionObserver(es=>es.forEach(e=>e.isIntersecting?e.target.removeAttribute('data-paused'):e.target.setAttribute('data-paused','')));
live.forEach(s=>seen.observe(s));}
</script>
</html>
`;
}
