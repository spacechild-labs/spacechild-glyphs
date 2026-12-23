import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { toSvg } from "../src/svg.ts";
import { ON_DARK, SEALED_ON_DARK } from "../src/tree.ts";
import { STATES } from "../src/types.ts";
import { previewPage } from "./preview.mjs";
import { canonical, checkSvg, order, readRecord, sha } from "./validate.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const lf = (text) => text.replace(/\r\n/g, "\n");

const slugOf = (id) => id.split(".").slice(2).join("-");
const camel = (slug) => slug.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const exportName = (r) => camel(slugOf(r.id)) + (r.kind === "sigil" ? "Sigil" : "Glyph");
const fileName = (r) => (r.kind === "sigil" ? "sigil-" : "glyph-") + slugOf(r.id);

const CSS = {
  d: (v) => `d:path("${v}")`, cx: (v) => `cx:${v}px`, cy: (v) => `cy:${v}px`, r: (v) => `r:${v}px`,
  opacity: (v) => `opacity:${v}`, dash: (v) => `stroke-dasharray:${v.join(" ")}`,
  dashOffset: (v) => `stroke-dashoffset:${v}`, shift: ([x, y]) => `transform:translate(${x}px,${y}px)`,
};

function compileShapes(list, prefix, css) {
  return list.map((s, i) => {
    const { shape, solid, dash, move, ...attrs } = s;
    if (solid) attrs.fill = "solid";
    if (dash) attrs.strokeDasharray = dash.join(" ");
    if (move) {
      const name = `scg-${prefix}-${i}`;
      attrs.className = name;
      const last = move.values.length - 1;
      const frames = move.values.map((v, n) => `${n === 0 ? "0%" : n === last ? "to" : `${+(100 * n / last).toFixed(3)}%`}{${CSS[move.property](v)}}`);
      css.push(`.${name}{animation:${name} ${move.seconds}s linear infinite}`, `@keyframes ${name}{${frames.join("")}}`);
    }
    return [shape, attrs];
  });
}

export function readSources(dir = join(ROOT, "source")) {
  const records = ["sigils", "glyphs"].flatMap((folder) => readdirSync(join(dir, folder)).filter((f) => f.endsWith(".json"))
    .map((f) => readRecord(readFileSync(join(dir, folder, f), "utf8"), `${folder}/${f}`)));
  const byId = new Map();
  for (const r of records) {
    if (byId.has(r.id)) throw new Error(`Two records share ${r.id}`);
    byId.set(r.id, r);
  }
  return [...byId.values()];
}

/** Records in, a map of file name to text out. Touches no files. */
export function compile(input, { version, css: baseCss, license }) {
  const records = [...input].sort((a, b) => order(a.id, b.id));
  const css = [], files = new Map(), marks = {}, glyphs = [];
  const put = (path, text) => {
    if (files.has(path)) throw new Error(`Two records would write ${path}`);
    files.set(path, text);
  };
  for (const r of records) if (r.state) {
    marks[r.state] = { state: r.state, motion: r.motion, shapes: compileShapes(r.mark, "", css), ...(r.small && { small: compileShapes(r.small, "", css) }), ...(r.dim && { dim: true }) };
  }
  for (const r of records) for (const s of r.states ?? []) if (!marks[s]) throw new Error(`${r.id}: no still mark for "${s}"`);

  const head = "// Made by compiler/build.mjs. Change the record in source/, not this file.\n";
  put("glyphs/marks.js", head + STATES.filter((s) => marks[s]).map((s) => `export const ${s} = ${JSON.stringify(marks[s])};\n`).join(""));
  put("glyphs/marks.d.ts", `import type { StateMark } from "../types.js";\n` + STATES.filter((s) => marks[s]).map((s) => `export declare const ${s}: StateMark;\n`).join(""));

  const entries = [];
  for (const r of records) {
    const states = STATES.filter((s) => r.states?.includes(s));
    const data = {
      id: r.id, kind: r.kind, name: r.name, means: r.means, field: r.field, span: r.fieldSpan,
      ...(r.aura && { aura: true }), ...(r.turnSeconds && { turn: true }),
      figure: compileShapes(r.figure, fileName(r), css),
      ...(r.stateFigure && { stateFigure: compileShapes(r.stateFigure, "", css) }),
      ...(r.sealed && { sealed: true }), ...(r.note && { note: r.note }),
    };
    const name = exportName(r), file = fileName(r);
    const used = r.state ? [r.state] : states;
    let body = JSON.stringify(data);
    if (used.length) body = `${body.slice(0, -1)},${r.state ? `"mark":${r.state}` : `"states":{${used.join(",")}}`}}`;
    put(`glyphs/${file}.js`, `${head}${used.length ? `import { ${used.join(", ")} } from "./marks.js";\n` : ""}export const ${name} = ${body};\n`);
    put(`glyphs/${file}.d.ts`, `import type { GlyphData } from "../types.js";\n/** ${r.means}. ${r.note ?? ""}`.trimEnd() + ` */\nexport declare const ${name}: GlyphData;\n`);

    const glyph = { ...data, ...(r.state && { mark: marks[r.state] }), ...(states.length && { states: Object.fromEntries(states.map((s) => [s, marks[s]])) }) };
    glyphs.push(glyph);
    const svgs = {}, small = {}, onDark = {};
    const write = (list, key, own, kind, options) => {
      // An id cannot make "--" or a dot, so a state, small or dark file never takes another mark's name.
      const path = `svg/${own}${kind && `.${kind}`}.svg`;
      const svg = checkSvg(toSvg(glyph, { ...options, uid: `scg-${own}${kind && `-${kind}`}` }), path) + "\n";
      put(path, svg);
      list[key] = { file: path, sha256: sha(svg) };
    };
    for (const state of [undefined, ...states]) {
      const own = `${file}${state ? `--${state}` : ""}`, key = state ?? "still", options = { ...(state && { state }) };
      write(svgs, key, own, "", options);
      if (state) write(small, key, own, "small", { ...options, size: 16 });
      // A sealed sigil has a dark file only if its owner approved one.
      if (r.kind === "sigil" && (r.sealed ? Object.hasOwn(SEALED_ON_DARK, r.id) : ON_DARK[r.field])) write(onDark, key, own, "dark", { ...options, ground: "dark" });
    }
    entries.push({
      id: r.id, kind: r.kind, ...(r.category && { category: r.category }), name: r.name, means: r.means, revision: r.revision,
      export: name, module: `glyphs/${file}.js`, recordSha256: sha(canonical(r)), moduleSha256: sha(files.get(`glyphs/${file}.js`)),
      svg: svgs, ...(states.length && { svgSmall: small }), ...(Object.keys(onDark).length && { svgOnDark: onDark }), ...(r.state && { motion: r.motion }), ...(states.length && { states: Object.fromEntries(states.map((s) => [s, marks[s].motion])) }),
      ...(r.sealed && { sealed: true }), ...(r.note && { note: r.note }), provenance: r.provenance,
    });
  }

  // A sealed sigil's colour has a name of its own, after the sigil, so that a change to a field's colours never reaches it.
  const sealedOnDark = Object.entries(SEALED_ON_DARK).map(([id, pair]) => [id, slugOf(id), pair]);
  for (const [id, slug] of sealedOnDark) if (Object.hasOwn(ON_DARK, slug)) throw new Error(`${id}: its colour would share a name with the ${slug} field`);
  const vars = (pick) => [...Object.entries(ON_DARK), ...sealedOnDark.map(([, slug, pair]) => [slug, pair])].map(([name, pair]) => `--scg-${name}:${pick(pair)}`).join(";");
  const lifted = vars(([, to]) => to), asDrawn = vars(([from]) => from);
  const ground = [
    ...Object.entries(ON_DARK).map(([field, [drawn]]) => `.scg-on-${field}{stop-color:var(--scg-${field},${drawn})}`),
    // Her drawing carries no class for this, so it is found by its name and the one colour. A drawing with the dark colour written in does not match and keeps it.
    ...sealedOnDark.map(([id, slug, [drawn]]) => `.scg[data-glyph="${id}"] stop[stop-color="${drawn}"]{stop-color:var(--scg-${slug},${drawn})}`),
    // :host is for a stylesheet loaded only inside a shadow root. It has its own rules, so a browser without it keeps the others.
    `@supports (color:light-dark(#000,#fff)){:root,:host{${vars(([drawn, lifted]) => `light-dark(${drawn},${lifted})`)}}}`,
    `[data-scg-ground=dark]{${lifted}}`, `:host([data-scg-ground=dark]){${lifted}}`,
    `[data-scg-ground=light],[data-scg-ground=drawn]{${asDrawn}}`, `:host([data-scg-ground=light]),:host([data-scg-ground=drawn]){${asDrawn}}`,
    // Paper is white.
    `@media print{:root,[data-scg-ground]{${asDrawn}}:host,:host([data-scg-ground]){${asDrawn}}}`,
  ];
  const motionCss = lf(baseCss).replace("/* own */", () => css.join("\n")).replace("/* ground */", () => ground.join("\n"));
  put("motion.css", motionCss);
  // So a strict TypeScript project can import the stylesheet for its effect.
  put("motion.css.d.ts", "export {};\n");
  put("index.js", `${head}export * from "./svg.js";\nexport { MOTIONS, STATES } from "./types.js";\n${records.map((r) => `export { ${exportName(r)} } from "./glyphs/${fileName(r)}.js";\n`).join("")}`);
  put("index.d.ts", `export * from "./svg.js";\nexport * from "./types.js";\n${records.map((r) => `export { ${exportName(r)} } from "./glyphs/${fileName(r)}.js";\n`).join("")}`);
  put("preview.html", previewPage(glyphs, motionCss));
  put("manifest.json", JSON.stringify({
    package: "@spacechild.love/glyphs", version, spec: "0.1", license: { file: "LICENSE", sha256: sha(lf(license)) },
    motionCss: { file: "motion.css", sha256: sha(motionCss) }, glyphs: entries,
  }, null, 2) + "\n");
  return files;
}

export function build(sourceDir) {
  const read = (p) => readFileSync(join(ROOT, p), "utf8");
  return compile(readSources(sourceDir), { version: JSON.parse(read("package.json")).version, css: read("compiler/motion.css"), license: read("LICENSE") });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = build(), out = join(ROOT, "dist");
  rmSync(out, { recursive: true, force: true });
  for (const [path, text] of files) {
    mkdirSync(join(out, path, ".."), { recursive: true });
    writeFileSync(join(out, path), text);
  }
  console.log(`${files.size} files, ${JSON.parse(files.get("manifest.json")).glyphs.length} marks`);
}
