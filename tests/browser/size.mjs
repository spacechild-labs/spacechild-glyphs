import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../..", import.meta.url));
const gz = (data) => gzipSync(data, { level: 9 }).length;
const bundle = async (contents) => gz((await build({ stdin: { contents, resolveDir: root }, bundle: true, minify: true, write: false, format: "esm", external: ["react"] })).outputFiles[0].contents);
const css = gz((await build({ entryPoints: [join(root, "dist/motion.css")], minify: true, write: false })).outputFiles[0].contents);
const count = JSON.parse(readFileSync(join(root, "dist/manifest.json"), "utf8")).glyphs.length;
const runtime = await bundle(`export * from "./dist/react.js"`);
const all = await bundle(`export * from "./dist/react.js"; export * from "./dist/index.js"`);
console.log({ marks: count, "react runtime": runtime, "runtime + one glyph": await bundle(`export * from "./dist/react.js"; export { runGlyph } from "./dist/index.js"`),
  "runtime + development, 9 states": await bundle(`export * from "./dist/react.js"; export { developmentSigil } from "./dist/index.js"`),
  "runtime + all": all, css, "all + css": all + css, "estimate for 30": Math.round(all + css + (30 - count) * (all - runtime) / count), target: 30 * 1024 });
