// The last build step, after tsc: points the type files at the built modules, then lists a sha256 for every file in dist except the manifest itself.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { order, sha } from "./validate.mjs";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
// tsc leaves "./x.ts" in the type files, which TypeScript before 5.0 refuses and which names files that are not shipped.
for (const name of readdirSync(dist).filter((f) => f.endsWith(".d.ts"))) {
  const text = readFileSync(dist + name, "utf8"), fixed = text.replace(/(from\s+"\.\/[\w.-]+)\.ts"/g, '$1.js"');
  if (fixed !== text) writeFileSync(dist + name, fixed);
}
const manifest = JSON.parse(readFileSync(`${dist}manifest.json`, "utf8"));
const paths = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => `${f.parentPath}/${f.name}`.replace(/\\/g, "/").slice(dist.replace(/\\/g, "/").length).replace(/^\//, ""))
  .filter((p) => p !== "manifest.json").sort(order);
manifest.files = Object.fromEntries(paths.map((p) => [p, sha(readFileSync(dist + p))]));
writeFileSync(`${dist}manifest.json`, JSON.stringify(manifest, null, 2) + "\n");
console.log(`${paths.length} hashes in the manifest`);
