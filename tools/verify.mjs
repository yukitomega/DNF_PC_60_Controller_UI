/* Automated interaction test for the V3.4 prototype.
 * Uses Edge/Chrome DevTools Protocol via Node's built-in WebSocket/fetch.
 * Usage:
 *   node tools/verify.mjs [--browser <path>] [--target-marker <text>] [--port <n>]
 */
import { spawn } from "node:child_process";
import { mkdtempSync, existsSync, readFileSync, rmSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BROWSER_PATH, DEBUG_PORT, TARGET_MARKER } from "./runtime-config.mjs";
import { AUDIT_ROWS, AUDIT_EXTRAS, AUDIT_DECISIONS } from "./audit-data.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const baseIndexUrl = pathToFileURL(join(root, "index.html")).href;
const indexUrl = `${baseIndexUrl}?skipGuide=1`;
const edgePath = BROWSER_PATH;
const port = DEBUG_PORT || 9333;
const profile = mkdtempSync(join(tmpdir(), "dnf-verify-"));
const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const results = [];
const errors = [];
let backupCode = "";
let stickCreditStyle = null;
let socket;
let nextId = 1;
const pending = new Map();

const EXPECTED_ACTION_NAMES = [
  "普通攻击/决斗场准备", "跳跃", "基础技能", "Buff/通用",
  "技能1", "技能2", "技能3", "技能4", "技能5", "技能6",
  "扩展技能1", "扩展技能2", "扩展技能3", "扩展技能4", "扩展技能5", "扩展技能6",
  "宠物技能", "界面隐藏/显示",
  "道具1", "道具2", "道具3", "道具4", "道具5", "道具6",
  "个人菜单", "社区菜单", "功能互动菜单", "服务菜单",
  "F1", "F2", "F3", "F4", "F5", "F6", "副本/决斗技能说明", "武器外观工坊",
  "点击/确认", "穿脱/菜单", "鼠标中键", "回车确认", "关闭系统菜单/所有已开启窗口", "查看物品名称",
  "物品窗口", "技能窗口", "状态窗口", "城镇地图/地下城地图", "装备辞典", "队伍信息", "游戏设置窗口", "决斗场", "好友", "公会", "拍卖行",
  "移动(↑)", "移动(↓)", "移动(←)", "移动(→)",
  "互动",
  "好感度窗口", "主线任务窗口", "任务窗口", "副职业窗口", "推荐伙伴",
  "师徒", "黑名单", "邮件箱", "商城", "新手教程列表",
  "键盘设置窗口", "选择角色", "选择频道", "返回城镇", "结束游戏",
  "装扮窗口", "宠物窗口", "详细/简要技能说明", "转换角色名信息", "死亡之塔暂停功能",
  "视频录制开启/关闭", "地下城进展情况", "深渊模式封印之门信息", "心情",
  "F7", "F8", "F9", "F10", "F11", "F12"
];
const EXPECTED_TOP_LEVEL_NAMES = [
  "普通攻击/决斗场准备", "跳跃", "基础技能", "Buff/通用", "技能集合", "界面隐藏/显示", "道具", "扩展按键",
  "点击/确认", "穿脱/菜单", "鼠标中键", "回车确认", "关闭系统菜单/所有已开启窗口", "查看物品名称",
  "系统功能",
  "互动"
];
const EXPECTED_COLLECTIONS = {
  skills: ["技能1", "技能2", "技能3", "技能4", "技能5", "技能6", "扩展技能1", "扩展技能2", "扩展技能3", "扩展技能4", "扩展技能5", "扩展技能6", "宠物技能"],
  items: ["道具1", "道具2", "道具3", "道具4", "道具5", "道具6"],
  extension: ["移动(↑)", "移动(↓)", "移动(←)", "移动(→)", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"],
  system: ["物品窗口", "技能窗口", "状态窗口", "好感度窗口", "主线任务窗口", "任务窗口", "副职业窗口", "城镇地图/地下城地图", "推荐伙伴", "队伍信息", "好友", "公会", "师徒", "黑名单", "邮件箱", "决斗场", "拍卖行", "商城", "新手教程列表", "装备辞典", "游戏设置窗口", "键盘设置窗口", "选择角色", "选择频道", "返回城镇", "结束游戏", "个人菜单", "社区菜单", "功能互动菜单", "服务菜单", "副本/决斗技能说明", "武器外观工坊", "装扮窗口", "宠物窗口", "详细/简要技能说明", "转换角色名信息", "死亡之塔暂停功能", "视频录制开启/关闭", "地下城进展情况", "深渊模式封印之门信息", "心情"]
};
const EXPECTED_DEFAULT_LAYERS = {
  town: { south: "enterConfirm", east: "escMenu", west: "interact", north: "mouseRight", options: "escMenu", create: "mapN", touchpad: "mapN", r3: "mouseLeft" },
  dungeon: { south: "zSkill", east: "buff", west: "attack", north: "jump", l3: "ctrlKey", create: "mapN", touchpad: "mapN", r3: "mouseLeft", options: "escMenu" },
  l1: { south: "upperSkill4", east: "upperSkill5", west: "upperSkill1", north: "upperSkill2", r1: "upperSkill3", r2: "upperSkill6" },
  l2: { south: "skill4", east: "skill5", west: "skill1", north: "skill2", r1: "skill3", r2: "skill6" },
  r1: { west: "item5", north: "item6", east: "petSkill" },
  r2: { west: "item1", north: "item2", south: "item3", east: "item4" },
  "combo-l2r2": { south: "attack", east: "zSkill", west: "interact", north: "jump", l3: "escMenu" },
  "combo-r2l2": { south: "attack", east: "zSkill", west: "interact", north: "jump", l3: "escMenu" }
};
const EXPECTED_LEGACY_DEFAULT_CONFIG = {
  device: "playstation",
  engine: "v2",
  native: true,
  layers: EXPECTED_DEFAULT_LAYERS,
  wheel: {
    triggers: { l1: true, l2: true, r1: true, r2: true },
    slotsByTrigger: {
      l1: ["mapN", "bag", "skillBar", "profile", "questList", "friends", "settings", "keyboardSetup"],
      l2: ["mapN", "bag", "skillBar", "profile", "questList", "friends", "settings", "keyboardSetup"],
      r1: ["mapN", "bag", "skillBar", "profile", "questList", "friends", "settings", "keyboardSetup"],
      r2: ["mapN", "bag", "skillBar", "profile", "questList", "friends", "settings", "keyboardSetup"]
    },
    stick: { sprint: false, deadzone: 15, run: 68, interval: 70, click: 80, mouse: true, mouseSpeed: 50, l3r3: true }
  },
  scene: {
    autoSwitch: true,
    antiMistouch: true,
    wxhb: true,
    wxhbWindow: 240,
    wxhbOnlyAction: true,
    wxhbBoth: false,
    comboL2R2: false,
    comboR2L2: false,
    dynamicOverlay: true,
    miniCopy: false,
    debugHighlight: false,
    overlayOpacity: 82,
    overlayScale: 70,
    overlayPosition: "top",
    quickChat: false,
    quickRepair: false,
    quickPickup: false,
    quickSellWhite: false,
    quickDismantleWhite: false,
    quickClaimMail: false,
    quickAutoNext: false
  },
  vibration: { enabled: true, strength: "medium" },
  rapidFire: {
    enabled: false,
    hotkey: null,
    pool: ["south", "east", "west", null, null, null, null, null],
    frequencyHz: 15
  }
};
const EXPECTED_DEFAULT_CONFIG = {
  device: "playstation",
  engine: "v2",
  native: false,
  layers: EXPECTED_DEFAULT_LAYERS,
  wheel: {
    triggers: { l1: true, l2: true, r1: true, r2: true },
    slotsByTrigger: {
      l1: ["exitGame", null, "settings", "equip", "returnTown", "selectCharacter", "selectChannel", null],
      l2: ["petWindow", "appearanceWindow", "bag", "item6", "profile", "activeQuest", "questList", "skillBar"],
      r1: ["exitGame", null, "friends", "party", "returnTown", "guild", "mentorship", null],
      r2: ["f8", "profession", "shop", "mood", "mailbox", "auction", "duel", "favor"]
    },
    stick: { sprint: true, deadzone: 15, run: 70, interval: 70, click: 80, mouse: true, mouseSpeed: 50, l3r3: true }
  },
  scene: {
    autoSwitch: true,
    antiMistouch: true,
    wxhb: true,
    wxhbWindow: 240,
    wxhbOnlyAction: true,
    wxhbBoth: false,
    comboL2R2: false,
    comboR2L2: false,
    dynamicOverlay: true,
    miniCopy: true,
    debugHighlight: false,
    overlayOpacity: 80,
    overlayScale: 70,
    overlayPosition: "top",
    quickChat: true,
    quickRepair: true,
    quickPickup: true,
    quickSellWhite: true,
    quickDismantleWhite: true,
    quickClaimMail: true,
    quickAutoNext: true
  },
  vibration: { enabled: true, strength: "medium" },
  rapidFire: {
    enabled: false,
    hotkey: null,
    pool: ["south", "east", "west", null, null, null, null, null],
    frequencyHz: 15
  }
};
const OLD_DNF2_CODE = "DNF2.OBLpu5jorqTmlrnmoYjplK7kvY0ItAVNpUIb6c7XwjyBtgwoTYFCG-mE10LAFCcti2GPa6BiCpKKZbDEHZAYBUoXtEip0uQoKJUiIDQFDoB5KQJCU-AAmD-EDJWdH5OSgx5hPg";
const OLD_DNF3_CODE = "DNF3.OBLpu5jorqTmlrnmoYjplK7kvY0ItAoqlRSqkdzptWAugVYZoFQKKFQjOcFrQYApjrRYDPZwDagwBZEKy8AS7gAJo0DSBVpIqaSJo0BJKQKESgEHgLlSBAiVAg4Ac39AEETR6sek5KBHmA8";
const OLD_DNF4_CODE = "DNF4.OBLpu5jorqTmlrnmoYjplK7kvY0ItAoqlRSqkdzptWAugVYZoFQKKFQjOcFrQYApjrRYDPZwDagwBZEKy8AS7gAJo0DSBVpIqaSJo0BJKQKESgEHgLlSBAiVAg4Ac39AEETRekAQRNF6QBBE0XpAEETR6sek5KBHmA8";
const OLD_DNF5_CODE = "DNF5.OBLpu5jorqTmlrnmoYjplK7kvY0ItAoqlRSqkdzptWAugVYZoFQKKFQjOcFrQYApjrRYDPZwDagwBZEKy8AS7gAJo0DSBVpIqaSJo0BJKQKESgEHgLlSBAiVAg4Ac39AEETRekAQRNF6QBBE0XpAEETR6sek5KBHmA8";
const OLD_DNF5_EMPTY_CODE = "DNF5.OBLpu5jorqTmlrnmoYjplK7kvY0ItAoqlRSqkdzptWAugVYZoFQKKFQjOcFrQYApjrRYDPZwDagwBZEKy8AS7gAJo0DSBVpIqaSJo0BJKQKESgEHgLlSBAiVAg4Ac_______f0AQRNF6QBBE0XpAEETR6sek5KBHmA8";
const OLD_DNF6_CODE = "DNF6.OBLpu5jorqTmlrnmoYjplK7kvY0ItAoqlRSqkdzptWAugVYZoFQKKFQjOcFrQYApjrRYDPZwDagwBZEKy8AS7gAJo0DSBVpIqaSJo0BJKQKESgEHgLlSBAiVAg4Ac38AgUAoVHUAgUAoVHUAgUAoVHUAgUAoVOXHpOSgR5gP";
const OLD_DNF7_CODE = "DNF7.OBLpu5jorqTmlrnmoYjplK7kvY0ItAoqlRSqkdzptWAugVYZoFQKKFQjOcFrQYApjrRYDPZwDagwBZEKy8AS7gAJo0DSBVpIqaSJo0BJKQKESgEHgLlSBAiVAg4Ac38AgUAoVHUAgUAoVHUAgUAoVHUAgUAoVOXHpOSgR5gPAA";
const SUPPLIED_DEFAULT_DNF8_CODE = "DNF8.MBfoh6rlrprkuYnmlrnmoYjplK7kvY0wMQi0CiqVFKqR3Om1YC6BVhmgVAooVCM5wWtBgCmOtFgM9nANqDAFkQrLwBLuAAmjQNIFWkippImjQEkpAoRKAQeAuVIECJUCDgBzn_3UhFnXH4KAKxREkP1Kgi3M_xkR6kDP8Ael5KDHGM_fAw";
const EXPECTED_SAVED_CONFIG = JSON.parse(JSON.stringify(EXPECTED_DEFAULT_CONFIG));
delete EXPECTED_SAVED_CONFIG.device;
delete EXPECTED_SAVED_CONFIG.native;

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function fnv1aHex(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function makeLegacyBackupCode(name, config) {
  const json = JSON.stringify({ v: 1, n: name, c: config });
  return `DNF1.${fnv1aHex(json)}.${Buffer.from(json, "utf8").toString("base64url")}`;
}

function record(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function rectClose(before, after, tolerance = 0.75) {
  return (
    Math.abs(before.left - after.left) <= tolerance &&
    Math.abs(before.top - after.top) <= tolerance &&
    Math.abs(before.width - after.width) <= tolerance &&
    Math.abs(before.height - after.height) <= tolerance
  );
}

async function waitFor(check, timeout = 6000, interval = 80) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await check();
    if (value) return value;
    await sleep(interval);
  }
  throw new Error("Timed out while waiting for condition: " + String(check).replace(/\\s+/g, " ").slice(0, 220));
}

async function getPageTarget() {
  return waitFor(async () => {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (!response.ok) return null;
      const targets = await response.json();
      const page = targets.find((target) => target.type === "page" && target.url.includes(TARGET_MARKER));
      if (page) return page;
      return targets.find((target) => target.type === "page") || null;
    } catch {
      return null;
    }
  }, 12000, 150);
}

function connect(wsUrl) {
  return new Promise((resolvePromise, rejectPromise) => {
    socket = new WebSocket(wsUrl);
    socket.addEventListener("open", () => resolvePromise());
    socket.addEventListener("error", (event) => rejectPromise(new Error("WebSocket error: " + (event.message || "unknown"))));
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const waiter = pending.get(message.id);
        if (!waiter) return;
        pending.delete(message.id);
        if (message.error) waiter.reject(new Error(message.error.message || JSON.stringify(message.error)));
        else waiter.resolve(message.result);
        return;
      }
      if (message.method === "Runtime.exceptionThrown") {
        const detail = message.params.exceptionDetails;
        errors.push(detail.exception?.description || detail.text || "Runtime exception");
      }
      if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
        errors.push(message.params.entry.text || "Console error");
      }
      if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        errors.push(message.params.args.map((arg) => arg.value || arg.description || "").join(" "));
      }
    });
  });
}

function send(method, params = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const id = nextId++;
    pending.set(id, { resolve: resolvePromise, reject: rejectPromise });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression, awaitPromise = false) {
  const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise, userGesture: true });
  if (response.exceptionDetails) {
    const detail = response.exceptionDetails;
    throw new Error(detail.exception?.description || detail.text || "Evaluation failed");
  }
  return response.result.value;
}

async function click(selector) {
  return evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("Missing click target: " + ${JSON.stringify(selector)});
    el.click();
    return true;
  })()`);
}

async function setSelect(selector, value) {
  return evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("Missing select: " + ${JSON.stringify(selector)});
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return el.value;
  })()`);
}

async function setInput(selector, value, eventName = "change") {
  return evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("Missing input: " + ${JSON.stringify(selector)});
    el.value = ${JSON.stringify(String(value))};
    el.dispatchEvent(new Event(${JSON.stringify(eventName)}, { bubbles: true }));
    return el.value;
  })()`);
}

async function step(name, fn) {
  try {
    const detail = await fn();
    record(name, true, typeof detail === "string" ? detail : "");
    return true;
  } catch (error) {
    record(name, false, error.message);
    return false;
  }
}

const edge = spawn(
  edgePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--window-size=1600,1000",
    "--force-device-scale-factor=1",
    indexUrl
  ],
  { stdio: "ignore", windowsHide: true }
);

try {
  const target = await getPageTarget();
  await connect(target.webSocketDebuggerUrl);
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: indexUrl });
  await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"), 8000);
  await sleep(300);

  await step("V2.0 初始：88 项动作、四挡位独立轮盘、新备份码与默认存档", async () => {
    await waitFor(async () => evaluate("document.querySelector('.controller-photo')?.complete && document.querySelector('.controller-photo')?.naturalWidth > 0 && document.querySelectorAll('.mapping-callout').length === 8 && document.querySelectorAll('.mapping-line').length === 8"));
    const info = await evaluate(`(() => {
      const rootEl = document.querySelector('.layer-item.layer-root');
      const defaultScheme = window.__DNF_PROTOTYPE__.state.schemes.find((scheme) => scheme.id === 'default');
      const pageHeadBadges = [...document.querySelectorAll('.page-head-side .page-head-badge')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim());
      const persistent = document.querySelector('.persistent-save-bar');
      const page = document.querySelector('.page');
      return {
        page: page?.dataset.page, version: window.__DNF_PROTOTYPE__.version,
        photo: document.querySelector('.controller-photo')?.getAttribute('src'),
        photoLoaded: (document.querySelector('.controller-photo')?.naturalWidth || 0) > 0,
        stageGuide: document.querySelector('.stage-guide')?.textContent.replace(/\\s+/g, ' ').trim(),
        stageAutoNote: document.querySelector('.stage-auto-note')?.textContent.replace(/\\s+/g, ' ').trim(),
        stageAutoOn: document.querySelector('.stage-auto-note')?.classList.contains('is-on'),
        hotspots: document.querySelectorAll('.ctrl-hotspot[data-key]').length,
        callouts: document.querySelectorAll('.mapping-callout').length,
        lines: document.querySelectorAll('.mapping-line').length,
        toggleLabel: document.querySelector('[data-op="toggle-callouts"]')?.textContent.trim(),
        toggleChecked: document.querySelector('[data-op="toggle-callouts"]')?.getAttribute('aria-checked'),
        rootTag: rootEl?.tagName, rootTitle: rootEl?.querySelector('.layer-copy b')?.textContent,
        rootSub: rootEl?.querySelector('.layer-copy small')?.textContent, rootDataLayer: rootEl?.getAttribute('data-layer'),
        sceneChildren: [...document.querySelectorAll('.layer-children [data-layer]')].map((el) => el.dataset.layer),
        layerButtons: [...document.querySelectorAll('.layer-item[data-layer]')].map((el) => el.dataset.layer),
        layerCounts: document.querySelectorAll('.layer-count').length,
        layerCardMeta: document.querySelector('.layer-card .head-meta')?.textContent || '',
        layerCardHasCountText: /\\d+\\s*层/.test(document.querySelector('.layer-card')?.textContent || ''),
        badgeTexts: pageHeadBadges,
        advancedTriggerText: document.querySelector('.advanced-layer-trigger')?.textContent.replace(/\\s+/g, ' ').trim(),
        advancedTriggerExpanded: document.querySelector('.advanced-layer-trigger')?.getAttribute('aria-expanded'),
        advancedRows: document.querySelectorAll('.is-advanced-group [data-layer]').length,
        sceneFlags: { l2r2: window.__DNF_PROTOTYPE__.state.scene.comboL2R2, r2l2: window.__DNF_PROTOTYPE__.state.scene.comboR2L2 },
        defaultFlags: { l2r2: defaultScheme?.data?.scene?.comboL2R2, r2l2: defaultScheme?.data?.scene?.comboR2L2 },
        active: document.querySelector('.layer-item.is-active')?.dataset.layer,
        layerKeys: Object.keys(window.__DNF_PROTOTYPE__.state.layers).sort().join(','),
        actionTiles: document.querySelectorAll('[data-action-tile]').length,
        collectionTiles: document.querySelectorAll('[data-action-collection]').length,
        libraryCount: window.DNF_DATA.GENERAL_ACTIONS.length,
        actionTitle: document.querySelector('.action-context b')?.textContent,
        l1Sub: document.querySelector('[data-layer="l1"] .layer-copy small')?.textContent,
        l2Sub: document.querySelector('[data-layer="l2"] .layer-copy small')?.textContent,
        r1Sub: document.querySelector('[data-layer="r1"] .layer-copy small')?.textContent,
        r2Sub: document.querySelector('[data-layer="r2"] .layer-copy small')?.textContent,
        layerTipExists: Boolean(document.querySelector('.layer-tip')),
        currentLayer: document.querySelector('#currentLayerSelect')?.selectedOptions[0]?.textContent.trim(),
        currentLayerOptions: [...document.querySelectorAll('#currentLayerSelect option')].map((el) => el.textContent.trim()),
        saveStatus: document.querySelector('#saveStatus')?.textContent.trim(),
        engineSelect: Boolean(document.querySelector('#engineSelect')),
        brandText: document.querySelector('.brand')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        brandName: document.querySelector('.brand-name')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        brandSub: document.querySelector('.brand-sub')?.textContent.trim() || '',
        footerName: document.querySelector('.sidebar-footer span:first-child')?.textContent.trim() || '',
        footerVersion: document.querySelector('.sidebar-footer span:last-child')?.textContent.trim() || '',
        deviceSelect: Boolean(document.querySelector('#deviceSelect')),
        topbarLabels: [...document.querySelectorAll('.global-field > span')].map((el) => el.textContent.trim()),
        brandAria: document.querySelector('.brand')?.getAttribute('aria-label') || '',
        schemeTag: Boolean(document.querySelector('.scheme-tag')),
        dirtyDot: Boolean(document.querySelector('#schemeDirtyDot')) || Boolean(document.querySelector('.scheme-dirty')),
        sidebarWidth: document.querySelector('.sidebar')?.getBoundingClientRect().width,
        pageWidth: document.querySelector('.page')?.getBoundingClientRect().width,
        navClip: [...document.querySelectorAll('.nav-copy b, .nav-copy small, .scheme-card-copy strong, .scheme-card-copy small')].filter((el) => el.scrollWidth > el.clientWidth + 1).length,
        schemeCardText: document.querySelector('.scheme-card')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        docTitle: document.title,
        pageSteps: [...document.querySelectorAll('.page .step-number')].map((el) => el.textContent.trim()).join(','),
        previewHasConfig: Boolean(document.querySelector('.preview-config-card #currentLayerSelect') && document.querySelector('.preview-config-card #saveStatus')),
        resetInPreview: Boolean(document.querySelector('.preview-config-card [data-op="reset-layer"]')),
        resetLabel: document.querySelector('.preview-config-card [data-op="reset-layer"] span')?.textContent.trim(),
        resetInPersistent: Boolean(persistent?.querySelector('[data-op="reset-layer"]')),
        pageHasInnerStatusBar: document.querySelectorAll('.page .status-bar').length,
        persistentExists: Boolean(persistent), persistentInsidePage: Boolean(persistent && page && page.contains(persistent)),
        persistentIsHostChild: persistent?.parentElement?.id === 'pageHost',
        persistentTitle: persistent?.querySelector('.status-title h2')?.textContent.trim(),
        persistentHasStepNumber: Boolean(persistent?.querySelector('.step-number')),
        persistentOps: [...(persistent?.querySelectorAll('.status-actions [data-op]') || [])].map((el) => el.dataset.op),
        saveButtonLabel: persistent?.querySelector('[data-op="save"] span')?.textContent.trim(),
        dirty: window.__DNF_PROTOTYPE__.state.dirty,
        defaultSchemeName: defaultScheme?.name, defaultSchemeKind: defaultScheme?.kind,
        schemeSelect: document.querySelector('#schemeSelect')?.value,
        defaultTown: defaultScheme?.data?.layers?.town,
        defaultData: defaultScheme?.data,
        defaultCode: window.__DNF_PROTOTYPE__.createBackupCode(),
        defaultRoundTrip: (() => {
          const code = window.__DNF_PROTOTYPE__.createBackupCode();
          const canonical = (value) => JSON.stringify(value, (key, item) => {
            if (!item || typeof item !== "object" || Array.isArray(item)) return item;
            return Object.keys(item).sort().reduce((out, name) => { out[name] = item[name]; return out; }, {});
          });
          const decoded = window.__DNF_PROTOTYPE__.decodeBackupCode(code).c;
          delete decoded.device;
          delete decoded.native;
          return canonical(decoded) === canonical(defaultScheme?.data);
        })(),
        scrolls: (() => { const el = document.querySelector('.action-scroll'); return el && el.scrollHeight > el.clientHeight; })(),
        overflowX: document.documentElement.scrollWidth > window.innerWidth
      };
    })()`);
    assert(info.page === "mapping", "Expected the mapping page");
    assert(info.version === "3.4.0", "Prototype version should be 3.4.0, got " + info.version);
    assert(info.photo === "assets/controllers/playstation.png" && info.photoLoaded, "Line-art PNG should load");
    assert(info.hotspots === 17, "Expected 17 hotspots, got " + info.hotspots);
    assert(info.callouts === 8 && info.lines === 8, "New default town should show its 8 callouts and 8 lines");
    assert(info.toggleLabel === "显示现在所有按键映射" && info.toggleChecked === "true", "B: toggle label should be 显示现在所有按键映射 and start on");
    assert(info.rootTag === "DIV" && info.rootDataLayer === null, "A: 常态下 must not be a selectable button / config layer");
    assert(info.rootTitle === "常态下" && info.rootSub === "什么都不按", "A: root should read 常态下 / 什么都不按, got " + info.rootTitle + " / " + info.rootSub);
    assert(info.sceneChildren.join(",") === "town,dungeon", "Only 城镇中 / 副本中 may be selectable among the three scene rows");
    assert(info.layerButtons.join(",") === "town,dungeon,l1,l2,r1,r2", "Exactly 6 base config layers should be visible by default, got " + info.layerButtons.join(","));
    assert(info.layerKeys === "combo-l2r2,combo-r2l2,dungeon,l1,l2,r1,r2,town", "State should keep town, dungeon, hold and both advanced stores: " + info.layerKeys);
    assert(info.layerCounts === 0, "A: per-layer count badges must be removed");
    assert(info.layerCardMeta === "" && !info.layerCardHasCountText, "A: the '7 层' head meta must be removed");
    assert(info.badgeTexts.includes("多个组合配置层") && !info.badgeTexts.some((text) => text.includes("7 个配置层")), "A: top-right badge should read 多个组合配置层");
    assert(info.advancedTriggerText.includes("扩展高级配置层") && info.advancedTriggerText.includes("默认关闭"), "A: advanced-layer trigger should expose 扩展高级配置层 / 默认关闭, got " + info.advancedTriggerText);
    assert(info.advancedTriggerExpanded === "false" && info.advancedRows === 0, "A: advanced layers should start closed with no extra rows");
    assert(info.sceneFlags.l2r2 === false && info.sceneFlags.r2l2 === false, "A: both advanced layers should default off");
    assert(info.defaultFlags.l2r2 === false && info.defaultFlags.r2l2 === false, "A: default scheme must have both advanced layers off");
    assert(info.active === "town", "First selectable scene layer should be active at boot");
    assert(info.libraryCount === 88 && info.actionTiles === 12 && info.collectionTiles === 4, "C/E: action library should have 88 functions shown as 12 individual top-level tiles plus 4 collection tiles, got " + info.actionTiles + " + " + info.collectionTiles);
    assert(info.actionTitle === "全部游戏动作", "C: action context title unexpected: " + info.actionTitle);
    assert(info.l1Sub === "技能槽[上]1-6" && info.l2Sub === "技能槽[下]1-6", "Earlier B labels should remain");
    assert(info.r1Sub === "道具槽5-6·宠物" && info.r2Sub === "道具槽 1–4", "R1 / R2 small-text notes must be swapped, got " + info.r1Sub + " / " + info.r2Sub);
    assert(info.layerTipExists === false, "B: the layer-tip explanatory text must be removed");
    assert(info.stageGuide.includes("右侧选择映射游戏动作") && !info.stageGuide.includes("Create"), "The controller footer hint should be replaced by 右侧选择映射游戏动作, got " + info.stageGuide);
    assert(info.stageAutoNote === "城镇/副本自动切换已开启" && info.stageAutoOn === true, "Mapping page must show the auto-switch status note above the controller image; got " + info.stageAutoNote);
    assert(info.currentLayer === "常态下_城镇中", "D: town current-layer name should be 常态下_城镇中, got " + info.currentLayer);
    assert(info.currentLayerOptions.includes("常态下_城镇中") && info.currentLayerOptions.includes("常态下_副本中") && !info.currentLayerOptions.includes("常态下 什么都不按时"), "D: current-layer options should contain only real selectable layers and the underscore names");
    assert(info.saveStatus === "已保存", "Initial status should be saved");
    assert(info.engineSelect === false, "A: the topbar 引擎模式 select must be removed");
    assert(info.brandName === "手柄映射" && info.brandSub === "" && info.brandAria === "手柄映射" && info.brandText === "手柄映射" && !info.brandText.includes("图形化配置中心") && !info.brandText.includes("SuperDNF") && !info.brandText.includes("月城雪兔"), "V3.2: the brand area must show only 手柄映射, with no 图形化配置中心 subtitle and a matching aria-label; got " + JSON.stringify({ brandName: info.brandName, brandSub: info.brandSub, brandAria: info.brandAria, brandText: info.brandText }));
    assert(info.footerName === "YUKITO" && info.footerVersion === "v3.4 Prototype", "V3.0: the sidebar footer must read YUKITO on the left and v3.4 Prototype on the right; got " + info.footerName + " / " + info.footerVersion);
    assert(info.deviceSelect && info.topbarLabels.includes("手柄类型"), "V2.0 rollback: the topbar must restore the 手柄类型 selector and its label; got " + info.topbarLabels.join(","));
    assert(info.schemeTag === false && !/\\bV2\\b/.test(info.schemeCardText), "F: the V2 badge must be removed from the sidebar profile card; got " + info.schemeCardText);
    assert(info.dirtyDot === false, "V1.20: the bright yellow unsaved dot must be removed from the profile card");
    assert(Math.abs(info.sidebarWidth - 204) < 0.6 && info.pageWidth > 1320 && info.navClip === 0, "A: the sidebar must be narrowed to 204px, giving the workspace more width without clipping any navigation copy; got sidebar " + info.sidebarWidth + " / page " + info.pageWidth + " / clipped " + info.navClip);
    assert(info.docTitle.includes("手柄映射") && !info.docTitle.includes("SuperDNF") && !info.docTitle.includes("月城雪兔"), "E: the browser title must also use the concise 手柄映射 brand; got " + info.docTitle);
    assert(info.pageSteps === "2,3,4,5", "Step numbers should stop at 5; got " + info.pageSteps);
    assert(info.previewHasConfig, "D: current-layer / save status controls should live inside the independent left config card");
    assert(info.resetInPreview && info.resetLabel === "恢复当前配置层默认" && !info.resetInPersistent, "D: reset should move into the left config card with the new label 恢复当前配置层默认, and be removed from the persistent save bar");
    assert(info.pageHasInnerStatusBar === 0, "D: old step-6 bar must no longer be inside the mapping page");
    assert(info.persistentExists && !info.persistentInsidePage && info.persistentIsHostChild, "D: step-6 save area should be a persistent sibling under pageHost, outside the scrolling page");
    assert(info.persistentTitle === "详细配置与状态" && info.persistentHasStepNumber === false, "Clarification: the auxiliary bar must not carry a step number");
    assert(info.persistentOps.join(",") === "save,save-close", "Persistent bar should now contain only save and save-close, got " + info.persistentOps.join(","));
    assert(info.saveButtonLabel === "保存", "D: 保存映射 should be renamed to 保存, got " + info.saveButtonLabel);
    assert(info.dirty === false, "Initial default workspace should be clean");
    assert(info.defaultSchemeName === "默认方案键位" && info.defaultSchemeKind === "default" && info.schemeSelect === "default", "Default scheme should be active at boot");
    const initialSchemeOptions = await evaluate(`[...document.querySelectorAll('#schemeSelect option')].map((el) => ({ value: el.value, text: el.textContent.trim() }))`);
    assert(initialSchemeOptions.length === 1 && initialSchemeOptions[0].value === "default" && initialSchemeOptions[0].text === "默认方案键位", "The scheme dropdown must list only the default scheme at boot, with no create/manage action entries; got " + JSON.stringify(initialSchemeOptions));
    assert(stableStringify(info.defaultData) === stableStringify(EXPECTED_SAVED_CONFIG), "V2.0 save boundary: the default scheme must contain all 8 layers, wheel, scene and vibration, but no device or native mapping; got " + Object.keys(info.defaultData || {}).join(","));
    assert(typeof info.defaultCode === "string" && info.defaultCode.length > 0 && info.defaultCode.length < 200 && info.defaultRoundTrip, "Default backup code should be a short, complete new-format round trip; got " + info.defaultCode.length);
    const legacyFormatsRejected = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const codes = [${[OLD_DNF2_CODE, OLD_DNF3_CODE, OLD_DNF4_CODE, OLD_DNF5_CODE, OLD_DNF5_EMPTY_CODE, OLD_DNF6_CODE, OLD_DNF7_CODE, SUPPLIED_DEFAULT_DNF8_CODE].map((code) => JSON.stringify(code)).join(",")}];
      return codes.map((code) => {
        try { p.decodeBackupCode(code); return false; }
        catch (error) { return /校验失败|格式不正确|无法识别|不完整/.test(error.message); }
      });
    })()`);
    assert(legacyFormatsRejected.length === 8 && legacyFormatsRejected.every(Boolean), "All old DNF2–DNF8 backup formats must be rejected by the current decoder; got " + JSON.stringify(legacyFormatsRejected));
    assert(info.scrolls, "The two-level action menu should overflow and scroll inside the action panel");
    assert(!info.overflowX, "Mapping page should not overflow horizontally");

    // Topbar globals stay outside scheme content. Turning native mapping off
    // and changing only the controller selector must leave the scheme clean,
    // and a save with no scheme changes must not open the default-save dialog.
    await click("#nativeToggle");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.native === false"));
    const globalGuard = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        dirty: p.state.dirty, schemeKeys: Object.keys(p.getActiveScheme().data),
        snapshotKeys: Object.keys(p.getSnapshot()), storedNative: window.localStorage.getItem('dnf.nativeMapping')
      };
    })()`);
    assert(!globalGuard.dirty && globalGuard.storedNative === "0" && !globalGuard.schemeKeys.includes("native") && !globalGuard.schemeKeys.includes("device") && !globalGuard.snapshotKeys.includes("native") && !globalGuard.snapshotKeys.includes("device"), "V2.0 topbar boundary: native mapping is hot-saved independently and must not dirty or enter scheme content; got " + JSON.stringify(globalGuard));
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("(document.querySelector('.toast')?.textContent || '').includes('当前方案没有变化')"));
    let saveProbe = await evaluate(`({ modal: Boolean(document.querySelector('.modal-root.is-open')), dirty: window.__DNF_PROTOTYPE__.state.dirty, toast: document.querySelector('.toast')?.textContent.replace(/\\s+/g, ' ').trim() || '' })`);
    assert(!saveProbe.modal && !saveProbe.dirty && saveProbe.toast.includes('当前方案没有变化'), "V2.0 save: toggling only native mapping must never open a new-scheme prompt; the save action should simply report 当前方案没有变化");
    await setSelect("#deviceSelect", "xbox");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'xbox' && window.localStorage.getItem('dnf.preferredDevice') === 'xbox'"));
    const deviceGuard = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; return { dirty: p.state.dirty, schemeKeys: Object.keys(p.getActiveScheme().data), snapshotKeys: Object.keys(p.getSnapshot()), stored: window.localStorage.getItem('dnf.preferredDevice') }; })()`);
    assert(!deviceGuard.dirty && deviceGuard.stored === "xbox" && !deviceGuard.schemeKeys.includes("device") && !deviceGuard.schemeKeys.includes("native") && !deviceGuard.snapshotKeys.includes("device") && !deviceGuard.snapshotKeys.includes("native"), "V2.0 rollback/save boundary: selecting a controller must hot-save dnf.preferredDevice without dirtying or entering scheme content; got " + JSON.stringify(deviceGuard));
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("(document.querySelector('.toast')?.textContent || '').includes('当前方案没有变化')"));
    saveProbe = await evaluate(`({ modal: Boolean(document.querySelector('.modal-root.is-open')), dirty: window.__DNF_PROTOTYPE__.state.dirty, device: window.__DNF_PROTOTYPE__.state.device, toast: document.querySelector('.toast')?.textContent.replace(/\\s+/g, ' ').trim() || '' })`);
    assert(!saveProbe.modal && !saveProbe.dirty && saveProbe.device === "xbox" && saveProbe.toast.includes('当前方案没有变化'), "V2.0 save: changing only the detected controller type must never open a new-scheme prompt; got " + JSON.stringify(saveProbe));
    await setSelect("#deviceSelect", "playstation");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'playstation' && window.localStorage.getItem('dnf.preferredDevice') === 'playstation'"));
    await click("#nativeToggle");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.native === true && window.__DNF_PROTOTYPE__.state.device === 'playstation'"));
    assert(!(await evaluate("window.__DNF_PROTOTYPE__.state.dirty")), "Restoring the topbar globals must leave the workspace clean");
    const calloutGlyphs = await evaluate(`(() => ({
      glyphs: [...document.querySelectorAll('.mapping-callout .callout-glyph')].map((el) => ({
        text: el.textContent.trim(), cls: el.className,
        fontSize: parseFloat(getComputedStyle(el).fontSize),
        transform: getComputedStyle(el).transform
      })),
      rawFaceLabels: [...document.querySelectorAll('.mapping-callout .callout-key')]
        .filter((el) => ["△", "□", "○", "×"].includes(el.textContent.trim()) && !el.querySelector('.callout-glyph'))
        .map((el) => el.textContent.trim())
    }))()`);
    const glyphByText = Object.fromEntries(calloutGlyphs.glyphs.map((glyph) => [glyph.text, glyph]));
    const calloutRatio = 0.55;
    assert(calloutGlyphs.rawFaceLabels.length === 0 && calloutGlyphs.glyphs.length === 4, "All four PlayStation face symbols in the mapping callouts must be wrapped for individual optical sizing; unwrapped=" + JSON.stringify(calloutGlyphs.rawFaceLabels));
    assert(glyphByText["△"] && glyphByText["□"] && glyphByText["○"] && glyphByText["×"], "Mapping callouts must expose △ □ ○ × glyphs; got " + JSON.stringify(calloutGlyphs.glyphs));
    assert(glyphByText["△"].fontSize === 18.7 && glyphByText["□"].fontSize === 14.3 && glyphByText["×"].fontSize === 17.05 && glyphByText["○"].fontSize === 11, "V2.8: callout glyphs keep the 34:26:18:31 optical proportions except ○, which is clamped to the 11px minimum font floor; got " + JSON.stringify(calloutGlyphs.glyphs));
    assert(glyphByText["△"].transform === "matrix(1, 0, 0, 1, 1.1, 1.1)" && glyphByText["□"].transform === "matrix(1, 0, 0, 1, 0, -1.1)" && glyphByText["○"].transform === "matrix(0.9, 0, 0, 0.9, 0, 0)" && glyphByText["×"].transform === "none", "V2.8: ○ is optically compensated at scale(0.9) after reaching the 11px floor; △/□ nudges and × remain unchanged; got " + JSON.stringify(calloutGlyphs.glyphs));
    return `v3.4.0 · keyboard-first account switch release · narrow sidebar ${info.sidebarWidth}px / page ${info.pageWidth}px · no yellow dot · default backup code ${info.defaultCode.length} chars · 88 functions in 12 + 4 top-level entries`;
  });

  await step("C/E 游戏动作：88 项库完整，顶层为 12 个单项 + 4 个集合，系统功能 41 项", async () => {
    const info = await evaluate(`({
      libraryNames: window.DNF_DATA.GENERAL_ACTIONS.map((id) => window.DNF_DATA.ACTION_LIBRARY[id].name),
      topLevelNames: [...document.querySelectorAll('.action-grid .action-tile .action-name')].map((el) => el.textContent.trim()),
      topLevelCount: document.querySelectorAll('.action-grid .action-tile').length,
      collectionTiles: [...document.querySelectorAll('[data-action-collection]')].map((el) => ({
        id: el.dataset.actionCollection,
        name: el.querySelector('.action-name')?.textContent,
        meta: el.querySelector('.action-meta')?.textContent,
        hasMenu: el.getAttribute('aria-haspopup')
      })),
      individualTiles: document.querySelectorAll('[data-action-tile]').length,
      generalCount: window.DNF_DATA.GENERAL_ACTIONS.length,
      libraryCount: Object.keys(window.DNF_DATA.ACTION_LIBRARY).length,
      missingDefinitions: window.DNF_DATA.GENERAL_ACTIONS.filter((id) => !window.DNF_DATA.ACTION_LIBRARY[id]),
      extraDefinitions: Object.keys(window.DNF_DATA.ACTION_LIBRARY).filter((id) => !window.DNF_DATA.GENERAL_ACTIONS.includes(id)),
      headMeta: document.querySelector('.actions-card .head-meta')?.textContent.trim() || '',
      actionDotSwitch: (() => {
        const btn = document.querySelector('.actions-card [data-op="toggle-action-mapped-dots"]');
        if (!btn) return null;
        return {
          checked: btn.getAttribute('aria-checked'),
          ariaLabel: btn.getAttribute('aria-label') || '',
          label: btn.closest('.head-switch')?.querySelector('.head-switch-label')?.textContent.trim() || ''
        };
      })(),
      mappedDotCount: document.querySelectorAll('.actions-card [data-action-tile] .tile-mapped-dot').length,
      footnoteExists: Boolean(document.querySelector('.action-footnote')),
      tileHeights: [...document.querySelectorAll('.action-grid .action-tile')].map((el) => el.getBoundingClientRect().height),
      actionsText: document.querySelector('.actions-card')?.textContent || '',
      f9: Object.prototype.hasOwnProperty.call(window.DNF_DATA.ACTION_LIBRARY, 'f9'),
      upperLabel: window.DNF_DATA.ACTION_LIBRARY.upperSkill3?.name
    })`);
    assert(info.generalCount === 88 && info.libraryCount === 88 && info.missingDefinitions.length === 0 && info.extraDefinitions.length === 0, "C: the underlying action library must contain exactly the 88 functions");
    assert(JSON.stringify(info.libraryNames) === JSON.stringify(EXPECTED_ACTION_NAMES), "C: library names must match the audited 65-row shortcut table plus retained extra actions. Got: " + info.libraryNames.join(" / "));
    assert(info.topLevelCount === 16 && info.individualTiles === 12 && info.collectionTiles.length === 4, "E: top level should be 16 tiles (12 individual + 4 collections), got " + info.topLevelCount + " / " + info.individualTiles + " / " + info.collectionTiles.length);
    assert(JSON.stringify(info.topLevelNames) === JSON.stringify(EXPECTED_TOP_LEVEL_NAMES), "E: top-level order must be original order with collections at first occurrence. Got: " + info.topLevelNames.join(" / "));
    assert(info.collectionTiles.map((c) => c.name).join(",") === "技能集合,道具,扩展按键,系统功能", "E: collection tiles should be 技能集合 / 道具 / 扩展按键 / 系统功能 in that order");
    assert(info.collectionTiles.map((c) => c.meta).join("|") === "集合 · 13 项|集合 · 6 项|集合 · 16 项|集合 · 41 项" && info.collectionTiles.every((c) => c.hasMenu === "menu"), "E: collection tiles should show 13 / 6 / 16 / 41 and advertise a submenu");
    assert(Math.max(...info.tileHeights) - Math.min(...info.tileHeights) < 1.5, "E: collection tiles must keep the same size as individual action tiles, heights " + info.tileHeights.map((h) => h.toFixed(1)).join(","));
    assert(info.headMeta === "" && info.footnoteExists === false && !info.actionsText.includes("按所给键位表整理"), "Mapping action header must no longer show the 82-item count or the old footnote");
    assert(info.actionDotSwitch && info.actionDotSwitch.checked === "false" && info.actionDotSwitch.label === "映射提示" && info.actionDotSwitch.ariaLabel.includes("任意配置层"), "Mapping action library must expose a 映射提示 switch, default off, for any-configuration-layer dots");
    assert(info.mappedDotCount === 0, "Mapping action tiles must not show any mapped dot while the default-off switch is off");
    const removed = ["闪避", "其他动作", "防御", "觉醒技能", "后跳", "菜单", "切换目标", "拾取物品", "备用按键"];
    ["背包", "装备/称号", "组队/找队", "好友/社区"].forEach((name) => assert(!info.libraryNames.includes(name), "C: retired label 「" + name + "」 must be gone"));
    removed.forEach((name) => assert(!info.libraryNames.includes(name), "C: old action 「" + name + "」 must no longer appear"));
    assert(info.libraryNames[81] === "心情" && info.libraryNames[info.libraryNames.length - 1] === "F12" && info.topLevelNames[info.topLevelNames.length - 1] === "互动", "C: the 82 audited actions stay in place, generic F7–F12 append after 心情, and 互动 remains the last top-level action");
    assert(info.f9 === false && info.upperLabel === "扩展技能3" && info.libraryNames[4] === "技能1" && info.libraryNames[9] === "技能6", "E: 技能1–6 and 扩展技能1–6 must follow the user's explicit renames");
    return "library 88 names; top-level 16 tiles = 12 individual + 4 collections (13/6/16/41); footnote removed";
  });

  await step("A1 65 行快捷键表逐项核对：全部落实、9 项新增、V1.13 无待决定项", async () => {
    const data = await evaluate(`({
      library: window.DNF_DATA.ACTION_LIBRARY,
      general: window.DNF_DATA.GENERAL_ACTIONS,
      system: window.DNF_DATA.SYSTEM_FUNCTION_ACTIONS,
      collections: Object.fromEntries(Object.entries(window.DNF_DATA.ACTION_COLLECTIONS).map(([id, value]) => [id, value.items]))
    })`);
    const pendingRows = AUDIT_ROWS.filter((row) => row.state === "pending");
    const newRows = AUDIT_ROWS.filter((row) => row.state === "new");
    const appliedRows = AUDIT_ROWS.filter((row) => row.state !== "pending");
    const keptRows = AUDIT_ROWS.filter((row) => row.state === "keep");
    assert(AUDIT_ROWS.length === 65 && new Set(AUDIT_ROWS.map((row) => row.seq)).size === 65, "Audit source must contain 65 unique shortcut-table rows");
    assert(pendingRows.length === 0 && newRows.length === 9 && appliedRows.length === 65 && keptRows.length === 1 && keptRows[0].actionId === "buff", "Audit should resolve all 65 rows (including 9 new actions and one confirmed-keep row); got applied=" + appliedRows.length + ", new=" + newRows.length + ", pending=" + pendingRows.length);
    const failures = [];
    AUDIT_ROWS.forEach((row) => {
      const action = data.library[row.actionId];
      if (!action) {
        failures.push(`row ${row.seq}: missing action ${row.actionId}`);
        return;
      }
      if (row.state === "pending") {
        if (row.expectedName !== null || row.expectedMeta !== null) failures.push(`row ${row.seq}: pending row must not claim an applied result`);
        return;
      }
      if (action.name !== row.expectedName) failures.push(`row ${row.seq}: name ${action.name} != ${row.expectedName}`);
      if (action.meta !== row.expectedMeta) failures.push(`row ${row.seq}: meta ${action.meta} != ${row.expectedMeta}`);
    });
    assert(failures.length === 0, "65-row audit mismatches: " + failures.join(" | "));
    assert(AUDIT_EXTRAS.every((extra) => data.library[extra.id] && data.library[extra.id].name === extra.name && data.library[extra.id].meta === extra.meta), "All retained actions not in the 65-row table must remain present with their displayed names and keys");
    assert(AUDIT_EXTRAS.every((extra) => !AUDIT_ROWS.some((row) => row.actionId === extra.id)), "Actions marked as not in the table must not be assigned to a table row");
    assert(AUDIT_DECISIONS.length === 0, "Audit decision list should be empty: V1.13 confirms generic F1–F6 stay and adds F7–F12");
    const movedToSystem = ["ext7", "ext8", "ext9", "ext0", "f7", "f8"];
    assert(movedToSystem.every((id) => data.system.includes(id) && !data.collections.extension.includes(id)), "个人/社区/功能互动/服务菜单、副本/决斗技能说明、武器外观工坊 must be grouped in 系统功能 after being matched to the table");
    assert(["keyF1", "keyF2", "keyF3", "keyF4", "keyF5", "keyF6", "keyF7", "keyF8", "keyF9", "keyF10", "keyF11", "keyF12"].every((id) => data.collections.extension.includes(id) && !data.system.includes(id)), "All generic function keys F1–F12 must use the unified keyF1–keyF12 IDs and remain in 扩展按键");
    assert(["keyF1", "keyF2", "keyF3", "keyF4", "keyF5", "keyF6", "keyF7", "keyF8", "keyF9", "keyF10", "keyF11", "keyF12"].every((id, index) => {
      const action = data.library[id];
      return action && action.name === "F" + (index + 1) && action.meta === "按键 F" + (index + 1);
    }), "All generic function keys F1–F12 must use keyF1–keyF12 IDs with F1–F12 names and explicit 按键 F1–F12 meta");
    assert(["f1", "f2", "f3", "f4", "f5", "f6"].every((id) => !Object.prototype.hasOwnProperty.call(data.library, id)), "Legacy IDs f1–f6 must not remain as separate actions after the unified rename to keyF1–keyF6");
    assert(data.general.slice(-6).join(",") === "keyF7,keyF8,keyF9,keyF10,keyF11,keyF12", "The six new generic keys must be appended to GENERAL_ACTIONS so every old DNF6 action index stays stable");
    assert(data.library.buff.name === "Buff/通用" && data.library.buff.meta === "按键 Space" && data.library.skill2.name === "技能2" && data.library.skill2.meta === "按键 S", "buff/Buff/通用 must stay exactly as confirmed, alongside 技能2 / 按键 S");
    assert(data.library.activeQuest.name === "任务窗口" && data.library.activeQuest.meta === "按键 Q" && data.library.questList.name === "主线任务窗口" && data.library.questList.meta === "按键 W", "The user's task-window swap must be applied: activeQuest → 任务窗口/Q, questList → 主线任务窗口/W");
    return `65/65 rows resolved (56 existing actions incl. 1 confirmed-keep + 9 new system functions); 0 decisions remain; ${AUDIT_EXTRAS.length} out-of-table actions = 11 retained + 6 unified generic F1–F6 (legacy f1–f6) + 6 new generic F7–F12`;
  });

  await step("E 集合二级菜单：技能 / 道具 / 扩展按键 / 系统功能内容、返回与选中逻辑", async () => {
    const collectionNames = {};
    const expectedCounts = { skills: 13, items: 6, extension: 16, system: 41 };
    for (const id of ["skills", "items", "extension", "system"]) {
      await click(`[data-action-collection="${id}"]`);
      await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.actionCollection === ${JSON.stringify(id)} && document.querySelectorAll('.action-grid [data-action-tile]').length === ${expectedCounts[id]}`));
      const info = await evaluate(`({
        collection: window.__DNF_PROTOTYPE__.state.actionCollection,
        names: [...document.querySelectorAll('.action-grid [data-action-tile] .action-name')].map((el) => el.textContent.trim()),
        count: document.querySelectorAll('.action-grid [data-action-tile]').length,
        headMeta: document.querySelector('.actions-card .head-meta')?.textContent.trim() || '',
        hasDotSwitch: Boolean(document.querySelector('.actions-card [data-op="toggle-action-mapped-dots"]')),
        contextTitle: document.querySelector('.action-context b')?.textContent,
        contextSub: document.querySelector('.action-context small')?.textContent,
        back: Boolean(document.querySelector('[data-op="action-back"]')),
        topLevelGone: document.querySelectorAll('[data-action-collection]').length === 0
      })`);
      assert(info.collection === id && info.back && info.topLevelGone, "E: collection " + id + " should open as a second-level menu with a back button");
      assert(JSON.stringify(info.names) === JSON.stringify(EXPECTED_COLLECTIONS[id]), "E: " + id + " submenu should contain only the expected actions in order. Got: " + info.names.join(" / "));
      assert(info.headMeta === "" && info.hasDotSwitch && info.contextTitle && info.contextSub.includes("共 " + info.count + " 项") && info.contextSub.includes("二级菜单"), "E: submenu should show its count in the context line, keep the dot switch and remove the header item count");
      collectionNames[id] = info.names;
      await click('[data-op="action-back"]');
      await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === null && document.querySelectorAll('[data-action-collection]').length === 4"));
      assert((await evaluate("document.querySelectorAll('.action-grid .action-tile').length")) === 16, "E: 返回 should restore the 16-tile top-level menu");
    }
    return "二级菜单 verified: 技能集合 13, 道具 6, 扩展按键 16, 系统功能 41; back restores the 16-tile top level";
  });

  await step("E 扩展按键二级菜单：移动四键置顶，F1–F6 居中，F7–F12 置尾，共 16 项", async () => {
    await click('[data-action-collection="extension"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === 'extension' && document.querySelectorAll('.action-grid [data-action-tile]').length === 16"));
    const order = await evaluate(`(() => {
      const tiles = [...document.querySelectorAll('.action-grid [data-action-tile]')];
      return {
        ids: tiles.map((el) => el.dataset.actionTile),
        names: tiles.map((el) => el.querySelector('.action-name')?.textContent.trim()),
        metas: tiles.map((el) => el.querySelector('.action-meta')?.textContent.trim()),
        systemF7: window.DNF_DATA.ACTION_LIBRARY.f7,
        systemF8: window.DNF_DATA.ACTION_LIBRARY.f8,
        systemHasF7: window.DNF_DATA.SYSTEM_FUNCTION_ACTIONS.includes('f7'),
        systemHasF8: window.DNF_DATA.SYSTEM_FUNCTION_ACTIONS.includes('f8'),
        topAnchor: window.DNF_DATA.TOP_LEVEL_ACTIONS.findIndex((entry) => entry.type === 'collection' && entry.id === 'extension')
      };
    })()`);
    assert(order.ids.join(",") === "dirUp,dirDown,dirLeft,dirRight,keyF1,keyF2,keyF3,keyF4,keyF5,keyF6,keyF7,keyF8,keyF9,keyF10,keyF11,keyF12", "Extension order must be 移动四键 → F1–F6 → F7–F12 with unified keyF IDs; got " + order.ids.join(","));
    assert(order.names.join(",") === "移动(↑),移动(↓),移动(←),移动(→),F1,F2,F3,F4,F5,F6,F7,F8,F9,F10,F11,F12", "Extension display names are unexpected: " + order.names.join(","));
    assert(order.metas.slice(4).every((meta, index) => meta === "按键 F" + (index + 1)) && order.metas.slice(0, 4).every((meta) => meta.startsWith("按键 ")), "F1–F12 must use concrete 按键 F1–F12 metas; movement keys keep their key metas");
    assert(order.systemHasF7 && order.systemHasF8 && order.systemF7.name === "副本/决斗技能说明" && order.systemF7.meta === "按键 F7" && order.systemF8.name === "武器外观工坊" && order.systemF8.meta === "按键 F8", "Existing system functions 副本/决斗技能说明 (F7) and 武器外观工坊 (F8) must remain untouched");
    assert(order.topAnchor === EXPECTED_TOP_LEVEL_NAMES.indexOf("扩展按键"), "The extension collection tile must keep its original top-level position");
    await click('[data-op="action-back"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === null"));
    return "extension order 移动↑↓←→ / F1–F6 / F7–F12; 12 generic function keys use keyF1–keyF12 and concrete 按键 F1–F12 metas; system f7/f8 unchanged; top-level anchor kept";
  });

  await step("D 布局：预览在手柄下方附近，当前层/状态进入第 5 步，无编号第 6 步常驻五页", async () => {
    const geometry = await evaluate(`(() => {
      const rect = (selector) => {
        const el = document.querySelector(selector);
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2 };
      };
      return {
        frame: rect('#controllerFrame'), previewBar: rect('.preview-bar'), previewConfig: rect('.preview-config-card'), previewMain: rect('.preview-main'),
        previewTitle: document.querySelector('.preview-main .preview-title')?.textContent.replace(/\\s+/g, ' ').trim(),
        previewStep: document.querySelector('.preview-main .step-number')?.textContent.trim(),
        configText: document.querySelector('.preview-config-card')?.textContent.replace(/\\s+/g, ' ').trim(),
        splitCards: document.querySelectorAll('.preview-split > .card').length,
        configCard: document.querySelector('.preview-split > .card.preview-config-card')?.className || '',
        previewCard: document.querySelector('.preview-split > .card.preview-bar')?.className || '',
        configRadius: getComputedStyle(document.querySelector('.preview-config-card')).borderTopLeftRadius,
        previewRadius: getComputedStyle(document.querySelector('.preview-bar')).borderTopLeftRadius,
        currentLayer: document.querySelector('#currentLayerSelect')?.selectedOptions[0]?.textContent.trim(),
        pageHasInnerStatusBar: document.querySelectorAll('.page .status-bar').length,
        persistentOutsidePage: !document.querySelector('.page').contains(document.querySelector('.persistent-save-bar'))
      };
    })()`);
    const dx = Math.abs(geometry.previewMain.cx - geometry.frame.cx);
    assert(dx < 120, "D: preview should sit near the middle of the controller below it; horizontal delta=" + dx.toFixed(1) + "px");
    assert(geometry.previewBar.top >= geometry.frame.bottom - 2, "D: step-5 preview should be below the controller image");
    assert(geometry.splitCards === 2 && geometry.configCard.includes("preview-config-card") && geometry.previewCard.includes("preview-bar"), "C: the C area should be split into two independent rounded cards");
    assert(geometry.configRadius !== "0px" && geometry.configRadius === geometry.previewRadius, "C: both split cards should use the same natural rounded corners as other cards, got " + geometry.configRadius + " / " + geometry.previewRadius);
    assert(geometry.previewConfig.right < geometry.previewBar.left - 4, "C: the independent left config card and the right preview card should be separated by a visible gap");
    assert(Math.abs(geometry.previewConfig.top - geometry.previewBar.top) < 2, "C/D: both split cards should stay on the same row without changing the area height");
    assert(geometry.previewTitle.includes("映射结果预览") && geometry.previewStep === "5", "D: the preview area should keep the step-5 '映射结果预览' title");
    assert(geometry.configText.includes("常态下_城镇中") && geometry.configText.includes("已配置 8 个按键") && geometry.configText.includes("已保存") && geometry.configText.includes("恢复当前配置层默认"), "D: current layer / count / save state / reset should be inside the independent left card, got " + geometry.configText);
    assert(geometry.pageHasInnerStatusBar === 0 && geometry.persistentOutsidePage, "D: the old step-6 bar must live outside the scrolling page");

    await setSelect("#currentLayerSelect", "dungeon");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'dungeon'"));
    const dungeonName = await evaluate("document.querySelector('#currentLayerSelect')?.selectedOptions[0]?.textContent.trim()");
    assert(dungeonName === "常态下_副本中", "D: dungeon current-layer name should be 常态下_副本中, got " + dungeonName);
    await setSelect("#currentLayerSelect", "town");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'town'"));
    assert((await evaluate("document.querySelector('#currentLayerSelect')?.selectedOptions[0]?.textContent.trim()")) === "常态下_城镇中", "D: town current-layer name should restore to 常态下_城镇中");

    for (const page of ["wheel", "scene", "vibration", "rapidfire"]) {
      await click(`[data-page="${page}"]`);
      await waitFor(async () => evaluate(`document.querySelector('.page')?.dataset.page === '${page}'`));
      const bar = await evaluate(`({
        exists: Boolean(document.querySelector('.persistent-save-bar')),
        outside: !document.querySelector('.page').contains(document.querySelector('.persistent-save-bar')),
        ops: [...document.querySelectorAll('.persistent-save-bar .status-actions [data-op]')].map((el) => el.dataset.op),
        hasNumber: Boolean(document.querySelector('.persistent-save-bar .step-number')),
        title: document.querySelector('.persistent-save-bar .status-title h2')?.textContent.trim(),
        saveLabel: document.querySelector('.persistent-save-bar [data-op="save"] span')?.textContent.trim(),
        page: document.querySelector('.page')?.dataset.page
      })`);
      assert(bar.exists && bar.outside && bar.page === page, "D: persistent save bar missing on " + page);
      assert(bar.ops.join(",") === "save,save-close" && !bar.hasNumber && bar.title === "详细配置与状态" && bar.saveLabel === "保存", "D: persistent bar content mismatch on " + page);
    }
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    return `preview-center delta ${dx.toFixed(1)}px; step-5 split into two rounded cards; reset in left card; save-only persistent bar on all five pages`;
  });

  await step("B 关闭现在所有按键映射：只显示选中且已映射按键旁的单个标签/连线，手柄不动", async () => {
    await click('.ctrl-btn[data-key="south"]');
    const before = await evaluate(`(() => {
      const rect = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
      return { frame: rect('#controllerFrame'), leftWidth: document.querySelector('.callout-column.left').getBoundingClientRect().width, rightWidth: document.querySelector('.callout-column.right').getBoundingClientRect().width };
    })()`);
    await click('[data-op="toggle-callouts"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.showMappingCallouts === false && document.querySelectorAll('.mapping-callout').length === 1 && document.querySelectorAll('.mapping-line').length === 1"));
    const off = await evaluate(`(() => {
      const rect = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
      return {
        enabled: window.__DNF_PROTOTYPE__.state.showMappingCallouts,
        checked: document.querySelector('[data-op="toggle-callouts"]')?.getAttribute('aria-checked'),
        label: document.querySelector('[data-op="toggle-callouts"]')?.textContent.trim(),
        frame: rect('#controllerFrame'),
        leftWidth: document.querySelector('.callout-column.left').getBoundingClientRect().width,
        rightWidth: document.querySelector('.callout-column.right').getBoundingClientRect().width,
        callouts: [...document.querySelectorAll('.mapping-callout')].map((el) => ({ key: el.dataset.calloutKey, action: el.querySelector('.callout-action')?.textContent })),
        lines: [...document.querySelectorAll('.mapping-line')].map((el) => el.dataset.lineKey),
        selectedLine: document.querySelector('.mapping-line.is-selected')?.dataset.lineKey,
        stagePicked: document.querySelector('.stage-picked')?.textContent.trim(),
        previewAction: document.querySelector('.action-chip b')?.textContent,
        previewStatus: document.querySelector('#mappingStatus')?.textContent.trim(),
        selectedHotspot: document.querySelector('.ctrl-hotspot.is-selected')?.dataset.key,
        dirty: window.__DNF_PROTOTYPE__.state.dirty
      };
    })()`);
    assert(off.enabled === false && off.checked === "false" && off.label === "显示现在所有按键映射", "B: toggle should be off while keeping the new label");
    assert(off.callouts.length === 1 && off.callouts[0].key === "south" && off.callouts[0].action === "回车确认", "B: only the selected mapped key should keep a label in off mode");
    assert(off.lines.length === 1 && off.lines[0] === "south" && off.selectedLine === "south", "B: only the selected mapped key should keep its line");
    assert(rectClose(before.frame, off.frame), "G: off mode must not move or resize the controller frame");
    assert(Math.abs(before.leftWidth - off.leftWidth) < 0.6 && Math.abs(before.rightWidth - off.rightWidth) < 0.6, `G: side columns must keep their widths in off mode; before=${before.leftWidth.toFixed(1)}/${before.rightWidth.toFixed(1)} after=${off.leftWidth.toFixed(1)}/${off.rightWidth.toFixed(1)}`);
    assert(off.stagePicked.includes("×") && off.stagePicked.includes("回车确认") && off.previewAction === "回车确认" && off.previewStatus.includes("映射已确认"), "G: selected key and current mapping must still show in the header and step-5 preview");
    assert(off.selectedHotspot === "south" && off.dirty === false, "G: selected hotspot should stay lit and toggling visibility must not dirty the configuration");

    await click('.ctrl-btn[data-key="dpad-up"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedKey === 'dpad-up' && document.querySelectorAll('.mapping-callout').length === 0 && document.querySelectorAll('.mapping-line').length === 0"));
    const unmapped = await evaluate(`({
      callouts: document.querySelectorAll('.mapping-callout').length,
      lines: document.querySelectorAll('.mapping-line').length,
      status: document.querySelector('#mappingStatus')?.textContent.trim(),
      stagePicked: document.querySelector('.stage-picked')?.textContent.trim(),
      selectedHotspot: document.querySelector('.ctrl-hotspot.is-selected')?.dataset.key
    })`);
    assert(unmapped.callouts === 0 && unmapped.lines === 0, "B: an unmapped selected key should show no callout/line in off mode");
    assert(unmapped.status.includes("未映射") && unmapped.stagePicked.includes("未指定动作") && unmapped.selectedHotspot === "dpad-up", "B: unmapped selection should still be reflected in the current-key display");

    await click('.ctrl-btn[data-key="east"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedKey === 'east' && document.querySelectorAll('.mapping-callout').length === 1"));
    const east = await evaluate(`({
      calloutKey: document.querySelector('.mapping-callout')?.dataset.calloutKey,
      calloutAction: document.querySelector('.mapping-callout .callout-action')?.textContent,
      lines: document.querySelectorAll('.mapping-line').length,
      previewAction: document.querySelector('.action-chip b')?.textContent,
      status: document.querySelector('#mappingStatus')?.textContent.trim()
    })`);
    assert(east.calloutKey === "east" && east.calloutAction === "关闭菜单" && east.lines === 1, "B: the fixed-width callout uses its unabbreviated action name; selecting another mapped key moves the single callout to it");
    assert(east.previewAction === "关闭系统菜单/所有已开启窗口" && east.status.includes("映射已确认"), "B: the selected key's current mapping should still display");

    await click('[data-op="toggle-callouts"]');
    await waitFor(async () => evaluate("document.querySelectorAll('.mapping-callout').length === 8 && document.querySelectorAll('.mapping-line').length === 8"));
    const on = await evaluate(`(() => {
      const rect = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
      return {
        checked: document.querySelector('[data-op="toggle-callouts"]')?.getAttribute('aria-checked'),
        callouts: document.querySelectorAll('.mapping-callout').length,
        lines: document.querySelectorAll('.mapping-line').length,
        selectedCallout: document.querySelector('.mapping-callout.is-selected')?.dataset.calloutKey,
        selectedLine: document.querySelector('.mapping-line.is-selected')?.dataset.lineKey,
        frame: rect('#controllerFrame'),
        label: document.querySelector('[data-op="toggle-callouts"]')?.textContent.trim()
      };
    })()`);
    assert(on.checked === "true" && on.callouts === 8 && on.lines === 8 && on.label === "显示现在所有按键映射", "B: turning the switch back on should restore all 8 labels and lines");
    assert(on.selectedCallout === "east" && on.selectedLine === "east", "B: the selected key should be highlighted when display returns to on");
    assert(rectClose(before.frame, on.frame), "G: turning display back on must keep the same controller rect");
    await click('.mapping-callout[data-callout-key="south"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedKey === 'south'"));
    return "off: selected mapped key → 1 label/line; selected unmapped key → 0; new selection moves the label; on → all 8; frame rect identical";
  });

  await step("F 标签与连线：物理侧分列、贴近按键高度、直线或单折线", async () => {
    await waitFor(async () => evaluate("document.querySelectorAll('.mapping-callout').length === 8 && document.querySelectorAll('.mapping-line').length === 8"));
    const info = await evaluate(`(() => {
      const display = document.querySelector('#controllerDisplay');
      const frame = document.querySelector('#controllerFrame');
      const displayRect = display.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      const tags = [...document.querySelectorAll('.mapping-callout')].map((tag) => {
        const rect = tag.getBoundingClientRect();
        const key = tag.dataset.calloutKey;
        const hotspot = document.querySelector('.ctrl-hotspot[data-key="' + key + '"]');
        const hotRect = hotspot.getBoundingClientRect();
        return {
          key,
          side: tag.closest('.callout-column').classList.contains('left') ? 'left' : 'right',
          left: rect.left, right: rect.right, top: rect.top, cy: rect.top + rect.height / 2,
          targetCx: hotRect.left + hotRect.width / 2,
          targetCy: hotRect.top + hotRect.height / 2
        };
      });
      const lines = [...document.querySelectorAll('.mapping-line')].map((group) => ({
        key: group.dataset.lineKey,
        path: group.querySelector('.mapping-line-stroke').getAttribute('d'),
        dotX: Number(group.querySelector('.mapping-line-dot').getAttribute('cx')),
        dotY: Number(group.querySelector('.mapping-line-dot').getAttribute('cy'))
      }));
      return {
        frame: { left: frameRect.left, right: frameRect.right, centerX: frameRect.left + frameRect.width / 2 },
        display: { left: displayRect.left, top: displayRect.top },
        tags, lines, columns: document.querySelectorAll('.callout-column').length
      };
    })()`);
    assert(info.columns === 2 && info.tags.length === 8 && info.lines.length === 8, "F: two columns, 8 labels and 8 lines expected");
    const tagByKey = new Map(info.tags.map((tag) => [tag.key, tag]));
    assert(info.tags.map((tag) => tag.key).sort().join(",") === info.lines.map((line) => line.key).sort().join(","), "F: every label should have exactly one line");
    let maxOffset = 0;
    info.tags.forEach((tag) => {
      if (tag.side === "left") {
        assert(tag.right <= info.frame.left + 0.75, "F: left-side labels must stay on the left of the controller (" + tag.key + ")");
        assert(tag.targetCx < info.frame.centerX, "F: " + tag.key + " should be a left-side physical button");
      } else {
        assert(tag.left >= info.frame.right - 0.75, "F: right-side labels must stay on the right of the controller (" + tag.key + ")");
        assert(tag.targetCx >= info.frame.centerX, "F: " + tag.key + " should be a right-side physical button");
      }
      maxOffset = Math.max(maxOffset, Math.abs(tag.cy - tag.targetCy));
    });
    assert(maxOffset < 95, "F: labels should stay near their buttons' height, max offset " + maxOffset.toFixed(1) + "px");
    ["left", "right"].forEach((side) => {
      const tags = info.tags.filter((tag) => tag.side === side).sort((a, b) => a.cy - b.cy);
      for (let i = 1; i < tags.length; i += 1) assert(tags[i].targetCy >= tags[i - 1].targetCy - 0.6, "F: labels on the " + side + " should preserve the buttons' vertical order");
    });
    info.lines.forEach((line) => {
      const allowed = "ML0123456789. -";
      const onlyStraight = line.path.split("").every((ch) => allowed.includes(ch));
      const segments = (line.path.match(/L/g) || []).length;
      assert(onlyStraight && segments >= 1 && segments <= 2, "F: line should be straight or have one bend (" + line.key + "): " + line.path);
      const tag = tagByKey.get(line.key);
      assert(Math.abs(line.dotX - (tag.targetCx - info.display.left)) < 1.2 && Math.abs(line.dotY - (tag.targetCy - info.display.top)) < 1.2, "F: line endpoint should sit on the real button (" + line.key + ")");
    });
    return `8 labels split by physical side; order preserved; max vertical offset ${maxOffset.toFixed(1)}px; every line straight or single-bend`;
  });

  await step("D 线稿手柄与整块热区：17 个按钮、整键可点、后/前肩键分离", async () => {
    const info = await evaluate(`(() => {
      const buttons = [...document.querySelectorAll('.ctrl-hotspot[data-key]')];
      const hotspots = buttons.map((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {
          key: el.dataset.key, tag: el.tagName, type: el.getAttribute('type'), hint: el.dataset.hint || '', label: el.dataset.layerLabel || '',
          trigger: el.classList.contains('kind-trigger'), w: r.width, h: r.height, top: r.top, bottom: r.bottom, borderStyle: cs.borderTopStyle, cursor: cs.cursor, radius: cs.borderTopLeftRadius
        };
      });
      const photo = document.querySelector('.controller-photo');
      return { hotspots, photoLoaded: photo.complete && photo.naturalWidth > 0, photoW: photo.naturalWidth, photoH: photo.naturalHeight };
    })()`);
    assert(info.hotspots.length === 17, "Expected 17 clickable hotspots, got " + info.hotspots.length);
    assert(info.hotspots.every((item) => item.tag === "BUTTON" && item.type === "button" && item.hint.length > 0 && item.cursor === "pointer"), "Every hotspot should be a named native button with a pointer cursor");
    assert(info.hotspots.every((item) => item.w >= 16 && item.h >= 14), "Every hotspot should be a whole-area target larger than a line");
    assert(info.photoLoaded && info.photoW === 1280 && info.photoH === 860, "Transparent line-art PNG should load at 1280×860");
    const triggers = info.hotspots.filter((item) => item.trigger);
    assert(triggers.length === 4 && triggers.every((item) => item.label.startsWith("后 ") || item.label.startsWith("前 ")), "Every trigger band needs a 后 / 前 label");
    assert(triggers.every((item) => item.borderStyle === "dashed" && item.w >= 40), "Trigger bands should be wide dashed areas, not thin lines");
    const band = (label) => triggers.find((item) => item.label === label);
    [["后 L2", "前 L1"], ["后 R2", "前 R1"]].forEach(([rearLabel, frontLabel]) => {
      const rear = band(rearLabel);
      const front = band(frontLabel);
      assert(rear && front && rear.bottom <= front.top + 0.2, rearLabel + " should sit behind and above " + frontLabel);
    });
    const face = info.hotspots.filter((item) => ["south", "east", "west", "north"].includes(item.key));
    assert(face.length === 4 && face.every((item) => item.radius === "50%"), "Face-button hotspots should be full circles");
    await click('.ctrl-hotspot[data-key="east"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedKey === 'east'"));
    const selected = await evaluate(`({
      hotspot: document.querySelector('.ctrl-hotspot.is-selected')?.dataset.key,
      bg: getComputedStyle(document.querySelector('.ctrl-hotspot.is-selected')).backgroundColor,
      picked: document.querySelector('.stage-picked')?.textContent.trim(),
      action: document.querySelector('.action-chip b')?.textContent
    })`);
    assert(selected.hotspot === "east" && selected.bg !== "rgba(0, 0, 0, 0)", "Clicking a whole hotspot should select and visibly light it");
    assert(selected.picked.includes("○") && selected.action === "关闭系统菜单/所有已开启窗口", "Selecting east should show ○ and its current 关闭系统菜单/所有已开启窗口 mapping from the new default backup");
    await click('.ctrl-btn[data-key="south"]');
    return "17 whole-area buttons; full circles for face keys; 后 L2 / 前 L1 / 后 R2 / 前 R1 dashed bands; selected key lit";
  });

  await step("A 扩展高级配置层：两方向独立开关，开启后出现两层、可用全部动作，关闭即移除", async () => {
    await click('[data-op="toggle-advanced-panel"]');
    await waitFor(async () => evaluate("document.querySelector('.advanced-layer-panel')?.classList.contains('is-open')"));
    const opened = await evaluate(`(() => {
      const s = window.__DNF_PROTOTYPE__.state;
      return {
        panelOpen: document.querySelector('.advanced-layer-panel')?.classList.contains('is-open'),
        expanded: document.querySelector('.advanced-layer-trigger')?.getAttribute('aria-expanded'),
        flags: { l2r2: s.scene.comboL2R2, r2l2: s.scene.comboR2L2 },
        rows: [...document.querySelectorAll('.is-advanced-group [data-layer]')].map((el) => el.dataset.layer),
        labels: [...document.querySelectorAll('.advanced-layer-row .advanced-row-copy b')].map((el) => el.textContent.trim()),
        checked: [...document.querySelectorAll('.advanced-layer-row .switch')].map((el) => el.getAttribute('aria-checked'))
      };
    })()`);
    assert(opened.panelOpen && opened.expanded === "true", "A: advanced panel should open from its trigger");
    assert(opened.flags.l2r2 === false && opened.flags.r2l2 === false && opened.rows.length === 0, "A: both advanced layers should start off with no rows");
    assert(opened.labels.join("|") === "先按住 L2 再按 R2|先按住 R2 再按 L2", "A: panel should list the two directions, got " + opened.labels.join("|"));
    assert(opened.checked.join(",") === "false,false", "A: both switches should start off");

    await click('[data-op="toggle-advanced-layer"][data-combo="comboL2R2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.comboL2R2 === true && Boolean(document.querySelector('.is-advanced-group [data-layer=\"combo-l2r2\"]'))"));
    const one = await evaluate(`(() => {
      const s = window.__DNF_PROTOTYPE__.state;
      return {
        panelOpen: document.querySelector('.advanced-layer-panel')?.classList.contains('is-open'),
        flags: { l2r2: s.scene.comboL2R2, r2l2: s.scene.comboR2L2 },
        rows: [...document.querySelectorAll('.is-advanced-group [data-layer]')].map((el) => ({ id: el.dataset.layer, title: el.querySelector('.layer-copy b')?.textContent })),
        checked: [...document.querySelectorAll('.advanced-layer-row .switch')].map((el) => el.getAttribute('aria-checked')),
        dirty: s.dirty, active: s.selectedLayer,
        advancedInView: (() => {
          const list = document.querySelector('.layer-list-scroll');
          const row = document.querySelector('.is-advanced-group [data-layer="combo-l2r2"]');
          if (!list || !row) return false;
          const listRect = list.getBoundingClientRect();
          const rowRect = row.getBoundingClientRect();
          return rowRect.top >= listRect.top - 1 && rowRect.bottom <= listRect.bottom + 1;
        })()
      };
    })()`);
    assert(one.panelOpen, "A: toggling a direction should keep the advanced panel open");
    assert(one.flags.l2r2 === true && one.flags.r2l2 === false, "A: first direction should toggle independently");
    assert(one.rows.length === 1 && one.rows[0].id === "combo-l2r2" && one.rows[0].title === "先按住 L2 再按 R2时", "A: first direction should add exactly one named row, got " + JSON.stringify(one.rows));
    assert(one.checked.join(",") === "true,false" && one.dirty === true && one.active === "town", "A: only the first switch should be on; toggling should dirty the scheme but not change the selected layer");
    assert(one.advancedInView, "B: the newly enabled advanced layer should be scrolled into view immediately in the layer list");

    await click('[data-op="toggle-advanced-layer"][data-combo="comboR2L2"]');
    await waitFor(async () => evaluate("document.querySelectorAll('.is-advanced-group [data-layer]').length === 2"));
    const both = await evaluate(`({
      titles: [...document.querySelectorAll('.is-advanced-group [data-layer] .layer-copy b')].map((el) => el.textContent),
      flags: { l2r2: window.__DNF_PROTOTYPE__.state.scene.comboL2R2, r2l2: window.__DNF_PROTOTYPE__.state.scene.comboR2L2 },
      panelOpen: document.querySelector('.advanced-layer-panel')?.classList.contains('is-open'),
      checked: [...document.querySelectorAll('.advanced-layer-row .switch')].map((el) => el.getAttribute('aria-checked'))
    })`);
    assert(both.titles.join("|") === "先按住 L2 再按 R2时|先按住 R2 再按 L2时", "A: both advanced rows should be added with the exact requested wording, got " + both.titles.join("|"));
    assert(both.flags.l2r2 === true && both.flags.r2l2 === true && both.checked.join(",") === "true,true" && both.panelOpen, "A: both direction switches should be independently on and the panel should remain open");

    await click('.is-advanced-group [data-layer="combo-l2r2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'combo-l2r2'"));
    const selected = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        active: p.state.selectedLayer,
        selectValue: document.querySelector('#currentLayerSelect')?.selectedOptions[0]?.textContent.trim(),
        actionTiles: document.querySelectorAll('[data-action-tile]').length,
        collectionTiles: document.querySelectorAll('[data-action-collection]').length,
        libraryCount: window.DNF_DATA.GENERAL_ACTIONS.length,
        actionTitle: document.querySelector('.action-context b')?.textContent,
        mappingCount: Object.keys(p.state.layers['combo-l2r2']).length,
        sameAsTown: JSON.stringify(p.state.layers['combo-l2r2']) === JSON.stringify(p.state.layers.town),
        callouts: document.querySelectorAll('.mapping-callout').length,
        lines: document.querySelectorAll('.mapping-line').length,
        panelOpen: document.querySelector('.advanced-layer-panel')?.classList.contains('is-open')
      };
    })()`);
    assert(selected.active === "combo-l2r2" && selected.selectValue === "先按住 L2 再按 R2时", "A: advanced layer should be selectable with the requested name in the current-layer control");
    assert(selected.actionTiles === 12 && selected.collectionTiles === 4 && selected.libraryCount === 88 && selected.actionTitle === "全部游戏动作", "A: advanced layer should expose the same 12 + 4 top-level menu for all 88 actions as every other layer");
    assert(selected.mappingCount === 5 && !selected.sameAsTown, "A: advanced layers should keep the 5 mappings from the new default backup, independent of the 8 town mappings");
    assert(selected.callouts === 5 && selected.lines === 5 && selected.panelOpen === false, "A: advanced layer should show its 5 default mappings, and selecting a layer should close the panel");

    await click('[data-op="toggle-advanced-panel"]');
    await waitFor(async () => evaluate("document.querySelector('.advanced-layer-panel')?.classList.contains('is-open')"));
    await click('[data-op="toggle-advanced-layer"][data-combo="comboL2R2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.comboL2R2 === false && document.querySelectorAll('.is-advanced-group [data-layer]').length === 1"));
    const removed = await evaluate(`(() => {
      const s = window.__DNF_PROTOTYPE__.state;
      return {
        panelOpen: document.querySelector('.advanced-layer-panel')?.classList.contains('is-open'),
        flags: { l2r2: s.scene.comboL2R2, r2l2: s.scene.comboR2L2 },
        rows: [...document.querySelectorAll('.is-advanced-group [data-layer]')].map((el) => el.dataset.layer),
        active: s.selectedLayer, dirty: s.dirty
      };
    })()`);
    assert(removed.flags.l2r2 === false && removed.flags.r2l2 === true && removed.rows.join(",") === "combo-r2l2", "A: closing one direction should remove only its row");
    assert(removed.panelOpen && removed.dirty && removed.active === "town", "A: removing the active advanced layer should fall back to a normal layer while keeping the panel open");

    await click('[data-op="toggle-advanced-layer"][data-combo="comboR2L2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.comboL2R2 === false && window.__DNF_PROTOTYPE__.state.scene.comboR2L2 === false && document.querySelectorAll('.is-advanced-group [data-layer]').length === 0"));
    assert(await evaluate("document.querySelector('.advanced-layer-panel')?.classList.contains('is-open') === true"), "A: panel should still stay open while both directions are toggled off");
    await click('#mapping-title');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.advancedPanelOpen === false && !document.querySelector('.advanced-layer-panel')?.classList.contains('is-open')"));
    return "both off at start; independent on adds exact rows; active advanced layer uses 88 actions + 5 defaults; off removes only its row and falls back; outside click closes panel";
  });

  await step("A 场景页不再显示 WXHB / 组合键；高级配置层仍由映射页的扩展高级配置层控制", async () => {
    await click('[data-op="toggle-advanced-panel"]');
    await waitFor(async () => evaluate("document.querySelector('.advanced-layer-panel')?.classList.contains('is-open')"));
    await click('[data-op="toggle-advanced-layer"][data-combo="comboL2R2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.comboL2R2 === true"));
    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    const onScene = await evaluate(`(() => {
      const s = window.__DNF_PROTOTYPE__.state;
      return {
        flags: { l2r2: s.scene.comboL2R2, r2l2: s.scene.comboR2L2 },
        comboControl: Boolean(document.querySelector('[data-op="toggle-scene"][data-flag="comboL2R2"]')),
        comboCard: Boolean(document.querySelector('.combo-card')),
        wxhbControl: Boolean(document.querySelector('[data-op="toggle-scene"][data-flag="wxhb"]')),
        wxhbCard: Boolean(document.querySelector('.wxhb-card')),
        fixedKeys: Boolean(document.querySelector('.fixed-keys')),
        sceneTree: Boolean(document.querySelector('.scene-tree'))
      };
    })()`);
    assert(onScene.flags.l2r2 === true && onScene.flags.r2l2 === false, "State flags must survive removing their scene-page controls");
    assert(!onScene.comboControl && !onScene.comboCard && !onScene.wxhbControl && !onScene.wxhbCard, "Scene page must no longer show WXHB or combo-direction controls");
    assert(!onScene.fixedKeys && !onScene.sceneTree, "Scene page must no longer show the fixed-key list or scene tree");
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    const back = await evaluate(`({
      advancedRows: [...document.querySelectorAll('.is-advanced-group [data-layer]')].map((el) => el.dataset.layer),
      active: window.__DNF_PROTOTYPE__.state.selectedLayer,
      flags: { l2r2: window.__DNF_PROTOTYPE__.state.scene.comboL2R2, r2l2: window.__DNF_PROTOTYPE__.state.scene.comboR2L2 },
      dirty: window.__DNF_PROTOTYPE__.state.dirty
    })`);
    assert(back.advancedRows.includes("combo-l2r2") && back.flags.l2r2 === true && back.flags.r2l2 === false && back.dirty === true, "Enabling a combo direction on the mapping page must still add its advanced config layer");
    await click('[data-op="toggle-advanced-layer"][data-combo="comboL2R2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.comboL2R2 === false"));
    const off = await evaluate(`({
      rows: [...document.querySelectorAll('.is-advanced-group [data-layer]')].map((el) => el.dataset.layer),
      flags: { l2r2: window.__DNF_PROTOTYPE__.state.scene.comboL2R2, r2l2: window.__DNF_PROTOTYPE__.state.scene.comboR2L2 },
      active: window.__DNF_PROTOTYPE__.state.selectedLayer
    })`);
    assert(!off.rows.includes("combo-l2r2") && off.flags.l2r2 === false && off.flags.r2l2 === false && off.active !== "combo-l2r2", "Turning the direction off on the mapping page must remove its advanced layer and fall back");
    return "scene has no WXHB/combo controls; mapping-page advanced switches still add/remove the combo layer and keep their state";
  });

  await step("C 默认方案保存：弹窗另存为自定义 01，默认基线保持原样且高级层默认关闭", async () => {
    await click('[data-layer="town"]');
    await click('.ctrl-btn[data-key="l3"]');
    await click('[data-action-tile="interact"]');
    await click('[data-op="confirm"]');
    const before = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const d = p.state.schemes.find((s) => s.id === 'default').data;
      return {
        dirty: p.state.dirty, active: p.state.activeSchemeId, kind: p.getActiveScheme().kind, customs: p.getCustomSchemes().length,
        liveL3: p.state.layers.town.l3, defaultL3: d.layers.town.l3,
        defaultFlags: { l2r2: d.scene.comboL2R2, r2l2: d.scene.comboR2L2 }
      };
    })()`);
    assert(before.dirty && before.active === "default" && before.kind === "default" && before.customs === 0, "Default scheme should be editable and dirty without creating a scheme");
    assert(before.liveL3 === "interact" && before.defaultL3 === undefined, "Default baseline l3 should stay unmapped while the live workspace becomes 互动");
    assert(before.defaultFlags.l2r2 === false && before.defaultFlags.r2l2 === false, "Default scheme advanced layers should remain off");
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"confirm-save-as-new\"]')"));
    const prompt = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent,
      body: document.querySelector('.modal-body')?.textContent || '',
      buttons: [...document.querySelectorAll('.modal-footer [data-op]')].map((el) => el.dataset.op),
      customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length,
      defaultL3: window.__DNF_PROTOTYPE__.state.schemes.find((s) => s.id === 'default').data.layers.town.l3
    })`);
    assert(prompt.title === "当前是默认方案键位", "Save prompt title unexpected: " + prompt.title);
    assert(prompt.body.includes("不能保存覆盖") && prompt.body.includes("自定义方案键位01"), "Save prompt should explain default protection and name 自定义方案键位01");
    assert(prompt.buttons.includes("confirm-save-as-new") && prompt.buttons.includes("close-modal"), "Save prompt should offer continue editing / save as new");
    assert(prompt.customs === 0 && prompt.defaultL3 === undefined, "Opening the prompt must not change either scheme");
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));
    const cancelled = await evaluate(`({
      active: window.__DNF_PROTOTYPE__.state.activeSchemeId, dirty: window.__DNF_PROTOTYPE__.state.dirty,
      customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length,
      liveL3: window.__DNF_PROTOTYPE__.state.layers.town.l3,
      defaultL3: window.__DNF_PROTOTYPE__.state.schemes.find((s) => s.id === 'default').data.layers.town.l3
    })`);
    assert(cancelled.active === "default" && cancelled.dirty && cancelled.customs === 0 && cancelled.liveL3 === "interact" && cancelled.defaultL3 === undefined, "Cancelling must leave the default workspace dirty and baseline untouched");

    await click('[data-op="save"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"confirm-save-as-new\"]')"));
    await click('[data-op="confirm-save-as-new"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open') && window.__DNF_PROTOTYPE__.getCustomSchemes().length === 1"));
    const created = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const active = p.getActiveScheme();
      const fallback = p.state.schemes.find((s) => s.id === 'default').data;
      const custom = p.getCustomSchemes()[0];
      return {
        activeId: p.state.activeSchemeId, activeName: active.name, activeKind: active.kind,
        customName: custom.name, slot: custom.slotNumber, customL3: custom.data.layers.town.l3,
        customFlags: { l2r2: custom.data.scene.comboL2R2, r2l2: custom.data.scene.comboR2L2 },
        dirty: p.state.dirty, liveL3: p.state.layers.town.l3,
        defaultL3: fallback.layers.town.l3, defaultFlags: { l2r2: fallback.scene.comboL2R2, r2l2: fallback.scene.comboR2L2 },
        selectValue: document.querySelector('#schemeSelect')?.value,
        optionTexts: [...document.querySelectorAll('#schemeSelect option')].map((el) => el.textContent.trim()),
        saveStatus: document.querySelector('#saveStatus')?.textContent.trim(),
        flagRows: document.querySelectorAll('.is-advanced-group [data-layer]').length,
        holdSubsCustom: ["l1", "l2", "r1", "r2"].map((id) => document.querySelector('[data-layer="' + id + '"] .layer-copy small')?.textContent || null)
      };
    })()`);
    assert(created.activeId !== "default" && created.activeKind === "custom" && created.customName === "自定义方案键位01" && created.slot === 1, "First custom scheme should be 自定义方案键位01 at slot 1");
    assert(created.customL3 === "interact" && created.liveL3 === "interact" && created.dirty === false, "New custom scheme should contain the edited mapping and be saved clean");
    assert(created.defaultL3 === undefined, "C: the default scheme baseline must not be overwritten");
    assert(created.customFlags.l2r2 === false && created.customFlags.r2l2 === false && created.defaultFlags.l2r2 === false && created.defaultFlags.r2l2 === false && created.flagRows === 0, "New custom and default should both start with advanced layers off");
    assert(created.holdSubsCustom.every((sub) => sub === null), "A: custom scheme should hide the four hold-layer small texts, got " + JSON.stringify(created.holdSubsCustom));
    assert(created.selectValue === created.activeId && created.optionTexts.includes("自定义方案键位01") && created.saveStatus.includes("已保存"), "Dropdown and status should reflect the new custom scheme");
    await click('.ctrl-btn[data-key="south"]');
    return "default baseline l3 stayed unmapped, advanced layers off, default-only small texts; custom 01 created with l3=互动; dropdown switched";
  });

  await step("选择动作 → 待确认 → 确认映射（新动作库）", async () => {
    await click('[data-layer="town"]');
    await click('.ctrl-btn[data-key="south"]');
    await click('[data-action-tile="zSkill"]');
    const pending = await evaluate(`({
      status: document.querySelector('#mappingStatus')?.textContent.trim(),
      ready: document.querySelector('[data-op="confirm"]')?.classList.contains('is-ready'),
      preview: document.querySelector('.action-chip b')?.textContent,
      meta: document.querySelector('.action-chip small')?.textContent,
      scheme: window.__DNF_PROTOTYPE__.getActiveScheme().name
    })`);
    assert(pending.status.includes("待确认") && pending.ready && pending.preview === "基础技能" && pending.meta === "按键 Z", "Selecting 基础技能 should create a pending preview");
    await click('[data-op="confirm"]');
    const info = await evaluate(`({
      status: document.querySelector('#mappingStatus')?.textContent.trim(),
      mapping: window.__DNF_PROTOTYPE__.state.layers.town.south,
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      callout: document.querySelector('.mapping-callout[data-callout-key="south"] .callout-action')?.textContent,
      saveStatus: document.querySelector('#saveStatus')?.textContent.trim()
    })`);
    assert(info.status.includes("映射已确认") && info.mapping === "zSkill" && info.dirty, "Confirming should write zSkill into town.south and mark dirty");
    assert(info.callout === "基础技能" && info.saveStatus.includes("未保存修改"), "Callout and save state should follow the confirmed new action");
    return "town.south → 技能; pending confirms into the custom 01 workspace and updates its callout";
  });

  await step("C 互动：列表末端保留并可直接选择为新映射", async () => {
    await click('.ctrl-btn[data-key="dpad-up"]');
    await click('[data-action-tile="interact"]');
    const pending = await evaluate(`({
      preview: document.querySelector('.action-chip b')?.textContent,
      meta: document.querySelector('.action-chip small')?.textContent
    })`);
    assert(pending.preview === "互动" && pending.meta === "游戏动作", "C: 互动 should be selectable with its own meta");
    await click('[data-op="confirm"]');
    const info = await evaluate(`({
      mapping: window.__DNF_PROTOTYPE__.state.layers.town['dpad-up'],
      callout: document.querySelector('.mapping-callout[data-callout-key="dpad-up"] .callout-action')?.textContent,
      count: Object.keys(window.__DNF_PROTOTYPE__.state.layers.town).length
    })`);
    assert(info.mapping === "interact" && info.callout === "互动", "C: 互动 should be assignable and shown in the callout");
    return "互动 selected and confirmed on dpad-up; callout reads 互动";
  });

  await step("输入录制：激活、点击实体按键、退出录制并选中", async () => {
    await click('[data-op="record"]');
    assert(await evaluate("!!document.querySelector('.record-banner')"), "Record banner should appear");
    await click('.ctrl-btn[data-key="north"]');
    const info = await evaluate(`({
      recording: window.__DNF_PROTOTYPE__.state.recording,
      banner: !!document.querySelector('.record-banner'),
      key: window.__DNF_PROTOTYPE__.state.selectedKey,
      picked: document.querySelector('.stage-picked')?.textContent || ''
    })`);
    assert(info.recording === false && !info.banner, "Recording should end after pressing a key");
    assert(info.key === "north" && info.picked.includes("△"), "Selected key should become north / △");
    return "recorded △";
  });

  await step("清除当前按键映射与取消待确认", async () => {
    await click('.ctrl-btn[data-key="north"]');
    await click('[data-op="clear"]');
    const info = await evaluate(`({
      mapping: window.__DNF_PROTOTYPE__.state.layers.town.north,
      status: document.querySelector('#mappingStatus')?.textContent.trim(),
      save: document.querySelector('#saveStatus')?.textContent.trim(),
      callout: Boolean(document.querySelector('.mapping-callout[data-callout-key="north"]'))
    })`);
    assert(info.mapping === undefined, "town.north should be cleared");
    assert(info.status.includes("未映射") && info.save.includes("未保存修改") && !info.callout, "Cleared key should read unmapped and lose its callout");
    return "town.north cleared";
  });

  await step("A 每个配置层都可选择全部游戏动作：按住层显示完整两级菜单，并可映射集合内动作", async () => {
    for (const layerId of ["l1", "l2", "r1", "r2"]) {
      await click(`[data-layer="${layerId}"]`);
      const top = await evaluate(`({
        active: window.__DNF_PROTOTYPE__.state.selectedLayer,
        topNames: [...document.querySelectorAll('.action-grid .action-tile .action-name')].map((el) => el.textContent.trim()),
        individual: document.querySelectorAll('[data-action-tile]').length,
        collections: document.querySelectorAll('[data-action-collection]').length,
        headMeta: document.querySelector('.actions-card .head-meta')?.textContent.trim() || '',
        dotSwitch: Boolean(document.querySelector('.actions-card [data-op="toggle-action-mapped-dots"]')),
        libraryCount: window.DNF_DATA.GENERAL_ACTIONS.length,
        contextTitle: document.querySelector('.action-context b')?.textContent
      })`);
      assert(top.active === layerId && top.individual === 12 && top.collections === 4 && top.libraryCount === 88 && top.headMeta === "" && top.dotSwitch, "A: " + layerId + " should expose the full 12 + 4 top-level menu for all 88 actions with the dot switch in the header");
      assert(JSON.stringify(top.topNames) === JSON.stringify(EXPECTED_TOP_LEVEL_NAMES) && top.contextTitle === "全部游戏动作", "A: " + layerId + " menu order / title should match the full action menu");
    }
    await click('[data-layer="l1"]');
    await click('.ctrl-btn[data-key="south"]');
    assert((await evaluate("document.querySelectorAll('.mapping-callout').length")) === 6, "L1 should keep its six default mappings");
    await click('[data-action-collection="skills"]');
    await waitFor(async () => evaluate("document.querySelectorAll('.action-grid [data-action-tile]').length === 13"));
    await click('[data-action-tile="upperSkill3"]');
    await click('[data-op="confirm"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.layers.l1.south")) === "upperSkill3", "A: L1.south should be able to select upperSkill3 from the 技能 submenu");
    assert((await evaluate("document.querySelector('.mapping-callout[data-callout-key=\"south\"] .callout-action')?.textContent")) === "扩展技3" && (await evaluate("document.querySelector('.mapping-callout[data-callout-key=\"south\"]')?.getAttribute('title') || ''")).includes("扩展技能3"), "V2.8 A: the L1 callout uses the four-character alias 扩展技3 while its tooltip preserves the full 扩展技能3 action name");
    await click('[data-op="action-back"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === null"));
    await click('[data-layer="r2"]');
    await click('.ctrl-btn[data-key="south"]');
    await click('[data-action-collection="extension"]');
    await waitFor(async () => evaluate("document.querySelectorAll('.action-grid [data-action-tile]').length === 16"));
    await click('[data-action-tile="keyF1"]');
    await click('[data-op="confirm"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.layers.r2.south")) === "keyF1", "A: R2.south should be able to select F1 from the 扩展按键 submenu using keyF1");
    assert((await evaluate("document.querySelector('.mapping-callout[data-callout-key=\"south\"] .callout-action')?.textContent")) === "F1", "A: R2 callout should show F1 after selecting it from the submenu");
    await click('[data-op="action-back"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === null"));
    return "L1/L2/R1/R2 all expose the same 12 + 4 top-level menu for 88 actions; L1 and R2 can select actions from 技能 / 扩展按键 submenus";
  });

  await step("城镇中 / 副本中独立键位：同键可设不同动作；恢复只影响当前层", async () => {
    await click('[data-layer="town"]');
    await click('.ctrl-btn[data-key="east"]');
    const before = await evaluate(`({
      town: window.__DNF_PROTOTYPE__.state.layers.town.east,
      dungeon: window.__DNF_PROTOTYPE__.state.layers.dungeon.east
    })`);
    assert(before.town === "escMenu" && before.dungeon === "buff", "Town and dungeon should start from the backup's independent east mappings");
    await click('[data-action-tile="interact"]');
    await click('[data-op="confirm"]');
    let values = await evaluate(`({
      town: window.__DNF_PROTOTYPE__.state.layers.town.east,
      dungeon: window.__DNF_PROTOTYPE__.state.layers.dungeon.east
    })`);
    assert(values.town === "interact" && values.dungeon === "buff", "Editing town must not touch dungeon");
    await click('[data-layer="dungeon"]');
    const info = await evaluate(`({
      active: document.querySelector('.layer-item.is-active')?.dataset.layer,
      preview: document.querySelector('.action-chip b')?.textContent,
      status: document.querySelector('#mappingStatus')?.textContent.trim()
    })`);
    assert(info.active === "dungeon" && info.preview === "Buff/通用" && info.status.includes("映射已确认"), "Dungeon should keep its own Buff/通用 mapping");
    await click('[data-action-tile="jump"]');
    await click('[data-op="confirm"]');
    values = await evaluate(`({
      town: window.__DNF_PROTOTYPE__.state.layers.town.east,
      dungeon: window.__DNF_PROTOTYPE__.state.layers.dungeon.east
    })`);
    assert(values.town === "interact" && values.dungeon === "jump", "Town and dungeon should now hold different actions for the same key");
    await click('[data-layer="town"]');
    await click('[data-op="reset-layer"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"do-reset\"]')"));
    const modal = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent,
      body: document.querySelector('.modal-body')?.textContent || ''
    })`);
    assert(modal.title.includes("恢复「城镇中」默认值"), "Reset modal title unexpected: " + modal.title);
    assert(modal.body.includes("键位各自独立") && modal.body.includes("此次只影响「城镇中」"), "Reset dialog should explain independent layers and current-layer scope");
    await click('[data-op="do-reset"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));
    const after = await evaluate(`(() => {
      const s = window.__DNF_PROTOTYPE__.state;
      return {
        town: s.layers.town, dungeonEast: s.layers.dungeon.east,
        townCount: Object.keys(s.layers.town).length, dungeonCount: Object.keys(s.layers.dungeon).length,
        dirty: s.dirty, active: s.selectedLayer
      };
    })()`);
    assert(after.town.east === "escMenu" && after.town.south === "enterConfirm" && after.town.north === "mouseRight" && after.town.l3 === undefined && after.town["dpad-up"] === undefined, "Town should be restored to the new backup-derived layer default");
    assert(after.dungeonEast === "jump" && after.dungeonCount === 9, "Resetting town must not change dungeon");
    assert(after.townCount === 8 && after.dirty === true, "Town should have 8 backup-derived default mappings and remain dirty after reset");
    return "town.east=互动 vs dungeon.east=跳跃; reset restored town to the 8 backup defaults only (east escMenu, south enterConfirm, north mouseRight)";
  });

  await step("控制器选择：顶栏恢复手柄类型，独立热保存，线稿、字形、扳机名称与前/后肩键标记同步", async () => {
    await click('[data-layer="r1"]');
    await click('.ctrl-btn[data-key="south"]');
    assert((await evaluate("document.querySelectorAll('.mapping-callout').length")) === 3, "R1 should show 3 callouts on PlayStation");
    const deviceGuardBefore = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        dirty: p.state.dirty, activeId: p.state.activeSchemeId,
        layers: JSON.stringify(p.state.layers),
        deviceSelect: Boolean(document.querySelector('#deviceSelect')),
        deviceLabels: [...document.querySelectorAll('.global-field > span')].map((el) => el.textContent.trim()),
        storedDevice: window.localStorage.getItem('dnf.preferredDevice'),
        activeHasDevice: Object.prototype.hasOwnProperty.call(p.getActiveScheme().data, 'device'),
        snapshotKeys: Object.keys(p.getSnapshot())
      };
    })()`);
    assert(deviceGuardBefore.deviceSelect && deviceGuardBefore.deviceLabels.includes("手柄类型"), "V2.0 rollback: the 手柄类型 selector and its label must be restored in the topbar; got labels " + deviceGuardBefore.deviceLabels.join("/"));
    assert(!deviceGuardBefore.activeHasDevice && !deviceGuardBefore.snapshotKeys.includes("device") && !deviceGuardBefore.snapshotKeys.includes("native"), "V2.0 save boundary: scheme snapshots must not contain device or native; got " + deviceGuardBefore.snapshotKeys.join(","));
    await setSelect("#deviceSelect", "xbox");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'xbox' && document.querySelector('.controller-photo')?.naturalWidth > 0"));
    const xbox = await evaluate(`({
      device: window.__DNF_PROTOTYPE__.state.device,
      model: document.querySelector('.stage-layout')?.textContent.trim(),
      photo: document.querySelector('.controller-photo')?.getAttribute('src'),
      hotspots: document.querySelectorAll('.ctrl-hotspot[data-key]').length,
      triggerLabels: [...document.querySelectorAll('.ctrl-hotspot.kind-trigger')].map((el) => el.dataset.layerLabel),
      calloutKeys: [...document.querySelectorAll('.mapping-callout .callout-key')].map((el) => el.textContent),
      holdNames: [...document.querySelectorAll('.layer-item[data-layer]')].slice(-4).map((el) => el.querySelector('.layer-copy b')?.textContent),
      picked: document.querySelector('.stage-picked b')?.textContent,
      storedDevice: window.localStorage.getItem('dnf.preferredDevice')
    })`);
    assert(xbox.photo === "assets/controllers/xbox.png" && xbox.hotspots === 17 && xbox.calloutKeys.length === 3, "Xbox should keep 17 hotspots and 3 callouts on R1");
    assert(xbox.triggerLabels.join("|") === "后 LT|前 LB|后 RT|前 RB", "Xbox shoulder labels should adapt: " + xbox.triggerLabels.join("|"));
    assert(xbox.model.includes("Xbox Wireless") && xbox.holdNames.join(",") === "按住 LB 时,按住 LT 时,按住 RB 时,按住 RT 时" && xbox.picked === "A", "Xbox model, hold layer names and key glyphs should update");
    assert(xbox.storedDevice === "xbox", "V2.0 rollback: choosing Xbox must immediately hot-save dnf.preferredDevice; got " + xbox.storedDevice);
    await setSelect("#deviceSelect", "switch");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'switch' && document.querySelector('.controller-photo')?.getAttribute('src') === 'assets/controllers/switch.png' && document.querySelector('.controller-photo')?.naturalWidth > 0"));
    const sw = await evaluate(`({
      device: window.__DNF_PROTOTYPE__.state.device,
      model: document.querySelector('.stage-layout')?.textContent.trim(),
      hotspots: document.querySelectorAll('.ctrl-hotspot[data-key]').length,
      triggerLabels: [...document.querySelectorAll('.ctrl-hotspot.kind-trigger')].map((el) => el.dataset.layerLabel),
      calloutKeys: [...document.querySelectorAll('.mapping-callout .callout-key')].map((el) => el.textContent),
      holdNames: [...document.querySelectorAll('.layer-item[data-layer]')].slice(-4).map((el) => el.querySelector('.layer-copy b')?.textContent),
      picked: document.querySelector('.stage-picked b')?.textContent,
      storedDevice: window.localStorage.getItem('dnf.preferredDevice')
    })`);
    assert(sw.hotspots === 17 && sw.calloutKeys.length === 3, "Switch should keep 17 hotspots and 3 callouts on R1");
    assert(sw.triggerLabels.join("|") === "后 ZL|前 L|后 ZR|前 R", "Switch same-side shoulders should carry explicit 后/前 labels, got " + sw.triggerLabels.join("|"));
    assert(sw.model.includes("Switch Pro") && sw.holdNames.join(",") === "按住 L 时,按住 ZL 时,按住 R 时,按住 ZR 时" && sw.picked === "B", "Switch model, hold layer names and key glyphs should update");
    assert(sw.storedDevice === "switch", "V2.0 rollback: choosing Switch must overwrite the hot-saved controller preference; got " + sw.storedDevice);
    await setSelect("#deviceSelect", "playstation");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'playstation' && window.localStorage.getItem('dnf.preferredDevice') === 'playstation'"));
    const deviceGuardAfter = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        dirty: p.state.dirty, activeId: p.state.activeSchemeId,
        layers: JSON.stringify(p.state.layers),
        snapshotKeys: Object.keys(p.getSnapshot()),
        storedDevice: window.localStorage.getItem('dnf.preferredDevice'),
        sidebarName: document.querySelector('#sidebarDeviceName')?.textContent.trim() || ''
      };
    })()`);
    assert(deviceGuardBefore.dirty === deviceGuardAfter.dirty && deviceGuardBefore.activeId === deviceGuardAfter.activeId && deviceGuardBefore.layers === deviceGuardAfter.layers, "V2.0 rollback: changing the selected controller must not edit mapping layers, the active scheme or its dirty flag");
    assert(deviceGuardBefore.storedDevice === "playstation" && deviceGuardAfter.storedDevice === "playstation" && deviceGuardAfter.sidebarName === "PlayStation" && deviceGuardAfter.snapshotKeys.includes("layers") && !deviceGuardAfter.snapshotKeys.includes("device") && !deviceGuardAfter.snapshotKeys.includes("native"), "V2.0 rollback/save boundary: the selector hot-saves dnf.preferredDevice and updates the sidebar, but never enters scheme snapshots");
    return "topbar 手柄类型 restored; Xbox/Switch/PlayStation update PNGs, labels, sidebar and hot-saved preference without dirtying or entering scheme snapshots";
  });

  await step("D 轮盘三栏、1–8 数字方向、双击按住文案、入口竖列与 HUD 移除", async () => {
    await click('[data-page="wheel"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'wheel'"));
    const layout = await evaluate(`(() => {
      const rect = (selector) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      };
      const page = document.querySelector('.page');
      const badges = [...document.querySelectorAll('.page-head-side .page-head-badge')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim());
      const pickStyle = (cs) => ({ fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, letterSpacing: cs.letterSpacing, color: cs.color, fill: cs.fill });
      const tipSpans = [...document.querySelectorAll('.stage-tip-main > span')];
      const wheelHost = rect('#wheelHost');
      const stageCard = rect('.wheel-stage-card');
      const stage = rect('.wheel-stage');
      return {
        page: page?.dataset.page,
        segments: document.querySelectorAll('.wheel-seg').length,
        previewing: window.__DNF_PROTOTYPE__.state.wheel.previewing,
        entry: rect('.wheel-entry-card'), reset: rect('.wheel-reset-card'), stageCard, library: rect('.wheel-library-card'),
        top: rect('.wheel-top-grid'), wheelHost, stage,
        triggers: [...document.querySelectorAll('.wheel-entry-list .trigger-tile')].map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }),
        libraryCount: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length,
        libraryNames: [...document.querySelectorAll('.wheel-library-card [data-wheel-function] .action-name')].map((el) => el.textContent.trim()),
        libraryTitle: document.querySelector('.wheel-library-card .card-head h2')?.textContent.trim(),
        libraryHeadMeta: document.querySelector('.wheel-library-card .head-meta')?.textContent.trim() || '',
        itemCollection: (() => {
          const tile = document.querySelector('.wheel-library-card [data-action-collection="items"]');
          const grid = tile?.closest('.action-grid');
          if (!tile) return null;
          return {
            name: tile.querySelector('.action-name')?.textContent.trim() || '',
            meta: tile.querySelector('.action-meta')?.textContent.trim() || '',
            first: grid?.firstElementChild === tile
          };
        })(),
        wheelDotSwitch: (() => {
          const btn = document.querySelector('.wheel-library-card [data-op="toggle-wheel-mapped-dots"]');
          if (!btn) return null;
          return {
            checked: btn.getAttribute('aria-checked'),
            ariaLabel: btn.getAttribute('aria-label') || '',
            label: btn.closest('.head-switch')?.querySelector('.head-switch-label')?.textContent.trim() || ''
          };
        })(),
        selectedName: document.querySelector('.wheel-library-card .action-tile.is-selected .action-name')?.textContent.trim(),
        contextTitle: document.querySelector('.wheel-library-context b')?.textContent.replace(/\\s+/g, ' ').trim(),
        hasContextSmall: Boolean(document.querySelector('.wheel-library-context small')),
        activeTrigger: window.__DNF_PROTOTYPE__.state.wheel.activeTrigger,
        directions: [...document.querySelectorAll('.wheel-direction-num')].map((el) => el.textContent.trim()),
        directionFontSizes: [...document.querySelectorAll('.wheel-direction-num')].map((el) => parseFloat(getComputedStyle(el).fontSize)),
        directionRenderedHeights: [...document.querySelectorAll('.wheel-direction-num')].map((el) => el.getBoundingClientRect().height),
        directionRects: [...document.querySelectorAll('.wheel-direction-num')].map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        }),
        directionTransforms: [...document.querySelectorAll('.wheel-direction-num')].map((el) => el.getAttribute('transform') || ''),
        centerLabel: document.querySelector('.wheel-center-small')?.textContent.trim(),
        holdLabel: document.querySelector('.btn-hold .hold-copy b')?.textContent.trim(),
        centerHint: document.querySelector('.wheel-center-hint')?.textContent.trim(),
        centerStyles: ['.wheel-center-small', '.wheel-center-hint'].map((selector) => pickStyle(getComputedStyle(document.querySelector(selector)))),
        stageTip: document.querySelector('.stage-tip')?.textContent.replace(/\\s+/g, ' ').trim(),
        tipSpanTexts: tipSpans.map((el) => el.textContent.trim()),
        tipSpanStyles: tipSpans.map((el) => pickStyle(getComputedStyle(el))),
        entryBody: rect('.wheel-entry-body'),
        librarySearch: rect('.wheel-search-tools'),
        libraryContext: rect('.wheel-library-context'),
        topbar: rect('.topbar'),
        brand: rect('.brand'),
        globalTitle: rect('.global-title'),
        tempBtn: rect('#tempSaveBtn'),
        tempState: rect('#tempSaveState'),
        windowClose: rect('#windowCloseBtn'),
        stickCreditStyle: (() => {
          const el = document.querySelector('.stick-head .credit-badge');
          if (!el) return null;
          const cs = getComputedStyle(el);
          const b = el.getBoundingClientRect();
          return {
            text: el.textContent.replace(/\\s+/g, ' ').trim(),
            fontSize: cs.fontSize, fontWeight: cs.fontWeight, height: Number(b.height.toFixed(1)),
            padding: cs.padding, radius: cs.borderRadius
          };
        })(),
        pageDescription: document.querySelector('.page-head p')?.textContent.replace(/\\s+/g, ' ').trim(),
        entryRules: [...document.querySelectorAll('.wheel-entry-card .wheel-rules span')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        stickBadge: document.querySelector('.stick-head .head-badge')?.textContent.trim() || '',
        libraryMetas: [...document.querySelectorAll('.wheel-library-card [data-wheel-function]')].map((el) => ({
          id: el.dataset.wheelFunction,
          meta: el.querySelector('.action-meta')?.textContent.trim(),
          expected: window.DNF_DATA.ACTION_LIBRARY[el.dataset.wheelFunction]?.meta
        })),
        libraryBadges: Object.fromEntries([...document.querySelectorAll('.wheel-library-card [data-wheel-function]')]
          .map((el) => [el.dataset.wheelFunction, el.querySelector('.tile-wheel-badge')?.textContent.trim() || ''])
          .filter(([, badge]) => badge)),
        mappedDots: [...document.querySelectorAll('.wheel-library-card [data-wheel-function]')]
          .filter((el) => el.querySelector('.tile-mapped-dot'))
          .map((el) => el.dataset.wheelFunction),
        mappedDot: (() => {
          const dot = document.querySelector('[data-wheel-function="bag"] .tile-mapped-dot');
          if (!dot) return null;
          const dr = dot.getBoundingClientRect();
          const tr = dot.closest('.action-tile').getBoundingClientRect();
          const cs = getComputedStyle(dot);
          return {
            width: dr.width, height: dr.height,
            centerFromRight: tr.right - (dr.left + dr.width / 2), centerFromBottom: tr.bottom - (dr.top + dr.height / 2),
            rightGap: tr.right - dr.right, bottomGap: tr.bottom - dr.bottom,
            borderRadius: cs.borderRadius, boxShadow: cs.boxShadow,
            backgroundColor: cs.backgroundColor, backgroundImage: cs.backgroundImage,
            borderTopWidth: parseFloat(cs.borderTopWidth), pseudoContent: getComputedStyle(dot, '::after').content
          };
        })(),
        readout: rect('.wheel-readout'),
        clearKeyBtn: (() => {
          const btn = document.querySelector('#wheelClearKeyBtn');
          if (!btn) return null;
          return { text: btn.textContent.replace(/\\s+/g, ' ').trim(), disabled: btn.disabled, insideReadout: Boolean(btn.closest('.wheel-readout')), rect: rect('#wheelClearKeyBtn') };
        })(),
        clearAllBtn: (() => {
          const btn = document.querySelector('#wheelClearAllBtn');
          if (!btn) return null;
          return { text: btn.textContent.replace(/\\s+/g, ' ').trim(), disabled: btn.disabled, rect: rect('#wheelClearAllBtn') };
        })(),
        backdrop: rect('.wheel-backdrop'),
        currentBadge: document.querySelector('.wheel-library-card .action-tile.is-selected .tile-wheel-badge')?.textContent.trim() || '',
        currentHasCheck: Boolean(document.querySelector('.wheel-library-card .action-tile.is-selected .tile-check')),
        slotRows: document.querySelectorAll('.wheel-slot').length,
        slotSection: Boolean(document.querySelector('.slot-section')),
        hudSlot: Boolean(document.querySelector('.wheel-page .hud-slot')),
        floatingHud: Boolean(document.querySelector('.wheel-page .floating-hud')),
        stageFoot: Boolean(document.querySelector('.wheel-stage-foot')),
        wheelMouse: Boolean(document.querySelector('.wheel-page [data-flag="mouse"]')),
        wheelSpeed: Boolean(document.querySelector('.wheel-page input[data-param="mouseSpeed"]')),
        wheelClick: Boolean(document.querySelector('.wheel-page input[data-param="click"]')),
        wheelL3r3: Boolean(document.querySelector('.wheel-page [data-flag="l3r3"]')),
        resetLabel: document.querySelector('[data-op="reset-wheel"] span')?.textContent.trim(),
        resetStats: document.querySelector('.wheel-reset-card .status-stats')?.textContent.replace(/\\s+/g, ' ').trim(),
        badges, pageClient: page.clientHeight, pageScroll: page.scrollHeight,
        topBottom: rect('.wheel-top-grid').bottom, stickTop: rect('.stick-card').top, statusBar: rect('.status-bar'),
        containsWheel: wheelHost.left >= stage.left && wheelHost.right <= stage.right && wheelHost.top >= stage.top && wheelHost.bottom <= stage.bottom,
        containsInCard: wheelHost.left >= stageCard.left && wheelHost.right <= stageCard.right && wheelHost.top >= stageCard.top && wheelHost.bottom <= stageCard.bottom,
        stageOverflow: document.querySelector('.wheel-stage-card').scrollHeight > document.querySelector('.wheel-stage-card').clientHeight + 1
      };
    })()`);
    assert(layout.page === "wheel" && layout.segments === 8 && layout.previewing === false, "Wheel page should contain 8 segments and start with preview hidden");
    assert(layout.entry && layout.stageCard && layout.library && layout.entry.right < layout.stageCard.left && layout.stageCard.right < layout.library.left, "D: wheel page must use left entry column / centre preview / right function library");
    assert(layout.reset && layout.reset.top >= layout.entry.bottom - 0.5 && Math.abs(layout.reset.left - layout.entry.left) < 1 && Math.abs(layout.reset.right - layout.entry.right) < 1, "D: the wheel reset card must sit directly below the vertical entry list");
    assert(layout.triggers.length === 4 && layout.triggers.every((row, index) => Math.abs(row.left - layout.triggers[0].left) < 1 && (index === 0 || row.top > layout.triggers[index - 1].top)) , "D: four trigger entries must be stacked vertically");
    assert(layout.libraryCount === 41 && JSON.stringify(layout.libraryNames) === JSON.stringify(EXPECTED_COLLECTIONS.system), "E: right-hand library must expose exactly the 41 system functions in order");
    assert(layout.itemCollection && layout.itemCollection.first && layout.itemCollection.name === "道具" && layout.itemCollection.meta === "映射猫头鹰一键使用仓库", "V2.0 follow-up: the 道具 collection tile must be the first wheel-library entry with the annotation 映射猫头鹰一键使用仓库; got " + JSON.stringify(layout.itemCollection));
    assert(layout.libraryTitle === "选择系统功能", "E: the right-hand card title must be 选择系统功能, got " + layout.libraryTitle);
    assert(layout.libraryHeadMeta === "" && layout.wheelDotSwitch && layout.wheelDotSwitch.checked === "true" && layout.wheelDotSwitch.label === "映射提示" && layout.wheelDotSwitch.ariaLabel.includes("任意"), "Wheel system-function header must remove the 41-item count and show an on-by-default 映射提示 switch");
    assert(layout.contextTitle === "左上角显示选择方向，右下角显示是否设置" && layout.hasContextSmall === false && layout.activeTrigger === "l1", "C: library note must be replaced by the top-left direction / bottom-right mapped explanation, got " + layout.contextTitle);
    assert(layout.selectedName === "结束游戏" && layout.currentBadge === "1" && layout.currentHasCheck, "E: the new default L1 direction 1 is 结束游戏, so its tile must show direction number 1 and the current check");
    const expectedBadges = Object.fromEntries(EXPECTED_DEFAULT_CONFIG.wheel.slotsByTrigger.l1.map((id, index) => [id, String(index + 1)]).filter(([id]) => id));
    assert(stableStringify(layout.libraryBadges) === stableStringify(expectedBadges), "E: the new per-trigger L1 default must show badges only for its six populated directions");
    assert(layout.libraryMetas.every((item) => item.meta && !item.meta.includes("已映射") && !item.meta.includes("当前方向")), "C: mapped library tiles must not use 已映射/当前方向 text");
    assert(JSON.stringify(layout.directions) === JSON.stringify(["1", "2", "3", "4", "5", "6", "7", "8"]) && layout.directionFontSizes.every((size) => size >= 11.2 && size <= 12.5) && layout.directionRenderedHeights.every((size) => size >= 13.5 && size <= 17) && layout.directionTransforms.every((value) => value === ""), "C: wheel must show upright, slightly enlarged numbers 1–8 outside the wheel, clockwise from top; css=" + layout.directionFontSizes.join("/") + " rendered=" + layout.directionRenderedHeights.map((n) => n.toFixed(1)).join("/"));
    assert(layout.directionRects.every((rect) => rect.top >= layout.stage.top - 0.5 && rect.bottom <= layout.stage.bottom + 0.5), "B/C: all outer direction numbers must stay inside the preview's vertical limits");
    assert(layout.tipSpanTexts.length === 5 && layout.tipSpanStyles.every((style) => stableStringify(style) === stableStringify(layout.tipSpanStyles[0])), "A: every segment of the preview tip must use the same font family, size, weight, spacing and color");
    assert(layout.centerLabel === "双击按住" && layout.centerHint === "松开隐藏" && stableStringify(layout.centerStyles[0]) === stableStringify(layout.centerStyles[1]), "B: wheel center should read the shortened 双击按住 / 松开隐藏 with identical typography");
    assert(layout.holdLabel === "双击并按住", "Only the wheel image center copy changes; the top trigger button keeps the full 双击并按住 wording for the double-click-hold interaction");
    assert(layout.stageTip.startsWith("右摇杆八方向选择") && layout.stageTip.endsWith("摇杆选择后松开摇杆运行") && layout.stageTip.includes("移动摇杆选择功能区域"), "V2.7 B: preview tip must lead with 右摇杆八方向选择, explain 移动摇杆选择功能区域 and end with 摇杆选择后松开摇杆运行; got " + layout.stageTip);
    assert(layout.pageDescription.includes("双击并按住") && layout.pageDescription.includes("松手即可运行"), "B: page description should explain the double-click-hold → choose → release flow");
    assert(layout.entryRules.length === 2 && !layout.entryRules.some((text) => text.includes("右摇杆八方向选择")), "A: the left entry card must remove 右摇杆八方向选择; rules=" + layout.entryRules.join(" / "));
    assert(!layout.badges.some((text) => text.includes("右摇杆八方向选择")), "A: the duplicate page-header ghost badge should also be removed; only the B preview tip keeps the phrase");
    assert(layout.stickBadge === "", "D: the stick card header badge must be deleted");
    assert(layout.libraryMetas.length === 41 && layout.libraryMetas.every((item) => item.meta === item.expected), "C: mapped right-side tiles must keep the original button/function meta instead of direction words");
    assert(layout.slotRows === 0 && !layout.slotSection, "E: the old slot-content area must be removed; the right card is library-only");
    assert(!layout.hudSlot && !layout.floatingHud && !layout.stageFoot, "A/B: wheel preview must no longer contain the floating HUD or HUD caption");
    assert(!layout.wheelMouse && !layout.wheelSpeed && !layout.wheelClick && !layout.wheelL3r3, "V2.0 follow-up A: right-stick mouse, mouse speed, click duration and L3+R3 controls must not remain on the wheel stick card");
    assert(layout.wheelHost.width >= 460 && layout.wheelHost.width <= 500 && Math.abs(layout.wheelHost.width - layout.wheelHost.height) < 1.5, "B/M: the compact stick row releases height to the wheel preview, which should stay square and fit within its 500px cap; measured " + layout.wheelHost.width.toFixed(1) + "px");
    assert(layout.readout && layout.readout.top >= layout.backdrop.bottom - 0.5 && layout.readout.bottom > layout.backdrop.bottom && layout.stage.right - layout.readout.right >= 8 && layout.stage.right - layout.readout.right <= 16 && layout.stage.bottom - layout.readout.bottom >= 6 && layout.stage.bottom - layout.readout.bottom <= 14, "B: direction readout must move to the preview's bottom-right corner without covering the wheel or leaving the stage");
    assert(layout.clearKeyBtn && layout.clearKeyBtn.text === "清除按键" && layout.clearKeyBtn.disabled === false && layout.clearKeyBtn.insideReadout, "A: the current-direction readout must contain an enabled 清除按键 button by default");
    assert(layout.clearAllBtn && layout.clearAllBtn.text === "清空轮盘" && layout.clearAllBtn.disabled === false, "A: the wheel preview must contain an enabled 清空轮盘 button by default");
    assert(layout.clearAllBtn.rect && layout.clearAllBtn.rect.left - layout.stage.left >= 8 && layout.clearAllBtn.rect.left - layout.stage.left <= 20 && layout.stage.bottom - layout.clearAllBtn.rect.bottom >= 6 && layout.stage.bottom - layout.clearAllBtn.rect.bottom <= 14 && layout.clearAllBtn.rect.top >= layout.backdrop.bottom - 0.5 && layout.clearAllBtn.rect.right < layout.wheelHost.left, "A: 清空轮盘 must sit at the preview's bottom-left corner without covering the wheel and stay inside the stage");
    assert(layout.containsWheel && layout.containsInCard && !layout.stageOverflow, "Wheel must stay fully visible inside the preview stage and its card");
    const expectedMappedDots = [...new Set(Object.values(EXPECTED_DEFAULT_CONFIG.wheel.slotsByTrigger).flat().filter(Boolean))]
      .filter((id) => layout.libraryMetas.some((item) => item.id === id)).sort();
    assert(layout.mappedDots.length === 25 && JSON.stringify(layout.mappedDots.slice().sort()) === JSON.stringify(expectedMappedDots), "D: the new default must light bottom-right dots on the 25 unique top-level system functions mapped across all four triggers (item6 lives in the 道具 submenu); actual=" + layout.mappedDots.length + " [" + layout.mappedDots.slice().sort().join(",") + "] expected=[" + expectedMappedDots.join(",") + "]");
    assert(layout.mappedDot && layout.mappedDot.width >= 8.5 && layout.mappedDot.width <= 9.5 && Math.abs(layout.mappedDot.width - layout.mappedDot.height) < 0.2 && layout.mappedDot.centerFromRight >= 14 && layout.mappedDot.centerFromRight <= 16 && layout.mappedDot.centerFromBottom >= 14 && layout.mappedDot.centerFromBottom <= 16 && layout.mappedDot.rightGap >= 9.5 && layout.mappedDot.rightGap <= 10.5 && layout.mappedDot.bottomGap >= 9.5 && layout.mappedDot.bottomGap <= 10.5 && layout.mappedDot.borderRadius === "50%" && layout.mappedDot.borderTopWidth === 0 && layout.mappedDot.backgroundColor !== "rgba(0, 0, 0, 0)" && layout.mappedDot.backgroundImage === "none" && layout.mappedDot.boxShadow !== "none" && layout.mappedDot.pseudoContent === "none", "B: mapped dot must be only a filled solid inner circle at the same bottom-right centre, with strong glow but no outer ring or pseudo element; got " + JSON.stringify(layout.mappedDot));
    assert(layout.pageScroll === layout.pageClient && layout.stickTop > layout.topBottom && layout.statusBar.height === 56, "Wheel page should fit at 1600×1000; stick feel moves below the larger top area and the bottom bar stays 56px");
    assert(layout.entryBody && layout.librarySearch && Math.abs(layout.stage.top - layout.entryBody.top) <= 0.6 && Math.abs(layout.stage.top - layout.librarySearch.top) <= 6, "Wheel stage must share the left content top and align with the right-hand search toolbar (the right context row now sits below the search field); got stage " + (layout.stage && layout.stage.top) + " / left " + (layout.entryBody && layout.entryBody.top) + " / search " + (layout.librarySearch && layout.librarySearch.top) + " / context " + (layout.libraryContext && layout.libraryContext.top));
    const topbarCentres = [layout.brand, layout.globalTitle, layout.tempBtn, layout.windowClose].filter(Boolean).map((item) => item.cy);
    assert(topbarCentres.length === 4 && Math.max(...topbarCentres) - Math.min(...topbarCentres) <= 0.6, "V1.23 C: 临时保存, the X close button and the left topbar groups must share the same vertical centre; got " + JSON.stringify({ brand: layout.brand && layout.brand.cy, global: layout.globalTitle && layout.globalTitle.cy, temp: layout.tempBtn && layout.tempBtn.cy, close: layout.windowClose && layout.windowClose.cy }));
    assert(layout.tempState && layout.tempBtn && layout.topbar && layout.tempState.top >= layout.tempBtn.bottom - 0.5 && layout.tempState.bottom <= layout.topbar.bottom + 0.5, "V1.23 C: the 临时保存 status text must sit below its button and stay inside the topbar without pushing the button upward; got " + JSON.stringify({ temp: layout.tempBtn, state: layout.tempState, bar: layout.topbar }));
    assert(layout.stickCreditStyle === null, "V2.7: the 摇杆手感 card must no longer carry the hit-vibration function creator credit; got " + JSON.stringify(layout.stickCreditStyle));
    assert(layout.resetLabel === "恢复当前挡位默认" && layout.resetStats.includes("已配置 6 个方向"), "V2.0 A: the new default L1 has six populated directions; got " + layout.resetLabel);
    assert(layout.badges.some((text) => text.includes("41 项系统功能") && text.includes("6 项道具")), "Header should reflect 41 system functions plus the 6 newly assignable item functions");

    const wheelMetrics = await evaluate(`(() => {
      const host = document.querySelector('#wheelHost').getBoundingClientRect();
      const cx = host.left + host.width / 2;
      const cy = host.top + host.height / 2;
      const scale = host.width / 360;
      const allSegments = [...document.querySelectorAll('.wheel-seg')].map((seg) => {
        const iconEl = seg.querySelector('.wheel-seg-icon');
        const labelEl = seg.querySelector('.wheel-seg-short');
        if (!iconEl || !labelEl) return { empty: true, iconMissing: !iconEl, labelMissing: !labelEl };
        const icon = iconEl.getBoundingClientRect();
        const label = labelEl.getBoundingClientRect();
        const left = Math.min(icon.left, label.left);
        const right = Math.max(icon.right, label.right);
        const top = Math.min(icon.top, label.top);
        const bottom = Math.max(icon.bottom, label.bottom);
        const labelR = Math.hypot((label.left + label.right) / 2 - cx, (label.top + label.bottom) / 2 - cy) / scale;
        return {
          empty: false,
          name: labelEl.textContent,
          groupR: Math.hypot((left + right) / 2 - cx, (top + bottom) / 2 - cy) / scale,
          labelR,
          labelHalfSpan: Math.max(label.width, label.height) / 2 / scale,
          iconR: Math.hypot((icon.left + icon.right) / 2 - cx, (icon.top + icon.bottom) / 2 - cy) / scale
        };
      });
      const segments = allSegments.filter((item) => !item.empty);
      const toggle = document.querySelector('.stick-row-one .param-toggle').getBoundingClientRect();
      const stepper = document.querySelector('.stick-row-one .param-stepper').getBoundingClientRect();
      return { segments, emptySegments: allSegments.filter((item) => item.empty), toggle: { top: toggle.top, height: toggle.height }, stepper: { top: stepper.top, height: stepper.height } };
    })()`);
    assert(wheelMetrics.segments.length === 6 && wheelMetrics.emptySegments.length === 2 && wheelMetrics.emptySegments.every((item) => item.iconMissing && item.labelMissing), "New default L1 has six populated segments and two blank segments (directions 2 and 8) with neither icon nor label; got " + JSON.stringify({ filled: wheelMetrics.segments.length, empty: wheelMetrics.emptySegments }));
    assert(wheelMetrics.segments.every((item) => Math.abs(item.groupR - 109.5) <= 3.0), "V2.0 K: each populated feature's icon + label group must sit around the 109.5px radial midpoint of its 65–154px sector, with near-and-far margins roughly equal; got " + JSON.stringify(wheelMetrics.segments));
    assert(wheelMetrics.segments.every((item) => item.iconR > item.labelR && item.labelR - item.labelHalfSpan >= 67), "V2.0 K: icons must move outward, labels must stay clear of the inner 65px edge, and the eight items must not touch 主线任务-like edges; got " + JSON.stringify(wheelMetrics.segments));
    assert(Math.abs(wheelMetrics.toggle.height - wheelMetrics.stepper.height) <= 0.8 && Math.abs(wheelMetrics.toggle.top - wheelMetrics.stepper.top) <= 0.6, "V2.0 M: the 推满后双击奔跑 module must compress vertically to the same height as the right-side label + 30px stepper stack; got " + JSON.stringify(wheelMetrics));

    const wheelFunctionOrder = await evaluate(`(() => { const d = window.DNF_DATA; return { ids: d.WHEEL_FUNCTIONS.map((fn) => fn.id), system: d.SYSTEM_FUNCTION_ACTIONS, items: d.WHEEL_ITEM_IDS }; })()`);
    assert(wheelFunctionOrder.ids.length === 47 && JSON.stringify(wheelFunctionOrder.ids.slice(0, 41)) === JSON.stringify(wheelFunctionOrder.system) && JSON.stringify(wheelFunctionOrder.ids.slice(41)) === JSON.stringify(wheelFunctionOrder.items), "V2.0 follow-up: item1–6 must be appended after the 41 legacy wheel indices to keep DNF8 compatibility; got " + wheelFunctionOrder.ids.join(","));
    await click('[data-action-collection="items"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === 'items' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 6 && document.querySelector('.wheel-library-context')?.classList.contains('is-submenu')"));
    const itemMenu = await evaluate(`(() => ({
      names: [...document.querySelectorAll('.wheel-library-card [data-wheel-function] .action-name')].map((el) => el.textContent.trim()),
      metas: [...document.querySelectorAll('.wheel-library-card [data-wheel-function] .action-meta')].map((el) => el.textContent.trim()),
      context: document.querySelector('.wheel-library-context')?.textContent.replace(/\\s+/g, ' ').trim(),
      back: Boolean(document.querySelector('.wheel-library-card [data-op="action-back"]'))
    }))()`);
    assert(JSON.stringify(itemMenu.names) === JSON.stringify(["道具1", "道具2", "道具3", "道具4", "道具5", "道具6"]) && JSON.stringify(itemMenu.metas) === JSON.stringify(["按键 1", "按键 2", "按键 3", "按键 4", "按键 5", "按键 6"]), "V2.0 follow-up: the 道具 collection must expose the same six item functions and key annotations as 选择游戏动作; got " + JSON.stringify(itemMenu));
    assert(itemMenu.back && itemMenu.context.includes("道具") && itemMenu.context.includes("二级菜单 · 共 6 项"), "V2.0 follow-up: the wheel 道具 submenu must show its name, 6-item count and a return button; got " + itemMenu.context);
    await click('.wheel-library-card [data-op="action-back"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === null && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 41 && Boolean(document.querySelector('.wheel-library-card [data-action-collection=\"items\"]'))"));

    const hold = await evaluate(`(() => {
      const btn = document.querySelector('#wheelHoldBtn');
      btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      const host = document.querySelector('#wheelHost');
      const rect = host.getBoundingClientRect();
      host.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + rect.width * 0.87, clientY: rect.top + rect.height * 0.5 }));
      return {
        previewing: window.__DNF_PROTOTYPE__.state.wheel.previewing,
        stage: document.querySelector('#wheelStage').classList.contains('is-previewing'),
        text: document.querySelector('#wheelStateText').textContent,
        dir: window.__DNF_PROTOTYPE__.state.wheel.activeDirection
      };
    })()`);
    assert(hold.previewing && hold.stage && hold.text.includes("轮盘显示") && hold.text.includes("浮层已隐藏") && hold.dir === 2, "Double pointer down + move right should show the wheel, suppress the HUD and choose direction 2, got dir " + hold.dir);
    assert((await evaluate("document.querySelector('#wheelReadout').textContent")).includes("3 · 游戏设置窗口"), "Readout should show direction number 3 and 游戏设置窗口 at the right position under the new default L1");
    const released = await evaluate(`(() => {
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      return {
        previewing: window.__DNF_PROTOTYPE__.state.wheel.previewing,
        stage: document.querySelector('#wheelStage').classList.contains('is-previewing'),
        text: document.querySelector('#wheelStateText').textContent
      };
    })()`);
    assert(released.previewing === false && !released.stage && released.text.includes("轮盘隐藏") && released.text.includes("浮层恢复"), "Pointer up should hide the wheel and restore the HUD");
    return `three columns ${Math.round(layout.entry.width)}/${Math.round(layout.stageCard.width)}/${Math.round(layout.library.width)}; wheel ${layout.wheelHost.width.toFixed(1)}px; numbers ${layout.directionFontSizes[0]} SVG / ${layout.directionRenderedHeights[0].toFixed(1)}px on screen; uniform tip/center typography; readout bottom-right; 25 top-level default dots; 6 populated + 2 blank L1 segments; hold preview passes`;
  });

  await step("B 圆点开关：按键映射默认关闭、轮盘默认开启；任意配置层 / 任意挡位覆盖 88 个动作", async () => {
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    const initial = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const sw = document.querySelector('.actions-card [data-op="toggle-action-mapped-dots"]');
      return {
        checked: sw?.getAttribute('aria-checked'),
        dots: document.querySelectorAll('.actions-card [data-action-tile] .tile-mapped-dot').length,
        headMeta: document.querySelector('.actions-card .head-meta')?.textContent.trim() || '',
        show: p.state.showActionMappedDots,
        dirty: p.state.dirty,
        collection: p.state.actionCollection
      };
    })()`);
    assert(initial.checked === "false" && initial.show === false && initial.dots === 0 && initial.headMeta === "" && initial.collection === null, "Mapping action library must remove the 82-item count and start with its dot switch off and no dots");

    await click('.actions-card [data-op="toggle-action-mapped-dots"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.showActionMappedDots === true"));
    const mapOn = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const sw = document.querySelector('.actions-card [data-op="toggle-action-mapped-dots"]');
      const dot = document.querySelector('.actions-card [data-action-tile] .tile-mapped-dot');
      return {
        checked: sw?.getAttribute('aria-checked'),
        switchLabel: sw?.closest('.head-switch')?.querySelector('.head-switch-label')?.textContent.trim() || '',
        switchAria: sw?.getAttribute('aria-label') || '',
        dotWidth: dot ? dot.getBoundingClientRect().width : 0,
        dotHeight: dot ? dot.getBoundingClientRect().height : 0,
        dotRadius: dot ? getComputedStyle(dot).borderRadius : '',
        dotShadow: dot ? getComputedStyle(dot).boxShadow : 'none',
        collectionDots: document.querySelectorAll('.actions-card .action-tile.is-collection .tile-mapped-dot').length,
        dirty: p.state.dirty
      };
    })()`);
    assert(mapOn.checked === "true" && mapOn.switchLabel === "映射提示" && mapOn.switchAria.includes("任意配置层") && mapOn.dirty === initial.dirty, "Mapping dot switch should turn on without marking the workspace dirty; got " + JSON.stringify(mapOn));
    assert(mapOn.dotWidth >= 8.5 && mapOn.dotWidth <= 9.5 && Math.abs(mapOn.dotWidth - mapOn.dotHeight) < 0.2 && mapOn.dotRadius === "50%" && mapOn.dotShadow !== "none" && mapOn.collectionDots === 0, "Mapping action dots must keep the high-contrast glowing bottom-right dot style and must not be placed on collection tiles");

    const coverage = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const s = p.state;
      const D = window.DNF_DATA;
      const expected = new Set();
      Object.values(s.layers).forEach((map) => Object.values(map || {}).forEach((id) => expected.add(id)));
      const originalCollection = s.actionCollection;
      const failures = [];
      let scanned = 0;
      const views = [null, ...Object.keys(D.ACTION_COLLECTIONS)];
      for (const view of views) {
        s.actionCollection = view;
        p.renderPage();
        const tiles = [...document.querySelectorAll('.actions-card [data-action-tile]')];
        tiles.forEach((el) => {
          scanned += 1;
          const id = el.dataset.actionTile;
          const hasDot = Boolean(el.querySelector('.tile-mapped-dot'));
          if (hasDot !== expected.has(id)) failures.push((view || "top") + ":" + id + "=" + (hasDot ? "dot" : "none"));
        });
      }
      s.actionCollection = originalCollection;
      p.renderPage();
      return { scanned, failures, mappedCount: expected.size, layers: Object.keys(s.layers).length, restoredView: s.actionCollection };
    })()`);
    assert(coverage.scanned === 88 && coverage.layers === 8 && coverage.mappedCount > 0 && coverage.failures.length === 0 && coverage.restoredView === null, "Mapping dots must match the union of all eight configuration-layer stores for every one of the 88 actions; issues=" + coverage.failures.join(" | "));

    const dynamic = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const s = p.state;
      const D = window.DNF_DATA;
      const used = new Set();
      Object.values(s.layers).forEach((map) => Object.values(map || {}).forEach((id) => used.add(id)));
      const id = D.GENERAL_ACTIONS.find((candidate) => !used.has(candidate));
      if (!id) return { error: "no unmapped action" };
      const owner = Object.entries(D.ACTION_COLLECTIONS).find(([, def]) => def.items.includes(id));
      const originalCollection = s.actionCollection;
      const originalTown = JSON.parse(JSON.stringify(s.layers.town));
      s.actionCollection = owner ? owner[0] : null;
      s.layers.town.south = id;
      p.renderPage();
      const added = Boolean(document.querySelector('[data-action-tile="' + id + '"] .tile-mapped-dot'));
      s.layers.town = JSON.parse(JSON.stringify(originalTown));
      p.renderPage();
      const removed = !document.querySelector('[data-action-tile="' + id + '"] .tile-mapped-dot');
      s.actionCollection = originalCollection;
      p.renderPage();
      return { id, added, removed, restored: JSON.stringify(s.layers.town) === JSON.stringify(originalTown) };
    })()`);
    assert(!dynamic.error && dynamic.added && dynamic.removed && dynamic.restored, "Mapping dot should appear when an action is written into any layer and disappear when removed; got " + JSON.stringify(dynamic));

    await click('.actions-card [data-op="toggle-action-mapped-dots"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.showActionMappedDots === false"));
    const mapOff = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const sw = document.querySelector('.actions-card [data-op="toggle-action-mapped-dots"]');
      return {
        checked: sw?.getAttribute('aria-checked'),
        dots: document.querySelectorAll('.actions-card [data-action-tile] .tile-mapped-dot').length,
        dirty: p.state.dirty
      };
    })()`);
    assert(mapOff.checked === "false" && mapOff.dots === 0 && mapOff.dirty === initial.dirty, "Turning the mapping dot switch off should hide all dots and leave the dirty state untouched");

    await click('[data-page="wheel"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'wheel'"));
    const wheelInitial = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const sw = document.querySelector('.wheel-library-card [data-op="toggle-wheel-mapped-dots"]');
      return {
        checked: sw?.getAttribute("aria-checked"),
        dots: document.querySelectorAll('.wheel-library-card .tile-mapped-dot').length,
        headMeta: document.querySelector('.wheel-library-card .head-meta')?.textContent.trim() || '',
        libraryCount: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length,
        dirty: p.state.dirty
      };
    })()`);
    assert(wheelInitial.checked === "true" && wheelInitial.dots === 25 && wheelInitial.headMeta === "" && wheelInitial.libraryCount === 41 && wheelInitial.dirty === initial.dirty, "Wheel library should remove its item count and start with its dot switch on and 25 unique top-level default dots");
    await click('.wheel-library-card [data-action-collection="items"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === 'items'"));
    const itemWheelDots = await evaluate(`({
      count: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length,
      dots: [...document.querySelectorAll('.wheel-library-card [data-wheel-function]')].filter((el) => el.querySelector('.tile-mapped-dot')).map((el) => el.dataset.wheelFunction),
      item6Badge: document.querySelector('[data-wheel-function="item6"] .tile-wheel-badge')?.textContent.trim() || '',
      dirty: window.__DNF_PROTOTYPE__.state.dirty
    })`);
    assert(itemWheelDots.count === 6 && JSON.stringify(itemWheelDots.dots) === JSON.stringify(["item6"]) && itemWheelDots.item6Badge === "" && itemWheelDots.dirty === initial.dirty, "Opening 道具 must show its 6 item functions with the one cross-trigger dot on item6 (no badge on L1, since item6 is mapped on L2) without dirtying the scheme; got " + JSON.stringify(itemWheelDots));
    await click('.wheel-library-card [data-op="action-back"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === null"));

    await click('.wheel-library-card [data-op="toggle-wheel-mapped-dots"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.showWheelMappedDots === false"));
    const wheelOff = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const sw = document.querySelector('.wheel-library-card [data-op="toggle-wheel-mapped-dots"]');
      return {
        checked: sw?.getAttribute('aria-checked'),
        dots: document.querySelectorAll('.wheel-library-card .tile-mapped-dot').length,
        libraryCount: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length,
        dirty: p.state.dirty
      };
    })()`);
    assert(wheelOff.checked === "false" && wheelOff.dots === 0 && wheelOff.libraryCount === 41 && wheelOff.dirty === initial.dirty, "Turning the wheel dot switch off should hide all 41-function dots without changing the library or dirty state");
    await click('.wheel-library-card [data-op="toggle-wheel-mapped-dots"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.showWheelMappedDots === true"));
    const wheelOn = await evaluate(`({
      checked: document.querySelector('.wheel-library-card [data-op="toggle-wheel-mapped-dots"]')?.getAttribute('aria-checked'),
      dots: document.querySelectorAll('.wheel-library-card .tile-mapped-dot').length
    })`);
    assert(wheelOn.checked === "true" && wheelOn.dots === 25, "Turning the wheel dot switch back on should restore the 25 unique top-level default dots");
    return "mapping: count removed, switch default off, dots matched all 8 layer stores for all 88 actions, add/remove updated dots, switch off hides them; wheel: count removed, switch default on (25 unique top-level dots + item6 dot inside 道具), off hides all, back on restores";
  });

  await step("轮盘挡位入口：至少保留一个、切换当前扳机挡位", async () => {
    await click('.mini-switch[data-trigger="l2"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.triggers.l2")) === false, "L2 trigger should be disabled");
    await click('[data-op="select-trigger"][data-trigger="r2"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.activeTrigger")) === "r2", "Active preview trigger should become r2");
    for (const trigger of ["l1", "r1", "r2"]) {
      if (await evaluate(`window.__DNF_PROTOTYPE__.state.wheel.triggers[${JSON.stringify(trigger)}]`)) await click(`.mini-switch[data-trigger="${trigger}"]`);
    }
    assert((await evaluate("Object.values(window.__DNF_PROTOTYPE__.state.wheel.triggers).filter(Boolean).length")) === 1, "Exactly one trigger should remain enabled");
    await click('.mini-switch[data-trigger="l2"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.triggers.l2")) === true, "Last enabled trigger must not be disabled");
    for (const trigger of ["l1", "l2", "r1", "r2"]) {
      if (!(await evaluate(`window.__DNF_PROTOTYPE__.state.wheel.triggers[${JSON.stringify(trigger)}]`))) await click(`.mini-switch[data-trigger="${trigger}"]`);
    }
    return "last trigger protected; active trigger switches";
  });

  await step("轮盘映射：在当前扳机挡位点击方向并映射功能，独立保存与恢复默认", async () => {
    const selectDirection = async (index) => {
      await evaluate(`(() => { document.querySelector('.wheel-seg[data-wheel-index="${index}"]').dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()`);
      await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.wheel.selectedSlot === ${index} && window.__DNF_PROTOTYPE__.state.wheel.activeDirection === ${index}`));
    };
    const defaultBadges = Object.fromEntries(EXPECTED_DEFAULT_CONFIG.wheel.slotsByTrigger.l1.map((id, index) => [id, String(index + 1)]).filter(([id]) => id));
    await click('[data-op="select-trigger"][data-trigger="l1"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.activeTrigger === 'l1'"));
    await selectDirection(0);
    const initial = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const badges = Object.fromEntries([...document.querySelectorAll('.wheel-library-card [data-wheel-function]')]
        .map((el) => [el.dataset.wheelFunction, el.querySelector('.tile-wheel-badge')?.textContent.trim() || ''])
        .filter(([, badge]) => badge));
      return {
        activeTrigger: p.state.wheel.activeTrigger, selectedSlot: p.state.wheel.selectedSlot,
        l1: p.state.wheel.slotsByTrigger.l1.slice(), l2: p.state.wheel.slotsByTrigger.l2.slice(),
        badges,
        exitBadge: document.querySelector('[data-wheel-function="exitGame"] .tile-wheel-badge')?.textContent.trim() || '',
        exitDot: Boolean(document.querySelector('[data-wheel-function="exitGame"] .tile-mapped-dot')),
        bagBadge: document.querySelector('[data-wheel-function="bag"] .tile-wheel-badge')?.textContent.trim() || '',
        bagDot: Boolean(document.querySelector('[data-wheel-function="bag"] .tile-mapped-dot')),
        readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim(),
        contextTitle: document.querySelector('.wheel-library-context b')?.textContent.trim() || ''
      };
    })()`);
    assert(initial.activeTrigger === "l1" && initial.selectedSlot === 0 && JSON.stringify(initial.l1) === JSON.stringify(EXPECTED_DEFAULT_CONFIG.wheel.slotsByTrigger.l1) && stableStringify(initial.badges) === stableStringify(defaultBadges), "The supplied default L1 wheel must show six badges matching its new per-trigger directions; got " + JSON.stringify(initial));
    assert(initial.exitBadge === "1" && initial.exitDot && initial.bagBadge === "" && initial.bagDot && initial.readout.includes("1 · 结束游戏") && initial.contextTitle === "左上角显示选择方向，右下角显示是否设置", "New default L1 direction 1 must be 结束游戏; L2's 物品窗口 remains dotted without an L1 badge; got " + JSON.stringify(initial));

    await selectDirection(1);
    let emptyProbe = await evaluate(`(() => ({
      readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim(),
      icons: document.querySelectorAll('.wheel-seg[data-wheel-index="1"] .wheel-seg-icon').length,
      labels: document.querySelectorAll('.wheel-seg[data-wheel-index="1"] .wheel-seg-short').length,
      clearKeyDisabled: document.querySelector('#wheelClearKeyBtn').disabled,
      clearAllDisabled: document.querySelector('#wheelClearAllBtn').disabled
    }))()`);
    assert(emptyProbe.readout === "2 · 未设置" && emptyProbe.icons === 0 && emptyProbe.labels === 0 && emptyProbe.clearKeyDisabled && !emptyProbe.clearAllDisabled, "Empty wheel slot 2 must render with no icon or text and keep its readout at 未设置; got " + JSON.stringify(emptyProbe));

    await click('[data-op="assign-function"][data-function="shop"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1[1] === 'shop'"));
    const assigned = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        l1: p.state.wheel.slotsByTrigger.l1.slice(), l2: p.state.wheel.slotsByTrigger.l2.slice(),
        shopBadge: document.querySelector('[data-wheel-function="shop"] .tile-wheel-badge')?.textContent.trim() || '',
        shopMeta: document.querySelector('[data-wheel-function="shop"] .action-meta')?.textContent.trim(),
        shopCheck: Boolean(document.querySelector('[data-wheel-function="shop"] .tile-check')),
        shopDot: Boolean(document.querySelector('[data-wheel-function="shop"] .tile-mapped-dot')),
        readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim()
      };
    })()`);
    assert(assigned.l1[0] === "exitGame" && assigned.l1[1] === "shop" && assigned.l1[2] === "settings" && assigned.l2[1] === "appearanceWindow", "Mapping 商城 on L1 direction 2 must preserve direction 1 and L1 direction 3 while leaving L2 untouched");
    assert(assigned.shopBadge === "2" && assigned.shopCheck && assigned.shopDot && assigned.shopMeta === "按键 T" && assigned.readout.includes("2 · 商城"), "Newly mapped 商城 on empty direction 2 should show badge 2, check, existing cross-trigger dot, and 按键 T meta; got " + JSON.stringify(assigned));

    await click('[data-op="select-trigger"][data-trigger="l2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.activeTrigger === 'l2'"));
    const l2Initial = await evaluate(`({
      l2: window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l2.slice(),
      appearanceBadge: document.querySelector('[data-wheel-function="appearanceWindow"] .tile-wheel-badge')?.textContent.trim() || '',
      bagBadge: document.querySelector('[data-wheel-function="bag"] .tile-wheel-badge')?.textContent.trim() || '',
      readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim()
    })`);
    assert(l2Initial.l2[1] === "appearanceWindow" && l2Initial.l2[2] === "bag" && l2Initial.appearanceBadge === "2" && l2Initial.bagBadge === "3" && l2Initial.readout.includes("2 · 装扮窗口"), "Switching to the new default L2 must show its own badge positions; got " + JSON.stringify(l2Initial));

    await selectDirection(3);
    await click('[data-op="assign-function"][data-function="mailbox"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l2[3] === 'mailbox'"));
    const l2Changed = await evaluate(`({
      l1: window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1.slice(), l2: window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l2.slice(),
      mailboxBadge: document.querySelector('[data-wheel-function="mailbox"] .tile-wheel-badge')?.textContent.trim() || '',
      itemBadge: document.querySelector('[data-wheel-function="item6"] .tile-wheel-badge')?.textContent.trim() || '',
      mailboxDot: Boolean(document.querySelector('[data-wheel-function="mailbox"] .tile-mapped-dot')),
      itemDot: Boolean(document.querySelector('[data-wheel-function="item6"] .tile-mapped-dot'))
    })`);
    assert(l2Changed.l2[3] === "mailbox" && l2Changed.l1[1] === "shop" && l2Changed.l1[3] === "equip", "L2 direction 4 should map mailbox without changing L1");
    assert(l2Changed.mailboxBadge === "4" && l2Changed.mailboxDot && l2Changed.itemBadge === "" && l2Changed.itemDot === false, "Mailbox must take badge 4 on L2 direction 4 while the overwritten item6 loses its last mapping and dot");

    await click('[data-op="select-trigger"][data-trigger="l1"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.activeTrigger === 'l1'"));
    await selectDirection(1);
    await click('[data-op="assign-function"][data-function="exitGame"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1[0] === 'exitGame' && window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1[1] === 'exitGame'"));
    const duplicated = await evaluate(`(() => {
      const badge = document.querySelector('[data-wheel-function="exitGame"] .tile-wheel-badge');
      return {
        l1: window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1.slice(), l2: window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l2.slice(),
        readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim(),
        exitBadge: document.querySelector('[data-wheel-function="exitGame"] .tile-wheel-badge')?.textContent.trim() || '',
        exitMulti: Boolean(badge?.classList.contains('is-multi')),
        badgeWidth: badge ? badge.getBoundingClientRect().width : 0,
        exitDot: Boolean(document.querySelector('[data-wheel-function="exitGame"] .tile-mapped-dot')),
        exitCheck: Boolean(document.querySelector('[data-wheel-function="exitGame"] .tile-check')),
        wheelDirs: [0, 1].map((index) => document.querySelector('.wheel-seg[data-wheel-index="' + index + '"] .wheel-seg-short')?.textContent.trim() || ''),
        toast: document.querySelector('.toast')?.textContent.replace(/\\s+/g, ' ').trim() || ''
      };
    })()`);
    assert(duplicated.l1[0] === "exitGame" && duplicated.l1[1] === "exitGame" && duplicated.l1[2] === "settings" && duplicated.l2[3] === "mailbox", "Duplicate assignment must keep the existing L1 direction 1 and preserve L1 direction 3 and L2 mailbox");
    assert(duplicated.readout.includes("2 · 结束游戏") && duplicated.exitBadge === "1·2" && duplicated.exitMulti && duplicated.badgeWidth > 18 && duplicated.exitCheck && duplicated.exitDot && duplicated.wheelDirs[0] === "结束" && duplicated.wheelDirs[1] === "结束", "Both L1 directions 1 and 2 should render 结束 and the tile should list 1·2; got " + JSON.stringify(duplicated));
    assert(duplicated.toast.includes("同名映射保留") && !duplicated.toast.includes("交换"), "Duplicate mapping feedback should say the existing direction keeps the function, never mention swapping; got " + duplicated.toast);
    const duplicateRoundTrip = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const code = p.createBackupCode();
      const decoded = p.decodeBackupCode(code);
      return { length: code.length, l1: decoded.c.wheel.slotsByTrigger.l1, matchesLive: JSON.stringify(decoded.c.wheel.slotsByTrigger) === JSON.stringify(p.getSnapshot().wheel.slotsByTrigger) };
    })()`);
    assert(duplicateRoundTrip.length > 0 && duplicateRoundTrip.length <= 200 && duplicateRoundTrip.l1[0] === "exitGame" && duplicateRoundTrip.l1[1] === "exitGame" && duplicateRoundTrip.matchesLive, "New-format backup must round-trip duplicate mappings with the new default wheel indexes within the length limit");

    await click('.mini-switch[data-trigger="l2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.triggers.l2 === false"));
    const beforeReset = await evaluate(`(() => { const w = window.__DNF_PROTOTYPE__.state.wheel; return { triggers: JSON.parse(JSON.stringify(w.triggers)), slots: JSON.parse(JSON.stringify(w.slotsByTrigger)), activeTrigger: w.activeTrigger }; })()`);
    await click('[data-op="reset-wheel"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"do-reset-wheel\"]')"));
    const modal = await evaluate(`({ title: document.querySelector('#modalTitle')?.textContent, body: document.querySelector('.modal-body')?.textContent || '' })`);
    assert(modal.title.includes("当前挡位默认") && modal.title.includes("L1") && modal.body.includes("当前双击扳机入口") && modal.body.includes("8 个方向") && modal.body.includes("只影响当前挡位") && modal.body.includes("其他三个挡位"), "Current-trigger reset dialog must clearly scope L1 and preserve the other triggers; got " + modal.title + " / " + modal.body);
    await click('[data-op="do-reset-wheel"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));
    const reset = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        triggers: p.state.wheel.triggers, slotsByTrigger: p.state.wheel.slotsByTrigger,
        activeTrigger: p.state.wheel.activeTrigger, selectedSlot: p.state.wheel.selectedSlot, activeDirection: p.state.wheel.activeDirection, dirty: p.state.dirty,
        readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim(),
        exitBadge: document.querySelector('[data-wheel-function="exitGame"] .tile-wheel-badge')?.textContent.trim() || '',
        mailboxBadge: document.querySelector('[data-wheel-function="mailbox"] .tile-wheel-badge')?.textContent.trim() || '',
        exitDot: Boolean(document.querySelector('[data-wheel-function="exitGame"] .tile-mapped-dot')),
        mailboxDot: Boolean(document.querySelector('[data-wheel-function="mailbox"] .tile-mapped-dot')),
        saveStatus: document.querySelector('#wheelSaveStatus')?.textContent.replace(/\\s+/g, ' ').trim()
      };
    })()`);
    assert(JSON.stringify(reset.triggers) === JSON.stringify({ l1: true, l2: false, r1: true, r2: true }), "Reset must re-enable current L1 while keeping the deliberately disabled L2 disabled; got " + JSON.stringify(reset.triggers));
    assert(JSON.stringify(reset.slotsByTrigger.l1) === JSON.stringify(EXPECTED_DEFAULT_CONFIG.wheel.slotsByTrigger.l1) && JSON.stringify(reset.slotsByTrigger.l2) === JSON.stringify(beforeReset.slots.l2) && JSON.stringify(reset.slotsByTrigger.r1) === JSON.stringify(beforeReset.slots.r1) && JSON.stringify(reset.slotsByTrigger.r2) === JSON.stringify(beforeReset.slots.r2), "Reset must restore only the default L1 wheel and preserve every L2/R1/R2 mapping; got " + JSON.stringify(reset.slotsByTrigger));
    assert(reset.activeTrigger === "l1" && reset.selectedSlot === 0 && reset.activeDirection === 0 && reset.readout.includes("1 · 结束游戏"), "Reset should keep L1 active and select direction 1 · 结束游戏; got " + reset.readout);
    assert(reset.exitBadge === "1" && reset.mailboxBadge === "" && reset.exitDot && reset.mailboxDot && reset.dirty && reset.saveStatus.includes("未保存修改"), "Reset should clear the duplicate exitGame badge and restore only L1 defaults while R2 still supplies exitGame and mailbox dots");
    return "new per-trigger default wheel; empty slots blank; shop mapped to empty L1 direction 2; L2 mailbox; exitGame duplicate kept 1·2; reset restores only L1 defaults and preserves L2/R1/R2";
  });

  await step("A 清除按键 / 清空轮盘：只清当前挡位，空槽位可备份并恢复默认", async () => {
    await click('[data-page="wheel"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'wheel'"));
    await click('[data-op="select-trigger"][data-trigger="l1"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.activeTrigger === 'l1'"));
    await evaluate(`(() => { document.querySelector('.wheel-seg[data-wheel-index="0"]').dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()`);
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.selectedSlot === 0 && window.__DNF_PROTOTYPE__.state.wheel.activeDirection === 0"));

    const beforeClear = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        clearKeyDisabled: document.querySelector('#wheelClearKeyBtn').disabled,
        clearAllDisabled: document.querySelector('#wheelClearAllBtn').disabled,
        l1: p.state.wheel.slotsByTrigger.l1.slice(), l2: p.state.wheel.slotsByTrigger.l2.slice(),
        r1: p.state.wheel.slotsByTrigger.r1.slice(), r2: p.state.wheel.slotsByTrigger.r2.slice(),
        triggers: JSON.parse(JSON.stringify(p.state.wheel.triggers))
      };
    })()`);
    assert(!beforeClear.clearKeyDisabled && !beforeClear.clearAllDisabled && beforeClear.l1[0] === "exitGame" && beforeClear.l2[3] === "mailbox", "Both clear buttons should be enabled for new default L1 direction 1 (结束游戏), while L2 keeps its earlier mailbox change");

    await click('#wheelClearKeyBtn');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1[0] === null"));
    const clearedKey = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        l1: p.state.wheel.slotsByTrigger.l1.slice(), l2: p.state.wheel.slotsByTrigger.l2.slice(),
        expectedBadgeCount: p.state.wheel.slotsByTrigger.l1.filter(Boolean).length,
        r1: p.state.wheel.slotsByTrigger.r1.slice(), r2: p.state.wheel.slotsByTrigger.r2.slice(),
        activeTrigger: p.state.wheel.activeTrigger, selectedSlot: p.state.wheel.selectedSlot, activeDirection: p.state.wheel.activeDirection,
        readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim(),
        exitBadge: document.querySelector('[data-wheel-function="exitGame"] .tile-wheel-badge')?.textContent.trim() || '',
        exitDot: Boolean(document.querySelector('[data-wheel-function="exitGame"] .tile-mapped-dot')),
        badgeCount: document.querySelectorAll('.wheel-library-card .tile-wheel-badge').length,
        dir1Label: document.querySelector('.wheel-seg[data-wheel-index="0"] .wheel-seg-short')?.textContent.trim() || '',
        dir1Icons: document.querySelectorAll('.wheel-seg[data-wheel-index="0"] .wheel-seg-icon').length,
        clearKeyDisabled: document.querySelector('#wheelClearKeyBtn').disabled,
        clearAllDisabled: document.querySelector('#wheelClearAllBtn').disabled,
        configuredStat: document.querySelector('.wheel-reset-card .status-stats')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        toast: document.querySelector('.toast')?.textContent.replace(/\\s+/g, ' ').trim() || ''
      };
    })()`);
    assert(clearedKey.l1[0] === null && clearedKey.l1[2] === "settings" && clearedKey.l2[3] === "mailbox" && clearedKey.l1.filter(Boolean).length === 5, "清除按键 must clear only L1 direction 1 (结束游戏); the remaining L1 directions and L2 mailbox must stay intact");
    assert(JSON.stringify(clearedKey.r1) === JSON.stringify(EXPECTED_DEFAULT_CONFIG.wheel.slotsByTrigger.r1) && JSON.stringify(clearedKey.r2) === JSON.stringify(EXPECTED_DEFAULT_CONFIG.wheel.slotsByTrigger.r2), "Clearing one L1 direction must not touch R1 or R2");
    assert(clearedKey.activeTrigger === "l1" && clearedKey.selectedSlot === 0 && clearedKey.activeDirection === 0 && clearedKey.readout === "1 · 未设置" && clearedKey.dir1Label === "" && clearedKey.dir1Icons === 0, "The cleared selected direction should stay selected with 未设置 and render no label/icon");
    assert(clearedKey.exitBadge === "" && clearedKey.exitDot && clearedKey.badgeCount === 5 && clearedKey.badgeCount === clearedKey.expectedBadgeCount, "After clearing L1 direction 1, 结束游戏 loses its L1 number badge but keeps its cross-trigger dot via R1; the other five L1 numbers remain");
    assert(clearedKey.clearKeyDisabled && !clearedKey.clearAllDisabled && clearedKey.configuredStat.includes("已配置 5 个方向"), "After clearing the selected direction, 清除按键 disables while 清空轮盘 remains available; configured count should be 5");
    assert(clearedKey.toast.includes("已清除方向 1") && clearedKey.toast.includes("结束游戏"), "Clearing one direction should report direction 1 and 结束游戏; got " + clearedKey.toast);

    await click('#wheelClearAllBtn');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"do-clear-wheel\"]')"));
    const clearModal = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent,
      body: document.querySelector('.modal-body')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      buttons: [...document.querySelectorAll('.modal-footer [data-op]')].map((el) => el.dataset.op)
    })`);
    assert(clearModal.title === "清空「L1 · 左肩键」的轮盘？" && clearModal.body.includes("8 个方向") && clearModal.body.includes("已配置的 5 个") && clearModal.body.includes("其他扳机挡位") && clearModal.buttons.includes("do-clear-wheel"), "清空轮盘 should confirm the current L1 trigger, its 8 directions, five remaining mappings and that other triggers are preserved");
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root').classList.contains('is-open')"));
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1.filter(Boolean).length")) === 5, "Cancelling 清空轮盘 must leave the current wheel mappings untouched");

    await click('#wheelClearAllBtn');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"do-clear-wheel\"]')"));
    await click('[data-op="do-clear-wheel"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root').classList.contains('is-open') && window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1.every((id) => id === null)"));
    const emptied = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        l1: p.state.wheel.slotsByTrigger.l1.slice(), l2: p.state.wheel.slotsByTrigger.l2.slice(),
        r1: p.state.wheel.slotsByTrigger.r1.slice(), r2: p.state.wheel.slotsByTrigger.r2.slice(),
        activeTrigger: p.state.wheel.activeTrigger, selectedSlot: p.state.wheel.selectedSlot, activeDirection: p.state.wheel.activeDirection,
        readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim(),
        badgeCount: document.querySelectorAll('.wheel-library-card .tile-wheel-badge').length,
        dotCount: document.querySelectorAll('.wheel-library-card .tile-mapped-dot').length,
        expectedDotCount: new Set([...p.state.wheel.slotsByTrigger.l2, ...p.state.wheel.slotsByTrigger.r1, ...p.state.wheel.slotsByTrigger.r2].filter(Boolean)).size,
        bagDot: Boolean(document.querySelector('[data-wheel-function="bag"] .tile-mapped-dot')),
        shopDot: Boolean(document.querySelector('[data-wheel-function="shop"] .tile-mapped-dot')),
        mailboxDot: Boolean(document.querySelector('[data-wheel-function="mailbox"] .tile-mapped-dot')),
        dirLabels: [...document.querySelectorAll('.wheel-seg .wheel-seg-short')].map((el) => el.textContent.trim()),
        selectedDirLabel: document.querySelector('.wheel-seg.is-active .wheel-seg-short')?.textContent.trim() || '',
        clearKeyDisabled: document.querySelector('#wheelClearKeyBtn').disabled,
        clearAllDisabled: document.querySelector('#wheelClearAllBtn').disabled,
        configuredStat: document.querySelector('.wheel-reset-card .status-stats')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        toast: document.querySelector('.toast')?.textContent.replace(/\\s+/g, ' ').trim() || ''
      };
    })()`);
    assert(emptied.l1.length === 8 && emptied.l1.every((id) => id === null), "A: 清空轮盘 must empty all eight directions of the current L1 trigger");
    assert(JSON.stringify(emptied.l2) === JSON.stringify(beforeClear.l2) && JSON.stringify(emptied.r1) === JSON.stringify(beforeClear.r1) && JSON.stringify(emptied.r2) === JSON.stringify(beforeClear.r2), "A: 清空轮盘 must keep L2, R1 and R2 mappings intact");
    assert(emptied.activeTrigger === "l1" && emptied.selectedSlot === 0 && emptied.activeDirection === 0 && emptied.readout === "1 · 未设置", "After clearing the wheel, the current trigger and selected direction should remain selected with 未设置");
    assert(emptied.badgeCount === 0 && emptied.dotCount === emptied.expectedDotCount && emptied.bagDot && emptied.mailboxDot && emptied.shopDot, "Current-trigger number badges disappear after clearing, while dots remain for functions mapped in other triggers, including bag/mailbox on L2 and shop on R2");
    assert(emptied.dirLabels.length === 0 && emptied.selectedDirLabel === "", "All eight L1 segments are empty and should render no labels after 清空轮盘");
    assert(emptied.clearKeyDisabled && emptied.clearAllDisabled && emptied.configuredStat.includes("已配置 0 个方向"), "A: both clear buttons should disable and the configured count should be 0 after 清空轮盘");
    assert(emptied.toast.includes("已清空 L1 当前挡位"), "A: clearing all should report the current trigger; got " + emptied.toast);

    const emptyRoundTrip = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const code = p.createBackupCode();
      const decoded = p.decodeBackupCode(code);
      return {
        length: code.length,
        l1: decoded.c.wheel.slotsByTrigger.l1, l2: decoded.c.wheel.slotsByTrigger.l2,
        matchesLive: JSON.stringify(decoded.c.wheel.slotsByTrigger) === JSON.stringify(p.getSnapshot().wheel.slotsByTrigger)
      };
    })()`);
    assert(emptyRoundTrip.length > 0 && emptyRoundTrip.length <= 200 && emptyRoundTrip.l1.every((id) => id === null) && JSON.stringify(emptyRoundTrip.l2) === JSON.stringify(beforeClear.l2) && emptyRoundTrip.matchesLive, "The new backup format should encode and restore empty wheel slots and other triggers' 邮件箱 mapping within the length limit without turning them back into default mappings");

    await click('[data-op="reset-wheel"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"do-reset-wheel\"]')"));
    await click('[data-op="do-reset-wheel"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root').classList.contains('is-open')"));
    const restored = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        l1: p.state.wheel.slotsByTrigger.l1.slice(),
        clearKeyDisabled: document.querySelector('#wheelClearKeyBtn').disabled,
        clearAllDisabled: document.querySelector('#wheelClearAllBtn').disabled
      };
    })()`);
    assert(JSON.stringify(restored.l1) === JSON.stringify(EXPECTED_DEFAULT_CONFIG.wheel.slotsByTrigger.l1) && !restored.clearKeyDisabled && !restored.clearAllDisabled, "V2.0 A: 恢复当前挡位默认 should refill the cleared L1 wheel with its eight defaults, re-enable both clear buttons, and leave the other triggers untouched");
    return "clear key cleared only the selected L1 direction; clear all emptied only L1 after confirmation; new-format round-trip kept nulls and stayed within 200 chars; restore defaults refilled L1";
  });

  await step("摇杆手感（轮盘侧保留项）：步进、输入钳制与推满奔跑开关", async () => {
    const sprintCopy = await evaluate(`(() => {
      const toggle = document.querySelector('[data-op="toggle-stick"][data-flag="sprint"]');
      const row = toggle?.closest('.param-toggle');
      return {
        title: row?.querySelector('.param-toggle-copy b')?.textContent.trim() || '',
        note: row?.querySelector('.param-toggle-copy small')?.textContent.trim() || ''
      };
    })()`);
    assert(sprintCopy.title === "推满后双击奔跑" && sprintCopy.note === "摇杆推满后，双击推满方向触发奔跑", "The sprint toggle must read 推满后双击奔跑 with the matching explanatory note; got " + JSON.stringify(sprintCopy));
    await click('[data-op="step-param"][data-field="deadzone"][data-delta="1"]');
    let value = await evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.deadzone");
    assert(value === 16, "Deadzone step should be 16, got " + value);
    await setInput('input[data-param="deadzone"]', 999, "change");
    value = await evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.deadzone");
    assert(value === 40, "Deadzone should clamp to 40, got " + value);
    assert((await evaluate("document.querySelector('input[data-param=\"deadzone\"]').value")) === "40", "Clamped value should be reflected in the input");
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.sprint")) === true, "New default archive sets sprint toggle on");
    await click('[data-op="toggle-stick"][data-flag="sprint"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.sprint")) === false, "Sprint toggle should switch off from the new default-on state");
    await click('[data-op="toggle-stick"][data-flag="sprint"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.sprint")) === true, "Sprint toggle should switch back on");
    return "deadzone 15→16→clamped 40; sprint default on, toggles off/on; right-stick/L3+R3 controls are tested on 场景与扩展";
  });

  await step("D 任意页面保存：在摇杆轮盘页直接保存到当前自定义方案", async () => {
    await setInput('input[data-param="interval"]', 75, "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.dirty === true"));
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.dirty === false"));
    const info = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        page: document.querySelector('.page')?.dataset.page,
        modal: document.querySelector('.modal-root')?.classList.contains('is-open'),
        scheme: p.getActiveScheme().name, kind: p.getActiveScheme().kind,
        savedInterval: p.getActiveScheme().data.wheel.stick.interval,
        liveInterval: p.state.wheel.stick.interval,
        persistent: Boolean(document.querySelector('.persistent-save-bar')),
        saveStatusInPreview: Boolean(document.querySelector('#saveStatus'))
      };
    })()`);
    assert(info.page === "wheel" && info.persistent && !info.modal, "Saving from wheel should succeed in place, with no modal");
    assert(info.kind === "custom" && info.scheme === "自定义方案键位01" && info.savedInterval === 75 && info.liveInterval === 75, "Persistent save on another page should write the active custom scheme");
    return "wheel page: interval 75 saved directly into custom 01; still on wheel; persistent bar present";
  });

  await step("场景与扩展 V1.23：映射收窄与注释对中、轮盘与顶栏对齐、字形微调、快捷菜单精简", async () => {
    await click('[data-page="wheel"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'wheel'"));
    const stickCredit = await evaluate("document.querySelector('.stick-head .credit-badge')?.textContent.replace(/\\s+/g, ' ').trim() || ''");
    assert(stickCredit === "", "V2.7: the 摇杆手感 header must no longer show a single-function creator credit; got " + stickCredit);
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('[data-layer="town"]');
    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    const layout = await evaluate(`(() => {
      const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
      const cards = [...document.querySelectorAll('.scene-grid > .card')];
      const quick = document.querySelector('.quick-menu-card');
      const byId = (id) => [...document.querySelectorAll('#pageHost [id]')].find((el) => el.id === id);
      return {
        cards: cards.map((el) => ({ cls: el.className, title: el.querySelector('.head-copy h2')?.textContent.trim() })),
        overlay: r('.overlay-card'), quick: r('.quick-menu-card'), frame: r('.gop-frame'), preview: r('#overlayPreview'), displayPanel: r('.overlay-display-panel'), quickLast: r('.quick-fn-row:last-child'),
        pageBadges: [...document.querySelectorAll('.page-head-side .page-head-badge')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        sceneRulesCard: Boolean(document.querySelector('.scene-rules-card')),
        autoOnScene: Boolean(document.querySelector('.scene-grid [data-op="toggle-scene"][data-flag="autoSwitch"]')),
        antiOnScene: Boolean(document.querySelector('.scene-grid [data-op="toggle-scene"][data-flag="antiMistouch"]')),
        overlayTitle: document.querySelector('.overlay-card .head-copy h2')?.textContent.trim(),
        overlayCaption: document.querySelector('.overlay-card .head-copy small')?.textContent.trim() || '',
        description: document.querySelector('.page-scene .page-head p')?.textContent.trim() || '',
        removedChrome: !document.querySelector('.scene-wheel-hud') && !document.querySelector('.overlay-v14-foot') && !document.querySelector('.overlay-v14-note'),
        removedText: !/浮动手柄按键|轮盘按住期间自动隐藏|常驻小抄、调试高亮与动态浮层开关实时反映到上方预览/.test(document.querySelector('.page-scene')?.textContent || ''),
        removedLegacy: !document.querySelector('.wxhb-card') && !document.querySelector('.combo-card') && !document.querySelector('.fixed-keys') && !document.querySelector('.scene-tree') && !document.querySelector('[data-flag="wxhb"]') && !document.querySelector('[data-flag="comboL2R2"]'),
        sceneHasMouse: Boolean(document.querySelector('.scene-grid [data-flag="mouse"]')) || Boolean(document.querySelector('.overlay-card input[data-param="mouseSpeed"]')),
        header: document.querySelector('.gop-header-title')?.textContent.trim(),
        previewMeta: document.querySelector('#overlayPreviewMeta')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        footerText: document.querySelector('.gop-footer')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        footerJustify: getComputedStyle(document.querySelector('.gop-footer')).justifyContent,
        gopPadHint: Boolean(document.querySelector('.gop-pad-hint')),
        triggerTexts: [...document.querySelectorAll('.gop-trigger')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        chips: [...document.querySelectorAll('.gop-pad-chip')].map((el) => el.textContent.trim()),
        chipRects: [...document.querySelectorAll('.gop-pad-chip')].map((el) => {
          const b = el.getBoundingClientRect();
          return { text: el.textContent.trim(), left: b.left, right: b.right, top: b.top, bottom: b.bottom, cx: (b.left + b.right) / 2 };
        }),
        leftKeys: [...document.querySelectorAll('.gop-col.left .gop-key')].map((el) => el.textContent.trim()),
        rightRows: [...document.querySelectorAll('.gop-col.right .gop-row')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        rowHeights: [...document.querySelectorAll('.gop-col .gop-row')].map((el) => el.getBoundingClientRect().height),
        rowBoxBalances: [...document.querySelectorAll('.gop-col .gop-row')].map((row) => {
          const rowRect = row.getBoundingClientRect();
          const measure = (el) => {
            const rect = el.getBoundingClientRect();
            return { top: rect.top - rowRect.top, bottom: rowRect.bottom - rect.bottom };
          };
          return { key: measure(row.querySelector('.gop-key')), action: measure(row.querySelector('.gop-action')) };
        }),
        l3Alignment: (() => {
          const rows = [...document.querySelectorAll('.gop-col.left .gop-row')];
          if (rows.length !== 5) return null;
          const center = (row) => {
            const children = [...row.children];
            const b = row.getBoundingClientRect();
            return children.length ? (children[0].getBoundingClientRect().left + children[children.length - 1].getBoundingClientRect().right) / 2 : (b.left + b.right) / 2;
          };
          const dpad = rows.slice(0, 4).map(center);
          return { dpadCenter: dpad.reduce((sum, value) => sum + value, 0) / dpad.length, l3Center: center(rows[4]), l3Class: rows[4].classList.contains('is-l3') };
        })(),
        leftCol: r('.gop-col.left'), rightCol: r('.gop-col.right'), centerCol: r('.gop-center'), pad: r('.gop-pad'),
        leftColNatural: (() => { const el = document.querySelector('.gop-col.left'); return el ? el.offsetWidth : 0; })(),
        rightColNatural: (() => { const el = document.querySelector('.gop-col.right'); return el ? el.offsetWidth : 0; })(),
        padMaxWidth: getComputedStyle(document.querySelector('.gop-pad')).maxWidth,
        centerPaddingTop: getComputedStyle(document.querySelector('.gop-center')).paddingTop,
        frameTransform: getComputedStyle(document.querySelector('.gop-frame')).transform,
        frameOrigin: getComputedStyle(document.querySelector('.gop-frame')).transformOrigin,
        frameTransition: getComputedStyle(document.querySelector('.gop-frame')).transition,
        frameNatural: (() => { const el = document.querySelector('.gop-frame'); return el ? el.offsetWidth : 0; })(),
        frameNaturalH: (() => { const el = document.querySelector('.gop-frame'); return el ? el.offsetHeight : 0; })(),
        framePadding: getComputedStyle(document.querySelector('.gop-frame')).paddingLeft,
        rowGrid: (() => { const row = document.querySelector('.gop-col.left .gop-row'); return row ? getComputedStyle(row).gridTemplateColumns : ''; })(),
        rowPadding: getComputedStyle(document.querySelector('.gop-col.left .gop-row')).paddingLeft,
        leftRowBlanks: (() => {
          const row = document.querySelector('.gop-col.left .gop-row');
          const keyEl = row?.querySelector('.gop-key');
          const actionEl = row?.querySelector('.gop-action');
          if (!row || !keyEl || !actionEl) return null;
          const keyRange = document.createRange(); keyRange.selectNodeContents(keyEl);
          const actionRange = document.createRange(); actionRange.selectNodeContents(actionEl);
          const rowRect = row.getBoundingClientRect();
          const keyRect = keyRange.getBoundingClientRect();
          const actionRect = actionRange.getBoundingClientRect();
          const cs = getComputedStyle(row);
          const left = rowRect.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
          const right = rowRect.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
          return { left: keyRect.left - left, right: right - actionRect.right };
        })(),
        leftRowShift: (() => {
          const row = document.querySelector('.gop-col.left .gop-row')?.getBoundingClientRect();
          const eq = document.querySelector('.gop-col.left .gop-row .gop-eq')?.getBoundingClientRect();
          return row && eq ? (eq.left + eq.right) / 2 - (row.left + row.right) / 2 : null;
        })(),
        rightRowShift: (() => {
          const row = document.querySelector('.gop-col.right .gop-row')?.getBoundingClientRect();
          const eq = document.querySelector('.gop-col.right .gop-row .gop-eq')?.getBoundingClientRect();
          return row && eq ? (eq.left + eq.right) / 2 - (row.left + row.right) / 2 : null;
        })(),
        keyAlign: getComputedStyle(document.querySelector('.gop-col.left .gop-key')).textAlign,
        actionAlign: getComputedStyle(document.querySelector('.gop-col.left .gop-action')).textAlign,
        keyFont: parseFloat(getComputedStyle(document.querySelector('.gop-col.left .gop-key')).fontSize),
        actionFont: parseFloat(getComputedStyle(document.querySelector('.gop-col.left .gop-action')).fontSize),
        rightKeyFont: parseFloat(getComputedStyle(document.querySelector('.gop-col.right .gop-key')).fontSize),
        clippedActions: [...document.querySelectorAll('.gop-action')].filter((el) => el.scrollWidth > el.clientWidth + 1).length,
        rightActionLineClamp: (() => { const el = document.querySelector('.gop-col.right .gop-action'); return el ? getComputedStyle(el).webkitLineClamp : ''; })(),
        rightActionOverflow: (() => { const el = document.querySelector('.gop-col.right .gop-action'); return el ? getComputedStyle(el).overflow : ''; })(),
        rightActionTextOverflow: (() => { const el = document.querySelector('.gop-col.right .gop-action'); return el ? getComputedStyle(el).textOverflow : ''; })(),
        rightActionLines: [...document.querySelectorAll('.gop-col.right .gop-action')].map((el) => {
          const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
          return lineHeight > 0 ? Math.round(el.offsetHeight / lineHeight) : 0;
        }),
        psGlyphs: (() => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          const out = {};
          for (const el of document.querySelectorAll('.gop-col.right .gop-glyph')) {
            const cs = getComputedStyle(el);
            ctx.font = cs.font;
            const m = ctx.measureText(el.textContent.trim());
            out[el.textContent.trim()] = {
              fontSize: parseFloat(cs.fontSize),
              inkWidth: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
              inkHeight: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
              transform: cs.transform
            };
          }
          return out;
        })(),
        stickPoints: (() => {
          const spec = window.getControllerSpec ? window.getControllerSpec(window.__DNF_PROTOTYPE__.state.device) : null;
          const pad = document.querySelector('.gop-pad')?.getBoundingClientRect();
          if (!spec || !pad) return null;
          const point = (key) => {
            const spot = spec.hotspots.find((item) => item.key === key);
            if (!spot) return null;
            return { x: pad.left + (spot.cx / 1280) * pad.width, y: pad.top + (spot.cy / 860) * pad.height, r: ((spot.w / 2) / 1280) * pad.width };
          };
          return { l3: point('l3'), r3: point('r3') };
        })(),
        padLoaded: (() => { const img = document.querySelector('.gop-pad-photo'); return Boolean(img && img.complete && img.naturalWidth > 0); })(),
        opacityVar: getComputedStyle(document.querySelector('#overlayPreview')).getPropertyValue('--hud-opacity').trim(),
        topClass: document.querySelector('#overlayPreview')?.classList.contains('is-top'),
        jInOverlay: Boolean(document.querySelector('.overlay-card .overlay-display-panel')),
        jTitle: document.querySelector('.overlay-display-panel .tool-head b')?.textContent.trim(),
        jCredit: document.querySelector('.overlay-display-panel .credit-badge')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        jPositions: [...document.querySelectorAll('.overlay-display-panel [data-op="set-overlay-position"]')].map((el) => el.dataset.position),
        jOpacity: Boolean(document.querySelector('.overlay-display-panel #overlayOpacity')),
        jScale: Boolean(document.querySelector('.overlay-display-panel #overlayScale')),
        scaleValue: document.querySelector('#overlayScale')?.value,
        scaleLabel: document.querySelector('#overlayScaleValue')?.textContent.trim(),
        scaleMin: document.querySelector('#overlayScale')?.getAttribute('min'),
        scaleMax: document.querySelector('#overlayScale')?.getAttribute('max'),
        scaleState: window.__DNF_PROTOTYPE__.state.scene.overlayScale,
        scaleVar: getComputedStyle(document.querySelector('#overlayPreview')).getPropertyValue('--overlay-scale').trim(),
        recommendation: Boolean(document.querySelector('.overlay-display-panel .position-option em')) || (document.querySelector('.overlay-display-panel .position-option')?.textContent || '').includes('推荐'),
        sliderRows: [...document.querySelectorAll('.overlay-sliders .overlay-slider-row')].map((row) => row.querySelector('.opacity-head span')?.textContent.trim()),
        overlaySliders: r('.overlay-display-panel .overlay-sliders'),
        positionControl: r('.overlay-display-panel .position-control'),
        wxhbStepper: r('.overlay-display-panel .param-stepper'),
        saveBtn: r('.overlay-tool-controls-v17 .tool-save-btn'),
        jGap: getComputedStyle(document.querySelector('.overlay-tool-controls-v17')).columnGap,
        jActualGaps: (() => {
          const p = r('.overlay-display-panel .position-control');
          const s = r('.overlay-tool-controls-v17 .overlay-sliders');
          const w = r('.overlay-display-panel .param-stepper');
          return p && s && w ? { left: s.left - p.right, right: w.left - s.right } : null;
        })(),
        jWxhb: document.querySelector('.overlay-display-panel input[data-param="wxhbWindow"]')?.value,
        jReset: Boolean(document.querySelector('.overlay-display-panel [data-op="reset-overlay-assistant"]')),
        jResetLabel: document.querySelector('.overlay-display-panel [data-op="reset-overlay-assistant"]')?.textContent.trim() || '',
        jSave: Boolean(document.querySelector('.overlay-display-panel [data-op="save"]')),
        quickTitle: quick?.querySelector('.head-copy h2')?.textContent.trim(),
        quickCaption: quick?.querySelector('.head-copy small')?.textContent.trim() || '',
        quickMasterHasSmall: Boolean(quick?.querySelector('.quick-master-copy small')),
        quickMaster: quick?.querySelector('[data-op="toggle-stick"][data-flag="l3r3"]')?.getAttribute('aria-checked'),
        quickLocked: quick?.querySelector('.quick-options')?.classList.contains('is-locked'),
        quickSubs: [...quick.querySelectorAll('[data-op="toggle-quick"]')].map((el) => ({ flag: el.dataset.flag, checked: el.getAttribute('aria-checked'), disabled: el.disabled })),
        phrases: [...quick.querySelectorAll('.quick-phrase-input')].map((el) => el.value.trim()),
        phraseDim: quick?.querySelector('.quick-phrases')?.classList.contains('is-off'),
        fnNames: [...quick.querySelectorAll('.quick-fn-row .quick-fn-copy b')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        fnRows: quick?.querySelectorAll('.quick-fn-row').length,
        quickH2Font: parseFloat(getComputedStyle(quick.querySelector('.head-copy h2')).fontSize),
        quickCaptionFont: parseFloat(getComputedStyle(quick.querySelector('.head-copy small')).fontSize),
        quickMasterFont: parseFloat(getComputedStyle(quick.querySelector('.quick-master-copy b')).fontSize),
        quickFnTitleFont: parseFloat(getComputedStyle(quick.querySelector('.quick-fn-copy b')).fontSize),
        quickFnDescFont: parseFloat(getComputedStyle(quick.querySelector('.quick-fn-copy small')).fontSize),
        quickPhraseFont: parseFloat(getComputedStyle(quick.querySelector('.quick-phrase-input')).fontSize),
        quickBadgeFont: parseFloat(getComputedStyle(quick.querySelector('.quick-badge')).fontSize),
        quickRowHeight: (() => { const el = quick.querySelector('.quick-fn-row'); return el ? el.getBoundingClientRect().height : 0; })(),
        overlayClient: document.querySelector('.overlay-body-v14')?.clientHeight,
        overlayScroll: document.querySelector('.overlay-body-v14')?.scrollHeight,
        optionGrid: r('.overlay-option-grid'),
        optionToggle: r('.overlay-option-grid .param-toggle'),
        quickMasterRect: r('.quick-master'),
        quickClient: document.querySelector('.quick-menu-body')?.clientHeight,
        quickScroll: document.querySelector('.quick-menu-body')?.scrollHeight,
        pageClient: document.querySelector('.page')?.clientHeight,
        pageScroll: document.querySelector('.page')?.scrollHeight
      };
    })()`);
    assert(layout.cards.length === 2 && layout.cards[0].cls.includes("overlay-card") && layout.cards[1].cls.includes("quick-menu-card"), "Scene must have exactly two cards: 浮层与辅助 + 手柄内置功能快捷菜单; got " + layout.cards.map((c) => c.title).join(" | "));
    assert(layout.cards.map((c) => c.title).join("|") === "浮层与辅助|手柄内置功能快捷菜单", "Scene card titles unexpected: " + layout.cards.map((c) => c.title).join(" | "));
    assert(!layout.sceneRulesCard && !layout.autoOnScene && !layout.antiOnScene && layout.pageBadges.length === 1 && layout.pageBadges[0] === "浮层实时预览", "A (floating HUD), B (anti-mistouch badge) and C (scene-rules card) must be removed from the scene page");
    assert(layout.overlay.left < layout.quick.left && layout.overlay.width > layout.quick.width * 1.8 && Math.abs(layout.overlay.top - layout.quick.top) < 1 && Math.abs(layout.overlay.bottom - layout.quick.bottom) < 1 && layout.quick.height > 650, "Scene must be two full-height cards: wider overlay on the left, tall quick menu on the right");
    assert(layout.frameNatural > 900 && layout.frame.width > 600 && layout.frame.width < layout.preview.width && layout.preview.width > 900 && layout.quick.width < 370 && layout.quickScroll <= layout.quickClient + 1 && layout.quickLast.bottom <= layout.quick.bottom - 2, "V1.18: the overlay card/preview must grow (frame natural > 900, preview > 900) while the quick menu narrows below 370px and still shows its last option without scrolling; got frame " + layout.frameNatural + " / preview " + layout.preview.width + " / quick " + layout.quick.width);
    assert(layout.removedChrome && layout.removedText && layout.removedLegacy && !layout.sceneHasMouse, "Floating HUD, old footer/note, WXHB/combo/fixed keys/tree and right-stick mouse must all be gone from scene");
    assert(layout.overlayTitle === "浮层与辅助" && layout.overlayCaption === "" && layout.jInOverlay && layout.jTitle === "浮层位置与显示", "V1.22 D: the card subtitle 游戏内动态按键浮层 · 位置、透明度与双击窗口在下方设置 must be removed, while the J panel stays below the preview");
    assert(layout.jCredit === "" && layout.jPositions.join(",") === "top,bottom" && layout.jOpacity && layout.jWxhb === "240" && layout.jReset && layout.jResetLabel === "重置" && !layout.jSave, "V1.22 C: J panel must retain top/bottom position, opacity, 双击窗口 and replace its 保存 button with 重置 (data-op reset-overlay-assistant); got " + layout.jResetLabel);
    assert(layout.displayPanel.top >= layout.preview.bottom - 1 && layout.displayPanel.bottom <= layout.overlay.bottom + 1, "J panel must be below the in-game preview and inside the overlay card");
    assert(layout.description === "浮层与快捷菜单集中设置", "V1.22 E: the page subtitle must be re-summarised as the concise 浮层与快捷菜单集中设置; got " + layout.description);
    assert(layout.quickCaption === "默认开启 · 一键发言与内辅功能" && !layout.quickMasterHasSmall, "V1.23 E: the quick-menu header caption must start with 默认开启 and the helper sentence under the master row must be removed; got " + layout.quickCaption + " / small=" + layout.quickMasterHasSmall);
    assert(layout.quickMasterRect && layout.quickMasterRect.height >= 49.5 && layout.quickMasterRect.height <= 51, "V1.23 E: removing the master-row helper sentence must keep the 50px master row height and its rhythm; got " + JSON.stringify(layout.quickMasterRect));
    assert(layout.removedChrome && layout.removedText && layout.removedLegacy && !layout.sceneHasMouse, "Floating HUD, old footer/note, WXHB/combo/fixed keys/tree and right-stick mouse must all be gone from scene");
    assert(layout.header === "常态下_城镇中 · 常驻显示/松手隐藏" && layout.triggerTexts.length === 4 && layout.leftKeys.join(",") === "十字键 ↑,十字键 ←,十字键 →,十字键 ↓,L3", "A: the preview title must keep the current layer name and use the unified suffix 常驻显示/松手隐藏, with four triggers and five left keys; got " + layout.header + " / " + layout.leftKeys.join(","));
    assert(layout.previewMeta.includes("顶部居中") && layout.previewMeta.includes("透明度 80%") && layout.previewMeta.includes("大小 70%"), "New default archive: preview header must show opacity 80% and displayed size 70%, while the actual render is still 75%; got " + layout.previewMeta);
    assert(layout.rightRows.length === 5 && layout.rightRows.some((text) => text.includes("回车确认")) && layout.rightRows.some((text) => text.includes("穿脱/菜单")), "Game overlay preview must render current town mappings in the right column");
    assert(layout.padLoaded && Math.abs(Number(layout.opacityVar) - 0.80) < 0.001 && Math.abs(Number(layout.scaleVar) - 0.75) < 0.001 && layout.topClass, "New default archive: slider 70 must render the overlay at actual 75%, with default 80% opacity and top position; got scale " + layout.scaleVar);
    assert(layout.jScale && layout.scaleValue === "70" && layout.scaleLabel === "70%" && layout.scaleMin === "40" && layout.scaleMax === "100" && layout.scaleState === 70, "K: 浮层大小 must be a 40%–100% slider below opacity, defaulting to 70%");
    assert(!layout.recommendation, "K: the 推荐 label must be removed from the 顶部居中 option");
    assert(layout.footerText === "短按 Create + Options 切常显 · 长按切按住模式 · L3 + R3 菜单已开启" && /(^|-)end$/.test(layout.footerJustify) && !layout.gopPadHint, "G/C: the footer must read 短按 Create + Options 切常显 · 长按切按住模式 at the bottom-right, and the old two-line pad hint must be removed; got " + layout.footerText + " / " + layout.footerJustify);
    const chipNames = [...layout.chips].sort().join(",");
    assert(chipNames === "L1,L2,L3,R1,R2,R3", "F: the preview controller must label all six L1 L2 L3 R1 R2 R3 buttons; got " + layout.chips.join(","));
    const chip = (name) => layout.chipRects.find((item) => item.text === name);
    const chipPairs = [["L1", "R1"], ["L2", "R2"], ["L3", "R3"]];
    assert(chipPairs.every(([l, r]) => chip(l) && chip(r) && Math.abs(chip(l).top - chip(r).top) < 0.8), "A: on PlayStation, L1/R1, L2/R2 and L3/R3 must each share exactly the same height for a strictly mirrored layout");
    const padCenter = (layout.pad.left + layout.pad.right) / 2;
    assert(chipPairs.every(([l, r]) => Math.abs((chip(l).cx + chip(r).cx) / 2 - padCenter) < 0.8), "A: on PlayStation, all six labels must be strictly mirror-symmetric around the controller's vertical centreline");
    const chipOverlap = layout.chipRects.some((a, i) => layout.chipRects.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
    assert(!chipOverlap, "F: the six controller labels must not overlap each other");
    const rowCols = layout.rowGrid.split(" ").map((v) => parseFloat(v));
    assert(rowCols.length === 3 && Math.abs(rowCols[0] - rowCols[2]) < 0.6 && rowCols[1] < rowCols[0], "D/H: each mapping row must place key and action in equal-width columns around the middle symbol; got " + layout.rowGrid);
    assert(layout.rowHeights.length === 10 && Math.max(...layout.rowHeights) - Math.min(...layout.rowHeights) <= 0.6, "V1.22 A: all ten left/right mapping rows must share one uniform height so their text lines sit at the same vertical rhythm; got " + JSON.stringify(layout.rowHeights));
    const rowBalanceOff = layout.rowBoxBalances.flatMap((item, index) => [
      { index, part: "key", diff: Math.abs(item.key.top - item.key.bottom) },
      { index, part: "action", diff: Math.abs(item.action.top - item.action.bottom) }
    ]).filter((item) => item.diff > 1.1);
    assert(rowBalanceOff.length === 0, "V1.22 A: every key and action box must have equal top and bottom clearance inside its row (tolerance 1.1px); got " + JSON.stringify(rowBalanceOff));
    assert(layout.l3Alignment && layout.l3Alignment.l3Class && Math.abs(layout.l3Alignment.dpadCenter - layout.l3Alignment.l3Center) <= 0.75, "V2.0 L: the L3 row must sit directly below and horizontally centred on the same vertical bisector as the four D-pad rows; got " + JSON.stringify(layout.l3Alignment));
    assert(layout.leftCol.width < layout.centerCol.width && layout.rightCol.width < layout.centerCol.width && layout.padMaxWidth === "340px", "V1.21 B: the left and right mapping columns must stay narrower than the enlarged controller area (pad max-width 340px); got " + layout.leftCol.width + " / " + layout.centerCol.width + " / " + layout.padMaxWidth);
    assert(layout.leftColNatural < 205 && Math.abs(layout.leftColNatural - layout.rightColNatural) <= 2, "V1.20 C: both side mapping columns must narrow below 205px at reference size so key/action text sits closer to both edges, while staying equal width so the controller and mini-help remain centred; got left " + layout.leftColNatural + " / right " + layout.rightColNatural);
    assert(layout.leftRowBlanks && layout.leftRowBlanks.left < 30 && layout.leftRowBlanks.right < 38, "V1.20 C: the left-row outer blanks must both shrink while keeping some breathing room; got " + JSON.stringify(layout.leftRowBlanks));
    assert(layout.leftRowShift !== null && layout.leftRowShift > 3.5 && layout.leftRowShift < 7 && layout.rightRowShift !== null && layout.rightRowShift < -16.5 && layout.rightRowShift > -19.5, "V1.21 A/C: the left row group must shift right by 7px and the right row group left by 24px at reference size (5.25px and 18px at the default 75% render); got " + JSON.stringify({ left: layout.leftRowShift, right: layout.rightRowShift }));
    const l3Chip = chip("L3"), r3Chip = chip("R3");
    assert(l3Chip && r3Chip && layout.stickPoints && layout.stickPoints.l3 && layout.stickPoints.r3, "D: L3/R3 and the controller stick hotspots must both be measurable");
    assert(l3Chip.top >= layout.stickPoints.l3.y + layout.stickPoints.l3.r - 0.6 && r3Chip.top >= layout.stickPoints.r3.y + layout.stickPoints.r3.r - 0.6, "D: L3 and R3 must sit below their corresponding stick button, got " + JSON.stringify({ l3: [l3Chip.top, layout.stickPoints.l3], r3: [r3Chip.top, layout.stickPoints.r3] }));
    const l3Out = layout.stickPoints.l3.x - l3Chip.cx;
    const r3Out = r3Chip.cx - layout.stickPoints.r3.x;
    assert(l3Out > layout.stickPoints.l3.r * 0.05 && l3Out < layout.stickPoints.l3.r * 0.8 && r3Out > layout.stickPoints.r3.r * 0.05 && r3Out < layout.stickPoints.r3.r * 0.8, "D: L3/R3 must sit slightly outward from the stick centre but stay clearly under the corresponding stick; got " + l3Out.toFixed(1) + " / " + r3Out.toFixed(1));
    assert(layout.keyAlign === "right" && layout.actionAlign === "left" && layout.keyFont >= 13.9 && layout.actionFont >= 11.9 && layout.clippedActions === 0, "E: the mapping key text (14px) and action text (12px) must be enlarged, right/left aligned, and no action text clipped; got key " + layout.keyFont + " / action " + layout.actionFont + " / clipped " + layout.clippedActions);
    assert(layout.rightKeyFont >= 17.9 && layout.rightKeyFont >= layout.keyFont + 3, "C: the face-button glyphs in the right mapping column must be enlarged to look like the other gamepad buttons; got " + layout.rightKeyFont + " vs left text " + layout.keyFont);
    const psGlyphs = layout.psGlyphs || {};
    const glyphNames = ["△", "□", "○", "×"];
    assert(glyphNames.every((name) => psGlyphs[name]), "B: the PlayStation face glyphs must be wrapped for individual visual sizing; got " + JSON.stringify(psGlyphs));
    const circleGlyph = psGlyphs["○"];
    assert(psGlyphs["△"].fontSize === 34 && psGlyphs["□"].fontSize === 26 && psGlyphs["○"].fontSize === 18 && psGlyphs["×"].fontSize === 31, "V1.21 C: PlayStation △ must grow to 34px and □ shrink to 26px while ○ stays 18px and × 31px; got " + JSON.stringify({ triangle: psGlyphs["△"], square: psGlyphs["□"], circle: circleGlyph, cross: psGlyphs["×"] }));
    assert(psGlyphs["△"].inkWidth >= circleGlyph.inkWidth + 1 && psGlyphs["△"].inkHeight >= circleGlyph.inkHeight + 1 && psGlyphs["□"].inkWidth <= circleGlyph.inkWidth - 1 && psGlyphs["□"].inkHeight <= circleGlyph.inkHeight - 1, "V1.21 C optical balance: △ must read larger than ○ and □ smaller than ○, with ○ and × unchanged; got " + JSON.stringify(psGlyphs));
    assert(psGlyphs["△"].transform === "matrix(1, 0, 0, 1, 2, 2)" && psGlyphs["□"].transform === "matrix(1, 0, 0, 1, 0, -2)" && psGlyphs["○"].transform === "none" && psGlyphs["×"].transform === "none", "V1.23 D: the PS triangle must nudge right/down and the square up for optical balance while circle/cross stay untouched; got " + JSON.stringify(psGlyphs));
    const frameCenterX = (layout.frame.left + layout.frame.right) / 2;
    const frameCenterY = (layout.frame.top + layout.frame.bottom) / 2;
    assert(Math.abs(frameCenterX - (layout.preview.left + layout.preview.right) / 2) < 1.5 && Math.abs(frameCenterY - (layout.preview.top + layout.preview.bottom) / 2) < 1.5, "V1.20 B: the overlay preview frame must be centred inside the preview stage regardless of the selected top/bottom position; got frame centre " + frameCenterX.toFixed(1) + ", " + frameCenterY.toFixed(1));
    assert(layout.rowPadding === "5px" && layout.framePadding === "12px", "E: row padding (5px) and the frame's side padding (12px) must be tightened to reduce the blank edges without crowding; got " + layout.rowPadding + " / " + layout.framePadding);
    assert(layout.sliderRows.join("|") === "浮层透明度|浮层大小" && layout.overlaySliders && layout.positionControl && layout.wxhbStepper && layout.overlaySliders.width > layout.positionControl.width * 1.4 && layout.overlaySliders.width > layout.wxhbStepper.width * 1.4, "K/J: opacity and size sliders must stack in the wider middle column, wider than the position and double-click controls; got " + layout.sliderRows.join("|"));
    assert(layout.overlaySliders.width <= 450 && Math.abs(layout.positionControl.width - 146) <= 3 && Math.abs(layout.wxhbStepper.width - 146) <= 3 && layout.jGap === "24px" && layout.jActualGaps && layout.jActualGaps.left >= 24 && layout.jActualGaps.right >= 24, "V1.18 J: both sliders must shorten from 473px while the position and double-click controls stay around 146px and the gutters widen beyond 24px; got sliders " + layout.overlaySliders.width + " / position " + layout.positionControl.width + " / window " + layout.wxhbStepper.width + " / gaps " + JSON.stringify(layout.jActualGaps));
    assert(layout.frameTransform === "matrix(0.75, 0, 0, 0.75, 0, 0)", "V1.21 D: the preview frame must actually render scaled at 75% while the slider reads 70%; got " + layout.frameTransform);
    assert(layout.padMaxWidth === "340px" && layout.centerPaddingTop === "6px", "V1.21 B: the controller image must enlarge to the 340px cap and move down to a 6px top inset; got max-width " + layout.padMaxWidth + " / padding-top " + layout.centerPaddingTop);
    assert(String(layout.rightActionLineClamp) === "2" && layout.rightActionOverflow === "hidden" && layout.rightActionTextOverflow === "ellipsis" && layout.rightActionLines.every((lines) => lines <= 2), "V1.21 C: right-side action labels must be limited to two lines with hidden overflow and an ellipsis; got clamp " + layout.rightActionLineClamp + " / overflow " + layout.rightActionOverflow + " / ellipsis " + layout.rightActionTextOverflow + " / lines " + JSON.stringify(layout.rightActionLines));
    const [originX, originY] = layout.frameOrigin.split(" ").map((value) => parseFloat(value));
    assert(Math.abs(originX - layout.frameNatural / 2) < 0.5 && Math.abs(originY - layout.frameNaturalH / 2) < 0.5 && /transform\s+0\.2s/.test(layout.frameTransition), "C: the overlay must scale from its exact centre with a 200ms transform transition; got origin " + layout.frameOrigin + " for a " + layout.frameNatural + "×" + layout.frameNaturalH + " frame / transition " + layout.frameTransition);
    assert(layout.optionToggle && layout.quickMasterRect && layout.optionToggle.height <= 51 && Math.abs(layout.optionToggle.height - layout.quickMasterRect.height) <= 2, "V1.19 scene toggles: the three auxiliary switches must shrink to match the L3+R3 quick-menu master row; got toggle " + (layout.optionToggle && layout.optionToggle.height) + " / master " + (layout.quickMasterRect && layout.quickMasterRect.height));
    assert(layout.preview.height >= 452, "V1.19 scene toggles: the freed vertical space must go to the overlay preview stage; got preview height " + layout.preview.height);
    assert(layout.quickTitle === "手柄内置功能快捷菜单" && layout.quickMaster === "true" && !layout.quickLocked, "Quick-menu card must remain independent, named 手柄内置功能快捷菜单 and start with L3+R3 on");
    assert(layout.quickSubs.length === 7 && layout.quickSubs.every((item) => item.checked === "true" && item.disabled === false), "New default archive: quick menu must expose 7 enabled switches (N + six M functions), all on by default");
    assert(layout.phrases.length === 4 && layout.phrases[0] === "来人组队刷图！" && layout.phrases[1] === "准备好了进图！" && layout.phrases[2] === "翻牌回城啦！" && layout.phrases[3] === "辛苦了，谢谢带图！", "N-group phrases must match the reference quick menu; got " + layout.phrases.join(" / "));
    assert(!layout.phraseDim && layout.fnRows === 6 && layout.fnNames.length === 6 && layout.fnNames.every((name) => name.includes("内辅")) && layout.fnNames.some((name) => name.includes("一键修理装备")) && layout.fnNames.some((name) => name.includes("智能过下一图")), "N must be one group (on by default, phrases not dimmed) and each of the six M functions must be its own row");
    assert(layout.quickH2Font >= 15 && layout.quickCaptionFont >= 9.1 && layout.quickMasterFont >= 11.5 && layout.quickFnTitleFont >= 10.9 && layout.quickFnDescFont >= 8.9 && layout.quickPhraseFont >= 8.3 && layout.quickBadgeFont >= 7.9 && layout.quickRowHeight >= 44, "V1.18 quick menu: all card text must be enlarged while rows stay tall and readable; got " + JSON.stringify({ h2: layout.quickH2Font, caption: layout.quickCaptionFont, master: layout.quickMasterFont, title: layout.quickFnTitleFont, desc: layout.quickFnDescFont, phrase: layout.quickPhraseFont, badge: layout.quickBadgeFont, row: layout.quickRowHeight }));
    assert(layout.quick.bottom - layout.quickLast.bottom <= 24, "V1.18 quick menu: the six rows must fill the full-height card so only the normal bottom padding remains instead of a large blank; got " + (layout.quick.bottom - layout.quickLast.bottom).toFixed(1));
    assert(layout.overlayScroll === layout.overlayClient && layout.pageScroll === layout.pageClient, "Scene page must fit 1600×1000 without page or overlay-body scrolling");

    const clampProbe = await evaluate(`(() => {
      const action = document.querySelector('.gop-col.right .gop-action');
      if (!action) return null;
      const original = action.textContent;
      action.textContent = '关闭系统菜单/所有已开启窗口/额外超长测试文字用于确认第三行会被截断';
      const cs = getComputedStyle(action);
      const result = {
        lineClamp: cs.webkitLineClamp,
        overflow: cs.overflow,
        textOverflow: cs.textOverflow,
        clientHeight: action.clientHeight,
        scrollHeight: action.scrollHeight,
        lineHeight: parseFloat(cs.lineHeight)
      };
      action.textContent = original;
      return result;
    })()`);
    assert(clampProbe && String(clampProbe.lineClamp) === "2" && clampProbe.overflow === "hidden" && clampProbe.textOverflow === "ellipsis" && clampProbe.scrollHeight > clampProbe.clientHeight + 1 && clampProbe.clientHeight <= clampProbe.lineHeight * 2 + 1, "V1.21 C: a right-side action that needs three or more lines must be visually capped at two lines with ellipsis; got " + JSON.stringify(clampProbe));

    await click('[data-op="set-overlay-position"][data-position="bottom"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayPosition === 'bottom'"));
    await setInput("#overlayOpacity", 55, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayOpacity === 55"));
    await setInput('.overlay-display-panel input[data-param="wxhbWindow"]', 250, "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.wxhbWindow === 250"));
    let info = await evaluate(`({
      bottom: document.querySelector('#overlayPreview')?.classList.contains('is-bottom'),
      opacityVar: getComputedStyle(document.querySelector('#overlayPreview')).getPropertyValue('--hud-opacity').trim(),
      label: document.querySelector('#overlayOpacityValue')?.textContent.trim(),
      caption: document.querySelector('.overlay-preview-head small')?.textContent.trim() || '',
      wxhb: window.__DNF_PROTOTYPE__.state.scene.wxhbWindow,
      frameCenterDelta: (() => {
        const f = document.querySelector('.gop-frame')?.getBoundingClientRect();
        const p = document.querySelector('#overlayPreview')?.getBoundingClientRect();
        return f && p ? { dx: (f.left + f.right) / 2 - (p.left + p.right) / 2, dy: (f.top + f.bottom) / 2 - (p.top + p.bottom) / 2 } : null;
      })()
    })`);
    assert(info.bottom && Math.abs(Number(info.opacityVar) - 0.55) < 0.001 && info.label === "55%" && info.caption.includes("底部居中") && info.caption.includes("55%") && info.caption.includes("大小 70%") && info.wxhb === 250, "J must live-update preview position, opacity, size and double-click window in place");
    assert(info.frameCenterDelta && Math.abs(info.frameCenterDelta.dx) < 1.5 && Math.abs(info.frameCenterDelta.dy) < 1.5, "V1.20 B: even with 底部居中 selected, the preview frame must remain centred in the stage; got " + JSON.stringify(info.frameCenterDelta));
    await setInput("#overlayScale", 100, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayScale === 100"));
    await waitFor(async () => evaluate("getComputedStyle(document.querySelector('.gop-frame')).transform === 'matrix(1, 0, 0, 1, 0, 0)'"));
    let scaleInfo = await evaluate(`({
      label: document.querySelector('#overlayScaleValue')?.textContent.trim(),
      varValue: getComputedStyle(document.querySelector('#overlayPreview')).getPropertyValue('--overlay-scale').trim(),
      transform: getComputedStyle(document.querySelector('.gop-frame')).transform,
      meta: document.querySelector('#overlayPreviewMeta')?.textContent.replace(/\\s+/g, ' ').trim() || ''
    })`);
    assert(scaleInfo.label === "100%" && Math.abs(Number(scaleInfo.varValue) - 1) < 0.001 && scaleInfo.transform === "matrix(1, 0, 0, 1, 0, 0)" && scaleInfo.meta.includes("底部居中") && scaleInfo.meta.includes("透明度 55%") && scaleInfo.meta.includes("大小 100%"), "K/B: the 浮层大小 slider must live-update the preview and its 大小 annotation to 100%; got " + JSON.stringify(scaleInfo));
    await setInput("#overlayScale", 40, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayScale === 40"));
    await waitFor(async () => evaluate("getComputedStyle(document.querySelector('.gop-frame')).transform === 'matrix(0.4, 0, 0, 0.4, 0, 0)'"));
    scaleInfo = await evaluate(`({
      label: document.querySelector('#overlayScaleValue')?.textContent.trim(),
      varValue: getComputedStyle(document.querySelector('#overlayPreview')).getPropertyValue('--overlay-scale').trim(),
      transform: getComputedStyle(document.querySelector('.gop-frame')).transform,
      meta: document.querySelector('#overlayPreviewMeta')?.textContent.replace(/\\s+/g, ' ').trim() || ''
    })`);
    assert(scaleInfo.label === "40%" && Math.abs(Number(scaleInfo.varValue) - 0.4) < 0.001 && scaleInfo.transform === "matrix(0.4, 0, 0, 0.4, 0, 0)" && scaleInfo.meta.includes("大小 40%"), "K/B: the 浮层大小 slider must live-update the preview and its 大小 annotation to 40%; got " + JSON.stringify(scaleInfo));
    await setInput("#overlayScale", 70, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayScale === 70"));
    await waitFor(async () => evaluate("getComputedStyle(document.querySelector('.gop-frame')).transform === 'matrix(0.75, 0, 0, 0.75, 0, 0)'"));
    await setInput("#overlayScale", 85, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayScale === 85"));
    await waitFor(async () => evaluate("getComputedStyle(document.querySelector('.gop-frame')).transform === 'matrix(0.875, 0, 0, 0.875, 0, 0)'"));
    scaleInfo = await evaluate(`({
      label: document.querySelector('#overlayScaleValue')?.textContent.trim(),
      varValue: getComputedStyle(document.querySelector('#overlayPreview')).getPropertyValue('--overlay-scale').trim(),
      transform: getComputedStyle(document.querySelector('.gop-frame')).transform,
      meta: document.querySelector('#overlayPreviewMeta')?.textContent.replace(/\\s+/g, ' ').trim() || ''
    })`);
    assert(scaleInfo.label === "85%" && Math.abs(Number(scaleInfo.varValue) - 0.875) < 0.001 && scaleInfo.transform === "matrix(0.875, 0, 0, 0.875, 0, 0)" && scaleInfo.meta.includes("大小 85%"), "V1.21 D / V1.22 B: the slider label and header must both read 85% while the actual render follows the 87.5% calibration; got " + JSON.stringify(scaleInfo));
    await setInput("#overlayScale", 70, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayScale === 70"));
    await waitFor(async () => evaluate("getComputedStyle(document.querySelector('.gop-frame')).transform === 'matrix(0.75, 0, 0, 0.75, 0, 0)'"));
    await click('[data-op="set-overlay-position"][data-position="top"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayPosition === 'top'"));
    await setInput('.overlay-display-panel input[data-param="wxhbWindow"]', 240, "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.wxhbWindow === 240"));
    await setInput("#overlayOpacity", 80, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayOpacity === 80"));

    await click('[data-op="toggle-scene"][data-flag="debugHighlight"]');
    info = await evaluate(`({
      mini: window.__DNF_PROTOTYPE__.state.scene.miniCopy,
      debug: window.__DNF_PROTOTYPE__.state.scene.debugHighlight,
      miniLine: document.querySelector('.gop-mini-copy')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      miniRect: (() => { const el = document.querySelector('.gop-mini-copy'); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, cx: (b.left + b.right) / 2 }; })(),
      padRect: (() => { const el = document.querySelector('.gop-pad'); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, cx: (b.left + b.right) / 2 }; })(),
      footerRect: (() => { const el = document.querySelector('.gop-footer'); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; })(),
      debugLine: document.querySelector('.gop-debug')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      debugRow: document.querySelector('.gop-row.is-debug') ? document.querySelector('.gop-row.is-debug').textContent.replace(/\\s+/g, ' ').trim() : ''
    })`);
    assert(info.mini && info.debug && info.miniLine === "Create = 地图 · Options = 关闭" && !info.miniLine.includes("常驻小抄") && !info.miniLine.includes("L1 L2 R1 R2") && info.debugLine.includes("调试高亮") && info.debugRow.includes("回车确认"), "V2.0 N: the mini-help line must still contain only the Create/Options mappings, now shortened to 地图 and 关闭; got " + info.miniLine);
    assert(info.miniRect && info.padRect && info.miniRect.top >= info.padRect.bottom - 1 && Math.abs(info.miniRect.cx - info.padRect.cx) < 4, "G: the 常驻小抄 line must sit directly below the controller image and stay centred under it");
    assert(info.footerRect && info.miniRect && info.footerRect.top >= info.miniRect.bottom - 1, "E: the bottom instruction must be separated below the 常驻小抄 line");
    await click('[data-op="toggle-scene"][data-flag="debugHighlight"]');
    await click('[data-op="toggle-scene"][data-flag="dynamicOverlay"]');
    info = await evaluate(`({
      off: window.__DNF_PROTOTYPE__.state.scene.dynamicOverlay === false,
      dim: document.querySelector('#overlayPreview')?.classList.contains('is-off'),
      mask: document.querySelector('.overlay-off-mask')?.textContent.replace(/\\s+/g, ' ').trim() || ''
    })`);
    assert(info.off && info.dim && info.mask.includes("动态浮层已关闭"), "Dynamic overlay off must replace the game-style frame with the off mask");
    await click('[data-op="toggle-scene"][data-flag="dynamicOverlay"]');

    await click('.quick-menu-card [data-op="toggle-stick"][data-flag="l3r3"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.l3r3 === false"));
    info = await evaluate(`({
      locked: document.querySelector('.quick-options')?.classList.contains('is-locked'),
      disabled: [...document.querySelectorAll('.quick-menu-card [data-op="toggle-quick"]')].every((el) => el.disabled),
      badge: document.querySelector('.quick-menu-card .head-badge')?.textContent.trim(),
      footer: document.querySelector('.gop-footer')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      text: document.querySelector('.quick-chat')?.textContent.replace(/\\s+/g, ' ').trim() || ''
    })`);
    assert(info.locked && info.disabled && info.badge === "快捷菜单已关闭" && info.footer.includes("已关闭") && info.text.includes("一键发言"), "L3+R3 off must grey and disable every quick option while keeping its text readable");
    await click('.quick-menu-card [data-op="toggle-stick"][data-flag="l3r3"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.l3r3 === true"));
    info = await evaluate(`({
      chat: window.__DNF_PROTOTYPE__.state.scene.quickChat,
      checked: document.querySelector('.quick-menu-card [data-op="toggle-quick"][data-flag="quickChat"]')?.getAttribute('aria-checked'),
      dim: document.querySelector('.quick-phrases')?.classList.contains('is-off')
    })`);
    assert(info.chat === true && info.checked === "true" && info.dim === false, "New default save starts with N 一键发言 on as one switch controlling all four phrases");
    await click('.quick-menu-card [data-op="toggle-quick"][data-flag="quickChat"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.quickChat === false"));
    await click('.quick-menu-card [data-op="toggle-quick"][data-flag="quickChat"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.quickChat === true"));
    await click('.quick-menu-card [data-op="toggle-quick"][data-flag="quickRepair"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.quickRepair === false"));
    await click('.quick-menu-card [data-op="toggle-quick"][data-flag="quickRepair"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.quickRepair === true"));
    info = await evaluate(`({
      state: window.__DNF_PROTOTYPE__.state.scene.quickRepair,
      checked: document.querySelector('.quick-menu-card [data-op="toggle-quick"][data-flag="quickRepair"]')?.getAttribute('aria-checked'),
      rowOn: Boolean(document.querySelector('.quick-fn-row.is-on'))
    })`);
    assert(info.state === true && info.checked === "true" && info.rowOn, "M one-click repair must be an independent switch and is on by default");

    // V1.22 C: change every overlay/assistant setting, keep a quick-menu flag
    // on, then reset only the left card's controls from the default scheme.
    const activeBeforeReset = await evaluate("window.__DNF_PROTOTYPE__.state.activeSchemeId");
    await click('[data-op="toggle-scene"][data-flag="debugHighlight"]');
    await click('[data-op="toggle-scene"][data-flag="dynamicOverlay"]');
    await click('[data-op="set-overlay-position"][data-position="bottom"]');
    await setInput("#overlayOpacity", 55, "input");
    await setInput("#overlayScale", 100, "input");
    await setInput('.overlay-display-panel input[data-param="wxhbWindow"]', 250, "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.miniCopy === true && window.__DNF_PROTOTYPE__.state.scene.debugHighlight === true && window.__DNF_PROTOTYPE__.state.scene.dynamicOverlay === false && window.__DNF_PROTOTYPE__.state.scene.overlayPosition === 'bottom' && window.__DNF_PROTOTYPE__.state.scene.overlayOpacity === 55 && window.__DNF_PROTOTYPE__.state.scene.overlayScale === 100 && window.__DNF_PROTOTYPE__.state.scene.wxhbWindow === 250"));
    await click('.overlay-display-panel [data-op="reset-overlay-assistant"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.dynamicOverlay === true && window.__DNF_PROTOTYPE__.state.scene.miniCopy === true && window.__DNF_PROTOTYPE__.state.scene.debugHighlight === false && window.__DNF_PROTOTYPE__.state.scene.overlayPosition === 'top' && window.__DNF_PROTOTYPE__.state.scene.overlayOpacity === 80 && window.__DNF_PROTOTYPE__.state.scene.overlayScale === 70 && window.__DNF_PROTOTYPE__.state.scene.wxhbWindow === 240"));
    const resetInfo = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const def = p.state.schemes.find((item) => item.id === "default");
      const fields = ["dynamicOverlay", "miniCopy", "debugHighlight", "overlayPosition", "overlayOpacity", "overlayScale", "wxhbWindow"];
      const defaults = {};
      const current = {};
      fields.forEach((field) => { defaults[field] = def.data.scene[field]; current[field] = p.state.scene[field]; });
      const frame = document.querySelector('.gop-frame');
      return {
        defaults, current,
        dirty: p.state.dirty,
        quickChat: p.state.scene.quickChat,
        activeSchemeId: p.state.activeSchemeId,
        frameTransform: frame ? getComputedStyle(frame).transform : "",
        framePresent: Boolean(frame),
        miniLine: Boolean(document.querySelector('.gop-mini-copy')),
        debugLine: Boolean(document.querySelector('.gop-debug')),
        topClass: document.querySelector('#overlayPreview')?.classList.contains("is-top"),
        scaleLabel: document.querySelector('#overlayScaleValue')?.textContent.trim(),
        meta: document.querySelector('#overlayPreviewMeta')?.textContent.replace(/\\s+/g, ' ').trim() || ""
      };
    })()`);
    assert(stableStringify(resetInfo.current) === stableStringify(resetInfo.defaults), "V1.22 C: reset must restore all overlay/assistant fields from the default scheme, got current " + JSON.stringify(resetInfo.current) + " vs default " + JSON.stringify(resetInfo.defaults));
    assert(resetInfo.quickChat === true && resetInfo.activeSchemeId === activeBeforeReset && resetInfo.dirty === true && resetInfo.framePresent && resetInfo.topClass && resetInfo.scaleLabel === "70%" && resetInfo.meta.includes("大小 70%") && resetInfo.frameTransform === "matrix(0.75, 0, 0, 0.75, 0, 0)" && resetInfo.miniLine && !resetInfo.debugLine, "V1.22 C: reset must restore the new default scheme including mini copy on and opacity 80, while leaving quick-menu flags and active scheme alone; got " + JSON.stringify(resetInfo));
    await click('.quick-menu-card [data-op="toggle-quick"][data-flag="quickChat"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.quickChat === false"));
    return "two cards only; floating HUD/badge/C card removed; J below preview with credit removed; preview wider; quick menu narrower/taller with all 7 options visible; J position/opacity/window live; K, N, M, master-off all pass; reset restores overlay/assistant from the default scheme without touching quick-menu flags";
  });

  await step("V1.23 C/D/F：配置层名字联动、统一后缀、设备按键与六键标注同步（PS 专属字形）", async () => {
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('[data-layer="town"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'town' && !!document.querySelector('#mappingClearLayerBtn')"));
    const mappingBalance = await evaluate(`(() => {
      const r = (selector) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height, cx: b.left + b.width / 2 };
      };
      return { layer: r('.layer-card'), stage: r('.stage-card'), frame: r('.controller-frame'), guide: r('.stage-guide'), clear: r('#mappingClearLayerBtn') };
    })()`);
    assert(mappingBalance.layer && Math.abs(mappingBalance.layer.width - 200) <= 0.6 && mappingBalance.frame && mappingBalance.frame.width >= 490, "V1.23 B: the configuration-layer column must narrow to 200px and release enough width for the controller image to grow (frame >= 490px); got " + JSON.stringify(mappingBalance));
    assert(mappingBalance.frame && mappingBalance.guide && Math.abs(mappingBalance.guide.cx - mappingBalance.frame.cx) <= 1.5, "V1.23 A: the guide note centred under the controller must align its horizontal midpoint with the controller image's vertical centreline; got guide " + (mappingBalance.guide && mappingBalance.guide.cx) + " / frame " + (mappingBalance.frame && mappingBalance.frame.cx));
    assert(mappingBalance.clear && mappingBalance.guide && mappingBalance.clear.right <= mappingBalance.guide.left + 1, "V1.23 A: the left clear-layer button must stay clear of the centred guide note; got " + JSON.stringify({ clear: mappingBalance.clear, guide: mappingBalance.guide }));
    await click('[data-layer="l1"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'l1'"));
    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    let info = await evaluate(`({
      header: document.querySelector('.gop-header-title')?.textContent.trim(),
      footer: document.querySelector('.gop-footer')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      chips: [...document.querySelectorAll('.gop-pad-chip')].map((el) => el.textContent.trim())
    })`);
    assert(info.header === "按住 L1 时 · 常驻显示/松手隐藏", "A: selecting a hold layer must keep its layer name and use the unified suffix 常驻显示/松手隐藏; got " + info.header);
    assert(info.footer.includes("短按 Create + Options 切常显") && info.footer.includes("长按切按住模式") && info.chips.join(",") === "L2,R2,L1,R1,L3,R3", "C/F: PlayStation must keep Create/Options and label L2 R2 L1 R1 L3 R3 on the controller; got " + info.footer);
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('[data-layer="dungeon"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'dungeon'"));
    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    info = await evaluate(`({
      header: document.querySelector('.gop-header-title')?.textContent.trim(),
      rightRows: [...document.querySelectorAll('.gop-col.right .gop-row')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim())
    })`);
    assert(info.header === "常态下_副本中 · 常驻显示/松手隐藏" && info.rightRows.length === 5, "A/C: selecting the dungeon layer must show 常态下_副本中 · 常驻显示/松手隐藏 with that layer's mappings; got " + info.header);
    await setSelect("#deviceSelect", "xbox");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'xbox'"));
    info = await evaluate(`({
      footer: document.querySelector('.gop-footer')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      chips: [...document.querySelectorAll('.gop-pad-chip')].map((el) => el.textContent.trim()),
      header: document.querySelector('.gop-header-title')?.textContent.trim(),
      glyphCount: document.querySelectorAll('.gop-col.right .gop-glyph').length
    })`);
    assert(info.footer.includes("短按 View + Menu 切常显") && info.footer.includes("长按切按住模式") && info.chips.join(",") === "LT,RT,LB,RB,L3,R3" && info.glyphCount === 0, "C/F: Xbox must show View + Menu and label LT RT LB RB L3 R3 without PlayStation glyph sizing; got " + info.footer + " / " + info.chips.join(","));
    await setSelect("#deviceSelect", "switch");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'switch'"));
    info = await evaluate(`({
      footer: document.querySelector('.gop-footer')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      chips: [...document.querySelectorAll('.gop-pad-chip')].map((el) => el.textContent.trim()),
      header: document.querySelector('.gop-header-title')?.textContent.trim(),
      glyphCount: document.querySelectorAll('.gop-col.right .gop-glyph').length
    })`);
    assert(info.footer.includes("短按 Minus + Plus 切常显") && info.chips.join(",") === "ZL,ZR,L,R,L3,R3" && info.glyphCount === 0, "C/F: Switch must show Minus + Plus and label ZL ZR L R L3 R3 without PlayStation glyph sizing; got " + info.footer + " / " + info.chips.join(","));
    await setSelect("#deviceSelect", "playstation");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'playstation'"));
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('[data-layer="town"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'town'"));
    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    info = await evaluate(`({
      header: document.querySelector('.gop-header-title')?.textContent.trim(),
      footer: document.querySelector('.gop-footer')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      glyphCount: document.querySelectorAll('.gop-col.right .gop-glyph').length
    })`);
    assert(info.header === "常态下_城镇中 · 常驻显示/松手隐藏" && info.footer.includes("短按 Create + Options 切常显") && info.glyphCount === 4, "A/C: town + PlayStation must be restored after the device/layer round-trip with the four PS glyph wrappers; got " + info.header + " / " + info.footer + " / glyphs " + info.glyphCount);
    await click('[data-op="toggle-scene"][data-flag="debugHighlight"]');
    await setInput("#overlayScale", 100, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayScale === 100 && window.__DNF_PROTOTYPE__.state.scene.miniCopy === true && window.__DNF_PROTOTYPE__.state.scene.debugHighlight === true"));
    await waitFor(async () => evaluate("getComputedStyle(document.querySelector('.gop-frame')).transform === 'matrix(1, 0, 0, 1, 0, 0)'"));
    info = await evaluate(`(() => {
      const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
      const preview = document.querySelector('#overlayPreview');
      const frame = document.querySelector('.gop-frame');
      return {
        preview: rect('#overlayPreview'), frame: rect('.gop-frame'), footer: rect('.gop-footer'), mini: rect('.gop-mini-copy'), debug: rect('.gop-debug'), pad: rect('.gop-pad'), notes: rect('.gop-notes'),
        previewClientH: preview.clientHeight, previewScrollH: preview.scrollHeight,
        frameClientH: frame.clientHeight,
        footerText: document.querySelector('.gop-footer')?.textContent.replace(/\\s+/g, ' ').trim() || ''
      };
    })()`);
    assert(info.frame.bottom <= info.preview.bottom + 0.5 && info.footer.bottom <= info.preview.bottom - 4 && info.mini.bottom <= info.footer.top - 1, "K: at 100% with 常驻小抄 and 调试高亮 both on, the frame, footer and mini copy must all stay visible inside the preview without clipping; got " + JSON.stringify(info));
    assert(info.frame.top >= info.preview.top + 2 && info.frame.bottom <= info.preview.bottom - 2 && info.pad.top >= info.frame.top + 8 && info.pad.bottom <= info.notes.top - 3, "V1.21 B: even at 100% with 常驻小抄 + 调试高亮, the enlarged controller must stay inside the frame with clean top/bottom margins and the frame must stay inside the preview; got " + JSON.stringify({ frame: info.frame, preview: info.preview, pad: info.pad, notes: info.notes }));
    await setInput("#overlayScale", 70, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayScale === 70"));
    await waitFor(async () => evaluate("getComputedStyle(document.querySelector('.gop-frame')).transform === 'matrix(0.75, 0, 0, 0.75, 0, 0)'"));
    await click('[data-op="toggle-scene"][data-flag="miniCopy"]');
    await click('[data-op="toggle-scene"][data-flag="debugHighlight"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.miniCopy === false && window.__DNF_PROTOTYPE__.state.scene.debugHighlight === false"));
    return "town/dungeon/L1 all keep their layer names with the unified 常驻显示/松手隐藏 suffix; footer keys are Create/Options → View/Menu → Minus/Plus; controller labels follow LT RT LB RB / ZL ZR L R; 100% with mini copy + debug fits; restored town + PlayStation";
  });

  await step("震动与高级 V1.16：A 卡平衡、署名放大且 F 去署名、关档、两行注释、场景开关锁定在高级设置", async () => {
    await click('[data-page="vibration"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'vibration'"));
    const initial = await evaluate(`(() => {
      const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
      const hero = document.querySelector('.vibration-hero');
      const adv = document.querySelector('.advanced-mode-card');
      const advBody = adv?.querySelector('.advanced-mode-body');
      return {
        title: document.querySelector('#vibration-title')?.textContent.trim(),
        nav: document.querySelector('[data-page="vibration"] .nav-copy b')?.textContent.trim(),
        navSub: document.querySelector('[data-page="vibration"] .nav-copy small')?.textContent.trim(),
        description: document.querySelector('.page-vibration .page-head p')?.textContent || '',
        debugConsole: Boolean(document.querySelector('.debug-console')) || Boolean(document.querySelector('#debugConsole')),
        eventsCard: Boolean(document.querySelector('.events-card')) || Boolean(document.querySelector('.events-grid')),
        eventTiles: document.querySelectorAll('.event-tile').length,
        testButton: Boolean(document.querySelector('#vibrationTestBtn')),
        removedText: /震动调试台|ACT12 事件覆盖|测试脉冲|波形为界面示意/.test(document.querySelector('.page-vibration')?.textContent || ''),
        hero: r('.vibration-hero'), stickPanel: r('.vibration-hero .stick-tool-panel'),
        strengthRect: r('.vibration-hero .strength-panel'), stickRect: r('.vibration-hero .stick-tool-panel'),
        hasHeroMaster: Boolean(hero?.querySelector('.hero-master')),
        hasToggleVibration: Boolean(hero?.querySelector('[data-op="toggle-vibration"]')),
        hasStatusPill: Boolean(hero?.querySelector('.status-pill')),
        heroCreditSize: (() => {
          const el = hero?.querySelector('.head-right .credit-badge');
          if (!el) return null;
          const cs = getComputedStyle(el);
          const b = el.getBoundingClientRect();
          return { fontSize: parseFloat(cs.fontSize), height: Number(b.height.toFixed(1)) };
        })(),
        heroCreditStyle: (() => {
          const el = hero?.querySelector('.head-right .credit-badge');
          if (!el) return null;
          const cs = getComputedStyle(el);
          const b = el.getBoundingClientRect();
          return {
            text: el.textContent.replace(/\\s+/g, ' ').trim(),
            fontSize: cs.fontSize, fontWeight: cs.fontWeight, height: Number(b.height.toFixed(1)),
            padding: cs.padding, radius: cs.borderRadius
          };
        })(),
        copyLines: [...(hero?.querySelectorAll('.hero-copy-two-lines span') || [])].map((el) => el.textContent.trim()),
        panelsInsideHero: Boolean(hero && hero.querySelector('.stick-tool-panel')),
        heroCaption: document.querySelector('.vibration-hero .head-copy h2')?.textContent.trim(),
        heroCredit: document.querySelector('.vibration-hero .head-right .credit-badge')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        stickCredit: document.querySelector('.vibration-hero .stick-tool-panel .credit-badge')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        jRemoved: !document.querySelector('.vibration-hero .overlay-tool-panel') && !document.querySelector('.vibration-hero #overlayOpacity') && !document.querySelector('.vibration-hero [data-op="set-overlay-position"]'),
        mouseInPanel: Boolean(document.querySelector('.stick-tool-panel [data-op="toggle-stick"][data-flag="mouse"]')),
        speedInPanel: Boolean(document.querySelector('.stick-tool-panel input[data-param="mouseSpeed"]')),
        clickInPanel: Boolean(document.querySelector('.stick-tool-panel input[data-param="click"]')),
        clickValue: document.querySelector('.stick-tool-panel input[data-param="click"]')?.value || '',
        mouseState: window.__DNF_PROTOTYPE__.state.wheel.stick.mouse,
        strengthLabels: [...document.querySelectorAll('.strength-option .strength-name')].map((el) => el.textContent.trim()),
        strengthLabel: Boolean(document.querySelector('.strength-label')),
        strengthCurrentText: Boolean(document.querySelector('.strength-head small')),
        strengthNotes: [...document.querySelectorAll('.strength-notes span')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        pageHeadBadges: [...document.querySelectorAll('.page-head-side .page-head-badge')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        strengthCount: document.querySelectorAll('.strength-option').length,
        offChecked: document.querySelector('[data-op="set-vibration-off"]')?.getAttribute('aria-pressed'),
        offSelected: Boolean(document.querySelector('[data-op="set-vibration-off"]')?.classList.contains('is-selected')),
        strengthDisabled: [...document.querySelectorAll('.strength-option')].some((el) => el.disabled),
        advancedTitle: adv?.querySelector('.head-copy h2')?.textContent.trim(),
        advancedSwitch: document.querySelector('[data-op="toggle-advanced-mode"]')?.getAttribute('aria-checked'),
        advancedState: window.__DNF_PROTOTYPE__.state.advancedMode,
        advancedLocked: advBody?.classList.contains('is-locked'),
        advancedOpacity: advBody ? Number(getComputedStyle(advBody).opacity) : 1,
        advancedTextVisible: (advBody?.textContent || '').includes("键位代码预览") && (advBody?.textContent || '').includes("常态下_城镇中"),
        advancedControlsDisabled: advBody ? [...advBody.querySelectorAll('select, button')].every((el) => el.disabled) : false,
        advancedControls: advBody ? advBody.querySelectorAll('select, button').length : 0,
        sceneControlsInLockedBody: Boolean(advBody?.querySelector('.scene-advanced-controls-v15')),
        sceneAdvancedHead: Boolean(adv?.querySelector('.scene-advanced-head')),
        sceneAdvancedHeadText: (adv?.querySelector('.scene-advanced-panel')?.textContent || '').replace(/\\s+/g, ' ').trim(),
        advancedCardText: (adv?.textContent || '').replace(/\\s+/g, ' ').trim(),
        autoSwitch: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]')?.getAttribute('aria-checked'),
        antiMistouch: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="antiMistouch"]')?.getAttribute('aria-checked'),
        autoSwitchTitle: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]')?.closest('.param-toggle')?.querySelector('.param-toggle-copy b')?.textContent.trim(),
        sceneSwitchesDisabled: [...document.querySelectorAll('.advanced-mode-card .scene-advanced-controls .switch')].some((el) => el.disabled),
        codePreviewOpen: Boolean(document.querySelector('.adv-code-preview-list')) || Boolean(document.querySelector('#advancedCodeInput')),
        modalOpen: Boolean(document.querySelector('.modal-root')?.classList.contains('is-open'))
      };
    })()`);
    assert(initial.title === "震动与高级" && initial.nav === "震动与高级" && initial.navSub === "震动设置 · 代码调试" && initial.description.includes("自动切换与防误触"), "Page title, sidebar subtitle and description must use the unified V1.16 wording");
    assert(!initial.debugConsole && !initial.eventsCard && initial.eventTiles === 0 && !initial.testButton && !initial.removedText, "B 震动调试台 and C ACT12 事件覆盖 must stay removed");
    assert(initial.panelsInsideHero && initial.heroCaption === "ACT12 原生打击震动" && initial.hero.height < 330, "A card must be compact and keep the right-stick mouse panel inside it; got height " + initial.hero.height);
    assert(!initial.heroCredit && !initial.heroCreditSize && !initial.heroCreditStyle && !initial.stickCredit, "V2.8: every single-function creator credit is removed, including the ACT12 vibration A card and the F right-stick panel; overall YUKITO branding remains in the sidebar footer");
    assert(!initial.hasStatusPill, "The A-card 已开启 status pill must be removed");
    assert(!initial.hasHeroMaster && !initial.hasToggleVibration, "The bottom-left 开启打击震动 master switch must be removed");
    assert(initial.copyLines.length === 2 && initial.copyLines[0] === "覆盖命中、暴击、震屏、受击、击杀与结算六类事件。" && initial.copyLines[1] === "退图或窗口失焦时自动停震，不留下持续震动。", "The vibration description must be split into exactly two lines");
    assert(initial.strengthRect && initial.stickRect && Math.abs(initial.strengthRect.width - initial.stickRect.width) <= 12 && Math.abs(initial.strengthRect.height - initial.stickRect.height) <= 4 && initial.strengthRect.left < initial.stickRect.left, "D 震动强度 and F 右摇杆鼠标 must have matching widths/heights and sit side by side; got " + JSON.stringify({ d: initial.strengthRect, f: initial.stickRect }));
    assert(initial.jRemoved, "J 浮层位置与显示 must no longer be in 震动与高级; it moves under the scene overlay preview");
    assert(initial.mouseInPanel && initial.speedInPanel && initial.mouseState === true, "右摇杆鼠标模拟 and 鼠标速度 must remain in 震动与高级 A card");
    assert(initial.clickInPanel && initial.clickValue === "80", "V2.8: 点按时长 defaults to 80ms and belongs to the 右摇杆鼠标模拟 panel, not the wheel stick row; got " + JSON.stringify({ clickInPanel: initial.clickInPanel, clickValue: initial.clickValue }));
    assert(initial.strengthCount === 4 && initial.strengthLabels.join(",") === "关,弱,中,强" && initial.offChecked === "false" && !initial.offSelected && !initial.strengthDisabled, "Strength panel must show 关 / 弱 / 中 / 强 and keep all four selectable when vibration is on");
    assert(!initial.strengthLabel && !initial.strengthCurrentText && JSON.stringify(initial.strengthNotes) === JSON.stringify(["退图 / 失焦自动停震", "XInput 双马达直通"]), "V2.0 B: the current-strength badge and 当前 text must be removed so the selected module is the only strength cue; the 存档导出自动备份 note must also be gone while the other two notes stay; got " + JSON.stringify(initial.strengthNotes));
    assert(JSON.stringify(initial.pageHeadBadges) === JSON.stringify(["保存后 1 秒内热生效"]), "The vibration page header must keep only 保存后 1 秒内热生效 and remove the XInput 双马达直通 badge; got " + JSON.stringify(initial.pageHeadBadges));
    assert(initial.advancedTitle === "高级设置" && initial.advancedSwitch === "false" && initial.advancedState === false && initial.advancedLocked && initial.advancedOpacity < 1 && initial.advancedTextVisible && initial.advancedControlsDisabled && initial.advancedControls >= 15, "高级设置 card title and 高级模式 switch must default off with grey readable code editor");
    assert(initial.sceneControlsInLockedBody && !initial.sceneAdvancedHead && !initial.advancedCardText.includes("场景辅助") && initial.autoSwitch === "true" && initial.antiMistouch === "true" && initial.sceneSwitchesDisabled && initial.autoSwitchTitle === "城镇/副本自动切换已开启", "Both scene helpers must be inside the locked 高级设置 body: default on, still lit, disabled while 高级模式 is off, with no 场景辅助 header/label; got " + initial.autoSwitchTitle);
    assert(!initial.codePreviewOpen && !initial.modalOpen, "键位代码预览 must remain hidden by default");

    await click('[data-op="set-vibration-off"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.vibration.enabled === false"));
    let info = await evaluate(`({
      state: window.__DNF_PROTOTYPE__.state.vibration.enabled,
      offPage: document.querySelector('.page-vibration')?.classList.contains('is-off'),
      offSelected: document.querySelector('[data-op="set-vibration-off"]')?.classList.contains('is-selected'),
      offPressed: document.querySelector('[data-op="set-vibration-off"]')?.getAttribute('aria-pressed'),
      strengthDisabled: [...document.querySelectorAll('.strength-option')].some((el) => el.disabled),
      strengthHint: Boolean(document.querySelector('.strength-label') || document.querySelector('.strength-head small')),
      notes: [...document.querySelectorAll('.strength-notes span')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim())
    })`);
    assert(info.state === false && info.offPage && info.offSelected && info.offPressed === "true" && !info.strengthDisabled && !info.strengthHint && !info.notes.some((text) => text.includes("存档导出自动备份")), "V2.0 B: choosing 关 must disable vibration and select the 关 module while keeping strength buttons usable, with no separate current-strength hint or backup note");
    await click('[data-op="set-strength"][data-strength="high"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.vibration.enabled === true && window.__DNF_PROTOTYPE__.state.vibration.strength === 'high'"));
    info = await evaluate(`({
      enabled: window.__DNF_PROTOTYPE__.state.vibration.enabled,
      strength: window.__DNF_PROTOTYPE__.state.vibration.strength,
      offSelected: document.querySelector('[data-op="set-vibration-off"]')?.classList.contains('is-selected'),
      highSelected: document.querySelector('[data-op="set-strength"][data-strength="high"]')?.classList.contains('is-selected'),
      offPage: document.querySelector('.page-vibration')?.classList.contains('is-off')
    })`);
    assert(info.enabled === true && info.strength === "high" && !info.offSelected && info.highSelected && !info.offPage, "Selecting a real strength after 关 must turn vibration back on");
    await click('.stick-tool-panel [data-op="toggle-stick"][data-flag="mouse"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.mouse")) === false, "右摇杆鼠标模拟 should toggle off from 震动与高级");
    await click('.stick-tool-panel [data-op="toggle-stick"][data-flag="mouse"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.mouse")) === true, "右摇杆鼠标模拟 should toggle back on");
    await setInput('.stick-tool-panel input[data-param="mouseSpeed"]', 55, "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.mouseSpeed === 55"));
    assert((await evaluate("document.querySelector('.stick-tool-panel input[data-param=\"mouseSpeed\"]')?.value")) === "55", "鼠标速度 should update and stay in 震动与高级");
    await setInput('.stick-tool-panel input[data-param="click"]', 90, "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.click === 90"));
    assert((await evaluate("document.querySelector('.stick-tool-panel input[data-param=\"click\"]')?.value")) === "90", "V2.0 follow-up A: 点按时长 must remain editable inside the 右摇杆鼠标模拟 panel");
    return "A compact with enlarged credit, no status pill/master switch, two-line copy, 关/弱/中/强; D/F equal size; F credit removed; J absent; scene helpers inside locked 高级设置 body, default on and disabled while 高级模式 is off";
  });

  await step("震动与高级 B：高级模式默认关闭，开启后可编辑 8 层键位、录键、应用/清除/恢复默认", async () => {
    const hidden = await evaluate(`({
      advanced: window.__DNF_PROTOTYPE__.state.advancedMode,
      modal: document.querySelector('.modal-root')?.classList.contains('is-open'),
      preview: Boolean(document.querySelector('.adv-code-preview-list') || document.querySelector('#advancedCodeInput')),
      codeButtonDisabled: document.querySelector('[data-op="open-code-preview"]')?.disabled
    })`);
    assert(hidden.advanced === false && !hidden.modal && !hidden.preview && hidden.codeButtonDisabled === true, "Advanced mode and its code secondary menu must be hidden/disabled by default");
    await click('[data-op="toggle-advanced-mode"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.advancedMode === true"));
    let info = await evaluate(`({
      locked: document.querySelector('.advanced-mode-body')?.classList.contains('is-locked'),
      disabled: [...document.querySelectorAll('.advanced-mode-body select, .advanced-mode-body button')].some((el) => el.disabled),
      sceneSwitchesEnabled: [...document.querySelectorAll('.advanced-mode-card .scene-advanced-controls .switch')].every((el) => !el.disabled),
      tabs: [...document.querySelectorAll('.adv-layer-tab')].map((el) => el.textContent.trim()),
      keyCount: document.querySelectorAll('#advancedKeySelect option').length,
      actionCount: document.querySelectorAll('#advancedActionSelect option').length,
      actionValues: [...document.querySelectorAll('#advancedActionSelect option')].map((el) => el.value),
      expectedActions: window.DNF_DATA.TOP_LEVEL_ACTIONS.flatMap((entry) => entry.type === 'action' ? [entry.id] : window.DNF_DATA.ACTION_COLLECTIONS[entry.id].items),
      actionGroups: [...document.querySelectorAll('#advancedActionSelect optgroup')].map((el) => ({ label: el.label, count: el.children.length })),
      functionKeyGroups: ['keyF1','keyF2','keyF3','keyF4','keyF5','keyF6','keyF7','keyF8','keyF9','keyF10','keyF11','keyF12'].map((id) => document.querySelector('#advancedActionSelect option[value="' + id + '"]')?.parentElement?.label || ''),
      chipCount: document.querySelectorAll('.adv-code-chip').length
    })`);
    assert(!info.locked && !info.disabled && info.sceneSwitchesEnabled && info.tabs.length === 8 && info.keyCount === 17 && info.actionCount === 88 && info.chipCount > 0, "Advanced mode on must unlock the two scene switches, 8 layers, 17 keys, 88 actions and the code chips");
    assert(JSON.stringify(info.actionValues) === JSON.stringify(info.expectedActions), "V2.0 C: the advanced action dropdown must follow the mapping page's 选择游戏功能 order; got " + info.actionValues.slice(0, 24).join(","));
    assert(JSON.stringify(info.actionGroups) === JSON.stringify([{ label: "技能集合", count: 13 }, { label: "道具", count: 6 }, { label: "扩展按键", count: 16 }, { label: "系统功能", count: 41 }]) && info.functionKeyGroups.every((label) => label === "扩展按键"), "V2.8 C: same-type actions must be grouped; F1–F12 must sit together under 扩展按键, with the four collections matching the mapping page; got " + JSON.stringify({ groups: info.actionGroups, functionKeys: info.functionKeyGroups }));
    assert(JSON.stringify(info.tabs) === JSON.stringify(["常态下_城镇中", "常态下_副本中", "按住 L1 时", "按住 L2 时", "按住 R1 时", "按住 R2 时", "先按住 L2 再按 R2时", "先按住 R2 再按 L2时"]), "V1.23 F: all eight advanced layer labels must use the exact names shown by the current-layer selector; got " + JSON.stringify(info.tabs));
    await click('.advanced-mode-card [data-op="toggle-scene"][data-flag="antiMistouch"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.antiMistouch === false"));
    await click('.advanced-mode-card [data-op="toggle-scene"][data-flag="antiMistouch"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.antiMistouch === true"));
    await click('[data-op="select-code-layer"][data-layer="combo-r2l2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.codeLayer === 'combo-r2l2'"));
    await setSelect("#advancedKeySelect", "south");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.codeKey === 'south'"));
    await setSelect("#advancedActionSelect", "zSkill");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.codeAction === 'zSkill'"));
    await click('[data-op="apply-advanced-mapping"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.layers['combo-r2l2'].south === 'zSkill'"));
    info = await evaluate(`({
      mapping: window.__DNF_PROTOTYPE__.state.layers['combo-r2l2'].south,
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      chips: [...document.querySelectorAll('.adv-code-chip')].map((el) => el.textContent.replace(/\\s+/g, '')).join('|')
    })`);
    assert(info.mapping === "zSkill" && info.dirty && info.chips.includes("south→zSkill"), "Advanced apply must write the selected layer/key and refresh the code chips in real time");
    await setSelect("#advancedActionSelect", "attack");
    await click('[data-op="apply-advanced-mapping"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.layers['combo-r2l2'].south === 'attack'"));
    await click('[data-op="record-advanced-key"]');
    await waitFor(async () => evaluate("!!document.querySelector('.record-key-grid')"));
    info = await evaluate(`({
      options: document.querySelectorAll('.record-key-option').length,
      title: document.querySelector('#modalTitle')?.textContent.trim(),
      hasSouth: Boolean(document.querySelector('.record-key-option[data-key="south"]'))
    })`);
    assert(info.options === 17 && info.title === "录键 · 选择实体按键" && info.hasSouth, "录键 must open the secondary controller-key picker with 17 keys");
    await click('.record-key-option[data-key="north"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.codeKey === 'north'"));
    assert(!(await evaluate("document.querySelector('.modal-root')?.classList.contains('is-open')")), "录键 selection should close the picker and keep the chosen key");
    return "advanced off by default; on unlocks 8 layer tabs, 17 key options, 88 action options, chips; apply writes combo-r2l2/south→zSkill then restores attack; 录键 picks north";
  });

  await step("震动与高级 B：隐藏的二级菜单键位代码预览、直写校验与高级模式关闭灰显", async () => {
    let info = await evaluate(`({
      modal: document.querySelector('.modal-root')?.classList.contains('is-open'),
      previewText: Boolean(document.querySelector('.adv-code-preview-list')),
      previewButton: document.querySelector('[data-op="open-code-preview"]')?.disabled,
      codeLayer: window.__DNF_PROTOTYPE__.state.codeLayer
    })`);
    assert(!info.modal && !info.previewText && info.previewButton === false, "With advanced mode on, the code preview is still not displayed until the secondary menu is opened");
    await click('[data-op="open-code-preview"]');
    await waitFor(async () => evaluate("!!document.querySelector('.adv-code-preview-list') && !!document.querySelector('#advancedCodeInput')"));
    info = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent.trim(),
      eyebrow: document.querySelector('.modal-eyebrow')?.textContent.trim(),
      lines: [...document.querySelectorAll('.adv-code-line')].map((el) => ({ current: el.classList.contains('is-current'), text: el.textContent.replace(/\\s+/g, ' ').trim() })),
      input: document.querySelector('#advancedCodeInput')?.value,
      buttons: [...document.querySelectorAll('.modal-footer [data-op]')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim())
    })`);
    assert(info.title === "键位代码预览" && info.eyebrow.includes("CODE PREVIEW") && info.lines.length === 8 && info.lines.some((line) => line.current && line.text.includes("先按住 R2 再按 L2时")), "V1.23 F: 键位代码预览 must list all 8 current-layer names and mark 先按住 R2 再按 L2时 as the current layer; got " + JSON.stringify(info.lines));
    assert(info.input.includes("south→attack") && info.input.includes("east→zSkill") && info.buttons.includes("直写应用") && info.buttons.includes("关闭"), "Code preview must show the current layer code and offer 直写应用 / 关闭");
    await setInput("#advancedCodeInput", "not-a-valid-token", "input");
    await click('[data-op="apply-advanced-code"]');
    await waitFor(async () => evaluate("(document.querySelector('#advancedCodeError')?.textContent || '').includes('无法解析')"));
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.layers['combo-r2l2'].south")) === "attack", "Invalid direct-write code must stay in the modal and leave the layer unchanged");
    await setInput("#advancedCodeInput", "south→attack, east→zSkill, west→interact, north→jump, l3→escMenu", "input");
    await click('[data-op="apply-advanced-code"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open') && window.__DNF_PROTOTYPE__.state.dirty === true"));
    info = await evaluate(`({
      map: window.__DNF_PROTOTYPE__.state.layers['combo-r2l2'],
      defaultMap: window.DNF_DATA.SCENE_DEFAULT_MAPPING,
      advanced: window.__DNF_PROTOTYPE__.state.advancedMode,
      modal: document.querySelector('.modal-root')?.classList.contains('is-open'),
      preview: Boolean(document.querySelector('.adv-code-preview-list'))
    })`);
    assert(JSON.stringify(info.map) === JSON.stringify(info.defaultMap) && info.advanced === true && !info.modal && !info.preview, "Valid direct write must replace the current layer code exactly and close/hide the secondary menu");
    await click('[data-op="toggle-advanced-mode"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.advancedMode === false"));
    info = await evaluate(`({
      locked: document.querySelector('.advanced-mode-body')?.classList.contains('is-locked'),
      opacity: Number(getComputedStyle(document.querySelector('.advanced-mode-body')).opacity),
      disabled: [...document.querySelectorAll('.advanced-mode-body select, .advanced-mode-body button')].every((el) => el.disabled),
      text: document.querySelector('.advanced-mode-body')?.textContent || '',
      switchChecked: document.querySelector('[data-op="toggle-advanced-mode"]')?.getAttribute('aria-checked')
    })`);
    assert(info.locked && info.opacity < 1 && info.disabled && info.text.includes("键位代码预览") && info.text.includes("按住 L1") && info.switchChecked === "false", "Turning advanced mode off must grey the whole area again, keep its text readable and disable every control");
    return "code preview hidden until secondary modal; 8 layer lines + current highlight; invalid 直写 rejected in-modal; valid 直写 restores combo-r2l2 default; advanced off greys/readable";
  });

  await step("临时保存、保存到自定义方案、保存并关闭", async () => {
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('#tempSaveBtn');
    let info = await evaluate(`({
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      temp: document.querySelector('#tempSaveState')?.textContent,
      save: document.querySelector('#saveStatus')?.textContent.trim()
    })`);
    assert(info.dirty && info.temp.includes("草稿已暂存") && info.save.includes("未保存修改"), "Temporary save should set the timestamp but keep the workspace dirty");
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.dirty === false"));
    info = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const a = p.getActiveScheme();
      return {
        modal: document.querySelector('.modal-root')?.classList.contains('is-open'),
        kind: a.kind, name: a.name, dirty: p.state.dirty,
        save: document.querySelector('#saveStatus')?.textContent.trim(),
        temp: document.querySelector('#tempSaveState')?.textContent,
        hasDevice: Object.prototype.hasOwnProperty.call(a.data, 'device'), hasNative: Object.prototype.hasOwnProperty.call(a.data, 'native'), dataL1South: a.data.layers.l1.south, dataDungeonEast: a.data.layers.dungeon.east,
        dataMouseSpeed: a.data.wheel.stick.mouseSpeed, dataInterval: a.data.wheel.stick.interval,
        dataL3r3: a.data.wheel.stick.l3r3, dataWxhbWindow: a.data.scene.wxhbWindow,
        dataStrength: a.data.vibration.strength, dataSceneFlags: a.data.scene.comboL2R2 || a.data.scene.comboR2L2
      };
    })()`);
    assert(!info.modal && info.kind === "custom" && info.name === "自定义方案键位01" && info.dirty === false && info.save.includes("已保存") && info.temp.includes("尚未暂存"), "Saving the custom scheme should be direct, clean, and clear the draft indicator; got " + JSON.stringify(info));
    assert(!info.hasDevice && !info.hasNative && info.dataL1South === "upperSkill3" && info.dataDungeonEast === "jump" && info.dataMouseSpeed === 55 && info.dataInterval === 75 && info.dataL3r3 === true && info.dataWxhbWindow === 240 && info.dataStrength === "high" && info.dataSceneFlags === false, "V2.0 save boundary: a custom scheme must contain mapping, wheel, scene and vibration changes but no device/native fields; got " + JSON.stringify(info));
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("(document.querySelector('.toast')?.textContent || '').includes('当前方案没有变化')"));
    info = await evaluate(`({ modal: Boolean(document.querySelector('.modal-root.is-open')), dirty: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(!info.modal && !info.dirty, "V2.0 save: pressing 保存 again on an unchanged custom scheme must not open any dialog");
    await click('[data-op="save-close"]');
    await waitFor(async () => evaluate("document.querySelector('#closedRoot')?.classList.contains('is-open')"));
    info = await evaluate(`({
      title: document.querySelector('#closedRoot h2')?.textContent,
      body: document.querySelector('#closedRoot p')?.textContent,
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      closed: window.__DNF_PROTOTYPE__.state.closed,
      schemeName: window.__DNF_PROTOTYPE__.getActiveScheme().name
    })`);
    assert(info.title.includes("配置已保存，窗口已关闭") && info.body.includes(info.schemeName) && !info.dirty && info.closed, "Save-and-close on a custom scheme should show the saved/closed overlay with its name");
    await click('#closedRoot [data-op="reopen"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.closed === false"));
    return "temp save kept dirty; save wrote custom 01 directly; save-close overlay reopened";
  });

  await step("未保存关闭：临时保存草稿并关闭，重开保留未保存状态", async () => {
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('[data-layer="town"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'town'"));
    const beforeDirty = await evaluate(`({ activeId: window.__DNF_PROTOTYPE__.state.activeSchemeId, south: window.__DNF_PROTOTYPE__.state.layers.town.south, native: window.__DNF_PROTOTYPE__.state.native })`);
    const nextAction = beforeDirty.south === "jump" ? "attack" : "jump";
    await click('.ctrl-btn[data-key="south"]');
    await click(`[data-action-tile="${nextAction}"]`);
    await click('[data-op="confirm"]');
    await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.dirty === true && window.__DNF_PROTOTYPE__.state.layers.town.south === ${JSON.stringify(nextAction)}`));
    await click("#windowCloseBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"temp-save-close\"]')"));
    const modal = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent,
      buttons: [...document.querySelectorAll('.modal-footer [data-op]')].map((el) => el.dataset.op)
    })`);
    assert(modal.title === "还有未保存的修改" && modal.buttons.includes("temp-save-close") && modal.buttons.includes("discard-close"), "Unsaved-close modal should offer temp save and discard");
    await click('[data-op="temp-save-close"]');
    let info = await evaluate(`({
      title: document.querySelector('#closedRoot h2')?.textContent,
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      temp: window.__DNF_PROTOTYPE__.state.tempSavedAt !== null,
      closed: window.__DNF_PROTOTYPE__.state.closed
    })`);
    assert(info.closed && info.title.includes("草稿已暂存") && info.dirty && info.temp, "Temp-save close should keep dirty state and show the draft overlay");
    await click('#closedRoot [data-op="reopen"]');
    info = await evaluate(`({
      dotExists: Boolean(document.querySelector('#schemeDirtyDot') || document.querySelector('.scheme-dirty')),
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      temp: document.querySelector('#tempSaveState')?.textContent,
      native: window.__DNF_PROTOTYPE__.state.native,
      activeSchemeId: window.__DNF_PROTOTYPE__.state.activeSchemeId,
      south: window.__DNF_PROTOTYPE__.state.layers.town.south,
      expectedSouth: ${JSON.stringify(nextAction)},
      expectedActive: ${JSON.stringify(beforeDirty.activeId)}
    })`);
    assert(!info.dotExists && info.dirty && info.temp.includes("草稿已暂存") && info.south === info.expectedSouth && info.native === beforeDirty.native && info.activeSchemeId === info.expectedActive, "Reopen should keep the draft mapping, dirty state, native global and active scheme without resurrecting the removed yellow dot");
    return info.temp;
  });

  await step("未保存关闭：放弃修改后还原到最近保存状态", async () => {
    const activeBefore = await evaluate("window.__DNF_PROTOTYPE__.state.activeSchemeId");
    const savedSouth = await evaluate("window.__DNF_PROTOTYPE__.getActiveScheme().data.layers.town.south");
    await click("#windowCloseBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"discard-close\"]')"));
    await click('[data-op="discard-close"]');
    let info = await evaluate(`({
      title: document.querySelector('#closedRoot h2')?.textContent,
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      native: window.__DNF_PROTOTYPE__.state.native,
      activeSchemeId: window.__DNF_PROTOTYPE__.state.activeSchemeId,
      temp: window.__DNF_PROTOTYPE__.state.tempSavedAt,
      closed: window.__DNF_PROTOTYPE__.state.closed,
      south: window.__DNF_PROTOTYPE__.state.layers.town.south,
      savedSouth: ${JSON.stringify(savedSouth)}
    })`);
    assert(info.closed && info.title.includes("未保存修改已放弃") && !info.dirty && info.temp === null && info.native === true && info.south === info.savedSouth, "V2.0 save boundary: discard should restore the last saved scheme mapping and clean state while leaving the global native switch alone");
    await click('#closedRoot [data-op="reopen"]');
    info = await evaluate(`({
      schemeSelect: document.querySelector('#schemeSelect')?.value,
      activeSchemeId: window.__DNF_PROTOTYPE__.state.activeSchemeId,
      dotExists: Boolean(document.querySelector('#schemeDirtyDot') || document.querySelector('.scheme-dirty')),
      page: document.querySelector('.page')?.dataset.page
    })`);
    assert(info.activeSchemeId === activeBefore && info.schemeSelect === info.activeSchemeId && !info.dotExists && info.page === "mapping", "Reopen should reflect the restored custom scheme and clean state with no yellow dot");
    return "restored the active custom scheme and its last saved state; dirty cleared";
  });

  await step("关闭按钮：清理后直接关闭，不留未保存提示", async () => {
    await click("#windowCloseBtn");
    const info = await evaluate(`({
      title: document.querySelector('#closedRoot h2')?.textContent,
      modal: document.querySelector('.modal-root')?.classList.contains('is-open'),
      chips: document.querySelectorAll('#closedRoot .closed-chips span').length
    })`);
    assert(!info.modal && info.title === "窗口已关闭" && info.chips === 4, "Clean window close should skip the modal and show four summary chips");
    await click('#closedRoot [data-op="reopen"]');
    return "clean window close / reopen";
  });

  await step("C 方案管理：列表、改名与校验、下拉同步", async () => {
    const manageButton = await evaluate(`(() => {
      const button = document.querySelector('#schemeManageBtn');
      const icon = button?.querySelector('.ui-icon');
      const native = document.querySelector('#nativeToggle');
      const b = button?.getBoundingClientRect();
      const i = icon?.getBoundingClientRect();
      const n = native?.getBoundingClientRect();
      return {
        width: b?.width, height: b?.height, iconWidth: i?.width, iconHeight: i?.height,
        top: b?.top, bottom: b?.bottom, cy: b ? (b.top + b.bottom) / 2 : null,
        nativeWidth: n?.width, nativeHeight: n?.height, nativeTop: n?.top, nativeBottom: n?.bottom,
        nativeCy: n ? (n.top + n.bottom) / 2 : null,
        radius: button ? getComputedStyle(button).borderTopLeftRadius : "",
        optionValues: [...document.querySelectorAll('#schemeSelect option')].map((el) => el.value),
        optionTexts: [...document.querySelectorAll('#schemeSelect option')].map((el) => el.textContent.trim())
      };
    })()`);
    assert(manageButton.width === 44 && manageButton.height === 24 && manageButton.nativeWidth === 44 && manageButton.nativeHeight === 24, "Scheme-manage button must match the native-mapping switch size (44×24px); got " + JSON.stringify(manageButton));
    assert(Math.abs(manageButton.top - manageButton.nativeTop) <= 0.6 && Math.abs(manageButton.bottom - manageButton.nativeBottom) <= 0.6 && Math.abs(manageButton.cy - manageButton.nativeCy) <= 0.6, "Scheme-manage button must sit parallel to the native-mapping switch with equal top and bottom edges; got " + JSON.stringify(manageButton));
    assert(manageButton.iconWidth === 16 && manageButton.iconHeight === 16 && parseFloat(manageButton.radius) >= 12, "Scheme-manage icon should fit the 44×24 pill at 16×16px with a fully rounded edge; got " + JSON.stringify({ width: manageButton.iconWidth, height: manageButton.iconHeight, radius: manageButton.radius }));
    assert(manageButton.optionValues.length === 2 && manageButton.optionValues[0] === "default" && !manageButton.optionValues.includes("__new_blank__") && !manageButton.optionValues.includes("__manage_schemes__") && manageButton.optionTexts.every((text) => !text.includes("新建空白") && !text.includes("方案管理")), "The scheme dropdown must contain only the default scheme and created custom schemes, without create/manage actions; got " + JSON.stringify({ values: manageButton.optionValues, texts: manageButton.optionTexts }));
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    const initial = await evaluate(`({
      rows: [...document.querySelectorAll('.scheme-row')].map((row) => ({
        id: row.dataset.schemeRow, active: row.classList.contains('is-active'), isDefault: row.classList.contains('is-default'),
        ops: [...row.querySelectorAll('[data-op]')].map((el) => el.dataset.op), text: row.textContent.replace(/\\s+/g, ' ').trim()
      })),
      stats: document.querySelector('.scheme-overview-stats')?.textContent.replace(/\\s+/g, ' ').trim()
    })`);
    assert(initial.rows.length === 2 && initial.rows[0].id === "default" && initial.rows[0].isDefault && !initial.rows[0].active, "Manager should list the default scheme plus one custom scheme");
    assert(initial.rows[0].ops.length === 0 && initial.rows[0].text.includes("不可改名 / 删除") && initial.rows[0].text.includes("不能被覆盖保存"), "Default scheme must not expose rename / delete or be overwritable");
    assert(initial.rows[1].active && initial.rows[1].ops.includes("rename-scheme") && initial.rows[1].ops.includes("delete-scheme"), "Custom row should offer rename and delete");
    assert(initial.stats.includes("自定义方案 1 / 5"), "Manager should show 1 / 5 custom schemes, got " + initial.stats);
    await click('.scheme-row.is-active [data-op="rename-scheme"]');
    await waitFor(async () => evaluate("!!document.querySelector('#schemeRenameInput')"));
    assert((await evaluate("document.querySelector('#schemeRenameInput').value")) === "自定义方案键位01", "Rename input should start with the current custom name");
    await setInput("#schemeRenameInput", "", "input");
    await click('[data-op="do-rename-scheme"]');
    await waitFor(async () => evaluate("document.querySelector('#schemeRenameError')?.textContent.includes('不能为空')"));
    assert(await evaluate("!!document.querySelector('#schemeRenameInput')"), "Empty rename should keep the dialog open");
    await setInput("#schemeRenameInput", "默认方案键位", "input");
    await click('[data-op="do-rename-scheme"]');
    await waitFor(async () => evaluate("document.querySelector('#schemeRenameError')?.textContent.includes('同名')"));
    assert((await evaluate("window.__DNF_PROTOTYPE__.getActiveScheme().name")) === "自定义方案键位01", "Duplicate rename must not change the scheme");
    await setInput("#schemeRenameInput", " 月城 · 连招方案 ", "input");
    await click('[data-op="do-rename-scheme"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));
    const renamed = await evaluate(`({
      name: window.__DNF_PROTOTYPE__.getActiveScheme().name,
      activeId: window.__DNF_PROTOTYPE__.state.activeSchemeId,
      selectValue: document.querySelector('#schemeSelect')?.value,
      optionTexts: [...document.querySelectorAll('#schemeSelect option')].map((el) => el.textContent.trim()),
      optionValues: [...document.querySelectorAll('#schemeSelect option')].map((el) => el.value)
    })`);
    assert(renamed.name === "月城 · 连招方案" && renamed.selectValue === renamed.activeId && renamed.optionTexts.includes("月城 · 连招方案") && renamed.optionTexts.length === 2 && renamed.optionValues.every((value) => value === "default" || value === renamed.activeId), "Renamed scheme should immediately update the dropdown, which must list only default + created schemes");
    return "rows: default locked + custom with rename/delete; empty / duplicate rejected; renamed to 月城 · 连招方案";
  });

  await step("C 新建空白方案 02：8 个按键存储与 4×8 个轮盘方向全空；未保存时新建守卫并生成 03", async () => {
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    await click('.scheme-manager-toolbar [data-op="new-blank-scheme"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.getCustomSchemes().length === 2 && window.__DNF_PROTOTYPE__.getActiveScheme().name === '自定义方案键位02'"));
    await click('[data-layer="town"]');
    const blank = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const active = p.getActiveScheme();
      return {
        id: active.id, name: active.name, slot: active.slotNumber, dirty: p.state.dirty,
        layerStores: Object.keys(p.state.layers).length,
        emptyLayers: Object.values(p.state.layers).every((map) => Object.keys(map).length === 0),
        wheelEmpty: ["l1", "l2", "r1", "r2"].every((key) => Array.isArray(p.state.wheel.slotsByTrigger[key]) && p.state.wheel.slotsByTrigger[key].length === 8 && p.state.wheel.slotsByTrigger[key].every((id) => id === null)),
        wheelTriggers: Object.values(p.state.wheel.triggers).every(Boolean),
        flags: { l2r2: p.state.scene.comboL2R2, r2l2: p.state.scene.comboR2L2 },
        callouts: document.querySelectorAll('.mapping-callout').length, lines: document.querySelectorAll('.mapping-line').length,
        emptyHint: document.querySelector('.callout-empty')?.textContent.trim() || '',
        actionTiles: document.querySelectorAll('[data-action-tile]').length,
        collectionTiles: document.querySelectorAll('[data-action-collection]').length,
        libraryCount: window.DNF_DATA.GENERAL_ACTIONS.length,
        holdSubsCustom: ["l1", "l2", "r1", "r2"].map((id) => document.querySelector('[data-layer="' + id + '"] .layer-copy small')?.textContent || null),
        selectValue: document.querySelector('#schemeSelect')?.value,
        optionTexts: [...document.querySelectorAll('#schemeSelect option')].map((el) => el.textContent.trim()),
        saveStatus: document.querySelector('#saveStatus')?.textContent.trim(),
        currentLayer: document.querySelector('#currentLayerSelect')?.selectedOptions[0]?.textContent.trim()
      };
    })()`);
    assert(blank.name === "自定义方案键位02" && blank.slot === 2, "Second custom scheme should be 自定义方案键位02 at slot 2");
    assert(blank.layerStores === 8 && blank.emptyLayers, "New blank scheme should have all 8 mapping stores empty");
    assert(blank.wheelEmpty && blank.wheelTriggers, "New blank scheme must also have all four wheel triggers empty across their eight directions, with trigger entries still enabled");
    assert(blank.flags.l2r2 === false && blank.flags.r2l2 === false, "New blank scheme should start with advanced layers off");
    assert(blank.callouts === 0 && blank.lines === 0 && blank.emptyHint.includes("还没有已映射按键"), "Blank scheme should show the no-mapping hint");
    assert(blank.actionTiles === 12 && blank.collectionTiles === 4 && blank.libraryCount === 88 && blank.dirty === false && blank.saveStatus.includes("已保存"), "Blank scheme should be clean and expose the same full 12 + 4 top-level action menu");
    assert(blank.holdSubsCustom.every((sub) => sub === null), "A: in a custom scheme the four hold-layer small texts must disappear, got " + JSON.stringify(blank.holdSubsCustom));
    assert(blank.selectValue === blank.id && blank.optionTexts.includes("自定义方案键位02") && blank.currentLayer === "常态下_城镇中", "Blank scheme should be selected with town active");
    await click('[data-page="wheel"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'wheel'"));
    const blankWheel = await evaluate(`({
      dirLabels: [...document.querySelectorAll('.wheel-seg .wheel-seg-short')].map((el) => el.textContent.trim()),
      readout: document.querySelector('#wheelReadout')?.textContent.replace(/\\s+/g, ' ').trim(),
      badgeCount: document.querySelectorAll('.wheel-library-card .tile-wheel-badge').length,
      dotCount: document.querySelectorAll('.wheel-library-card .tile-mapped-dot').length,
      clearKeyDisabled: document.querySelector('#wheelClearKeyBtn').disabled,
      clearAllDisabled: document.querySelector('#wheelClearAllBtn').disabled,
      configuredStat: document.querySelector('.wheel-reset-card .status-stats')?.textContent.replace(/\\s+/g, ' ').trim() || ''
    })`);
    assert(blankWheel.dirLabels.length === 0 && blankWheel.readout.includes("未设置"), "New blank scheme should render eight empty wheel sectors with no labels (and no icons) while the readout still says 未设置");
    assert(blankWheel.badgeCount === 0 && blankWheel.dotCount === 0 && blankWheel.clearKeyDisabled && blankWheel.clearAllDisabled && blankWheel.configuredStat.includes("已配置 0 个方向"), "New blank scheme should show no direction or any-trigger dots, disabled clear buttons and 0 configured directions");
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('.ctrl-btn[data-key="south"]');
    await click('[data-action-tile="attack"]');
    await click('[data-op="confirm"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.dirty === true"));
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.dirty === false"));
    let info = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        saved: p.getActiveScheme().data.layers.town.south, dirty: p.state.dirty, modal: document.querySelector('.modal-root')?.classList.contains('is-open'), callouts: document.querySelectorAll('.mapping-callout').length,
        wheelEmpty: Object.values(p.getActiveScheme().data.wheel.slotsByTrigger).every((slots) => slots.length === 8 && slots.every((id) => id === null))
      };
    })()`);
    assert(info.saved === "attack" && !info.dirty && !info.modal && info.callouts === 1, "Blank custom scheme should save directly into itself and show one callout");
    assert(info.wheelEmpty, "Saving a blank custom scheme after editing only key mappings must keep its wheel directions empty");
    await click('.ctrl-btn[data-key="north"]');
    await click('[data-action-tile="jump"]');
    await click('[data-op="confirm"]');
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.dirty && window.__DNF_PROTOTYPE__.getActiveScheme().name")) === "自定义方案键位02", "Scheme 02 should be dirty before the guard test");
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    await click('.scheme-manager-toolbar [data-op="new-blank-scheme"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"confirm-switch-scheme\"]')"));
    const guard = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent,
      body: document.querySelector('.modal-body')?.textContent || '',
      buttons: [...document.querySelectorAll('.modal-footer [data-op]')].map((el) => el.dataset.op),
      activeName: window.__DNF_PROTOTYPE__.getActiveScheme().name,
      customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length,
      dirty: window.__DNF_PROTOTYPE__.state.dirty
    })`);
    assert(guard.title === "当前方案有未保存修改" && guard.body.includes("自定义方案键位02") && guard.buttons.includes("confirm-switch-scheme") && guard.customs === 2 && guard.dirty, "Dirty new-blank guard should name scheme 02 and offer continue / discard");
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));
    const kept = await evaluate(`({
      activeName: window.__DNF_PROTOTYPE__.getActiveScheme().name,
      customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length,
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      north: window.__DNF_PROTOTYPE__.state.layers.town.north
    })`);
    assert(kept.activeName === "自定义方案键位02" && kept.customs === 2 && kept.dirty && kept.north === "jump", "Continue editing should preserve the unsaved scheme 02 workspace");
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    await click('.scheme-manager-toolbar [data-op="new-blank-scheme"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"confirm-switch-scheme\"]')"));
    await click('[data-op="confirm-switch-scheme"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.getCustomSchemes().length === 3 && window.__DNF_PROTOTYPE__.getActiveScheme().name === '自定义方案键位03'"));
    const third = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        name: p.getActiveScheme().name, slot: p.getActiveScheme().slotNumber, dirty: p.state.dirty,
        emptyLayers: Object.values(p.state.layers).every((map) => Object.keys(map).length === 0),
        wheelEmpty: ["l1", "l2", "r1", "r2"].every((key) => p.state.wheel.slotsByTrigger[key].every((id) => id === null)),
        callouts: document.querySelectorAll('.mapping-callout').length,
        emptyHint: document.querySelector('.callout-empty')?.textContent.trim() || '',
        actionTiles: document.querySelectorAll('[data-action-tile]').length,
        collectionTiles: document.querySelectorAll('[data-action-collection]').length,
        holdSubsCustom: ["l1", "l2", "r1", "r2"].map((id) => document.querySelector('[data-layer="' + id + '"] .layer-copy small')?.textContent || null),
        selectValue: document.querySelector('#schemeSelect')?.value, activeId: p.state.activeSchemeId
      };
    })()`);
    assert(third.name === "自定义方案键位03" && third.slot === 3 && !third.dirty && third.emptyLayers && third.wheelEmpty && third.callouts === 0 && third.emptyHint.includes("还没有已映射按键") && third.actionTiles === 12 && third.collectionTiles === 4, "Discard + new should create clean, fully blank 自定义方案键位03 (including wheel) with the full 12 + 4 top-level action menu");
    assert(third.holdSubsCustom.every((sub) => sub === null), "A: the four hold-layer small texts should also be hidden in scheme 03");
    assert(third.selectValue === third.activeId, "Scheme 03 should be selected in the dropdown");
    return "02: 8 key stores + 4×8 wheel directions empty, full two-level menu, blank wheel UI with 0 badges/dots and disabled clear buttons; save keeps wheel empty; guard keeps 02; confirm creates blank 03 with empty wheel";
  });

  await step("C 自定义方案上限：最多 5 个；满 5 个时方案管理禁用新建 / 导入", async () => {
    for (const expected of [
      { name: "自定义方案键位04", slot: 4, count: 4 },
      { name: "自定义方案键位05", slot: 5, count: 5 }
    ]) {
      await click("#schemeManageBtn");
      await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
      await click('.scheme-manager-toolbar [data-op="new-blank-scheme"]');
      await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.getCustomSchemes().length === ${expected.count} && window.__DNF_PROTOTYPE__.getActiveScheme().name === ${JSON.stringify(expected.name)}`));
      assert((await evaluate("window.__DNF_PROTOTYPE__.getActiveScheme().slotNumber")) === expected.slot, "Scheme " + expected.name + " should take slot " + expected.slot);
    }
    const five = await evaluate(`({
      names: window.__DNF_PROTOTYPE__.getCustomSchemes().map((s) => s.name),
      slots: window.__DNF_PROTOTYPE__.getCustomSchemes().map((s) => s.slotNumber),
      customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length,
      activeName: window.__DNF_PROTOTYPE__.getActiveScheme().name
    })`);
    assert(five.customs === 5 && five.names.join(",") === "月城 · 连招方案,自定义方案键位02,自定义方案键位03,自定义方案键位04,自定义方案键位05" && five.slots.join(",") === "1,2,3,4,5", "Five custom schemes should be named 01..05 progression");
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    const manager = await evaluate(`({
      rows: document.querySelectorAll('.scheme-row').length,
      newDisabled: document.querySelector('.scheme-manager-toolbar [data-op="new-blank-scheme"]')?.disabled,
      importDisabled: document.querySelector('.scheme-manager-toolbar [data-op="open-import-scheme"]')?.disabled,
      backupDisabled: document.querySelector('.scheme-manager-toolbar [data-op="open-backup-scheme"]')?.disabled,
      note: document.querySelector('.scheme-manager')?.textContent || ''
    })`);
    assert(manager.rows === 6 && manager.newDisabled && manager.importDisabled && manager.backupDisabled === false && manager.note.includes("已达 5 个上限"), "At 5 customs, new-blank / import should be disabled while backup remains available");
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));
    return "created 04, 05; at 5 customs the manager disables new/import while keeping backup available";
  });

  await step("C 满 5 个时默认方案保存只提示上限；删除非当前/当前自定义方案，空位可复用", async () => {
    await setSelect("#schemeSelect", "default");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.activeSchemeId === 'default' && window.__DNF_PROTOTYPE__.state.dirty === false"));
    await click('[data-layer="town"]');
    await click('.ctrl-btn[data-key="east"]');
    await click('[data-action-tile="jump"]');
    await click('[data-op="confirm"]');
    const edited = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return { active: p.state.activeSchemeId, dirty: p.state.dirty, liveEast: p.state.layers.town.east, defaultEast: p.state.schemes.find((s) => s.id === 'default').data.layers.town.east };
    })()`);
    assert(edited.active === "default" && edited.dirty && edited.liveEast === "jump" && edited.defaultEast === "escMenu", "Default scheme should be editable while its saved baseline stays escMenu");
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-footer [data-op=\"open-scheme-manager\"]')"));
    const blocked = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent,
      customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length,
      active: window.__DNF_PROTOTYPE__.state.activeSchemeId,
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      defaultEast: window.__DNF_PROTOTYPE__.state.schemes.find((s) => s.id === 'default').data.layers.town.east
    })`);
    assert(blocked.title.includes("上限") && blocked.customs === 5 && blocked.active === "default" && blocked.dirty && blocked.defaultEast === "escMenu", "Default save at 5 customs should only show the limit dialog and leave baseline untouched");
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));
    const ids = await evaluate("(() => { const p = window.__DNF_PROTOTYPE__; return { slot4: p.getCustomSchemes().find((s) => s.slotNumber === 4).id, slot5: p.getCustomSchemes().find((s) => s.slotNumber === 5).id }; })()");
    await setSelect("#schemeSelect", ids.slot5);
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"confirm-switch-scheme\"]')"));
    assert((await evaluate("document.querySelector('#modalTitle')?.textContent")) === "当前方案有未保存修改", "Switching away from a modified default should show the unsaved guard");
    await click('[data-op="confirm-switch-scheme"]');
    await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.activeSchemeId === ${JSON.stringify(ids.slot5)} && window.__DNF_PROTOTYPE__.state.dirty === false`));
    const switched = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        activeName: p.getActiveScheme().name, dirty: p.state.dirty, liveEast: p.state.layers.town.east,
        defaultEast: p.state.schemes.find((s) => s.id === 'default').data.layers.town.east, customs: p.getCustomSchemes().length
      };
    })()`);
    assert(switched.activeName === "自定义方案键位05" && !switched.dirty && switched.liveEast === undefined && switched.defaultEast === "escMenu" && switched.customs === 5, "Guard should discard the default edit and load blank scheme 05; default baseline stays escMenu");

    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    const pre = await evaluate(`({
      rows: document.querySelectorAll('.scheme-row').length,
      deleteButtons: document.querySelectorAll('.scheme-row [data-op="delete-scheme"]').length,
      renameButtons: document.querySelectorAll('.scheme-row [data-op="rename-scheme"]').length,
      defaultOps: document.querySelectorAll('.scheme-row.is-default [data-op]').length
    })`);
    assert(pre.rows === 6 && pre.deleteButtons === 5 && pre.renameButtons === 5 && pre.defaultOps === 0, "Manager should expose rename/delete for all 5 custom schemes and none for default");
    await click(`.scheme-row[data-scheme-row="${ids.slot4}"] [data-op="delete-scheme"]`);
    await waitFor(async () => evaluate("!!document.querySelector('.modal-footer [data-op=\"do-delete-scheme\"]')"));
    const removeOther = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent,
      body: document.querySelector('.modal-body')?.textContent || ''
    })`);
    assert(removeOther.title.includes("自定义方案键位04") && removeOther.body.includes("永久删除") && removeOther.body.includes("不会改变当前工作区"), "Delete confirmation should name scheme 04 and explain non-active scope");
    await click('[data-op="do-delete-scheme"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open') && window.__DNF_PROTOTYPE__.getCustomSchemes().length === 4"));
    const afterOther = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        activeId: p.state.activeSchemeId, activeName: p.getActiveScheme().name,
        slots: p.getCustomSchemes().map((s) => s.slotNumber), dirty: p.state.dirty,
        liveLayersEmpty: Object.values(p.state.layers).every((map) => Object.keys(map).length === 0)
      };
    })()`);
    assert(afterOther.activeId === ids.slot5 && afterOther.activeName === "自定义方案键位05" && afterOther.slots.join(",") === "1,2,3,5" && !afterOther.dirty && afterOther.liveLayersEmpty, "Deleting non-active 04 must not disturb active blank 05");
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    await click(`.scheme-row[data-scheme-row="${ids.slot5}"] [data-op="delete-scheme"]`);
    await waitFor(async () => evaluate("!!document.querySelector('.modal-footer [data-op=\"do-delete-scheme\"]')"));
    const removeActive = await evaluate("document.querySelector('.modal-body')?.textContent || ''");
    assert(removeActive.includes("这是当前正在编辑的方案") && removeActive.includes("默认方案键位"), "Deleting the active scheme should warn that it falls back to the default scheme");
    await click('[data-op="do-delete-scheme"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.activeSchemeId === 'default' && window.__DNF_PROTOTYPE__.getCustomSchemes().length === 3 && !document.querySelector('.modal-root.is-open')"));
    const afterActive = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        activeId: p.state.activeSchemeId, kind: p.getActiveScheme().kind, name: p.getActiveScheme().name,
        slots: p.getCustomSchemes().map((s) => s.slotNumber), dirty: p.state.dirty,
        liveEast: p.state.layers.town.east, defaultEast: p.state.schemes.find((s) => s.id === 'default').data.layers.town.east,
        selectValue: document.querySelector('#schemeSelect')?.value, saveStatus: document.querySelector('#saveStatus')?.textContent.trim()
      };
    })()`);
    assert(afterActive.activeId === "default" && afterActive.kind === "default" && afterActive.name === "默认方案键位", "Deleting the active custom scheme should fall back to 默认方案键位");
    assert(afterActive.slots.join(",") === "1,2,3" && !afterActive.dirty && afterActive.liveEast === "escMenu" && afterActive.defaultEast === "escMenu", "Default preset should reload intact after active deletion");
    assert(afterActive.selectValue === "default" && afterActive.saveStatus.includes("已保存"), "Dropdown and status should reflect the fallback");
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    const defaultRow = await evaluate(`({
      defaultOps: document.querySelectorAll('.scheme-row.is-default [data-op]').length,
      deleteButtons: document.querySelectorAll('.scheme-row [data-op="delete-scheme"]').length,
      rows: document.querySelectorAll('.scheme-row').length
    })`);
    assert(defaultRow.defaultOps === 0 && defaultRow.deleteButtons === 3 && defaultRow.rows === 4, "Default must remain non-deletable; only 3 custom rows remain");
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));
    return "default save at limit refused; guard switched to blank 05; non-active 04 and active 05 deleted; fallback default; default row has no delete";
  });

  await step("C 自定义方案保存全部设置并备份；非法 / 篡改代码被拒；有效代码还原为新的自定义方案", async () => {
    const id1 = await evaluate("window.__DNF_PROTOTYPE__.getCustomSchemes().find((s) => s.slotNumber === 1).id");
    await setSelect("#schemeSelect", id1);
    await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.activeSchemeId === ${JSON.stringify(id1)} && window.__DNF_PROTOTYPE__.state.dirty === false`));
    await setSelect("#deviceSelect", "xbox");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'xbox'"));
    await click('[data-layer="town"]');
    await click('.ctrl-btn[data-key="south"]');
    await click('[data-action-tile="buff"]');
    await click('[data-op="confirm"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.layers.town.south === 'buff'"));
    await click('[data-page="wheel"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'wheel'"));
    await click('[data-op="select-trigger"][data-trigger="l1"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.activeTrigger === 'l1'"));
    await evaluate(`(() => { document.querySelector('.wheel-seg[data-wheel-index="1"]').dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()`);
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.selectedSlot === 1"));
    await click('[data-op="assign-function"][data-function="shop"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1[1] === 'shop'"));
    await evaluate(`(() => { document.querySelector('.wheel-seg[data-wheel-index="2"]').dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()`);
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.selectedSlot === 2"));
    await click('[data-op="assign-function"][data-function="shop"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1[2] === 'shop'"));
    await evaluate(`(() => { document.querySelector('.wheel-seg[data-wheel-index="7"]').dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()`);
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.selectedSlot === 7"));
    await click('#wheelClearKeyBtn');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1[7] === null"));
    await click('[data-op="select-trigger"][data-trigger="l2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.activeTrigger === 'l2'"));
    await evaluate(`(() => { document.querySelector('.wheel-seg[data-wheel-index="3"]').dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()`);
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.selectedSlot === 3"));
    await click('[data-action-collection="items"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === 'items' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 6"));
    await click('.wheel-library-card [data-op="assign-function"][data-function="item1"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l2[3] === 'item1'"));
    await click('.wheel-library-card [data-op="action-back"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionCollection === null && document.querySelectorAll('.wheel-library-card [data-function]').length === 41"));
    await click('[data-op="select-trigger"][data-trigger="l1"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.activeTrigger === 'l1'"));
    await setInput('input[data-param="deadzone"]', 22, "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.deadzone === 22"));
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    if (!(await evaluate("document.querySelector('.advanced-layer-panel')?.classList.contains('is-open')"))) await click('[data-op="toggle-advanced-panel"]');
    if (!(await evaluate("window.__DNF_PROTOTYPE__.state.scene.comboL2R2 === true"))) await click('[data-op="toggle-advanced-layer"][data-combo="comboL2R2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.comboL2R2 === true"));
    await click('[data-page="vibration"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'vibration'"));
    await click('[data-op="set-strength"][data-strength="high"]');
    if (await evaluate("window.__DNF_PROTOTYPE__.state.vibration.enabled === true")) await click('[data-op="set-vibration-off"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.vibration.enabled === false"));
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('.is-advanced-group [data-layer="combo-l2r2"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'combo-l2r2'"));
    await click('.ctrl-btn[data-key="south"]');
    await click('[data-action-tile="zSkill"]');
    await click('[data-op="confirm"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.layers['combo-l2r2'].south === 'zSkill'"));
    await click('[data-layer="town"]');
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.dirty === false"));
    const saved = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const a = p.getActiveScheme();
      const d = p.state.schemes.find((s) => s.id === 'default').data;
      return {
        name: a.name, kind: a.kind, dirty: p.state.dirty, modal: document.querySelector('.modal-root')?.classList.contains('is-open'),
        hasDevice: Object.prototype.hasOwnProperty.call(a.data, 'device'), hasNative: Object.prototype.hasOwnProperty.call(a.data, 'native'), dataSouth: a.data.layers.town.south, dataAdvancedSouth: a.data.layers['combo-l2r2'].south,
        liveDevice: p.state.device,
        dataSlot1: a.data.wheel.slotsByTrigger.l1[1], dataL2Slot1: a.data.wheel.slotsByTrigger.l2[1], dataL2Slot3: a.data.wheel.slotsByTrigger.l2[3], dataDeadzone: a.data.wheel.stick.deadzone,
        dataShopCount: a.data.wheel.slotsByTrigger.l1.filter((id) => id === 'shop').length,
        dataEmptyCount: a.data.wheel.slotsByTrigger.l1.filter((id) => id === null).length,
        dataComboL2R2: a.data.scene.comboL2R2, dataComboR2L2: a.data.scene.comboR2L2, dataWxhb: a.data.scene.wxhbWindow,
        dataVibration: a.data.vibration.enabled, dataStrength: a.data.vibration.strength,
        defaultEast: d.layers.town.east, defaultFlags: { l2r2: d.scene.comboL2R2, r2l2: d.scene.comboR2L2 }
      };
    })()`);
    assert(!saved.modal && saved.kind === "custom" && saved.name === "月城 · 连招方案" && !saved.dirty, "The active custom scheme should save directly");
    assert(!saved.hasDevice && !saved.hasNative && saved.liveDevice === "xbox" && saved.dataSouth === "buff" && saved.dataAdvancedSouth === "zSkill", "V2.0 save boundary: the detected Xbox state and native mapping stay outside the saved scheme while normal/advanced mappings are stored; got " + JSON.stringify(saved));
    assert(saved.dataSlot1 === "shop" && saved.dataL2Slot1 === "appearanceWindow" && saved.dataL2Slot3 === "item1" && saved.dataDeadzone === 22 && saved.dataComboL2R2 === true && saved.dataComboR2L2 === false && saved.dataWxhb === 240, "New default archive: saving must keep L2 direction 2 at its default 装扮窗口, L2 direction 4 at item1, L1 direction 2 at shop, plus the advanced-layer flag and hidden scene window; got " + JSON.stringify(saved));
    assert(saved.dataShopCount === 2, "A: saving must keep 商城 mapped to both L1 方向 2 and 方向 3");
    assert(saved.dataEmptyCount === 1, "A: saving must keep the cleared L1 direction 8 as an empty slot");
    assert(saved.dataVibration === false && saved.dataStrength === "high", "Vibration enabled state and strength should be saved");
    assert(saved.defaultEast === "escMenu" && saved.defaultFlags.l2r2 === false && saved.defaultFlags.r2l2 === false, "The default scheme must remain untouched");
    const savedSnapshot = await evaluate("window.__DNF_PROTOTYPE__.getSnapshot()");
    const legacyBackupCode = makeLegacyBackupCode("月城 · 连招方案", { ...savedSnapshot, device: "xbox", native: false });

    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    await click('[data-op="open-backup-scheme"]');
    await waitFor(async () => evaluate("!!document.querySelector('#backupCode')"));
    backupCode = await evaluate("document.querySelector('#backupCode').value");
    const backup = await evaluate(`({
      title: document.querySelector('#modalTitle')?.textContent,
      body: document.querySelector('.modal-body')?.textContent || '',
      readOnly: document.querySelector('#backupCode')?.readOnly,
      activeName: window.__DNF_PROTOTYPE__.getActiveScheme().name,
      customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length
    })`);
    assert(backup.title === "备份当前方案" && backup.readOnly === true, "Backup dialog should show a read-only code field");
    assert(backupCode.startsWith("C"), "The controller scheme backup code must start with the C type prefix; got " + JSON.stringify(backupCode.slice(0, 12)));
    assert(backup.body.includes("月城 · 连招方案") && backup.body.includes("全部配置层映射") && backup.body.includes("C 前缀") && backup.body.includes("键鼠备份码") && backup.body.includes("紧凑编码") && backup.body.includes("内置校验"), "Backup dialog should identify the active scheme, all config layers, the C prefix and the compact built-in-validation format");
    const backupProbe = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const code = ${JSON.stringify(backupCode)};
      const decoded = p.decodeBackupCode(code);
      return { length: code.length, name: decoded.n, l2Slot4: decoded.c.wheel.slotsByTrigger.l2[3], vibration: decoded.c.vibration.enabled };
    })()`);
    assert(backupProbe.length > 0 && backupProbe.length <= 200 && backupProbe.name === "月城 · 连招方案" && backupProbe.l2Slot4 === "item1" && backupProbe.vibration === false, "The new backup code must stay within 200 chars and decode back to the saved scheme name and content; got " + JSON.stringify(backupProbe));
    assert(backupCode.length < 200 && legacyBackupCode.length > backupCode.length * 4, `The new backup code should be much shorter than the legacy format; new=${backupCode.length}, legacy=${legacyBackupCode.length}`);
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root.is-open')"));

    // Imports and scheme switches must never replace the controller detected by
    // the application. Simulate a third detected device before importing.
    await setSelect("#deviceSelect", "switch");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'switch'"));

    const beforeImport = await evaluate("(() => { const p = window.__DNF_PROTOTYPE__; return { customs: p.getCustomSchemes().length, activeId: p.state.activeSchemeId, activeName: p.getActiveScheme().name }; })()");
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    await click('[data-op="open-import-scheme"]');
    await waitFor(async () => evaluate("!!document.querySelector('#importCode')"));
    const keyboardCodeForWrongImport = await evaluate("window.__DNF_PROTOTYPE__.createKeyboardBackupCode()");
    await setInput("#importCode", keyboardCodeForWrongImport, "input");
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate("document.querySelector('#importError')?.classList.contains('is-visible')"));
    const wrongTypeInScheme = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return { error: document.querySelector('#importError')?.textContent || '', value: document.querySelector('#importCode')?.value || '', open: document.querySelector('.modal-root')?.classList.contains('is-open'), customs: p.getCustomSchemes().length, activeId: p.state.activeSchemeId };
    })()`);
    assert(wrongTypeInScheme.error.includes("键鼠方案备份码（K 开头）") && wrongTypeInScheme.error.includes("核心设置") && wrongTypeInScheme.value === keyboardCodeForWrongImport && wrongTypeInScheme.open && wrongTypeInScheme.customs === beforeImport.customs && wrongTypeInScheme.activeId === beforeImport.activeId, "Pasting a K-prefixed keyboard backup code into the scheme importer must identify it as the other scheme type, preserve the pasted text and create nothing; got " + JSON.stringify(wrongTypeInScheme));
    await setInput("#importCode", "q0A}jR?]{cTg9:^4/aJ6.+c<hVoIu?kS{B", "input");
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate(`document.querySelector('#importError')?.textContent && document.querySelector('#importError').textContent !== ${JSON.stringify(wrongTypeInScheme.error)}`));
    const oldCompact = await evaluate(`({ error: document.querySelector('#importError')?.textContent || '', customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length, activeId: window.__DNF_PROTOTYPE__.state.activeSchemeId })`);
    assert(oldCompact.error.includes("C（手柄）或 K（键鼠）开头") && oldCompact.customs === beforeImport.customs && oldCompact.activeId === beforeImport.activeId, "Unprefixed backup codes from the previous format must be rejected without creating a scheme; got " + JSON.stringify(oldCompact));
    await setInput("#importCode", "这不是备份代码", "input");
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate("document.querySelector('#importError')?.classList.contains('is-visible')"));
    const badFormat = await evaluate("document.querySelector('#importError')?.textContent || ''");
    assert(badFormat.includes("备份码格式不正确或校验失败"), "Malformed import code should be rejected with a generic format/validation message, got " + badFormat);
    const stillOpen = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return { open: document.querySelector('.modal-root').classList.contains('is-open'), input: Boolean(document.querySelector('#importCode')), customs: p.getCustomSchemes().length, activeId: p.state.activeSchemeId };
    })()`);
    assert(stillOpen.open && stillOpen.input && stillOpen.customs === beforeImport.customs && stillOpen.activeId === beforeImport.activeId, "Invalid import should keep the dialog open and create nothing");
    await setInput("#importCode", backupCode.slice(0, -6), "input");
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate(`document.querySelector('#importError')?.textContent && document.querySelector('#importError').textContent !== ${JSON.stringify(badFormat)}`));
    const tamperError = await evaluate("document.querySelector('#importError')?.textContent || ''");
    assert(/校验失败|无法解码|无法解析|格式不正确|不完整|无法识别|尾部位校验失败/.test(tamperError), "Tampered code should fail validation, got " + tamperError);
    const unchanged = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return { open: document.querySelector('.modal-root').classList.contains('is-open'), customs: p.getCustomSchemes().length, activeId: p.state.activeSchemeId };
    })()`);
    assert(unchanged.open && unchanged.customs === beforeImport.customs && unchanged.activeId === beforeImport.activeId, "Tampered import must not create or switch a scheme");
    await setInput("#importCode", backupCode, "input");
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate(`!document.querySelector('.modal-root').classList.contains('is-open') && window.__DNF_PROTOTYPE__.getCustomSchemes().length === ${beforeImport.customs + 1}`));
    const imported = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const a = p.getActiveScheme();
      const d = p.state.schemes.find((s) => s.id === 'default').data;
      return {
        customs: p.getCustomSchemes().length, activeId: p.state.activeSchemeId, name: a.name, kind: a.kind, slot: a.slotNumber,
        dirty: p.state.dirty, selectValue: document.querySelector('#schemeSelect')?.value,
        optionTexts: [...document.querySelectorAll('#schemeSelect option')].map((el) => el.textContent.trim()),
        hasDevice: Object.prototype.hasOwnProperty.call(a.data, 'device'), hasNative: Object.prototype.hasOwnProperty.call(a.data, 'native'), dataSouth: a.data.layers.town.south, dataAdvancedSouth: a.data.layers['combo-l2r2'].south,
        dataSlot1: a.data.wheel.slotsByTrigger.l1[1], dataL2Slot1: a.data.wheel.slotsByTrigger.l2[1], dataL2Slot3: a.data.wheel.slotsByTrigger.l2[3], dataDeadzone: a.data.wheel.stick.deadzone, dataComboL2R2: a.data.scene.comboL2R2,
        dataShopCount: a.data.wheel.slotsByTrigger.l1.filter((id) => id === 'shop').length,
        dataEmptyCount: a.data.wheel.slotsByTrigger.l1.filter((id) => id === null).length,
        dataComboR2L2: a.data.scene.comboR2L2, dataWxhb: a.data.scene.wxhbWindow, dataVibration: a.data.vibration.enabled, dataStrength: a.data.vibration.strength,
        liveDevice: p.state.device, liveSouth: p.state.layers.town.south, liveAdvancedSouth: p.state.layers['combo-l2r2'].south,
        liveSlot1: p.state.wheel.slotsByTrigger.l1[1], liveL2Slot1: p.state.wheel.slotsByTrigger.l2[1], liveL2Slot3: p.state.wheel.slotsByTrigger.l2[3], liveDeadzone: p.state.wheel.stick.deadzone, liveCombo: p.state.scene.comboL2R2,
        liveShopCount: p.state.wheel.slotsByTrigger.l1.filter((id) => id === 'shop').length,
        liveEmptyCount: p.state.wheel.slotsByTrigger.l1.filter((id) => id === null).length,
        liveVibration: p.state.vibration.enabled, liveStrength: p.state.vibration.strength,
        advancedRowVisible: Boolean(document.querySelector('.is-advanced-group [data-layer="combo-l2r2"]')),
        defaultEast: d.layers.town.east, defaultFlags: { l2r2: d.scene.comboL2R2, r2l2: d.scene.comboR2L2 }
      };
    })()`);
    assert(imported.name === "月城 · 连招方案（导入）" && imported.kind === "custom" && imported.slot === 4 && imported.customs === beforeImport.customs + 1 && imported.activeId !== beforeImport.activeId, "Import should create a uniquely named custom scheme in slot 04");
    assert(imported.dirty === false && imported.selectValue === imported.activeId && imported.optionTexts.includes(imported.name), "Imported scheme should be clean, active and listed in the dropdown");
    assert(!imported.hasDevice && !imported.hasNative && imported.liveDevice === "switch" && imported.dataSouth === "buff" && imported.liveSouth === "buff", "V2.0 save boundary: importing a scheme must restore its mappings but store no device/native and leave the detected controller at Switch; got " + JSON.stringify({ liveDevice: imported.liveDevice, hasDevice: imported.hasDevice, hasNative: imported.hasNative }));
    assert(imported.dataAdvancedSouth === "zSkill" && imported.liveAdvancedSouth === "zSkill" && imported.advancedRowVisible, "Import should restore the advanced-layer mapping and show its layer");
    assert(imported.dataSlot1 === "shop" && imported.liveSlot1 === "shop" && imported.dataL2Slot1 === "appearanceWindow" && imported.liveL2Slot1 === "appearanceWindow" && imported.dataL2Slot3 === "item1" && imported.liveL2Slot3 === "item1" && imported.dataDeadzone === 22 && imported.liveDeadzone === 22, "DNF8 import must restore L2 direction 2 as the default 装扮窗口, the new item1 mapping, per-trigger wheel mappings and stick deadzone");
    assert(imported.dataShopCount === 2 && imported.liveShopCount === 2, "A: DNF8 import must preserve both L1 商城 mappings (方向 2 and 方向 3) instead of deduplicating them");
    assert(imported.dataEmptyCount === 1 && imported.liveEmptyCount === 1, "A: DNF8 import must preserve the cleared empty direction 8 instead of filling it with a default");
    assert(imported.dataComboL2R2 === true && imported.liveCombo === true && imported.dataComboR2L2 === false && imported.dataWxhb === 240, "Import should restore the advanced-layer flag and hidden scene window");
    assert(imported.dataVibration === false && imported.liveVibration === false && imported.dataStrength === "high" && imported.liveStrength === "high", "Import should restore vibration settings");
    assert(imported.defaultEast === "escMenu" && imported.defaultFlags.l2r2 === false && imported.defaultFlags.r2l2 === false, "Import must not touch the built-in default scheme");

    await setSelect("#schemeSelect", "default");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.activeSchemeId === 'default'"));
    let schemeSwitchDevice = await evaluate("window.__DNF_PROTOTYPE__.state.device");
    assert(schemeSwitchDevice === "switch", "V1.23 device: switching to 默认方案键位 must not change the user's controller type; got " + schemeSwitchDevice);
    await setSelect("#schemeSelect", imported.activeId);
    await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.activeSchemeId === ${JSON.stringify(imported.activeId)}`));
    schemeSwitchDevice = await evaluate("window.__DNF_PROTOTYPE__.state.device");
    assert(schemeSwitchDevice === "switch", "V1.23 device: switching back to the imported scheme must still leave the controller type untouched; got " + schemeSwitchDevice);

    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    await click('[data-op="open-import-scheme"]');
    await waitFor(async () => evaluate("!!document.querySelector('#importCode')"));
    await setInput("#importCode", legacyBackupCode, "input");
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate("document.querySelector('#importError')?.classList.contains('is-visible')"));
    const legacyRejected = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        error: document.querySelector('#importError')?.textContent || '',
        open: document.querySelector('.modal-root').classList.contains('is-open'),
        customs: p.getCustomSchemes().length, activeId: p.state.activeSchemeId
      };
    })()`);
    assert(/校验失败|格式不正确|无法识别|不完整/.test(legacyRejected.error) && legacyRejected.open && legacyRejected.customs === imported.customs && legacyRejected.activeId === imported.activeId, "Old-format backup codes must be rejected by the new codec without changing schemes; got " + JSON.stringify(legacyRejected));
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root').classList.contains('is-open')"));
    return `new backup ${backupCode.length} chars vs legacy ${legacyBackupCode.length}; malformed + truncated + tampered rejected; old-format codes rejected; new format restored as ${imported.name}`;
  });

  await step("C 备份代码跨会话可还原：刷新清空内存后粘贴同一代码，完整恢复；手柄选择热保存保留", async () => {
    await send("Page.navigate", { url: indexUrl });
    await sleep(350);
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete' && window.__DNF_PROTOTYPE__.state.schemes.length === 1 && window.__DNF_PROTOTYPE__.state.activeSchemeId === 'default'"), 8000);
    const fresh = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const d = p.state.schemes.find((scheme) => scheme.id === 'default').data;
      return {
        customs: p.getCustomSchemes().length, schemes: p.state.schemes.length, activeName: p.getActiveScheme().name,
        device: p.state.device, preferred: window.localStorage.getItem('dnf.preferredDevice'), defaultHasDevice: Object.prototype.hasOwnProperty.call(d, 'device'), defaultHasNative: Object.prototype.hasOwnProperty.call(d, 'native'), east: p.state.layers.town.east,
        flags: { l2r2: p.state.scene.comboL2R2, r2l2: p.state.scene.comboR2L2 }, modal: document.querySelector('.modal-root')?.classList.contains('is-open'),
        advancedRows: document.querySelectorAll('.is-advanced-group [data-layer]').length
      };
    })()`);
    assert(fresh.customs === 0 && fresh.schemes === 1 && fresh.activeName === "默认方案键位" && fresh.device === "switch" && fresh.preferred === "switch" && !fresh.defaultHasDevice && !fresh.defaultHasNative && fresh.east === "escMenu" && fresh.flags.l2r2 === false && fresh.flags.r2l2 === false && !fresh.modal && fresh.advancedRows === 0, "V2.0 rollback/save boundary: a fresh session must retain the hot-saved Switch choice while the default scheme still stores no device/native; got " + JSON.stringify(fresh));
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("!!document.querySelector('.scheme-manager')"));
    await click('[data-op="open-import-scheme"]');
    await waitFor(async () => evaluate("!!document.querySelector('#importCode')"));
    await setInput("#importCode", backupCode, "input");
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root').classList.contains('is-open') && window.__DNF_PROTOTYPE__.getCustomSchemes().length === 1"));
    const restored = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const a = p.getActiveScheme();
      const d = p.state.schemes.find((s) => s.id === 'default').data;
      return {
        name: a.name, kind: a.kind, slot: a.slotNumber, dirty: p.state.dirty, customs: p.getCustomSchemes().length, activeId: p.state.activeSchemeId,
        device: p.state.device, hasDevice: Object.prototype.hasOwnProperty.call(a.data, 'device'), hasNative: Object.prototype.hasOwnProperty.call(a.data, 'native'), south: p.state.layers.town.south, advancedSouth: p.state.layers['combo-l2r2'].south,
        slot1: p.state.wheel.slotsByTrigger.l1[1], l2Slot1: p.state.wheel.slotsByTrigger.l2[1], l2Slot3: p.state.wheel.slotsByTrigger.l2[3], deadzone: p.state.wheel.stick.deadzone, combo: p.state.scene.comboL2R2,
        shopCount: p.state.wheel.slotsByTrigger.l1.filter((id) => id === 'shop').length,
        emptyCount: p.state.wheel.slotsByTrigger.l1.filter((id) => id === null).length,
        wxhb: p.state.scene.wxhbWindow, vibration: p.state.vibration.enabled, strength: p.state.vibration.strength,
        selectValue: document.querySelector('#schemeSelect')?.value,
        optionTexts: [...document.querySelectorAll('#schemeSelect option')].map((el) => el.textContent.trim()),
        advancedRowVisible: Boolean(document.querySelector('.is-advanced-group [data-layer="combo-l2r2"]')),
        defaultHasDevice: Object.prototype.hasOwnProperty.call(d, 'device'), defaultEast: d.layers.town.east
      };
    })()`);
    assert(restored.name === "月城 · 连招方案" && restored.kind === "custom" && restored.slot === 1 && restored.customs === 1, "Fresh-session import should create 月城 · 连招方案 in slot 01 (no duplicate suffix)");
    assert(!restored.dirty && restored.selectValue === restored.activeId && restored.optionTexts.includes(restored.name), "Fresh-session imported scheme should be clean, active and listed");
    assert(restored.device === "switch" && !restored.hasDevice && !restored.hasNative && restored.south === "buff" && restored.advancedSouth === "zSkill" && restored.advancedRowVisible, "V2.0 save boundary: fresh-session import should restore mappings, store no device/native, and keep the detected controller at Switch; got " + restored.device);
    assert(restored.slot1 === "shop" && restored.l2Slot1 === "appearanceWindow" && restored.l2Slot3 === "item1" && restored.deadzone === 22 && restored.combo === true && restored.wxhb === 240, "Fresh-session import should restore the new L2 default 装扮窗口, the wheel item1 mapping, other per-trigger mappings, advanced-layer flag and hidden scene window");
    assert(restored.shopCount === 2, "A: fresh-session import must keep 商城 in both L1 方向 2 and 方向 3");
    assert(restored.emptyCount === 1, "A: fresh-session import must keep L1 direction 8 empty");
    assert(restored.vibration === false && restored.strength === "high" && !restored.defaultHasDevice && restored.defaultEast === "escMenu", "Fresh-session import should restore vibration and leave the default scheme untouched, with no device field");
    await setSelect("#deviceSelect", "playstation");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'playstation' && window.localStorage.getItem('dnf.preferredDevice') === 'playstation'"));
    return "reload returned to default-only with the hot-saved Switch choice retained; same DNF8 code restored as clean custom 01 while no device/native entered scheme content";
  });

  await step("按键映射清空本层按键：位于手柄区左下角，仅清空当前配置层、空层禁用、取消不改动、确认后刷新", async () => {
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('[data-layer="town"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'town' && !!document.querySelector('#mappingClearLayerBtn')"));
    const before = await evaluate(`(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
      const p = window.__DNF_PROTOTYPE__;
      const btn = document.querySelector('#mappingClearLayerBtn');
      const stage = document.querySelector('.stage-card .controller-stage');
      const guide = document.querySelector('.stage-guide');
      return {
        label: btn.textContent.replace(/\\s+/g, ' ').trim(),
        aria: btn.getAttribute('aria-label') || '',
        title: btn.getAttribute('title') || '',
        disabled: btn.disabled,
        button: r(btn), stage: r(stage), guide: r(guide),
        count: Object.keys(p.state.layers.town).length,
        town: JSON.parse(JSON.stringify(p.state.layers.town)),
        others: JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(p.state.layers).filter(([key]) => key !== 'town')))),
        dirty: p.state.dirty,
        pending: p.state.pendingAction
      };
    })()`);
    assert(before.label === "清空本层按键" && before.disabled === false && before.count > 0, "Mapping clear-layer button should be enabled with the label 清空本层按键 when the current layer has mappings; got " + before.label + " / " + before.count);
    assert(before.aria.includes("当前配置层") && before.title.includes("当前配置层"), "Clear-layer button should explain that only the current configuration layer is cleared");
    assert(before.button.left - before.stage.left <= 24 && before.stage.bottom - before.button.bottom <= 24 && before.button.top > before.stage.top + before.stage.height * 0.6, "Clear-layer button must sit at the bottom-left of the controller stage; offsets left=" + (before.button.left - before.stage.left).toFixed(1) + ", bottom=" + (before.stage.bottom - before.button.bottom).toFixed(1));
    assert(before.button.right <= before.guide.left + 1, "Clear-layer button must not overlap the stage guide hints");

    await click('#mappingClearLayerBtn');
    await waitFor(async () => evaluate("document.querySelector('.modal-root')?.classList.contains('is-open')"));
    const dialog = await evaluate(`({
      title: document.querySelector('.modal-root .modal-title')?.textContent.trim() || document.querySelector('.modal-root h2')?.textContent.trim() || '',
      body: document.querySelector('.modal-root .modal-body')?.textContent.replace(/\\s+/g, ' ').trim() || document.querySelector('.modal-root')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      confirm: document.querySelector('.modal-root [data-op="do-clear-layer"]')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      cancel: Boolean(document.querySelector('.modal-root [data-op="close-modal"]'))
    })`);
    assert(dialog.title.includes("清空") && dialog.title.includes("城镇中") && dialog.body.includes("只影响当前配置层") && dialog.body.includes("摇杆轮盘与场景扩展均不受影响"), "Clear-layer dialog should name the current layer and state its scope; got " + dialog.title);
    assert(dialog.confirm === "清空本层按键" && dialog.cancel, "Clear-layer dialog should offer 取消 / 清空本层按键");
    await click('.modal-root [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    const cancelled = await evaluate(`({
      town: JSON.parse(JSON.stringify(window.__DNF_PROTOTYPE__.state.layers.town)),
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      pending: window.__DNF_PROTOTYPE__.state.pendingAction
    })`);
    assert(stableStringify(cancelled.town) === stableStringify(before.town) && cancelled.dirty === before.dirty && cancelled.pending === before.pending, "Cancelling the clear-layer dialog must change nothing");

    await click('#mappingClearLayerBtn');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root [data-op=\"do-clear-layer\"]')"));
    await click('.modal-root [data-op="do-clear-layer"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    const after = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const btn = document.querySelector('#mappingClearLayerBtn');
      return {
        town: JSON.parse(JSON.stringify(p.state.layers.town)),
        others: JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(p.state.layers).filter(([key]) => key !== 'town')))),
        disabled: btn.disabled,
        stats: document.querySelector('.status-stats')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        saveStatus: document.querySelector('#saveStatus')?.textContent.trim() || '',
        callouts: document.querySelectorAll('.mapping-callout').length,
        lines: document.querySelectorAll('.mapping-line').length,
        activeLayer: p.state.selectedLayer,
        pending: p.state.pendingAction,
        recording: p.state.recording,
        dirty: p.state.dirty,
        modalOpen: document.querySelector('.modal-root')?.classList.contains('is-open')
      };
    })()`);
    assert(Object.keys(after.town).length === 0 && after.disabled === true, "Clearing should empty the current layer's hand-button mappings and disable the empty-layer button");
    assert(stableStringify(after.others) === stableStringify(before.others), "Clear current layer must not touch any other configuration layer store");
    assert(after.stats.includes("已配置 0 个按键") && after.saveStatus.includes("未保存修改") && after.dirty === true && after.pending === null && after.recording === false && !after.modalOpen, "After clearing, status, preview state, pending selection, dirty flag and modal must refresh");
    assert(after.callouts === 0 && after.lines === 0 && after.activeLayer === "town", "The controller callouts and mapping lines must refresh to empty while the current layer stays selected");
    await click('#mappingClearLayerBtn');
    await sleep(120);
    assert(!(await evaluate("document.querySelector('.modal-root')?.classList.contains('is-open')")), "Disabled clear-layer button must not open a dialog");
    await click('[data-layer="dungeon"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'dungeon' && document.querySelector('#mappingClearLayerBtn')?.disabled === false"));
    await click('[data-layer="town"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'town' && document.querySelector('#mappingClearLayerBtn')?.disabled === true"));
    return `bottom-left button (offset ${(before.button.left - before.stage.left).toFixed(1)}px), current layer only; other ${Object.keys(before.others).length} layer stores unchanged; cancel keeps data, confirm empties + marks dirty, empty layer disables, other layer enables again`;
  });

  await step("V1.16 自动切换：高级设置内默认开启，关闭后城镇/副本映射同步、映射页顶部状态注释切换", async () => {
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('[data-layer="dungeon"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedLayer === 'dungeon'"));
    await click('[data-page="vibration"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'vibration'"));
    await click('[data-op="toggle-advanced-mode"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.advancedMode === true"));
    const before = await evaluate(`({
      auto: window.__DNF_PROTOTYPE__.state.scene.autoSwitch,
      title: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]')?.closest('.param-toggle')?.querySelector('.param-toggle-copy b')?.textContent.trim(),
      switchDisabled: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]')?.disabled
    })`);
    assert(before.auto === true && before.title === "城镇/副本自动切换已开启" && before.switchDisabled === false, "自动切换 must default on and become operable when 高级模式 is on");
    await click('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.autoSwitch === false"));
    let info = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        auto: p.state.scene.autoSwitch,
        title: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]')?.closest('.param-toggle')?.querySelector('.param-toggle-copy b')?.textContent.trim(),
        checked: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]')?.getAttribute('aria-checked'),
        town: JSON.parse(JSON.stringify(p.state.layers.town)),
        dungeon: JSON.parse(JSON.stringify(p.state.layers.dungeon)),
        townCount: Object.keys(p.state.layers.town).length,
        dungeonCount: Object.keys(p.state.layers.dungeon).length
      };
    })()`);
    assert(info.auto === false && info.title === "城镇/副本自动切换已关闭" && info.checked === "false", "自动切换 off must update the visible title to 城镇/副本自动切换已关闭");
    assert(info.townCount > 0 && JSON.stringify(info.town) === JSON.stringify(info.dungeon), "Turning auto-switch off must make 城镇中 and 副本中 hand-key mappings identical; town=" + info.townCount + ", dungeon=" + info.dungeonCount);
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    info = await evaluate(`({
      note: document.querySelector('.stage-auto-note')?.textContent.replace(/\\s+/g, ' ').trim(),
      offClass: document.querySelector('.stage-auto-note')?.classList.contains('is-off'),
      selected: window.__DNF_PROTOTYPE__.state.selectedLayer
    })`);
    assert(info.note === "城镇/副本自动切换已关闭" && info.offClass && info.selected === "dungeon", "Mapping page must show 城镇/副本自动切换已关闭 above the controller image while auto-switch is off");
    await click('.ctrl-btn[data-key="south"]');
    await click('[data-action-tile="jump"]');
    await click('[data-op="confirm"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.layers.dungeon.south === 'jump' && window.__DNF_PROTOTYPE__.state.layers.town.south === 'jump'"));
    info = await evaluate(`({
      town: window.__DNF_PROTOTYPE__.state.layers.town,
      dungeon: window.__DNF_PROTOTYPE__.state.layers.dungeon,
      note: document.querySelector('.stage-auto-note')?.textContent.replace(/\\s+/g, ' ').trim(),
      dirty: window.__DNF_PROTOTYPE__.state.dirty
    })`);
    assert(JSON.stringify(info.town) === JSON.stringify(info.dungeon) && info.town.south === "jump" && info.dungeon.south === "jump" && info.note === "城镇/副本自动切换已关闭" && info.dirty, "Editing one scene layer while auto-switch is off must mirror the change to the other and keep the off note");
    await click('[data-op="clear"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.layers.dungeon.south === undefined && window.__DNF_PROTOTYPE__.state.layers.town.south === undefined"));
    assert(JSON.stringify(await evaluate("window.__DNF_PROTOTYPE__.state.layers.town")) === JSON.stringify(await evaluate("window.__DNF_PROTOTYPE__.state.layers.dungeon")), "Clearing a mapping while auto-switch is off must also mirror to the other scene layer");
    await click('[data-page="vibration"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'vibration'"));
    await click('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.autoSwitch === true"));
    info = await evaluate(`({
      title: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]')?.closest('.param-toggle')?.querySelector('.param-toggle-copy b')?.textContent.trim(),
      checked: document.querySelector('.advanced-mode-card [data-op="toggle-scene"][data-flag="autoSwitch"]')?.getAttribute('aria-checked')
    })`);
    assert(info.title === "城镇/副本自动切换已开启" && info.checked === "true", "Turning auto-switch back on must restore the 已开启 label");
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    info = await evaluate(`({
      note: document.querySelector('.stage-auto-note')?.textContent.replace(/\\s+/g, ' ').trim(),
      onClass: document.querySelector('.stage-auto-note')?.classList.contains('is-on')
    })`);
    assert(info.note === "城镇/副本自动切换已开启" && info.onClass, "Mapping page must show 城镇/副本自动切换已开启 above the controller image while auto-switch is on");
    return "advanced on unlocks the switch; off makes town/dungeon maps identical (dungeon source selected), mapping-page note reads 已关闭/off, confirm and clear both mirror, on restores 已开启/on";
  });

  await step("新备份码紧凑性：默认、修改态与极端密集态均不超过 200 字符", async () => {
    const compact = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const canonical = (value) => JSON.stringify(value, (key, item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return item;
        return Object.keys(item).sort().reduce((out, name) => { out[name] = item[name]; return out; }, {});
      });
      const initialCode = p.createBackupCode();
      const initialRoundTrip = canonical(p.decodeBackupCode(initialCode).c) === canonical(p.getSnapshot());
      const state = p.state;
      const keys = Array.from(new Set(Object.values(window.CONTROLLER_SPECS || {}).flatMap((spec) => (spec.hotspots || []).map((item) => item.key))));
      const actions = window.DNF_DATA.GENERAL_ACTIONS.slice();
      const scheme = p.getActiveScheme();
      const originalName = scheme.name;
      const longName = "二十字符超长方案名称用于压缩极限测试一二";
      scheme.name = longName;
      state.layers = Object.fromEntries(Object.keys(state.layers).map((layerKey, layerIndex) => [layerKey, Object.fromEntries(keys.map((key, keyIndex) => [key, actions[(layerIndex * 3 + keyIndex) % actions.length]]))]));
      for (const trigger of ["l1", "l2", "r1", "r2"]) {
        state.wheel.slotsByTrigger[trigger] = Array.from({ length: 8 }, (_, index) => window.DNF_DATA.WHEEL_FUNCTIONS[(index + trigger.length) % window.DNF_DATA.WHEEL_FUNCTIONS.length].id);
        state.wheel.triggers[trigger] = true;
      }
      state.wheel.stick = { sprint: false, deadzone: 22, run: 88, interval: 95, click: 111, mouse: false, mouseSpeed: 75, l3r3: false };
      state.scene = { autoSwitch: false, antiMistouch: true, wxhb: true, wxhbWindow: 300, wxhbOnlyAction: true, wxhbBoth: false, comboL2R2: false, comboR2L2: false, dynamicOverlay: true, miniCopy: true, debugHighlight: false, overlayOpacity: 55, overlayScale: 90, overlayPosition: "bottom", quickChat: false, quickRepair: true, quickPickup: true, quickSellWhite: true, quickDismantleWhite: false, quickClaimMail: true, quickAutoNext: true };
      state.vibration = { enabled: false, strength: "high" };
      const denseCode = p.createBackupCode();
      const denseDecoded = p.decodeBackupCode(denseCode);
    const denseRoundTrip = canonical(denseDecoded.c) === canonical(p.getSnapshot());
      p.state.rapidFire = window.DNF_RAPID_FIRE.normalize({
        enabled: true,
        hotkey: { code: "F8", ctrl: false, alt: false, shift: false, meta: false },
        pool: ["south", "east", "west", "north", "l1", "r1", "l2", "r2"],
        frequencyHz: 20
      });
      let denseRapidFire;
      try {
        const rapidCode = p.createBackupCode();
        const rapidDecoded = p.decodeBackupCode(rapidCode);
        denseRapidFire = {
          ok: true,
          length: rapidCode.length,
          roundTrip: JSON.stringify(rapidDecoded.c.rapidFire) === JSON.stringify(p.state.rapidFire)
        };
      } catch (error) {
        denseRapidFire = { ok: false, message: error.message };
      }
      p.state.rapidFire = window.DNF_RAPID_FIRE.defaults();
      scheme.name = originalName;
      return {
        keyCount: keys.length, initial: { length: initialCode.length, roundTrip: initialRoundTrip },
        dense: { length: denseCode.length, roundTrip: denseRoundTrip, name: denseDecoded.n, mappingCount: Object.values(p.getSnapshot().layers).reduce((total, map) => total + Object.keys(map).length, 0) },
        denseRapidFire
      };
    })()`);
    assert(compact.keyCount === 17 && compact.dense.mappingCount === 136, "The dense backup stress case should cover 17 buttons in each of 8 layers; got " + JSON.stringify({ keyCount: compact.keyCount, mappings: compact.dense.mappingCount }));
    assert(compact.initial.length > 0 && compact.initial.length <= 200 && compact.initial.roundTrip, "The default backup code must stay within 200 characters and round-trip; got " + JSON.stringify(compact.initial));
    assert(compact.dense.length > 0 && compact.dense.length <= 200 && compact.dense.roundTrip, "Even the dense 136-mapping stress case must stay within 200 characters and round-trip; got " + JSON.stringify(compact.dense));
    assert(compact.dense.name === "", "When a long scheme name would push the dense code past 200 characters, the name must be omitted to protect the length limit; got " + JSON.stringify(compact.dense.name));
    assert((compact.denseRapidFire.ok && compact.denseRapidFire.length <= 200 && compact.denseRapidFire.roundTrip) || (!compact.denseRapidFire.ok && compact.denseRapidFire.message.includes("200 字符")), "Even a 136-mapping dense scheme with custom rapid-fire must either fit the 200-character cap or refuse with a clear 200-character message; got " + JSON.stringify(compact.denseRapidFire));
    return `current state ${compact.initial.length} chars; dense 136-mapping stress case ${compact.dense.length} chars with name omitted; custom rapid-fire dense case ${JSON.stringify(compact.denseRapidFire)}`;
  });

  await step("方案一 P0：工具链模块导入、浏览器参数化与审计产物摘要同步", async () => {
    const toolSources = Object.fromEntries(
      ["build-audit.mjs", "verify.mjs", "capture.mjs", "measure.mjs", "runtime-config.mjs"].map((name) => [
        name,
        readFileSync(join(root, "tools", name), "utf8")
      ])
    );
    assert(
      toolSources["build-audit.mjs"].includes('from "./audit-data.mjs"') &&
        toolSources["verify.mjs"].includes('from "./audit-data.mjs"'),
      "Audit tooling must import the actual audit-data.mjs module name"
    );
    for (const name of ["capture.mjs", "measure.mjs", "verify.mjs"]) {
      assert(
        toolSources[name].includes('from "./runtime-config.mjs"') &&
          toolSources[name].includes("BROWSER_PATH") &&
          !toolSources[name].includes("const edgePath = process.env." + "EDGE_PATH"),
        `${name} must use the shared browser/target configuration instead of a hard-coded executable`
      );
    }
    assert(
      toolSources["runtime-config.mjs"].includes("--browser") &&
        toolSources["runtime-config.mjs"].includes("EDGE_PATH") &&
        toolSources["runtime-config.mjs"].includes("--target-marker") &&
        toolSources["runtime-config.mjs"].includes("DNF_TARGET_MARKER"),
      "Runtime configuration must support CLI and environment overrides with a default fallback"
    );
    const indexSource = readFileSync(join(root, "index.html"), "utf8");
    const rapidSource = readFileSync(join(root, "rapid-fire-adapter.js"), "utf8");
    assert(
      indexSource.includes('<script src="controllers.js"></script>') &&
        indexSource.includes('<script src="rapid-fire-adapter.js"></script>') &&
        indexSource.includes('<script src="views.js"></script>') &&
        indexSource.indexOf('src="rapid-fire-adapter.js"') > indexSource.indexOf('src="controllers.js"') &&
        indexSource.indexOf('src="rapid-fire-adapter.js"') < indexSource.indexOf('src="views.js"') &&
        rapidSource.includes("function defaults()") &&
        rapidSource.includes("hotkeyFromEvent") &&
        !rapidSource.includes("localStorage.getItem") &&
        !rapidSource.includes("localStorage.setItem") &&
        !rapidSource.includes("STORAGE_KEY") &&
        rapidSource.includes("window.DNF_RAPID_FIRE"),
      "The rapid-fire adapter must be a local scheme model loaded after controller specs and before views, with keyboard capture and no standalone storage key"
    );
    const audit = readFileSync(join(root, "ACTION-AUDIT.md"), "utf8");
    const digest = createHash("sha256")
      .update(JSON.stringify({ rows: AUDIT_ROWS, extras: AUDIT_EXTRAS, decisions: AUDIT_DECISIONS }))
      .digest("hex")
      .slice(0, 16)
      .toUpperCase();
    assert(
      audit.includes("**产物版本：** V3.4.0") && audit.includes(`sha256:${digest}`),
      `ACTION-AUDIT.md must carry the generator version and current data digest sha256:${digest}`
    );
    return `imports resolve; --browser/EDGE_PATH/BROWSER_PATH and --target-marker supported; adapter script order verified; audit digest ${digest}`;
  });

  // Plan 1 additions run after a clean navigation so they do not inherit the
  // dense backup stress state above.
  await send("Page.navigate", { url: indexUrl });
  await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
  await sleep(350);

  await step("整合版 A04：顶部方案字体、省略策略与设置按钮间距", async () => {
    const info = await evaluate(`(() => {
      const scheme = document.querySelector('#schemeSelect');
      const schemeStyle = getComputedStyle(scheme);
      const field = document.querySelector('.field-scheme');
      const row = document.querySelector('.scheme-select-row');
      return {
        schemeFont: schemeStyle.fontFamily,
        schemeOverflow: schemeStyle.textOverflow,
        schemeWhiteSpace: schemeStyle.whiteSpace,
        schemeTitle: scheme.title,
        selectWidth: scheme.getBoundingClientRect().width,
        fieldWidth: field ? parseFloat(getComputedStyle(field).width) : 0,
        gap: row ? parseFloat(getComputedStyle(row).columnGap || getComputedStyle(row).gap) : 0,
        defaultVisible: scheme.value === 'default' && scheme.title.includes('默认方案键位')
      };
    })()`);
    assert(
      /YaHei|Noto Sans SC|PingFang/i.test(info.schemeFont) && info.schemeOverflow === "ellipsis" && info.schemeWhiteSpace === "nowrap" && info.defaultVisible,
      "Topbar scheme select must use the UI font, single-line ellipsis and a full-name title"
    );
    assert(info.fieldWidth === 192 && info.gap === 16 && info.selectWidth >= 120, "V2.9: the scheme field must narrow further to 192px at 1600 while keeping the default scheme name readable and a 16px gap to the settings button; got " + JSON.stringify(info));
    return `scheme ${info.schemeFont.split(',')[0]} + ellipsis; select ${info.selectWidth.toFixed(1)}px; gap ${info.gap}px; field ${info.fieldWidth}px`;
  });

  await step("方案一 P1：右侧映射引线间距与激活点/开关对比度", async () => {
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await sleep(150);
    const spacing = await evaluate(`(() => {
      const tags = [...document.querySelectorAll('.mapping-callout.side-right')].map((el) => el.getBoundingClientRect()).sort((a, b) => a.top - b.top);
      return {
        count: tags.length,
        minGap: tags.length > 1 ? Math.min(...tags.slice(1).map((rect, i) => rect.top - tags[i].top)) : null,
        heights: [...new Set(tags.map((rect) => Math.round(rect.height)))],
        calloutHeight: parseFloat(getComputedStyle(document.querySelector('.mapping-callout')).height)
      };
    })()`);
    assert(spacing.count >= 2 && spacing.minGap >= 39 && spacing.calloutHeight === 32, "Right-side callouts must keep a 32px card and at least 8px clear vertical gap; got " + JSON.stringify(spacing));
    await click('[data-op="toggle-action-mapped-dots"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.showActionMappedDots === true"));
    const contrast = await evaluate(`(() => {
      const dot = document.querySelector('.tile-mapped-dot');
      const toggle = document.querySelector('#nativeToggle');
      const dotStyle = dot ? getComputedStyle(dot) : null;
      const toggleStyle = toggle ? getComputedStyle(toggle) : null;
      return {
        dot: dotStyle ? { width: parseFloat(dotStyle.width), border: parseFloat(dotStyle.borderTopWidth), shadow: dotStyle.boxShadow } : null,
        toggle: toggleStyle ? { border: toggleStyle.borderTopColor, shadow: toggleStyle.boxShadow } : null
      };
    })()`);
    assert(contrast.dot && contrast.dot.width >= 9 && contrast.dot.border === 0 && contrast.dot.shadow !== "none", "Mapped-action dots must be at least 9px with a strong glow while remaining a solid inner circle");
    assert(contrast.toggle && contrast.toggle.border !== "rgba(0, 0, 0, 0)" && contrast.toggle.shadow !== "none", "Active topbar switch must retain a visible border and glow");
    return `right callouts ${spacing.count}, min gap ${spacing.minGap}px, height ${spacing.calloutHeight}px; dots ${contrast.dot.width}px + ring`;
  });

  await step("整合版 B06–B08：大小写拼音搜索、常用/最近/已配置筛选与确认保护", async () => {
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(350);
    const initial = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return { dirty: p.state.dirty, south: p.state.layers.town.south, selectedKey: p.state.selectedKey, pinyinEntries: Object.keys(window.DNF_ACTION_PINYIN || {}).length, placeholder: document.querySelector('#actionSearch')?.getAttribute('placeholder') || '', marks: document.querySelectorAll('.tile-configured-mark, .action-tile.is-configured-here').length };
    })()`);
    assert(initial.pinyinEntries === 88 && initial.placeholder.includes("拼音") && !initial.dirty && initial.marks === 0, "Pinyin index, search hint and removal of the dropped marker must be in place; got " + JSON.stringify(initial));
    await setInput("#actionSearch", "HUDONG", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionSearch === 'HUDONG' && document.querySelectorAll('[data-action-tile]').length === 2"));
    let info = await evaluate(`({ ids: [...document.querySelectorAll('[data-action-tile]')].map((el) => el.dataset.actionTile), selectedKey: window.__DNF_PROTOTYPE__.state.selectedKey, dirty: window.__DNF_PROTOTYPE__.state.dirty, title: document.querySelector('.action-context b')?.textContent || '' })`);
    assert(info.ids.includes("interact") && info.ids.includes("ext9") && info.selectedKey === initial.selectedKey && info.dirty === false && info.title.includes("搜索"), "Uppercase full-pinyin search HUDONG must find 互动 and 功能互动菜单 without changing the selected key or dirty state; got " + JSON.stringify(info));
    await setInput("#actionSearch", "WpCk", "input");
    await waitFor(async () => evaluate("document.querySelectorAll('[data-action-tile]').length === 1 && [...document.querySelectorAll('[data-action-tile]')].every((el) => el.dataset.actionTile === 'bag')"));
    info = await evaluate(`({ ids: [...document.querySelectorAll('[data-action-tile]')].map((el) => el.dataset.actionTile), title: document.querySelector('.action-context b')?.textContent || '' })`);
    assert(info.ids[0] === "bag", "Mixed-case pinyin initials WpCk must find 物品窗口");
    await setInput("#actionSearch", "JinEng", "input");
    await waitFor(async () => evaluate("document.querySelectorAll('[data-action-tile]').length > 1 && Boolean(document.querySelector('[data-action-tile=\"zSkill\"]')) && Boolean(document.querySelector('[data-action-tile=\"skillBar\"]'))"));
    info = await evaluate(`({ count: document.querySelectorAll('[data-action-tile]').length, hasSkill: Boolean(document.querySelector('[data-action-tile="zSkill"]')), hasWindow: Boolean(document.querySelector('[data-action-tile="skillBar"]')) })`);
    assert(info.count > 1 && info.hasSkill && info.hasWindow, "Mixed-case full pinyin JinEng must match multiple 技能 actions");
    await click('[data-op="clear-action-search"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionSearch === ''"));
    await click('[data-op="set-action-filter"][data-filter="common"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionFilter === 'common'"));
    info = await evaluate(`({ count: document.querySelectorAll('[data-action-tile]').length, ids: [...document.querySelectorAll('[data-action-tile]')].map((el) => el.dataset.actionTile) })`);
    assert(info.count === 10 && info.ids.includes("bag") && info.ids.includes("interact"), "Common filter must expose the curated 10 actions");
    await click('[data-op="set-action-filter"][data-filter="recent"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionFilter === 'recent'"));
    info = await evaluate(`({ tiles: document.querySelectorAll('[data-action-tile]').length, empty: Boolean(document.querySelector('.action-empty-state')), recent: window.__DNF_PROTOTYPE__.state.recentActions.length })`);
    assert(info.tiles === 0 && info.empty && info.recent === 0, "Recent filter must show an empty state before any mapping is confirmed");
    await click('[data-op="set-action-filter"][data-filter="common"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionFilter === 'common'"));
    await click('[data-action-tile="bag"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.pendingAction === 'bag'"));
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.layers.town.south")) === initial.south, "Selecting an action must not overwrite the saved mapping before confirmation");
    await click('[data-op="confirm"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.layers.town.south === 'bag' && window.__DNF_PROTOTYPE__.state.recentActions[0] === 'bag'"));
    await click('[data-op="set-action-filter"][data-filter="recent"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionFilter === 'recent'"));
    info = await evaluate(`({ count: document.querySelectorAll('[data-action-tile]').length, ids: [...document.querySelectorAll('[data-action-tile]')].map((el) => el.dataset.actionTile) })`);
    assert(info.count === 1 && info.ids[0] === "bag", "Recent filter must show the confirmed mapping");
    await click('[data-op="set-action-filter"][data-filter="configured"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionFilter === 'configured'"));
    info = await evaluate(`({ count: document.querySelectorAll('[data-action-tile]').length, marks: document.querySelectorAll('.tile-configured-mark, .action-tile.is-configured-here').length, bag: Boolean(document.querySelector('[data-action-tile="bag"]')) })`);
    assert(info.count === 6 && info.marks === 0 && info.bag, "Configured filter must reflect six unique current-layer actions while the dropped diamond marker stays absent; got " + JSON.stringify(info));
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(300);
    return "HUDONG→互动 + 功能互动菜单; WpCk→物品窗口; JinEng→multiple skills; common 10; recent empty→bag; configured six unique actions without B09 marker; pending confirm respected";
  });

  await step("方案一 P2：导入校验失败与方案已满均保留用户粘贴文本", async () => {
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click("#schemeManageBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root')?.classList.contains('is-open')"));
    await click('[data-op="open-import-scheme"]');
    await waitFor(async () => evaluate("document.querySelector('#importCode') !== null"));
    const pasted = "NOT-A-VALID-CODE-保留我";
    await setInput("#importCode", pasted, "input");
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate("document.querySelector('#importError')?.classList.contains('is-visible')"));
    let info = await evaluate(`({ value: document.querySelector('#importCode')?.value, modal: document.querySelector('.modal-root')?.classList.contains('is-open'), error: document.querySelector('#importError')?.textContent || '' })`);
    assert(info.value === pasted && info.modal, "Invalid backup code must leave the modal open and preserve the pasted text");
    await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      for (let i = 1; i <= 5; i += 1) {
        p.state.schemes.push({ id: 'plan1-test-' + i, kind: 'custom', name: '方案一测试' + i, slotNumber: i, data: p.getSnapshot() });
      }
      return true;
    })()`);
    await click('[data-op="do-import-scheme"]');
    await waitFor(async () => evaluate("(document.querySelector('#importError')?.textContent || '').includes('上限')"));
    info = await evaluate(`({ value: document.querySelector('#importCode')?.value, modal: document.querySelector('.modal-root')?.classList.contains('is-open'), error: document.querySelector('#importError')?.textContent || '' })`);
    assert(info.value === pasted && info.modal && info.error.includes("上限"), "A full five-slot workspace must reject import without clearing the pasted text");
    await click("#modalRoot [data-op='close-modal']");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    return "invalid code and 5/5 slot limit both preserve textarea value and keep modal open";
  });

  await step("本轮 01：核心设置使用 K/C 前缀备份码，无输入演示区，默认键鼠与游戏内输入联动", async () => {
    await evaluate("localStorage.removeItem('dnf.coreSwitch'); localStorage.removeItem('dnf.keyboardScheme')");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(300);
    const placement = await evaluate(`(() => {
      const bar = document.querySelector('.global-bar');
      const title = bar.querySelector('.global-title');
      const core = document.querySelector('#coreSettingsBtn');
      const device = bar.querySelector('.field-device');
      const guide = document.querySelector('#guideToggleBtn');
      const temp = document.querySelector('#tempSaveBtn');
      const r = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width }; };
      const barChildren = [...bar.children].map((el) => el.id || el.className);
      return {
        order: barChildren,
        titleBeforeCore: Boolean(title.compareDocumentPosition(core) & Node.DOCUMENT_POSITION_FOLLOWING),
        coreBeforeDevice: Boolean(core.compareDocumentPosition(device) & Node.DOCUMENT_POSITION_FOLLOWING),
        guide: r(guide), temp: r(temp),
        topbarOverflow: document.querySelector('.topbar').scrollWidth > document.querySelector('.topbar').clientWidth + 1,
        guideText: guide.textContent.replace(/\\s+/g, ' ').trim(),
        coreCopy: core.textContent.replace(/\\s+/g, ' ').trim(),
        coreMode: core.dataset.mode,
        modeLabel: document.querySelector('#coreSettingsState')?.textContent.trim()
      };
    })()`);
    assert(placement.titleBeforeCore && placement.coreBeforeDevice && placement.order.indexOf('coreSettingsBtn') === placement.order.indexOf('global-title') + 1, "核心设置 must be the first interactive item, directly after 全局设置 and before 手柄类型; got " + JSON.stringify(placement.order));
    assert(!placement.topbarOverflow && placement.guide.left < placement.temp.left && placement.temp.left - placement.guide.right <= 12 && placement.guide.top >= 0, "新手向导 must sit immediately left of 临时保存 without pushing the topbar off-window; got " + JSON.stringify(placement));
    assert(placement.guideText === "新手向导" && placement.coreCopy.includes("核心设置") && placement.coreMode === "keyboard" && placement.modeLabel.includes("键鼠按键"), "Core settings entry and guide button must expose the initial keyboard-mode labels; got " + JSON.stringify(placement));

    const bootInfo = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const keyboardCode = p.createKeyboardBackupCode();
      const controllerCode = p.createBackupCode();
      return {
        mode: p.state.coreSwitch.mode,
        keyboardCode,
        keyboardPrefix: keyboardCode.charAt(0),
        keyboardLength: keyboardCode.length,
        storedKeyboardCode: p.state.coreSwitch.keyboardBackupCode,
        boundCount: p.state.keyboardScheme.filter(Boolean).length,
        schemeCount: p.state.keyboardScheme.length,
        controllerCode,
        controllerPrefix: controllerCode.charAt(0),
        controllerLength: controllerCode.length,
        storedMode: JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}').mode
      };
    })()`);
    assert(bootInfo.mode === "keyboard" && bootInfo.storedMode === "keyboard", "A fresh settings entry must default to keyboard mode; got " + JSON.stringify(bootInfo));
    assert(bootInfo.keyboardPrefix === "K" && bootInfo.keyboardLength > 0 && bootInfo.keyboardLength <= 200 && bootInfo.keyboardLength < 64 && bootInfo.storedKeyboardCode === bootInfo.keyboardCode && bootInfo.boundCount === 80 && bootInfo.schemeCount === 88, "Keyboard backup must be born as a short K-prefixed code for 88 actions (80 bound) and persist its metadata; got " + JSON.stringify(bootInfo));
    assert(bootInfo.controllerPrefix === "C" && bootInfo.controllerLength > 0 && bootInfo.controllerLength <= 200, "Controller scheme backup code must use the C prefix and stay within 200 chars; got " + JSON.stringify(bootInfo));

    await click("#coreSettingsBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '').includes('账号游戏系统按键一键切换')"));
    let modal = await evaluate(`(() => {
      const root = document.querySelector('#modalRoot');
      return {
        title: document.querySelector('#modalTitle')?.textContent.trim(),
        ops: [...root.querySelectorAll('.core-action-grid [data-op]')].map((el) => ({ op: el.dataset.op, text: el.textContent.replace(/\\s+/g, ' ').trim(), disabled: el.disabled })),
        mode: window.__DNF_PROTOTYPE__.state.coreSwitch.mode,
        modeFont: parseFloat(getComputedStyle(root.querySelector('.core-mode b')).fontSize),
        modeValue: root.querySelector('.core-mode b')?.textContent.trim() || '',
        modeLabels: [...root.querySelectorAll('small')].filter((el) => el.textContent.trim() === "当前模式").length,
        accountLabels: [...root.querySelectorAll('small')].filter((el) => el.textContent.trim() === "当前账号").length,
        statusGrid: Boolean(root.querySelector('.core-status-grid')),
        backupStrip: Boolean(root.querySelector('.core-backup-strip')),
        backupStripText: root.querySelector('.core-backup-strip')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        backupCodeText: root.querySelector('.core-backup-code')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        backupCodeReady: Boolean(root.querySelector('.core-backup-code.is-ready')),
        help: root.querySelector('.core-switch-help')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        hasInputMonitor: Boolean(root.querySelector('.core-input-monitor')),
        inputButtonCount: root.querySelectorAll('.core-input-btn').length,
        inputOps: root.querySelectorAll('[data-op^="core-input-"]').length,
        inputSwitchCopy: (root.textContent || '').includes("输入自动切换") || (root.textContent || '').includes("当前输入：")
      };
    })()`);
    assert(modal.title === "账号游戏系统按键一键切换（键鼠 ↔ 手柄）" && modal.ops.length === 5 && modal.ops.map((item) => item.text).join("|") === "切至手柄按键配置|切回键鼠按键配置|生成键鼠备份码|导入键鼠备份码|刷新" && !modal.ops[0].disabled && modal.ops[1].disabled && !modal.ops[2].disabled && !modal.ops[3].disabled && !modal.ops[4].disabled, "Core modal must expose the five actions with keyboard-first safe enablement; got " + JSON.stringify(modal));
    assert(modal.modeFont >= 20 && modal.modeValue === "键鼠按键配置" && modal.modeLabels === 1 && modal.accountLabels === 0 && !modal.statusGrid && modal.backupStrip && modal.backupStripText.includes("键鼠方案备份") && modal.backupStripText.includes("初始备份") && modal.backupCodeReady && modal.backupCodeText.includes("K 前缀") && modal.backupCodeText.includes("键鼠备份码") && modal.backupCodeText.includes("字符"), "Core modal must show keyboard mode by default, a K-prefixed keyboard backup summary and no duplicate account/mode cards; got " + JSON.stringify(modal));
    assert(modal.help.includes("首次打开默认为键鼠按键配置") && modal.help.includes("自动备份现有键鼠设置") && modal.help.includes("不随方案保存") && modal.help.includes("保留键鼠备份码"), "Core modal help must explain the keyboard default, automatic backup and scheme-independent persistence; got " + JSON.stringify(modal));
    assert(!modal.hasInputMonitor && modal.inputButtonCount === 0 && modal.inputOps === 0 && !modal.inputSwitchCopy, "The settings modal must not show the in-game-only input auto-switch prompt, status or simulation controls; got " + JSON.stringify(modal));

    const backupBefore = await evaluate("window.__DNF_PROTOTYPE__.state.coreSwitch.keyboardBackupUpdatedAt || 0");
    await click('[data-op="core-keyboard-backup-code"]');
    await waitFor(async () => evaluate("(document.querySelector('#modalTitle')?.textContent || '').includes('备份键鼠方案') && document.querySelector('#keyboardBackupCode')?.value.startsWith('K')"));
    const generated = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const code = document.querySelector('#keyboardBackupCode')?.value || '';
      const decoded = p.decodeKeyboardBackupCode(code).scheme;
      return {
        title: document.querySelector('#modalTitle')?.textContent.trim(),
        code,
        prefix: code.charAt(0),
        length: code.length,
        readOnly: document.querySelector('#keyboardBackupCode')?.readOnly === true,
        body: document.querySelector('.modal-body')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        stateCode: p.state.coreSwitch.keyboardBackupCode,
        storedCode: JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}').keyboardBackupCode,
        updatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt,
        storedUpdatedAt: JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}').keyboardBackupUpdatedAt,
        mode: p.state.coreSwitch.mode,
        decoded,
        live: p.state.keyboardScheme,
        dirty: p.state.dirty
      };
    })()`);
    assert(generated.title === "备份键鼠方案" && generated.readOnly && generated.prefix === "K" && generated.length > 0 && generated.length <= 200 && generated.length < 64, "Generating the keyboard backup must open a readable, compact K-prefixed code dialog; got " + JSON.stringify(generated));
    assert(generated.body.includes("K 前缀") && generated.body.includes("跨账号") && generated.body.includes("跨机器") && generated.body.includes("不通用") && generated.body.includes("88 项") && generated.body.includes("已绑定 80 项"), "Keyboard backup dialog must explain K prefix, cross-account/machine sharing, 88 bindings and C-code incompatibility; got " + JSON.stringify(generated));
    assert(generated.stateCode === generated.code && generated.storedCode === generated.code && generated.updatedAt > Number(backupBefore || 0) && generated.storedUpdatedAt === generated.updatedAt && generated.mode === "keyboard" && JSON.stringify(generated.decoded) === JSON.stringify(generated.live) && !generated.dirty, "Keyboard backup generation must persist its code/time, round-trip the current layout and leave keyboard mode/scheme untouched; got " + JSON.stringify(generated));

    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    await click("#coreSettingsBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '').includes('账号游戏系统按键一键切换') && document.querySelector('.core-backup-code')?.textContent.includes('K 前缀') && document.querySelector('.core-backup-meta')?.textContent.includes('最近更新')"));
    const stripAfter = await evaluate(`({ code: document.querySelector('.core-backup-code')?.textContent.replace(/\\s+/g, ' ').trim() || '', meta: document.querySelector('.core-backup-meta')?.textContent.replace(/\\s+/g, ' ').trim() || '' })`);
    assert(stripAfter.code.includes("K 前缀") && stripAfter.code.includes("字符") && stripAfter.meta.includes("最近更新"), "Re-opening the core settings must show the generated K code and recent-update time; got " + JSON.stringify(stripAfter));

    const controllerCode = await evaluate("window.__DNF_PROTOTYPE__.createBackupCode()");
    const beforeKeyboardImport = await evaluate(`({ customs: window.__DNF_PROTOTYPE__.getCustomSchemes().length, activeId: window.__DNF_PROTOTYPE__.state.activeSchemeId, mode: window.__DNF_PROTOTYPE__.state.coreSwitch.mode, scheme: window.__DNF_PROTOTYPE__.state.keyboardScheme.slice(), code: window.__DNF_PROTOTYPE__.state.coreSwitch.keyboardBackupCode })`);
    await click('[data-op="core-keyboard-import-code"]');
    await waitFor(async () => evaluate("(document.querySelector('#modalTitle')?.textContent || '').includes('导入键鼠备份码') && document.querySelector('#keyboardImportCode') !== null"));
    const importShell = await evaluate(`({ body: document.querySelector('.modal-body')?.textContent.replace(/\\s+/g, ' ').trim() || '', placeholder: document.querySelector('#keyboardImportCode')?.getAttribute('placeholder') || '', error: document.querySelector('#keyboardImportError') !== null })`);
    assert(importShell.placeholder.includes("K") && importShell.body.includes("K 前缀") && importShell.body.includes("跨账号") && importShell.body.includes("跨机器") && importShell.body.includes("C 开头") && importShell.body.includes("不能在这里使用") && importShell.error, "Keyboard import dialog must identify the K type, cross-account/machine use and the C-code restriction; got " + JSON.stringify(importShell));
    await setInput("#keyboardImportCode", controllerCode, "input");
    await click('[data-op="do-import-keyboard-backup"]');
    await waitFor(async () => evaluate("document.querySelector('#keyboardImportError')?.classList.contains('is-visible')"));
    const wrongTypeInKeyboard = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return { error: document.querySelector('#keyboardImportError')?.textContent || '', value: document.querySelector('#keyboardImportCode')?.value || '', open: document.querySelector('.modal-root')?.classList.contains('is-open'), mode: p.state.coreSwitch.mode, scheme: p.state.keyboardScheme.slice(), code: p.state.coreSwitch.keyboardBackupCode, customs: p.getCustomSchemes().length, activeId: p.state.activeSchemeId };
    })()`);
    assert(wrongTypeInKeyboard.error.includes("手柄方案备份码（C 开头）") && wrongTypeInKeyboard.error.includes("方案管理") && wrongTypeInKeyboard.value === controllerCode && wrongTypeInKeyboard.open && wrongTypeInKeyboard.mode === "keyboard" && JSON.stringify(wrongTypeInKeyboard.scheme) === JSON.stringify(beforeKeyboardImport.scheme) && wrongTypeInKeyboard.code === beforeKeyboardImport.code && wrongTypeInKeyboard.customs === beforeKeyboardImport.customs && wrongTypeInKeyboard.activeId === beforeKeyboardImport.activeId, "Pasting a C-prefixed controller code into keyboard import must identify the other type, preserve the text and change no scheme; got " + JSON.stringify(wrongTypeInKeyboard));

    const customCode = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const original = p.state.keyboardScheme.slice();
      const customized = original.slice();
      const attackIndex = window.DNF_DATA.GENERAL_ACTIONS.indexOf("attack");
      customized[attackIndex] = "H";
      const code = p.createKeyboardBackupCode(customized);
      const decoded = p.decodeKeyboardBackupCode(code).scheme;
      const last = code.charAt(code.length - 1);
      const tampered = code.slice(0, -1) + (last === "A" ? "B" : "A");
      return { index: attackIndex, original, customized, code, decoded, tampered, length: code.length };
    })()`);
    assert(customCode.index >= 0 && customCode.customized[customCode.index] === "H" && customCode.original[customCode.index] !== "H" && customCode.code.startsWith("K") && customCode.length <= 200 && JSON.stringify(customCode.decoded) === JSON.stringify(customCode.customized), "The keyboard codec must round-trip a changed key map (attack→H) as a portable K code; got " + JSON.stringify(customCode));
    await setInput("#keyboardImportCode", customCode.tampered, "input");
    await click('[data-op="do-import-keyboard-backup"]');
    await waitFor(async () => evaluate("(document.querySelector('#keyboardImportError')?.textContent || '').includes('校验失败')"));
    const tamperedKeyboard = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; return { error: document.querySelector('#keyboardImportError')?.textContent || '', open: document.querySelector('.modal-root')?.classList.contains('is-open'), scheme: JSON.stringify(p.state.keyboardScheme), code: p.state.coreSwitch.keyboardBackupCode, mode: p.state.coreSwitch.mode }; })()`);
    assert(tamperedKeyboard.error.includes("校验失败") && tamperedKeyboard.open && tamperedKeyboard.scheme === JSON.stringify(customCode.original) && tamperedKeyboard.code === beforeKeyboardImport.code && tamperedKeyboard.mode === "keyboard", "A tampered K code must fail its checksum and leave the live keyboard scheme and mode untouched; got " + JSON.stringify(tamperedKeyboard));
    await setInput("#keyboardImportCode", customCode.code, "input");
    await click('[data-op="do-import-keyboard-backup"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open') && window.__DNF_PROTOTYPE__.state.coreSwitch.mode === 'keyboard'"));
    const imported = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        mode: p.state.coreSwitch.mode,
        topMode: document.querySelector('#coreSettingsBtn')?.dataset.mode,
        topLabel: document.querySelector('#coreSettingsState')?.textContent.trim() || '',
        scheme: p.state.keyboardScheme,
        storedScheme: JSON.parse(localStorage.getItem('dnf.keyboardScheme') || 'null'),
        code: p.state.coreSwitch.keyboardBackupCode,
        storedCode: JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}').keyboardBackupCode,
        updatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt,
        backup: p.state.coreSwitch.keyboardBackup,
        toast: document.querySelector('.toast')?.textContent || '',
        dirty: p.state.dirty,
        customs: p.getCustomSchemes().length,
        activeId: p.state.activeSchemeId
      };
    })()`);
    assert(imported.mode === "keyboard" && imported.topMode === "keyboard" && imported.topLabel.includes("键鼠按键") && JSON.stringify(imported.scheme) === JSON.stringify(customCode.customized) && JSON.stringify(imported.storedScheme) === JSON.stringify(customCode.customized) && imported.backup === true && imported.code && imported.code.startsWith("K") && imported.code === imported.storedCode && imported.updatedAt > 0 && imported.toast.includes("已导入键鼠方案备份码（K 前缀）") && imported.toast.includes("已切换至键鼠按键配置") && imported.dirty === false && imported.customs === beforeKeyboardImport.customs && imported.activeId === beforeKeyboardImport.activeId, "Importing a valid K code must restore the keyboard layout, persist it, set keyboard mode and leave controller schemes untouched; got " + JSON.stringify(imported));

    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);
    const persisted = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const snapshot = p.getSnapshot();
      const core = document.querySelector('#coreSettingsBtn');
      return {
        mode: p.state.coreSwitch.mode,
        storedMode: JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}').mode,
        topMode: core.dataset.mode,
        topLabel: document.querySelector('#coreSettingsState')?.textContent.trim() || '',
        dirty: p.state.dirty,
        snapshotKeys: Object.keys(snapshot).sort(),
        coreInSnapshot: Object.prototype.hasOwnProperty.call(snapshot, 'coreSwitch'),
        scheme: p.state.keyboardScheme,
        storedScheme: JSON.parse(localStorage.getItem('dnf.keyboardScheme') || 'null'),
        storedCode: JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}').keyboardBackupCode,
        storedUpdatedAt: JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}').keyboardBackupUpdatedAt,
        toast: document.querySelector('.toast')?.textContent || ''
      };
    })()`);
    assert(persisted.mode === "keyboard" && persisted.storedMode === "keyboard" && persisted.topMode === "keyboard" && persisted.topLabel.includes("键鼠按键") && !persisted.dirty && !persisted.coreInSnapshot && JSON.stringify(persisted.snapshotKeys) === JSON.stringify(["engine", "layers", "rapidFire", "scene", "vibration", "wheel"]), "Reloading must preserve the saved keyboard mode and keep it outside the scheme snapshot; got " + JSON.stringify(persisted));
    assert(JSON.stringify(persisted.scheme) === JSON.stringify(customCode.customized) && JSON.stringify(persisted.storedScheme) === JSON.stringify(customCode.customized) && persisted.storedCode.startsWith("K") && persisted.storedCode === imported.code && persisted.storedUpdatedAt === imported.updatedAt, "The imported keyboard layout, K code and timestamp must survive the keyboard-mode reload; got " + JSON.stringify(persisted));
    assert(!persisted.toast.includes("手柄设置默认"), "Reloading must not force a default mode switch or announce one; got " + JSON.stringify(persisted));

    await evaluate("window.dispatchEvent(new CustomEvent('dnf-input-device', { detail: { source: 'controller' } }))");
    await waitFor(async () => evaluate("(document.querySelector('.toast')?.textContent || '').includes('首次使用请先在核心设置点击')"));
    const blockedHost = await evaluate(`(() => ({ mode: window.__DNF_PROTOTYPE__.state.coreSwitch.mode, activated: window.__DNF_PROTOTYPE__.state.coreSwitch.controllerActivated, toast: document.querySelector('.toast')?.textContent || '' }))()`);
    assert(blockedHost.mode === "keyboard" && blockedHost.activated === false && blockedHost.toast.includes("首次使用请先在核心设置点击") && blockedHost.toast.includes("切至手柄按键配置"), "A controller input event must not bypass the first manual controller switch; got " + JSON.stringify(blockedHost));
    await click("#coreSettingsBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '').includes('账号游戏系统按键一键切换')"));
    await click('[data-op="core-switch-controller"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.coreSwitch.mode === 'controller' && window.__DNF_PROTOTYPE__.state.coreSwitch.controllerActivated === true"));
    await click(".modal-close");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    await evaluate("window.dispatchEvent(new CustomEvent('dnf-input-device', { detail: { source: 'keyboard' } }))");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.coreSwitch.mode === 'keyboard' && (document.querySelector('.toast')?.textContent || '').includes('检测到键鼠输入')"));
    const hostKeyboard = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; return { mode: p.state.coreSwitch.mode, topLabel: document.querySelector('#coreSettingsState')?.textContent.trim() || '', scheme: p.state.keyboardScheme, toast: document.querySelector('.toast')?.textContent || '', dirty: p.state.dirty }; })()`);
    assert(hostKeyboard.mode === "keyboard" && hostKeyboard.topLabel.includes("键鼠按键") && JSON.stringify(hostKeyboard.scheme) === JSON.stringify(customCode.customized) && hostKeyboard.toast.includes("已自动切换至「键鼠按键配置」") && !hostKeyboard.dirty, "An in-game controller-to-keyboard input event must switch mode, preserve the imported keyboard layout and announce it; got " + JSON.stringify(hostKeyboard));
    await evaluate("window.dispatchEvent(new CustomEvent('dnf-input-device', { detail: { source: 'controller' } }))");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.coreSwitch.mode === 'controller' && (document.querySelector('.toast')?.textContent || '').includes('检测到手柄输入')"));
    const hostController = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; return { mode: p.state.coreSwitch.mode, topLabel: document.querySelector('#coreSettingsState')?.textContent.trim() || '', scheme: p.state.keyboardScheme, toast: document.querySelector('.toast')?.textContent || '', dirty: p.state.dirty, backupUpdatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt, code: p.state.coreSwitch.keyboardBackupCode }; })()`);
    assert(hostController.mode === "controller" && hostController.topLabel.includes("手柄按键") && JSON.stringify(hostController.scheme) === JSON.stringify(customCode.customized) && hostController.toast.includes("已自动切换至「手柄按键配置」") && !hostController.dirty && hostController.backupUpdatedAt > 0 && hostController.code && hostController.code.startsWith("K"), "After the first manual switch, a controller input event may switch to controller mode and keep the keyboard backup; got " + JSON.stringify(hostController));
    return "核心设置第一项位于顶栏; fresh default keyboard, keyboard-mode modal actions and backup; K code preserved; reload honors saved keyboard mode without forced switch; controller input cannot bypass first manual switch, manual switch unlocks later host input switching; scheme snapshot and dirty untouched";
  });
  await step("本轮 02：连发只保留页面重置，随方案保存自动生效，8 键池与键盘热键可用", async () => {
    await evaluate("localStorage.removeItem('dnf.rapidFire')");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);
    await click('[data-page="rapidfire"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'rapidfire'"));
    await sleep(140);
    const initial = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const page = document.querySelector('.page-rapidfire');
      const slots = [...page.querySelectorAll('select[data-rapid-slot]')];
      const ops = [...page.querySelectorAll('[data-op]')].map((el) => el.dataset.op);
      return {
        nav: [...document.querySelectorAll('.side-nav .nav-item')].map((el) => ({ page: el.dataset.page, label: el.querySelector('.nav-copy b')?.textContent.trim() })),
        title: page.querySelector('#rapidfire-title')?.textContent.trim(),
        description: page.querySelector('.page-head p')?.textContent.trim(),
        badges: [...page.querySelectorAll('.page-head-badge')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        slotCount: slots.length,
        slotValues: slots.map((el) => el.value),
        slotTexts: slots.map((el) => el.selectedOptions[0]?.textContent.trim()),
        slotOptions: slots[0]?.options.length,
        ledCount: page.querySelectorAll('.rapid-pool-led').length,
        clearCount: page.querySelectorAll('[data-op="rapidfire-clear-slot"]').length,
        emptyCount: page.querySelectorAll('.rapid-pool-slot.is-empty').length,
        hotkeySelect: Boolean(page.querySelector('#rapidFireHotkey')),
        hotkeyButton: Boolean(page.querySelector('#rapidFireHotkeyBtn')),
        hotkeyText: page.querySelector('#rapidFireHotkeyBtn .rapid-keycap-value')?.textContent.trim(),
        hotkeyHint: page.querySelector('#rapidFireHotkeyBtn .rapid-keycap-hint')?.textContent.trim(),
        presets: [...page.querySelectorAll('.rapid-frequency-preset')].map((el) => Number(el.dataset.frequency)),
        range: { min: page.querySelector('#rapidFireFrequencyRange')?.min, max: page.querySelector('#rapidFireFrequencyRange')?.max, value: page.querySelector('#rapidFireFrequencyRange')?.value },
        custom: { min: page.querySelector('#rapidFireFrequencyInput')?.min, max: page.querySelector('#rapidFireFrequencyInput')?.max, value: page.querySelector('#rapidFireFrequencyInput')?.value },
        state: JSON.parse(JSON.stringify(p.state.rapidFire)),
        dirty: p.state.dirty,
        snapshotKeys: Object.keys(p.getSnapshot()),
        snapshotRapid: JSON.parse(JSON.stringify(p.getSnapshot().rapidFire)),
        orphanedLocal: localStorage.getItem('dnf.rapidFire'),
        ops: [...new Set(ops)],
        unrelatedCopy: /摇杆|震动|浮层|快捷菜单|轮盘|按键映射/.test(page.textContent || ''),
        disabledOther: Boolean(page.querySelector('[data-flag="wxhb"], [data-flag="comboL2R2"], [data-op="toggle-stick"], [data-op="toggle-scene"]')),
        maintTitle: page.querySelector('.rapidfire-maint-card .head-copy h2')?.textContent.trim() || '',
        reloadButton: Boolean(page.querySelector('#rapidFireReloadBtn')),
        runtimeStatus: Boolean(page.querySelector('#rapidFireRuntimeStatus')),
        runtimeInState: Object.prototype.hasOwnProperty.call(p.state, "rapidFireRuntime"),
        saveEffectCopy: page.textContent.includes("保存后自动生效"),
        hotReloadCopy: page.textContent.includes("热重载"),
        resetCopy: page.querySelector('.rapidfire-maint-card')?.textContent.replace(/\\s+/g, ' ').trim() || ''
      };
    })()`);
    assert(initial.nav.length === 5 && initial.nav.map((item) => item.page).join(",") === "mapping,wheel,scene,rapidfire,vibration" && initial.nav[3].label === "连发与调整" && initial.nav[4].label === "震动与高级", "左侧导航必须交换「连发与调整」与「震动与高级」的顺序; got " + JSON.stringify(initial.nav));
    assert(initial.title === "连发与调整" && initial.description.includes("随当前方案保存") && initial.description.includes("键位热键") && initial.badges.includes("随当前方案保存") && !initial.badges.some((text) => text.includes("独立全局偏好")), "Rapid-fire page must advertise scheme persistence and remove the old global-preference badge; got " + JSON.stringify({ description: initial.description, badges: initial.badges }));
    assert(initial.slotCount === 8 && initial.slotValues.join(",") === "south,east,west,,,,," && initial.slotTexts.slice(3).every((text) => text === "空") && initial.ledCount === 3 && initial.clearCount === 3 && initial.emptyCount === 5 && initial.slotOptions === 18, "Rapid-fire pool defaults must set only the first three keys, show the remaining five as 空 and light three LEDs; got " + JSON.stringify(initial));
    assert(!initial.hotkeySelect && initial.hotkeyButton && initial.hotkeyText === "未设置" && initial.hotkeyHint === "点键帽录制" && initial.state.enabled === false && initial.state.hotkey === null && initial.state.frequencyHz === 15 && initial.presets.join(",") === "5,10,15,20,25,30" && initial.range.min === "5" && initial.range.max === "30" && initial.custom.min === "5" && initial.custom.max === "30", "Rapid-fire defaults must be off, hotkey unset and keyboard-recordable, first three pool slots, presets 5–30 and 15Hz; got " + JSON.stringify(initial));
    assert(initial.ops.every((op) => op.startsWith("rapidfire-") || op === "toggle-rapidfire") && initial.ops.includes("rapidfire-record-hotkey") && initial.ops.includes("rapidfire-clear-slot") && !initial.unrelatedCopy && !initial.disabledOther && !initial.dirty, "Rapid-fire page must stay scoped and clean at boot with record + clear actions present; got " + JSON.stringify({ ops: initial.ops, unrelatedCopy: initial.unrelatedCopy, dirty: initial.dirty }));
    assert(initial.maintTitle === "连发重置" && initial.resetCopy.includes("连发重置") && !initial.reloadButton && !initial.runtimeStatus && !initial.runtimeInState && !initial.ops.includes("rapidfire-reload") && initial.saveEffectCopy && !initial.hotReloadCopy, "The rapid-fire page must keep only the reset action, remove hot reload/runtime UI and state, and state that saving applies automatically; got " + JSON.stringify(initial));
    assert(initial.snapshotKeys.includes("rapidFire") && JSON.stringify(initial.snapshotRapid) === JSON.stringify(initial.state) && initial.orphanedLocal === null, "Rapid fire must be part of the scheme snapshot and must not use the old standalone localStorage key; got " + JSON.stringify(initial));
    const nativeBefore = await evaluate("window.__DNF_PROTOTYPE__.state.native");
    await click("#rapidFireToggle");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.enabled === true && window.__DNF_PROTOTYPE__.state.dirty === true && window.__DNF_PROTOTYPE__.getSnapshot().rapidFire.enabled === true"));
    assert((await evaluate("localStorage.getItem('dnf.rapidFire')")) === null, "Rapid-fire changes must stay in the scheme, not the old localStorage preference");

    await click("#rapidFireHotkeyBtn");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFireRecording === true && document.querySelector('#rapidFireHotkeyBtn')?.classList.contains('is-recording')"));
    let recording = await evaluate(`({ text: document.querySelector('#rapidFireHotkeyBtn')?.textContent.replace(/\\s+/g, ' ').trim() || '', enabled: window.__DNF_PROTOTYPE__.state.rapidFire.enabled, noRuntime: !Object.prototype.hasOwnProperty.call(window.__DNF_PROTOTYPE__.state, 'rapidFireRuntime') })`);
    assert(recording.text.includes("按下键盘按键") && recording.text.includes("Esc 取消") && recording.enabled === true && recording.noRuntime, "Clicking 点键帽录制 must enter a keyboard-capture state instead of selecting a controller combo, with no hot-reload runtime state; got " + JSON.stringify(recording));
    await click("#rapidFireResetBtn");
    await sleep(80);
    const blockedClick = await evaluate(`({ recording: window.__DNF_PROTOTYPE__.state.rapidFireRecording, enabled: window.__DNF_PROTOTYPE__.state.rapidFire.enabled, hotkey: window.__DNF_PROTOTYPE__.state.rapidFire.hotkey, modal: document.querySelector('.modal-root')?.classList.contains('is-open'), toast: document.querySelector('.toast')?.textContent || '' })`);
    assert(blockedClick.recording && blockedClick.enabled && blockedClick.hotkey === null && !blockedClick.modal && blockedClick.toast.includes("录制中") && blockedClick.toast.includes("键盘"), "Mouse/other clicks during recording must not complete a hotkey or trigger the reset confirmation; got " + JSON.stringify(blockedClick));
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', code: 'F8', bubbles: true, cancelable: true }))");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFireRecording === false && window.__DNF_PROTOTYPE__.state.rapidFire.hotkey?.code === 'F8'"));
    let captured = await evaluate(`({ hotkey: window.__DNF_PROTOTYPE__.state.rapidFire.hotkey, value: document.querySelector('#rapidFireHotkeyBtn .rapid-keycap-value')?.textContent.trim(), hint: document.querySelector('#rapidFireHotkeyBtn .rapid-keycap-hint')?.textContent.trim(), clear: Boolean(document.querySelector('[data-op="rapidfire-clear-hotkey"]')), toast: document.querySelector('.toast')?.textContent || '', dirty: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(captured.hotkey && captured.hotkey.code === "F8" && captured.value === "F8" && captured.hint === "点键帽录制" && captured.clear && captured.toast.includes("F8") && captured.dirty, "Pressing a physical keyboard key must record the hotkey, show its keycap and mark the scheme dirty; got " + JSON.stringify(captured));
    await click("#rapidFireHotkeyBtn");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFireRecording === true"));
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'A', code: 'KeyA', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFireRecording === false && window.__DNF_PROTOTYPE__.state.rapidFire.hotkey?.code === 'KeyA'"));
    const combo = await evaluate(`({ hotkey: window.__DNF_PROTOTYPE__.state.rapidFire.hotkey, display: document.querySelector('#rapidFireHotkeyBtn .rapid-keycap-value')?.textContent.trim() })`);
    assert(combo.hotkey.ctrl && combo.hotkey.shift && !combo.hotkey.alt && !combo.hotkey.meta && combo.display === "Ctrl + Shift + A", "Keyboard recording must support modifier combinations and show them on the keycap; got " + JSON.stringify(combo));
    await click('[data-op="rapidfire-clear-hotkey"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.hotkey === null && document.querySelector('#rapidFireHotkeyBtn .rapid-keycap-value')?.textContent.trim() === '未设置' && !document.querySelector('[data-op=\"rapidfire-clear-hotkey\"]')"));
    await click("#rapidFireHotkeyBtn");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFireRecording === true"));
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFireRecording === false && window.__DNF_PROTOTYPE__.state.rapidFire.hotkey === null && (document.querySelector('.toast')?.textContent || '').includes('已取消')"));
    await click("#rapidFireHotkeyBtn");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFireRecording === true"));
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', code: 'F8', bubbles: true, cancelable: true }))");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFireRecording === false && window.__DNF_PROTOTYPE__.state.rapidFire.hotkey?.code === 'F8'"));

    await setSelect('select[data-rapid-slot="3"]', "north");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.pool[3] === 'north' && document.querySelectorAll('.rapid-pool-led').length === 4"));
    let poolInfo = await evaluate(`({ pool: window.__DNF_PROTOTYPE__.state.rapidFire.pool, ledCount: document.querySelectorAll('.rapid-pool-led').length, clearCount: document.querySelectorAll('[data-op="rapidfire-clear-slot"]').length, emptyCount: document.querySelectorAll('.rapid-pool-slot.is-empty').length })`);
    assert(poolInfo.pool[3] === "north" && poolInfo.ledCount === 4 && poolInfo.clearCount === 4 && poolInfo.emptyCount === 4, "Setting a fourth pool slot must light its LED and expose its clear action; got " + JSON.stringify(poolInfo));
    await setSelect('select[data-rapid-slot="0"]', "north");
    await waitFor(async () => evaluate("(document.querySelector('.toast')?.textContent || '').includes('不能重复设置')"));
    let duplicate = await evaluate(`({ pool: window.__DNF_PROTOTYPE__.state.rapidFire.pool, first: document.querySelector('select[data-rapid-slot="0"]')?.value, toast: document.querySelector('.toast')?.textContent || '' })`);
    assert(duplicate.toast.includes("已在槽位 04") && duplicate.toast.includes("不能重复设置") && duplicate.pool[0] === "south" && duplicate.pool[3] === "north" && duplicate.first === "south", "Choosing a key already used in another slot must show a duplicate warning and keep both slots unchanged; got " + JSON.stringify(duplicate));
    await click('[data-op="rapidfire-clear-slot"][data-slot="3"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.pool[3] === null && document.querySelector('select[data-rapid-slot=\"3\"]')?.value === '' && document.querySelectorAll('.rapid-pool-led').length === 3"));
    let cleared = await evaluate(`({ value: document.querySelector('select[data-rapid-slot="3"]')?.value, text: document.querySelector('select[data-rapid-slot="3"]')?.selectedOptions[0]?.textContent.trim(), ledCount: document.querySelectorAll('.rapid-pool-led').length, clearCount: document.querySelectorAll('[data-op="rapidfire-clear-slot"]').length, emptyCount: document.querySelectorAll('.rapid-pool-slot.is-empty').length })`);
    assert(cleared.value === "" && cleared.text === "空" && cleared.ledCount === 3 && cleared.clearCount === 3 && cleared.emptyCount === 5, "Clearing a pool slot must show 空, remove its LED and remove its clear action; got " + JSON.stringify(cleared));
    await setSelect('select[data-rapid-slot="3"]', "north");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.pool[3] === 'north'"));

    await click('[data-op="rapidfire-set-frequency"][data-frequency="20"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz === 20 && document.querySelector('#rapidFireFrequencyValue')?.textContent.trim() === '20'"));
    await setInput("#rapidFireFrequencyRange", "25", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz === 25 && document.querySelector('#rapidFireFrequencyInput')?.value === '25' && document.querySelector('[data-op=\"rapidfire-set-frequency\"][data-frequency=\"25\"]')?.classList.contains('is-active')"));
    await setInput("#rapidFireFrequencyInput", "27", "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz === 27 && document.querySelector('#rapidFireFrequencyRange')?.value === '27'"));
    await setInput("#rapidFireFrequencyInput", "40", "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz === 30 && (document.querySelector('.toast')?.textContent || '').includes('5–30 Hz')"));
    let clamp = await evaluate(`({ high: window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz, highValue: document.querySelector('#rapidFireFrequencyInput')?.value, highRange: document.querySelector('#rapidFireFrequencyRange')?.value, toast: document.querySelector('.toast')?.textContent.replace(/\\s+/g, ' ').trim() || '' })`);
    assert(clamp.high === 30 && clamp.highValue === "30" && clamp.highRange === "30" && clamp.toast.includes("已调整为 30 Hz"), "Custom frequency above 30Hz must clamp to 30 and show a warning; got " + JSON.stringify(clamp));
    await setInput("#rapidFireFrequencyInput", "2", "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz === 5 && document.querySelector('#rapidFireFrequencyInput')?.value === '5'"));
    clamp = await evaluate(`({ low: window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz, value: document.querySelector('#rapidFireFrequencyInput')?.value, range: document.querySelector('#rapidFireFrequencyRange')?.value, dirty: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(clamp.low === 5 && clamp.value === "5" && clamp.range === "5" && clamp.dirty, "Custom frequency below 5Hz must clamp to 5 and remain an unsaved scheme change; got " + JSON.stringify(clamp));
    const beforeSave = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; const rf = p.state.rapidFire; const code = p.createBackupCode(); const decoded = p.decodeBackupCode(code); const active = p.getActiveScheme(); return { enabled: rf.enabled, hotkey: rf.hotkey, frequency: rf.frequencyHz, pool: rf.pool, dirty: p.state.dirty, saved: active.data.rapidFire, codeLength: code.length, decodedRapidFire: decoded.c.rapidFire, snapshotRapidFire: p.getSnapshot().rapidFire, native: p.state.native, hasRuntimeInState: Object.prototype.hasOwnProperty.call(p.state, 'rapidFireRuntime'), hasRuntimeInSnapshot: Object.prototype.hasOwnProperty.call(p.getSnapshot(), 'rapidFireRuntime'), reloadOp: Boolean(document.querySelector('[data-op="rapidfire-reload"]')), saveEffectCopy: document.querySelector('.page-rapidfire')?.textContent.includes('保存后自动生效') }; })()`);
    assert(beforeSave.enabled && beforeSave.hotkey && beforeSave.hotkey.code === "F8" && beforeSave.frequency === 5 && beforeSave.pool[3] === "north" && beforeSave.dirty && beforeSave.saved.enabled === false && beforeSave.saved.frequencyHz === 15 && beforeSave.native === nativeBefore && !beforeSave.hasRuntimeInState && !beforeSave.hasRuntimeInSnapshot && !beforeSave.reloadOp && beforeSave.saveEffectCopy, "Rapid-fire edits must remain unsaved scheme data with no runtime state or reload action until the bottom save; got " + JSON.stringify(beforeSave));
    assert(beforeSave.codeLength > 34 && beforeSave.codeLength <= 200 && JSON.stringify(beforeSave.decodedRapidFire) === JSON.stringify(beforeSave.snapshotRapidFire), "The backup code must now round-trip the custom rapid-fire block while staying within 200 characters; got " + JSON.stringify(beforeSave));

    await click('[data-op="save"]');
    await waitFor(async () => evaluate("!!document.querySelector('.modal-root.is-open [data-op=\"confirm-save-as-new\"]')"));
    await click('[data-op="confirm-save-as-new"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.activeSchemeId !== 'default' && window.__DNF_PROTOTYPE__.state.dirty === false && !document.querySelector('.modal-root.is-open')"));
    const saved = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; const active = p.getActiveScheme(); return { id: active.id, name: active.name, data: active.data.rapidFire, live: p.state.rapidFire, hotkey: active.data.rapidFire.hotkey, afterSaveSnapshot: JSON.stringify(p.getSnapshot()) }; })()`);
    assert(saved.name === "自定义方案键位01" && JSON.stringify(saved.data) === JSON.stringify(saved.live) && saved.hotkey && saved.hotkey.code === "F8" && saved.live.enabled === true && saved.afterSaveSnapshot.includes('"rapidFire"'), "Saving the default workspace as a custom scheme must store the rapid-fire block in that scheme; got " + JSON.stringify(saved));
    await setSelect("#schemeSelect", "default");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.activeSchemeId === 'default' && window.__DNF_PROTOTYPE__.state.rapidFire.enabled === false && window.__DNF_PROTOTYPE__.state.rapidFire.hotkey === null"));
    const defaultView = await evaluate(`({ enabled: window.__DNF_PROTOTYPE__.state.rapidFire.enabled, hotkeyText: document.querySelector('#rapidFireHotkeyBtn .rapid-keycap-value')?.textContent.trim(), ledCount: document.querySelectorAll('.rapid-pool-led').length, emptyCount: document.querySelectorAll('.rapid-pool-slot.is-empty').length, dirty: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(defaultView.enabled === false && defaultView.hotkeyText === "未设置" && defaultView.ledCount === 3 && defaultView.emptyCount === 5 && !defaultView.dirty, "Switching back to the default scheme must restore its off default rapid-fire configuration; got " + JSON.stringify(defaultView));
    await setSelect("#schemeSelect", saved.id);
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.activeSchemeId === " + JSON.stringify(saved.id) + " && window.__DNF_PROTOTYPE__.state.rapidFire.enabled === true && window.__DNF_PROTOTYPE__.state.rapidFire.hotkey?.code === 'F8'"));
    const restored = await evaluate(`({ enabled: window.__DNF_PROTOTYPE__.state.rapidFire.enabled, hotkey: window.__DNF_PROTOTYPE__.state.rapidFire.hotkey, frequency: window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz, pool: window.__DNF_PROTOTYPE__.state.rapidFire.pool, ledCount: document.querySelectorAll('.rapid-pool-led').length, toastDisabled: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(restored.enabled && restored.hotkey.code === "F8" && restored.frequency === 5 && restored.pool[3] === "north" && restored.ledCount === 4 && !restored.toastDisabled, "Returning to the saved custom scheme must restore its enabled switch, F8 hotkey, four-key pool and 5Hz frequency; got " + JSON.stringify(restored));

    await click("#rapidFireResetBtn");
    await waitFor(async () => evaluate("(document.querySelector('#modalTitle')?.textContent || '').includes('重置当前方案的连发配置')"));
    let resetModal = await evaluate(`({ open: document.querySelector('.modal-root')?.classList.contains('is-open'), text: document.querySelector('.modal-body')?.textContent.replace(/\\s+/g, ' ').trim(), enabled: window.__DNF_PROTOTYPE__.state.rapidFire.enabled })`);
    assert(resetModal.open && resetModal.enabled && resetModal.text.includes("键位热键清空") && resetModal.text.includes("默认前三个按键") && resetModal.text.includes("未保存修改") && resetModal.text.includes("不会改动"), "Reset must confirm scope and explain the default pool and unsaved state; got " + JSON.stringify(resetModal));
    await click('.modal-footer [data-op="close-modal"]');
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    assert((await evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.enabled")) === true, "Cancelling reset must leave rapid-fire settings unchanged");
    await click("#rapidFireResetBtn");
    await waitFor(async () => evaluate("document.querySelector('[data-op=\"confirm-rapidfire-reset\"]') !== null"));
    await click('[data-op="confirm-rapidfire-reset"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.enabled === false && window.__DNF_PROTOTYPE__.state.rapidFire.hotkey === null && window.__DNF_PROTOTYPE__.state.dirty === true && !document.querySelector('.modal-root')?.classList.contains('is-open')"));
    const reset = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; const d = window.DNF_RAPID_FIRE.defaults(); return { state: p.state.rapidFire, runtimeInState: Object.prototype.hasOwnProperty.call(p.state, 'rapidFireRuntime'), saved: p.getActiveScheme().data.rapidFire, snapshotRapidFire: p.getSnapshot().rapidFire, dirty: p.state.dirty, defaults: d, hotkeyText: document.querySelector('#rapidFireHotkeyBtn .rapid-keycap-value')?.textContent.trim(), ledCount: document.querySelectorAll('.rapid-pool-led').length, emptyCount: document.querySelectorAll('.rapid-pool-slot.is-empty').length }; })()`);
    assert(JSON.stringify(reset.state) === JSON.stringify(reset.defaults) && JSON.stringify(reset.snapshotRapidFire) === JSON.stringify(reset.defaults) && !reset.runtimeInState && reset.hotkeyText === "未设置" && reset.ledCount === 3 && reset.emptyCount === 5, "Confirming reset must restore the current scheme's off default, clear the hotkey and restore the first-three pool, without any runtime state; got " + JSON.stringify(reset));
    assert(reset.dirty && reset.saved.enabled === true && JSON.stringify(reset.saved) !== JSON.stringify(reset.defaults), "Reset must be an unsaved scheme edit; the previously saved custom rapid-fire block must remain until save; got " + JSON.stringify(reset));
    await click('[data-op="save"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.dirty === false && window.__DNF_PROTOTYPE__.state.rapidFire.enabled === false"));
    const savedReset = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; const saved = p.getActiveScheme().data.rapidFire; return { saved, state: p.state.rapidFire, dirty: p.state.dirty, code: p.createBackupCode() }; })()`);
    assert(JSON.stringify(savedReset.saved) === JSON.stringify(savedReset.state) && savedReset.dirty === false && savedReset.code.length <= 200 && JSON.stringify(savedReset.code) !== "", "Saving after reset must persist the default rapid-fire block in the custom scheme; got " + JSON.stringify(savedReset));
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    return "nav order swapped; rapidFire in scheme snapshot; default off/no hotkey/first-three pool; keyboard-only F8 and Ctrl+Shift+A capture; Esc cancel; clear/empty and three LEDs; duplicate rejected; frequency clamp; reset-only page with no hot reload/runtime; save auto-effect copy; custom scheme save/switch/reset round-trip; backup includes block";
  });

  await step("本轮 03：首次启动弹窗保留，七步向导强制映射页并在关闭后恢复", async () => {
    await evaluate("localStorage.removeItem('dnf.guideSeen')");
    await send("Page.navigate", { url: `${baseIndexUrl}?page=wheel` });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '').includes('首次打开')"));
    let prompt = await evaluate(`(() => {
      const root = document.querySelector('#modalRoot');
      const footer = root.querySelector('.modal-footer');
      const buttons = [...footer.querySelectorAll('.btn')];
      const rects = buttons.map((button) => button.getBoundingClientRect());
      const footerRect = footer.getBoundingClientRect();
      const groupCenter = rects.length ? (rects[0].left + rects[rects.length - 1].right) / 2 : 0;
      return {
        title: root.querySelector('#modalTitle')?.textContent.trim(),
        body: root.querySelector('.modal-body')?.textContent.replace(/\\s+/g, ' ').trim(),
        buttons: buttons.map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
        widths: rects.map((rect) => rect.width),
        centeredDelta: Math.abs(groupCenter - (footerRect.left + footerRect.width / 2)),
        justifyContent: getComputedStyle(footer).justifyContent,
        hasFirstRunList: Boolean(root.querySelector('.first-run-list')),
        listRows: root.querySelectorAll('.first-run-list > span').length,
        extraClass: root.querySelector('.modal-card')?.classList.contains('first-run-modal'),
        guideLabel: document.querySelector('#guideToggleLabel')?.textContent.trim(),
        guideOpen: document.querySelector('#guideRoot')?.classList.contains('is-open'),
        stored: localStorage.getItem('dnf.guideSeen')
      };
    })()`);
    assert(prompt.title === "首次打开新手教程" && prompt.body.includes("打开") && prompt.body.includes("关闭") && prompt.body.includes("我已熟悉") && prompt.buttons.join("|") === "关闭|打开" && prompt.guideLabel === "新手向导" && !prompt.guideOpen && prompt.stored === null, "First-run prompt must offer 打开 / 关闭, explain 我已熟悉 and not activate the guide before choosing; got " + JSON.stringify(prompt));
    assert(!prompt.hasFirstRunList && prompt.listRows === 0 && !prompt.body.includes("高亮当前基础设置入口") && prompt.extraClass, "The duplicated 打开 / 关闭 explanation rows must be removed from the first-run prompt; got " + JSON.stringify(prompt));
    assert(prompt.justifyContent === "center" && prompt.centeredDelta <= 1.2 && prompt.widths.length === 2 && Math.abs(prompt.widths[0] - prompt.widths[1]) <= 0.6 && prompt.widths[0] >= 100, "The two first-run actions must be centered symmetrically in the footer with equal widths; got " + JSON.stringify(prompt));
    await click('[data-op="open-guide-from-prompt"]');
    await waitFor(async () => evaluate("document.querySelector('#guideRoot')?.classList.contains('is-open') && document.querySelector('#guideToggleLabel')?.textContent.trim() === '我已熟悉'"));
    const readGuide = async () => evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const button = document.querySelector('#guideToggleBtn');
      const root = document.querySelector('#guideRoot');
      const tip = root.querySelector('.guide-tip');
      const tipRect = tip.getBoundingClientRect();
      const actions = root.querySelector('.guide-tip-actions');
      const actionRect = actions.getBoundingClientRect();
      const note = root.querySelector('.guide-tip-close-note');
      const noteRect = note.getBoundingClientRect();
      const actionButtons = [...root.querySelectorAll('.guide-tip-actions [data-guide-action]')];
      const localClose = tip.querySelector('.guide-tip-close');
      const spots = [...root.querySelectorAll('.guide-spotlight')].map((node) => node.getBoundingClientRect());
      const shell = document.querySelector('#appShell').getBoundingClientRect();
      const selectorByStep = {
        1: ['#coreSettingsBtn'],
        2: ['.field-device'],
        3: ['.page-mapping .mapping-grid', '.side-nav .nav-item[data-page="mapping"]'],
        4: ['.page-wheel .wheel-top-grid', '.side-nav .nav-item[data-page="wheel"]'],
        5: ['.page-scene .overlay-card', '.side-nav .nav-item[data-page="scene"]'],
        6: ['.side-nav .nav-item[data-page="rapidfire"]', '.side-nav .nav-item[data-page="vibration"]'],
        7: ['.status-actions']
      };
      const targets = (selectorByStep[Number(root.dataset.step)] || []).map((selector) => document.querySelector(selector).getBoundingClientRect());
      const covers = targets.map((rect) => spots.some((spot) => spot.left <= rect.left + 0.7 && spot.top <= rect.top + 0.7 && spot.right >= rect.right - 0.7 && spot.bottom >= rect.bottom - 0.7));
      const bodyNode = tip.querySelector(':scope > p');
      const closeNote = root.querySelector('.guide-tip-close-note');
      const closeNoteStyle = getComputedStyle(closeNote);
      const litNavPages = [...document.querySelectorAll('.side-nav .nav-item')]
        .filter((item) => {
          const rect = item.getBoundingClientRect();
          return spots.some((spot) => spot.left <= rect.left + 0.7 && spot.top <= rect.top + 0.7 && spot.right >= rect.right - 0.7 && spot.bottom >= rect.bottom - 0.7);
        })
        .map((item) => item.dataset.page);
      return {
        step: Number(root.dataset.step),
        open: root.classList.contains('is-open'),
        ariaHidden: root.getAttribute('aria-hidden'),
        modalOpen: document.querySelector('.modal-root')?.classList.contains('is-open'),
        statePage: p.state.page,
        domPage: document.querySelector('.page')?.dataset.page || '',
        returnPage: p.state.guideReturnPage,
        activeNavPage: document.querySelector('.side-nav .nav-item.is-active')?.dataset.page || '',
        label: document.querySelector('#guideToggleLabel')?.textContent.trim(),
        pressed: button.getAttribute('aria-pressed'),
        active: button.classList.contains('is-active'),
        stored: localStorage.getItem('dnf.guideSeen'),
        labelAria: button.getAttribute('aria-label'),
        rootZ: getComputedStyle(root).zIndex,
        buttonZ: getComputedStyle(button).zIndex,
        rootPointer: getComputedStyle(root).pointerEvents,
        tipPointer: getComputedStyle(tip).pointerEvents,
        tipClasses: tip.className,
        isAbove: tip.classList.contains("is-above"),
        isRight: tip.classList.contains("is-right"),
        tipStyle: { left: tipRect.left - shell.left, right: tipRect.right - shell.left, top: tipRect.top - shell.top, bottom: tipRect.bottom - shell.top, width: tipRect.width, height: tipRect.height },
        tipInsideShell: tipRect.left >= shell.left - 0.6 && tipRect.right <= shell.right + 0.6 && tipRect.top >= shell.top - 0.6 && tipRect.bottom <= shell.bottom + 0.6,
        tip: tip.textContent.replace(/\\s+/g, ' ').trim(),
        kicker: tip.querySelector('.guide-tip-kicker')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        title: tip.querySelector(':scope > b')?.textContent.trim() || '',
        body: tip.querySelector(':scope > p')?.textContent.trim() || '',
        bodyFits: bodyNode.scrollWidth <= bodyNode.clientWidth + 1,
        localClose: localClose ? {
          action: localClose.dataset.guideAction,
          aria: localClose.getAttribute("aria-label"),
          insideTip: localClose.getBoundingClientRect().left >= tipRect.left - 0.6 && localClose.getBoundingClientRect().right <= tipRect.right + 0.6 && localClose.getBoundingClientRect().top >= tipRect.top - 0.6 && localClose.getBoundingClientRect().bottom <= tipRect.bottom + 0.6,
          atTopRight: localClose.getBoundingClientRect().top <= tipRect.top + 18 && localClose.getBoundingClientRect().right >= tipRect.right - 24
        } : null,
        actions: actionButtons.map((el) => ({ action: el.dataset.guideAction, label: el.textContent.replace(/\\s+/g, ' ').trim() })),
        actionsJustify: getComputedStyle(actions).justifyContent,
        actionsInsideTip: actionButtons.every((el) => {
          const rect = el.getBoundingClientRect();
          return rect.left >= tipRect.left - 0.6 && rect.right <= tipRect.right + 0.6 && rect.bottom <= tipRect.bottom + 0.6;
        }),
        actionsInLowerHalf: actionButtons.every((el) => el.getBoundingClientRect().top > tipRect.top + tipRect.height * 0.5),
        noteText: note.textContent.replace(/\\s+/g, ' ').trim(),
        noteFits: note.scrollWidth <= note.clientWidth + 1,
        noteVisible: noteRect.width > 0 && noteRect.height > 0 && noteRect.left >= tipRect.left - 0.6 && noteRect.right <= tipRect.right + 0.6 && noteRect.bottom <= tipRect.bottom + 0.6,
        noteInLowerHalf: noteRect.top > tipRect.top + tipRect.height * 0.5,
        noteLeftOfActions: noteRect.right <= actionRect.left + 0.8,
        coversAllTargets: covers.every(Boolean),
        targetCount: covers.length,
        spotCount: spots.length,
        litNavPages,
        hasDim: Boolean(root.querySelector('.guide-dim')),
        maskHoleCount: root.querySelectorAll('#guideHoleMask rect').length - 1,
        finalNote: closeNote.classList.contains("is-final"),
        finalNoteFont: parseFloat(closeNoteStyle.fontSize),
        finalNoteWeight: Number(closeNoteStyle.fontWeight) || 400,
        finalNoteBackground: closeNoteStyle.backgroundColor,
        finalNoteColor: closeNoteStyle.color,
        guideButtonAnimation: getComputedStyle(button).animationName,
        guideButtonAnimationDuration: getComputedStyle(button).animationDuration,
        isFinal: root.classList.contains("is-final"),
        shellFinal: document.querySelector('#appShell')?.classList.contains("is-guide-final") || false
      };
    })()`);
    let guide = await readGuide();
    assert(guide.open && guide.step === 1 && guide.ariaHidden === "false" && !guide.modalOpen && guide.label === "我已熟悉" && guide.pressed === "true" && guide.active && guide.stored === "1" && guide.labelAria.includes("我已熟悉"), "Opening the guide must close the prompt, start at step 1, mark 我已熟悉 and persist the acknowledgement; got " + JSON.stringify(guide));
    assert(guide.statePage === "mapping" && guide.domPage === "mapping" && guide.returnPage === "wheel", "Opening the guide from the wheel page must force the mapping page while remembering the wheel page for restoration; got " + JSON.stringify(guide));
    assert(Number(guide.buttonZ) > Number(guide.rootZ) && guide.rootPointer === "auto" && guide.tipPointer === "auto" && guide.coversAllTargets && guide.targetCount === 1 && guide.spotCount === 1 && guide.maskHoleCount === 1 && guide.tipInsideShell && guide.hasDim, "The guide button must stay above the mask while step 1 spotlights the core-settings target through a real mask hole, keeps the tip inside the window and accepts clicks; got " + JSON.stringify(guide));
    assert(guide.kicker === "GUIDE · 01 / 07" && guide.title === "先备份键鼠设置" && guide.body.includes("核心设置") && guide.body.includes("备份") && guide.body.includes("键鼠") && guide.body.includes("覆盖") && guide.bodyFits && guide.actions.length === 1 && guide.actions[0].action === "next" && guide.actions[0].label === "下一步" && ["flex-end", "flow-end"].includes(guide.actionsJustify) && guide.actionsInsideTip && guide.actionsInLowerHalf, "Step 1 must first point to 核心设置 with one-line copy and only 下一步 at the bottom-right; got " + JSON.stringify(guide));
    assert(guide.localClose && guide.localClose.action === "close" && guide.localClose.aria === "关闭新手向导" && guide.localClose.insideTip && guide.localClose.atTopRight, "V2.8: every guide tip must expose a local × close button at its top-right using the shared close action; got " + JSON.stringify(guide.localClose));
    assert(guide.noteText.includes("右上角") && guide.noteText.includes("我已熟悉") && guide.noteText.includes("关闭") && guide.noteFits && guide.noteVisible && guide.noteInLowerHalf && guide.noteLeftOfActions && !guide.isFinal && !guide.finalNote && guide.guideButtonAnimation === "none", "Every guide tip must show a visible one-line lower-left note that 我已熟悉 at the top-right closes it, without overlapping the step buttons; got " + JSON.stringify(guide));
    const regularNoteFont = guide.finalNoteFont;
    const alignedTips = [];
    const expectedSteps = [
      { step: 2, title: "选择手柄类型", actions: ["prev", "next"], page: "mapping", targets: 1, nav: [], body: ["手柄类型", "类别"] },
      { step: 3, title: "设置按键映射", actions: ["prev", "next"], page: "mapping", targets: 2, nav: ["mapping"], body: ["按标记数字 2–5", "不按键时、城镇/副本不同", "按住扳机、换键映射"], tipPlacement: "above" },
      { step: 4, title: "设置摇杆轮盘", actions: ["prev", "next"], page: "wheel", targets: 2, nav: ["wheel"], body: ["按标记数字 2–4", "便捷", "系统功能"], tipPlacement: "above" },
      { step: 5, title: "场景与扩展", actions: ["prev", "next"], page: "scene", targets: 2, nav: ["scene"], body: ["按键太多", "游戏内提示浮层", "随时提醒"], tipPlacement: "above" },
      { step: 6, title: "更多功能", actions: ["prev", "next"], page: "scene", targets: 2, nav: ["rapidfire", "vibration"], body: ["还有连发", "震动", "更多功能"], tipPlacement: "right" },
      { step: 7, title: "保存当前方案", actions: ["prev"], page: "scene", targets: 1, nav: [], body: ["依次设置后", "右下角保存", "其余可跟随默认"] }
    ];
    for (const expectedStep of expectedSteps) {
      await click('#guideRoot [data-guide-action="next"]');
      await waitFor(async () => evaluate(`document.querySelector('#guideRoot')?.dataset.step === '${expectedStep.step}'`));
      guide = await readGuide();
      assert(guide.step === expectedStep.step && guide.title === expectedStep.title && guide.kicker === "GUIDE · 0" + expectedStep.step + " / 07" && guide.coversAllTargets && guide.targetCount === expectedStep.targets && guide.spotCount === expectedStep.targets && guide.maskHoleCount === expectedStep.targets && guide.tipInsideShell && guide.hasDim && guide.statePage === expectedStep.page && guide.domPage === expectedStep.page && guide.activeNavPage === expectedStep.page && JSON.stringify(guide.litNavPages) === JSON.stringify(expectedStep.nav) && guide.returnPage === "wheel" && guide.bodyFits && guide.noteFits && expectedStep.body.every((text) => guide.body.includes(text)), "Guide step " + expectedStep.step + " must have the expected title, page, retained return page, separate spotlight holes, one-line copy and in-window tip; got " + JSON.stringify(guide));
      if (expectedStep.step === 3) {
        assert(guide.body === "按标记数字 2–5。不按键时、城镇/副本不同；按住扳机、换键映射", "V2.7: step 3 must use the revised punctuation and drop the final full stop so the longer copy stays on one line; got " + JSON.stringify(guide.body));
      }
      assert(JSON.stringify(guide.actions.map((item) => item.action)) === JSON.stringify(expectedStep.actions) && ["flex-end", "flow-end"].includes(guide.actionsJustify) && guide.actionsInsideTip && guide.actionsInLowerHalf, "Guide step " + expectedStep.step + " must show the right prev/next subset at the tip's bottom-right; got " + JSON.stringify(guide));
      assert(guide.noteText.includes("右上角") && guide.noteText.includes("我已熟悉") && guide.noteText.includes("关闭") && guide.noteFits && guide.noteVisible && guide.noteInLowerHalf && guide.noteLeftOfActions, "Guide step " + expectedStep.step + " must keep the one-line lower-left close note visible and clear of the buttons; got " + JSON.stringify(guide));
      if (expectedStep.tipPlacement === "above") {
        alignedTips.push(guide.tipStyle);
        assert(guide.isAbove && !guide.isRight, "Guide step " + expectedStep.step + " must place the tip above the target like step 3; got " + JSON.stringify(guide.tipStyle));
      } else if (expectedStep.tipPlacement === "right") {
        assert(guide.isRight && !guide.isAbove, "Guide step " + expectedStep.step + " must place the tip to the right of the two advanced nav entries; got " + JSON.stringify(guide.tipStyle));
      }
      if (expectedStep.step === 7) {
        assert(guide.isFinal && guide.shellFinal && guide.finalNote && guide.finalNoteFont > regularNoteFont + 1 && guide.finalNoteWeight >= 700 && guide.finalNoteBackground !== "rgba(0, 0, 0, 0)" && guide.guideButtonAnimation === "guideFinishPulse" && guide.guideButtonAnimationDuration !== "0s", "The final step must enlarge and highlight the close note and pulse the top-right 我已熟悉 button; got " + JSON.stringify(guide));
      } else {
        assert(!guide.isFinal && !guide.shellFinal && !guide.finalNote && guide.guideButtonAnimation === "none", "Only the final step may emphasize the finish/close controls; got " + JSON.stringify(guide));
      }
    }
    assert(alignedTips.length === 3 && Math.max(...alignedTips.map((tip) => tip.top)) - Math.min(...alignedTips.map((tip) => tip.top)) <= 16 && Math.max(...alignedTips.map((tip) => tip.left)) - Math.min(...alignedTips.map((tip) => tip.left)) <= 16, "Guide steps 3, 4 and 5 must keep the tip at roughly the same top-left position as step 3; got " + JSON.stringify(alignedTips));
    await click('#guideRoot [data-guide-action="prev"]');
    await waitFor(async () => evaluate("document.querySelector('#guideRoot')?.dataset.step === '6' && window.__DNF_PROTOTYPE__.state.page === 'scene'"));
    await click('#guideRoot [data-guide-action="prev"]');
    await waitFor(async () => evaluate("document.querySelector('#guideRoot')?.dataset.step === '5' && window.__DNF_PROTOTYPE__.state.page === 'scene'"));
    await click('#guideRoot [data-guide-action="prev"]');
    await waitFor(async () => evaluate("document.querySelector('#guideRoot')?.dataset.step === '4' && window.__DNF_PROTOTYPE__.state.page === 'wheel'"));
    await click('#guideRoot [data-guide-action="prev"]');
    await waitFor(async () => evaluate("document.querySelector('#guideRoot')?.dataset.step === '3' && window.__DNF_PROTOTYPE__.state.page === 'mapping'"));
    guide = await readGuide();
    assert(guide.step === 3 && guide.actions.map((item) => item.action).join("|") === "prev|next" && guide.statePage === "mapping" && guide.returnPage === "wheel", "上一步 must navigate back one step and restore both middle-step actions and the mapping page");
    await click(".guide-tip-close");
    await waitFor(async () => evaluate("!document.querySelector('#guideRoot')?.classList.contains('is-open') && document.querySelector('#guideToggleLabel')?.textContent.trim() === '新手向导' && window.__DNF_PROTOTYPE__.state.page === 'wheel' && document.querySelector('.page')?.dataset.page === 'wheel' && window.__DNF_PROTOTYPE__.state.guideReturnPage === null"));
    await click("#guideToggleBtn");
    await waitFor(async () => evaluate("document.querySelector('#guideRoot')?.classList.contains('is-open') && document.querySelector('#guideToggleLabel')?.textContent.trim() === '我已熟悉' && document.querySelector('#guideRoot')?.dataset.step === '1' && window.__DNF_PROTOTYPE__.state.page === 'mapping' && window.__DNF_PROTOTYPE__.state.guideReturnPage === 'wheel'"));
    await click("#guideToggleBtn");
    await waitFor(async () => evaluate("!document.querySelector('#guideRoot')?.classList.contains('is-open') && document.querySelector('#guideToggleLabel')?.textContent.trim() === '新手向导' && window.__DNF_PROTOTYPE__.state.page === 'wheel'"));
    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.page === 'scene' && document.querySelector('.page')?.dataset.page === 'scene'"));
    await click("#guideToggleBtn");
    await waitFor(async () => evaluate("document.querySelector('#guideRoot')?.classList.contains('is-open') && window.__DNF_PROTOTYPE__.state.page === 'mapping' && window.__DNF_PROTOTYPE__.state.guideReturnPage === 'scene'"));
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))");
    await waitFor(async () => evaluate("!document.querySelector('#guideRoot')?.classList.contains('is-open') && window.__DNF_PROTOTYPE__.state.page === 'scene' && document.querySelector('.page')?.dataset.page === 'scene'"));
    await send("Page.navigate", { url: baseIndexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);
    prompt = await evaluate(`({ modal: document.querySelector('.modal-root')?.classList.contains('is-open'), label: document.querySelector('#guideToggleLabel')?.textContent.trim(), stored: localStorage.getItem('dnf.guideSeen') })`);
    assert(!prompt.modal && prompt.label === "新手向导" && prompt.stored === "1", "After acknowledging the guide, reload must enter the main interface without the first-run prompt; got " + JSON.stringify(prompt));
    await evaluate("localStorage.removeItem('dnf.guideSeen')");
    await send("Page.navigate", { url: baseIndexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await waitFor(async () => evaluate("(document.querySelector('#modalTitle')?.textContent || '').includes('首次打开')"));
    await evaluate(`(() => { const button = [...document.querySelectorAll('#modalRoot .modal-footer button')].find((el) => el.textContent.trim() === '关闭'); if (!button) throw new Error('Missing 关闭 button'); button.click(); return true; })()`);
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open') && localStorage.getItem('dnf.guideSeen') === '1'"));
    prompt = await evaluate(`({ label: document.querySelector('#guideToggleLabel')?.textContent.trim(), open: document.querySelector('#guideRoot')?.classList.contains('is-open'), stored: localStorage.getItem('dnf.guideSeen') })`);
    assert(prompt.label === "新手向导" && !prompt.open && prompt.stored === "1", "Closing the first-run prompt must mark 我已熟悉 and enter the main interface without opening the guide; got " + JSON.stringify(prompt));
    await send("Page.navigate", { url: baseIndexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(220);
    const afterClose = await evaluate("document.querySelector('.modal-root')?.classList.contains('is-open')");
    assert(!afterClose, "The first-run prompt must not return after the 关闭 branch");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(200);
    return "first-run list removed, 关闭/打开 centered symmetrically; guide is 7 steps (01/07–07/07) with 下一步/上一步 only at first/last and both in the middle; one-line body/close notes; steps 3/4/5 keep the tip at the same top-left position; step 3 mapping says 标记数字 2–5 + layers/triggers and lights the active mapping nav; step 4 wheel says 标记数字 2–4 + system functions and lights the active wheel nav; step 5 scene & extensions lights the whole 浮层与辅助 card + scene nav and explains the in-game prompt overlay; step 6 更多功能 lights 连发与调整 + 震动与高级 with the tip to their right; step 7 save; final close note is enlarged/highlighted and the 我已熟悉 button pulses; multi-hole mask; opening forces mapping and remembers origin; closing via button/ESC restores wheel or scene; reopen resets to step 1; close branch and reload do not re-prompt";
  });

  await step("本轮 07：L3+R3 一键发言的四条快捷语改为可编辑文本并自动保存", async () => {
    await evaluate("localStorage.removeItem('dnf.quickPhrases')");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);
    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    let info = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const inputs = [...document.querySelectorAll('.quick-menu-card .quick-phrase-input')];
      return {
        tag: inputs[0]?.tagName,
        count: inputs.length,
        values: inputs.map((el) => el.value),
        labels: inputs.map((el) => el.getAttribute('aria-label')),
        maxlength: inputs[0]?.getAttribute('maxlength'),
        disabled: inputs.map((el) => el.disabled),
        placeholders: inputs.map((el) => el.placeholder),
        chatCopy: document.querySelector('.quick-chat-head .quick-fn-copy small')?.textContent.trim() || '',
        chatOn: p.state.scene.quickChat,
        snapshot: JSON.stringify(p.getSnapshot()),
        code: p.createBackupCode(),
        dirty: p.state.dirty,
        hasPhraseKey: Object.prototype.hasOwnProperty.call(p.getSnapshot(), 'quickPhrases')
      };
    })()`);
    assert(info.tag === "INPUT" && info.count === 4 && info.values.join("|") === "来人组队刷图！|准备好了进图！|翻牌回城啦！|辛苦了，谢谢带图！" && info.labels.join("|") === "快捷语 1|快捷语 2|快捷语 3|快捷语 4" && info.maxlength === "24" && info.placeholders.every((value) => value === "输入快捷语") && info.chatCopy.includes("直接编辑") && info.chatOn && !info.disabled.some(Boolean), "Quick chat under L3+R3 must render four editable text inputs with the existing four phrases; got " + JSON.stringify(info));
    assert(!info.dirty && !info.hasPhraseKey, "Editable quick phrases must not enter the scheme snapshot");
    await setInput("#quickPhrase1", " 测试口令 ", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.quickPhrases[0] === ' 测试口令 ' && JSON.parse(localStorage.getItem('dnf.quickPhrases') || '[]')[0] === ' 测试口令 '"));
    let edited = await evaluate(`({ value: window.__DNF_PROTOTYPE__.state.quickPhrases[0], stored: JSON.parse(localStorage.getItem('dnf.quickPhrases') || '[]')[0], dirty: window.__DNF_PROTOTYPE__.state.dirty, snapshot: JSON.stringify(window.__DNF_PROTOTYPE__.getSnapshot()), code: window.__DNF_PROTOTYPE__.createBackupCode() })`);
    assert(edited.value === " 测试口令 " && edited.stored === " 测试口令 " && !edited.dirty && edited.snapshot === info.snapshot && edited.code === info.code, "Typing must persist the phrase book without marking the scheme or changing backup output; got " + JSON.stringify(edited));
    await setInput("#quickPhrase1", "  调整后的口令  ", "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.quickPhrases[0] === '调整后的口令' && JSON.parse(localStorage.getItem('dnf.quickPhrases') || '[]')[0] === '调整后的口令'"));
    edited = await evaluate(`({ input: document.querySelector('#quickPhrase1')?.value, stored: JSON.parse(localStorage.getItem('dnf.quickPhrases') || '[]')[0] })`);
    assert(edited.input === "调整后的口令" && edited.stored === "调整后的口令", "Committing a phrase must trim and collapse whitespace in both input and storage; got " + JSON.stringify(edited));
    await setInput("#quickPhrase2", "", "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.quickPhrases[1] === '准备好了进图！' && document.querySelector('#quickPhrase2')?.value === '准备好了进图！' && JSON.parse(localStorage.getItem('dnf.quickPhrases') || '[]')[1] === '准备好了进图！'"));
    const blank = await evaluate(`({ toast: document.querySelector('.toast')?.textContent.replace(/\\s+/g, ' ').trim() || '', value: document.querySelector('#quickPhrase2')?.value })`);
    assert(blank.value === "准备好了进图！" && blank.toast.includes("快捷语不能为空"), "An empty phrase must be rejected with feedback and restore the default; got " + JSON.stringify(blank));
    await click('.quick-menu-card [data-op="toggle-stick"][data-flag="l3r3"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.l3r3 === false && [...document.querySelectorAll('.quick-phrase-input')].every((el) => el.disabled)"));
    const locked = await evaluate("[...document.querySelectorAll('.quick-phrase-input')].map((el) => el.disabled)");
    assert(locked.length === 4 && locked.every(Boolean), "Closing L3+R3 quick menu must lock all four phrase inputs");
    await click('.quick-menu-card [data-op="toggle-stick"][data-flag="l3r3"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.stick.l3r3 === true && [...document.querySelectorAll('.quick-phrase-input')].every((el) => !el.disabled)"));
    await click('.quick-menu-card [data-op="toggle-quick"][data-flag="quickChat"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.quickChat === false && [...document.querySelectorAll('.quick-phrase-input')].every((el) => el.disabled)"));
    await click('.quick-menu-card [data-op="toggle-quick"][data-flag="quickChat"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.quickChat === true && [...document.querySelectorAll('.quick-phrase-input')].every((el) => !el.disabled)"));
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(220);
    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    const persistedPhrase = await evaluate(`({ values: [...document.querySelectorAll('.quick-phrase-input')].map((el) => el.value), disabled: [...document.querySelectorAll('.quick-phrase-input')].map((el) => el.disabled) })`);
    assert(persistedPhrase.values[0] === "调整后的口令" && persistedPhrase.values[1] === "准备好了进图！" && !persistedPhrase.disabled.some(Boolean), "The edited phrase book must survive reload and re-enter enabled; got " + JSON.stringify(persistedPhrase));
    await evaluate("localStorage.removeItem('dnf.quickPhrases')");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(200);
    return "four text inputs under L3+R3; two-column editable cards; raw input persists immediately; trim/collapse on commit; empty restores default with warning; locked by L3+R3 and quickChat; survives reload; scheme snapshot/backup unchanged";
  });

  await step("本轮 08：PS 已选区与映射结果预览按 34:26:18:31 同比例调形", async () => {
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(220);
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await setSelect("#deviceSelect", "playstation");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.device === 'playstation'"));
    const expected = {
      "north": { "symbol": "△", "picked": 18.7, "preview": 25.5, "callout": 18.7, "pickedT": "matrix(1, 0, 0, 1, 1.1, 1.1)", "previewT": "matrix(1, 0, 0, 1, 1.5, 1.5)", "calloutT": "matrix(1, 0, 0, 1, 1.1, 1.1)" },
      "west": { "symbol": "□", "picked": 14.3, "preview": 19.5, "callout": 14.3, "pickedT": "matrix(1, 0, 0, 1, 0, -1.1)", "previewT": "matrix(1, 0, 0, 1, 0, -1.5)", "calloutT": "matrix(1, 0, 0, 1, 0, -1.1)" },
      "east": { "symbol": "○", "picked": 11, "preview": 13.5, "callout": 11, "pickedT": "matrix(0.9, 0, 0, 0.9, 0, 0)", "previewT": "none", "calloutT": "matrix(0.9, 0, 0, 0.9, 0, 0)" },
      "south": { "symbol": "×", "picked": 17.05, "preview": 23.25, "callout": 17.05, "pickedT": "none", "previewT": "none", "calloutT": "none" }
    };
    const measured = [];
    for (const [key, spec] of Object.entries(expected)) {
      await click(`.ctrl-btn[data-key="${key}"]`);
      await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.selectedKey === '${key}'`));
      const glyph = await evaluate(`(() => {
        const picked = document.querySelector('.stage-picked .picked-glyph');
        const preview = document.querySelector('.key-glyph.is-face .key-glyph-face');
        const callout = document.querySelector('.mapping-callout.is-selected .callout-glyph');
        const read = (el) => el ? { text: el.textContent.trim(), fontSize: parseFloat(getComputedStyle(el).fontSize), transform: getComputedStyle(el).transform, cls: el.className } : null;
        return {
          picked: read(picked),
          preview: read(preview),
          callout: read(callout),
          keyChipIsFace: document.querySelector('.key-glyph')?.classList.contains('is-face') || false,
          pickedChipText: document.querySelector('.stage-picked b')?.textContent.trim() || '',
          rawCalloutFaces: [...document.querySelectorAll('.mapping-callout .callout-key')].filter((el) => ["△", "□", "○", "×"].includes(el.textContent.trim()) && !el.querySelector('.callout-glyph')).length
        };
      })()`);
      measured.push({ key, spec, glyph });
      assert(glyph.picked && glyph.picked.text === spec.symbol && Math.abs(glyph.picked.fontSize - spec.picked) < 0.03 && glyph.picked.transform === spec.pickedT, `Selected-chip PS glyph ${key} must use the 0.55 optical scale; got ` + JSON.stringify(glyph));
      assert(glyph.preview && glyph.preview.text === spec.symbol && Math.abs(glyph.preview.fontSize - spec.preview) < 0.03 && glyph.preview.transform === spec.previewT && glyph.keyChipIsFace, `Mapping result preview PS glyph ${key} must use the same 34:26:18:31 ratio at 0.75 scale; got ` + JSON.stringify(glyph));
      assert(glyph.callout && glyph.callout.text === spec.symbol && Math.abs(glyph.callout.fontSize - spec.callout) < 0.03 && glyph.callout.transform === spec.calloutT && glyph.rawCalloutFaces === 0, `Mapping callout PS glyph ${key} must remain on the 0.55 optical scale; got ` + JSON.stringify(glyph));
    }
    const visualSize = (glyph) => {
      const matrix = glyph.transform.match(/^matrix\(([^,]+),/);
      return glyph.fontSize * (matrix ? Number(matrix[1]) : 1);
    };
    const ratios = measured.map((item) => ({ key: item.key, preview: visualSize(item.glyph.preview) / visualSize(item.glyph.callout), picked: visualSize(item.glyph.picked) / visualSize(item.glyph.callout) }));
    assert(ratios.every((item) => Math.abs(item.preview - 0.75 / 0.55) < 0.001 && Math.abs(item.picked - 1) < 0.001), "V2.8: after the 11px font-floor compensation on ○, the selected chip still matches the mapping callout optically and the result preview keeps the 0.75/0.55 size ratio; got " + JSON.stringify(ratios));
    await click('.ctrl-btn[data-key="south"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.selectedKey === 'south'"));
    return "picked △18.7/□14.3/×17.05 and ○11px × 0.9 = mapping callout optical scale; preview △25.5/□19.5/○13.5/×23.25; transforms matched; visual ratio preserved";
  });

  await step("本轮 11：轮盘「选择系统功能」同步支持中文、全拼、首字母与大小写搜索", async () => {
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(220);
    await click('[data-page="wheel"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'wheel'"));
    const before = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const page = document.querySelector('.page-wheel');
      const input = page.querySelector('#wheelFunctionSearch');
      return {
        cardTitle: page.querySelector('.wheel-library-card .head-copy h2')?.textContent.trim(),
        input: Boolean(input),
        placeholder: input?.getAttribute('placeholder') || '',
        count: page.querySelectorAll('[data-wheel-function]').length,
        collection: Boolean(page.querySelector('[data-action-collection="items"]')),
        wheel: JSON.stringify(p.state.wheel.slotsByTrigger),
        dirty: p.state.dirty,
        code: p.createBackupCode()
      };
    })()`);
    assert(before.cardTitle === "选择系统功能" && before.input && before.placeholder.includes("拼音") && before.placeholder.includes("WpCk") && before.count === 41 && before.collection && !before.dirty, "轮盘功能库 must expose the same search field and keep its 41 system functions plus the item collection before filtering; got " + JSON.stringify(before));
    await setInput("#wheelFunctionSearch", "wPcK", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelSearch === 'wPcK' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 1"));
    let result = await evaluate(`(() => ({
      state: window.__DNF_PROTOTYPE__.state.wheelSearch,
      names: [...document.querySelectorAll('.wheel-library-card [data-wheel-function] .action-name')].map((el) => el.textContent.trim()),
      ids: [...document.querySelectorAll('.wheel-library-card [data-wheel-function]')].map((el) => el.dataset.wheelFunction),
      context: document.querySelector('.wheel-library-context')?.textContent.replace(/\\s+/g, ' ').trim() || '',
      collection: Boolean(document.querySelector('[data-action-collection="items"]')),
      collectionInSubmenu: Boolean(document.querySelector('.wheel-library-context.is-submenu')),
      keyboard: document.activeElement?.id === 'wheelFunctionSearch',
      dirty: window.__DNF_PROTOTYPE__.state.dirty,
      wheel: JSON.stringify(window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger),
      code: window.__DNF_PROTOTYPE__.createBackupCode()
    }))()`);
    assert(result.state === "wPcK" && result.names.length === 1 && result.names[0] === "物品窗口" && result.ids[0] === "bag" && result.context.includes("搜索结果 · 1 项") && !result.collection && !result.collectionInSubmenu && !result.dirty && result.wheel === before.wheel && result.code === before.code, "Mixed-case initials wPcK must find 物品窗口 only without altering the wheel or scheme; got " + JSON.stringify(result));
    await setInput("#wheelFunctionSearch", "XINQING", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelSearch === 'XINQING' && [...document.querySelectorAll('.wheel-library-card [data-wheel-function] .action-name')].some((el) => el.textContent.trim() === '心情')"));
    await setInput("#wheelFunctionSearch", "窗口", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelSearch === '窗口' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length > 1"));
    let chinese = await evaluate(`({ names: [...document.querySelectorAll('.wheel-library-card [data-wheel-function] .action-name')].map((el) => el.textContent.trim()), count: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length, context: document.querySelector('.wheel-library-context')?.textContent.replace(/\\s+/g, ' ').trim() || '' })`);
    assert(chinese.count > 1 && chinese.names.includes("物品窗口") && chinese.names.includes("状态窗口") && chinese.context.includes("搜索结果"), "Chinese query 窗口 must find multiple system windows through the same search path; got " + JSON.stringify(chinese));
    await setInput("#wheelFunctionSearch", "daoju6", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelSearch === 'daoju6' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 1 && document.querySelector('.wheel-library-card [data-wheel-function]')?.dataset.wheelFunction === 'item6'"));
    result = await evaluate(`({ id: document.querySelector('.wheel-library-card [data-wheel-function]')?.dataset.wheelFunction, name: document.querySelector('.wheel-library-card [data-wheel-function] .action-name')?.textContent.trim(), collection: Boolean(document.querySelector('[data-action-collection="items"]')) })`);
    assert(result.id === "item6" && result.name === "道具6" && !result.collection, "Pinyin search must also cover the six item functions; got " + JSON.stringify(result));
    await setInput("#wheelFunctionSearch", "NO-MATCH-XYZ", "input");
    await waitFor(async () => evaluate("document.querySelector('.wheel-search-empty') !== null && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 0"));
    const empty = await evaluate(`({ text: document.querySelector('.wheel-search-empty')?.textContent.replace(/\\s+/g, ' ').trim() || '', hasClear: Boolean(document.querySelector('.wheel-search-empty [data-op="clear-wheel-search"]')) })`);
    assert(empty.hasClear && empty.text.includes("未找到匹配功能") && empty.text.includes("清除搜索"), "Zero-result search must show an empty state with a clear action; got " + JSON.stringify(empty));
    await click('.wheel-search-empty [data-op="clear-wheel-search"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelSearch === '' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 41 && document.querySelector('[data-action-collection=\"items\"]') !== null && document.querySelector('#wheelFunctionSearch')?.value === '' && document.activeElement?.id === 'wheelFunctionSearch'"));
    const restored = await evaluate(`({ count: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length, collection: Boolean(document.querySelector('[data-action-collection="items"]')), input: document.activeElement?.id === 'wheelFunctionSearch', focusedValue: document.querySelector('#wheelFunctionSearch')?.value })`);
    assert(restored.count === 41 && restored.collection && restored.input && restored.focusedValue === "", "Clearing the wheel search must restore the full library and focus the empty search box; got " + JSON.stringify(restored));
    await click('[data-action-collection="items"]');
    await waitFor(async () => evaluate("document.querySelector('.wheel-library-context.is-submenu') !== null"));
    await setInput("#wheelFunctionSearch", "wPcK", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelSearch === 'wPcK' && window.__DNF_PROTOTYPE__.state.actionCollection === null && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 1"));
    await click('[data-op="clear-wheel-search"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelSearch === '' && !document.querySelector('.wheel-library-context.is-submenu')"));
    const wheelFilters = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const row = document.querySelector('.wheel-library-card .action-filter-row');
      return {
        state: p.state.wheelFilter,
        actionFilter: p.state.actionFilter,
        buttons: [...row.querySelectorAll('.action-filter')].map((button) => ({ filter: button.dataset.filter, label: button.childNodes[0]?.textContent.trim() || '', count: button.querySelector('span')?.textContent.trim() || '', active: button.classList.contains('is-active'), pressed: button.getAttribute('aria-pressed') })),
        rowLabel: row.getAttribute('aria-label'),
        libraryCount: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length,
        collection: Boolean(document.querySelector('.wheel-library-card [data-action-collection="items"]'))
      };
    })()`);
    assert(wheelFilters.state === "all" && wheelFilters.actionFilter === "all" && wheelFilters.rowLabel === "轮盘功能筛选" && wheelFilters.buttons.map((item) => item.label + "=" + item.count).join("|") === "全部=47|常用=4|最近=0|已配置=6" && wheelFilters.buttons[0].active && wheelFilters.buttons[0].pressed === "true" && wheelFilters.libraryCount === 41 && wheelFilters.collection, "The wheel library must add the same four filter buttons with all=47, common=4, recent=0 and configured=6 while keeping the default 41 + item collection view; got " + JSON.stringify(wheelFilters));
    await click('[data-op="set-wheel-filter"][data-filter="recent"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelFilter === 'recent' && document.querySelector('.wheel-filter-empty') !== null"));
    const recentEmpty = await evaluate(`({ state: window.__DNF_PROTOTYPE__.state.wheelFilter, actionFilter: window.__DNF_PROTOTYPE__.state.actionFilter, count: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length, collection: Boolean(document.querySelector('.wheel-library-card [data-action-collection="items"]')), text: document.querySelector('.wheel-filter-empty')?.textContent.replace(/\\s+/g, ' ').trim() || '', dirty: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(recentEmpty.state === "recent" && recentEmpty.actionFilter === "all" && recentEmpty.count === 0 && !recentEmpty.collection && recentEmpty.text.includes("还没有最近功能") && recentEmpty.text.includes("自动收录") && !recentEmpty.dirty, "The empty 最近 category must explain that mapping actions will fill it, stay independent from the mapping filter and not dirty the scheme; got " + JSON.stringify(recentEmpty));
    await click('[data-op="set-wheel-filter"][data-filter="common"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelFilter === 'common' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 4"));
    const commonWheel = await evaluate(`({ state: window.__DNF_PROTOTYPE__.state.wheelFilter, actionFilter: window.__DNF_PROTOTYPE__.state.actionFilter, ids: [...document.querySelectorAll('.wheel-library-card [data-wheel-function]')].map((el) => el.dataset.wheelFunction), active: document.querySelector('.wheel-library-card .action-filter.is-active')?.dataset.filter || '', context: document.querySelector('.wheel-library-context')?.textContent.replace(/\\s+/g, ' ').trim() || '', collection: Boolean(document.querySelector('.wheel-library-card [data-action-collection="items"]')), dirty: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(commonWheel.state === "common" && commonWheel.actionFilter === "all" && commonWheel.ids.join(",") === "bag,skillBar,mapN,item1" && commonWheel.active === "common" && commonWheel.context.includes("常用功能 · 4 项") && !commonWheel.collection && !commonWheel.dirty, "The wheel 常用 filter must reuse COMMON_ACTIONS intersected with the wheel library (4 items) and stay in the wheel filter state; got " + JSON.stringify(commonWheel));
    await click('[data-op="set-wheel-filter"][data-filter="configured"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelFilter === 'configured' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 6"));
    let configuredWheel = await evaluate(`({ count: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length, ids: [...document.querySelectorAll('.wheel-library-card [data-wheel-function]')].map((el) => el.dataset.wheelFunction), context: document.querySelector('.wheel-library-context')?.textContent.replace(/\\s+/g, ' ').trim() || '' })`);
    assert(configuredWheel.count === 6 && configuredWheel.ids.join(",") === "exitGame,settings,equip,returnTown,selectCharacter,selectChannel" && configuredWheel.context.includes("当前扳机挡位已使用的功能"), "The wheel 已配置 filter must show the six unique functions used by the current L1 trigger; got " + JSON.stringify(configuredWheel));
    await click('[data-op="set-wheel-filter"][data-filter="all"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelFilter === 'all' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 41"));
    await evaluate("document.querySelector('.wheel-seg[data-wheel-index=\"1\"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.selectedSlot === 1"));
    await click('.wheel-library-card [data-wheel-function="favor"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1[1] === 'favor' && window.__DNF_PROTOTYPE__.state.recentActions[0] === 'favor'"));
    const sharedRecent = await evaluate(`({ recentActions: window.__DNF_PROTOTYPE__.state.recentActions.slice(), counts: [...document.querySelectorAll('.wheel-library-card .action-filter')].map((button) => ({ filter: button.dataset.filter, count: button.querySelector('span')?.textContent.trim() })), wheel: JSON.stringify(window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger), dirty: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(sharedRecent.recentActions.includes("favor") && sharedRecent.counts.find((item) => item.filter === "recent")?.count === "1" && sharedRecent.counts.find((item) => item.filter === "configured")?.count === "7" && sharedRecent.wheel.includes('"favor"') && sharedRecent.dirty, "Assigning a wheel function must enter the shared recent list, update recent/configured counts and mark the wheel dirty; got " + JSON.stringify(sharedRecent));
    await click('[data-op="set-wheel-filter"][data-filter="recent"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelFilter === 'recent' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 1"));
    let recentList = await evaluate(`({ ids: [...document.querySelectorAll('.wheel-library-card [data-wheel-function]')].map((el) => el.dataset.wheelFunction), context: document.querySelector('.wheel-library-context')?.textContent.replace(/\\s+/g, ' ').trim() || '' })`);
    assert(recentList.ids.join(",") === "favor" && recentList.context.includes("确认映射或设置轮盘后自动收录"), "The wheel 最近 filter must show the shared recent function after a wheel assignment; got " + JSON.stringify(recentList));
    await click('[data-page="mapping"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'mapping'"));
    await click('[data-op="set-action-filter"][data-filter="configured"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionFilter === 'configured' && window.__DNF_PROTOTYPE__.state.wheelFilter === 'recent'"));
    const independentA = await evaluate(`({ actionFilter: window.__DNF_PROTOTYPE__.state.actionFilter, wheelFilter: window.__DNF_PROTOTYPE__.state.wheelFilter, mappingTiles: document.querySelectorAll('.actions-card [data-action-tile]').length })`);
    assert(independentA.actionFilter === "configured" && independentA.wheelFilter === "recent" && independentA.mappingTiles > 0, "Changing the mapping action filter must not change the wheel filter; got " + JSON.stringify(independentA));
    await click('[data-page="wheel"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'wheel' && window.__DNF_PROTOTYPE__.state.wheelFilter === 'recent' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 1"));
    await click('[data-op="set-wheel-filter"][data-filter="configured"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheelFilter === 'configured' && document.querySelectorAll('.wheel-library-card [data-wheel-function]').length === 7"));
    await click('#wheelClearAllBtn');
    await waitFor(async () => evaluate("document.querySelector('#modalRoot .modal-footer [data-op=\"do-clear-wheel\"]') !== null"));
    await click('#modalRoot [data-op="do-clear-wheel"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.wheel.slotsByTrigger.l1.every((item) => item === null) && document.querySelector('.wheel-filter-empty') !== null"));
    configuredWheel = await evaluate(`({ state: window.__DNF_PROTOTYPE__.state.wheelFilter, count: document.querySelectorAll('.wheel-library-card [data-wheel-function]').length, empty: document.querySelector('.wheel-filter-empty')?.textContent.replace(/\\s+/g, ' ').trim() || '', counts: [...document.querySelectorAll('.wheel-library-card .action-filter')].map((button) => ({ filter: button.dataset.filter, count: button.querySelector('span')?.textContent.trim() })), dirty: window.__DNF_PROTOTYPE__.state.dirty })`);
    assert(configuredWheel.state === "configured" && configuredWheel.count === 0 && configuredWheel.empty.includes("当前挡位还没有配置功能") && configuredWheel.empty.includes("先选择一个轮盘方向") && configuredWheel.counts.find((item) => item.filter === "configured")?.count === "0" && configuredWheel.counts.find((item) => item.filter === "recent")?.count === "1" && configuredWheel.dirty, "Clearing the current trigger while 已配置 is selected must show its empty state with a zero count while the shared recent list stays populated; got " + JSON.stringify(configuredWheel));
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(180);
    return "选择系统功能 search: wPcK→物品窗口; XINQING→心情; 窗口→multiple windows; daoju6→道具6; no-match empty state + clear restores 41 + item collection; searching from item submenu leaves submenu and stays clean; filters 全部47/常用4/最近0/已配置6 with independent wheelFilter, shared COMMON_ACTIONS and recentActions, configured unique by trigger, recent/configured empty states, mapping/wheel filters independent";
  });

  await step("本轮窗口基准：1440×900 五页可读且不溢出，顶栏方案字段再收窄", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(350);
    const results = [];
    for (const pageName of ["mapping", "wheel", "scene", "vibration", "rapidfire"]) {
      if (pageName !== "mapping") {
        await click(`[data-page="${pageName}"]`);
        await waitFor(async () => evaluate(`document.querySelector('.page')?.dataset.page === '${pageName}'`));
        await sleep(180);
      }
      const info = await evaluate(`(() => {
        const page = document.querySelector('.page');
        const topbar = document.querySelector('.topbar');
        const scheme = document.querySelector('#schemeSelect');
        const field = document.querySelector('.field-scheme');
        const row = document.querySelector('.scheme-select-row');
        return {
          page: document.querySelector('.page')?.dataset.page,
          inner: [innerWidth, innerHeight],
          doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
          pageOverflow: page.scrollHeight > page.clientHeight + 1,
          topbarOverflow: topbar.scrollWidth > topbar.clientWidth + 1,
          fieldWidth: field ? parseFloat(getComputedStyle(field).width) : 0,
          gap: row ? parseFloat(getComputedStyle(row).columnGap || getComputedStyle(row).gap) : 0,
          selectWidth: scheme ? scheme.getBoundingClientRect().width : 0
        };
      })()`);
      results.push(info);
    }
    assert(results.every((item) => item.inner[0] === 1440 && item.inner[1] === 900 && item.doc[0] <= 1440 && item.doc[1] <= 900 && !item.pageOverflow && !item.topbarOverflow), "Every page must fit the compact 1440×900 window without document, page or topbar overflow; got " + JSON.stringify(results));
    assert(results.every((item) => item.fieldWidth === 180 && item.gap === 16 && item.selectWidth >= 108), "V2.9: at 1440px the scheme field must narrow further to 180px while keeping a readable select and a 16px gap to the settings button; got " + JSON.stringify(results));
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    return "V2.9: 1440×900 five pages fit; scheme field 180px, select ≈112px, gap 16px, topbar no overflow";
  });

  await step("本轮 12：1920×1080 与 2560×1440 下五页可读、顶栏不溢出，无整页滚动", async () => {
    const summaries = [];
    for (const size of [{ width: 1920, height: 1080, label: "FHD" }, { width: 2560, height: 1440, label: "QHD" }]) {
      await send("Emulation.setDeviceMetricsOverride", { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", { url: indexUrl });
      await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
      await sleep(260);
      const pages = [];
      for (const pageName of ["mapping", "wheel", "scene", "vibration", "rapidfire"]) {
        if (pageName !== "mapping") {
          await click(`[data-page="${pageName}"]`);
          await waitFor(async () => evaluate(`document.querySelector('.page')?.dataset.page === '${pageName}'`));
          await sleep(130);
        }
        const info = await evaluate(`(() => {
          const page = document.querySelector('.page');
          const topbar = document.querySelector('.topbar');
          const field = document.querySelector('.field-scheme');
          const row = document.querySelector('.scheme-select-row');
          const scheme = document.querySelector('#schemeSelect');
          const guide = document.querySelector('#guideToggleBtn').getBoundingClientRect();
          const temp = document.querySelector('#tempSaveBtn').getBoundingClientRect();
          const core = document.querySelector('#coreSettingsBtn').getBoundingClientRect();
          return {
            page: page.dataset.page,
            inner: [innerWidth, innerHeight],
            doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
            pageOverflow: page.scrollHeight > page.clientHeight + 1,
            topbarOverflow: topbar.scrollWidth > topbar.clientWidth + 1,
            fieldWidth: parseFloat(getComputedStyle(field).width),
            gap: parseFloat(getComputedStyle(row).columnGap || getComputedStyle(row).gap),
            selectWidth: scheme.getBoundingClientRect().width,
            coreInside: core.left >= topbar.getBoundingClientRect().left && core.top >= topbar.getBoundingClientRect().top,
            guideLeftOfTemp: guide.right < temp.left && temp.left - guide.right <= 12,
            viewportWidth: innerWidth
          };
        })()`);
        pages.push(info);
      }
      assert(pages.every((item) => item.inner[0] === size.width && item.inner[1] === size.height && item.doc[0] <= size.width && item.doc[1] <= size.height && !item.pageOverflow && !item.topbarOverflow && item.guideLeftOfTemp && item.coreInside), `${size.label} must fit all five pages at ${size.width}×${size.height} with a non-overflowing topbar and the guide button left of 临时保存; got ` + JSON.stringify(pages));
      assert(pages.every((item) => item.fieldWidth === 192 && item.gap === 16 && item.selectWidth >= 120), `V2.9: ${size.label} must retain the further-narrowed 192px scheme field with a readable select and 16px separation; got ` + JSON.stringify(pages));
      summaries.push({ size: size.label, width: size.width, height: size.height, pageCount: pages.length, fieldWidth: pages[0].fieldWidth, selectWidth: Number(pages[0].selectWidth.toFixed(1)) });
    }
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    return JSON.stringify(summaries);
  });

  await step("回归：V2.7 DNF 画面参照、右侧浮层注释与更新文案；V3.0 核心弹窗仅右上角 × 关闭", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(320);
    const release = await evaluate(`(() => ({
      version: window.__DNF_PROTOTYPE__.version,
      footer: document.querySelector('.sidebar-footer span:last-child')?.textContent.trim() || '',
      rapidNav: document.querySelector('[data-page="rapidfire"] .nav-copy small')?.textContent.trim() || '',
      wheelCredit: Boolean(document.querySelector('.stick-head .credit-badge'))
    }))()`);
    assert(release.version === "3.4.0" && release.footer === "v3.4 Prototype" && release.rapidNav === "连发设置 · 频率重置" && !release.wheelCredit, "V2.7 regression in V3.0: version 3.4.0 / v3.4 Prototype, the rapid-fire nav subtitle and the removed joystick creator credit must all be visible; got " + JSON.stringify(release));

    await click("#coreSettingsBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '').includes('账号游戏系统按键一键切换')"));
    const closeControls = await evaluate(`(() => {
      const root = document.querySelector('#modalRoot');
      return {
        top: root.querySelector('.modal-close')?.dataset.op || '',
        closeButtons: root.querySelectorAll('[data-op="close-modal"]').length,
        footer: Boolean(root.querySelector('.modal-footer')),
        footerClose: Boolean(root.querySelector('.modal-footer [data-op="close-modal"]'))
      };
    })()`);
    assert(closeControls.top === "close-modal" && closeControls.closeButtons === 1 && !closeControls.footer && !closeControls.footerClose, "V3.0: the core-settings dialog must expose exactly one close control, the top-right ×; its footer and footer close button must be gone; got " + JSON.stringify(closeControls));
    const modalSnapshot = () => evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return JSON.stringify({
        mode: p.state.coreSwitch.mode,
        backup: p.state.coreSwitch.keyboardBackup,
        code: p.state.coreSwitch.keyboardBackupCode,
        updatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt,
        dirty: p.state.dirty,
        activeId: p.state.activeSchemeId,
        schemeCount: p.getCustomSchemes().length,
        guideSeen: p.isGuideSeen()
      });
    })()`);
    const beforeCoreClose = await modalSnapshot();
    await click(".modal-close");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    const afterTopClose = await modalSnapshot();
    assert(afterTopClose === beforeCoreClose, "V3.0: closing the core-settings dialog with the top-right × must leave mode, backup code/time, scheme, dirty state and guide state identical; got " + JSON.stringify({ before: beforeCoreClose, top: afterTopClose }));

    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot === 'A' && Boolean(document.querySelector('.dnf-ref-layer.is-empty'))"));
    const defaultReference = await evaluate(`(() => ({
      slot: window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot,
      art: Boolean(document.querySelector('.dnf-ref-art')),
      layerClass: document.querySelector('.dnf-ref-layer')?.className || '',
      hudCount: document.querySelectorAll('.dnf-ref-layer .dnf-ref-brand, .dnf-ref-layer .dnf-ref-map, .dnf-ref-layer .dnf-ref-vitals, .dnf-ref-layer .dnf-ref-npc').length,
      tag: document.querySelector('#overlayReferenceTag')?.textContent.trim() || ''
    }))()`);
    assert(defaultReference.slot === "A" && !defaultReference.art && defaultReference.layerClass.includes("is-empty") && defaultReference.hudCount === 0 && defaultReference.tag === "A · 无背景", "V2.9: the scene preview must open on background slot A with no reference art, no DNF HUD and no background label; got " + JSON.stringify(defaultReference));
    await click('[data-op="set-reference-slot"][data-reference-slot="S"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot === 'S' && document.querySelector('.dnf-ref-art')?.complete === true && document.querySelector('.dnf-ref-art')?.naturalWidth > 0"));
    await waitFor(async () => evaluate("document.querySelector('.dnf-ref-art')?.complete === true && document.querySelector('.dnf-ref-art')?.naturalWidth > 0"));
    await sleep(180);
    const sceneInfo = await evaluate(`(() => {
      const clean = (el) => (el?.textContent || '').replace(/\\s+/g, ' ').trim();
      const rows = [...document.querySelectorAll('.overlay-option-grid .param-toggle')].map((row) => {
        const title = row.querySelector('.param-toggle-copy b');
        const hint = row.querySelector('.param-toggle-copy small');
        const tr = title.getBoundingClientRect();
        const hr = hint.getBoundingClientRect();
        return {
          title: clean(title),
          hint: clean(hint),
          titleFont: parseFloat(getComputedStyle(title).fontSize),
          hintFont: parseFloat(getComputedStyle(hint).fontSize),
          titleRight: tr.right,
          hintLeft: hr.left,
          centerDelta: Math.abs((tr.top + tr.height / 2) - (hr.top + hr.height / 2)),
          fits: title.scrollWidth <= title.clientWidth + 1 && hint.scrollWidth <= hint.clientWidth + 1
        };
      });
      const layer = document.querySelector('.dnf-ref-layer');
      const art = document.querySelector('.dnf-ref-art');
      const frame = document.querySelector('.gop-frame');
      return {
        rows,
        layer: Boolean(layer),
        layerAriaHidden: layer?.getAttribute("aria-hidden"),
        artLoaded: Boolean(art && art.complete && art.naturalWidth > 0),
        brand: clean(document.querySelector('.dnf-ref-brand')),
        map: clean(document.querySelector('.dnf-ref-map')),
        npc: clean(document.querySelector('.dnf-ref-npc')),
        vitals: clean(document.querySelector('.dnf-ref-vitals')),
        skills: [...document.querySelectorAll('.reference-slot-btn')].map((el) => el.textContent.trim()).join(""),
        referenceTag: clean(document.querySelector('.overlay-reference-tag')),
        layerZ: getComputedStyle(layer).zIndex,
        frameZ: getComputedStyle(frame).zIndex,
        layerTransform: getComputedStyle(layer).transform,
        refRect: (() => { const b = layer.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((n) => Number(n.toFixed(2))); })(),
        artRect: (() => { const b = art.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((n) => Number(n.toFixed(2))); })(),
        frameRect: (() => { const b = frame.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((n) => Number(n.toFixed(2))); })()
      };
    })()`);
    assert(sceneInfo.rows.length === 3 && sceneInfo.rows.map((row) => row.title).join("|") === "游戏内动态按键浮层|常驻小抄|调试按键高亮" && sceneInfo.rows.map((row) => row.hint).join("|") === "显示按键提示|显示键位备忘|高亮当前按键", "V2.7: the three 浮层与辅助 switches must keep their names with the shortened right-side notes; got " + JSON.stringify(sceneInfo.rows));
    assert(sceneInfo.rows.every((row) => row.titleFont >= 12 && row.hintFont >= 11 && row.hintLeft > row.titleRight + 1 && row.centerDelta <= 4 && row.fits), "V2.8: each overlay switch keeps a ≥12px main label and a right-side note at the 11px auxiliary floor on the same line, untruncated; got " + JSON.stringify(sceneInfo.rows));
    assert(sceneInfo.layer && sceneInfo.layerAriaHidden === "true" && sceneInfo.artLoaded && sceneInfo.brand.includes("DNF") && sceneInfo.brand.includes("地下城与勇士") && sceneInfo.brand.includes("游戏画面参照") && sceneInfo.map.includes("赫顿玛尔") && sceneInfo.map.includes("赛丽亚旅馆") && sceneInfo.npc.includes("赛丽亚") && sceneInfo.vitals.includes("HP") && sceneInfo.vitals.includes("MP") && sceneInfo.skills === "ASDFGH" && sceneInfo.referenceTag.includes("S · DNF 画面参照") && sceneInfo.referenceTag.includes("1440×900"), "V2.9: selecting S must restore the loaded DNF-style reference with HUD landmarks, ASDFGH slots and 1440×900 tag; got " + JSON.stringify(sceneInfo));
    assert(Number(sceneInfo.layerZ) < Number(sceneInfo.frameZ) && sceneInfo.layerTransform === "none" && sceneInfo.refRect[2] > 600 && sceneInfo.refRect[3] > 250, "V2.7: the game reference must sit behind the overlay frame and remain an untransformed background plate; got " + JSON.stringify(sceneInfo));
    await setInput("#overlayScale", 100, "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.scene.overlayScale === 100 && getComputedStyle(document.querySelector('.gop-frame')).transform === 'matrix(1, 0, 0, 1, 0, 0)'"));
    const scaled = await evaluate(`(() => {
      const layer = document.querySelector('.dnf-ref-layer');
      const art = document.querySelector('.dnf-ref-art');
      const frame = document.querySelector('.gop-frame');
      const rect = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((n) => Number(n.toFixed(2))); };
      return { refRect: rect(layer), artRect: rect(art), frameRect: rect(frame) };
    })()`);
    const plateStable = (beforeRect, afterRect) => Math.abs(afterRect[0] - beforeRect[0]) <= 0.2 && Math.abs(afterRect[1] - beforeRect[1]) <= 2 && Math.abs(afterRect[2] - beforeRect[2]) <= 0.2 && Math.abs(afterRect[3] - beforeRect[3]) <= 0.2;
    assert(plateStable(sceneInfo.refRect, scaled.refRect) && plateStable(sceneInfo.artRect, scaled.artRect) && scaled.frameRect[2] > sceneInfo.frameRect[2] + 20 && scaled.frameRect[3] > sceneInfo.frameRect[3] + 20, "V2.7: changing 浮层大小 must scale the overlay frame while the DNF game reference keeps its plate size and position within layout tolerance, so the preview reads as a stable size comparison; got " + JSON.stringify({ before: sceneInfo, after: scaled }));
    await setInput("#overlayScale", 70, "input");
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    return "V2.7/V3.0 regression: rapid-fire sidebar reads 连发设置 · 频率重置; the core-settings dialog has only the top-right × close control (no footer), preserving mode/backup/scheme/guide state; default slot A has no background, selecting S restores the DNF 参照 plate and stable scale reference; overlay labels and third-step punctuation preserved";
  });

  await step("本轮 14：V2.8 文件、Design Token、字号、schema 与交接文档静态校验", async () => {
    const sourceFiles = [];
    const walkFiles = (directory) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (entry.name === ".git") continue;
        const absolute = join(directory, entry.name);
        if (entry.isDirectory()) walkFiles(absolute);
        else if (entry.isFile()) sourceFiles.push(absolute);
      }
    };
    walkFiles(root);
    const relative = (file) => file.slice(root.length + 1).replaceAll("\\", "/");
    const zeroByte = sourceFiles.filter((file) => readFileSync(file).length === 0).map(relative);
    assert(zeroByte.length === 0, "V2.8: the project must contain no zero-byte files after the garbled root marker is removed; found " + JSON.stringify(zeroByte));

    const binaryExtension = /\.(?:png|jpe?g|webp|gif|ico|woff2?|ttf|otf|zip|pdf|mp4)$/i;
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const badUtf8 = [];
    for (const file of sourceFiles.filter((item) => !binaryExtension.test(item))) {
      try {
        decoder.decode(readFileSync(file));
      } catch {
        badUtf8.push(relative(file));
      }
    }
    assert(badUtf8.length === 0, "V2.8: every text deliverable (code, docs, JSON, SVG, logs, LICENSE) must decode as UTF-8; invalid=" + JSON.stringify(badUtf8));

    const dataSource = readFileSync(join(root, "data.js"), "utf8");
    const viewSource = readFileSync(join(root, "views.js"), "utf8");
    const indexSource = readFileSync(join(root, "index.html"), "utf8");
    const cssSource = readFileSync(join(root, "styles.css"), "utf8");
    const cssBody = cssSource.slice(cssSource.indexOf("* {"));
    assert(!/CREDITS|hitVibration|creditBadge|乃菏/.test(dataSource) && !/creditBadge|credit-badge|D\.CREDITS/.test(viewSource) && !/credit-badge/.test(cssSource), "V2.8: single-function creator-credit data, markup, helper and dead CSS must all be gone");
    assert(indexSource.includes("<span>YUKITO</span>"), "V2.8: the bottom-left YUKITO overall design brand must remain after removing only the single-function creator credits");
    assert(!cssSource.includes("core-action-btn.is-primary"), "V2.8: the misleading gold primary-button style for the mode-switch actions must be removed");

    const requiredTokens = [
      "--color-bg", "--color-bg-deep", "--color-canvas", "--color-surface-1", "--color-surface-2", "--color-surface-3",
      "--color-border", "--color-border-soft", "--color-border-strong", "--color-border-gold",
      "--color-gold", "--color-gold-light", "--color-gold-bright", "--color-gold-deep",
      "--color-text", "--color-text-strong", "--color-text-muted", "--color-text-dim", "--color-text-disabled",
      "--color-disabled-bg", "--color-disabled-border",
      "--color-alpha-025", "--color-alpha-035", "--color-alpha-055", "--color-alpha-065", "--color-alpha-080", "--color-alpha-120"
    ];
    const rootBlock = cssSource.slice(cssSource.indexOf(":root {"), cssSource.indexOf("* {"));
    const missingTokens = requiredTokens.filter((token) => !rootBlock.includes(token + ":"));
    assert(missingTokens.length === 0, "V2.8: background, panel, border, gold, body, muted, disabled and high-frequency neutral-alpha tokens must be defined in :root; missing=" + JSON.stringify(missingTokens));
    const usedColorTokens = [...cssBody.matchAll(/var\((--color-[a-z0-9-]+)\)/g)].map((match) => match[1]);
    const undefinedColorTokens = [...new Set(usedColorTokens.filter((token) => !rootBlock.includes(token + ":")))];
    assert(undefinedColorTokens.length === 0, "V2.8: every var(--color-*) in component rules must be defined in :root; undefined=" + JSON.stringify(undefinedColorTokens));
    const frequentWhites = [
      "rgba(255, 255, 255, 0.025)", "rgba(255, 255, 255, 0.03)", "rgba(255, 255, 255, 0.035)",
      "rgba(255, 255, 255, 0.04)", "rgba(255, 255, 255, 0.045)", "rgba(255, 255, 255, 0.05)",
      "rgba(255, 255, 255, 0.055)", "rgba(255, 255, 255, 0.065)", "rgba(255, 255, 255, 0.07)",
      "rgba(255, 255, 255, 0.08)", "rgba(255, 255, 255, 0.12)"
    ];
    const rawFrequentWhites = frequentWhites.filter((raw) => cssBody.includes(raw));
    assert(rawFrequentWhites.length === 0, "V2.8: the 160 high-frequency translucent white values must resolve through neutral alpha tokens instead of remaining literal in component rules; raw=" + JSON.stringify(rawFrequentWhites));
    for (const token of ["--color-disabled-bg", "--color-disabled-border", "--color-text-disabled", "--color-border-gold", "--color-alpha-035"]) {
      assert(cssBody.includes(`var(${token})`), "V2.8: " + token + " must be consumed by component rules, including the disabled/locked contrast treatment");
    }

    const fontSizes = [...cssSource.matchAll(/font-size\s*:\s*([0-9.]+)px/g)].map((match) => Number(match[1]));
    assert(fontSizes.length > 400 && Math.min(...fontSizes) >= 11, "V2.8: every literal font-size declaration must be at least 11px after raising all sub-11px values; min=" + Math.min(...fontSizes) + " / declarations=" + fontSizes.length);
    assert(/\.modal-body\s*\{[^}]*font-size:\s*12px/s.test(cssSource) && /\.core-action-btn\s*\{[^}]*font-size:\s*12px/s.test(cssSource) && /\.core-switch-help\s*\{[^}]*font-size:\s*12px/s.test(cssSource), "V2.8: modal body / help copy and the core action controls must meet the 12px body floor rather than only the 11px auxiliary floor");

    const schemaPath = join(root, "schema.json");
    const schemaSource = readFileSync(schemaPath, "utf8");
    const schema = JSON.parse(schemaSource);
    const schemaDefs = schema.$defs || {};
    const requiredDefs = [
      "referenceBackgroundSlot", "actionId", "controllerKeyId", "wheelFunctionId", "strengthId", "layerId", "layerMapping", "schemeLayers",
      "wheelTriggers", "wheelSlots", "wheelSlotsByTrigger", "stickSettings", "wheelConfig", "sceneConfig", "hotkey",
      "rapidFireConfig", "schemeSnapshot", "controllerBackupCodeString", "keyboardBackupCodeString",
      "controllerBackupCode", "keyboardBackupCode", "backupCodePair", "errorState", "controllerDisconnectedError",
      "importFailureError", "hotkeyConflictError", "schemeNameTooLongError", "errorCatalog"
    ];
    const missingDefs = requiredDefs.filter((name) => !schemaDefs[name]);
    assert(missingDefs.length === 0, "V2.8: schema.json must expose scheme/engine/layers/wheel/scene/vibration/rapidFire, C/K structures and all four error kinds; missing=" + JSON.stringify(missingDefs));
    assert(schema.$schema === "https://json-schema.org/draft/2020-12/schema" && schema.$id === "urn:dnf-controller-prototype:schema:3.4.0" && schema["x-contract-version"] === "3.4.0", "V3.0: schema identity must be the 3.4.0 Draft 2020-12 contract; got " + JSON.stringify({ draft: schema.$schema, id: schema.$id, version: schema["x-contract-version"] }));
    assert(schemaDefs.referenceBackgroundSlot.enum.join(",") === "A,S,D,F,G,H" && !schemaDefs.schemeSnapshot.properties.referenceBackgroundSlot, "V2.9: referenceBackgroundSlot must enumerate the six ASDFGH preview slots and stay outside schemeSnapshot; got " + JSON.stringify(schemaDefs.referenceBackgroundSlot));
    const snapshotRequired = schemaDefs.schemeSnapshot.required;
    assert(["engine", "layers", "wheel", "scene", "vibration", "rapidFire"].every((field) => snapshotRequired.includes(field)), "V2.8: schemeSnapshot must require engine, layers, wheel, scene, vibration and rapidFire; got " + JSON.stringify(snapshotRequired));
    const schemaRefs = [...schemaSource.matchAll(/"\$ref":\s*"#\/\$defs\/([^"]+)"/g)].map((match) => match[1]);
    const unresolvedRefs = [...new Set(schemaRefs.filter((name) => !schemaDefs[name]))];
    assert(unresolvedRefs.length === 0, "V2.8: every local $ref in schema.json must resolve; unresolved=" + JSON.stringify(unresolvedRefs));
    assert(schemaDefs.actionId.enum.length === 88 && schemaDefs.controllerKeyId.enum.length === 17 && schemaDefs.wheelFunctionId.enum.length === 47 && schemaDefs.layerId.enum.length === 8, "V2.8: schema enums must stay aligned to 88 action IDs, 17 controller keys, 47 wheel functions and 8 layers; got " + JSON.stringify({ actions: schemaDefs.actionId.enum.length, keys: schemaDefs.controllerKeyId.enum.length, wheel: schemaDefs.wheelFunctionId.enum.length, layers: schemaDefs.layerId.enum.length }));
    const controllerPattern = new RegExp(schemaDefs.controllerBackupCodeString.pattern);
    const keyboardPattern = new RegExp(schemaDefs.keyboardBackupCodeString.pattern);
    assert(controllerPattern.test("Cabc123") && !controllerPattern.test("Kabc123") && keyboardPattern.test("Kabc123") && !keyboardPattern.test("Cabc123") && !controllerPattern.test("abc123"), "V2.8: schema C / K code formats must enforce their prefix and reject unprefixed or cross-type input");
    assert(schemaDefs.controllerBackupCodeString.maxLength === 200 && schemaDefs.keyboardBackupCodeString.maxLength === 200 && schemaDefs.stickSettings.properties.click.minimum === 20 && schemaDefs.stickSettings.properties.click.maximum === 200, "V2.8: backup code 200-character caps and stick-click 20–200 range must be present in the schema");
    const errorCatalog = JSON.stringify([
      schemaDefs.errorCatalog, schemaDefs.controllerDisconnectedError, schemaDefs.importFailureError,
      schemaDefs.hotkeyConflictError, schemaDefs.schemeNameTooLongError
    ]);
    assert(["controllerDisconnectedError", "importFailureError", "hotkeyConflictError", "schemeNameTooLongError", "controller-disconnected", "import-failed", "hotkey-conflict", "scheme-name-too-long"].every((marker) => errorCatalog.includes(marker)), "V2.8: errorCatalog and its four error definitions must cover controller disconnection, import failure, hotkey conflict and scheme-name overflow");

    const aliasBlock = viewSource.match(/const CALLOUT_ACTION_ABBREVIATIONS = \{([\s\S]*?)\n  \};/);
    assert(Boolean(aliasBlock), "V2.8: the callout abbreviation table must exist");
    const aliasPairs = [...aliasBlock[1].matchAll(/"([^"]+)"\s*:\s*"([^"]+)"/g)].map((match) => [match[1], match[2]]);
    const aliasMap = Object.fromEntries(aliasPairs);
    const actionNames = await evaluate("Object.values(window.DNF_DATA.ACTION_LIBRARY).map((action) => action.name)");
    const unaliasedLongNames = actionNames.filter((name) => name.length > 4 && !aliasMap[name]);
    const overlongAliases = aliasPairs.filter(([, shortName]) => shortName.length > 4).map(([name]) => name);
    assert(aliasPairs.length > 20 && unaliasedLongNames.length === 0 && overlongAliases.length === 0, "V2.8: every action name longer than four characters needs a callout alias of at most four characters; unaliased=" + JSON.stringify(unaliasedLongNames) + " / overlong=" + JSON.stringify(overlongAliases));

    const handoff = readFileSync(join(root, "HANDOFF-SPEC.md"), "utf8");
    const exactWarning = "交接提醒：本包仅作 UI/交互/字段参考，不建议直接搬运 CSS/JS 单体源码。";
    assert(handoff.includes(exactWarning), "V2.8: HANDOFF-SPEC.md must start with the exact CSS/JS standalone-source warning");
    assert(handoff.includes("双击按住 L1 松开隐藏") && handoff.includes("摇杆选择后松开摇杆运行") && handoff.includes("松开 L1") && handoff.includes("松开右摇杆") && handoff.includes("L1 松开") && handoff.includes("以 L1 松开为优先"), "V2.8: the handoff must spell out the wheel centre/top copy, the different release-L1 and release-right-stick actions, and L1 release priority");
    assert(handoff.includes("待评审占位项") && handoff.includes("一键拾取全图") && handoff.includes("一键卖白装") && handoff.includes("一键分解白装") && handoff.includes("智能过下一图") && handoff.includes("一键领取邮件") && handoff.includes("一键修理装备"), "V2.8: all inner-helper automation features must be documented as pending-review placeholders, not formal requirements");
    assert(handoff.includes("--color-disabled-bg") && handoff.includes("--color-text-muted") && handoff.includes("Design Token") && handoff.includes("schema.json") && handoff.includes("controllerBackupCodeString") && handoff.includes("keyboardBackupCodeString"), "V2.8: handoff must document the token table and machine-readable schema entry points");

    return `V2.8 static contracts: ${sourceFiles.length} files, 0 zero-byte, 0 invalid UTF-8; ${requiredTokens.length} required tokens; ${fontSizes.length} font declarations all ≥11px, body controls 12px; schema ${Object.keys(schemaDefs).length} defs / ${schemaRefs.length} refs resolved; ${aliasPairs.length} short callouts; compliance and state-machine docs present`;
  });

  await step("本轮 15：V2.8 界面回归（完整顶栏 / 注释别名 / 搜索 / 连发刻度 / 弹窗层级 / 对比度）", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate("localStorage.clear(); sessionStorage.clear();");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(280);
    const topbarAt = async () => evaluate(`(() => {
      const label = document.querySelector('#coreSettingsState');
      const page = document.querySelector('.page');
      return {
        label: label?.textContent.trim() || '',
        clientWidth: label?.clientWidth || 0,
        scrollWidth: label?.scrollWidth || 0,
        buttonText: document.querySelector('#coreSettingsBtn')?.innerText.replace(/\\s+/g, ' ').trim() || '',
        bodyOverflow: document.documentElement.scrollWidth > window.innerWidth,
        pageOverflow: page ? page.scrollHeight - page.clientHeight : 0,
        navClipped: [...document.querySelectorAll('.nav-copy small')].filter((el) => el.scrollWidth > el.clientWidth + 1).length,
        brand: document.querySelector('.brand-copy b, .brand-name')?.textContent.trim() || document.querySelector('.brand')?.innerText.replace(/\\s+/g, ' ').trim() || '',
        brandSub: document.querySelector('.brand-sub')?.textContent.trim() || ''
      };
    })()`);
    let layout = await topbarAt();
    assert(layout.label === "账号按键 · 键鼠按键" && layout.clientWidth >= layout.scrollWidth && layout.buttonText.includes("账号按键 · 键鼠按键") && !layout.bodyOverflow && layout.pageOverflow === 0 && layout.navClipped === 0, "V2.8: at 1440×900 the topbar must show the full 账号按键 · 键鼠按键 without ellipsis or page overflow, and no sidebar label may clip; got " + JSON.stringify(layout));
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await sleep(160);
    layout = await topbarAt();
    assert(layout.label === "账号按键 · 键鼠按键" && layout.clientWidth >= layout.scrollWidth && !layout.bodyOverflow && layout.navClipped === 0, "V2.8: the default topbar label must also stay complete at 1600×1000; got " + JSON.stringify(layout));
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(160);

    const callouts = await evaluate(`(() => [...document.querySelectorAll('.mapping-callout')].map((el) => {
      const action = el.querySelector('.callout-action');
      return { key: el.dataset.calloutKey, label: action?.textContent.trim() || '', fit: Boolean(action && action.scrollWidth <= action.clientWidth + 1), title: el.getAttribute('title') || '' };
    }))()`);
    const callout = Object.fromEntries(callouts.map((item) => [item.key, item]));
    assert(callouts.length === 8 && callouts.every((item) => item.fit) && callout.options?.label === "关闭菜单" && callout.create?.label === "城镇地图" && callout.north?.label === "穿脱菜单" && callout.r3?.label === "点击确认", "V2.8: all default controller callout labels must use short aliases and render without ellipsis, including the wide Options chip; got " + JSON.stringify(callouts));
    assert(callout.options?.title.includes("关闭系统菜单/所有已开启窗口") && callout.create?.title.includes("城镇地图/地下城地图") && callout.north?.title.includes("穿脱/菜单") && callout.r3?.title.includes("点击/确认"), "V2.8: the full original action name must remain available in each callout tooltip while the fixed-width label is abbreviated; got " + JSON.stringify(callouts.map((item) => ({ key: item.key, title: item.title }))));

    const pinyinInfo = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        name: window.DNF_DATA.ACTION_LIBRARY.zSkill.name,
        collection: window.DNF_DATA.ACTION_COLLECTIONS.skills.name,
        index: window.DNF_ACTION_PINYIN.zSkill,
        collectionAria: document.querySelector('[data-action-collection="skills"]')?.getAttribute('aria-label') || '',
        dirty: p.state.dirty
      };
    })()`);
    assert(pinyinInfo.name === "基础技能" && pinyinInfo.collection === "技能集合" && pinyinInfo.index.name === "基础技能" && pinyinInfo.index.full === "jichujineng" && pinyinInfo.index.initials === "jcjn" && pinyinInfo.collectionAria.includes("技能集合") && !pinyinInfo.collectionAria.includes("集合集合") && pinyinInfo.dirty === false, "V2.8: the Z single-key action 基础技能 and the collection 技能集合 must be distinct while pinyin full/initials and collection aria labels stay correct; got " + JSON.stringify(pinyinInfo));
    for (const [query, detail] of [["jichu", "全拼 jichu"], ["JCJN", "首字母 JCJN"], ["基础技能", "中文全名"]]) {
      await setInput("#actionSearch", query, "input");
      await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.actionSearch === ${JSON.stringify(query)} && document.querySelectorAll('[data-action-tile]').length === 1 && document.querySelector('[data-action-tile]')?.dataset.actionTile === 'zSkill'`));
      const search = await evaluate("({ text: document.querySelector('.action-name')?.textContent.trim() || '', ids: [...document.querySelectorAll('[data-action-tile]')].map((el) => el.dataset.actionTile), dirty: window.__DNF_PROTOTYPE__.state.dirty })");
      assert(search.text === "基础技能" && search.ids.join(",") === "zSkill" && search.dirty === false, "V2.8: action search via " + detail + " must find only 基础技能 (zSkill) and must not mark the scheme dirty; got " + JSON.stringify(search));
    }
    await setInput("#actionSearch", "", "input");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.actionSearch === ''"));

    await click('[data-page="rapidfire"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'rapidfire'"));
    const rapid = await evaluate(`(() => ({
      ticks: [...document.querySelectorAll('.rapidfire-range-scale span')].map((el) => el.textContent.trim()),
      presets: [...document.querySelectorAll('[data-op="rapidfire-set-frequency"]')].map((el) => Number(el.dataset.frequency)).sort((a, b) => a - b),
      meter: Boolean(document.querySelector('#rapidFireFrequencyMeter, .rapidfire-meter')),
      range: [document.querySelector('#rapidFireFrequencyRange')?.min, document.querySelector('#rapidFireFrequencyRange')?.max],
      pageOverflow: document.querySelector('.page').scrollHeight - document.querySelector('.page').clientHeight
    }))()`);
    assert(rapid.ticks.join(",") === "5 Hz,10 Hz,15 Hz,20 Hz,25 Hz,30 Hz" && rapid.presets.join(",") === "5,10,15,20,25,30" && !rapid.meter && rapid.range.join(",") === "5,30" && rapid.pageOverflow === 0, "V2.8: the rapid-fire slider must expose the six real presets as tick labels, remove the duplicate thin meter, stay 5–30 Hz and fit the page; got " + JSON.stringify(rapid));
    await click('[data-op="rapidfire-set-frequency"][data-frequency="20"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz === 20 && document.querySelector('#rapidFireFrequencyRange')?.value === '20'"));
    await setInput("#rapidFireFrequencyInput", "18", "change");
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.rapidFire.frequencyHz === 18 && document.querySelector('#rapidFireFrequencyRange')?.value === '18'"));
    const custom = await evaluate("({ ticks: [...document.querySelectorAll('.rapidfire-range-scale span')].map((el) => el.textContent.trim()).join('|'), meter: Boolean(document.querySelector('.rapidfire-meter, #rapidFireFrequencyMeter')), value: document.querySelector('#rapidFireFrequencyInput')?.value, range: document.querySelector('#rapidFireFrequencyRange')?.value })");
    assert(custom.value === "18" && custom.range === "18" && custom.ticks === "5 Hz|10 Hz|15 Hz|20 Hz|25 Hz|30 Hz" && !custom.meter, "V2.8: 18 Hz remains available as a custom frequency while the fixed scale continues to show the six presets and no second progress bar; got " + JSON.stringify(custom));

    await click("#coreSettingsBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root')?.classList.contains('is-open') && Boolean(document.querySelector('.core-mode-status'))"));
    const core = await evaluate(`(() => {
      const buttons = [...document.querySelectorAll('.core-action-btn')].map((button) => {
        const style = getComputedStyle(button);
        return { text: button.innerText.trim(), className: button.className, disabled: button.disabled, color: style.color, backgroundImage: style.backgroundImage, backgroundColor: style.backgroundColor };
      });
      const enabled = buttons.filter((button) => !button.disabled);
      return {
        currentLabel: document.querySelector('.core-mode-status small')?.textContent.trim() || '',
        currentBadge: document.querySelector('.core-mode-current')?.textContent.trim() || '',
        currentMode: document.querySelector('.core-mode b')?.textContent.trim() || '',
        primary: document.querySelectorAll('.core-action-btn.is-primary').length,
        buttons,
        enabledNeutral: enabled.length >= 3 && enabled.every((button) => button.className === "core-action-btn" && button.backgroundImage === "none" && button.backgroundColor === "rgba(255, 255, 255, 0.035)" && button.color === enabled[0].color),
        switchText: document.querySelector('[data-op="core-switch-keyboard"]')?.innerText.trim() || '',
        helpFont: parseFloat(getComputedStyle(document.querySelector('.core-switch-help')).fontSize),
        modalBodyClient: document.querySelector('.modal-body')?.clientHeight || 0,
        modalBodyScroll: document.querySelector('.modal-body')?.scrollHeight || 0
      };
    })()`);
    assert(core.currentLabel === "当前模式" && core.currentBadge === "当前使用" && core.currentMode.includes("按键配置") && core.primary === 0 && core.buttons.length === 5 && core.enabledNeutral && core.switchText === "切回键鼠按键配置" && core.helpFont === 12 && core.modalBodyScroll <= core.modalBodyClient + 1, "V2.8: the core dialog must separate the current-mode badge from neutral available actions; no mode-switch action may look like a gold primary button, and the enlarged help copy must fit; got " + JSON.stringify(core));
    assert(core.buttons.find((button) => button.text === "切回键鼠按键配置")?.backgroundImage === "none", "V2.8: 切回键鼠按键配置 must not carry a gold gradient or other primary fill; got " + JSON.stringify(core.buttons));
    await click(".modal-close");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));

    await click('[data-page="vibration"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'vibration'"));
    const locked = await evaluate(`(() => {
      const body = document.querySelector('.advanced-mode-body.is-locked');
      const button = body?.querySelector('.btn:disabled');
      const select = body?.querySelector('select:disabled');
      return {
        opacity: body ? Number(getComputedStyle(body).opacity) : 0,
        filter: body ? getComputedStyle(body).filter : '',
        button: button ? { color: getComputedStyle(button).color, background: getComputedStyle(button).backgroundColor, border: getComputedStyle(button).borderColor, opacity: Number(getComputedStyle(button).opacity) } : null,
        select: select ? { color: getComputedStyle(select).color, opacity: Number(getComputedStyle(select).opacity) } : null,
        credits: document.querySelectorAll('.credit-badge').length,
        clickValue: document.querySelector('input[data-param="click"]')?.value || '',
        pageOverflow: document.querySelector('.page').scrollHeight - document.querySelector('.page').clientHeight
      };
    })()`);
    assert(locked.opacity <= 0.68 && locked.opacity >= 0.58 && locked.filter === "grayscale(0.55) saturate(0.32) brightness(0.86)" && locked.button && locked.button.opacity >= 0.9 && locked.button.background === "rgba(255, 255, 255, 0.035)" && locked.button.color === "rgb(176, 161, 140)" && locked.select && locked.select.opacity >= 0.9 && locked.select.color === "rgb(169, 155, 135)", "V2.9: the locked advanced-settings body must read as a clearly dim, desaturated veil while its disabled controls keep the existing readable tokens; got " + JSON.stringify(locked));
    assert(locked.credits === 0 && locked.clickValue === "80" && locked.pageOverflow === 0, "V2.8: no creator credit may remain on the vibration page, 点按时长 must default to 80ms, and the page must fit; got " + JSON.stringify(locked));

    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene' && Boolean(document.querySelector('.gop-col.left .gop-row'))"));
    const contrast = await evaluate(`(() => {
      const row = document.querySelector('.gop-col.left .gop-row');
      const key = row?.querySelector('.gop-key');
      const eq = row?.querySelector('.gop-eq');
      const empty = document.querySelector('.gop-col.left .gop-row.is-empty');
      const emptyAction = empty?.querySelector('.gop-action');
      return {
        rowColor: row ? getComputedStyle(row).color : '',
        rowBackground: row ? getComputedStyle(row).backgroundColor : '',
        keyColor: key ? getComputedStyle(key).color : '',
        eqColor: eq ? getComputedStyle(eq).color : '',
        emptyOpacity: empty ? Number(getComputedStyle(empty).opacity) : 0,
        emptyColor: emptyAction ? getComputedStyle(emptyAction).color : '',
        credits: document.querySelectorAll('.credit-badge').length,
        pageOverflow: document.querySelector('.page').scrollHeight - document.querySelector('.page').clientHeight
      };
    })()`);
    assert(contrast.rowColor === "rgb(251, 241, 227)" && contrast.rowBackground === "rgba(4, 10, 16, 0.76)" && contrast.keyColor === "rgb(240, 205, 152)" && contrast.eqColor === "rgb(152, 174, 196)" && contrast.emptyOpacity === 0.72 && contrast.emptyColor === "rgb(179, 194, 211)" && contrast.credits === 0 && contrast.pageOverflow === 0, "V2.8: the DNF preview's left key column must use brighter text on a darker plate, with empty rows raised from 0.42 to 0.72 opacity; got " + JSON.stringify(contrast));

    return "v3.4.0 + v3.4 Prototype; topbar label fits at 1440/1600; 8 callouts fit with full-name tooltips; 基础技能 / 技能集合 / pinyin search works; six rapid ticks and no meter, custom 18 Hz; core modal neutral actions + current-use badge; click 80ms; DNF left column; stronger locked veil; YUKITO retained with 0 credit badges";
  });

  await step("本轮 16：V2.9 向导收窄与分隔 / ASDFGH 背景槽 / 方案框间距 / 锁定蒙版", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate("localStorage.clear(); sessionStorage.clear();");
    await send("Page.navigate", { url: indexUrl + "&page=scene" });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(300);

    const refConfig = await evaluate(`(() => {
      const config = window.DNF_REFERENCE_BACKGROUNDS;
      return {
        order: config.order.slice(),
        slots: Object.fromEntries(config.order.map((id) => [id, { ...config.slots[id] }]))
      };
    })()`);
    const expectedOrder = ["A", "S", "D", "F", "G", "H"];
    assert(JSON.stringify(refConfig.order) === JSON.stringify(expectedOrder) && refConfig.slots.A.image === "" && refConfig.slots.S.image === "assets/reference/dnf-game-reference.svg" && expectedOrder.slice(2).every((id) => refConfig.slots[id].image === `assets/reference/backgrounds/author-${id.toLowerCase()}.svg`), "V2.9: DNF_REFERENCE_BACKGROUNDS must expose ASDFGH in order, with A empty, S the current DNF reference and D/F/G/H replaceable author images; got " + JSON.stringify(refConfig));

    const reference0 = await evaluate(`(() => {
      const buttons = [...document.querySelectorAll('.reference-slot-btn')];
      const art = document.querySelector('.dnf-ref-art');
      const layer = document.querySelector('.dnf-ref-layer');
      return {
        version: window.__DNF_PROTOTYPE__.version,
        footer: document.querySelector('.sidebar-footer span:last-child')?.textContent.trim() || '',
        slot: window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot,
        dirty: window.__DNF_PROTOTYPE__.state.dirty,
        inSnapshot: Object.prototype.hasOwnProperty.call(window.__DNF_PROTOTYPE__.getSnapshot(), 'referenceBackgroundSlot') || JSON.stringify(window.__DNF_PROTOTYPE__.getSnapshot()).includes('referenceBackgroundSlot'),
        buttons: buttons.map((button) => ({ tag: button.tagName, text: button.textContent.trim(), pressed: button.getAttribute('aria-pressed'), selected: button.classList.contains('is-selected'), title: button.title })),
        nestedInHiddenLayer: Boolean(document.querySelector('[aria-hidden="true"] .reference-slot-btn')),
        pickerRole: document.querySelector('.reference-slot-picker')?.getAttribute('role') || '',
        art: Boolean(art),
        artWidth: art?.naturalWidth || 0,
        layerClass: layer?.className || '',
        huds: document.querySelectorAll('.dnf-ref-layer .dnf-ref-brand, .dnf-ref-layer .dnf-ref-map, .dnf-ref-layer .dnf-ref-vitals, .dnf-ref-layer .dnf-ref-npc').length,
        tag: document.querySelector('#overlayReferenceTag')?.textContent.trim() || '',
        layerAriaHidden: layer?.getAttribute('aria-hidden') || ''
      };
    })()`);
    assert(reference0.version === "3.4.0" && reference0.footer === "v3.4 Prototype", "V3.0: runtime and sidebar footer must report 3.4.0 / v3.4 Prototype; got " + JSON.stringify(reference0));
    assert(reference0.slot === "A" && reference0.dirty === false && !reference0.inSnapshot && reference0.buttons.length === 6 && reference0.buttons.every((button, index) => button.tag === "BUTTON" && button.text === expectedOrder[index] && button.title.includes(expectedOrder[index])) && reference0.buttons[0].selected && reference0.buttons[0].pressed === "true" && reference0.pickerRole === "group" && !reference0.nestedInHiddenLayer, "V2.9: ASDFGH must be six real, accessible, non-decorative slot buttons with A selected by default and not part of the scheme snapshot; got " + JSON.stringify(reference0));
    assert(!reference0.art && reference0.layerClass.includes("is-empty") && reference0.huds === 0 && reference0.tag === "A · 无背景" && reference0.layerAriaHidden === "true", "V2.9: default slot A must show no background art, no DNF HUD and the A · 无背景 tag; got " + JSON.stringify(reference0));

    const measureRef = async (id) => evaluate(`(() => {
      const art = document.querySelector('.dnf-ref-art');
      const layer = document.querySelector('.dnf-ref-layer');
      const selected = [...document.querySelectorAll('.reference-slot-btn.is-selected')].map((button) => button.textContent.trim());
      return {
        slot: window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot,
        dirty: window.__DNF_PROTOTYPE__.state.dirty,
        inSnapshot: JSON.stringify(window.__DNF_PROTOTYPE__.getSnapshot()).includes('referenceBackgroundSlot'),
        src: art?.getAttribute('src') || '',
        loaded: Boolean(art && art.complete && art.naturalWidth > 0),
        layerClass: layer?.className || '',
        huds: document.querySelectorAll('.dnf-ref-layer .dnf-ref-brand, .dnf-ref-layer .dnf-ref-map, .dnf-ref-layer .dnf-ref-vitals, .dnf-ref-layer .dnf-ref-npc').length,
        tag: document.querySelector('#overlayReferenceTag')?.textContent.trim() || '',
        selected,
        pressed: [...document.querySelectorAll('.reference-slot-btn')].filter((button) => button.getAttribute('aria-pressed') === 'true').map((button) => button.textContent.trim())
      };
    })()`);
    for (const id of ["S", "D", "F", "G", "H"]) {
      await click(`.reference-slot-btn[data-reference-slot="${id}"]`);
      await waitFor(async () => evaluate(`window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot === '${id}' && document.querySelector('.dnf-ref-art')?.complete === true && document.querySelector('.dnf-ref-art')?.naturalWidth > 0`));
      const state = await measureRef(id);
      const isS = id === "S";
      assert(state.slot === id && state.dirty === false && !state.inSnapshot && state.src === refConfig.slots[id].image && state.loaded && state.selected.join(",") === id && state.pressed.join(",") === id && state.tag === refConfig.slots[id].previewLabel && state.huds === (isS ? 4 : 0) && (isS ? state.layerClass.includes("has-hud") : !state.layerClass.includes("has-hud")), "V2.9: selecting " + id + " must swap the preview background without marking the scheme dirty, keep it out of the snapshot, update selection/tag and add HUD only for S; got " + JSON.stringify(state));
    }
    await click('.reference-slot-btn[data-reference-slot="S"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot === 'S' && document.querySelector('.dnf-ref-art')?.complete === true && document.querySelector('.dnf-ref-art')?.naturalWidth > 0"));
    const refLayout = await evaluate(`(() => {
      const rect = (selector) => {
        const el = document.querySelector(selector);
        const b = el.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
      };
      const overlap = (a, b) => !(a.right <= b.left + 0.1 || a.left >= b.right - 0.1 || a.bottom <= b.top + 0.1 || a.top >= b.bottom - 0.1);
      const preview = rect('#overlayPreview');
      const picker = rect('.reference-slot-picker');
      const frame = rect('.gop-frame');
      const footer = rect('.gop-footer');
      const tag = rect('.dnf-ref-scale-tag');
      return {
        preview, picker, frame, footer, tag,
        overlapFrame: overlap(picker, frame),
        overlapFooter: overlap(picker, footer),
        overlapTag: overlap(picker, tag),
        insidePreview: picker.left >= preview.left && picker.right <= preview.right && picker.top >= preview.top && picker.bottom <= preview.bottom
      };
    })()`);
    assert(refLayout.insidePreview && !refLayout.overlapFrame && !refLayout.overlapFooter && !refLayout.overlapTag && refLayout.picker.width <= 100 && refLayout.picker.height >= 50 && refLayout.picker.height <= 62 && refLayout.tag.bottom <= refLayout.picker.top - 4, "V2.9: at 1440px the ASDFGH control must use the compact 3×2 layout and stay inside the preview, clear of the overlay frame, footer text and reference caption; got " + JSON.stringify(refLayout));
    await click('.reference-slot-btn[data-reference-slot="A"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot === 'A' && !document.querySelector('.dnf-ref-art')"));
    const backToA = await measureRef("A");
    assert(backToA.slot === "A" && backToA.dirty === false && !backToA.inSnapshot && backToA.src === "" && !backToA.layerClass.includes("has-hud") && backToA.huds === 0 && backToA.tag === "A · 无背景", "V2.9: selecting A must clear the background again without changing scheme state; got " + JSON.stringify(backToA));

    await send("Page.navigate", { url: indexUrl + "&page=scene&reference=F" });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete' && window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot === 'F' && document.querySelector('.dnf-ref-art')?.complete === true && document.querySelector('.dnf-ref-art')?.naturalWidth > 0"));
    const paramReference = await evaluate("({ slot: window.__DNF_PROTOTYPE__.state.referenceBackgroundSlot, src: document.querySelector('.dnf-ref-art')?.getAttribute('src') || '', tag: document.querySelector('#overlayReferenceTag')?.textContent.trim() || '' })");
    assert(paramReference.slot === "F" && paramReference.src === refConfig.slots.F.image && paramReference.tag === refConfig.slots.F.previewLabel, "V2.9: the scene review URL parameter reference=F must select an author slot for deterministic screenshots; got " + JSON.stringify(paramReference));

    await send("Page.navigate", { url: indexUrl + "&page=scene&guide=7" });
    await waitFor(async () => evaluate("document.querySelector('#guideRoot')?.classList.contains('is-open') && document.querySelector('#guideRoot')?.dataset.step === '7'"));
    await sleep(320);
    const guide7 = await evaluate(`(() => {
      const r = (selector) => {
        const el = document.querySelector(selector);
        const b = el.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
      };
      const tip = document.querySelector('.guide-tip');
      const note = tip.querySelector('.guide-tip-close-note');
      const actions = tip.querySelector('.guide-tip-actions');
      const noteBox = r('.guide-tip-close-note');
      const actionBox = r('.guide-tip-actions');
      const tipBox = r('.guide-tip');
      const noteCss = getComputedStyle(note);
      const actionCss = getComputedStyle(actions);
      return {
        tipClass: tip.className,
        title: tip.querySelector(':scope > b')?.textContent.trim() || '',
        bodyFits: (() => { const p = tip.querySelector(':scope > p'); return p.scrollWidth <= p.clientWidth + 1; })(),
        noteText: note.textContent.replace(/\\s+/g, ' ').trim(),
        noteBox, actionBox, tipBox,
        gap: actionBox.left - noteBox.right,
        overlap: !(noteBox.right <= actionBox.left + 0.1 || noteBox.left >= actionBox.right + 0.1 || noteBox.bottom <= actionBox.top + 0.1 || noteBox.top >= actionBox.bottom + 0.1),
        noteFits: note.scrollWidth <= note.clientWidth + 1,
        noteFlexGrow: noteCss.flexGrow,
        borderLeft: actionCss.borderLeftWidth + " " + actionCss.borderLeftStyle,
        paddingLeft: actionCss.paddingLeft,
        actions: [...actions.querySelectorAll('[data-guide-action]')].map((button) => button.textContent.replace(/\\s+/g, ' ').trim())
      };
    })()`);
    assert(guide7.tipClass.includes("is-final") && guide7.title === "保存当前方案" && guide7.bodyFits && guide7.noteFits && guide7.noteText.includes("我已熟悉") && guide7.actions.join(",") === "上一步", "V2.9: the final guide step must keep its title, one-line body and close note with only 上一步 beside it; got " + JSON.stringify(guide7));
    assert(guide7.noteBox.width <= 230 && guide7.noteFlexGrow === "0" && guide7.gap >= 40 && !guide7.overlap && guide7.borderLeft === "1px solid" && guide7.paddingLeft === "16px" && guide7.noteBox.left >= guide7.tipBox.left + 10 && guide7.noteBox.right <= guide7.tipBox.right - 10, "V2.9: the final close-note pill must shrink to content, leave at least 40px before 上一步 and be visually separated by a vertical rule; got " + JSON.stringify(guide7));

    await send("Page.navigate", { url: indexUrl + "&page=scene" });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(300);
    const measureScheme = async () => evaluate(`(() => {
      const select = document.querySelector('#schemeSelect');
      const field = document.querySelector('.field-scheme');
      const row = document.querySelector('.scheme-select-row');
      const manage = document.querySelector('#schemeManageBtn');
      return {
        fieldWidth: parseFloat(getComputedStyle(field).width),
        gap: parseFloat(getComputedStyle(row).columnGap || getComputedStyle(row).gap),
        selectWidth: select.getBoundingClientRect().width,
        buttonGap: manage.getBoundingClientRect().left - select.getBoundingClientRect().right,
        selectedText: select.options[select.selectedIndex]?.textContent.trim() || '',
        selectScroll: select.scrollWidth,
        selectClient: select.clientWidth,
        topbarOverflow: document.querySelector('.topbar').scrollWidth - document.querySelector('.topbar').clientWidth,
        docOverflow: document.documentElement.scrollWidth - innerWidth
      };
    })()`);
    const scheme1440 = await measureScheme();
    assert(scheme1440.fieldWidth === 180 && scheme1440.gap === 16 && scheme1440.selectWidth >= 108 && scheme1440.selectWidth <= 120 && scheme1440.buttonGap === 16 && scheme1440.selectedText === "默认方案键位" && scheme1440.selectScroll <= scheme1440.selectClient + 1 && scheme1440.topbarOverflow <= 0 && scheme1440.docOverflow <= 0, "V2.9: at 1440px the current-scheme field must shrink to 180px and open a 16px gap before the settings button without clipping the default name or overflowing the topbar; got " + JSON.stringify(scheme1440));
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await sleep(160);
    const scheme1600 = await measureScheme();
    assert(scheme1600.fieldWidth === 192 && scheme1600.gap === 16 && scheme1600.selectWidth >= 120 && scheme1600.selectWidth <= 132 && scheme1600.buttonGap === 16 && scheme1600.selectedText === "默认方案键位" && scheme1600.topbarOverflow <= 0 && scheme1600.docOverflow <= 0, "V2.9: at 1600px the current-scheme field must be 192px with the same 16px gap, readable default name and no topbar overflow; got " + JSON.stringify(scheme1600));
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    await send("Page.navigate", { url: indexUrl + "&page=vibration" });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete' && Boolean(document.querySelector('.advanced-mode-body.is-locked'))"));
    await sleep(280);
    const veil = await evaluate(`(() => {
      const card = document.querySelector('.advanced-mode-card');
      const body = card.querySelector('.advanced-mode-body.is-locked');
      const head = card.querySelector('.card-head');
      const title = head.querySelector('.head-copy h2');
      const modeSwitch = card.querySelector('[data-op="toggle-advanced-mode"]');
      const firstTitle = card.querySelector('.scene-advanced-controls-v15 .param-toggle-copy b');
      const firstButton = card.querySelector('.scene-advanced-controls-v15 .switch');
      const bodyStyle = getComputedStyle(body);
      const headStyle = getComputedStyle(head);
      const titleStyle = getComputedStyle(title);
      const switchStyle = getComputedStyle(modeSwitch);
      return {
        cardClass: card.className,
        bodyOpacity: Number(bodyStyle.opacity),
        bodyFilter: bodyStyle.filter,
        headOpacity: Number(headStyle.opacity),
        headFilter: headStyle.filter,
        headInsideBody: body.contains(head),
        cardHeadOutsideBody: !body.contains(head),
        title: title.textContent.trim(),
        titleColor: titleStyle.color,
        titleOpacity: Number(titleStyle.opacity),
        switchVisible: modeSwitch.getBoundingClientRect().width > 0 && modeSwitch.getBoundingClientRect().height > 0,
        switchOpacity: Number(switchStyle.opacity),
        switchDisabled: modeSwitch.disabled,
        switchChecked: modeSwitch.getAttribute('aria-checked'),
        bodyAriaDisabled: body.getAttribute('aria-disabled'),
        controlsDisabled: [...body.querySelectorAll('select, button')].every((control) => control.disabled),
        firstTitle: firstTitle?.textContent.trim() || '',
        firstRowPresent: Boolean(firstTitle && firstButton),
        pageOverflow: document.querySelector('.page').scrollHeight - document.querySelector('.page').clientHeight
      };
    })()`);
    assert(veil.bodyOpacity <= 0.68 && veil.bodyOpacity >= 0.58 && veil.bodyFilter === "grayscale(0.55) saturate(0.32) brightness(0.86)" && veil.bodyAriaDisabled === "true" && veil.controlsDisabled && veil.firstRowPresent && veil.firstTitle.includes("切换"), "V2.9: locked advanced mode must read as a strong grey veil (0.64 opacity, grayscale 0.55, saturation 0.32) over the body while controls remain disabled; got " + JSON.stringify(veil));
    assert(veil.cardClass.includes("is-locked") && veil.cardHeadOutsideBody && veil.headOpacity === 1 && veil.headFilter === "none" && veil.title === "高级设置" && veil.titleOpacity === 1 && veil.switchVisible && veil.switchOpacity === 1 && veil.switchDisabled === false && veil.switchChecked === "false" && veil.pageOverflow === 0, "V2.9: the 高级设置 title and 高级模式 switch must stay outside the veil at full brightness and remain operable for unlocking; got " + JSON.stringify(veil));

    return "V2.9: final guide note is content-width with 78px gap and a vertical rule; ASDFGH slots switch A(no background)/S(DNF)/D-F-G-H(author images) without dirty/snapshot changes; scheme field 180/192px with 16px gap at 1440/1600 and no clipping; locked advanced body is now a clear grey veil while title and unlock switch remain bright";
  });

  await step("本轮 16：V3.0 核心弹窗仅右上角 × 关闭 / 紧凑化不缩字号 / 原型专用提示清单", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate("localStorage.clear(); sessionStorage.clear();");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);

    await click("#coreSettingsBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '').includes('账号游戏系统按键一键切换')"));
    await sleep(120);
    const v3Modal = await evaluate(`(() => {
      const root = document.querySelector('#modalRoot');
      const card = root.querySelector('.modal-card');
      const h2 = root.querySelector('#modalTitle');
      const action = root.querySelector('.core-action-btn');
      const help = root.querySelector('.core-switch-help');
      const callout = root.querySelector('.core-switch .modal-callout.is-soft');
      const footer = document.querySelector('.sidebar-footer [data-ui-only="prototype-version"]');
      const cardStyle = getComputedStyle(card);
      return {
        footerCount: root.querySelectorAll('.modal-footer').length,
        closeCount: root.querySelectorAll('[data-op="close-modal"]').length,
        closeClass: root.querySelector('[data-op="close-modal"]')?.className || '',
        closeOp: root.querySelector('[data-op="close-modal"]')?.dataset.op || '',
        focusOnClose: document.activeElement === root.querySelector('.modal-close'),
        width: Math.round(card.getBoundingClientRect().width),
        height: Number(card.getBoundingClientRect().height.toFixed(3)),
        paddingBottom: cardStyle.paddingBottom,
        bodyMarginTop: getComputedStyle(root.querySelector('.modal-body')).marginTop,
        h2Font: h2 ? getComputedStyle(h2).fontSize : '',
        actionFont: action ? getComputedStyle(action).fontSize : '',
        helpFont: help ? getComputedStyle(help).fontSize : '',
        calloutFont: callout ? getComputedStyle(callout).fontSize : '',
        calloutMarker: callout ? callout.getAttribute('data-ui-only') : '',
        footerVersion: footer?.textContent.trim() || '',
        footerMarker: footer?.getAttribute('data-ui-only') || '',
        title: h2?.textContent.trim() || ''
      };
    })()`);
    assert(v3Modal.title.includes("账号游戏系统按键一键切换") && v3Modal.footerCount === 0 && v3Modal.closeCount === 1 && v3Modal.closeClass === "modal-close" && v3Modal.closeOp === "close-modal" && v3Modal.focusOnClose, "V3.0: the core-settings dialog must have no modal footer and exactly one close control (the top-right ×), which receives focus; got " + JSON.stringify(v3Modal));
    assert(v3Modal.width >= 610 && v3Modal.width <= 630 && v3Modal.height > 420 && v3Modal.height <= 470 && v3Modal.paddingBottom === "16px" && v3Modal.bodyMarginTop === "8px", "V3.0: the core-settings dialog must stay compact at 1440 (about 620px wide and 446px high, 16px bottom padding, 8px body top margin); got " + JSON.stringify(v3Modal));
    assert(v3Modal.h2Font === "19px" && v3Modal.actionFont === "12px" && v3Modal.helpFont === "12px" && v3Modal.calloutFont === "12px", "V3.0: compacting the core-settings dialog must not shrink its title (19px) or action / help / callout (12px) fonts; got " + JSON.stringify(v3Modal));
    assert(v3Modal.calloutMarker === "prototype" && v3Modal.footerMarker === "prototype-version" && v3Modal.footerVersion === "v3.4 Prototype", "V3.0: the core callout and footer prototype version must carry data-ui-only markers, with footer version v3.4 Prototype; got " + JSON.stringify(v3Modal));

    const coreState = () => evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return JSON.stringify({
        mode: p.state.coreSwitch.mode,
        backup: p.state.coreSwitch.keyboardBackup,
        code: p.state.coreSwitch.keyboardBackupCode,
        updatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt,
        dirty: p.state.dirty,
        activeId: p.state.activeSchemeId,
        schemeCount: p.getCustomSchemes().length,
        guideSeen: p.isGuideSeen()
      });
    })()`);
    const coreBefore = await coreState();
    await evaluate("document.querySelector('.modal-backdrop').click()");
    await sleep(120);
    const afterBackdrop = await evaluate("document.querySelector('.modal-root').classList.contains('is-open')");
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))");
    await sleep(120);
    const afterEscape = await evaluate("document.querySelector('.modal-root').classList.contains('is-open')");
    assert(afterBackdrop && afterEscape, "V3.0: backdrop click and Escape must not close the core-settings dialog (only its top-right × may close it); got " + JSON.stringify({ afterBackdrop, afterEscape }));
    await click(".modal-close");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    const coreAfter = await coreState();
    assert(coreAfter === coreBefore, "V3.0: closing the core-settings dialog with its × must leave mode, backup code/time, scheme, dirty state and guide state identical; got " + JSON.stringify({ before: coreBefore, after: coreAfter }));

    await click('[data-page="rapidfire"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'rapidfire'"));
    const rapidV3 = await evaluate(`(() => {
      const note = document.querySelector('.rapidfire-prototype-note');
      return { marker: note?.getAttribute('data-ui-only') || '', text: note?.textContent.replace(/\\s+/g, ' ').trim() || '' };
    })()`);
    assert(rapidV3.marker === "prototype" && rapidV3.text.includes("原型提示：运行开关与频率仅演示界面状态和方案保存，不会向真实硬件发送连发指令。"), "V3.0: the rapid-fire page prototype note must remain visible in this UI prototype and carry data-ui-only=\"prototype\"; got " + JSON.stringify(rapidV3));

    await click('[data-page="scene"]');
    await waitFor(async () => evaluate("document.querySelector('.page')?.dataset.page === 'scene'"));
    await click('[data-op="set-reference-slot"][data-reference-slot="S"]');
    await waitFor(async () => evaluate("Boolean(document.querySelector('.dnf-ref-scale-tag'))"));
    const sceneV3 = await evaluate(`(() => {
      const tag = document.querySelector('.dnf-ref-scale-tag');
      return { marker: tag?.getAttribute('data-ui-only') || '', text: tag?.textContent.trim() || '' };
    })()`);
    assert(sceneV3.marker === "prototype" && sceneV3.text === "场景示意 · 非实机截图", "V3.0: the scene S reference tag must carry data-ui-only=\"prototype\" and remain visible in this UI prototype; got " + JSON.stringify(sceneV3));

    const appV3 = readFileSync(join(root, "app.js"), "utf8");
    const viewsV3 = readFileSync(join(root, "views.js"), "utf8");
    const indexV3 = readFileSync(join(root, "index.html"), "utf8");
    const handoffV3 = readFileSync(join(root, "HANDOFF-SPEC.md"), "utf8");
    const readmeV3 = readFileSync(join(root, "README.md"), "utf8");
    // The lite prototype intentionally omits the screenshot-review delivery notes.
    const deliveryV3Path = join(root, "DELIVERY-NOTES.md");
    const deliveryV3 = existsSync(deliveryV3Path) ? readFileSync(deliveryV3Path, "utf8") : "";
    const historyV3 = readFileSync(join(root, "VERSION-HISTORY.md"), "utf8");
    const requiredHandoffTerms = [
      "## 14. UI 原型专用提示与正式程序删除清单（V3.0）",
      "正式程序必须删除",
      "界面原型：这里只模拟状态切换并保存本机偏好，不会改写真实账号、系统按键或硬件配置。",
      "原型提示：运行开关与频率仅演示界面状态和方案保存，不会向真实硬件发送连发指令。",
      "（原型模拟）",
      "（原型状态）",
      "场景示意 · 非实机截图",
      "作者背景槽 · 可替换图片",
      "v3.4 Prototype",
      "请启用 JavaScript 以查看可交互的界面原型。",
      "不要误删"
    ];
    const missingHandoffTerms = requiredHandoffTerms.filter((term) => !handoffV3.includes(term));
    assert(missingHandoffTerms.length === 0 && handoffV3.includes("data-ui-only"), "V3.0: HANDOFF-SPEC §14 must list every prototype-only UI phrase and state that the production program must remove it; missing: " + JSON.stringify(missingHandoffTerms));
    assert(appV3.includes("界面原型：这里只模拟状态切换并保存本机偏好，不会改写真实账号、系统按键或硬件配置。") && appV3.includes("（原型模拟）") && appV3.includes("（原型状态）") && viewsV3.includes("rapidfire-prototype-note\" data-ui-only=\"prototype\"") && viewsV3.includes("dnf-ref-scale-tag\" data-ui-only=\"prototype\"") && indexV3.includes("<div class=\"noscript-note\" data-ui-only=\"prototype\">"), "V3.0: prototype-only Toast / callout / rapid-note / scene-tag / noscript copy must remain marked in source for later production removal; got " + JSON.stringify({ appCallout: appV3.includes("界面原型：这里只模拟状态切换"), toastSwitch: appV3.includes("（原型模拟）"), toastRapid: appV3.includes("（原型状态）"), rapidNoteAttr: viewsV3.includes("rapidfire-prototype-note\" data-ui-only=\"prototype\""), sceneTagAttr: viewsV3.includes("dnf-ref-scale-tag\" data-ui-only=\"prototype\""), noscriptAttr: indexV3.includes("<div class=\"noscript-note\" data-ui-only=\"prototype\">") }));
    assert(readmeV3.includes("HANDOFF-SPEC.md §14") && (!deliveryV3 || (deliveryV3.includes("HANDOFF-SPEC.md") && deliveryV3.includes("§14"))) && historyV3.includes("3.4.0") && historyV3.includes("第 14 次"), "V3.2: README and, when present, DELIVERY-NOTES must point to the §14 production-cleanup list; VERSION-HISTORY must record 3.4.0 as the 14th modification; got " + JSON.stringify({ readme: readmeV3.includes("HANDOFF-SPEC.md §14"), delivery: !deliveryV3 || (deliveryV3.includes("HANDOFF-SPEC.md") && deliveryV3.includes("§14")), deliveryPresent: Boolean(deliveryV3), history: historyV3.includes("3.4.0") && historyV3.includes("第 14 次") }));

    return "V3.0: core dialog has exactly one top-right × close (no footer, auto-focused); backdrop and Escape do not close; 620px wide / ~446px high with 16px bottom padding and unchanged 19px title + 12px action/help/callout; all prototype-only UI phrases remain marked and HANDOFF §14 lists their mandatory production removal";
  });

  await step("回归：V3.1 侧栏手柄兼容文字精简与单行（V3.2 更新顺序）", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate("localStorage.clear(); sessionStorage.clear();");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);
    const compat = await evaluate(`(() => {
      const wrap = document.querySelector('.device-backends');
      const spans = [...wrap.querySelectorAll('span')];
      const tops = [...new Set(spans.map((span) => span.getBoundingClientRect().top.toFixed(1)))];
      const style = getComputedStyle(wrap);
      return {
        labels: spans.map((span) => span.textContent.trim()),
        dots: wrap.querySelectorAll('i').length,
        lineCount: tops.length,
        wrapHeight: Number(wrap.getBoundingClientRect().height.toFixed(2)),
        wrapWidth: Number(wrap.getBoundingClientRect().width.toFixed(2)),
        scrollWidth: wrap.scrollWidth,
        clientWidth: wrap.clientWidth,
        flexWrap: style.flexWrap,
        whiteSpace: style.whiteSpace,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        text: wrap.textContent.replace(/\\s+/g, ' ').trim(),
        cardHeight: Number(document.querySelector('.device-status-card').getBoundingClientRect().height.toFixed(2))
      };
    })()`);
    assert(compat.labels.join("|") === "XInput|DualSense|NS Pro" && compat.dots === 2 && !compat.text.includes("Switch Pro"), "V3.1/V3.2: the sidebar compatibility row must read XInput · DualSense · NS Pro with NS Pro last and no Switch Pro; got " + JSON.stringify(compat));
    assert(compat.lineCount === 1 && compat.scrollWidth <= compat.clientWidth + 1 && compat.flexWrap === "nowrap" && compat.whiteSpace === "nowrap" && compat.fontSize === "11px" && compat.fontWeight === "600", "V3.1: the refined sidebar compatibility row must stay on one line without horizontal overflow while keeping the original 11px / 600 typography; got " + JSON.stringify(compat));
    return "V3.1/V3.2: the sidebar compatibility row reads XInput · DualSense · NS Pro on one line at 1440px without overflow; the 11px / 600 typography stays unchanged";
  });

  await step("本轮 18：V3.2 兼容顺序 NS Pro 置末与品牌区仅保留放大的手柄映射标题", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await evaluate("localStorage.clear(); sessionStorage.clear();");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);
    const v32 = await evaluate(`(() => {
      const brand = document.querySelector('.brand');
      const name = brand.querySelector('.brand-name');
      const nameStyle = getComputedStyle(name);
      const brandCopy = brand.querySelector('.brand-copy');
      const wrap = document.querySelector('.device-backends');
      const spans = [...wrap.querySelectorAll('span')];
      const tops = [...new Set(spans.map((span) => span.getBoundingClientRect().top.toFixed(1)))];
      return {
        brandText: brand.textContent.replace(/\\s+/g, ' ').trim(),
        brandName: name.textContent.trim(),
        brandNameFont: nameStyle.fontSize,
        brandNameWeight: nameStyle.fontWeight,
        brandCopyHeight: Number(brandCopy.getBoundingClientRect().height.toFixed(2)),
        brandNameHeight: Number(name.getBoundingClientRect().height.toFixed(2)),
        hasSubtitleNode: Boolean(brand.querySelector('.brand-sub')),
        brandAria: brand.getAttribute('aria-label'),
        brandWidth: Number(brand.getBoundingClientRect().width.toFixed(2)),
        brandClipped: name.scrollWidth > name.clientWidth + 1,
        topbarOverflow: document.documentElement.scrollWidth > window.innerWidth,
        labels: spans.map((span) => span.textContent.trim()),
        dots: wrap.querySelectorAll('i').length,
        lineCount: tops.length,
        scrollWidth: wrap.scrollWidth,
        clientWidth: wrap.clientWidth,
        fontSize: getComputedStyle(wrap).fontSize,
        fontWeight: getComputedStyle(wrap).fontWeight
      };
    })()`);
    assert(v32.brandName === "手柄映射" && !v32.hasSubtitleNode && v32.brandText === "手柄映射" && v32.brandAria === "手柄映射", "V3.2: the topbar brand must show only 手柄映射: remove 图形化配置中心 from the DOM, visible text and aria-label; got " + JSON.stringify(v32));
    assert(v32.brandNameFont === "21px" && v32.brandNameWeight === "700" && v32.brandCopyHeight === v32.brandNameHeight && !v32.brandClipped && !v32.topbarOverflow, "V3.2: the single 手柄映射 title must be enlarged to 21px, fill the former brand-copy height, and neither clip nor overflow the 1600px topbar; got " + JSON.stringify(v32));
    assert(v32.labels.join("|") === "XInput|DualSense|NS Pro" && v32.dots === 2 && v32.lineCount === 1 && v32.scrollWidth <= v32.clientWidth + 1 && v32.fontSize === "11px" && v32.fontWeight === "600", "V3.2: the sidebar compatibility order must be XInput · DualSense · NS Pro, with NS Pro last, still one line and without horizontal overflow; got " + JSON.stringify(v32));
    const indexV32Source = readFileSync(join(root, "index.html"), "utf8");
    assert(!indexV32Source.includes("图形化配置中心") && indexV32Source.includes('<span>XInput</span><i></i><span>DualSense</span><i></i><span>NS Pro</span>'), "V3.2: index.html must no longer contain 图形化配置中心 and must use the new compatibility order; static source check failed");
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(160);

    return "V3.2: topbar brand keeps only 手柄映射 at 21px / 700 with no subtitle node and no clipping at 1600px; sidebar compatibility order is XInput · DualSense · NS Pro (NS Pro last), one line at 11px / 600 with no overflow";
  });

  await step("本轮 19：V3.3 点击月城雪兔打开开源与专栏弹窗", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate("localStorage.clear(); sessionStorage.clear();");
    await send("Page.navigate", { url: indexUrl });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);

    const trigger = await evaluate(`(() => {
      const card = document.querySelector('#profileAboutCard');
      const style = getComputedStyle(card);
      return {
        role: card?.getAttribute('role') || '',
        tabIndex: card?.tabIndex,
        hasPopup: card?.getAttribute('aria-haspopup') || '',
        ariaLabel: card?.getAttribute('aria-label') || '',
        title: card?.getAttribute('title') || '',
        text: card?.textContent.replace(/\\s+/g, ' ').trim() || '',
        cursor: style.cursor,
        isSchemeCard: Boolean(card?.classList.contains('scheme-card'))
      };
    })()`);
    assert(trigger.role === "button" && trigger.tabIndex === 0 && trigger.hasPopup === "dialog" && trigger.ariaLabel === "月城雪兔制作 · 开源与专栏" && trigger.text.includes("月城雪兔") && trigger.cursor === "pointer" && trigger.isSchemeCard, "V3.3: the profile card must be a keyboard-focusable dialog trigger with clear accessible context; got " + JSON.stringify(trigger));

    const aboutState = () => evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return JSON.stringify({
        dirty: p.state.dirty,
        activeId: p.state.activeSchemeId,
        schemeCount: p.getCustomSchemes().length,
        guideSeen: p.isGuideSeen(),
        page: p.state.page,
        mode: p.state.coreSwitch.mode,
        native: p.state.native,
        device: p.state.device
      });
    })()`);
    const beforeOpen = await aboutState();

    await click("#profileAboutCard");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '') === '开源与专栏'"));
    await sleep(120);
    const about = await evaluate(`(() => {
      const root = document.querySelector('#modalRoot');
      const card = root.querySelector('.modal-card');
      const rect = card.getBoundingClientRect();
      const links = [...root.querySelectorAll('.about-link')].map((link) => ({
        href: link.getAttribute('href') || '',
        target: link.getAttribute('target') || '',
        rel: link.getAttribute('rel') || '',
        label: link.getAttribute('aria-label') || '',
        text: link.textContent.replace(/\\s+/g, ' ').trim()
      }));
      return {
        title: root.querySelector('#modalTitle')?.textContent.trim() || '',
        eyebrow: root.querySelector('.modal-eyebrow')?.textContent.trim() || '',
        intro: root.querySelector('.about-creator-lead')?.textContent.trim() || '',
        links,
        credit: root.querySelector('.about-credit b')?.textContent.trim() || '',
        closeCount: root.querySelectorAll('[data-op="close-modal"]').length,
        hasFooter: Boolean(root.querySelector('.modal-footer')),
        activeIsClose: document.activeElement === root.querySelector('.modal-close'),
        width: Math.round(rect.width),
        height: Number(rect.height.toFixed(2)),
        overflowX: card.scrollWidth > card.clientWidth + 1,
        overflowY: card.scrollHeight > card.clientHeight + 1
      };
    })()`);
    const githubLink = about.links[0] || {};
    const bilibiliLink = about.links[1] || {};
    assert(about.title === "开源与专栏" && about.credit === "月城雪兔制作" && about.intro.includes("开源仓库与专栏") && about.closeCount === 1 && !about.hasFooter && about.activeIsClose, "V3.3: the profile dialog must be titled 开源与专栏, show 月城雪兔制作, use a single top-right close control, and focus it on open; got " + JSON.stringify(about));
    assert(about.links.length === 2 && githubLink.href === "https://github.com/yukitomega/DNF_PC_60_Controller_UI" && githubLink.target === "_blank" && githubLink.rel.includes("noopener") && githubLink.rel.includes("noreferrer") && githubLink.text.includes("GitHub 开源仓库") && githubLink.text.includes("github.com/yukitomega/DNF_PC_60_Controller_UI") && bilibiliLink.href === "https://www.bilibili.com/opus/1287286150611861513" && bilibiliLink.target === "_blank" && bilibiliLink.rel.includes("noopener") && bilibiliLink.rel.includes("noreferrer") && bilibiliLink.text.includes("B站专栏") && bilibiliLink.text.includes("bilibili.com/opus/1287286150611861513"), "V3.3: the dialog must expose the GitHub repository and B站专栏 links with exact URLs and new-window protection; got " + JSON.stringify(about.links));
    assert(about.width >= 520 && about.width <= 560 && about.height < 520 && !about.overflowX && !about.overflowY, "V3.3: the about dialog must stay compact and readable at 1440px without horizontal or vertical overflow; got " + JSON.stringify({ width: about.width, height: about.height, overflowX: about.overflowX, overflowY: about.overflowY }));
    const afterOpen = await aboutState();
    assert(afterOpen === beforeOpen, "V3.3: opening the profile dialog must not change dirty state, active scheme, guide state, current page, input mode, native mapping or device; got " + JSON.stringify({ before: beforeOpen, after: afterOpen }));

    await click(".modal-close");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    const afterClose = await aboutState();
    assert(afterClose === beforeOpen, "V3.3: closing the profile dialog with its × must not change scheme, page or preference state; got " + JSON.stringify({ before: beforeOpen, after: afterClose }));

    await evaluate("document.querySelector('#profileAboutCard').focus(); document.querySelector('#profileAboutCard').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '') === '开源与专栏'"));
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));

    return "V3.3: clicking the 月城雪兔 profile card opens a compact 开源与专栏 dialog with exact GitHub / B站专栏 links in new windows, the 月城雪兔制作 credit, one top-right ×, keyboard Enter support and no state change";
  });

  await step("本轮 20：V3.4 核心设置首次默认为键鼠模式，手动切手柄自动备份并持久化且不随方案保存", async () => {
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate("localStorage.clear(); sessionStorage.clear();");
    await send("Page.navigate", { url: indexUrl + "&skipGuide=1" });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);

    const fresh = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const core = document.querySelector('#coreSettingsBtn');
      const stored = JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}');
      return {
        mode: p.state.coreSwitch.mode,
        storedMode: stored.mode,
        topMode: core?.dataset.mode || '',
        topLabel: document.querySelector('#coreSettingsState')?.textContent.trim() || '',
        toast: document.querySelector('.toast')?.textContent || '',
        dirty: p.state.dirty,
        customs: p.getCustomSchemes().length,
        backup: p.state.coreSwitch.keyboardBackup,
        code: p.state.coreSwitch.keyboardBackupCode || '',
        backupUpdatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt,
        scheme: p.state.keyboardScheme.slice(),
        snapshot: JSON.stringify(p.getSnapshot()),
        hasCoreInSnapshot: Object.prototype.hasOwnProperty.call(p.getSnapshot(), 'coreSwitch')
      };
    })()`);
    assert(fresh.mode === "keyboard" && fresh.storedMode === "keyboard" && fresh.topMode === "keyboard" && fresh.topLabel.includes("键鼠按键") && fresh.backup === true && fresh.code.startsWith("K") && fresh.code.length <= 200 && fresh.backupUpdatedAt === null && !fresh.dirty && fresh.customs === 0 && !fresh.toast.includes("手柄设置默认"), "V3.4: a fresh account-save state must open in keyboard mode with an initial K backup and no forced controller switch; got " + JSON.stringify(fresh));
    assert(!fresh.hasCoreInSnapshot && JSON.stringify(fresh.snapshot).indexOf("coreSwitch") < 0, "V3.4: the account key mode must stay outside the controller scheme snapshot; got " + JSON.stringify({ hasCoreInSnapshot: fresh.hasCoreInSnapshot, snapshot: fresh.snapshot }));

    await click("#coreSettingsBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '').includes('账号游戏系统按键一键切换')"));
    const keyboardModal = await evaluate(`(() => {
      const root = document.querySelector('#modalRoot');
      return {
        mode: root.querySelector('.core-mode b')?.textContent.trim() || '',
        controllerDisabled: root.querySelector('[data-op="core-switch-controller"]')?.disabled,
        keyboardDisabled: root.querySelector('[data-op="core-switch-keyboard"]')?.disabled,
        help: root.querySelector('.core-switch-help')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        backupMeta: root.querySelector('.core-backup-meta')?.textContent.trim() || ''
      };
    })()`);
    assert(keyboardModal.mode === "键鼠按键配置" && keyboardModal.controllerDisabled === false && keyboardModal.keyboardDisabled === true && keyboardModal.help.includes("首次打开默认为键鼠按键配置") && keyboardModal.help.includes("自动备份现有键鼠设置") && !keyboardModal.help.includes("DNF 内系统按键固定"), "V3.4: keyboard-mode modal must default to keyboard, offer the controller switch and explain the automatic backup; got " + JSON.stringify(keyboardModal));

    const beforeSwitch = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return JSON.stringify({
        keyboard: p.state.keyboardScheme.slice(),
        activeId: p.state.activeSchemeId,
        customs: p.getCustomSchemes().length,
        dirty: p.state.dirty,
        snapshot: p.getSnapshot(),
        controllerCode: p.createBackupCode(),
        backupUpdatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt,
        mode: p.state.coreSwitch.mode
      });
    })()`);
    await click('[data-op="core-switch-controller"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.coreSwitch.mode === 'controller' && (document.querySelector('.toast')?.textContent || '').includes('已备份现有键鼠设置')"));
    const switched = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      const stored = JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}');
      return {
        mode: p.state.coreSwitch.mode,
        storedMode: stored.mode,
        topMode: document.querySelector('#coreSettingsBtn')?.dataset.mode || '',
        topLabel: document.querySelector('#coreSettingsState')?.textContent.trim() || '',
        toast: document.querySelector('.toast')?.textContent || '',
        dirty: p.state.dirty,
        customs: p.getCustomSchemes().length,
        activeId: p.state.activeSchemeId,
        keyboard: p.state.keyboardScheme.slice(),
        snapshot: p.getSnapshot(),
        controllerCode: p.createBackupCode(),
        backup: p.state.coreSwitch.keyboardBackup,
        backupUpdatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt,
        code: p.state.coreSwitch.keyboardBackupCode || '',
        decodedKeyboard: p.decodeKeyboardBackupCode(p.state.coreSwitch.keyboardBackupCode).scheme
      };
    })()`);
    const beforeSwitchObject = JSON.parse(beforeSwitch);
    assert(switched.mode === "controller" && switched.storedMode === "controller" && switched.topMode === "controller" && switched.topLabel.includes("手柄按键") && switched.backup === true && switched.backupUpdatedAt > 0 && switched.backupUpdatedAt > Number(beforeSwitchObject.backupUpdatedAt || 0) && switched.code.startsWith("K") && JSON.stringify(switched.decodedKeyboard) === JSON.stringify(switched.keyboard), "V3.4: clicking 切至手柄按键配置 must switch to controller, refresh a real K backup of the current keyboard layout and show the backup toast; got " + JSON.stringify({ switched, beforeSwitch: beforeSwitchObject }));
    assert(switched.toast.includes('已备份现有键鼠设置') && switched.toast.includes('无需重复切换') && switched.toast.includes('原型模拟'), "V3.4: the manual switch toast must explain that the keyboard backup was refreshed and no repeat switch is needed; got " + JSON.stringify(switched.toast));
    assert(switched.dirty === false && switched.customs === beforeSwitchObject.customs && switched.activeId === beforeSwitchObject.activeId && JSON.stringify(switched.keyboard) === JSON.stringify(beforeSwitchObject.keyboard) && JSON.stringify(switched.snapshot) === JSON.stringify(beforeSwitchObject.snapshot) && switched.controllerCode === beforeSwitchObject.controllerCode && Object.prototype.hasOwnProperty.call(switched.snapshot, 'coreSwitch') === false, "V3.4: switching to controller must not dirty or change the controller scheme, custom schemes, C code or snapshot; got " + JSON.stringify({ switched, beforeSwitch: beforeSwitchObject }));

    const controllerModal = await evaluate(`(() => {
      const root = document.querySelector('#modalRoot');
      return {
        mode: root.querySelector('.core-mode b')?.textContent.trim() || '',
        controllerDisabled: root.querySelector('[data-op="core-switch-controller"]')?.disabled,
        keyboardDisabled: root.querySelector('[data-op="core-switch-keyboard"]')?.disabled,
        help: root.querySelector('.core-switch-help')?.textContent.replace(/\\s+/g, ' ').trim() || '',
        backupMeta: root.querySelector('.core-backup-meta')?.textContent.trim() || ''
      };
    })()`);
    assert(controllerModal.mode === "手柄按键配置" && controllerModal.controllerDisabled === true && controllerModal.keyboardDisabled === false && controllerModal.help.includes("DNF 内系统按键固定为默认键位") && controllerModal.help.includes("现有键鼠设置已备份") && controllerModal.help.includes("无需重复切换") && controllerModal.backupMeta.includes("最近更新"), "V3.4: controller-mode modal must explain the fixed default system keys, the retained keyboard backup and the no-repeat behavior; got " + JSON.stringify(controllerModal));

    await click(".modal-close");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    const beforeReload = await evaluate(`(() => { const p = window.__DNF_PROTOTYPE__; return JSON.stringify({ mode: p.state.coreSwitch.mode, code: p.state.coreSwitch.keyboardBackupCode, updatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt, keyboard: p.state.keyboardScheme.slice() }); })()`);
    await send("Page.navigate", { url: indexUrl + "&skipGuide=1" });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(250);
    const afterReload = await evaluate(`(() => {
      const p = window.__DNF_PROTOTYPE__;
      return {
        mode: p.state.coreSwitch.mode,
        storedMode: JSON.parse(localStorage.getItem('dnf.coreSwitch') || '{}').mode,
        topMode: document.querySelector('#coreSettingsBtn')?.dataset.mode || '',
        topLabel: document.querySelector('#coreSettingsState')?.textContent.trim() || '',
        toast: document.querySelector('.toast')?.textContent || '',
        code: p.state.coreSwitch.keyboardBackupCode,
        updatedAt: p.state.coreSwitch.keyboardBackupUpdatedAt,
        keyboard: p.state.keyboardScheme.slice(),
        dirty: p.state.dirty,
        snapshot: p.getSnapshot()
      };
    })()`);
    const beforeReloadObject = JSON.parse(beforeReload);
    assert(afterReload.mode === "controller" && afterReload.storedMode === "controller" && afterReload.topMode === "controller" && afterReload.topLabel.includes("手柄按键") && afterReload.code === beforeReloadObject.code && afterReload.updatedAt === beforeReloadObject.updatedAt && JSON.stringify(afterReload.keyboard) === JSON.stringify(beforeReloadObject.keyboard) && !afterReload.toast.includes("手柄设置默认") && !afterReload.toast.includes("已备份现有键鼠设置"), "V3.4: after the user has switched once, reload must restore controller mode without repeating the switch or re-backing up; got " + JSON.stringify({ afterReload, beforeReload: beforeReloadObject }));
    assert(afterReload.dirty === false && !Object.prototype.hasOwnProperty.call(afterReload.snapshot, 'coreSwitch') && JSON.stringify(afterReload.keyboard) === JSON.stringify(beforeSwitchObject.keyboard), "V3.4: the persisted account mode must not enter the scheme snapshot or alter the keyboard layout; got " + JSON.stringify(afterReload));

    await click("#coreSettingsBtn");
    await waitFor(async () => evaluate("document.querySelector('.modal-root.is-open') && (document.querySelector('#modalTitle')?.textContent || '').includes('账号游戏系统按键一键切换')"));
    await click('[data-op="core-switch-keyboard"]');
    await waitFor(async () => evaluate("window.__DNF_PROTOTYPE__.state.coreSwitch.mode === 'keyboard'"));
    await click(".modal-close");
    await waitFor(async () => evaluate("!document.querySelector('.modal-root')?.classList.contains('is-open')"));
    await send("Page.navigate", { url: indexUrl + "&skipGuide=1" });
    await waitFor(async () => evaluate("!!window.__DNF_PROTOTYPE__ && document.readyState === 'complete'"));
    await sleep(220);
    const backToKeyboard = await evaluate("({ mode: window.__DNF_PROTOTYPE__.state.coreSwitch.mode, topLabel: document.querySelector('#coreSettingsState')?.textContent.trim() || '', dirty: window.__DNF_PROTOTYPE__.state.dirty })");
    assert(backToKeyboard.mode === "keyboard" && backToKeyboard.topLabel.includes("键鼠按键") && backToKeyboard.dirty === false, "V3.4: a deliberate switch back to keyboard must persist too without touching scheme state; got " + JSON.stringify(backToKeyboard));
    return "V3.4: fresh default keyboard; manual controller switch auto-refreshes K backup, persists through reload without repeating, keeps mode outside scheme snapshot/C code, shows fixed-default note in controller mode, and a deliberate keyboard switch also persists";
  });

  await step("无运行时错误 / 控制台错误", async () => {
    assert(errors.length === 0, "Runtime errors: " + errors.join(" | "));
    return "0 errors";
  });
} catch (error) {
  record("Test harness", false, error.stack || error.message);
} finally {
  try {
    if (socket && socket.readyState === WebSocket.OPEN) socket.close();
  } catch {}
  try {
    const kill = spawn("taskkill", ["/PID", String(edge.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    await Promise.race([new Promise((resolveKill) => kill.on("exit", resolveKill)), sleep(2000)]);
  } catch {}
  try {
    if (existsSync(profile)) rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
  } catch {}
}

const failed = results.filter((item) => !item.pass);
console.log("\n" + "=".repeat(72));
console.log(`Verification summary: ${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log("Failed checks:");
  failed.forEach((item) => console.log(` - ${item.name}: ${item.detail}`));
  process.exitCode = 1;
}
