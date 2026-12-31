/* Rapid-fire scheme model and keyboard hotkey adapter.
 *
 * Rapid fire follows the active scheme: there is no standalone localStorage
 * key. app.js includes this object in the scheme snapshot and the compact
 * backup codec writes it only when it differs from the default.
 *
 * The adapter is also the single boundary for keyboard hotkey capture. Real
 * software can replace formatHotkey / hotkeyFromEvent with its native bridge
 * without changing the page markup.
 */
(function () {
  "use strict";

  const VERSION = 1;
  const FREQUENCY = Object.freeze({
    min: 5,
    max: 30,
    step: 1,
    defaultValue: 15,
    presets: Object.freeze([5, 10, 15, 20, 25, 30])
  });
  const DEFAULT_POOL = Object.freeze(["south", "east", "west", null, null, null, null, null]);
  const MODIFIER_LABELS = Object.freeze({ ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Win" });

  function makeKey(code, label) {
    return Object.freeze({ code, label });
  }

  const KEYBOARD_KEYS = Object.freeze([
    ...Array.from({ length: 26 }, (_, index) => {
      const letter = String.fromCharCode(65 + index);
      return makeKey(`Key${letter}`, letter);
    }),
    ...Array.from({ length: 10 }, (_, index) => makeKey(`Digit${index}`, String(index))),
    ...Array.from({ length: 12 }, (_, index) => makeKey(`F${index + 1}`, `F${index + 1}`)),
    makeKey("Space", "Space"),
    makeKey("Tab", "Tab"),
    makeKey("Enter", "Enter"),
    makeKey("Backspace", "Backspace"),
    makeKey("Insert", "Insert"),
    makeKey("Delete", "Delete"),
    makeKey("Home", "Home"),
    makeKey("End", "End"),
    makeKey("PageUp", "PageUp"),
    makeKey("PageDown", "PageDown"),
    makeKey("ArrowUp", "↑"),
    makeKey("ArrowDown", "↓"),
    makeKey("ArrowLeft", "←"),
    makeKey("ArrowRight", "→"),
    makeKey("PrintScreen", "PrintScreen")
  ]);
  const KEYBOARD_KEY_INDEX = new Map(KEYBOARD_KEYS.map((item, index) => [item.code, index + 1]));
  const IGNORED_MODIFIER_CODES = new Set([
    "ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "CapsLock"
  ]);

  function validButtonKeys() {
    const specs = window.CONTROLLER_SPECS || {};
    const keys = [];
    Object.values(specs).forEach((spec) => {
      (spec.hotspots || []).forEach((hotspot) => {
        if (hotspot && hotspot.key && !keys.includes(hotspot.key)) keys.push(hotspot.key);
      });
    });
    DEFAULT_POOL.filter(Boolean).forEach((key) => {
      if (!keys.includes(key)) keys.push(key);
    });
    return keys;
  }

  function defaults() {
    return {
      enabled: false,
      hotkey: null,
      pool: DEFAULT_POOL.slice(),
      frequencyHz: FREQUENCY.defaultValue
    };
  }

  function clampFrequency(value, fallback) {
    const numeric = Number(value);
    const base = Number.isFinite(numeric) ? numeric : Number(fallback);
    const safe = Number.isFinite(base) ? base : FREQUENCY.defaultValue;
    return Math.max(FREQUENCY.min, Math.min(FREQUENCY.max, Math.round(safe / FREQUENCY.step) * FREQUENCY.step));
  }

  function normalizePool(value) {
    const source = Array.isArray(value) ? value : DEFAULT_POOL;
    const valid = new Set(validButtonKeys());
    const seen = new Set();
    return Array.from({ length: 8 }, (_, index) => {
      const raw = source[index];
      if (raw == null || raw === "") return null;
      const key = String(raw).trim().toLowerCase();
      if (!valid.has(key) || seen.has(key)) return null;
      seen.add(key);
      return key;
    });
  }

  function keyboardKey(codeOrLabel) {
    const token = String(codeOrLabel == null ? "" : codeOrLabel).trim().toLowerCase();
    if (!token) return null;
    return KEYBOARD_KEYS.find((item) => item.code.toLowerCase() === token || item.label.toLowerCase() === token) || null;
  }

  function normalizeHotkey(value) {
    if (value == null || value === "") return null;
    if (typeof value === "string") {
      const parts = value.split("+").map((part) => part.trim()).filter(Boolean);
      if (!parts.length) return null;
      const key = keyboardKey(parts.pop());
      if (!key) return null;
      const modifiers = { ctrl: false, alt: false, shift: false, meta: false };
      for (const part of parts) {
        const token = part.toLowerCase();
        if (token === "ctrl" || token === "control") modifiers.ctrl = true;
        else if (token === "alt") modifiers.alt = true;
        else if (token === "shift") modifiers.shift = true;
        else if (token === "meta" || token === "win") modifiers.meta = true;
        else return null;
      }
      return { code: key.code, ...modifiers };
    }
    if (typeof value !== "object") return null;
    const key = keyboardKey(value.code || value.key);
    if (!key) return null;
    return {
      code: key.code,
      ctrl: Boolean(value.ctrl),
      alt: Boolean(value.alt),
      shift: Boolean(value.shift),
      meta: Boolean(value.meta)
    };
  }

  function formatHotkey(value) {
    const hotkey = normalizeHotkey(value);
    if (!hotkey) return "未设置";
    const key = KEYBOARD_KEYS.find((item) => item.code === hotkey.code);
    const parts = [];
    ["ctrl", "alt", "shift", "meta"].forEach((name) => {
      if (hotkey[name]) parts.push(MODIFIER_LABELS[name]);
    });
    if (key) parts.push(key.label);
    return parts.join(" + ");
  }

  function hotkeyFromEvent(event) {
    if (!event || !event.code) return { ok: false, pending: true };
    if (IGNORED_MODIFIER_CODES.has(event.code)) return { ok: false, pending: true };
    const key = KEYBOARD_KEYS.find((item) => item.code === event.code);
    if (!key) return { ok: false, pending: false, message: "该键盘按键暂不支持，请换一个键位" };
    return {
      ok: true,
      hotkey: {
        code: key.code,
        ctrl: Boolean(event.ctrlKey),
        alt: Boolean(event.altKey),
        shift: Boolean(event.shiftKey),
        meta: Boolean(event.metaKey)
      }
    };
  }

  function encodeHotkey(value) {
    const hotkey = normalizeHotkey(value);
    if (!hotkey) return { keyIndex: 0, modifiers: 0 };
    const keyIndex = KEYBOARD_KEY_INDEX.get(hotkey.code) || 0;
    const modifiers =
      (hotkey.ctrl ? 1 : 0) |
      (hotkey.alt ? 2 : 0) |
      (hotkey.shift ? 4 : 0) |
      (hotkey.meta ? 8 : 0);
    return { keyIndex, modifiers };
  }

  function decodeHotkey(keyIndex, modifiers) {
    const key = KEYBOARD_KEYS[(Number(keyIndex) || 0) - 1];
    if (!key) return null;
    const flags = Number(modifiers) || 0;
    return {
      code: key.code,
      ctrl: Boolean(flags & 1),
      alt: Boolean(flags & 2),
      shift: Boolean(flags & 4),
      meta: Boolean(flags & 8)
    };
  }

  function normalize(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    return {
      enabled: source.enabled === true,
      hotkey: normalizeHotkey(source.hotkey),
      pool: normalizePool(source.pool),
      frequencyHz: clampFrequency(source.frequencyHz, FREQUENCY.defaultValue)
    };
  }

  function isDefault(raw) {
    return JSON.stringify(normalize(raw)) === JSON.stringify(defaults());
  }

  window.DNF_RAPID_FIRE = Object.freeze({
    VERSION,
    FREQUENCY,
    KEYBOARD_KEYS,
    defaults,
    normalize,
    normalizeHotkey,
    normalizePool,
    clampFrequency,
    formatHotkey,
    hotkeyFromEvent,
    encodeHotkey,
    decodeHotkey,
    isDefault
  });
})();
