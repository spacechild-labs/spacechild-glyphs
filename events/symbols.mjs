import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { canonical, readStream, toSymbol } from "./format.mjs";

/**
 * A stream in its one-field form: each line keeps the symbol as `event`, with the time and the two ids.
 * This is not the record: progress, agent, attempt, queue and reason are gone.
 * `by: "workflow"` puts each workflow's events together, in order of each workflow's first event.
 */
export function symbolLines(text, { by = "time" } = {}) {
  if (by !== "time" && by !== "workflow") throw new Error(`Order is time or workflow, not ${by}`);
  const rows = readStream(text).map((r) => ({ event: toSymbol(r), session: r.session, t: r.t, workflow: r.workflow }));
  if (by === "workflow") {
    const groups = new Map();
    for (const row of rows) groups.set(row.workflow, [...(groups.get(row.workflow) ?? []), row]);
    return [...groups.values()].flat().map((row) => `${canonical(row)}\n`).join("");
  }
  return rows.map((row) => `${canonical(row)}\n`).join("");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, to, ...rest] = process.argv.slice(2);
  if (!from || !to) throw new Error("Use: node events/symbols.mjs IN.jsonl OUT.jsonl [--by workflow]");
  const text = symbolLines(readFileSync(from, "utf8"), { by: rest[0] === "--by" ? rest[1] : "time" });
  writeFileSync(to, text);
  console.log(`${text.split("\n").length - 1} lines, ${Buffer.byteLength(text)} bytes`);
}
