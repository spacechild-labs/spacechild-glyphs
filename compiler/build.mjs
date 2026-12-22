import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { toSvg } from "../src/svg.ts";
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
    marks[r.state] = { state: r.state, motion: r.motion, shapes: compileShapes(r.mark, "", css), ...(r.dim && { dim: true }) };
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
    const svgs = {};
    for (const state of [undefined, ...states]) {
      // An id cannot make "--", so a state file never takes another mark's name.
      const own = `${file}${state ? `--${state}` : ""}`, path = `svg/${own}.svg`;
      const svg = checkSvg(toSvg(glyph, { ...(state && { state }), uid: `scg-${own}` }), path) + "\n";
      put(path, svg);
      svgs[state ?? "still"] = { file: path, sha256: sha(svg) };
    }
    entries.push({
      id: r.id, kind: r.kind, ...(r.category && { category: r.category }), name: r.name, means: r.means, revision: r.revision,
      export: name, module: `glyphs/${file}.js`, recordSha256: sha(canonical(r)), moduleSha256: sha(files.get(`glyphs/${file}.js`)),
      svg: svgs, ...(r.state && { motion: r.motion }), ...(states.length && { states: Object.fromEntries(states.map((s) => [s, marks[s].motion])) }),
      ...(r.sealed && { sealed: true }), ...(r.note && { note: r.note }), provenance: r.provenance,
    });
  }

  const motionCss = lf(baseCss).replace("/* own */", () => css.join("\n"));
  put("motion.css", motionCss);
  put("index.js", `${head}export * from "./svg.js";\nexport { MOTIONS, STATES } from "./types.js";\n${records.map((r) => `export { ${exportName(r)} } from "./glyphs/${fileName(r)}.js";\n`).join("")}`);
  put("index.d.ts", `export * from "./svg.js";\nexport * from "./types.js";\n${records.map((r) => `export { ${exportName(r)} } from "./glyphs/${fileName(r)}.js";\n`).join("")}`);
  put("preview.html", previewPage(glyphs, motionCss));
  put("manifest.json", JSON.stringify({
    package: "@spacechild/glyphs", version, spec: "0.1", license: { file: "LICENSE", sha256: sha(lf(license)) },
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
