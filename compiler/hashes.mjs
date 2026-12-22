// The last build step, after tsc: lists a sha256 for every file in dist except the manifest itself.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { order, sha } from "./validate.mjs";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const manifest = JSON.parse(readFileSync(`${dist}manifest.json`, "utf8"));
const paths = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => `${f.parentPath}/${f.name}`.replace(/\\/g, "/").slice(dist.replace(/\\/g, "/").length).replace(/^\//, ""))
  .filter((p) => p !== "manifest.json").sort(order);
manifest.files = Object.fromEntries(paths.map((p) => [p, sha(readFileSync(dist + p))]));
writeFileSync(`${dist}manifest.json`, JSON.stringify(manifest, null, 2) + "\n");
console.log(`${paths.length} hashes in the manifest`);
