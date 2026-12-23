// Packs the package the way a release does and checks what is inside. Give a folder to keep the tarball there.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const keep = process.argv[2] && resolve(process.argv[2]);
const dir = keep ?? mkdtempSync(join(tmpdir(), "glyphs-pack-"));
try {
  const [made] = JSON.parse(execSync(`npm pack --json --pack-destination "${dir}"`, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).replace(/^[^[]*/, ""));
  const files = new Set(made.files.map((f) => f.path));
  const pkg = JSON.parse(execSync("npm pkg get name version exports main types typesVersions", { cwd: root, encoding: "utf8" }));
  const promised = Object.values(pkg.exports).flatMap((e) => (typeof e === "string" ? [e] : Object.values(e))).filter((p) => !p.includes("*")).map((p) => p.replace("./", ""));
  // For tools that do not read "exports".
  const old = [pkg.main, pkg.types, ...Object.values(pkg.typesVersions["*"]).flat()].map((p) => p.replace("./", ""));
  assert.ok(old.length >= 4 && old.every((p) => files.has(p)), `main, types or typesVersions point at a missing file: ${old}`);
  for (const path of [...promised, "LICENSE", "NOTICE", "README.md", "package.json", "dist/tree.js", "dist/tree.d.ts", "dist/types.d.ts", "dist/glyphs/marks.js", "dist/svg/sigil-kannaka.svg", "dist/svg/sigil-kannaka.dark.svg", "dist/preview.html", "spec/SPEC.md", "spec/glyph.schema.json",
    "docs/RELEASE.md", "docs/BROWSERS.md", "examples/plain.html", "source/sigils/kannaka.json", "source/glyphs/state.running.json", "dist/motion.css.d.ts", "dist/svg/sigil-web3.dark.svg", "dist/svg/sigil-development--running.small.svg"]) assert.ok(files.has(path), `the tarball lacks ${path}`);
  for (const path of files) assert.ok(!/^(src|tests|compiler|node_modules)\//.test(path) && !path.includes(".env"), `the tarball should not hold ${path}`);
  // The README must not link to a file that is not shipped.
  for (const [, link] of readFileSync(join(root, "README.md"), "utf8").matchAll(/\]\((?!https?:)([^)#]+)\)/g)) assert.ok(files.has(link), `README links to ${link}, which is not in the tarball`);
  for (const path of files) if (path.startsWith("dist/") && path.endsWith(".js")) assert.ok(files.has(path.replace(/\.js$/, ".d.ts")), `no types beside ${path}`);
  assert.equal(made.filename, `spacechild.love-glyphs-${pkg.version}.tgz`);
  console.log(`ok  ${made.filename}: ${files.size} files, ${made.size} bytes packed, ${made.unpackedSize} unpacked${keep ? `, kept in ${dir}` : ""}`);
} finally { if (!keep) rmSync(dir, { recursive: true, force: true }); }
