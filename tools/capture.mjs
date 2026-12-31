/* Rebuild the review screenshots with headless Edge/Chrome.
 * Usage:
 *   node tools/capture.mjs [--browser <path>] [--target-marker <text>]
 * Browser path can also be set with EDGE_PATH or BROWSER_PATH.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, existsSync, statSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BROWSER_PATH, TARGET_MARKER } from "./runtime-config.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const shotDir = join(root, "screenshots");
const indexUrl = pathToFileURL(join(root, "index.html")).href;
const edgePath = BROWSER_PATH;
const profilePrefix = TARGET_MARKER.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 36) || "dnf-shot";
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const SHOT_TIMEOUT_MS = 45000;

async function waitForEdge(child, timeoutMs, label) {
  let timer = null;
  const outcome = await Promise.race([
    new Promise((resolveExit) => {
      child.once("exit", () => resolveExit("exit"));
      child.once("error", () => resolveExit("error"));
    }),
    new Promise((resolveTimeout) => {
      timer = setTimeout(() => resolveTimeout("timeout"), timeoutMs);
    })
  ]);
  if (timer) clearTimeout(timer);
  if (outcome === "timeout") {
    console.warn(`[timeout] ${label}: Edge did not exit within ${timeoutMs}ms; terminating the temporary process`);
    try {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true, timeout: 10000 });
    } catch {}
    await sleep(300);
  }
  return outcome;
}

mkdirSync(shotDir, { recursive: true });

const shots = [
  { file: "01-mapping.png", query: "page=mapping&shot=1" },
  { file: "02-wheel.png", query: "page=wheel&shot=1" },
  { file: "03-scene.png", query: "page=scene&shot=1" },
  { file: "04-vibration.png", query: "page=vibration&shot=1" },
  { file: "05-mapping-l1.png", query: "page=mapping&layer=l1&key=south&shot=1" },
  { file: "06-xbox.png", query: "page=mapping&device=xbox&shot=1" },
  { file: "07-switch.png", query: "page=mapping&device=switch&shot=1" },
  { file: "08-wheel-preview.png", query: "page=wheel&wheelPreview=1&slot=2&dir=2&shot=1" },
  { file: "09-mapping-pending.png", query: "page=mapping&layer=town&key=south&pending=zSkill&shot=1" },
  { file: "10-mapping-callouts-off.png", query: "page=mapping&callouts=0&shot=1" },
  { file: "11-scheme-manager.png", query: "page=mapping&demo=scheme-manager&shot=1" },
  { file: "12-default-save-prompt.png", query: "page=mapping&demo=save-prompt&shot=1" },
  { file: "13-backup-code.png", query: "page=mapping&demo=backup&shot=1" },
  { file: "14-import-code.png", query: "page=mapping&demo=import&shot=1" },
  { file: "15-advanced-layers.png", query: "page=mapping&demo=advanced-layers&shot=1" },
  { file: "16-action-collection.png", query: "page=mapping&demo=action-collection&shot=1" },
  { file: "17-custom-scheme.png", query: "page=mapping&demo=custom-scheme&shot=1" },
  { file: "18-system-functions.png", query: "page=mapping&demo=system-functions&shot=1" },
  { file: "19-wheel-duplicate.png", query: "page=wheel&demo=wheel-duplicate&shot=1" },
  { file: "20-blank-wheel.png", query: "page=wheel&demo=blank-scheme-wheel&shot=1" },
  { file: "21-system-functions-new.png", query: "page=mapping&demo=system-functions-new&shot=1" },
  { file: "22-mapping-action-dots.png", query: "page=mapping&actionDots=1&shot=1" },
  { file: "23-wheel-dots-off.png", query: "page=wheel&wheelDots=0&shot=1" },
  { file: "24-extension-keys.png", query: "page=mapping&demo=extension-keys&shot=1" },
  { file: "25-extension-keys-f7-f12.png", query: "page=mapping&demo=extension-keys-bottom&shot=1" },
  { file: "26-clear-layer-confirm.png", query: "page=mapping&demo=clear-layer-confirm&shot=1" },
  { file: "27-advanced-mode-on.png", query: "page=vibration&demo=advanced-mode&shot=1" },
  { file: "28-code-preview-modal.png", query: "page=vibration&demo=code-preview&shot=1" },
  { file: "29-quick-menu-enabled.png", query: "page=scene&demo=quick-menu-enabled&shot=1" },
  { file: "30-auto-switch-off.png", query: "page=mapping&demo=auto-switch-off&shot=1" },
  { file: "31-scene-l1-title.png", query: "page=scene&layer=l1&reference=S&shot=1" },
  { file: "32-scene-overlay-100.png", query: "page=scene&demo=overlay-large&reference=S&shot=1" },
  { file: "33-scene-xbox.png", query: "page=scene&device=xbox&reference=S&shot=1" },
  { file: "34-first-run-prompt.png", query: "showIntro=1&shot=1" },
  { file: "35-guide-active.png", query: "guide=1&shot=1" },
  { file: "36-core-settings.png", query: "demo=core-settings&shot=1" },
  { file: "37-rapidfire.png", query: "page=rapidfire&shot=1" },
  { file: "38-rapidfire-active.png", query: "demo=rapidfire-enabled&shot=1" },
  { file: "40-guide-mapping-step.png", query: "page=mapping&guide=3&shot=1" },
  { file: "41-guide-wheel-step.png", query: "page=mapping&guide=4&shot=1" },
  { file: "42-guide-scene-step.png", query: "page=mapping&guide=5&shot=1" },
  { file: "43-guide-more-step.png", query: "page=mapping&guide=6&shot=1" },
  { file: "44-guide-save-step.png", query: "page=mapping&guide=7&shot=1" },
  { file: "45-keyboard-backup-code.png", query: "demo=keyboard-backup-code&shot=1" },
  { file: "46-scene-background-s.png", query: "page=scene&reference=S&shot=1" },
  { file: "47-scene-background-d.png", query: "page=scene&reference=D&shot=1" },
  { file: "48-about-creator.png", query: "demo=about-creator&shot=1" },
  { file: "49-core-controller-switched.png", query: "demo=core-settings-controller&shot=1" }
];

async function capture(shot) {
  const output = join(shotDir, shot.file);
  const profile = mkdtempSync(join(tmpdir(), `${profilePrefix}-shot-`));
  rmSync(output, { force: true });
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    `--user-data-dir=${profile}`,
    `--window-size=${shot.width || 1440},${shot.height || 900}`,
    "--force-device-scale-factor=1",
    "--virtual-time-budget=4000",
    `--screenshot=${output}`,
    `${indexUrl}?${shot.query}`
  ];
  const child = spawn(edgePath, args, { stdio: "ignore", windowsHide: true });
  const outcome = await waitForEdge(child, SHOT_TIMEOUT_MS, shot.file);
  // Edge may leave the renderer alive briefly after writing the PNG.
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (existsSync(output) && statSync(output).size > 1000) break;
    await sleep(150);
  }
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 120 });
  } catch {}
  if (!existsSync(output)) throw new Error(`Screenshot was not created: ${shot.file} (${outcome})`);
  console.log(`${shot.file}  ${statSync(output).size.toLocaleString()} bytes`);
}

for (const shot of shots) {
  await capture(shot);
}

console.log(`\n${shots.length} screenshots written to ${shotDir}`);

/* Native-pixel sources for the FHD vs QHD comparison board. They are kept in a
 * subfolder so the numbered review sequence stays focused on UI states. */
const screenSourceDir = join(shotDir, "screen-sources");
mkdirSync(screenSourceDir, { recursive: true });
const screenSources = [
  { file: "screen-sources/1920x1080.png", query: "page=mapping&shot=1", width: 1920, height: 1080 },
  { file: "screen-sources/2560x1440.png", query: "page=mapping&shot=1", width: 2560, height: 1440 }
];
for (const shot of screenSources) await capture(shot);
console.log(`\n${screenSources.length} native screen sources written to ${screenSourceDir}`);

/* Focused 2x crops for the two small-state screenshots. These use CDP so the
 * clipping happens at capture time instead of relying on a post-processing
 * image dependency. */
const zoomDir = join(shotDir, "zoom");
mkdirSync(zoomDir, { recursive: true });

async function captureZoom({ file, query, selector, maxHeight }) {
  const output = join(zoomDir, file);
  const profile = mkdtempSync(join(tmpdir(), `${profilePrefix}-zoom-`));
  const port = 9344;
  const url = `${indexUrl}?${query}`;
  const child = spawn(
    edgePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
    "--window-size=1440,900",
      "--force-device-scale-factor=1",
      url
    ],
    { stdio: "ignore", windowsHide: true }
  );
  try {
    let target = null;
    for (let attempt = 0; attempt < 80 && !target; attempt += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`);
        const list = await response.json();
        target = list.find((item) => item.type === "page") || null;
      } catch {}
      if (!target) await sleep(120);
    }
    if (!target) throw new Error(`No CDP target for ${file}`);
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolvePromise, rejectPromise) => {
      socket.onopen = resolvePromise;
      socket.onerror = rejectPromise;
    });
    let nextId = 0;
    const pending = new Map();
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !pending.has(message.id)) return;
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
    };
    const send = (method, params = {}) =>
      new Promise((resolvePromise, rejectPromise) => {
        const id = ++nextId;
        pending.set(id, { resolve: resolvePromise, reject: rejectPromise });
        socket.send(JSON.stringify({ id, method, params }));
      });
    const evaluate = async (expression) => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Evaluation failed");
      return result.result.value;
    };
    await send("Runtime.enable");
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url });
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (await evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'")) break;
      await sleep(120);
    }
    await sleep(350);
    const rect = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error("Missing zoom target: " + ${JSON.stringify(selector)});
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.left + window.scrollX), y: Math.max(0, r.top + window.scrollY), width: r.width, height: Math.min(r.height, ${maxHeight || 100000}) };
    })()`);
    const screenshot = await send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { ...rect, scale: 2 }
    });
    writeFileSync(output, Buffer.from(screenshot.data, "base64"));
    socket.close();
    console.log(`${file}  ${statSync(output).size.toLocaleString()} bytes`);
  } finally {
    try {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true, timeout: 10000 });
    } catch {}
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
    } catch {}
  }
}

await captureZoom({
  file: "22-mapping-action-dots-zoom.png",
  query: "page=mapping&actionDots=1&shot=1",
  selector: ".actions-card",
  maxHeight: 690
});

/* FHD vs QHD presentation board. Both screenshots are rendered at the same
 * display width so relative UI scale is easy to compare visually. */
const compareUrl = pathToFileURL(join(root, "screen-compare.html")).href;
const compareOutput = join(shotDir, "39-screen-1080p-vs-2k.png");
const compareProfile = mkdtempSync(join(tmpdir(), `${profilePrefix}-compare-`));
rmSync(compareOutput, { force: true });
const compareChild = spawn(
  edgePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    `--user-data-dir=${compareProfile}`,
    "--window-size=3200,1640",
    "--force-device-scale-factor=1",
    "--virtual-time-budget=3000",
    `--screenshot=${compareOutput}`,
    compareUrl
  ],
  { stdio: "ignore", windowsHide: true }
);
const compareOutcome = await waitForEdge(compareChild, SHOT_TIMEOUT_MS, "39-screen-1080p-vs-2k.png");
for (let attempt = 0; attempt < 30; attempt += 1) {
  if (existsSync(compareOutput) && statSync(compareOutput).size > 1000) break;
  await sleep(150);
}
try {
  rmSync(compareProfile, { recursive: true, force: true, maxRetries: 3, retryDelay: 120 });
} catch {}
if (!existsSync(compareOutput)) throw new Error(`Screen comparison was not created (${compareOutcome})`);
console.log(`39-screen-1080p-vs-2k.png  ${statSync(compareOutput).size.toLocaleString()} bytes`);
await captureZoom({
  file: "23-wheel-dots-off-zoom.png",
  query: "page=wheel&wheelDots=0&shot=1",
  selector: ".wheel-library-card",
  maxHeight: 690
});

// The presentation board references the four main screenshots above.
const overviewUrl = pathToFileURL(join(root, "overview.html")).href;
const overviewOutput = join(root, "00-overview.png");
const overviewProfile = mkdtempSync(join(tmpdir(), `${profilePrefix}-overview-`));
rmSync(overviewOutput, { force: true });
const overviewChild = spawn(
  edgePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    `--user-data-dir=${overviewProfile}`,
    "--window-size=2040,1600",
    "--force-device-scale-factor=1",
    "--virtual-time-budget=3000",
    `--screenshot=${overviewOutput}`,
    overviewUrl
  ],
  { stdio: "ignore", windowsHide: true }
);
const overviewOutcome = await waitForEdge(overviewChild, SHOT_TIMEOUT_MS, "00-overview.png");
for (let attempt = 0; attempt < 30; attempt += 1) {
  if (existsSync(overviewOutput) && statSync(overviewOutput).size > 1000) break;
  await sleep(150);
}
try {
  rmSync(overviewProfile, { recursive: true, force: true, maxRetries: 3, retryDelay: 120 });
} catch {}
if (!existsSync(overviewOutput)) throw new Error(`Overview screenshot was not created (${overviewOutcome})`);
console.log(`00-overview.png  ${existsSync(overviewOutput) ? statSync(overviewOutput).size.toLocaleString() : 0} bytes`);
