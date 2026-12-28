/* Transparent line-art controllers extracted from the supplied reference sheet.
 *
 * Each PNG is a 1280×860 transparent canvas. Hotspot geometry uses the same
 * coordinate space and covers the whole button/area, not just its outline.
 * Trigger zones are kept as two clearly separated bands per side and carry
 * always-visible 前 / 后 chips (especially important for Switch Pro, whose
 * reference linework does not visibly separate the front and rear shoulders).
 */
(function () {
  "use strict";

  const CANVAS = { width: 1280, height: 860 };

  function hotspot(key, cx, cy, w, h, shape) {
    return { key, cx, cy, w, h, shape: shape || "rect" };
  }

  const SPECS = {
    playstation: {
      id: "playstation",
      name: "PlayStation",
      model: "DualSense",
      image: "assets/controllers/playstation.png",
      hotspots: [
        hotspot("l2", 265, 148, 178, 82, "trigger"),
        hotspot("l1", 250, 225, 166, 62, "trigger"),
        hotspot("r2", 1015, 148, 178, 82, "trigger"),
        hotspot("r1", 1030, 225, 166, 62, "trigger"),
        hotspot("create", 350, 311, 58, 82, "pill"),
        hotspot("options", 930, 314, 58, 82, "pill"),
        hotspot("touchpad", 632, 352, 490, 242, "touchpad"),
        hotspot("dpad-up", 262, 390, 86, 104, "dpad"),
        hotspot("dpad-left", 199, 444, 84, 78, "dpad"),
        hotspot("dpad-right", 323, 444, 84, 78, "dpad"),
        hotspot("dpad-down", 262, 496, 86, 104, "dpad"),
        hotspot("l3", 432, 592, 168, 168, "circle"),
        hotspot("r3", 828, 590, 168, 168, "circle"),
        hotspot("north", 1022, 360, 82, 82, "face"),
        hotspot("west", 927, 445, 82, 82, "face"),
        hotspot("east", 1103, 446, 82, 82, "face"),
        hotspot("south", 1020, 520, 82, 82, "face")
      ]
    },
    xbox: {
      id: "xbox",
      name: "Xbox",
      model: "Xbox Wireless",
      image: "assets/controllers/xbox.png",
      hotspots: [
        hotspot("l2", 296, 82, 122, 58, "trigger"),
        hotspot("l1", 306, 144, 222, 62, "trigger"),
        hotspot("r2", 984, 82, 122, 58, "trigger"),
        hotspot("r1", 974, 144, 222, 62, "trigger"),
        hotspot("l3", 326, 380, 168, 168, "circle"),
        hotspot("r3", 790, 566, 168, 168, "circle"),
        hotspot("dpad-up", 482, 528, 88, 94, "dpad"),
        hotspot("dpad-left", 440, 566, 94, 88, "dpad"),
        hotspot("dpad-right", 524, 566, 94, 88, "dpad"),
        hotspot("dpad-down", 482, 603, 88, 94, "dpad"),
        hotspot("create", 551, 383, 58, 58, "face"),
        hotspot("options", 733, 385, 58, 58, "face"),
        hotspot("touchpad", 640, 446, 78, 48, "pill"),
        hotspot("north", 952, 294, 82, 82, "face"),
        hotspot("west", 862, 378, 82, 82, "face"),
        hotspot("east", 1020, 374, 82, 82, "face"),
        hotspot("south", 950, 451, 82, 82, "face")
      ]
    },
    switch: {
      id: "switch",
      name: "Switch",
      model: "Switch Pro",
      image: "assets/controllers/switch.png",
      hotspots: [
        hotspot("l2", 335, 76, 250, 48, "trigger"),
        hotspot("l1", 335, 123, 286, 42, "trigger"),
        hotspot("r2", 945, 76, 250, 48, "trigger"),
        hotspot("r1", 945, 123, 286, 42, "trigger"),
        hotspot("l3", 332, 285, 160, 160, "circle"),
        hotspot("r3", 772, 432, 158, 158, "circle"),
        hotspot("dpad-up", 462, 386, 88, 96, "dpad"),
        hotspot("dpad-left", 410, 433, 94, 86, "dpad"),
        hotspot("dpad-right", 514, 433, 94, 86, "dpad"),
        hotspot("dpad-down", 462, 480, 88, 96, "dpad"),
        hotspot("create", 503, 201, 64, 64, "face"),
        hotspot("options", 770, 201, 64, 64, "face"),
        hotspot("touchpad", 557, 282, 60, 60, "face"),
        hotspot("north", 935, 203, 82, 82, "face"),
        hotspot("west", 840, 283, 82, 82, "face"),
        hotspot("south", 932, 354, 82, 82, "face"),
        hotspot("east", 1014, 282, 82, 82, "face")
      ]
    }
  };

  function getSpec(device) {
    return SPECS[device] || SPECS.playstation;
  }

  function getHotspot(device, key) {
    return getSpec(device).hotspots.find((item) => item.key === key) || null;
  }

  function keyKind(key) {
    if (["south", "east", "west", "north"].includes(key)) return "face";
    if (["l3", "r3"].includes(key)) return "stick";
    if (["l1", "l2", "r1", "r2"].includes(key)) return "trigger";
    if (String(key).startsWith("dpad-")) return "dpad";
    return "center";
  }

  function keyLabel(device, key) {
    const cfg = (window.DNF_DATA && window.DNF_DATA.DEVICE_CONFIG[device]) || { keys: {}, triggers: {} };
    if (!key) return "未选择";
    if (String(key).startsWith("dpad-")) return `十字键 ${cfg.keys[key] || ""}`.trim();
    return cfg.keys[key] || cfg.triggers[key] || String(key).toUpperCase();
  }

  function pct(value, total) {
    return `${((value / total) * 100).toFixed(3)}%`;
  }

  function renderController(device, selectedKey) {
    const spec = getSpec(device);
    const cfg = (window.DNF_DATA && window.DNF_DATA.DEVICE_CONFIG[spec.id]) || { triggers: {} };
    const hotspots = spec.hotspots
      .map((item) => {
        const left = pct(item.cx - item.w / 2, CANVAS.width);
        const top = pct(item.cy - item.h / 2, CANVAS.height);
        const width = pct(item.w, CANVAS.width);
        const height = pct(item.h, CANVAS.height);
        const label = keyLabel(spec.id, item.key);
        const selected = item.key === selectedKey;
        const isTrigger = ["l1", "l2", "r1", "r2"].includes(item.key);
        const layerWord = item.key === "l2" || item.key === "r2" ? "后" : "前";
        const layerLabel = isTrigger ? `${layerWord} ${cfg.triggers[item.key] || label}` : "";
        return `<button type="button" class="ctrl-hotspot ctrl-btn shape-${item.shape} kind-${keyKind(item.key)}${selected ? " is-selected" : ""}" data-key="${item.key}" data-hint="${escapeAttr(label)}"${isTrigger ? ` data-layer-label="${escapeAttr(layerLabel)}"` : ""} aria-label="${escapeAttr(label)}${selected ? "，已选中" : ""}" style="left:${left};top:${top};width:${width};height:${height}"><span class="hotspot-ring" aria-hidden="true"></span></button>`;
      })
      .join("");
    return `
      <img class="controller-photo" src="${spec.image}" alt="" draggable="false" aria-hidden="true" />
      <div class="controller-hotspots" role="group" aria-label="${escapeAttr(spec.model)} 实体按键映射">${hotspots}</div>`;
  }

  function escapeAttr(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  window.renderController = renderController;
  window.getControllerSpec = getSpec;
  window.getControllerHotspot = getHotspot;
  window.getControllerKeyKind = keyKind;
  window.CONTROLLER_CANVAS = CANVAS;
  window.CONTROLLER_SPECS = SPECS;
  window.CONTROLLER_META = SPECS;
})();
