// A small driver for a Chromium browser over its debugging port. No dependency.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FOUND = [
  process.env.GLYPHS_BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge",
].find((p) => p && existsSync(p));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function openBrowser({ width = 1200, height = 900, args = [] } = {}) {
  if (!FOUND) throw new Error("No Chromium browser found. Set GLYPHS_BROWSER.");
  const profile = mkdtempSync(join(tmpdir(), "glyphs-browser-"));
  const child = spawn(FOUND, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    "--no-first-run", "--disable-extensions", "--disable-background-networking", ...args, "about:blank"], { stdio: "ignore" });
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    await wait(100);
    try { port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch { /* not up yet */ }
  }
  if (!port) { child.kill(); throw new Error("The browser did not start"); }
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page" && t.url === "about:blank");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let next = 0;
  const calls = new Map(), errors = [];
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const { done, fail } = calls.get(m.id); calls.delete(m.id); m.error ? fail(new Error(m.error.message)) : done(m.result); }
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
  };
  const send = (method, params = {}) => new Promise((done, fail) => { calls.set(++next, { done, fail }); socket.send(JSON.stringify({ id: next, method, params })); });
  await send("Page.enable"); await send("Runtime.enable");
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    send, run, errors,
    version: (await send("Browser.getVersion")).product,
    async show(html) {
      await send("Page.setDocumentContent", { frameId: (await send("Page.getFrameTree")).frameTree.frame.id, html });
      await run("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
    },
    async shot(clip, scale = 1) {
      const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, ...(clip && { clip: { ...clip, scale } }) });
      return Buffer.from(r.data, "base64");
    },
    async close() {
      socket.close();
      // The process we started may only be a launcher, so ask the browser itself for its id.
      const whole = new WebSocket((await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);
      const pid = await new Promise((done) => {
        whole.onopen = () => whole.send('{"id":1,"method":"SystemInfo.getProcessInfo"}');
        whole.onmessage = ({ data }) => done(JSON.parse(data).result?.processInfo?.find((p) => p.type === "browser")?.id ?? child.pid);
        whole.onerror = () => done(child.pid);
      });
      const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
      try { whole.send('{"id":2,"method":"Browser.close"}'); } catch { /* already gone */ }
      for (let i = 0; i < 100 && alive(); i++) await wait(100);
      if (alive()) process.kill(pid);
      for (let i = 0; i < 25; i++) try { rmSync(profile, { recursive: true, force: true }); break; } catch { await wait(300); }
    },
  };
}
