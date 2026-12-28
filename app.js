/* Interaction layer for the interactive prototype.
 * No hardware, input-driver or persistence APIs are used: state is in-memory
 * and "save" / "close" actions are intentionally UI simulations.
 */
(function () {
  "use strict";

  const D = window.DNF_DATA;
  const V = window.DNF_VIEW;
  const icon = window.DNF_ICONS.renderIcon;
  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const pageHost = $("#pageHost");
  const modalRoot = $("#modalRoot");
  const toastStack = $("#toastStack");
  const closedRoot = $("#closedRoot");
  const PAGE_NAMES = { mapping: "按键映射", wheel: "摇杆轮盘", scene: "场景与扩展", vibration: "震动与高级" };
  const TRIGGER_ORDER = ["l1", "l2", "r1", "r2"];
  const DEFAULT_TRIGGERS = { l1: true, l2: true, r1: true, r2: true };
  const DEFAULT_STICK = {
    sprint: true,
    deadzone: 15,
    run: 70,
    interval: 70,
    click: 77,
    mouse: true,
    mouseSpeed: 50,
    l3r3: true
  };
  const DEFAULT_SCENE = {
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
  };
  const CUSTOM_SCHEME_LIMIT = 5;
  const SCHEME_NAME_MAX = 20;
  const VALID_BUTTON_KEYS = new Set(
    Object.values(window.CONTROLLER_SPECS || {}).flatMap((spec) => spec.hotspots.map((item) => item.key))
  );
  const BACKUP_BUTTON_KEYS = Array.from(VALID_BUTTON_KEYS).sort();
  const BACKUP_DEVICES = ["playstation", "xbox", "switch"];
  const BACKUP_ACTIONS = D.GENERAL_ACTIONS;
  const BACKUP2_ACTION_COUNT = 58;
  const BACKUP2_WHEEL_IDS = ["map", "bag", "skills", "character", "quest", "social", "settings", "quick", "camera", "mount"];
  const BACKUP2_WHEEL_MIGRATION = {
    map: "mapN",
    bag: "bag",
    skills: "skillBar",
    character: "profile",
    quest: "questList",
    social: "friends",
    settings: "settings",
    quick: "keyboardSetup"
  };
  // DNF1 stored action IDs as plain strings. Generic F1–F6 used the legacy
  // f1–f6 IDs; keep them importable after the unified keyF1–keyF12 naming.
  const ACTION_ID_ALIASES = { f1: "keyF1", f2: "keyF2", f3: "keyF3", f4: "keyF4", f5: "keyF5", f6: "keyF6" };
  const BACKUP_WHEEL_IDS = D.WHEEL_FUNCTIONS.map((item) => item.id);
  const BACKUP_WHEEL_IDS_V5 = BACKUP_WHEEL_IDS.slice(0, 26);
  const BACKUP_SCENE_FLAGS = [
    "autoSwitch",
    "antiMistouch",
    "wxhb",
    "wxhbOnlyAction",
    "wxhbBoth",
    "comboL2R2",
    "comboR2L2",
    "dynamicOverlay",
    "miniCopy",
    "debugHighlight"
  ];
  const BACKUP_QUICK_FLAGS = ["quickChat", "quickRepair", "quickPickup", "quickSellWhite", "quickDismantleWhite", "quickClaimMail", "quickAutoNext"];
  const BACKUP_ACTION_INDEX = new Map(BACKUP_ACTIONS.map((id, index) => [id, index]));
  const BACKUP_BUTTON_INDEX = new Map(BACKUP_BUTTON_KEYS.map((id, index) => [id, index]));
  const BACKUP_WHEEL_INDEX = new Map(BACKUP_WHEEL_IDS.map((id, index) => [id, index]));
  const BACKUP_WHEEL_INDEX_V5 = new Map(BACKUP_WHEEL_IDS_V5.map((id, index) => [id, index]));
  const BACKUP_EMPTY_WHEEL_INDEX_V5 = 31;
  const BACKUP_EMPTY_WHEEL_INDEX_V6 = 63;
  const NEW_BACKUP_HEADER_TAG = 0xa0;
  const NEW_BACKUP_TAG_BYTES = 5;
  const NEW_BACKUP_MAX_CHARS = 200;
  const NEW_BACKUP_KEY = Uint8Array.from([
    136, 6, 250, 223, 7, 91, 196, 219, 134, 128, 229, 96, 92, 29, 124, 131,
    103, 127, 59, 27, 228, 245, 166, 98, 37, 213, 60, 15, 24, 80, 207, 116
  ]);
  const NEW_BACKUP_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&()*+,-./:;<=>?@[]^_{|}~'";
  const NEW_BACKUP_ALPHABET_INDEX = new Map(Array.from(NEW_BACKUP_ALPHABET).map((char, index) => [char, index]));

  function makeDefaultWheelSlots() {
    const slots = {};
    TRIGGER_ORDER.forEach((key) => {
      const defaults = D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER && D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER[key];
      slots[key] = (Array.isArray(defaults) ? defaults : D.DEFAULT_WHEEL_SLOTS).slice();
    });
    return slots;
  }

  function makeBlankWheelSlots() {
    const slots = {};
    TRIGGER_ORDER.forEach((key) => {
      slots[key] = Array(8).fill(null);
    });
    return slots;
  }

  function currentWheelSlots() {
    return state.wheel.slotsByTrigger[state.wheel.activeTrigger];
  }

  function makeLayers() {
    const layers = {};
    D.LAYER_DEFS.forEach((def) => {
      layers[def.mappingKey] = D.cloneMapping(def.defaultMapping);
    });
    return layers;
  }

  function makeDefaultConfig() {
    return {
      engine: "v2",
      layers: makeLayers(),
      wheel: {
        triggers: { ...DEFAULT_TRIGGERS },
        slotsByTrigger: makeDefaultWheelSlots(),
        stick: { ...DEFAULT_STICK }
      },
      scene: { ...DEFAULT_SCENE },
      vibration: { enabled: true, strength: "medium" }
    };
  }

  function makeBlankConfig() {
    const config = makeDefaultConfig();
    config.engine = state.engine;
    D.LAYER_DEFS.forEach((def) => {
      config.layers[def.mappingKey] = {};
    });
    config.wheel.slotsByTrigger = makeBlankWheelSlots();
    return config;
  }

  const state = {
    page: "mapping",
    device: "playstation",
    engine: "v2",
    native: true,
    schemes: [],
    activeSchemeId: "default",
    tempSavedAt: null,
    dirty: false,
    closed: false,
    selectedLayer: "town",
    selectedKey: "south",
    pendingAction: null,
    recording: false,
    showMappingCallouts: true,
    showActionMappedDots: false,
    showWheelMappedDots: true,
    advancedPanelOpen: false,
    advancedMode: false,
    codeLayer: "town",
    codeKey: "south",
    codeAction: "enterConfirm",
    actionCollection: null,
    revealAdvancedLayerId: null,
    layers: makeLayers(),
    wheel: {
      triggers: { ...DEFAULT_TRIGGERS },
      activeTrigger: "l1",
      slotsByTrigger: makeDefaultWheelSlots(),
      selectedSlot: 0,
      activeDirection: 0,
      previewing: false,
      stick: { ...DEFAULT_STICK }
    },
    scene: { ...DEFAULT_SCENE },
    vibration: {
      enabled: true,
      strength: "medium",
      event: "hit",
      testing: false
    }
  };

  let lastSavedSnapshot = null;
  let schemeIdCounter = 0;
  let pendingSaveMode = null;
  let pendingSchemeTarget = null;
  let lastFocused = null;
  let modalContext = null;
  let toastTimer = null;
  let previewTimer = null;
  let testTimer = null;

  /* The topbar global switches are not part of any scheme. Native mapping is
     kept as a local hot-saved preference so saving a scheme never carries it. */
  const NATIVE_PREFERENCE_KEY = "dnf.nativeMapping";
  function readNativePreference() {
    try {
      const stored = window.localStorage.getItem(NATIVE_PREFERENCE_KEY);
      if (stored === "1") return true;
      if (stored === "0") return false;
      return null;
    } catch (error) {
      return null;
    }
  }
  function writeNativePreference(value) {
    try {
      window.localStorage.setItem(NATIVE_PREFERENCE_KEY, value ? "1" : "0");
    } catch (error) {
      // The prototype still works when storage is unavailable.
    }
  }
  const storedNativePreference = readNativePreference();
  if (storedNativePreference !== null) state.native = storedNativePreference;

  /* The controller selector is a global hot-saved preference, never scheme
     content. It is applied only outside explicit ?device= review links. */
  const DEVICE_PREFERENCE_KEY = "dnf.preferredDevice";
  function readDevicePreference() {
    try {
      const stored = window.localStorage.getItem(DEVICE_PREFERENCE_KEY);
      return D.DEVICE_CONFIG[stored] ? stored : null;
    } catch (error) {
      return null;
    }
  }
  function writeDevicePreference(device) {
    try {
      window.localStorage.setItem(DEVICE_PREFERENCE_KEY, device);
    } catch (error) {
      // The prototype still works when storage is unavailable.
    }
  }
  const storedDevicePreference = readDevicePreference();

  /* ------------------------------------------------------------------ */
  /* Initial URL parameters (handy for screenshot + review links)        */
  /* ------------------------------------------------------------------ */

  const params = new URLSearchParams(window.location.search);
  if (params.get("page") && PAGE_NAMES[params.get("page")]) state.page = params.get("page");
  if (params.get("device") && D.DEVICE_CONFIG[params.get("device")]) state.device = params.get("device");
  if (params.get("layer") && D.LAYER_DEFS.some((layer) => layer.id === params.get("layer"))) state.selectedLayer = params.get("layer");
  if (params.get("key")) state.selectedKey = params.get("key");
  if (params.get("event") && D.VIBRATION_EVENTS.some((event) => event.id === params.get("event"))) state.vibration.event = params.get("event");
  if (params.get("strength") && D.STRENGTH_LEVELS.some((level) => level.id === params.get("strength"))) state.vibration.strength = params.get("strength");
  if (params.get("engine") && ["v2", "classic"].includes(params.get("engine"))) state.engine = params.get("engine");
  if (params.get("native") === "0") state.native = false;
  if (params.get("native") === "1") state.native = true;
  if (params.get("callouts") === "0") state.showMappingCallouts = false;
  if (params.get("actionDots") === "1") state.showActionMappedDots = true;
  if (params.get("wheelDots") === "0") state.showWheelMappedDots = false;
  if (params.get("trigger") && TRIGGER_ORDER.includes(params.get("trigger"))) state.wheel.activeTrigger = params.get("trigger");
  if (params.get("slot") != null && Number.isInteger(Number(params.get("slot"))) && Number(params.get("slot")) >= 0 && Number(params.get("slot")) < 8) {
    state.wheel.selectedSlot = Number(params.get("slot"));
  }
  if (params.get("dir") != null && Number.isInteger(Number(params.get("dir"))) && Number(params.get("dir")) >= 0 && Number(params.get("dir")) < 8) {
    state.wheel.activeDirection = Number(params.get("dir"));
  }
  if (params.get("wheelPreview") === "1") state.wheel.previewing = true;
  ensureSelectedLayer();
  if (params.get("pending")) {
    const initialLayer = D.getLayerDef(state.selectedLayer);
    const initialGroup = D.ACTION_GROUPS[initialLayer.kind] || [];
    const pendingValue = params.get("pending");
    if (initialGroup.includes(pendingValue)) state.pendingAction = pendingValue;
  }
  if (params.get("shot") === "1") document.documentElement.classList.add("is-shot");
  if (params.get("hotspots") === "1") document.documentElement.classList.add("show-hotspots");

  /* ------------------------------------------------------------------ */
  /* Basic helpers                                                       */
  /* ------------------------------------------------------------------ */

  function formatTime(date) {
    if (!(date instanceof Date)) return "";
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }

  function currentLayer() {
    return D.getLayerDef(state.selectedLayer);
  }

  function isLayerVisible(layerOrId) {
    const layer = typeof layerOrId === "string" ? D.LAYER_DEFS.find((item) => item.id === layerOrId) : layerOrId;
    if (!layer) return false;
    return layer.advancedKey ? Boolean(state.scene[layer.advancedKey]) : true;
  }

  function visibleLayerIds() {
    return D.LAYER_DEFS.filter((layer) => isLayerVisible(layer)).map((layer) => layer.id);
  }

  function ensureSelectedLayer() {
    const ids = visibleLayerIds();
    if (ids.includes(state.selectedLayer)) return;
    state.selectedLayer = ids.includes("town") ? "town" : ids[0];
  }

  function cloneSnapshot() {
    return JSON.parse(
      JSON.stringify({
        engine: state.engine,
        layers: state.layers,
        wheel: { triggers: state.wheel.triggers, slotsByTrigger: state.wheel.slotsByTrigger, stick: state.wheel.stick },
        scene: state.scene,
        vibration: { enabled: state.vibration.enabled, strength: state.vibration.strength }
      })
    );
  }

  function applySnapshot(snapshot) {
    const copy = JSON.parse(JSON.stringify(snapshot || {}));
    const defaults = makeDefaultConfig();
    state.engine = ["v2", "classic"].includes(copy.engine) ? copy.engine : defaults.engine;
    const restoredLayers = {};
    D.LAYER_DEFS.forEach((def) => {
      const source = copy.layers && copy.layers[def.mappingKey];
      restoredLayers[def.mappingKey] = source && typeof source === "object" ? JSON.parse(JSON.stringify(source)) : {};
    });
    state.layers = restoredLayers;
    const wheel = copy.wheel && typeof copy.wheel === "object" ? copy.wheel : {};
    state.wheel.triggers = Object.assign({}, DEFAULT_TRIGGERS, wheel.triggers || {});
    if (!TRIGGER_ORDER.some((key) => state.wheel.triggers[key])) {
      state.wheel.triggers = Object.assign({}, DEFAULT_TRIGGERS);
    }
    state.wheel.slotsByTrigger = normalizeWheelSlotsByTrigger(wheel, defaults.wheel.slotsByTrigger, true);
    Object.assign(state.wheel.stick, DEFAULT_STICK, wheel.stick || {});
    if (!state.wheel.triggers[state.wheel.activeTrigger]) {
      state.wheel.activeTrigger = TRIGGER_ORDER.find((key) => state.wheel.triggers[key]) || "l1";
    }
    Object.assign(state.scene, DEFAULT_SCENE, copy.scene || {});
    if (!state.scene.autoSwitch) copySceneLayer("town");
    state.vibration.enabled = copy.vibration && typeof copy.vibration.enabled === "boolean" ? copy.vibration.enabled : true;
    state.vibration.strength =
      copy.vibration && D.STRENGTH_LEVELS.some((level) => level.id === copy.vibration.strength)
        ? copy.vibration.strength
        : "medium";
    state.vibration.testing = false;
    state.pendingAction = null;
    state.recording = false;
    state.wheel.previewing = false;
    ensureSelectedLayer();
    state.advancedPanelOpen = false;
    state.actionCollection = null;
    state.revealAdvancedLayerId = null;
    state.dirty = false;
    state.tempSavedAt = null;
  }

  /* ------------------------------------------------------------------ */
  /* Scheme archives                                                     */
  /* ------------------------------------------------------------------ */

  function getActiveScheme() {
    return state.schemes.find((scheme) => scheme.id === state.activeSchemeId) || state.schemes[0];
  }

  function getCustomSchemes() {
    return state.schemes.filter((scheme) => scheme.kind === "custom");
  }

  function nextCustomSlot() {
    const used = new Set(getCustomSchemes().map((scheme) => scheme.slotNumber));
    for (let slot = 1; slot <= CUSTOM_SCHEME_LIMIT; slot += 1) {
      if (!used.has(slot)) return slot;
    }
    return null;
  }

  function customNameForSlot(slot) {
    return `自定义方案键位${String(slot).padStart(2, "0")}`;
  }

  function nextSchemeId() {
    schemeIdCounter += 1;
    return `custom-${schemeIdCounter}`;
  }

  function setSavedSnapshot(snapshot) {
    lastSavedSnapshot = JSON.parse(JSON.stringify(snapshot || cloneSnapshot()));
  }

  function loadSchemeIntoWorkspace(scheme) {
    if (!scheme) return false;
    state.activeSchemeId = scheme.id;
    applySnapshot(scheme.data);
    setSavedSnapshot(scheme.data);
    return true;
  }

  function addCustomScheme(name, data, slotNumber) {
    const scheme = {
      id: nextSchemeId(),
      kind: "custom",
      name,
      slotNumber,
      data: JSON.parse(JSON.stringify(data))
    };
    state.schemes.push(scheme);
    return scheme;
  }

  function hydrateStaticIcons() {
    $$("[data-icon]").forEach((slot) => {
      slot.innerHTML = icon(slot.dataset.icon);
    });
  }

  function hydrateIconsIn(root) {
    $$("[data-icon]", root).forEach((slot) => {
      slot.innerHTML = icon(slot.dataset.icon);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Chrome: top bar, sidebar, toast                                     */
  /* ------------------------------------------------------------------ */

  function schemeSelectOptions() {
    const customs = getCustomSchemes();
    const customOptions = customs.length
      ? `<optgroup label="自定义方案键位">${customs
          .map((scheme) => `<option value="${scheme.id}">${V.esc(scheme.name)}</option>`)
          .join("")}</optgroup>`
      : "";
    return `
      <option value="default">默认方案键位</option>
      ${customOptions}`;
  }

  function renderTopbar() {
    const deviceSelect = $("#deviceSelect");
    const schemeSelect = $("#schemeSelect");
    if (deviceSelect) deviceSelect.value = state.device;
    if (schemeSelect) {
      const optionsHtml = schemeSelectOptions();
      if (schemeSelect.dataset.optionsHtml !== optionsHtml) {
        schemeSelect.innerHTML = optionsHtml;
        schemeSelect.dataset.optionsHtml = optionsHtml;
      }
      schemeSelect.value = state.activeSchemeId;
    }
    const nativeToggle = $("#nativeToggle");
    if (nativeToggle) {
      nativeToggle.classList.toggle("is-on", state.native);
      nativeToggle.setAttribute("aria-checked", state.native ? "true" : "false");
    }
    const nativeState = $("#nativeState");
    if (nativeState) nativeState.textContent = state.native ? "已开启 · 即改即用" : "已关闭 · 映射已暂停";
    const tempState = $("#tempSaveState");
    if (tempState) {
      tempState.textContent = state.tempSavedAt ? `草稿已暂存 ${formatTime(state.tempSavedAt)}` : "尚未暂存草稿";
      tempState.classList.toggle("is-saved", Boolean(state.tempSavedAt));
    }
    const schemeCard = $(".scheme-card");
    if (schemeCard) schemeCard.classList.toggle("is-dirty", state.dirty);
  }

  // Controller type remains a topbar hot-saved global. Real software can call
  // this same hook with a detected device; ?device= uses it for review links.
  function setDetectedDevice(device) {
    if (!D.DEVICE_CONFIG[device]) return false;
    state.device = device;
    state.pendingAction = null;
    state.recording = false;
    state.actionCollection = null;
    state.advancedPanelOpen = false;
    renderSidebar();
    renderPage();
    return true;
  }

  function renderSidebar() {
    $$(".nav-item").forEach((item) => {
      const active = item.dataset.page === state.page;
      item.classList.toggle("is-active", active);
      if (active) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
    const cfg = V.deviceCfg(state);
    const name = $("#sidebarDeviceName");
    const model = $("#sidebarDeviceModel");
    if (name) name.textContent = cfg.name;
    if (model) model.textContent = `${cfg.model} · ${state.native ? "原生直连" : "映射已暂停"}`;
  }

  function markDirty() {
    state.dirty = true;
    state.tempSavedAt = null;
    renderTopbar();
    renderSidebar();
    const saveState = $("#saveStatus");
    if (saveState) {
      saveState.className = "status-stat is-warn";
      saveState.innerHTML = `${icon("clock")}<span>未保存修改</span>`;
    }
  }

  function copySceneLayer(sourceLayerId) {
    if (sourceLayerId !== "town" && sourceLayerId !== "dungeon") return;
    const targetLayerId = sourceLayerId === "town" ? "dungeon" : "town";
    const source = state.layers[sourceLayerId] || {};
    const target = state.layers[targetLayerId];
    if (!target) return;
    Object.keys(target).forEach((key) => delete target[key]);
    Object.assign(target, JSON.parse(JSON.stringify(source)));
  }

  function mirrorSceneLayerIfNeeded(sourceLayerId) {
    if (state.scene.autoSwitch) return;
    copySceneLayer(sourceLayerId);
  }

  function commitActiveCustomScheme() {
    const scheme = getActiveScheme();
    if (!scheme || scheme.kind !== "custom") return null;
    state.pendingAction = null;
    state.recording = false;
    const snapshot = cloneSnapshot();
    scheme.data = JSON.parse(JSON.stringify(snapshot));
    setSavedSnapshot(snapshot);
    state.dirty = false;
    state.tempSavedAt = null;
    renderTopbar();
    renderSidebar();
    return scheme;
  }

  function toast(message, tone) {
    const style = tone || "info";
    const iconName = style === "success" ? "checkCircle" : style === "warn" ? "info" : "info";
    const html = `<div class="toast toast-${style}" role="status">${icon(iconName)}<span>${V.esc(message)}</span></div>`;
    toastStack.innerHTML = html;
    const node = toastStack.firstElementChild;
    if (!node) return;
    window.requestAnimationFrame(() => node.classList.add("is-visible"));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      node.classList.remove("is-visible");
      window.setTimeout(() => {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 260);
    }, 2700);
  }

  /* ------------------------------------------------------------------ */
  /* Page rendering                                                      */
  /* ------------------------------------------------------------------ */

  function drawMappingLines() {
    const display = $("#controllerDisplay", pageHost);
    const svg = $("#mappingLines", pageHost);
    if (!display || !svg) return;
    svg.innerHTML = "";
    const displayRect = display.getBoundingClientRect();
    if (!displayRect.width || !displayRect.height) return;
    svg.setAttribute("viewBox", `0 0 ${displayRect.width.toFixed(2)} ${displayRect.height.toFixed(2)}`);

    // F: each side gets its own column. Labels are anchored near the vertical
    // height of the button they describe, then de-overlapped with a minimum
    // gap. The centre frame is not touched, so hiding callouts keeps it still.
    const TAG_HEIGHT = 31;
    const TAG_GAP = 6;
    const EDGE_PAD = 6;
    const columns = $$(".callout-column", display);
    const entries = [];

    $$(".mapping-callout", display).forEach((tag) => {
      const key = tag.dataset.calloutKey;
      const hotspot = $(`.ctrl-hotspot[data-key="${key}"]`, display);
      const column = tag.closest(".callout-column");
      if (!key || !hotspot || !column) return;
      const hotspotRect = hotspot.getBoundingClientRect();
      const columnRect = column.getBoundingClientRect();
      entries.push({
        tag,
        key,
        hotspot,
        column,
        side: column.classList.contains("left") ? "left" : "right",
        targetCenter: hotspotRect.top + hotspotRect.height / 2 - columnRect.top,
        columnHeight: columnRect.height
      });
    });

    if (!entries.length) return;

    columns.forEach((column) => {
      const tags = entries.filter((entry) => entry.column === column).sort((a, b) => a.targetCenter - b.targetCenter);
      if (!tags.length) return;
      const maxTop = Math.max(EDGE_PAD, tags[0].columnHeight - EDGE_PAD - TAG_HEIGHT);
      tags.forEach((entry) => {
        entry.top = Math.min(maxTop, Math.max(EDGE_PAD, entry.targetCenter - TAG_HEIGHT / 2));
      });
      for (let index = 1; index < tags.length; index += 1) {
        const floor = tags[index - 1].top + TAG_HEIGHT + TAG_GAP;
        if (tags[index].top < floor) tags[index].top = floor;
      }
      // If the stack runs past the column bottom, pull it back from the end.
      const last = tags[tags.length - 1];
      if (last.top > maxTop) {
        last.top = maxTop;
        for (let index = tags.length - 2; index >= 0; index -= 1) {
          const ceiling = tags[index + 1].top - TAG_HEIGHT - TAG_GAP;
          if (tags[index].top > ceiling) tags[index].top = ceiling;
        }
        if (tags[0].top < EDGE_PAD) {
          const shift = EDGE_PAD - tags[0].top;
          tags.forEach((entry) => {
            entry.top += shift;
          });
        }
      }
      tags.forEach((entry) => {
        entry.tag.style.top = `${entry.top.toFixed(2)}px`;
      });
    });

    const parts = [];
    entries.forEach((entry) => {
      const { tag, key, hotspot, side } = entry;
      const tagRect = tag.getBoundingClientRect();
      const hotRect = hotspot.getBoundingClientRect();
      const onLeft = side === "left";
      const x1 = (onLeft ? tagRect.right + 3 : tagRect.left - 3) - displayRect.left;
      const y1 = tagRect.top - displayRect.top + tagRect.height / 2;
      const x2 = hotRect.left - displayRect.left + hotRect.width / 2;
      const y2 = hotRect.top - displayRect.top + hotRect.height / 2;
      const dx = x2 - x1;
      // Straight horizontal lead-in, then one straight run to the button.
      // Same-height links collapse into a single straight line.
      const elbowX = x1 + dx * 0.3;
      const d =
        Math.abs(y2 - y1) < 1.2
          ? `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`
          : `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${elbowX.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      const selected = tag.classList.contains("is-selected");
      const tone = tag.dataset.tone || "gold";
      parts.push(`
        <g class="mapping-line tone-${tone}${selected ? " is-selected" : ""}" data-line-key="${key}">
          <path class="mapping-line-glow" d="${d}"/>
          <path class="mapping-line-stroke" d="${d}"/>
          <circle class="mapping-line-ring" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="6.2"/>
          <circle class="mapping-line-dot" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="2.7"/>
        </g>`);
    });
    svg.innerHTML = parts.join("");
  }

  function renderPage(options) {
    const opts = options || {};
    const oldPage = $(".page", pageHost);
    const samePage = oldPage && oldPage.dataset.page === state.page;
    const previousPageScroll = samePage ? oldPage.scrollTop : 0;
    const previousActionScroll = samePage && $(".action-scroll", pageHost) ? $(".action-scroll", pageHost).scrollTop : 0;
    const previousLayerScroll = samePage && $(".layer-list-scroll", pageHost) ? $(".layer-list-scroll", pageHost).scrollTop : 0;

    let html = "";
    if (state.page === "mapping") html = V.renderMappingPage(state);
    else if (state.page === "wheel") html = V.renderWheelPage(state);
    else if (state.page === "scene") html = V.renderScenePage(state);
    else html = V.renderVibrationPage(state);
    html += V.renderPersistentSaveBar(state);
    pageHost.innerHTML = html;
    const newPage = $(".page", pageHost);
    if (newPage) {
      newPage.dataset.page = state.page;
      if (opts.animate) {
        newPage.classList.add("is-entering");
        window.setTimeout(() => newPage.classList.remove("is-entering"), 420);
      } else if (samePage) {
        newPage.scrollTop = previousPageScroll;
        const actionScroll = $(".action-scroll", pageHost);
        if (actionScroll) actionScroll.scrollTop = previousActionScroll;
        const layerScroll = $(".layer-list-scroll", pageHost);
        if (layerScroll) layerScroll.scrollTop = previousLayerScroll;
      }
    }
    if (state.page === "mapping") {
      drawMappingLines();
      window.requestAnimationFrame(drawMappingLines);
      if (state.revealAdvancedLayerId) {
        const revealId = state.revealAdvancedLayerId;
        state.revealAdvancedLayerId = null;
        revealLayerRow(revealId);
      }
    }
    document.title = `${PAGE_NAMES[state.page]} · 手柄映射`;
  }

  function changePage(page) {
    if (!PAGE_NAMES[page] || page === state.page) return;
    stopWheelPreviewDomOnly();
    state.page = page;
    state.pendingAction = null;
    state.recording = false;
    state.advancedPanelOpen = false;
    state.actionCollection = null;
    state.wheel.previewing = false;
    state.vibration.testing = false;
    clearTimeout(previewTimer);
    clearTimeout(testTimer);
    renderSidebar();
    renderPage({ animate: true });
  }

  /* ------------------------------------------------------------------ */
  /* Mapping actions                                                     */
  /* ------------------------------------------------------------------ */

  function selectLayer(id) {
    if (!D.LAYER_DEFS.some((layer) => layer.id === id) || !isLayerVisible(id)) return;
    state.selectedLayer = id;
    state.pendingAction = null;
    state.recording = false;
    state.advancedPanelOpen = false;
    state.actionCollection = null;
    renderPage();
  }

  function revealLayerRow(id) {
    const list = $(".layer-list-scroll", pageHost);
    const row = id ? $(`.layer-item[data-layer="${id}"]`, pageHost) : null;
    if (!list || !row) return;
    const listRect = list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.bottom > listRect.bottom - 4) {
      list.scrollTop += rowRect.bottom - listRect.bottom + 6;
    } else if (rowRect.top < listRect.top + 4) {
      list.scrollTop -= listRect.top - rowRect.top + 6;
    }
  }

  function openActionCollection(id) {
    if (!D.ACTION_COLLECTIONS[id]) return;
    state.actionCollection = id;
    renderPage();
    const scroller = $(".action-scroll", pageHost);
    if (scroller) scroller.scrollTop = 0;
  }

  function backToActionRoot() {
    if (!state.actionCollection) return;
    state.actionCollection = null;
    renderPage();
    const scroller = $(".action-scroll", pageHost);
    if (scroller) scroller.scrollTop = 0;
  }

  function toggleAdvancedPanel() {
    if (state.page !== "mapping") return;
    state.advancedPanelOpen = !state.advancedPanelOpen;
    renderPage();
  }

  function toggleAdvancedLayer(flag) {
    if (!["comboL2R2", "comboR2L2"].includes(flag)) return;
    const next = !state.scene[flag];
    state.scene[flag] = next;
    state.advancedPanelOpen = true;
    if (next) state.revealAdvancedLayerId = flag === "comboL2R2" ? "combo-l2r2" : "combo-r2l2";
    if (!next) {
      const selected = currentLayer();
      if (selected.advancedKey === flag) {
        state.pendingAction = null;
        state.recording = false;
        ensureSelectedLayer();
      }
    }
    markDirty();
    renderPage();
    const first = flag === "comboL2R2" ? "l2" : "r2";
    const second = flag === "comboL2R2" ? "r2" : "l2";
    toast(
      `${next ? "已显示" : "已移除"}「先按住 ${V.triggerLabel(state, first)} 再按 ${V.triggerLabel(state, second)}时」配置层`,
      "info"
    );
  }

  function closeAdvancedPanelDomOnly() {
    const panel = $(".advanced-layer-panel", pageHost);
    if (panel) panel.classList.remove("is-open");
    const trigger = $(".advanced-layer-trigger", pageHost);
    if (trigger) {
      trigger.classList.remove("is-open");
      trigger.setAttribute("aria-expanded", "false");
    }
  }

  function selectKey(key) {
    if (!key) return;
    const wasRecording = state.recording;
    state.selectedKey = key;
    state.pendingAction = null;
    state.recording = false;
    state.advancedPanelOpen = false;
    state.actionCollection = null;
    renderPage();
    if (wasRecording) toast(`已录制手柄按键：${V.keyLabel(state, key)}`, "success");
  }

  function selectAction(id) {
    const layer = currentLayer();
    const allowed = D.ACTION_GROUPS[layer.kind] || [];
    if (!allowed.includes(id)) return;
    state.advancedPanelOpen = false;
    const mapping = state.layers[layer.mappingKey][state.selectedKey] || null;
    state.pendingAction = mapping === id ? null : id;
    state.recording = false;
    renderPage();
  }

  function confirmMapping() {
    const layer = currentLayer();
    const map = state.layers[layer.mappingKey];
    const mapping = map[state.selectedKey] || null;
    if (!state.pendingAction) {
      if (mapping) toast(`当前已是「${D.getAction(mapping).name}」，映射保持确认`, "info");
      else toast("请先从右侧选择一个游戏动作，再确认映射", "warn");
      return;
    }
    const actionId = state.pendingAction;
    map[state.selectedKey] = actionId;
    mirrorSceneLayerIfNeeded(layer.id);
    state.pendingAction = null;
    state.recording = false;
    markDirty();
    renderPage();
    toast(`已确认：${V.keyLabel(state, state.selectedKey)} → ${D.getAction(actionId).name}`, "success");
  }

  function clearMapping() {
    const layer = currentLayer();
    const map = state.layers[layer.mappingKey];
    const hadMapping = Boolean(map[state.selectedKey]);
    const hadPending = Boolean(state.pendingAction);
    if (!hadMapping && !hadPending) return;
    if (hadMapping) {
      delete map[state.selectedKey];
      mirrorSceneLayerIfNeeded(layer.id);
    }
    state.pendingAction = null;
    state.recording = false;
    if (hadMapping) markDirty();
    renderPage();
    toast(hadMapping ? `已清除 ${V.keyLabel(state, state.selectedKey)} 的映射` : "已取消待确认的动作", "info");
  }

  function startRecording() {
    if (state.recording) {
      cancelRecording();
      return;
    }
    state.recording = true;
    state.pendingAction = null;
    renderPage();
    toast("输入录制中：请点击手柄上的目标按键", "info");
  }

  function cancelRecording() {
    if (!state.recording) return;
    state.recording = false;
    renderPage();
    toast("已取消按键录制", "info");
  }

  function requestSave(mode) {
    const active = getActiveScheme();
    if (!active) return;

    // Device type, native mapping and other topbar globals are not scheme
    // content, so a clean workspace saves nothing and never opens the
    // "save as new" dialog.
    if (mode !== "save-close" && !state.dirty) {
      toast("当前方案没有变化", "info");
      return;
    }

    if (active.kind === "custom") {
      const hadChanges = state.dirty;
      commitActiveCustomScheme();
      renderPage();
      if (mode === "save-close") {
        showClosedOverlay({
          eyebrow: "SAVED & CLOSED",
          icon: "check",
          title: "配置已保存，窗口已关闭",
          description: `已保存到自定义方案「${active.name}」。按键映射、轮盘、场景扩展与震动高级设置已写入；重新打开后可继续编辑。`
        });
      } else {
        toast(
          hadChanges ? `已保存到「${active.name}」，保存后 1 秒内热生效` : `「${active.name}」已是最新，无需重复写入`,
          "success"
        );
      }
      return;
    }

    // The built-in default scheme can be edited, but never overwritten.
    if (!state.dirty) {
      if (mode === "save-close") {
        showClosedOverlay({
          eyebrow: "WINDOW CLOSED",
          icon: "power",
          title: "窗口已关闭",
          description: "当前是默认方案键位且没有未保存的修改；默认方案保持不变，重新打开后可继续编辑。"
        });
      } else {
        toast("当前方案没有变化", "info");
      }
      return;
    }

    const slot = nextCustomSlot();
    if (slot === null) {
      openSchemeLimitModal();
      return;
    }
    const candidate = uniqueSchemeName(customNameForSlot(slot));
    pendingSaveMode = mode;
    openModal(
      modalShell({
        tone: "warn",
        iconName: "bookmark",
        eyebrow: "DEFAULT CANNOT BE OVERWRITTEN",
        title: "当前是默认方案键位",
        body: `
          <p>默认方案可以被修改，但<b>不能保存覆盖</b>它本身。</p>
          <p>是否将当前设置保存至新的自定义方案「<b>${candidate}</b>」？保存后会自动切换到该自定义方案，默认方案保持原样。</p>
          <div class="modal-callout">${icon("info")}<span>自定义方案位：${getCustomSchemes().length} / ${CUSTOM_SCHEME_LIMIT}。保存后仍可随时在“方案管理”中改名或删除。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>继续编辑</button>
          <button class="btn btn-primary" type="button" data-op="confirm-save-as-new">${icon("save")}<span>保存至新方案</span></button>`
      }),
      { type: "default-save" }
    );
  }

  function saveMapping() {
    requestSave("save");
  }

  function confirmSaveAsNew() {
    const mode = pendingSaveMode || "save";
    pendingSaveMode = null;
    const slot = nextCustomSlot();
    if (slot === null) {
      closeModal();
      openSchemeLimitModal();
      return;
    }
    const name = uniqueSchemeName(customNameForSlot(slot));
    state.pendingAction = null;
    state.recording = false;
    const scheme = addCustomScheme(name, cloneSnapshot(), slot);
    state.activeSchemeId = scheme.id;
    state.dirty = false;
    state.tempSavedAt = null;
    setSavedSnapshot(scheme.data);
    closeModal();
    renderTopbar();
    renderSidebar();
    renderPage();
    toast(`已创建自定义方案「${name}」并切换到该方案`, "success");
    if (mode === "save-close") {
      showClosedOverlay({
        eyebrow: "SAVED & CLOSED",
        icon: "check",
        title: "配置已保存，窗口已关闭",
        description: `当前修改已保存至新的自定义方案「${name}」，默认方案键位保持原样。重新打开后可继续编辑。`
      });
    }
  }

  function summaryChips() {
    const device = V.deviceCfg(state);
    const scheme = getActiveScheme();
    return `
      <span>${icon("bookmark")} ${V.esc(scheme ? scheme.name : "默认方案键位")}</span>
      <span>${icon("layers")} 多个组合配置层</span>
      <span>${icon("gamepad")} ${V.esc(device.name)} 布局</span>
      <span>${icon("vibration")} ACT12 ${state.vibration.enabled ? "已开启" : "已关闭"}</span>
      <span>${icon("clock")} 保存后 1 秒内热生效</span>`;
  }

  function showClosedOverlay(options) {
    state.closed = true;
    closedRoot.innerHTML = V.renderClosedOverlay(Object.assign({ chips: summaryChips() }, options));
    closedRoot.classList.add("is-open");
    closedRoot.setAttribute("aria-hidden", "false");
    window.setTimeout(() => {
      const reopenButton = $('[data-op="reopen"]', closedRoot);
      if (reopenButton) reopenButton.focus({ preventScroll: true });
    }, 60);
  }

  function reopenFromOverlay() {
    state.closed = false;
    closedRoot.classList.remove("is-open");
    closedRoot.setAttribute("aria-hidden", "true");
    closedRoot.innerHTML = "";
    renderTopbar();
    renderSidebar();
    renderPage();
  }

  function saveAndClose() {
    requestSave("save-close");
  }

  function defaultCloseSummary() {
    return `
      <span>${icon("layers")} 多个组合配置层</span>
      <span>${icon("vibration")} ACT12 ${state.vibration.enabled ? "已开启" : "已关闭"}</span>
      <span>${icon("clock")} 保存后 1 秒内热生效</span>
      <span>${icon("save")} 存档导出自动备份</span>`;
  }

  /* ------------------------------------------------------------------ */
  /* Modals                                                              */
  /* ------------------------------------------------------------------ */

  function modalShell(options) {
    const tone = options.tone || "gold";
    return `
      <div class="modal-backdrop">
        <div class="modal-card tone-${tone}${options.wide ? " is-wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <button class="modal-close" type="button" data-op="close-modal" aria-label="关闭弹窗">${icon("x")}</button>
          <div class="modal-icon">${icon(options.iconName || "info")}</div>
          <span class="modal-eyebrow">${V.esc(options.eyebrow || "NOTICE")}</span>
          <h2 id="modalTitle">${V.esc(options.title)}</h2>
          <div class="modal-body">${options.body || ""}</div>
          <div class="modal-footer">${options.footer || ""}</div>
        </div>
      </div>`;
  }

  function openModal(html, context) {
    const wasOpen = modalRoot.classList.contains("is-open");
    if (!wasOpen) lastFocused = document.activeElement;
    modalContext = context || null;
    modalRoot.innerHTML = html;
    modalRoot.classList.add("is-open");
    window.setTimeout(() => {
      const preferred = $("[data-autofocus]", modalRoot) || $("button, input", modalRoot);
      if (preferred) preferred.focus({ preventScroll: true });
    }, 30);
  }

  function closeModal() {
    if (!modalRoot.classList.contains("is-open")) return;
    modalRoot.classList.remove("is-open");
    modalRoot.innerHTML = "";
    modalContext = null;
    pendingSaveMode = null;
    pendingSchemeTarget = null;
    if (lastFocused && document.contains(lastFocused) && typeof lastFocused.focus === "function") {
      lastFocused.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Scheme management: switch / new / rename / delete / backup / import */
  /* ------------------------------------------------------------------ */

  function normalizeSchemeName(value) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  }

  function truncateSchemeName(name, max) {
    const chars = Array.from(name);
    const limit = max || SCHEME_NAME_MAX;
    return chars.length > limit ? chars.slice(0, limit).join("") : name;
  }

  function validateSchemeName(name, ignoreId) {
    if (!name) return "方案名称不能为空";
    if (Array.from(name).length > SCHEME_NAME_MAX) return `方案名称最多 ${SCHEME_NAME_MAX} 个字符`;
    if (state.schemes.some((scheme) => scheme.id !== ignoreId && scheme.name === name)) {
      return "已存在同名方案，请换一个名称";
    }
    return "";
  }

  function uniqueSchemeName(base) {
    const baseName = truncateSchemeName(normalizeSchemeName(base) || "导入方案");
    const existing = new Set(state.schemes.map((scheme) => scheme.name));
    if (!existing.has(baseName)) return baseName;
    let index = 1;
    while (index < 100) {
      const suffix = index === 1 ? "（导入）" : `（导入${index}）`;
      const candidate = truncateSchemeName(baseName, SCHEME_NAME_MAX - Array.from(suffix).length) + suffix;
      if (!existing.has(candidate)) return candidate;
      index += 1;
    }
    return truncateSchemeName(`${baseName} 副本`, SCHEME_NAME_MAX);
  }

  function openSchemeLimitModal() {
    openModal(
      modalShell({
        tone: "warn",
        iconName: "lock",
        eyebrow: "SCHEME LIMIT",
        title: `自定义方案已达 ${CUSTOM_SCHEME_LIMIT} 个上限`,
        body: `
          <p>最多保留 <b>${CUSTOM_SCHEME_LIMIT}</b> 个自定义方案。请先删除一个不需要的自定义方案，再保存为新方案、新建空白方案或导入备份。</p>
          <div class="modal-callout">${icon("info")}<span>「默认方案键位」是内置基线，不计入上限，也不能被删除。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>知道了</button>
          <button class="btn btn-primary" type="button" data-op="open-scheme-manager">${icon("sliders")}<span>打开方案管理</span></button>`
      }),
      { type: "scheme-limit" }
    );
  }

  function openSchemeManager() {
    openModal(
      modalShell({
        tone: "gold",
        iconName: "bookmark",
        eyebrow: "SCHEME ARCHIVES · 默认方案 / 自定义方案",
        title: "方案管理",
        wide: true,
        body: V.renderSchemeManager(state),
        footer: `<button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>完成</button>`
      }),
      { type: "scheme-manager" }
    );
  }

  function openSwitchSchemeGuard(target) {
    const active = getActiveScheme();
    const targetName =
      target === "__new_blank__"
        ? "新建空白自定义方案"
        : (state.schemes.find((scheme) => scheme.id === target) || {}).name || "目标方案";
    openModal(
      modalShell({
        tone: "warn",
        iconName: "clock",
        eyebrow: "UNSAVED CHANGES",
        title: "当前方案有未保存修改",
        body: `
          <p>当前方案「<b>${V.esc(active.name)}</b>」还有未保存的修改。${target === "__new_blank__" ? "新建空白方案" : `切换到「${V.esc(targetName)}」`}会丢失这些修改。</p>
          <div class="modal-callout is-soft">${icon("info")}<span>${active.kind === "default" ? "默认方案本身不会被覆盖；放弃后仍回到已保存的默认键位。" : "如需保留当前修改，请先取消并保存当前自定义方案。"}</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>继续编辑</button>
          <button class="btn btn-danger-ghost" type="button" data-op="confirm-switch-scheme">放弃修改并${target === "__new_blank__" ? "新建" : "切换"}</button>`
      }),
      { type: "scheme-switch" }
    );
  }

  function createBlankScheme() {
    const slot = nextCustomSlot();
    if (slot === null) {
      openSchemeLimitModal();
      return null;
    }
    const scheme = addCustomScheme(uniqueSchemeName(customNameForSlot(slot)), makeBlankConfig(), slot);
    loadSchemeIntoWorkspace(scheme);
    renderTopbar();
    renderSidebar();
    renderPage();
    toast(`已创建空白自定义方案「${scheme.name}」，开始设置后记得保存`, "success");
    return scheme;
  }

  function completeSchemeTarget(target) {
    if (target === "__new_blank__") {
      createBlankScheme();
      return;
    }
    const scheme = state.schemes.find((item) => item.id === target);
    if (!scheme) return;
    loadSchemeIntoWorkspace(scheme);
    renderTopbar();
    renderSidebar();
    renderPage();
    toast(`已切换到「${scheme.name}」`, "info");
  }

  function requestSchemeSwitch(target) {
    if (!target || target === state.activeSchemeId) return;
    if (target === "__new_blank__") {
      if (nextCustomSlot() === null) {
        openSchemeLimitModal();
        return;
      }
    } else if (!state.schemes.some((scheme) => scheme.id === target)) {
      return;
    }
    if (state.dirty) {
      pendingSchemeTarget = target;
      openSwitchSchemeGuard(target);
      return;
    }
    completeSchemeTarget(target);
  }

  function confirmSwitchScheme() {
    const target = pendingSchemeTarget;
    pendingSchemeTarget = null;
    closeModal();
    if (target) completeSchemeTarget(target);
  }

  function openRenameSchemeModal(schemeId) {
    const scheme = state.schemes.find((item) => item.id === schemeId);
    if (!scheme || scheme.kind !== "custom") return;
    modalContext = { type: "rename-scheme", schemeId };
    openModal(
      modalShell({
        tone: "gold",
        iconName: "edit",
        eyebrow: "RENAME SCHEME",
        title: "重命名自定义方案",
        body: `
          <div class="scheme-form">
            <label class="modal-input-label" for="schemeRenameInput">方案名称</label>
            <input class="modal-input" id="schemeRenameInput" type="text" maxlength="${SCHEME_NAME_MAX}" value="${V.esc(scheme.name)}" autocomplete="off" spellcheck="false" data-autofocus>
            <div class="modal-input-meta"><span>最多 ${SCHEME_NAME_MAX} 个字符</span><span>下拉菜单中会立即更新</span></div>
            <p class="modal-error" id="schemeRenameError" role="alert"></p>
          </div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal">取消</button>
          <button class="btn btn-primary" type="button" data-op="do-rename-scheme">${icon("check")}<span>保存名称</span></button>`
      }),
      modalContext
    );
    window.setTimeout(() => {
      const input = $("#schemeRenameInput");
      if (input) {
        input.focus();
        input.select();
      }
    }, 50);
  }

  function doRenameScheme() {
    if (!modalContext || modalContext.type !== "rename-scheme") return;
    const scheme = state.schemes.find((item) => item.id === modalContext.schemeId);
    const input = $("#schemeRenameInput");
    const errorEl = $("#schemeRenameError");
    if (!scheme || !input) return;
    const name = normalizeSchemeName(input.value);
    const problem = validateSchemeName(name, scheme.id);
    if (problem) {
      if (errorEl) {
        errorEl.textContent = problem;
        errorEl.classList.add("is-visible");
      }
      input.focus();
      return;
    }
    scheme.name = name;
    closeModal();
    renderTopbar();
    renderSidebar();
    renderPage();
    toast(`已重命名为「${name}」`, "success");
  }

  function openDeleteSchemeModal(schemeId) {
    const scheme = state.schemes.find((item) => item.id === schemeId);
    if (!scheme || scheme.kind !== "custom") return;
    const active = scheme.id === state.activeSchemeId;
    modalContext = { type: "delete-scheme", schemeId };
    openModal(
      modalShell({
        tone: "warn",
        iconName: "trash",
        eyebrow: "DELETE SCHEME",
        title: `删除自定义方案「${scheme.name}」？`,
        body: `
          <p>该方案中的按键映射、轮盘、场景扩展与震动设置都会被永久删除，无法恢复。</p>
          ${active ? `<div class="modal-callout">${icon("info")}<span>这是当前正在编辑的方案。删除后将切回「默认方案键位」，未保存的修改也会丢失。</span></div>` : `<div class="modal-callout is-soft">${icon("info")}<span>当前正在编辑的是其它方案，本次删除不会改变当前工作区。</span></div>`}
          <div class="modal-callout is-soft">${icon("lock")}<span>「默认方案键位」是内置基线，不可删除。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>取消</button>
          <button class="btn btn-danger-ghost" type="button" data-op="do-delete-scheme">${icon("trash")}<span>删除方案</span></button>`
      }),
      modalContext
    );
  }

  function doDeleteScheme() {
    if (!modalContext || modalContext.type !== "delete-scheme") return;
    const scheme = state.schemes.find((item) => item.id === modalContext.schemeId);
    if (!scheme || scheme.kind !== "custom") return;
    const wasActive = scheme.id === state.activeSchemeId;
    const name = scheme.name;
    state.schemes = state.schemes.filter((item) => item.id !== scheme.id);
    closeModal();
    if (wasActive) {
      const fallback = state.schemes.find((item) => item.id === "default");
      loadSchemeIntoWorkspace(fallback);
    }
    renderTopbar();
    renderSidebar();
    renderPage();
    toast(`已删除自定义方案「${name}」`, "info");
  }

  function fnv1aHex(text) {
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  function bytesToBase64Url(bytes) {
    let binary = "";
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + chunkSize));
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64UrlToBytes(text) {
    const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  function base64UrlToUtf8(text) {
    return new TextDecoder().decode(base64UrlToBytes(text));
  }

  /* Legacy compact codec (DNF2–DNF8), kept only as historical source. Current
   * generation and import use the new encoder/decoder below; decodeBackupCode
   * no longer accepts DNF-prefixed payloads. */
  class BackupBitWriter {
    constructor() {
      this.bytes = [];
      this.current = 0;
      this.used = 0;
    }

    write(value, width) {
      if (!Number.isInteger(value) || value < 0 || value >= 2 ** width) {
        throw new Error(`无法编码备份字段（${width} 位）`);
      }
      for (let bit = 0; bit < width; bit += 1) {
        if ((value >> bit) & 1) this.current |= 1 << this.used;
        this.used += 1;
        if (this.used === 8) {
          this.bytes.push(this.current);
          this.current = 0;
          this.used = 0;
        }
      }
    }

    finish() {
      if (this.used) this.bytes.push(this.current);
      return Uint8Array.from(this.bytes);
    }
  }

  class BackupBitReader {
    constructor(bytes) {
      this.bytes = bytes;
      this.offset = 0;
    }

    read(width) {
      let value = 0;
      for (let bit = 0; bit < width; bit += 1) {
        const byteIndex = this.offset >> 3;
        if (byteIndex >= this.bytes.length) throw new Error("备份代码内容不完整，请确认已完整复制");
        if ((this.bytes[byteIndex] >> (this.offset & 7)) & 1) value |= 1 << bit;
        this.offset += 1;
      }
      return value;
    }

    ensureFinished() {
      if (Math.ceil(this.offset / 8) !== this.bytes.length) {
        throw new Error("备份代码包含无法识别的多余内容");
      }
      const remainder = this.offset % 8;
      if (remainder) {
        const unusedMask = 0xff ^ ((1 << remainder) - 1);
        if ((this.bytes[this.bytes.length - 1] & unusedMask) !== 0) {
          throw new Error("备份代码尾部位校验失败，请确认完整复制");
        }
      }
    }
  }

  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function rotateRight32(value, bits) {
    return (value >>> bits) | (value << (32 - bits));
  }

  function sha256Bytes(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const length = bytes.length;
    const total = ((length + 9 + 63) >> 6) << 6;
    const padded = new Uint8Array(total);
    padded.set(bytes);
    padded[length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(total - 8, Math.floor(length / 0x20000000), false);
    view.setUint32(total - 4, (length << 3) >>> 0, false);
    const hash = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]);
    const words = new Uint32Array(64);
    for (let offset = 0; offset < total; offset += 64) {
      for (let index = 0; index < 16; index += 1) words[index] = view.getUint32(offset + index * 4, false);
      for (let index = 16; index < 64; index += 1) {
        const a = words[index - 15];
        const b = words[index - 2];
        const s0 = rotateRight32(a, 7) ^ rotateRight32(a, 18) ^ (a >>> 3);
        const s1 = rotateRight32(b, 17) ^ rotateRight32(b, 19) ^ (b >>> 10);
        words[index] = (words[index - 16] + s0 + words[index - 7] + s1) >>> 0;
      }
      let a = hash[0];
      let b = hash[1];
      let c = hash[2];
      let d = hash[3];
      let e = hash[4];
      let f = hash[5];
      let g = hash[6];
      let h = hash[7];
      for (let index = 0; index < 64; index += 1) {
        const s1 = rotateRight32(e, 6) ^ rotateRight32(e, 11) ^ rotateRight32(e, 25);
        const choice = (e & f) ^ (~e & g);
        const temp1 = (h + s1 + choice + SHA256_K[index] + words[index]) >>> 0;
        const s0 = rotateRight32(a, 2) ^ rotateRight32(a, 13) ^ rotateRight32(a, 22);
        const majority = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (s0 + majority) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }
      hash[0] = (hash[0] + a) >>> 0;
      hash[1] = (hash[1] + b) >>> 0;
      hash[2] = (hash[2] + c) >>> 0;
      hash[3] = (hash[3] + d) >>> 0;
      hash[4] = (hash[4] + e) >>> 0;
      hash[5] = (hash[5] + f) >>> 0;
      hash[6] = (hash[6] + g) >>> 0;
      hash[7] = (hash[7] + h) >>> 0;
    }
    const output = new Uint8Array(32);
    const outView = new DataView(output.buffer);
    for (let index = 0; index < 8; index += 1) outView.setUint32(index * 4, hash[index], false);
    return output;
  }

  function hmacSha256(key, message) {
    let normalizedKey = key instanceof Uint8Array ? key : new Uint8Array(key);
    if (normalizedKey.length > 64) normalizedKey = sha256Bytes(normalizedKey);
    const innerPad = new Uint8Array(64);
    const outerPad = new Uint8Array(64);
    for (let index = 0; index < 64; index += 1) {
      const byte = normalizedKey[index] || 0;
      innerPad[index] = byte ^ 0x36;
      outerPad[index] = byte ^ 0x5c;
    }
    const innerInput = new Uint8Array(64 + message.length);
    innerInput.set(innerPad);
    innerInput.set(message, 64);
    const innerHash = sha256Bytes(innerInput);
    const outerInput = new Uint8Array(64 + innerHash.length);
    outerInput.set(outerPad);
    outerInput.set(innerHash, 64);
    return sha256Bytes(outerInput);
  }

  function encodeBackupBase91(bytes) {
    let buffer = 0;
    let bits = 0;
    let output = "";
    for (const byte of bytes) {
      buffer |= byte << bits;
      bits += 8;
      if (bits > 13) {
        let value = buffer & 8191;
        if (value > 88) {
          buffer >>>= 13;
          bits -= 13;
        } else {
          value = buffer & 16383;
          buffer >>>= 14;
          bits -= 14;
        }
        output += NEW_BACKUP_ALPHABET[value % 91] + NEW_BACKUP_ALPHABET[Math.floor(value / 91)];
      }
    }
    if (bits > 0) {
      output += NEW_BACKUP_ALPHABET[buffer % 91];
      if (bits > 7 || buffer > 90) output += NEW_BACKUP_ALPHABET[Math.floor(buffer / 91)];
    }
    return output;
  }

  function decodeBackupBase91(text) {
    let buffer = 0;
    let bits = 0;
    let value = -1;
    const output = [];
    for (const char of text) {
      const index = NEW_BACKUP_ALPHABET_INDEX.get(char);
      if (index === undefined) throw new Error("备份码格式不正确或校验失败，请确认完整复制");
      if (value < 0) {
        value = index;
      } else {
        value += index * 91;
        buffer |= value << bits;
        bits += (value & 8191) > 88 ? 13 : 14;
        while (bits > 7) {
          output.push(buffer & 0xff);
          buffer >>>= 8;
          bits -= 8;
        }
        value = -1;
      }
    }
    if (value !== -1) output.push((buffer | (value << bits)) & 0xff);
    return Uint8Array.from(output);
  }

  function encodeDiscrete(value, min, max, step) {
    const numeric = Number(value);
    const steps = Math.round((max - min) / step);
    const normalized = Number.isFinite(numeric) ? Math.round((numeric - min) / step) : 0;
    return Math.max(0, Math.min(steps, normalized));
  }

  function decodeDiscrete(index, min, step) {
    return min + index * step;
  }

  function newBackupLayerEntries(map) {
    return BACKUP_BUTTON_KEYS
      .filter((key) => Object.prototype.hasOwnProperty.call(map, key) && map[key])
      .map((key) => ({ key, actionId: map[key], keyIndex: BACKUP_BUTTON_INDEX.get(key) }));
  }

  function newBackupSameLayer(entries, defaultMapping) {
    const defaultKeys = Object.keys(defaultMapping).filter((key) => defaultMapping[key]);
    return entries.length === defaultKeys.length && entries.every((entry) => defaultMapping[entry.key] === entry.actionId);
  }

  function newBackupSameFields(config, defaults) {
    return Object.keys(defaults).every((field) => {
      const expected = defaults[field];
      return typeof expected === "number" ? Number(config[field]) === expected : config[field] === expected;
    });
  }

  function newBackupSameWheelSlots(slots, defaults) {
    return (
      Array.isArray(slots) &&
      slots.length === 8 &&
      slots.every((id, index) => (id == null || id === "" ? null : id) === (defaults[index] == null ? null : defaults[index]))
    );
  }

  function encodeNewBackupWithName(payload, nameBytes) {
    const config = payload.c;
    const strengthIndex = D.STRENGTH_LEVELS.findIndex((level) => level.id === config.vibration.strength);
    if (strengthIndex < 0) throw new Error("当前配置包含无法识别的震动强度");
    const flags =
      NEW_BACKUP_HEADER_TAG |
      (config.engine === "classic" ? 1 : 0) |
      (config.vibration.enabled ? 2 : 0) |
      ((strengthIndex & 3) << 2);
    const writer = new BackupBitWriter();
    const layerPlans = D.LAYER_DEFS.map((def) => {
      const map = config.layers[def.mappingKey] || {};
      const entries = newBackupLayerEntries(map);
      entries.forEach((entry) => {
        if (!BACKUP_ACTION_INDEX.has(entry.actionId)) throw new Error("当前配置包含无法编码的游戏动作");
      });
      if (entries.length === 0) return { def, map, entries, mode: 1 };
      if (newBackupSameLayer(entries, def.defaultMapping)) return { def, map, entries, mode: 0 };
      const sparseBits = 17 + entries.length * 7;
      return { def, map, entries, mode: sparseBits <= 119 ? 2 : 3 };
    });
    const uniformLayerMode = layerPlans.every((plan) => plan.mode === layerPlans[0].mode);
    writer.write(uniformLayerMode ? 1 : 0, 1);
    if (uniformLayerMode) {
      writer.write(layerPlans[0].mode, 2);
    } else {
      layerPlans.forEach((plan) => writer.write(plan.mode, 2));
    }
    layerPlans.forEach((plan) => {
      if (plan.mode === 0 || plan.mode === 1) return;
      if (plan.mode === 2) {
        let mask = 0;
        plan.entries.forEach((entry) => { mask |= 1 << entry.keyIndex; });
        writer.write(mask, 17);
        plan.entries.forEach((entry) => writer.write(BACKUP_ACTION_INDEX.get(entry.actionId), 7));
      } else {
        const byKey = new Map(plan.entries.map((entry) => [entry.key, entry.actionId]));
        BACKUP_BUTTON_KEYS.forEach((key) => {
          if (!byKey.has(key)) {
            writer.write(88, 7);
            return;
          }
          writer.write(BACKUP_ACTION_INDEX.get(byKey.get(key)), 7);
        });
      }
    });

    const wheel = config.wheel || {};
    TRIGGER_ORDER.forEach((key) => writer.write(wheel.triggers && wheel.triggers[key] ? 1 : 0, 1));
    if (!TRIGGER_ORDER.some((key) => wheel.triggers && wheel.triggers[key])) {
      throw new Error("当前轮盘入口全部关闭，无法生成备份码");
    }
    TRIGGER_ORDER.forEach((key) => {
      const defaults = (D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER && D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER[key]) || D.DEFAULT_WHEEL_SLOTS;
      const slots = wheel.slotsByTrigger && Array.isArray(wheel.slotsByTrigger[key]) ? wheel.slotsByTrigger[key] : null;
      if (!Array.isArray(slots) || slots.length !== 8) throw new Error("当前轮盘配置缺少完整的方向映射");
      if (newBackupSameWheelSlots(slots, defaults)) {
        writer.write(0, 1);
        return;
      }
      writer.write(1, 1);
      slots.forEach((id) => {
        if (id == null || id === "") {
          writer.write(BACKUP_EMPTY_WHEEL_INDEX_V6, 6);
          return;
        }
        if (!BACKUP_WHEEL_INDEX.has(id)) throw new Error("当前轮盘配置包含无法编码的功能");
        writer.write(BACKUP_WHEEL_INDEX.get(id), 6);
      });
    });

    const stick = wheel.stick || {};
    if (newBackupSameFields(stick, DEFAULT_STICK)) {
      writer.write(0, 1);
    } else {
      writer.write(1, 1);
      writer.write(stick.sprint ? 1 : 0, 1);
      writer.write(stick.mouse ? 1 : 0, 1);
      writer.write(stick.l3r3 ? 1 : 0, 1);
      writer.write(encodeDiscrete(stick.deadzone, 0, 40, 1), 6);
      writer.write(encodeDiscrete(stick.run, 30, 100, 1), 7);
      writer.write(encodeDiscrete(stick.interval, 20, 250, 5), 6);
      writer.write(encodeDiscrete(stick.click, 20, 200, 1), 8);
      writer.write(encodeDiscrete(stick.mouseSpeed, 10, 100, 5), 5);
    }

    const scene = config.scene || {};
    if (newBackupSameFields(scene, DEFAULT_SCENE)) {
      writer.write(0, 1);
    } else {
      writer.write(1, 1);
      BACKUP_SCENE_FLAGS.forEach((field) => writer.write(scene[field] ? 1 : 0, 1));
      writer.write(encodeDiscrete(scene.wxhbWindow, 120, 400, 10), 5);
      writer.write(encodeDiscrete(scene.overlayOpacity, 20, 100, 1), 7);
      writer.write(scene.overlayPosition === "bottom" ? 1 : 0, 1);
      BACKUP_QUICK_FLAGS.forEach((field) => writer.write(scene[field] ? 1 : 0, 1));
      writer.write(encodeDiscrete(scene.overlayScale, 40, 100, 1), 7);
    }

    const fields = writer.finish();
    const body = new Uint8Array(2 + nameBytes.length + fields.length);
    body[0] = flags;
    body[1] = nameBytes.length;
    body.set(nameBytes, 2);
    body.set(fields, 2 + nameBytes.length);
    const tag = hmacSha256(NEW_BACKUP_KEY, body).subarray(0, NEW_BACKUP_TAG_BYTES);
    const bytes = new Uint8Array(body.length + tag.length);
    bytes.set(body);
    bytes.set(tag, body.length);
    return encodeBackupBase91(bytes);
  }

  function encodeNewBackup(payload) {
    const nameBytes = new TextEncoder().encode(payload.n || "默认方案键位");
    if (nameBytes.length > 80) throw new Error("方案名称过长，无法编码备份");
    const withName = encodeNewBackupWithName(payload, nameBytes);
    if (withName.length <= NEW_BACKUP_MAX_CHARS || nameBytes.length === 0) return withName;
    return encodeNewBackupWithName(payload, new Uint8Array(0));
  }

  function decodeNewBackup(compact) {
    if (!compact) throw new Error("备份码格式不正确或校验失败，请确认完整复制");
    let bytes = null;
    try {
      bytes = decodeBackupBase91(compact);
    } catch {
      throw new Error("备份码格式不正确或校验失败，请确认完整复制");
    }
    if (bytes.length < 2 + NEW_BACKUP_TAG_BYTES) throw new Error("备份码内容不完整，请确认已完整复制");
    const body = bytes.subarray(0, bytes.length - NEW_BACKUP_TAG_BYTES);
    const tag = bytes.subarray(bytes.length - NEW_BACKUP_TAG_BYTES);
    const expectedTag = hmacSha256(NEW_BACKUP_KEY, body).subarray(0, NEW_BACKUP_TAG_BYTES);
    let diff = 0;
    for (let index = 0; index < NEW_BACKUP_TAG_BYTES; index += 1) diff |= tag[index] ^ expectedTag[index];
    if (diff !== 0) throw new Error("备份码校验失败：内容可能被修改，或不是由本工具生成");

    const flags = body[0];
    if ((flags & 0xf0) !== NEW_BACKUP_HEADER_TAG) throw new Error("备份码格式不正确或版本无法识别");
    const strengthIndex = (flags >> 2) & 3;
    if (strengthIndex >= D.STRENGTH_LEVELS.length) throw new Error("备份内容包含无法识别的震动强度");
    const nameLength = body[1];
    if (nameLength > 80 || body.length < 2 + nameLength) throw new Error("备份码内容不完整，请确认已完整复制");
    let name = "";
    try {
      name = new TextDecoder("utf-8", { fatal: true }).decode(body.subarray(2, 2 + nameLength));
    } catch {
      throw new Error("备份码中的方案名称无法解析");
    }
    if (Array.from(name).length > SCHEME_NAME_MAX) throw new Error("备份码中的方案名称超出长度限制");

    const reader = new BackupBitReader(body.subarray(2 + nameLength));
    const layers = {};
    const uniformLayerMode = reader.read(1) === 1;
    const layerModes = [];
    if (uniformLayerMode) {
      const sharedLayerMode = reader.read(2);
      for (let index = 0; index < D.LAYER_DEFS.length; index += 1) layerModes.push(sharedLayerMode);
    } else {
      for (let index = 0; index < D.LAYER_DEFS.length; index += 1) layerModes.push(reader.read(2));
    }
    D.LAYER_DEFS.forEach((def, layerIndex) => {
      const mode = layerModes[layerIndex];
      if (mode === 0) {
        layers[def.mappingKey] = D.cloneMapping(def.defaultMapping);
        return;
      }
      if (mode === 1) {
        layers[def.mappingKey] = {};
        return;
      }
      const map = {};
      if (mode === 2) {
        const mask = reader.read(17);
        for (let index = 0; index < BACKUP_BUTTON_KEYS.length; index += 1) {
          if (!((mask >> index) & 1)) continue;
          const actionIndex = reader.read(7);
          if (actionIndex >= BACKUP_ACTIONS.length) throw new Error("备份码包含无法识别的游戏动作");
          map[BACKUP_BUTTON_KEYS[index]] = BACKUP_ACTIONS[actionIndex];
        }
      } else {
        for (let index = 0; index < BACKUP_BUTTON_KEYS.length; index += 1) {
          const actionIndex = reader.read(7);
          if (actionIndex === 88) continue;
          if (actionIndex >= BACKUP_ACTIONS.length) throw new Error("备份码包含无法识别的游戏动作");
          map[BACKUP_BUTTON_KEYS[index]] = BACKUP_ACTIONS[actionIndex];
        }
      }
      layers[def.mappingKey] = map;
    });

    const triggers = {};
    let triggerCount = 0;
    TRIGGER_ORDER.forEach((key) => {
      triggers[key] = reader.read(1) === 1;
      if (triggers[key]) triggerCount += 1;
    });
    if (!triggerCount) throw new Error("备份码中的轮盘入口全部关闭，无法导入");

    const slotsByTrigger = {};
    TRIGGER_ORDER.forEach((key) => {
      const defaults = (D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER && D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER[key]) || D.DEFAULT_WHEEL_SLOTS;
      if (reader.read(1) === 0) {
        slotsByTrigger[key] = defaults.slice();
        return;
      }
      const slots = [];
      for (let index = 0; index < 8; index += 1) {
        const functionIndex = reader.read(6);
        if (functionIndex === BACKUP_EMPTY_WHEEL_INDEX_V6) {
          slots.push(null);
          continue;
        }
        if (functionIndex >= BACKUP_WHEEL_IDS.length) throw new Error("备份码包含无法识别的轮盘功能");
        slots.push(BACKUP_WHEEL_IDS[functionIndex]);
      }
      slotsByTrigger[key] = slots;
    });

    let stick = null;
    if (reader.read(1) === 0) {
      stick = { ...DEFAULT_STICK };
    } else {
      stick = {
        sprint: reader.read(1) === 1,
        mouse: reader.read(1) === 1,
        l3r3: reader.read(1) === 1
      };
      stick.deadzone = decodeDiscrete(reader.read(6), 0, 1);
      stick.run = decodeDiscrete(reader.read(7), 30, 1);
      stick.interval = decodeDiscrete(reader.read(6), 20, 5);
      stick.click = decodeDiscrete(reader.read(8), 20, 1);
      stick.mouseSpeed = decodeDiscrete(reader.read(5), 10, 5);
    }

    let scene = null;
    if (reader.read(1) === 0) {
      scene = { ...DEFAULT_SCENE };
    } else {
      scene = {};
      BACKUP_SCENE_FLAGS.forEach((field) => {
        scene[field] = reader.read(1) === 1;
      });
      scene.wxhbWindow = decodeDiscrete(reader.read(5), 120, 10);
      scene.overlayOpacity = decodeDiscrete(reader.read(7), 20, 1);
      scene.overlayPosition = reader.read(1) === 1 ? "bottom" : "top";
      BACKUP_QUICK_FLAGS.forEach((field) => {
        scene[field] = reader.read(1) === 1;
      });
      scene.overlayScale = decodeDiscrete(reader.read(7), 40, 1);
    }
    reader.ensureFinished();

    return {
      v: 1,
      n: name,
      c: {
        engine: flags & 1 ? "classic" : "v2",
        layers,
        wheel: { triggers, slotsByTrigger, stick },
        scene,
        vibration: { enabled: Boolean(flags & 2), strength: D.STRENGTH_LEVELS[strengthIndex].id }
      }
    };
  }

  function normalizeWheelSlots(sourceSlots, defaults, allowEmpty = false) {
    const validIds = new Set(D.WHEEL_FUNCTIONS.map((item) => item.id));
    const fallbackSlots = Array.isArray(defaults) && defaults.length === 8 ? defaults : D.DEFAULT_WHEEL_SLOTS;
    const raw = Array.isArray(sourceSlots) ? sourceSlots : [];
    return Array.from({ length: 8 }, (_, index) => {
      const source = raw[index];
      if (allowEmpty && (source === null || source === "")) return null;
      const candidate = BACKUP2_WHEEL_MIGRATION[source] || source;
      if (validIds.has(candidate)) return candidate;
      const preferred = fallbackSlots[index];
      if (validIds.has(preferred)) return preferred;
      return D.WHEEL_FUNCTIONS[index % D.WHEEL_FUNCTIONS.length]?.id || D.DEFAULT_WHEEL_SLOTS[index];
    });
  }

  function normalizeWheelSlotsByTrigger(wheel, defaultsByTrigger, allowEmpty = false) {
    const result = {};
    TRIGGER_ORDER.forEach((key) => {
      const fallback =
        defaultsByTrigger && Array.isArray(defaultsByTrigger[key])
          ? defaultsByTrigger[key]
          : (D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER && D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER[key]) || D.DEFAULT_WHEEL_SLOTS;
      let source = null;
      if (wheel && wheel.slotsByTrigger && Array.isArray(wheel.slotsByTrigger[key])) source = wheel.slotsByTrigger[key];
      else if (wheel && Array.isArray(wheel.slots)) source = wheel.slots;
      // When an old archive carries no wheel grid at all, use the trigger's
      // defaults verbatim, including intentionally blank directions. Passing
      // an empty source through normalizeWheelSlots would treat a null
      // default as invalid and fill the slot with an arbitrary function.
      result[key] = Array.isArray(source)
        ? normalizeWheelSlots(source, fallback, allowEmpty)
        : fallback.slice();
    });
    return result;
  }

  function encodeCompactBackup(payload) {
    const config = payload.c;
    const strengthIndex = D.STRENGTH_LEVELS.findIndex((level) => level.id === config.vibration.strength);
    // Device type and native mapping are topbar-global and never scheme
    // content. Their legacy bit slots stay present in DNF8 for compatibility
    // with existing codes, but new backups always write a neutral 0 there.
    const flags =
      0 |
      (config.engine === "classic" ? 4 : 0) |
      0 |
      (config.vibration.enabled ? 16 : 0) |
      ((strengthIndex < 0 ? 1 : strengthIndex) << 5);
    const nameBytes = new TextEncoder().encode(payload.n || "默认方案键位");
    if (nameBytes.length > 80) throw new Error("方案名称过长，无法编码备份");

    const writer = new BackupBitWriter();
    D.LAYER_DEFS.forEach((def) => {
      const map = config.layers[def.mappingKey] || {};
      const entries = BACKUP_BUTTON_KEYS.filter((key) => Object.prototype.hasOwnProperty.call(map, key) && map[key]);
      writer.write(entries.length, 5);
      entries.forEach((key) => {
        const actionId = map[key];
        if (!BACKUP_ACTION_INDEX.has(actionId)) throw new Error("当前配置包含无法编码的游戏动作");
        writer.write(BACKUP_BUTTON_INDEX.get(key), 5);
        writer.write(BACKUP_ACTION_INDEX.get(actionId), 7);
      });
    });

    TRIGGER_ORDER.forEach((key) => writer.write(config.wheel.triggers[key] ? 1 : 0, 1));
    TRIGGER_ORDER.forEach((key) => {
      const slots =
        config.wheel.slotsByTrigger && Array.isArray(config.wheel.slotsByTrigger[key])
          ? config.wheel.slotsByTrigger[key]
          : config.wheel.slots;
      if (!Array.isArray(slots) || slots.length !== 8) throw new Error("当前轮盘配置缺少完整的方向映射");
      slots.forEach((id) => {
        if (id == null || id === "") {
          writer.write(BACKUP_EMPTY_WHEEL_INDEX_V6, 6);
          return;
        }
        if (!BACKUP_WHEEL_INDEX.has(id)) throw new Error("当前轮盘配置包含无法编码的功能");
        writer.write(BACKUP_WHEEL_INDEX.get(id), 6);
      });
    });
    writer.write(config.wheel.stick.sprint ? 1 : 0, 1);
    writer.write(config.wheel.stick.mouse ? 1 : 0, 1);
    writer.write(config.wheel.stick.l3r3 ? 1 : 0, 1);
    writer.write(encodeDiscrete(config.wheel.stick.deadzone, 0, 40, 1), 6);
    writer.write(encodeDiscrete(config.wheel.stick.run, 30, 100, 1), 7);
    writer.write(encodeDiscrete(config.wheel.stick.interval, 20, 250, 5), 6);
    writer.write(encodeDiscrete(config.wheel.stick.click, 20, 200, 1), 8);
    writer.write(encodeDiscrete(config.wheel.stick.mouseSpeed, 10, 100, 5), 5);

    BACKUP_SCENE_FLAGS.forEach((field) => writer.write(config.scene[field] ? 1 : 0, 1));
    writer.write(encodeDiscrete(config.scene.wxhbWindow, 120, 400, 10), 5);
    writer.write(encodeDiscrete(config.scene.overlayOpacity, 20, 100, 1), 7);
    writer.write(config.scene.overlayPosition === "bottom" ? 1 : 0, 1);
    BACKUP_QUICK_FLAGS.forEach((field) => writer.write(config.scene[field] ? 1 : 0, 1));
    writer.write(encodeDiscrete(config.scene.overlayScale, 40, 100, 1), 7);

    const fields = writer.finish();
    const bytes = new Uint8Array(2 + nameBytes.length + fields.length);
    bytes[0] = flags;
    bytes[1] = nameBytes.length;
    bytes.set(nameBytes, 2);
    bytes.set(fields, 2 + nameBytes.length);
    return bytesToBase64Url(bytes);
  }

  function decodeCompactBackup(compact, version) {
    const prefix = `DNF${version}.`;
    const body = compact.slice(prefix.length);
    if (!/^[A-Za-z0-9_-]+$/.test(body) || body.length % 4 === 1) {
      throw new Error(`备份代码格式不正确，请确认已完整复制 ${prefix} 之后的精简内容`);
    }
    let bytes = null;
    try {
      bytes = base64UrlToBytes(body);
    } catch {
      throw new Error("备份代码无法解码，请确认完整复制");
    }
    if (bytesToBase64Url(bytes) !== body) throw new Error("备份代码格式不正确，请确认完整复制");
    if (bytes.length < 2) throw new Error("备份代码内容不完整，请确认已完整复制");

    const flags = bytes[0];
    if (flags & 0x80) throw new Error("不支持的备份版本，或备份内容缺失");
    const deviceIndex = flags & 3;
    if (deviceIndex >= BACKUP_DEVICES.length) throw new Error("备份内容包含无法识别的手柄类型");
    const strengthIndex = (flags >> 5) & 3;
    if (strengthIndex >= D.STRENGTH_LEVELS.length) throw new Error("备份内容包含无法识别的震动强度");

    const nameLength = bytes[1];
    if (nameLength > 80 || bytes.length < 2 + nameLength) throw new Error("备份内容不完整，请确认已完整复制");
    let name = "";
    try {
      name = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(2, 2 + nameLength));
    } catch {
      throw new Error("备份内容中的方案名称无法解析");
    }
    if (Array.from(name).length > SCHEME_NAME_MAX) throw new Error("备份内容中的方案名称超出长度限制");

    const reader = new BackupBitReader(bytes.subarray(2 + nameLength));
    const actionWidth = version >= 3 ? 7 : 6;
    const wheelWidth = version >= 6 ? 6 : version >= 3 ? 5 : 4;
    const actionLimit = version >= 3 ? BACKUP_ACTIONS.length : BACKUP2_ACTION_COUNT;
    const wheelIds = version >= 6 ? BACKUP_WHEEL_IDS : version >= 3 ? BACKUP_WHEEL_IDS_V5 : BACKUP2_WHEEL_IDS;
    const layers = {};
    D.LAYER_DEFS.forEach((def) => {
      const count = reader.read(5);
      if (count > BACKUP_BUTTON_KEYS.length) throw new Error("备份内容包含无法识别的按键数量");
      const map = {};
      for (let index = 0; index < count; index += 1) {
        const keyIndex = reader.read(5);
        const actionIndex = reader.read(actionWidth);
        if (keyIndex >= BACKUP_BUTTON_KEYS.length || actionIndex >= actionLimit) {
          throw new Error("备份内容包含无法识别的按键或动作");
        }
        const key = BACKUP_BUTTON_KEYS[keyIndex];
        if (Object.prototype.hasOwnProperty.call(map, key)) throw new Error("备份内容包含重复的按键映射");
        map[key] = BACKUP_ACTIONS[actionIndex];
      }
      layers[def.mappingKey] = map;
    });

    const triggers = {};
    let triggerCount = 0;
    TRIGGER_ORDER.forEach((key) => {
      triggers[key] = reader.read(1) === 1;
      if (triggers[key]) triggerCount += 1;
    });
    if (!triggerCount) throw new Error("备份内容中的轮盘入口全部关闭，无法导入");

    const slotsByTrigger = {};
    if (version >= 4) {
      const allowEmpty = version >= 5;
      const emptyIndex = version >= 6 ? BACKUP_EMPTY_WHEEL_INDEX_V6 : BACKUP_EMPTY_WHEEL_INDEX_V5;
      TRIGGER_ORDER.forEach((triggerKey) => {
        const rawSlots = [];
        for (let index = 0; index < 8; index += 1) {
          const functionIndex = reader.read(wheelWidth);
          if (allowEmpty && functionIndex === emptyIndex) {
            rawSlots.push(null);
            continue;
          }
          if (functionIndex >= wheelIds.length) throw new Error("备份内容包含无法识别的轮盘功能");
          const functionId = wheelIds[functionIndex];
          rawSlots.push(functionId);
        }
        slotsByTrigger[triggerKey] = normalizeWheelSlots(rawSlots, D.DEFAULT_WHEEL_SLOTS, allowEmpty);
      });
    } else {
      const rawSlots = [];
      for (let index = 0; index < 8; index += 1) {
        const functionIndex = reader.read(wheelWidth);
        if (functionIndex >= wheelIds.length) throw new Error("备份内容包含无法识别的轮盘功能");
        const functionId = wheelIds[functionIndex];
        rawSlots.push(functionId);
      }
      if (version === 3) {
        rawSlots.forEach((id) => {
          if (!BACKUP_WHEEL_INDEX_V5.has(id)) throw new Error("备份内容包含无法识别的轮盘功能");
        });
      }
      const slots = normalizeWheelSlots(rawSlots, D.DEFAULT_WHEEL_SLOTS);
      TRIGGER_ORDER.forEach((triggerKey) => {
        slotsByTrigger[triggerKey] = slots.slice();
      });
    }

    const stick = {
      sprint: reader.read(1) === 1,
      mouse: reader.read(1) === 1,
      l3r3: reader.read(1) === 1
    };
    stick.deadzone = decodeDiscrete(reader.read(6), 0, 1);
    stick.run = decodeDiscrete(reader.read(7), 30, 1);
    stick.interval = decodeDiscrete(reader.read(6), 20, 5);
    stick.click = decodeDiscrete(reader.read(8), 20, 1);
    stick.mouseSpeed = decodeDiscrete(reader.read(5), 10, 5);

    const scene = {};
    BACKUP_SCENE_FLAGS.forEach((field) => {
      scene[field] = reader.read(1) === 1;
    });
    scene.wxhbWindow = decodeDiscrete(reader.read(5), 120, 10);
    scene.overlayOpacity = decodeDiscrete(reader.read(7), 20, 1);
    if (version >= 7) {
      scene.overlayPosition = reader.read(1) === 1 ? "bottom" : "top";
      BACKUP_QUICK_FLAGS.forEach((field) => {
        scene[field] = reader.read(1) === 1;
      });
    } else {
      scene.overlayPosition = "top";
      BACKUP_QUICK_FLAGS.forEach((field) => {
        scene[field] = false;
      });
    }
    scene.overlayScale = version >= 8 ? decodeDiscrete(reader.read(7), 40, 1) : 70;
    reader.ensureFinished();

    return {
      v: version,
      n: name,
      c: {
        device: BACKUP_DEVICES[deviceIndex],
        engine: flags & 4 ? "classic" : "v2",
        native: Boolean(flags & 8),
        layers,
        wheel: { triggers, slotsByTrigger, stick },
        scene,
        vibration: { enabled: Boolean(flags & 16), strength: D.STRENGTH_LEVELS[strengthIndex].id }
      }
    };
  }

  function createBackupCode() {
    const active = getActiveScheme();
    const payload = { v: 1, n: active ? active.name : "默认方案键位", c: cloneSnapshot() };
    return encodeNewBackup(payload);
  }

  function decodeLegacyBackupCode(compact) {
    const parts = compact.split(".");
    if (parts.length !== 3 || parts[0] !== "DNF1") throw new Error("备份代码格式不正确，应以 DNF1. 开头");
    const checksum = parts[1];
    const body = parts[2];
    if (!/^[0-9a-f]{8}$/i.test(checksum) || !/^[A-Za-z0-9_-]+$/.test(body)) {
      throw new Error("备份代码格式不正确，请确认完整复制");
    }
    let json = "";
    try {
      json = base64UrlToUtf8(body);
    } catch {
      throw new Error("备份代码无法解码，请确认完整复制");
    }
    if (fnv1aHex(json) !== checksum.toLowerCase()) {
      throw new Error("备份代码校验失败：内容可能不完整或被修改");
    }
    let payload = null;
    try {
      payload = JSON.parse(json);
    } catch {
      throw new Error("备份内容无法解析");
    }
    if (!payload || payload.v !== 1 || !payload.c || typeof payload.c !== "object") {
      throw new Error("不支持的备份版本，或备份内容缺失");
    }
    return payload;
  }

  function decodeBackupCode(raw) {
    const compact = String(raw == null ? "" : raw).replace(/\s+/g, "");
    return decodeNewBackup(compact);
  }

  function sanitizeImportedConfig(raw) {
    const defaults = makeDefaultConfig();
    const source = raw && typeof raw === "object" ? raw : {};
    const config = {
      engine: ["v2", "classic"].includes(source.engine) ? source.engine : defaults.engine,
      layers: {},
      wheel: { triggers: {}, slotsByTrigger: {}, stick: {} },
      scene: {},
      vibration: { enabled: true, strength: "medium" }
    };
    const layersSource = source.layers && typeof source.layers === "object" ? source.layers : {};
    D.LAYER_DEFS.forEach((def) => {
      const map = {};
      const rawMap = layersSource[def.mappingKey];
      if (rawMap && typeof rawMap === "object") {
        Object.keys(rawMap).forEach((key) => {
          const actionId = ACTION_ID_ALIASES[rawMap[key]] || rawMap[key];
          if (!VALID_BUTTON_KEYS.has(key)) return;
          if (typeof actionId !== "string" || !Object.prototype.hasOwnProperty.call(D.ACTION_LIBRARY, actionId)) return;
          const allowed = (D.ACTION_GROUPS[def.kind] || []).includes(actionId);
          if (allowed) map[key] = actionId;
        });
      }
      config.layers[def.mappingKey] = map;
    });
    const wheelSource = source.wheel && typeof source.wheel === "object" ? source.wheel : {};
    TRIGGER_ORDER.forEach((key) => {
      config.wheel.triggers[key] =
        wheelSource.triggers && typeof wheelSource.triggers[key] === "boolean"
          ? wheelSource.triggers[key]
          : defaults.wheel.triggers[key];
    });
    if (!TRIGGER_ORDER.some((key) => config.wheel.triggers[key])) Object.assign(config.wheel.triggers, defaults.wheel.triggers);
    config.wheel.slotsByTrigger = normalizeWheelSlotsByTrigger(wheelSource, defaults.wheel.slotsByTrigger, true);
    const stickSource = wheelSource.stick && typeof wheelSource.stick === "object" ? wheelSource.stick : {};
    Object.keys(DEFAULT_STICK).forEach((field) => {
      if (typeof DEFAULT_STICK[field] === "boolean") {
        config.wheel.stick[field] = typeof stickSource[field] === "boolean" ? stickSource[field] : defaults.wheel.stick[field];
      } else {
        const def = D.PARAM_FIELDS[field];
        const rawValue = Number(stickSource[field]);
        config.wheel.stick[field] = Number.isFinite(rawValue)
          ? Math.max(def.min, Math.min(def.max, rawValue))
          : defaults.wheel.stick[field];
      }
    });
    const sceneSource = source.scene && typeof source.scene === "object" ? source.scene : {};
    Object.keys(DEFAULT_SCENE).forEach((field) => {
      if (field === "overlayOpacity") {
        const rawValue = Number(sceneSource[field]);
        config.scene[field] = Number.isFinite(rawValue) ? Math.max(20, Math.min(100, rawValue)) : defaults.scene[field];
      } else if (field === "overlayScale") {
        const rawValue = Number(sceneSource[field]);
        config.scene[field] = Number.isFinite(rawValue) ? Math.max(40, Math.min(100, rawValue)) : defaults.scene[field];
      } else if (field === "wxhbWindow") {
        const def = D.PARAM_FIELDS.wxhbWindow;
        const rawValue = Number(sceneSource[field]);
        config.scene[field] = Number.isFinite(rawValue)
          ? Math.max(def.min, Math.min(def.max, rawValue))
          : defaults.scene[field];
      } else if (field === "overlayPosition") {
        config.scene[field] = ["top", "bottom"].includes(sceneSource[field]) ? sceneSource[field] : defaults.scene[field];
      } else {
        config.scene[field] = typeof sceneSource[field] === "boolean" ? sceneSource[field] : defaults.scene[field];
      }
    });
    const vibrationSource = source.vibration && typeof source.vibration === "object" ? source.vibration : {};
    config.vibration.enabled = typeof vibrationSource.enabled === "boolean" ? vibrationSource.enabled : true;
    config.vibration.strength = D.STRENGTH_LEVELS.some((level) => level.id === vibrationSource.strength)
      ? vibrationSource.strength
      : "medium";
    if (!config.scene.autoSwitch) {
      config.layers.dungeon = JSON.parse(JSON.stringify(config.layers.town));
    }
    return config;
  }

  function openBackupModal() {
    const active = getActiveScheme();
    const code = createBackupCode();
    openModal(
      modalShell({
        tone: "gold",
        iconName: "save",
        eyebrow: "BACKUP CURRENT SCHEME",
        title: "备份当前方案",
        wide: true,
        body: `
          <p>下面是一串精简的可移植备份代码，包含当前方案的全部配置内容（不含顶栏的手柄类型与原生映射）。在另一台机器的同一版本中打开“导入方案”并粘贴，即可还原为新的自定义方案。</p>
          <div class="backup-code-head"><span>备份代码 · ${V.esc(active ? active.name : "当前方案")}</span><small>${code.length} 字符 · 紧凑编码 · 内置校验</small></div>
          <textarea class="backup-code" id="backupCode" rows="6" readonly spellcheck="false" aria-label="备份代码">${V.esc(code)}</textarea>
      <div class="modal-callout is-soft">${icon("info")}<span>包含：全部配置层映射、轮盘槽位与触发入口、摇杆手感、场景扩展、快捷菜单、浮层位置 / 透明度 / 双击窗口、ACT12 震动强度${state.dirty ? "；当前还有未保存修改，备份会一并包含当前工作区内容" : ""}。手柄类型与原生映射属于顶栏全局设置，不写入方案。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal">关闭</button>
          <button class="btn btn-primary" type="button" data-op="copy-backup-code" data-autofocus>${icon("copy")}<span>复制备份代码</span></button>`
      }),
      { type: "backup" }
    );
  }

  async function copyBackupCode() {
    const textarea = $("#backupCode");
    if (!textarea) return;
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(textarea.value);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      textarea.focus();
      textarea.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
    }
    if (copied) toast("备份代码已复制到剪贴板", "success");
    else toast("无法自动复制，已为你选中代码，请按 Ctrl+C 复制", "info");
  }

  function openImportModal() {
    if (nextCustomSlot() === null) {
      openSchemeLimitModal();
      return;
    }
    openModal(
      modalShell({
        tone: "gold",
        iconName: "upload",
        eyebrow: "IMPORT BACKUP CODE",
        title: "导入方案备份",
        wide: true,
        body: `
          <p>粘贴从另一台机器导出的备份代码。校验成功后会创建一个新的自定义方案并立即切换到该方案。</p>
          <div class="backup-code-head"><span>备份代码</span><small>新版本紧凑格式 · 内置校验</small></div>
          <textarea class="backup-code is-input" id="importCode" rows="6" placeholder="在此粘贴备份代码…" spellcheck="false" aria-label="导入的备份代码"></textarea>
          <p class="modal-error" id="importError" role="alert"></p>
          <div class="modal-callout is-soft">${icon("info")}<span>当前自定义方案：${getCustomSchemes().length} / ${CUSTOM_SCHEME_LIMIT}。导入成功会切换到新方案，当前未保存修改不会保留。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal">取消</button>
          <button class="btn btn-primary" type="button" data-op="do-import-scheme">${icon("upload")}<span>解码并导入</span></button>`
      }),
      { type: "import" }
    );
    window.setTimeout(() => {
      const input = $("#importCode");
      if (input) input.focus();
    }, 50);
  }

  function showImportError(message) {
    const errorEl = $("#importError");
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.add("is-visible");
    }
    const input = $("#importCode");
    if (input) input.focus();
  }

  function doImportScheme() {
    const input = $("#importCode");
    if (!input) return;
    try {
      if (nextCustomSlot() === null) throw new Error("已达到 5 个自定义方案上限，请先删除一个自定义方案后再导入");
      const payload = decodeBackupCode(input.value);
      const config = sanitizeImportedConfig(payload.c);
      const slot = nextCustomSlot();
      const baseName = normalizeSchemeName(payload.n) || customNameForSlot(slot);
      const name = uniqueSchemeName(baseName);
      const scheme = addCustomScheme(name, config, slot);
      closeModal();
      loadSchemeIntoWorkspace(scheme);
      renderTopbar();
      renderSidebar();
      renderPage();
      toast(`已导入并切换到自定义方案「${name}」`, "success");
    } catch (error) {
      showImportError(error.message || "导入失败");
    }
  }

  function promptResetLayer() {
    const layer = currentLayer();
    const info = V.layerDisplay(state, layer);
    const count = Object.keys(state.layers[layer.mappingKey]).length;
    openModal(
      modalShell({
        tone: "warn",
        iconName: "rotateCcw",
        eyebrow: "RESTORE LAYER DEFAULTS",
        title: `恢复「${info.title}」默认值？`,
        body: `
          <p>当前层已配置的 <b>${count}</b> 个按键映射会恢复为默认值，其他配置层不受影响。</p>
          <div class="modal-callout">${icon("layers")}<span>常态下、城镇中、副本中为父子层级，但键位各自独立；此次只影响「${V.esc(info.title)}」。</span></div>
          <div class="modal-callout is-soft">${icon("info")}<span>该操作会标记为“未保存修改”，你仍可通过“保存”或“保存并关闭”写入。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>取消</button>
          <button class="btn btn-primary" type="button" data-op="do-reset">${icon("rotateCcw")}<span>恢复默认</span></button>`
      }),
      { type: "reset" }
    );
  }

  function doResetLayer() {
    const layer = currentLayer();
    const info = V.layerDisplay(state, layer);
    const map = state.layers[layer.mappingKey];
    Object.keys(map).forEach((key) => delete map[key]);
    Object.assign(map, D.cloneMapping(layer.defaultMapping));
    mirrorSceneLayerIfNeeded(layer.id);
    state.pendingAction = null;
    state.recording = false;
    markDirty();
    closeModal();
    renderPage();
    toast(`已恢复「${info.title}」的默认映射`, "success");
  }

  function promptClearLayer() {
    const layer = currentLayer();
    const info = V.layerDisplay(state, layer);
    const count = Object.keys(state.layers[layer.mappingKey]).length;
    if (!count) return;
    openModal(
      modalShell({
        tone: "warn",
        iconName: "trash",
        eyebrow: "CLEAR CURRENT LAYER",
        title: `清空「${info.title}」的手柄按键？`,
        body: `
          <p>当前配置层已配置的 <b>${count} 个按键</b>映射会全部清空为未设置。</p>
          <div class="modal-callout">${icon("layers")}<span>只影响当前配置层「${V.esc(info.title)}」；其他配置层、默认方案、动作库、摇杆轮盘与场景扩展均不受影响。</span></div>
          <div class="modal-callout is-soft">${icon("info")}<span>该操作会标记为“未保存修改”，你仍可通过“保存”或“保存并关闭”写入。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>取消</button>
          <button class="btn btn-danger-ghost" type="button" data-op="do-clear-layer">${icon("trash")}<span>清空本层按键</span></button>`
      }),
      { type: "clear-layer" }
    );
  }

  function doClearLayer() {
    const layer = currentLayer();
    const info = V.layerDisplay(state, layer);
    const map = state.layers[layer.mappingKey];
    const count = Object.keys(map).length;
    Object.keys(map).forEach((key) => delete map[key]);
    mirrorSceneLayerIfNeeded(layer.id);
    state.pendingAction = null;
    state.recording = false;
    markDirty();
    closeModal();
    renderPage();
    toast(`已清空「${info.title}」当前配置层的 ${count} 个按键映射`, "success");
  }

  /* ------------------------------------------------------------------ */
  /* V1.14 — quick menu, advanced key editor and code preview             */
  /* ------------------------------------------------------------------ */

  function quickMenuItem(flag) {
    return D.QUICK_MENU_FUNCTIONS.find((item) => item.flag === flag) || null;
  }

  function setOverlayPosition(position) {
    if (!["top", "bottom"].includes(position) || state.scene.overlayPosition === position) return;
    state.scene.overlayPosition = position;
    markDirty();
    renderPage();
    toast(position === "top" ? "浮层位置已设为顶部居中" : "浮层位置已设为底部居中", "success");
  }

  const OVERLAY_ASSISTANT_FIELDS = [
    "dynamicOverlay",
    "miniCopy",
    "debugHighlight",
    "overlayPosition",
    "overlayOpacity",
    "overlayScale",
    "wxhbWindow"
  ];

  function resetOverlayAssistant() {
    const defaultScheme = state.schemes.find((scheme) => scheme.id === "default");
    const source = defaultScheme && defaultScheme.data && defaultScheme.data.scene
      ? defaultScheme.data.scene
      : DEFAULT_SCENE;
    OVERLAY_ASSISTANT_FIELDS.forEach((field) => {
      state.scene[field] = source[field];
    });
    state.pendingAction = null;
    state.recording = false;
    markDirty();
    renderPage();
    toast("浮层与辅助已重置为默认方案的设置", "success");
  }

  function toggleQuickOption(flag) {
    if (!state.wheel.stick.l3r3) return;
    if (flag !== "quickChat" && !quickMenuItem(flag)) return;
    if (typeof state.scene[flag] !== "boolean") return;
    state.scene[flag] = !state.scene[flag];
    markDirty();
    renderPage();
    const label = flag === "quickChat" ? "一键发言" : quickMenuItem(flag).name;
    toast(`快捷菜单「${label}」已${state.scene[flag] ? "开启" : "关闭"}`, "info");
  }

  function codeLayerDef() {
    return D.getLayerDef(state.codeLayer);
  }

  function selectCodeLayer(layerId) {
    if (!D.LAYER_DEFS.some((def) => def.id === layerId)) return;
    state.codeLayer = layerId;
    const map = state.layers[codeLayerDef().mappingKey] || {};
    if (map[state.codeKey]) state.codeAction = map[state.codeKey];
    renderPage();
  }

  function selectCodeKey(key) {
    if (!VALID_BUTTON_KEYS.has(key)) return;
    state.codeKey = key;
    const map = state.layers[codeLayerDef().mappingKey] || {};
    if (map[key]) state.codeAction = map[key];
    renderPage();
  }

  function selectCodeAction(actionId) {
    const layer = codeLayerDef();
    const allowed = D.ACTION_GROUPS[layer.kind] || [];
    if (!D.ACTION_LIBRARY[actionId] || !allowed.includes(actionId)) return;
    state.codeAction = actionId;
    renderPage();
  }

  function applyAdvancedMapping() {
    if (!state.advancedMode) return;
    const layer = codeLayerDef();
    if (!VALID_BUTTON_KEYS.has(state.codeKey)) return;
    const allowed = D.ACTION_GROUPS[layer.kind] || [];
    if (!D.ACTION_LIBRARY[state.codeAction] || !allowed.includes(state.codeAction)) return;
    state.layers[layer.mappingKey][state.codeKey] = state.codeAction;
    mirrorSceneLayerIfNeeded(layer.id);
    markDirty();
    renderPage();
    toast(`已写入 ${V.keyLabel(state, state.codeKey)} → ${D.getAction(state.codeAction).name}`, "success");
  }

  function clearAdvancedMapping() {
    if (!state.advancedMode) return;
    const layer = codeLayerDef();
    const map = state.layers[layer.mappingKey];
    if (!Object.prototype.hasOwnProperty.call(map, state.codeKey)) return;
    delete map[state.codeKey];
    mirrorSceneLayerIfNeeded(layer.id);
    markDirty();
    renderPage();
    toast(`已清除 ${V.keyLabel(state, state.codeKey)} 的高级键位`, "success");
  }

  function resetCodeLayer() {
    if (!state.advancedMode) return;
    const layer = codeLayerDef();
    const map = state.layers[layer.mappingKey];
    Object.keys(map).forEach((key) => delete map[key]);
    Object.assign(map, D.cloneMapping(layer.defaultMapping));
    mirrorSceneLayerIfNeeded(layer.id);
    markDirty();
    renderPage();
    toast(`已恢复「${V.layerDisplay(state, layer).title}」的默认键位`, "success");
  }

  function openAdvancedRecordModal() {
    if (!state.advancedMode) return;
    const spec = window.getControllerSpec ? window.getControllerSpec(state.device) : { hotspots: [] };
    const keys = (spec.hotspots || [])
      .map((item) => `
        <button class="record-key-option" type="button" data-op="pick-advanced-key" data-key="${V.esc(item.key)}">
          <b>${V.esc(V.keyLabel(state, item.key))}</b><small>${V.esc(item.key)}</small>
        </button>`)
      .join("");
    openModal(
      modalShell({
        tone: "gold",
        iconName: "keyboard",
        eyebrow: "RECORD CONTROLLER KEY",
        title: "录键 · 选择实体按键",
        wide: true,
        body: `
          <p>点击下面的实体键，将它设为高级键位编辑的当前按键。该操作只选择编辑目标，不会写入映射。</p>
          <div class="record-key-grid">${keys}</div>`,
        footer: `<button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>取消</button>`
      }),
      { type: "record-advanced-key" }
    );
  }

  function pickAdvancedKey(key) {
    if (!VALID_BUTTON_KEYS.has(key)) return;
    state.codeKey = key;
    const map = state.layers[codeLayerDef().mappingKey] || {};
    if (map[key]) state.codeAction = map[key];
    closeModal();
    renderPage();
    toast(`已选择实体键 ${V.keyLabel(state, key)}`, "info");
  }

  function openCodePreviewModal() {
    if (!state.advancedMode) return;
    const layer = codeLayerDef();
    const lines = D.LAYER_DEFS.map((def) => {
      const code = V.layerCodeString(state, def, "  ");
      return `
        <div class="adv-code-line${def.id === layer.id ? " is-current" : ""}">
          <span class="adv-code-layer">${V.esc(V.advancedLayerLabel(state, def))}</span>
          <code>${V.esc(code || "（空）")}</code>
        </div>`;
    }).join("");
    const draft = V.layerCodeString(state, layer, ", ");
    openModal(
      modalShell({
        tone: "gold",
        iconName: "terminal",
        eyebrow: "ADVANCED · CODE PREVIEW",
        title: "键位代码预览",
        wide: true,
        body: `
          <p>以下是当前方案的原始键位代码，仅用于调试。此二级菜单默认不打开，普通设置页面不会显示这些代码。</p>
          <div class="adv-code-preview-list">${lines}</div>
          <div class="adv-code-write">
            <label for="advancedCodeInput"><span>直写 · ${V.esc(V.layerDisplay(state, layer).title)}</span><small>格式：实体键→动作ID，多项用逗号分隔；留空表示清空该层。</small></label>
            <textarea id="advancedCodeInput" rows="3" spellcheck="false" placeholder="south→zSkill, east→buff">${V.esc(draft)}</textarea>
            <p class="modal-error" id="advancedCodeError" role="alert"></p>
          </div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>关闭</button>
          <button class="btn btn-primary" type="button" data-op="apply-advanced-code">${icon("terminal")}<span>直写应用</span></button>`
      }),
      { type: "advanced-code-preview" }
    );
  }

  function applyAdvancedCode() {
    if (!state.advancedMode) return;
    const input = $("#advancedCodeInput", modalRoot);
    const error = $("#advancedCodeError", modalRoot);
    if (!input) return;
    const layer = codeLayerDef();
    const raw = String(input.value || "").trim();
    const nextMap = {};
    if (raw) {
      const tokens = raw.split(/[\n,;]+/).map((token) => token.trim()).filter(Boolean);
      for (const token of tokens) {
        const match = token.match(/^([a-z0-9-]+)\s*(?:→|->|=|:)\s*([A-Za-z0-9_-]+)$/);
        if (!match) {
          if (error) error.textContent = `无法解析「${token}」，请使用 实体键→动作ID 的格式`;
          return;
        }
        const key = match[1];
        const actionId = match[2];
        if (!VALID_BUTTON_KEYS.has(key)) {
          if (error) error.textContent = `无法识别实体键「${key}」`;
          return;
        }
        const allowed = D.ACTION_GROUPS[layer.kind] || [];
        if (!D.ACTION_LIBRARY[actionId] || !allowed.includes(actionId)) {
          if (error) error.textContent = `无法识别动作「${actionId}」`;
          return;
        }
        if (Object.prototype.hasOwnProperty.call(nextMap, key)) {
          if (error) error.textContent = `实体键「${key}」重复出现`;
          return;
        }
        nextMap[key] = actionId;
      }
    }
    const map = state.layers[layer.mappingKey];
    Object.keys(map).forEach((key) => delete map[key]);
    Object.assign(map, nextMap);
    mirrorSceneLayerIfNeeded(layer.id);
    markDirty();
    closeModal();
    renderPage();
    toast(`已直写到「${V.layerDisplay(state, layer).title}」`, "success");
  }

  function promptUnsavedClose() {
    openModal(
      modalShell({
        tone: "warn",
        iconName: "clock",
        eyebrow: "UNSAVED CHANGES",
        title: "还有未保存的修改",
        body: `
          <p>关闭窗口前，你可以把当前草稿临时保存，或放弃本次修改。临时草稿方便下次继续编辑，但不会写入配置。</p>
          <div class="modal-callout is-soft">${icon("info")}<span>放弃后，本次对映射、轮盘、场景与震动的未保存改动都会还原。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>继续编辑</button>
          <button class="btn btn-danger-ghost" type="button" data-op="discard-close">放弃并关闭</button>
          <button class="btn btn-primary" type="button" data-op="temp-save-close">${icon("bookmark")}<span>临时保存并关闭</span></button>`
      }),
      { type: "unsaved-close" }
    );
  }

  function tempSaveAndClose() {
    state.tempSavedAt = new Date();
    closeModal();
    renderTopbar();
    showClosedOverlay({
      eyebrow: "DRAFT SAVED",
      icon: "bookmark",
      title: "草稿已暂存，窗口已关闭",
      description: `草稿已临时保存为 ${formatTime(state.tempSavedAt)}。它尚未写入配置，重新打开后可以继续编辑，再保存。`
    });
  }

  function discardAndClose() {
    if (lastSavedSnapshot) applySnapshot(lastSavedSnapshot);
    closeModal();
    renderTopbar();
    renderSidebar();
    renderPage();
    showClosedOverlay({
      eyebrow: "CHANGES DISCARDED",
      icon: "rotateCcw",
      title: "已关闭，未保存修改已放弃",
      description: "配置已还原到最近一次保存的状态，重新打开后可继续编辑。"
    });
  }

  function closeWindow() {
    if (state.closed) return;
    if (state.dirty) {
      promptUnsavedClose();
      return;
    }
    showClosedOverlay({
      eyebrow: "WINDOW CLOSED",
      icon: "power",
      title: "窗口已关闭",
      description: "当前配置没有未保存的修改，可随时重新打开配置中心。",
      chips: defaultCloseSummary()
    });
  }

  /* ------------------------------------------------------------------ */
  /* Wheel page actions                                                  */
  /* ------------------------------------------------------------------ */

  function readParam(field) {
    const def = D.PARAM_FIELDS[field];
    if (!def) return 0;
    return def.scope === "wheel.stick" ? state.wheel.stick[field] : state[def.scope][field];
  }

  function writeParam(field, rawValue) {
    const def = D.PARAM_FIELDS[field];
    if (!def) return;
    let value = Number(rawValue);
    if (!Number.isFinite(value)) value = readParam(field);
    value = def.min + Math.round((value - def.min) / def.step) * def.step;
    value = Math.max(def.min, Math.min(def.max, value));
    if (def.scope === "wheel.stick") state.wheel.stick[field] = value;
    else state[def.scope][field] = value;
  }

  function setWheelDirection(index) {
    if (index < 0 || index > 7) return;
    state.wheel.activeDirection = index;
    const segments = $$(".wheel-seg", pageHost);
    segments.forEach((segment, segmentIndex) => {
      segment.classList.toggle("is-active", segmentIndex === index);
    });
    const readout = $("#wheelReadout", pageHost);
    if (readout) {
      const fn = V.renderWheelSvgDirection(state, index);
      readout.textContent = `${D.WHEEL_DIRECTIONS[index]} · ${fn.name}`;
    }
  }

  function syncWheelPreviewDom() {
    const stage = $("#wheelStage", pageHost);
    const button = $("#wheelHoldBtn", pageHost);
    const stateText = $("#wheelStateText", pageHost);
    const live = Boolean(state.wheel.previewing);
    if (stage) stage.classList.toggle("is-previewing", live);
    if (button) button.classList.toggle("is-active", live);
    if (stateText) {
      stateText.textContent = live ? "按住中 · 轮盘显示" : "已松开 · 轮盘隐藏";
      const wrapper = stateText.closest(".preview-state");
      if (wrapper) wrapper.classList.toggle("is-live", live);
    }
  }

  function startWheelPreview() {
    if (state.page !== "wheel" || state.wheel.previewing) return;
    if (!state.wheel.triggers[state.wheel.activeTrigger]) {
      const firstEnabled = TRIGGER_ORDER.find((key) => state.wheel.triggers[key]);
      if (!firstEnabled) return;
      state.wheel.activeTrigger = firstEnabled;
    }
    state.wheel.previewing = true;
    syncWheelPreviewDom();
  }

  function stopWheelPreviewDomOnly() {
    if (!state.wheel.previewing) return;
    state.wheel.previewing = false;
    if (state.page === "wheel") syncWheelPreviewDom();
  }

  function selectTrigger(key) {
    if (!TRIGGER_ORDER.includes(key)) return;
    const wasEnabled = Boolean(state.wheel.triggers[key]);
    if (!wasEnabled) state.wheel.triggers[key] = true;
    state.wheel.activeTrigger = key;
    state.wheel.previewing = false;
    if (!wasEnabled) markDirty();
    renderPage();
    if (!wasEnabled) toast(`已启用 ${V.triggerLabel(state, key)} 双击唤出，并设为当前挡位`, "info");
  }

  function toggleWheelTrigger(key) {
    if (!TRIGGER_ORDER.includes(key)) return;
    const enabledCount = TRIGGER_ORDER.filter((item) => state.wheel.triggers[item]).length;
    if (state.wheel.triggers[key] && enabledCount <= 1) {
      toast("至少保留一个轮盘唤出入口", "warn");
      return;
    }
    state.wheel.triggers[key] = !state.wheel.triggers[key];
    if (!state.wheel.triggers[key] && state.wheel.activeTrigger === key) {
      const next = TRIGGER_ORDER.find((item) => state.wheel.triggers[item]);
      if (next) state.wheel.activeTrigger = next;
    }
    state.wheel.previewing = false;
    markDirty();
    renderPage();
    toast(`${state.wheel.triggers[key] ? "已启用" : "已关闭"} ${V.triggerLabel(state, key)} 双击唤出`, "info");
  }

  function selectWheelSlot(index) {
    if (!Number.isInteger(index) || index < 0 || index > 7) return;
    state.wheel.selectedSlot = index;
    state.wheel.activeDirection = index;
    state.wheel.previewing = false;
    renderPage();
  }

  function assignWheelFunction(functionId) {
    if (!D.WHEEL_FUNCTIONS.some((fn) => fn.id === functionId)) return;
    const fn = D.getWheelFunction(functionId);
    const selected = state.wheel.selectedSlot;
    const slots = currentWheelSlots();
    const existingIndices = [];
    slots.forEach((id, index) => {
      if (id === functionId) existingIndices.push(index);
    });
    if (existingIndices.includes(selected)) {
      toast(`「${fn.name}」已位于当前方向`, "info");
      return;
    }
    slots[selected] = functionId;
    if (existingIndices.length > 0) {
      const keptDirections = existingIndices.map((index) => D.WHEEL_DIRECTIONS[index]).join("、");
      toast(`方向 ${D.WHEEL_DIRECTIONS[selected]} 已设为「${fn.name}」；方向 ${keptDirections} 的同名映射保留`, "success");
    } else {
      toast(`已将「${fn.name}」放入方向 ${D.WHEEL_DIRECTIONS[selected]}`, "success");
    }
    state.wheel.activeDirection = selected;
    state.wheel.previewing = false;
    markDirty();
    renderPage();
  }

  function clearWheelDirection() {
    const selected = state.wheel.selectedSlot;
    const slots = currentWheelSlots();
    const removedId = slots[selected];
    if (!removedId) {
      toast("当前方向没有需要清除的按键映射", "info");
      return;
    }
    const removed = D.getWheelFunction(removedId);
    slots[selected] = null;
    state.wheel.previewing = false;
    markDirty();
    renderPage();
    toast(`已清除方向 ${D.WHEEL_DIRECTIONS[selected]} 的「${removed.name}」映射`, "success");
  }

  function promptClearWheel() {
    const slots = currentWheelSlots();
    const configured = slots.filter(Boolean).length;
    if (!configured) return;
    const activeTrigger = state.wheel.activeTrigger;
    const activeLabel = V.triggerLabel(state, activeTrigger);
    const activeName =
      (D.DEVICE_CONFIG[state.device] || D.DEVICE_CONFIG.playstation).triggerNames[activeTrigger] || "";
    openModal(
      modalShell({
        tone: "warn",
        iconName: "trash",
        eyebrow: "CLEAR CURRENT WHEEL",
        title: `清空「${activeLabel} · ${activeName}」的轮盘？`,
        body: `
          <p>当前挡位下的 <b>8 个方向</b>会全部变为未设置，已配置的 <b>${configured}</b> 个方向映射将被清空。</p>
          <div class="modal-callout">${icon("info")}<span>只影响当前扳机挡位；其他扳机挡位、摇杆手感、浮层、场景扩展与按键映射均不受影响。</span></div>
          <div class="modal-callout is-soft">${icon("info")}<span>该操作会标记为“未保存修改”，你仍可通过“保存”或“保存并关闭”写入。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>取消</button>
          <button class="btn btn-danger-ghost" type="button" data-op="do-clear-wheel">${icon("trash")}<span>清空轮盘</span></button>`
      }),
      { type: "clear-wheel" }
    );
  }

  function doClearWheel() {
    const activeTrigger = state.wheel.activeTrigger;
    const activeLabel = V.triggerLabel(state, activeTrigger);
    currentWheelSlots().fill(null);
    state.wheel.previewing = false;
    markDirty();
    closeModal();
    renderPage();
    toast(`已清空 ${activeLabel} 当前挡位的全部轮盘映射`, "success");
  }

  function promptResetWheel() {
    const activeTrigger = state.wheel.activeTrigger;
    const activeLabel = V.triggerLabel(state, activeTrigger);
    const activeName =
      (D.DEVICE_CONFIG[state.device] || D.DEVICE_CONFIG.playstation).triggerNames[activeTrigger] || "";
    openModal(
      modalShell({
        tone: "warn",
        iconName: "rotateCcw",
        eyebrow: "RESTORE WHEEL DEFAULTS",
        title: `恢复「${activeLabel} · ${activeName}」当前挡位默认？`,
        body: `
          <p>当前双击扳机入口的启用状态与这一挡位的 <b>8 个方向</b>系统功能映射会恢复为默认值。</p>
          <div class="modal-callout">${icon("info")}<span>只影响当前挡位；其他三个挡位保持原有开关和方向映射，摇杆手感、浮层、场景扩展、系统功能库和按键映射也均不受影响。</span></div>
          <div class="modal-callout is-soft">${icon("info")}<span>该操作会标记为“未保存修改”，你仍可通过“保存”或“保存并关闭”写入。</span></div>`,
        footer: `
          <button class="btn btn-outline" type="button" data-op="close-modal" data-autofocus>取消</button>
          <button class="btn btn-primary" type="button" data-op="do-reset-wheel">${icon("rotateCcw")}<span>恢复当前挡位默认</span></button>`
      }),
      { type: "reset-wheel" }
    );
  }

  function doResetWheel() {
    const activeTrigger = state.wheel.activeTrigger;
    const activeLabel = V.triggerLabel(state, activeTrigger);
    state.wheel.triggers[activeTrigger] = DEFAULT_TRIGGERS[activeTrigger];
    const defaults = D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER && D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER[activeTrigger];
    state.wheel.slotsByTrigger[activeTrigger] = (Array.isArray(defaults) ? defaults : D.DEFAULT_WHEEL_SLOTS).slice();
    state.wheel.selectedSlot = 0;
    state.wheel.activeDirection = 0;
    state.wheel.previewing = false;
    markDirty();
    closeModal();
    renderPage();
    toast(`已恢复 ${activeLabel} 当前挡位的默认轮盘`, "success");
  }

  /* ------------------------------------------------------------------ */
  /* Vibration preview (visual simulation only)                          */
  /* ------------------------------------------------------------------ */

  function previewVibration(eventId, fromTestButton) {
    if (!state.vibration.enabled) {
      toast("震动已关闭，请先开启后再试听", "warn");
      return;
    }
    const eventDef = D.VIBRATION_EVENTS.find((item) => item.id === eventId) || D.VIBRATION_EVENTS[0];
    state.vibration.event = eventDef.id;
    const consoleEl = $("#debugConsole", pageHost);
    const strength = D.getStrength(state.vibration.strength);
    if (consoleEl) {
      $$(".event-tile", pageHost).forEach((tile) => {
        const active = tile.dataset.event === eventDef.id;
        tile.classList.toggle("is-active", active);
        tile.setAttribute("aria-pressed", active ? "true" : "false");
      });
      const wave = V.makeWavePaths(eventDef.id, strength.value, 440, 104);
      const line = $("#consoleWaveLine", pageHost);
      const glow = $("#consoleWaveGlow", pageHost);
      const area = $("#consoleWaveArea", pageHost);
      if (line) line.setAttribute("d", wave.line);
      if (glow) glow.setAttribute("d", wave.line);
      if (area) area.setAttribute("d", wave.area);
      const name = $("#consoleEventName", pageHost);
      if (name) name.textContent = `当前预览 · ${eventDef.name}`;
      const logEvent = $("#consoleLogEvent", pageHost);
      if (logEvent) logEvent.textContent = `${eventDef.name}事件 → 下发测试脉冲`;
      const status = $("#vibrateStatus", pageHost);
      if (status) status.textContent = `正在下发测试脉冲：${eventDef.name}（界面演示）`;
      consoleEl.classList.remove("is-playing");
      // restart the CSS animation
      void consoleEl.offsetWidth;
      consoleEl.classList.add("is-playing");
      window.clearTimeout(previewTimer);
      previewTimer = window.setTimeout(() => {
        if (consoleEl && document.contains(consoleEl)) consoleEl.classList.remove("is-playing");
        const currentStatus = $("#vibrateStatus", pageHost);
        if (currentStatus) currentStatus.textContent = "待机 · 点击试听当前事件脉冲";
      }, 1450);
    }
    const testButton = $("#vibrationTestBtn", pageHost);
    if (testButton && !fromTestButton) {
      testButton.classList.add("is-testing");
      window.clearTimeout(testTimer);
      testTimer = window.setTimeout(() => {
        if (testButton && document.contains(testButton)) testButton.classList.remove("is-testing");
      }, 1450);
    }
    if (fromTestButton) {
      const testButton = $("#vibrationTestBtn", pageHost);
      if (testButton) {
        if (state.vibration.testing) return;
        state.vibration.testing = true;
        const label = $("span", testButton);
        const original = label ? label.textContent : "试听震动";
        testButton.classList.add("is-testing");
        testButton.disabled = true;
        if (label) label.textContent = "测试中…";
        window.clearTimeout(testTimer);
        testTimer = window.setTimeout(() => {
          state.vibration.testing = false;
          if (testButton && document.contains(testButton)) {
            testButton.classList.remove("is-testing");
            testButton.disabled = false;
            if (label) label.textContent = original;
          }
        }, 1450);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Page-level event handlers                                           */
  /* ------------------------------------------------------------------ */

  function handlePageOp(button, event) {
    const op = button.dataset.op;
    switch (op) {
      case "record":
        startRecording();
        break;
      case "cancel-record":
        cancelRecording();
        break;
      case "clear":
        clearMapping();
        break;
      case "confirm":
        confirmMapping();
        break;
      case "reset-layer":
        promptResetLayer();
        break;
      case "clear-layer":
        promptClearLayer();
        break;
      case "reset-wheel":
        promptResetWheel();
        break;
      case "clear-wheel-direction":
        clearWheelDirection();
        break;
      case "clear-wheel-all":
        promptClearWheel();
        break;
      case "reset-overlay-assistant":
        resetOverlayAssistant();
        break;
      case "save":
        saveMapping();
        break;
      case "save-close":
        saveAndClose();
        break;
      case "toggle-callouts": {
        state.showMappingCallouts = !state.showMappingCallouts;
        state.recording = false;
        renderPage();
        const currentMap = state.layers[currentLayer().mappingKey];
        const count = Object.keys(currentMap).length;
        const selectedHasMapping = Boolean(currentMap[state.selectedKey]);
        toast(
          state.showMappingCallouts
            ? `已显示现在所有按键映射 · 当前层 ${count} 个`
            : selectedHasMapping
              ? "已关闭全量显示；当前选中按键的映射会显示在按键旁"
              : "已关闭全量显示；当前选中按键未映射",
          "info"
        );
        break;
      }
      case "toggle-action-mapped-dots": {
        state.showActionMappedDots = !state.showActionMappedDots;
        renderPage();
        toast(
          state.showActionMappedDots
            ? "已开启动作右下角提示：显示任意配置层已设置过的动作"
            : "已关闭动作右下角提示",
          "info"
        );
        break;
      }
      case "toggle-wheel-mapped-dots": {
        state.showWheelMappedDots = !state.showWheelMappedDots;
        renderPage();
        toast(
          state.showWheelMappedDots
            ? "已开启系统功能右下角提示：显示任意扳机挡位已设置过的功能"
            : "已关闭系统功能右下角提示",
          "info"
        );
        break;
      }
      case "toggle-advanced-panel":
        toggleAdvancedPanel();
        break;
      case "toggle-advanced-layer":
        toggleAdvancedLayer(button.dataset.combo);
        break;
      case "action-back":
        backToActionRoot();
        break;
      case "select-trigger":
        selectTrigger(button.dataset.trigger);
        break;
      case "toggle-wheel-trigger":
        toggleWheelTrigger(button.dataset.trigger);
        break;
      case "select-wheel-slot":
        selectWheelSlot(Number(button.dataset.slot));
        break;
      case "assign-function":
        assignWheelFunction(button.dataset.function);
        break;
      case "step-param": {
        const field = button.dataset.field;
        const def = D.PARAM_FIELDS[field];
        if (!def) break;
        writeParam(field, readParam(field) + def.step * Number(button.dataset.delta || 0));
        markDirty();
        renderPage();
        break;
      }
      case "toggle-stick": {
        const flag = button.dataset.flag;
        if (!flag || !(flag in state.wheel.stick)) break;
        state.wheel.stick[flag] = !state.wheel.stick[flag];
        markDirty();
        renderPage();
        break;
      }
      case "toggle-scene": {
        const flag = button.dataset.flag;
        if (!flag || !(flag in state.scene)) break;
        state.scene[flag] = !state.scene[flag];
        if (flag === "autoSwitch") {
          if (!state.scene.autoSwitch) {
            copySceneLayer(state.selectedLayer === "dungeon" ? "dungeon" : "town");
            toast("城镇/副本自动切换已关闭：城镇中与副本中将共用键位", "info");
          } else {
            toast("城镇/副本自动切换已开启", "info");
          }
        }
        markDirty();
        renderPage();
        break;
      }
      case "set-overlay-position":
        setOverlayPosition(button.dataset.position);
        break;
      case "toggle-quick":
        toggleQuickOption(button.dataset.flag);
        break;
      case "toggle-advanced-mode":
        state.advancedMode = !state.advancedMode;
        renderPage();
        toast(state.advancedMode ? "高级模式已开启：可编辑键位与代码" : "高级模式已关闭：高级内容灰暗不可操作", "info");
        break;
      case "select-code-layer":
        selectCodeLayer(button.dataset.layer);
        break;
      case "apply-advanced-mapping":
        applyAdvancedMapping();
        break;
      case "clear-advanced-mapping":
        clearAdvancedMapping();
        break;
      case "reset-code-layer":
        resetCodeLayer();
        break;
      case "record-advanced-key":
        openAdvancedRecordModal();
        break;
      case "open-code-preview":
        openCodePreviewModal();
        break;
      case "toggle-vibration": {
        state.vibration.enabled = !state.vibration.enabled;
        state.vibration.testing = false;
        markDirty();
        renderPage();
        toast(`震动已${state.vibration.enabled ? "开启" : "关闭"}`, "info");
        break;
      }
      case "set-vibration-off": {
        if (!state.vibration.enabled) break;
        state.vibration.enabled = false;
        state.vibration.testing = false;
        markDirty();
        renderPage();
        toast("震动已关闭（强度档选择「关」）", "info");
        break;
      }
      case "set-strength": {
        const value = button.dataset.strength;
        if (!D.STRENGTH_LEVELS.some((level) => level.id === value)) break;
        state.vibration.strength = value;
        state.vibration.enabled = true;
        state.vibration.testing = false;
        markDirty();
        renderPage();
        toast(`震动已开启 · 强度设为「${D.getStrength(value).label}」`, "info");
        break;
      }
      case "play-event":
        previewVibration(button.dataset.event, false);
        break;
      case "test-vibration":
        previewVibration(state.vibration.event, true);
        break;
      default:
        break;
    }
    if (event && typeof event.stopPropagation === "function") {
      // Ops are buttons by convention; this only prevents bubbling to the
      // controller SVG hit-test when an action is nested close to it.
    }
  }

  pageHost.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const opButton = target.closest("[data-op]");
    if (opButton && pageHost.contains(opButton)) {
      handlePageOp(opButton, event);
      return;
    }
    const layerButton = target.closest("[data-layer]");
    if (layerButton && pageHost.contains(layerButton)) {
      selectLayer(layerButton.dataset.layer);
      return;
    }
    const collectionButton = target.closest("[data-action-collection]");
    if (collectionButton && pageHost.contains(collectionButton)) {
      openActionCollection(collectionButton.dataset.actionCollection);
      return;
    }
    const actionButton = target.closest("[data-action-tile]");
    if (actionButton && pageHost.contains(actionButton)) {
      selectAction(actionButton.dataset.actionTile);
      return;
    }
    const calloutButton = target.closest(".mapping-callout[data-callout-key]");
    if (calloutButton && pageHost.contains(calloutButton)) {
      selectKey(calloutButton.dataset.calloutKey);
      return;
    }
    const controllerButton = target.closest(".ctrl-btn[data-key]");
    if (controllerButton && pageHost.contains(controllerButton)) {
      selectKey(controllerButton.dataset.key);
      return;
    }
    const wedge = target.closest(".wheel-seg[data-wheel-index]");
    if (wedge && pageHost.contains(wedge)) {
      selectWheelSlot(Number(wedge.dataset.wheelIndex));
    }
  });

  // Close the advanced-layer popover when the click lands outside its cluster.
  // The event path is captured at dispatch time, so it is safe even if an
  // earlier handler already re-rendered the page.
  document.addEventListener("click", (event) => {
    if (!state.advancedPanelOpen) return;
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    const inside = path.some((node) => node instanceof Element && node.classList.contains("advanced-layer-cluster"));
    if (inside) return;
    state.advancedPanelOpen = false;
    closeAdvancedPanelDomOnly();
  });

  pageHost.addEventListener("pointerdown", (event) => {
    if (event.button != null && event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const holdButton = target.closest("#wheelHoldBtn");
    if (holdButton && pageHost.contains(holdButton)) {
      event.preventDefault();
      startWheelPreview();
    }
  });

  pageHost.addEventListener("pointermove", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const host = target.closest("#wheelHost");
    if (!host) return;
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = event.clientX - cx;
    const dy = event.clientY - cy;
    const scaledDistance = Math.hypot(dx / (rect.width / 360), dy / (rect.height / 360));
    if (scaledDistance < 60) return;
    let index = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 90) / 45);
    index = ((index % 8) + 8) % 8;
    if (index !== state.wheel.activeDirection) setWheelDirection(index);
  });

  pageHost.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.id === "currentLayerSelect") {
      selectLayer(target.value);
      return;
    }
    if (target.id === "advancedKeySelect") {
      selectCodeKey(target.value);
      return;
    }
    if (target.id === "advancedActionSelect") {
      selectCodeAction(target.value);
      return;
    }
    if (target.id === "advancedPreset") {
      if (target.value === "default") resetCodeLayer();
      return;
    }
    if (target.matches("input[data-param]")) {
      const field = target.dataset.param;
      writeParam(field, target.value);
      markDirty();
      renderPage();
    }
  });

  function syncOverlayMetaDom() {
    const meta = $("#overlayPreviewMeta", pageHost);
    if (!meta) return;
    const position = state.scene.overlayPosition === "bottom" ? "底部居中" : "顶部居中";
    const scaleText = `大小 ${state.scene.overlayScale}%`;
    meta.textContent = `${position} · 透明度 ${state.scene.overlayOpacity}% · ${scaleText}`;
  }

  pageHost.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.id === "overlayOpacity") {
      const value = Math.max(20, Math.min(100, Number(target.value) || 82));
      state.scene.overlayOpacity = value;
      markDirty();
      const label = $("#overlayOpacityValue", pageHost);
      if (label) label.textContent = `${value}%`;
      const preview = $("#overlayPreview", pageHost);
      if (preview) preview.style.setProperty("--hud-opacity", String(value / 100));
      syncOverlayMetaDom();
    }
    if (target.id === "overlayScale") {
      const value = Math.max(40, Math.min(100, Number(target.value) || 70));
      state.scene.overlayScale = value;
      markDirty();
      const label = $("#overlayScaleValue", pageHost);
      if (label) label.textContent = `${value}%`;
      const preview = $("#overlayPreview", pageHost);
      if (preview) preview.style.setProperty("--overlay-scale", String(V.overlayActualScale(value) / 100));
      syncOverlayMetaDom();
    }
  });

  pageHost.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const controllerButton = target.closest(".ctrl-btn[data-key]");
    if (controllerButton) {
      event.preventDefault();
      selectKey(controllerButton.dataset.key);
      return;
    }
    const wedge = target.closest(".wheel-seg[data-wheel-index]");
    if (wedge) {
      event.preventDefault();
      selectWheelSlot(Number(wedge.dataset.wheelIndex));
    }
  });

  /* ------------------------------------------------------------------ */
  /* Modal-level events                                                  */
  /* ------------------------------------------------------------------ */

  modalRoot.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target === modalRoot || target.classList.contains("modal-backdrop")) {
      closeModal();
      return;
    }
    const button = target.closest("[data-op]");
    if (!button) return;
    const op = button.dataset.op;
    if (op === "close-modal") {
      closeModal();
    } else if (op === "pick-advanced-key") {
      pickAdvancedKey(button.dataset.key);
    } else if (op === "apply-advanced-code") {
      applyAdvancedCode();
    } else if (op === "do-reset") {
      doResetLayer();
    } else if (op === "do-clear-layer") {
      doClearLayer();
    } else if (op === "do-reset-wheel") {
      doResetWheel();
    } else if (op === "do-clear-wheel") {
      doClearWheel();
    } else if (op === "temp-save-close") {
      tempSaveAndClose();
    } else if (op === "discard-close") {
      discardAndClose();
    } else if (op === "confirm-save-as-new") {
      confirmSaveAsNew();
    } else if (op === "confirm-switch-scheme") {
      confirmSwitchScheme();
    } else if (op === "new-blank-scheme") {
      closeModal();
      requestSchemeSwitch("__new_blank__");
    } else if (op === "open-scheme-manager") {
      openSchemeManager();
    } else if (op === "rename-scheme") {
      openRenameSchemeModal(button.dataset.schemeId);
    } else if (op === "delete-scheme") {
      openDeleteSchemeModal(button.dataset.schemeId);
    } else if (op === "do-rename-scheme") {
      doRenameScheme();
    } else if (op === "do-delete-scheme") {
      doDeleteScheme();
    } else if (op === "open-backup-scheme") {
      openBackupModal();
    } else if (op === "open-import-scheme") {
      openImportModal();
    } else if (op === "copy-backup-code") {
      copyBackupCode();
    } else if (op === "do-import-scheme") {
      doImportScheme();
    }
  });

  modalRoot.addEventListener("keydown", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (event.key === "Enter" && target.id === "schemeRenameInput") {
      event.preventDefault();
      doRenameScheme();
    }
    if (event.key === "Enter" && target.id === "importCode" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      doImportScheme();
    }
  });

  /* ------------------------------------------------------------------ */
  /* Global keyboard + pointer cleanup                                   */
  /* ------------------------------------------------------------------ */

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    if (event.key === "Escape") {
      if (modalRoot.classList.contains("is-open")) {
        event.preventDefault();
        closeModal();
        return;
      }
      if (state.recording) {
        event.preventDefault();
        cancelRecording();
        return;
      }
      if (state.wheel.previewing) {
        event.preventDefault();
        stopWheelPreviewDomOnly();
      }
      if (state.advancedPanelOpen) {
        event.preventDefault();
        state.advancedPanelOpen = false;
        closeAdvancedPanelDomOnly();
      }
      return;
    }
    if (
      (event.code === "Space" || event.key === " ") &&
      document.activeElement &&
      document.activeElement.id === "wheelHoldBtn" &&
      state.page === "wheel"
    ) {
      event.preventDefault();
      if (!event.repeat) startWheelPreview();
      return;
    }
    if (event.key === "Tab" && modalRoot.classList.contains("is-open")) {
      const focusables = $$(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        modalRoot
      ).filter((node) => node.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  document.addEventListener("keyup", (event) => {
    if (
      (event.code === "Space" || event.key === " ") &&
      document.activeElement &&
      document.activeElement.id === "wheelHoldBtn" &&
      state.wheel.previewing
    ) {
      event.preventDefault();
      stopWheelPreviewDomOnly();
    }
  });

  document.addEventListener("pointerup", () => {
    if (state.wheel.previewing) stopWheelPreviewDomOnly();
  });
  document.addEventListener("pointercancel", () => {
    if (state.wheel.previewing) stopWheelPreviewDomOnly();
  });
  window.addEventListener("blur", () => {
    state.wheel.previewing = false;
    if (state.page === "wheel") syncWheelPreviewDom();
  });
  window.addEventListener("resize", () => {
    if (state.page === "mapping") {
      window.requestAnimationFrame(drawMappingLines);
    }
  });

  /* ------------------------------------------------------------------ */
  /* Global chrome events                                                */
  /* ------------------------------------------------------------------ */

  $("#deviceSelect").addEventListener("change", (event) => {
    const value = event.target.value;
    if (!D.DEVICE_CONFIG[value]) return;
    writeDevicePreference(value);
    setDetectedDevice(value);
    toast(`已切换为 ${D.DEVICE_CONFIG[value].name} 布局 · 已热保存（不随方案切换）`, "info");
  });

  $("#schemeSelect").addEventListener("change", (event) => {
    const value = event.target.value;
    event.target.value = state.activeSchemeId;
    requestSchemeSwitch(value);
  });
  $("#schemeManageBtn").addEventListener("click", openSchemeManager);

  $("#nativeToggle").addEventListener("click", () => {
    state.native = !state.native;
    writeNativePreference(state.native);
    state.recording = false;
    renderTopbar();
    renderSidebar();
    renderPage();
    toast(state.native ? "原生映射已开启 · 已热保存（不随方案保存）" : "原生映射已关闭 · 已热保存（不随方案保存）", "info");
  });

  $("#tempSaveBtn").addEventListener("click", () => {
    state.tempSavedAt = new Date();
    renderTopbar();
    toast(`草稿已临时保存 ${formatTime(state.tempSavedAt)} · 尚未写入配置`, "success");
  });

  $("#windowCloseBtn").addEventListener("click", closeWindow);

  $$(".nav-item").forEach((item) => {
    item.addEventListener("click", () => changePage(item.dataset.page));
  });

  closedRoot.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-op="reopen"]')) reopenFromOverlay();
  });

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */

  hydrateStaticIcons();
  const bootstrapConfig = cloneSnapshot();
  state.schemes = [
    { id: "default", kind: "default", name: "默认方案键位", slotNumber: 0, data: bootstrapConfig }
  ];
  state.activeSchemeId = "default";
  lastSavedSnapshot = JSON.parse(JSON.stringify(bootstrapConfig));
  if (!params.get("device") && storedDevicePreference) state.device = storedDevicePreference;
  renderTopbar();
  renderSidebar();
  renderPage();

  // Screenshot-only demo states (used by tools/capture.mjs). They build the
  // same in-memory schemes and dialogs a reviewer would reach by clicking.
  function applyScreenshotDemo() {
    const demo = params.get("demo");
    if (!demo) return;
    if (demo === "scheme-manager") {
      const first = addCustomScheme("自定义方案键位01", cloneSnapshot(), 1);
      loadSchemeIntoWorkspace(first);
      addCustomScheme("自定义方案键位02", makeBlankConfig(), 2);
      renderTopbar();
      renderSidebar();
      renderPage();
      openSchemeManager();
    } else if (demo === "save-prompt") {
      // Unsaved edit on the built-in default: with the default selected, both
      // the dirty marker and the "save as new custom scheme" prompt show up.
      state.layers.town.east = "buff";
      markDirty();
      renderPage();
      saveMapping();
    } else if (demo === "backup") {
      const first = addCustomScheme("自定义方案键位01", cloneSnapshot(), 1);
      loadSchemeIntoWorkspace(first);
      renderTopbar();
      renderSidebar();
      renderPage();
      openBackupModal();
    } else if (demo === "import") {
      openImportModal();
    } else if (demo === "advanced-layers") {
      state.scene.comboL2R2 = true;
      state.scene.comboR2L2 = true;
      state.advancedPanelOpen = true;
      state.selectedLayer = "combo-l2r2";
      markDirty();
      renderPage();
    } else if (demo === "custom-scheme") {
      const first = addCustomScheme("自定义方案键位01", cloneSnapshot(), 1);
      loadSchemeIntoWorkspace(first);
      state.selectedLayer = "l1";
      renderTopbar();
      renderSidebar();
      renderPage();
    } else if (demo === "action-collection") {
      state.selectedLayer = "l1";
      state.selectedKey = "south";
      state.actionCollection = "skills";
      renderPage();
    } else if (demo === "system-functions") {
      state.selectedLayer = "town";
      state.selectedKey = "create";
      state.actionCollection = "system";
      renderPage();
    } else if (demo === "system-functions-new") {
      state.selectedLayer = "town";
      state.selectedKey = "create";
      state.actionCollection = "system";
      renderPage();
      window.setTimeout(() => {
        const scroller = document.querySelector(".action-scroll");
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      }, 80);
    } else if (demo === "extension-keys") {
      state.selectedLayer = "town";
      state.selectedKey = "create";
      state.actionCollection = "extension";
      renderPage();
    } else if (demo === "extension-keys-bottom") {
      state.selectedLayer = "town";
      state.selectedKey = "create";
      state.actionCollection = "extension";
      renderPage();
      window.setTimeout(() => {
        const scroller = document.querySelector(".action-scroll");
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      }, 80);
    } else if (demo === "clear-layer-confirm") {
      state.selectedLayer = "town";
      renderPage();
      promptClearLayer();
    } else if (demo === "advanced-mode") {
      state.page = "vibration";
      state.advancedMode = true;
      state.codeLayer = "town";
      state.codeKey = "south";
      state.codeAction = "enterConfirm";
      renderSidebar();
      renderPage();
    } else if (demo === "code-preview") {
      state.page = "vibration";
      state.advancedMode = true;
      state.codeLayer = "town";
      state.codeKey = "south";
      state.codeAction = "enterConfirm";
      renderSidebar();
      renderPage();
      openCodePreviewModal();
    } else if (demo === "quick-menu-enabled") {
      state.scene.quickChat = true;
      state.scene.quickRepair = true;
      state.scene.quickPickup = true;
      // The new default archive starts with all seven quick switches on;
      // leave two off here so this review shot still demonstrates a
      // partially-enabled quick menu.
      state.scene.quickDismantleWhite = false;
      state.scene.quickClaimMail = false;
      state.wheel.stick.l3r3 = true;
      markDirty();
      renderPage();
    } else if (demo === "auto-switch-off") {
      state.scene.autoSwitch = false;
      copySceneLayer("town");
      state.selectedLayer = "town";
      state.selectedKey = "south";
      markDirty();
      renderPage();
    } else if (demo === "overlay-large") {
      state.scene.overlayScale = 100;
      state.scene.miniCopy = true;
      state.selectedLayer = "town";
      state.selectedKey = "south";
      markDirty();
      renderSidebar();
      renderPage();
    } else if (demo === "wheel-duplicate") {
      state.page = "wheel";
      state.wheel.activeTrigger = "l1";
      // L1 direction 1 is 结束游戏 in the new default; duplicate it into the
      // blank direction 2 so the review shot still shows one tile with 1·2.
      state.wheel.slotsByTrigger.l1[1] = "exitGame";
      state.wheel.selectedSlot = 1;
      state.wheel.activeDirection = 1;
      markDirty();
      renderSidebar();
      renderPage();
    } else if (demo === "blank-scheme-wheel") {
      const slot = nextCustomSlot();
      const blank = addCustomScheme(customNameForSlot(slot), makeBlankConfig(), slot);
      loadSchemeIntoWorkspace(blank);
      state.page = "wheel";
      renderTopbar();
      renderSidebar();
      renderPage();
    }
  }

  applyScreenshotDemo();

  // Make a few internals available to the verification script only.
  window.__DNF_PROTOTYPE__ = {
    state,
    getActiveScheme,
    getCustomSchemes,
    getSnapshot: cloneSnapshot,
    renderPage,
    setDetectedDevice,
    drawMappingLines,
    createBackupCode,
    decodeBackupCode,
    version: "2.0.0"
  };
})();
