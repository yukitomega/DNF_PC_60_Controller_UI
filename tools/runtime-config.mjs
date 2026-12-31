/* Shared CLI/environment configuration for the browser-based tooling.
 *
 * Browser selection precedence:
 *   --browser <path>  ->  EDGE_PATH  ->  BROWSER_PATH  ->  default Edge paths
 *
 * Target marker precedence:
 *   --target-marker <text>  ->  DNF_TARGET_MARKER  ->  project directory name
 */
import { existsSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = resolve(__dirname, "..");

function readArgument(name) {
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === name) return args[index + 1] || "";
    if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
  }
  return "";
}

function defaultBrowser() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  return candidates.find((candidate) => existsSync(candidate)) || candidates[0];
}

function resolveBrowserPath() {
  const override = readArgument("--browser") || process.env.EDGE_PATH || process.env.BROWSER_PATH || "";
  const path = override || defaultBrowser();
  if (!path || !existsSync(path)) {
    throw new Error(
      `Browser executable not found: ${path || "(empty)"}. ` +
        "Pass --browser <path> or set EDGE_PATH/BROWSER_PATH."
    );
  }
  return path;
}

export const BROWSER_PATH = resolveBrowserPath();
export const TARGET_MARKER =
  readArgument("--target-marker") || process.env.DNF_TARGET_MARKER || basename(PROJECT_ROOT);
export const DEBUG_PORT = Number(readArgument("--port") || process.env.DNF_TOOL_PORT || 0) || null;

// Expose the parser for focused tests without changing process-wide arguments.
export function getCliValue(name) {
  return readArgument(name);
}
