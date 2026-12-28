/* Rebuild the review screenshots with headless Edge.
 * Usage: node tools/capture.mjs
 * Requires Microsoft Edge at the default Windows path (or set EDGE_PATH).
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, existsSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const shotDir = join(root, "screenshots");
const indexUrl = pathToFileURL(join(root, "index.html")).href;
const edgePath = process.env.EDGE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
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
  { file: "31-scene-l1-title.png", query: "page=scene&layer=l1&shot=1" },
  { file: "32-scene-overlay-100.png", query: "page=scene&demo=overlay-large&shot=1" },
  { file: "33-scene-xbox.png", query: "page=scene&device=xbox&shot=1" }
];

async function capture(shot) {
  const output = join(shotDir, shot.file);
  const profile = mkdtempSync(join(tmpdir(), "dnf-shot-"));
  rmSync(output, { force: true });
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    `--user-data-dir=${profile}`,
    "--window-size=1600,1000",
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

// The presentation board references the four main screenshots above.
const overviewUrl = pathToFileURL(join(root, "overview.html")).href;
const overviewOutput = join(root, "00-overview.png");
const overviewProfile = mkdtempSync(join(tmpdir(), "dnf-overview-"));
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
