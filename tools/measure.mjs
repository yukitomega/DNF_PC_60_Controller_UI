/* Development helper: print layout overflow metrics for each page at 1440×900.
 * Usage:
 *   node tools/measure.mjs [--browser <path>] [--target-marker <text>] [--port <n>]
 */
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BROWSER_PATH, DEBUG_PORT, TARGET_MARKER } from "./runtime-config.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const edgePath = BROWSER_PATH;
const port = DEBUG_PORT || 9335;
const url = pathToFileURL(join(root, "index.html")).href + "?shot=1";
const profile = mkdtempSync(join(tmpdir(), "dnf-measure-"));
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const edge = spawn(edgePath, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1440,900", "--force-device-scale-factor=1", url
], { stdio: "ignore", windowsHide: true });

async function getWs() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((item) => item.type === "page" && item.url.includes(TARGET_MARKER)) || list.find((item) => item.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(150);
  }
  throw new Error("No page target");
}

const ws = new WebSocket(await getWs());
await new Promise((resolvePromise, rejectPromise) => { ws.onopen = resolvePromise; ws.onerror = rejectPromise; });
let id = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
  }
};
const send = (method, params = {}) => new Promise((resolvePromise, rejectPromise) => {
  const my = ++id; pending.set(my, { resolve: resolvePromise, reject: rejectPromise });
  ws.send(JSON.stringify({ id: my, method, params }));
});
const evaluate = async (expression) => {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + " " + (res.exceptionDetails.exception?.description || ""));
  return res.result.value;
};
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url });
for (let i = 0; i < 80; i += 1) {
  if (await evaluate("!!window.__DNF_PROTOTYPE__")) break;
  await sleep(150);
}
await sleep(300);

const probe = `(() => {
  const sels = ['.app-shell', '.topbar', '.global-right', '.core-settings-btn', '.btn-guide', '.workspace', '.content', '.page', '.page-head', '.mapping-grid', '.layer-card', '.stage-card', '.actions-card', '.preview-bar', '.status-bar', '.action-scroll', '.layer-list-scroll', '.controller-stage', '.wheel-top-grid', '.wheel-entry-card', '.wheel-reset-card', '.wheel-stage-card', '.wheel-library-card', '.wheel-entry-list', '.wheel-center-wrap', '.wheel-host', '.wheel-library-card .action-scroll', '.wheel-search-tools', '.stick-card', '.wheel-stage', '.scene-grid', '.scene-grid-v14', '.scene-grid-v15', '.scene-rules-card', '.scene-body', '.overlay-card', '.overlay-body-v14', '.overlay-option-grid', '.overlay-option-grid .param-toggle', '.overlay-preview-head', '.overlay-preview-wrap', '.overlay-preview', '.gop-frame', '.gop-main', '.gop-pad', '.gop-col.left', '.gop-center', '.gop-col.right', '.gop-mini-copy', '.gop-footer', '.overlay-v14-foot', '.scene-wheel-hud', '.quick-menu-card', '.quick-menu-body', '.quick-master', '.quick-options', '.quick-chat', '.quick-phrases', '.quick-phrase-field', '.quick-fn-list', '.quick-fn-row', '.overlay-tool-controls-v17', '.overlay-sliders', '.overlay-slider-row', '.position-control', '.overlay-display-panel .param-stepper', '.overlay-tool-controls-v17 .tool-save-btn', '.vibration-layout', '.vibration-hero', '.hero-body-v15', '.hero-tools-grid', '.overlay-tool-panel', '.stick-tool-panel', '.scene-advanced-controls-v15', '.advanced-mode-card', '.advanced-mode-body', '.adv-code-strip', '.rapidfire-layout', '.rapidfire-main', '.rapidfire-side', '.rapidfire-control-card', '.rapidfire-pool-card', '.rapidfire-frequency-card', '.rapidfire-maint-card'];
  const out = {};
  for (const sel of sels) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    out[sel] = {
      top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height),
      clientH: el.clientHeight, scrollH: el.scrollHeight,
      overflowY: cs.overflowY, scrollTop: el.scrollTop,
      overflow: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
    };
  }
  return {
    viewport: [innerWidth, innerHeight],
    doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    docClient: [document.documentElement.clientWidth, document.documentElement.clientHeight],
    body: [document.body.scrollWidth, document.body.scrollHeight],
    bodyRect: (() => { const r = document.body.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.height)]; })(),
    bodyOverflow: getComputedStyle(document.body).overflow,
    page: document.querySelector('.page')?.dataset.page,
    nodes: out
  };
})()`;

for (const page of ["mapping", "wheel", "scene", "vibration", "rapidfire"]) {
  await evaluate(`(() => { document.querySelector('[data-page="${page}"]').click(); return true; })()`);
  await sleep(250);
  const metrics = await evaluate(probe);
  console.log("\n=== " + page + " ===");
  console.log(JSON.stringify({ viewport: metrics.viewport, doc: metrics.doc, docClient: metrics.docClient, body: metrics.body, bodyRect: metrics.bodyRect, bodyOverflow: metrics.bodyOverflow }));
  for (const [sel, m] of Object.entries(metrics.nodes)) {
  const sceneSels = [".overlay-card", ".overlay-body-v14", ".overlay-option-grid", ".overlay-option-grid .param-toggle", ".overlay-preview-head", ".overlay-preview-wrap", ".overlay-preview", ".gop-frame", ".gop-pad", ".gop-col.left", ".gop-center", ".gop-col.right", ".gop-mini-copy", ".gop-footer", ".quick-menu-card", ".quick-master", ".quick-options", ".quick-chat", ".quick-fn-list", ".quick-fn-row", ".overlay-tool-controls-v17", ".overlay-sliders", ".overlay-slider-row", ".position-control", ".overlay-display-panel .param-stepper", ".overlay-tool-controls-v17 .tool-save-btn", ".gop-main"];
    if (m.overflow || [".app-shell", ".page", ".mapping-grid", ".preview-bar", ".status-bar", ".stick-card", ".events-card"].includes(sel) || (page === "scene" && sceneSels.includes(sel))) {
      console.log(sel, JSON.stringify(m));
    }
  }
}
try { await send("Browser.close"); } catch {}
ws.close();
try { edge.kill(); } catch {}
