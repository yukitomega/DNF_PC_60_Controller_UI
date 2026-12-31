/* Markup-only view layer. All state lives in app.js and is passed in. */
(function () {
  "use strict";

  const D = window.DNF_DATA;
  const icon = window.DNF_ICONS.renderIcon;
  const ICON_PATHS = window.DNF_ICONS.PATHS;

  const ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
  }

  function deviceCfg(state) {
    return D.DEVICE_CONFIG[state.device] || D.DEVICE_CONFIG.playstation;
  }

  function triggerLabel(state, key) {
    return deviceCfg(state).triggers[key] || String(key || "").toUpperCase();
  }

  function keyShortLabel(state, key) {
    const cfg = deviceCfg(state);
    return cfg.keys[key] || key || "—";
  }

  function keyLabel(state, key) {
    if (!key) return "未选择";
    if (String(key).startsWith("dpad-")) return `十字键 ${keyShortLabel(state, key)}`;
    return keyShortLabel(state, key);
  }

  function getLayer(state, id) {
    return D.getLayerDef(id);
  }

  /* The slider keeps its 40–100 range and its 70 default, but the rendered
     overlay is calibrated so slider 70 maps to an actual 75%. The two
     endpoints stay 40% and 100%, with linear interpolation in each segment. */
  function overlayActualScale(sliderValue) {
    const value = Math.max(40, Math.min(100, Number(sliderValue) || 70));
    if (value <= 70) return 40 + (value - 40) * (35 / 30);
    return 75 + (value - 70) * (25 / 30);
  }

  function formatScalePercent(value) {
    const rounded = Math.round(value * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
  }

  function layerVisible(state, layer) {
    return !layer.advancedKey || Boolean(state.scene[layer.advancedKey]);
  }

  function layerDisplay(state, layerOrId) {
    const layer = typeof layerOrId === "string" ? getLayer(state, layerOrId) : layerOrId;
    if (layer.id === "town") {
      return {
        title: "城镇中",
        sub: "常态子层 · 独立键位",
        short: "城镇中",
        statusName: "常态下_城镇中",
        selectLabel: "常态下_城镇中"
      };
    }
    if (layer.id === "dungeon") {
      return {
        title: "副本中",
        sub: "常态子层 · 独立键位",
        short: "副本中",
        statusName: "常态下_副本中",
        selectLabel: "常态下_副本中"
      };
    }
    if (layer.advancedKey) {
      const [first, second] = layer.advancedKey === "comboL2R2" ? ["l2", "r2"] : ["r2", "l2"];
      const title = `先按住 ${triggerLabel(state, first)} 再按 ${triggerLabel(state, second)}时`;
      return {
        title,
        sub: "高级组合配置层",
        short: title,
        statusName: title,
        selectLabel: title
      };
    }
    const trigger = triggerLabel(state, layer.triggerKey);
    let sub = "";
    if (layer.kind === "skill") sub = "技能槽[下]1-6";
    if (layer.kind === "skill-upper") sub = "技能槽[上]1-6";
    if (layer.kind === "item-r1") sub = "道具槽5-6·宠物";
    if (layer.kind === "item-r2") sub = "道具槽 1–4";
    const title = `按住 ${trigger} 时`;
    return { title, sub, short: title, statusName: title, selectLabel: title, trigger };
  }

  function layerIcon(state, layer) {
    if (layer.triggerKey) {
      return `<span class="layer-trigger-glyph">${esc(triggerLabel(state, layer.triggerKey))}</span>`;
    }
    return icon(layer.icon || "circleDot");
  }

  function layerMapping(state, layer) {
    return state.layers[layer.mappingKey] || {};
  }

  function actionRootCopy(state, layer) {
    const display = layerDisplay(state, layer);
    return { title: "全部游戏动作", sub: `当前层：${display.statusName}` };
  }

  function pageHead(options) {
    return `
      <header class="page-head">
        <div class="page-head-main">
          <span class="page-kicker">${icon(options.icon)}<span>${esc(options.kicker)}</span></span>
          <h1>${esc(options.title)}</h1>
          <p>${esc(options.description)}</p>
        </div>
        <div class="page-head-side">${options.side || ""}</div>
      </header>`;
  }

  function cardTitle(step, title, caption, right) {
    return `
      <div class="card-head">
        <span class="step-number">${step}</span>
        <div class="head-copy">
          <h2>${esc(title)}</h2>
          ${caption ? `<small>${esc(caption)}</small>` : ""}
        </div>
        <div class="head-right">${right || ""}</div>
      </div>`;
  }

  function featureHead(iconName, title, caption, right) {
    return `
      <div class="card-head">
        <span class="feature-icon">${icon(iconName)}</span>
        <div class="head-copy">
          <h2>${esc(title)}</h2>
          ${caption ? `<small>${esc(caption)}</small>` : ""}
        </div>
        <div class="head-right">${right || ""}</div>
      </div>`;
  }

function switchButton(op, attrs, checked, label, small, extraClass) {
    return `<button class="switch${small ? " switch-sm" : ""}${checked ? " is-on" : ""}${extraClass ? " " + extraClass : ""}" type="button" role="switch" aria-checked="${checked ? "true" : "false"}" aria-label="${esc(label)}" data-op="${op}" ${attrs || ""}>
      <span class="switch-knob"></span>
    </button>`;
  }

  function dotToggleControl(op, checked, label, hint) {
    return `<span class="head-switch" title="${esc(hint)}"><span class="head-switch-label">映射提示</span>${switchButton(op, "", checked, label, true)}</span>`;
  }

  /* ------------------------------------------------------------------ */
  /* 1. Mapping page                                                     */
  /* ------------------------------------------------------------------ */

  function psGlyphClass(state, label) {
    if (state.device !== "playstation") return "";
    return { "△": "is-ps-triangle", "□": "is-ps-square", "○": "is-ps-circle", "×": "is-ps-cross" }[label] || "";
  }

  function keyChipGlyph(state, key) {
    const text = keyLabel(state, key);
    const long = text.length > 2;
    const faceGlyph = psGlyphClass(state, text);
    const content = faceGlyph
      ? `<span class="key-glyph-face ${faceGlyph}">${esc(text)}</span>`
      : esc(text);
    return `<span class="key-glyph${long ? " is-long" : ""}${faceGlyph ? " is-face" : ""}" aria-hidden="true">${content}</span>`;
  }

  function mappingStatus(state, mapping, pending) {
    if (state.recording) return { cls: "recording", text: "等待录制", icon: "dot" };
    if (pending) return { cls: "pending", text: "待确认", icon: "clock" };
    if (mapping) return { cls: "confirmed", text: "映射已确认", icon: "checkCircle" };
    return { cls: "unmapped", text: "未映射", icon: "minus" };
  }

  /* Short, meaning-preserving labels for the fixed-width controller callouts.
   * The full action name stays in the tooltip and action library. */
  const CALLOUT_ACTION_ABBREVIATIONS = {
    "普通攻击/决斗场准备": "普通攻击",
    "Buff/通用": "Buff",
    "扩展技能1": "扩展技1",
    "扩展技能2": "扩展技2",
    "扩展技能3": "扩展技3",
    "扩展技能4": "扩展技4",
    "扩展技能5": "扩展技5",
    "扩展技能6": "扩展技6",
    "界面隐藏/显示": "界面显隐",
    "功能互动菜单": "功能互动",
    "城镇地图/地下城地图": "城镇地图",
    "关闭系统菜单/所有已开启窗口": "关闭菜单",
    "副本/决斗技能说明": "副本说明",
    "武器外观工坊": "武器外观",
    "点击/确认": "点击确认",
    "穿脱/菜单": "穿脱菜单",
    "查看物品名称": "查看物品",
    "好感度窗口": "好感度",
    "主线任务窗口": "主线任务",
    "副职业窗口": "副职业",
    "新手教程列表": "新手教程",
    "游戏设置窗口": "游戏设置",
    "键盘设置窗口": "键盘设置",
    "移动(↑)": "移动↑",
    "移动(↓)": "移动↓",
    "移动(←)": "移动←",
    "移动(→)": "移动→",
    "详细/简要技能说明": "技能说明",
    "视频录制开启/关闭": "录制开关",
    "深渊模式封印之门信息": "封印之门",
    "死亡之塔暂停功能": "死亡之塔",
    "转换角色名信息": "角色转换",
    "地下城进展情况": "地下进度"
  };

  function calloutActionLabel(action) {
    return CALLOUT_ACTION_ABBREVIATIONS[action.name] || action.name;
  }

  function calloutMarkup(state, key, action, side, selected) {
    const kind = window.getControllerKeyKind ? window.getControllerKeyKind(key) : "center";
    const hint = `${keyLabel(state, key)} → ${action.name}`;
    const shortLabel = keyShortLabel(state, key);
    const psGlyph = psGlyphClass(state, shortLabel);
    const keyContent = psGlyph
      ? `<span class="callout-glyph ${psGlyph}">${esc(shortLabel)}</span>`
      : esc(shortLabel);
    return `
      <button class="mapping-callout side-${side} tone-${action.tone} key-kind-${kind}${selected ? " is-selected" : ""}" type="button"
              data-callout-key="${key}" data-tone="${action.tone}" title="${esc(hint)}（点击选中该按键）">
        <span class="callout-key">${keyContent}</span>
  <span class="callout-action">${esc(calloutActionLabel(action))}</span>
      </button>`;
  }

  function renderMappingPage(state) {
    const cfg = deviceCfg(state);
    const layer = getLayer(state, state.selectedLayer);
    const mappingObj = layerMapping(state, layer);
    const mapping = mappingObj[state.selectedKey] || null;
    const pending = state.pendingAction;
    const currentId = pending || mapping || null;
    const action = currentId ? D.getAction(currentId) : null;
    const display = layerDisplay(state, layer);
    const count = Object.keys(mappingObj).length;
    const status = mappingStatus(state, mapping, pending);
    const isDefaultScheme = state.activeSchemeId === "default";
    const openCollection = state.actionCollection && D.ACTION_COLLECTIONS[state.actionCollection]
      ? D.ACTION_COLLECTIONS[state.actionCollection]
      : null;

    const layerRow = (id, child) => {
      const def = getLayer(state, id);
      const info = layerDisplay(state, def);
      const active = def.id === state.selectedLayer;
      const showSub = isDefaultScheme || !def.triggerKey;
      return `
        <button class="layer-item${child ? " is-child" : ""}${def.advancedKey ? " is-advanced" : ""}${active ? " is-active" : ""}" type="button" data-layer="${def.id}" data-parent="${def.parent || ""}" data-advanced="${def.advancedKey || ""}" aria-pressed="${active ? "true" : "false"}">
          <span class="layer-icon">${layerIcon(state, def)}</span>
          <span class="layer-copy"><b>${esc(info.title)}</b>${showSub && info.sub ? `<small>${esc(info.sub)}</small>` : ""}</span>
        </button>`;
    };

    const sceneGroupDef = D.LAYER_GROUPS.find((group) => group.id === "scene");
    const holdGroupDef = D.LAYER_GROUPS.find((group) => group.id === "hold");
    const advancedGroupDef = D.LAYER_GROUPS.find((group) => group.id === "advanced");
    const sceneGroup = `
      <div class="layer-group has-children is-scene-group">
        <div class="layer-group-title"><span>${esc(sceneGroupDef.title)}</span><small>${esc(sceneGroupDef.meta)}</small></div>
        <div class="layer-item layer-root is-static" role="group" aria-label="常态下，什么都不按">
          <span class="layer-icon">${icon("circleDot")}</span>
          <span class="layer-copy"><b>常态下</b><small>什么都不按</small></span>
        </div>
        <div class="layer-children" role="group" aria-label="常态下的可选择配置层">${sceneGroupDef.layers.map((id) => layerRow(id, true)).join("")}</div>
      </div>`;
    const holdGroup = `
      <div class="layer-group is-hold-group">
        <div class="layer-group-title"><span>${esc(holdGroupDef.title)}</span><small>${esc(holdGroupDef.meta)}</small></div>
        ${holdGroupDef.layers.map((id) => layerRow(id, false)).join("")}
      </div>`;
    const visibleAdvanced = D.LAYER_DEFS.filter((def) => def.group === "advanced" && layerVisible(state, def));
    const advancedGroup = visibleAdvanced.length
      ? `
        <div class="layer-group is-advanced-group">
          <div class="layer-group-title"><span>${esc(advancedGroupDef.title)}</span><small>${esc(advancedGroupDef.meta)}</small></div>
          ${visibleAdvanced.map((def) => layerRow(def.id, false)).join("")}
        </div>`
      : "";
    const layerGroups = `${sceneGroup}${holdGroup}${advancedGroup}`;

    const mappedInAnyLayer = new Set();
    Object.values(state.layers).forEach((layerMap) => {
      if (!layerMap || typeof layerMap !== "object") return;
      Object.values(layerMap).forEach((actionId) => {
        if (actionId) mappedInAnyLayer.add(actionId);
      });
    });
    const configuredInCurrentLayer = new Set(Object.values(mappingObj).filter(Boolean));
    const actionSearchRaw = String(state.actionSearch || "").trim();
    const actionSearchQuery = actionSearchRaw.toLowerCase();
    const pinyinQuery = actionSearchQuery.replace(/[^a-z0-9]/g, "");
    const actionFilter = state.actionFilter || "all";
    const configuredActionsInOrder = D.GENERAL_ACTIONS.filter((id) => configuredInCurrentLayer.has(id));
    const actionMatchesSearch = (id) => {
      if (!actionSearchRaw) return true;
      const def = D.getAction(id);
      if (`${id} ${def.name} ${def.meta}`.toLowerCase().includes(actionSearchQuery)) return true;
      if (!pinyinQuery) return false;
      const pinyin = (window.DNF_ACTION_PINYIN || {})[id];
      if (!pinyin) return false;
      return pinyin.full.includes(pinyinQuery) || pinyin.initials.includes(pinyinQuery);
    };

    const actionTileMarkup = (id) => {
      const def = D.getAction(id);
      const selected = Boolean(currentId && currentId === id);
      const mappedHere = Boolean(mapping && mapping === id);
      const savedOnly = mappedHere && Boolean(pending) && pending !== mapping;
      const mappedAnywhere = state.showActionMappedDots && mappedInAnyLayer.has(id);
      return `
        <button class="action-tile tone-${def.tone}${selected ? " is-selected" : ""}${savedOnly ? " is-saved" : ""}" type="button"
                role="option" aria-selected="${selected ? "true" : "false"}" data-action-tile="${id}" title="${esc(def.meta)} · ${esc(def.name)}">
          ${selected ? `<span class="tile-check">${icon("check")}</span>` : ""}
          ${savedOnly ? `<span class="tile-saved-dot" title="当前已保存"></span>` : ""}
          ${mappedAnywhere ? `<span class="tile-mapped-dot" aria-hidden="true"></span>` : ""}
          <span class="action-icon">${icon(def.icon)}</span>
          <span class="action-name">${esc(def.name)}</span>
          <span class="action-meta">${esc(def.meta)}</span>
        </button>`;
    };
    const filterActive = actionFilter !== "all" || actionSearchQuery.length > 0;
    let filteredIds = null;
    if (actionSearchQuery) {
      filteredIds = D.GENERAL_ACTIONS.filter(actionMatchesSearch);
      if (actionFilter === "common") filteredIds = D.COMMON_ACTIONS.filter((id) => filteredIds.includes(id));
      if (actionFilter === "recent") filteredIds = state.recentActions.filter((id) => filteredIds.includes(id));
      if (actionFilter === "configured") filteredIds = configuredActionsInOrder.filter((id) => filteredIds.includes(id));
    } else if (actionFilter === "common") {
      filteredIds = D.COMMON_ACTIONS.slice();
    } else if (actionFilter === "recent") {
      filteredIds = state.recentActions.slice();
    } else if (actionFilter === "configured") {
      filteredIds = configuredActionsInOrder.slice();
    }
    const menuEntries = filterActive
      ? (filteredIds || []).map((id) => ({ type: "action", id }))
      : openCollection
        ? openCollection.items.map((id) => ({ type: "action", id }))
        : D.TOP_LEVEL_ACTIONS;
    const actionTiles = menuEntries
      .map((entry) => {
        if (entry.type === "action") return actionTileMarkup(entry.id);
        const collection = D.ACTION_COLLECTIONS[entry.id];
        const selected = Boolean(currentId && collection.items.includes(currentId));
        return `
        <button class="action-tile is-collection tone-${collection.tone}${selected ? " is-selected" : ""}" type="button"
          role="option" aria-selected="${selected ? "true" : "false"}" aria-haspopup="menu" data-action-collection="${collection.id}" aria-label="${esc(collection.name)}${collection.name.endsWith("集合") ? "" : "集合"}，打开二级菜单">
            ${selected ? `<span class="tile-check">${icon("check")}</span>` : ""}
            <span class="action-icon">${icon(collection.icon)}</span>
            <span class="action-name">${esc(collection.name)}</span>
            <span class="action-meta">集合 · ${collection.items.length} 项</span>
            <span class="tile-collection-chevron" aria-hidden="true">${icon("chevronRight")}</span>
          </button>`;
      })
      .join("") || `
        <div class="action-empty-state" role="status">
          <span class="action-empty-icon">${icon("search")}</span>
          <b>没有匹配的动作</b>
          <small>${actionFilter === "recent" ? "确认映射后会收录到这里，也可以继续使用搜索或全部分类。" : actionFilter === "configured" ? "当前配置层还没有使用任何动作，先为按键选择动作并确认。" : "换一个关键词，或切换到“全部”查看完整动作库。"}</small>
        </div>`;
    const filterLabels = { all: "全部", common: "常用", recent: "最近", configured: "已配置" };
    const actionMenuCopy = filterActive
      ? {
          title: actionSearchQuery ? `搜索「${state.actionSearch.trim()}」` : `${filterLabels[actionFilter]}动作`,
          sub: `${menuEntries.length} 项${actionFilter === "recent" ? " · 确认映射后自动收录" : actionFilter === "configured" ? " · 当前配置层已使用" : ""}`
        }
      : openCollection
        ? { title: openCollection.name, sub: `二级菜单 · 共 ${openCollection.items.length} 项` }
        : actionRootCopy(state, layer);
    const actionFilterOptions = [
      { id: "all", label: "全部", count: D.GENERAL_ACTIONS.length },
      { id: "common", label: "常用", count: D.COMMON_ACTIONS.length },
      { id: "recent", label: "最近", count: state.recentActions.length },
      { id: "configured", label: "已配置", count: configuredActionsInOrder.length }
    ];
    const actionTools = `
      <div class="action-tools">
        <label class="action-search" for="actionSearch">
          <span class="action-search-icon">${icon("search")}</span>
          <input id="actionSearch" type="search" value="${esc(state.actionSearch || "")}" placeholder="搜索动作 / 按键 / 拼音，如 jineng、jn" autocomplete="off" spellcheck="false" aria-label="搜索游戏动作">
          <button class="action-search-clear" type="button" data-op="clear-action-search" aria-label="清空动作搜索" title="清空搜索"${state.actionSearch ? "" : " hidden"}>${icon("x")}</button>
        </label>
        <div class="action-filter-row" role="group" aria-label="动作筛选">
          ${actionFilterOptions
            .map(
              (item) => `<button type="button" class="action-filter${actionFilter === item.id ? " is-active" : ""}" data-op="set-action-filter" data-filter="${item.id}" aria-pressed="${actionFilter === item.id ? "true" : "false"}">${item.label}<span>${item.count}</span></button>`
            )
            .join("")}
        </div>
      </div>`;
    const layerOptions = D.LAYER_DEFS.filter((def) => layerVisible(state, def)).map((def) => {
      const info = layerDisplay(state, def);
      return `<option value="${def.id}"${def.id === state.selectedLayer ? " selected" : ""}>${esc(info.selectLabel || info.statusName || info.title)}</option>`;
    }).join("");

    const spec = window.getControllerSpec ? window.getControllerSpec(state.device) : { hotspots: [] };
    const hotspotByKey = new Map((spec.hotspots || []).map((item) => [item.key, item]));
    const mappedKeys = Object.keys(mappingObj)
      .filter((key) => mappingObj[key] && hotspotByKey.has(key))
      .sort((a, b) => hotspotByKey.get(a).cy - hotspotByKey.get(b).cy);
    // B / G: all mappings when the switch is on; only the selected mapped key
    // when it is off, so that key still shows its label beside the button.
    const selectedHasMapping = Boolean(mapping && hotspotByKey.has(state.selectedKey));
    const visibleKeys = state.showMappingCallouts ? mappedKeys : selectedHasMapping ? [state.selectedKey] : [];
    // F: labels stay on the physical side of the button they describe.
    const leftKeys = visibleKeys.filter((key) => hotspotByKey.get(key).cx < 640);
    const rightKeys = visibleKeys.filter((key) => hotspotByKey.get(key).cx >= 640);
    const calloutsVisible = visibleKeys.length > 0;
    const leftCallouts = leftKeys.map((key) => calloutMarkup(state, key, D.getAction(mappingObj[key]), "left", key === state.selectedKey)).join("");
    const rightCallouts = rightKeys.map((key) => calloutMarkup(state, key, D.getAction(mappingObj[key]), "right", key === state.selectedKey)).join("");
    const calloutToggle = `
      <button class="mapping-visibility-toggle${state.showMappingCallouts ? " is-on" : ""}" type="button" role="switch" aria-checked="${state.showMappingCallouts ? "true" : "false"}" data-op="toggle-callouts" title="在手柄两侧显示或隐藏现在所有按键映射；关闭后，当前选中按键若有映射仍会在按键旁显示">
        <span class="visibility-icon">${icon(state.showMappingCallouts ? "eye" : "eyeOff")}</span>
        <span class="visibility-label">显示现在所有按键映射</span>
        <span class="visibility-track" aria-hidden="true"><i></i></span>
      </button>`;
    const pickedLabel = keyLabel(state, state.selectedKey);
    const pickedFaceClass = psGlyphClass(state, pickedLabel);
    const pickedKeyMarkup = pickedFaceClass
      ? `<span class="picked-glyph ${pickedFaceClass}">${esc(pickedLabel)}</span>`
      : esc(pickedLabel);

    const recordReady = state.recording;
    const canClear = Boolean(mapping || pending);
    const confirmReady = Boolean(pending);
    const currentActionLabel = action ? action.name : "未指定动作";
    const comboL2R2On = Boolean(state.scene.comboL2R2);
    const comboR2L2On = Boolean(state.scene.comboR2L2);
    const comboEnabled = [comboL2R2On, comboR2L2On].filter(Boolean).length;
    const comboStateLabel = comboEnabled ? `已开启 ${comboEnabled} 项` : "默认关闭";
    const advancedPanelOpen = Boolean(state.advancedPanelOpen);
    const advancedSwitch = (flag, label, checked) => `
      <div class="advanced-layer-row">
        <span class="advanced-row-copy">
          <b>${esc(label)}</b>
          <small>${checked ? "对应配置层已显示" : "关闭时不显示配置层"}</small>
        </span>
        <button class="switch switch-sm${checked ? " is-on" : ""}" type="button" role="switch" aria-checked="${checked ? "true" : "false"}" aria-label="${esc(label)}" data-op="toggle-advanced-layer" data-combo="${flag}">
          <span class="switch-knob"></span>
        </button>
      </div>`;
    const advancedLayerControl = `
      <div class="advanced-layer-cluster">
        <span class="page-head-badge is-ghost">${icon("layers")} 多个组合配置层</span>
        <button class="advanced-layer-trigger${advancedPanelOpen ? " is-open" : ""}" type="button" data-op="toggle-advanced-panel" aria-expanded="${advancedPanelOpen ? "true" : "false"}" aria-controls="advancedLayerPanel">
          <span class="advanced-trigger-copy"><b>扩展高级配置层</b><small>${comboStateLabel}</small></span>
          <span class="advanced-trigger-chevron">${icon("chevronDown")}</span>
        </button>
        <div class="advanced-layer-panel${advancedPanelOpen ? " is-open" : ""}" id="advancedLayerPanel" role="group" aria-label="扩展高级配置层">
          <div class="advanced-panel-head">
            <b>扩展高级配置层</b>
            <span class="advanced-panel-badge${comboEnabled ? " is-on" : ""}">${comboStateLabel}</span>
          </div>
          ${advancedSwitch("comboL2R2", `先按住 ${cfg.triggers.l2} 再按 ${cfg.triggers.r2}`, comboL2R2On)}
          ${advancedSwitch("comboR2L2", `先按住 ${cfg.triggers.r2} 再按 ${cfg.triggers.l2}`, comboR2L2On)}
          <p class="advanced-panel-note">任一功能开启后，下方“选择配置层”会增加对应配置层；关闭时该层立即隐藏。默认方案键位全部关闭。</p>
        </div>
      </div>`;

    return `
      <section class="page page-mapping" aria-labelledby="mapping-title">
        ${pageHead({
          icon: "gamepad",
          kicker: "核心功能 · GRAPHICAL REMAPPING",
          title: "按键映射",
          description: "点选一个实体按键，再为它指定游戏动作。全程图标选择，无需输入键值代码。",
          side: `
            <span class="page-head-badge is-live"><i></i>保存后 1 秒内热生效</span>
            ${advancedLayerControl}`
        }).replace("<h1>按键映射</h1>", '<h1 id="mapping-title">按键映射</h1>')}

        <div class="mapping-grid">
          <article class="card layer-card">
            ${cardTitle(2, "选择配置层", "先确定要编辑哪一层", "")}
            <div class="layer-list-scroll" role="group" aria-label="配置层">${layerGroups}</div>
          </article>

          <article class="card stage-card">
            ${cardTitle(3, "点击手柄按键", "点选实体键，右上角可开关映射连线", calloutToggle)}
            <div class="controller-stage${state.recording ? " is-recording" : ""}${!state.native ? " is-bypassed" : ""}">
              <div class="stage-top">
                <span class="stage-layout">${icon("gamepad")} ${esc(cfg.name)} 布局 <i></i> ${esc(cfg.model)}</span>
                <span class="stage-picked">已选 <b>${pickedKeyMarkup}</b><span class="picked-sep">·</span>${action ? esc(action.name) : '<em>未指定动作</em>'}</span>
              </div>
              <div class="stage-auto-note${state.scene.autoSwitch ? " is-on" : " is-off"}" role="status">${icon("layers")}<span>城镇/副本自动切换${state.scene.autoSwitch ? "已开启" : "已关闭"}</span></div>
              <div class="stage-ambient"></div>
              <div class="controller-display${calloutsVisible ? " has-callouts" : " is-callouts-hidden"}" id="controllerDisplay">
                <div class="callout-column left" aria-label="左侧已映射按键">${calloutsVisible ? leftCallouts : ""}</div>
                <div class="controller-frame" id="controllerFrame" role="group" aria-label="${esc(cfg.model)} 实体按键映射图">
                  ${window.renderController(state.device, state.selectedKey)}
                </div>
                <div class="callout-column right" aria-label="右侧已映射按键">${calloutsVisible ? rightCallouts : ""}</div>
                <svg class="mapping-lines" id="mappingLines" aria-hidden="true" focusable="false"></svg>
                ${state.showMappingCallouts && mappedKeys.length === 0 ? `<div class="callout-empty">${icon("eye")}<span>当前层还没有已映射按键</span></div>` : ""}
              </div>
              <div class="stage-footer">
                <button class="stage-clear-layer-btn" id="mappingClearLayerBtn" type="button" data-op="clear-layer" title="清空当前配置层「${esc(display.title)}」的全部手柄按键映射" aria-label="清空当前配置层「${esc(display.title)}」的全部手柄按键映射"${count > 0 ? "" : " disabled"}>${icon("trash")}<span>清空本层按键</span></button>
                <div class="stage-guide">
                  <span>${icon("mousePointer")} 点选实体按键</span>
                  <span>${icon("route")} 右上角开关映射连线</span>
                  <span>${icon("layers")} 扳机对应左侧配置层</span>
                  <span>${icon("list")} 右侧选择映射游戏动作</span>
                </div>
              </div>
              ${!state.native ? `<div class="stage-bypass">${icon("power")}<span>原生映射已关闭 · 映射仍可编辑，开启并保存后生效</span></div>` : ""}
              ${state.recording ? `
                <div class="record-banner" role="status">
                  <span class="record-pulse"></span>
                  <div><b>正在录制按键</b><small>请点击手柄上的任意按键，或按 Esc 取消</small></div>
                  <button class="btn btn-mini" type="button" data-op="cancel-record">取消</button>
                </div>` : ""}
            </div>
          </article>

          <article class="card actions-card">
            ${cardTitle(4, "选择游戏动作", openCollection ? "点击动作即选中" : "点击集合展开二级菜单", dotToggleControl("toggle-action-mapped-dots", state.showActionMappedDots, "显示任意配置层已设置过的动作提示", "在全部游戏动作右下角显示是否曾被任意配置层设置；默认关闭"))}
            ${actionTools}
            <div class="action-context${openCollection ? " is-submenu" : ""}">
              ${openCollection && !filterActive ? `<button class="action-back" type="button" data-op="action-back" aria-label="返回全部游戏动作">${icon("arrowLeft")}<span>返回</span></button>` : ""}
              <span class="context-icon">${icon(filterActive ? (actionFilter === "recent" ? "clock" : actionFilter === "configured" ? "checkCircle" : actionFilter === "common" ? "star" : "search") : openCollection ? openCollection.icon : "layers")}</span>
              <div><b>${esc(actionMenuCopy.title)}</b><small>${esc(actionMenuCopy.sub)}</small></div>
            </div>
            <div class="action-scroll" role="listbox" aria-label="游戏动作">
              <div class="action-grid">${actionTiles}</div>
            </div>
          </article>
        </div>

        <div class="preview-split">
          <article class="card preview-config-card" aria-label="当前配置层与保存状态">
            <div class="preview-config-head">
              <label class="status-layer-select">
                <span>当前层</span>
                <select id="currentLayerSelect" aria-label="当前配置层">${layerOptions}</select>
              </label>
              <button class="btn btn-outline preview-reset-btn" type="button" data-op="reset-layer">${icon("rotateCcw")}<span>恢复当前配置层默认</span></button>
            </div>
            <div class="status-stats">
              <span class="status-stat is-good">${icon("checkCircle")}<span>已配置 <b>${count}</b> 个按键</span></span>
              <span class="status-stat ${state.dirty ? "is-warn" : "is-good"}" id="saveStatus">${icon(state.dirty ? "clock" : "checkCircle")}<span>${state.dirty ? "未保存修改" : "已保存"}</span></span>
            </div>
          </article>
          <article class="card preview-bar" aria-label="映射结果预览">
            <div class="preview-main">
              <div class="preview-title">
                <span class="step-number">5</span>
                <div class="head-copy"><h2>映射结果预览</h2><small>确认前不会写入</small></div>
              </div>
              <div class="mapping-flow" aria-live="polite">
                ${keyChipGlyph(state, state.selectedKey)}
                <span class="flow-arrow">${icon("arrowRight")}</span>
                <div class="action-chip ${action ? "" : "is-empty"} tone-${action ? action.tone : "slate"}">
                  <span class="action-chip-icon">${icon(action ? action.icon : "minus")}</span>
                  <div><b>${esc(currentActionLabel)}</b><small>${action ? esc(action.meta) : "从右侧选择动作"}</small></div>
                </div>
              </div>
            </div>
            <div class="preview-status is-${status.cls}" id="mappingStatus">
              <span class="status-mark">${status.icon === "dot" ? "<i></i>" : icon(status.icon)}</span>
              <span>${status.text}</span>
            </div>
            <div class="preview-actions">
              <button class="btn btn-record${recordReady ? " is-active" : ""}" type="button" data-op="record">
                ${icon("keyboard")}<span>${recordReady ? "等待按键…" : "输入录制按键"}</span>
              </button>
              <button class="btn btn-danger-ghost" type="button" data-op="clear"${canClear ? "" : " disabled"}>
                ${icon("trash")}<span>清除映射</span>
              </button>
              <button class="btn btn-confirm${confirmReady ? " is-ready" : ""}" type="button" data-op="confirm">
                ${icon("check")}<span>确认映射</span>
              </button>
            </div>
          </article>
        </div>
      </section>`;
  }

  function renderPersistentSaveBar(state) {
    return `
      <footer class="card status-bar persistent-save-bar" aria-label="详细配置与状态（辅助保存区）">
        <div class="status-title">
          <span class="status-aux-icon">${icon("sliders")}</span>
          <div class="head-copy"><h2>详细配置与状态</h2><small>辅助区 · 任意页面可保存</small></div>
        </div>
        <div class="status-actions">
          <button class="btn btn-outline-gold" type="button" data-op="save">${icon("save")}<span>保存</span></button>
          <button class="btn btn-primary" type="button" data-op="save-close">${icon("save")}<span>保存并关闭</span></button>
        </div>
      </footer>`;
  }

  /* ------------------------------------------------------------------ */
  /* 2. Wheel page                                                       */
  /* ------------------------------------------------------------------ */

  function polar(cx, cy, radius, angleDeg) {
    const rad = (angleDeg * Math.PI) / 180;
    return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)];
  }

  function annularSector(cx, cy, outer, inner, start, end) {
    const largeArc = end - start > 180 ? 1 : 0;
    const [ox1, oy1] = polar(cx, cy, outer, start);
    const [ox2, oy2] = polar(cx, cy, outer, end);
    const [ix2, iy2] = polar(cx, cy, inner, end);
    const [ix1, iy1] = polar(cx, cy, inner, start);
    return `M ${ox1.toFixed(2)} ${oy1.toFixed(2)} A ${outer} ${outer} 0 ${largeArc} 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)} L ${ix2.toFixed(2)} ${iy2.toFixed(2)} A ${inner} ${inner} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)} Z`;
  }

  function activeWheelSlots(state) {
    const slots = state.wheel.slotsByTrigger && state.wheel.slotsByTrigger[state.wheel.activeTrigger];
    const fallback = (D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER && D.DEFAULT_WHEEL_SLOTS_BY_TRIGGER[state.wheel.activeTrigger]) || D.DEFAULT_WHEEL_SLOTS;
    return Array.isArray(slots) && slots.length === 8 ? slots : fallback;
  }

  function wheelFunctionForDirection(state, index) {
    return D.getWheelFunction(activeWheelSlots(state)[index]);
  }

  function renderWheelSvg(state) {
    const center = 180;
    const outer = 154;
    const inner = 65;
    const gap = 2.4;
    const active = state.wheel.activeDirection;
    const activeTrigger = triggerLabel(state, state.wheel.activeTrigger);

    const segments = Array.from({ length: 8 }, (_, i) => {
      const mid = -90 + i * 45;
      const start = mid - 22.5 + gap;
      const end = mid + 22.5 - gap;
      const d = annularSector(center, center, outer, inner, start, end);
      const functionId = activeWheelSlots(state)[i];
      const fn = D.getWheelFunction(functionId);
      // Centre the icon + label pair inside each annular segment (65–154).
      // Moving both outward from the old 112 / 82 radii places the combined
      // group around the 109.5px radial midpoint with balanced clearances.
      const [ix, iy] = polar(center, center, 122, mid);
      const [lx, ly] = polar(center, center, 99, mid);
      const isActive = i === active;
      return `
        <g class="wheel-seg${isActive ? " is-active" : ""}" data-wheel-index="${i}" tabindex="0" role="button" aria-label="${esc(D.WHEEL_DIRECTIONS[i] + " " + fn.name)}">
          <path class="wheel-seg-bg" d="${d}"/>
          ${functionId ? `<svg class="wheel-seg-icon" x="${(ix - 13).toFixed(2)}" y="${(iy - 13).toFixed(2)}" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[fn.icon] || ICON_PATHS.info}</svg>
          <text class="wheel-seg-short" x="${lx.toFixed(2)}" y="${(ly + 4).toFixed(2)}" text-anchor="middle">${esc(fn.short)}</text>` : ""}
        </g>`;
    }).join("");

    const ticks = Array.from({ length: 8 }, (_, i) => {
      const angle = -90 + 22.5 + i * 45;
      const [x1, y1] = polar(center, center, 159, angle);
      const [x2, y2] = polar(center, center, 166, angle);
      return `<line class="wheel-tick" x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"/>`;
    }).join("");
    const directionLabels = Array.from({ length: 8 }, (_, i) => {
      const mid = -90 + i * 45;
      const [nx, ny] = polar(center, center, 174, mid);
      return `<text class="wheel-direction-num${i === active ? " is-active" : ""}" x="${nx.toFixed(2)}" y="${ny.toFixed(2)}" text-anchor="middle" dominant-baseline="central">${i + 1}</text>`;
    }).join("");

    return `
      <svg class="wheel-svg" viewBox="0 0 360 360" role="group" aria-label="八方向系统功能轮盘">
        <defs>
          <linearGradient id="wheelActiveFill" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#ffe5b3"/>
            <stop offset=".55" stop-color="#e8b56a"/>
            <stop offset="1" stop-color="#b8782f"/>
          </linearGradient>
          <radialGradient id="wheelCenterFill" cx=".4" cy=".28" r=".85">
            <stop offset="0" stop-color="#2d261a"/>
            <stop offset=".64" stop-color="#17130e"/>
            <stop offset="1" stop-color="#090806"/>
          </radialGradient>
          <filter id="wheelGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="5" stdDeviation="7" flood-color="#f4b45d" flood-opacity=".34"/>
          </filter>
        </defs>
        <circle class="wheel-backdrop" cx="180" cy="180" r="158"/>
        <g class="wheel-ticks">${ticks}</g>
        <g class="wheel-direction-labels">${directionLabels}</g>
        <g class="wheel-segments">${segments}</g>
        <g class="wheel-center" pointer-events="none">
          <circle cx="180" cy="180" r="60" fill="url(#wheelCenterFill)" stroke="rgba(239,190,113,.5)" stroke-width="1.4"/>
          <circle cx="180" cy="180" r="53" fill="none" stroke="rgba(255,225,181,.14)" stroke-width="1" stroke-dasharray="2 5"/>
      <text x="180" y="155" text-anchor="middle" class="wheel-center-small">双击按住</text>
          <text x="180" y="187" text-anchor="middle" class="wheel-center-key">${esc(activeTrigger)}</text>
          <text x="180" y="207" text-anchor="middle" class="wheel-center-hint">松开隐藏</text>
        </g>
      </svg>`;
  }

  function renderStepper(field, value, options) {
    const def = D.PARAM_FIELDS[field];
    const opts = options || {};
    const disabled = Boolean(opts.disabled);
    return `
      <div class="param-stepper${opts.compact ? " is-compact" : ""}${disabled ? " is-disabled" : ""}">
        ${opts.compact ? "" : `<span class="param-label">${esc(def.label)}</span>`}
        <div class="stepper-box">
          <button type="button" data-op="step-param" data-field="${field}" data-delta="-1" aria-label="减少${esc(def.label)}"${disabled ? " disabled" : ""}>${icon("minus")}</button>
          <input type="number" data-param="${field}" value="${esc(value)}" min="${def.min}" max="${def.max}" step="${def.step}" aria-label="${esc(def.label)}"${disabled ? " disabled" : ""}>
          ${def.unit ? `<span class="stepper-unit">${esc(def.unit)}</span>` : ""}
          <button type="button" data-op="step-param" data-field="${field}" data-delta="1" aria-label="增加${esc(def.label)}"${disabled ? " disabled" : ""}>${icon("plus")}</button>
        </div>
      </div>`;
  }

  function paramToggle(scope, flag, title, subtitle, checked, disabled, id) {
    return `
    <div class="param-toggle${checked ? " is-on" : ""}"${id ? ` id="${esc(id)}"` : ""}>
        <div class="param-toggle-copy"><b>${esc(title)}</b><small>${esc(subtitle)}</small></div>
        <button class="switch switch-sm${checked ? " is-on" : ""}" type="button" role="switch" aria-checked="${checked ? "true" : "false"}" aria-label="${esc(title)}" data-op="${scope}" data-flag="${flag}"${disabled ? " disabled" : ""}>
          <span class="switch-knob"></span>
        </button>
      </div>`;
  }

  function renderWheelPage(state) {
    const cfg = deviceCfg(state);
    const trigOrder = ["l1", "l2", "r1", "r2"];
    const activeTrigger = state.wheel.activeTrigger;
    const activeLabel = triggerLabel(state, activeTrigger);
    const activeTriggerName = cfg.triggerNames[activeTrigger] || "";
    const selectedSlot = state.wheel.selectedSlot;
    const slots = activeWheelSlots(state);
    const activeDirection = state.wheel.activeDirection;
    const activeFn = wheelFunctionForDirection(state, activeDirection);
    const previewing = state.wheel.previewing;
    const stick = state.wheel.stick;
    const configuredCount = slots.filter((id) => D.WHEEL_FUNCTIONS.some((fn) => fn.id === id)).length;
    const selectedEmpty = !slots[selectedSlot];
    const holdButton = `
      <button class="btn btn-hold" id="wheelHoldBtn" type="button">
        <span class="hold-key">${esc(activeLabel)}</span>
          <span class="hold-copy"><b>双击并按住</b><small>松开隐藏 · 浮层恢复</small></span>
      </button>`;

    const triggerTiles = trigOrder.map((key) => {
      const isActive = activeTrigger === key;
      const isOn = Boolean(state.wheel.triggers[key]);
      return `
        <div class="trigger-tile${isActive ? " is-active" : ""}${isOn ? " is-enabled" : " is-disabled"}">
          <button type="button" class="trigger-select" data-op="select-trigger" data-trigger="${key}">
            <span class="trigger-key">${esc(cfg.triggers[key])}</span>
            <span class="trigger-copy"><b>${esc(cfg.triggerNames[key])}</b><small>双击唤出</small></span>
          </button>
          <button type="button" class="mini-switch${isOn ? " is-on" : ""}" role="switch" aria-checked="${isOn ? "true" : "false"}" aria-label="启用 ${esc(cfg.triggers[key])} 双击唤出轮盘" data-op="toggle-wheel-trigger" data-trigger="${key}"><span></span></button>
        </div>`;
    }).join("");

    const triggerKeys = ["l1", "l2", "r1", "r2"];
    const itemCollection = D.ACTION_COLLECTIONS.items;
    const itemFunctionIds = D.WHEEL_ITEM_IDS;
    const systemFunctions = D.WHEEL_FUNCTIONS.filter((fn) => !itemFunctionIds.includes(fn.id));
    const itemFunctions = D.WHEEL_FUNCTIONS.filter((fn) => itemFunctionIds.includes(fn.id));
    const openCollection = state.actionCollection === "items" ? itemCollection : null;
    const wheelSearchRaw = String(state.wheelSearch || "").trim();
    const wheelSearchQuery = wheelSearchRaw.toLowerCase();
    const wheelPinyinQuery = wheelSearchQuery.replace(/[^a-z0-9]/g, "");
    const wheelSearchActive = wheelSearchRaw.length > 0;
    const wheelFilter = ["all", "common", "recent", "configured"].includes(state.wheelFilter) ? state.wheelFilter : "all";
    const wheelFilterLabels = { all: "全部", common: "常用", recent: "最近", configured: "已配置" };
    const wheelLibrarySet = new Set(D.WHEEL_FUNCTIONS.map((fn) => fn.id));
    const commonWheelIds = D.COMMON_ACTIONS.filter((id) => wheelLibrarySet.has(id));
    const recentWheelIds = state.recentActions.filter((id) => wheelLibrarySet.has(id));
    const configuredWheelIds = Array.from(new Set(slots.filter((id) => wheelLibrarySet.has(id))));
    const wheelMatchesSearch = (fn) => {
      if (!wheelSearchActive) return true;
      if (`${fn.id} ${fn.name} ${fn.meta}`.toLowerCase().includes(wheelSearchQuery)) return true;
      if (!wheelPinyinQuery) return false;
      const pinyin = (window.DNF_ACTION_PINYIN || {})[fn.id];
      if (!pinyin) return false;
      return pinyin.full.includes(wheelPinyinQuery) || pinyin.initials.includes(wheelPinyinQuery);
    };
    const wheelSearchIds = new Set(
      wheelSearchActive ? D.WHEEL_FUNCTIONS.filter(wheelMatchesSearch).map((fn) => fn.id) : wheelLibrarySet
    );
    let filteredWheelIds = null;
    if (wheelFilter === "common") filteredWheelIds = commonWheelIds.filter((id) => wheelSearchIds.has(id));
    if (wheelFilter === "recent") filteredWheelIds = recentWheelIds.filter((id) => wheelSearchIds.has(id));
    if (wheelFilter === "configured") filteredWheelIds = configuredWheelIds.filter((id) => wheelSearchIds.has(id));
    if (wheelFilter === "all" && wheelSearchActive) filteredWheelIds = Array.from(wheelSearchIds);
    const wheelFilterActive = wheelSearchActive || wheelFilter !== "all";
    const displayedWheelIds = wheelFilterActive ? filteredWheelIds || [] : null;
    const libraryTile = (fn) => {
      const assignedIndices = [];
      slots.forEach((id, index) => {
        if (id === fn.id) assignedIndices.push(index);
      });
      const assignedDirections = assignedIndices.map((index) => D.WHEEL_DIRECTIONS[index]);
      const assignedLabel = assignedDirections.join("·");
      const current = slots[selectedSlot] === fn.id;
      const mappedTriggers = triggerKeys.filter((key) => {
        const triggerSlots = state.wheel.slotsByTrigger && state.wheel.slotsByTrigger[key];
        return Array.isArray(triggerSlots) && triggerSlots.includes(fn.id);
      });
      const mappedAny = mappedTriggers.length > 0;
      const otherDirections = assignedIndices
        .filter((index) => index !== selectedSlot)
        .map((index) => D.WHEEL_DIRECTIONS[index])
        .join("、");
      const title = current
        ? `${fn.name} 已在当前挡位方向 ${D.WHEEL_DIRECTIONS[selectedSlot]}${otherDirections ? `，并同时映射到方向 ${otherDirections}` : ""}`
        : assignedIndices.length > 0
          ? `${fn.name} 已在当前挡位方向 ${assignedLabel}，点击后将同时设置到方向 ${D.WHEEL_DIRECTIONS[selectedSlot]}`
          : `将 ${fn.name} 映射到方向 ${D.WHEEL_DIRECTIONS[selectedSlot]}`;
      const mappedTitle = mappedAny
        ? ` · 已映射至 ${mappedTriggers.map((key) => triggerLabel(state, key)).join(" / ")}`
        : "";
      return `
        <button type="button" class="action-tile tone-${fn.tone}${current ? " is-selected" : ""}${assignedIndices.length > 0 ? " is-wheel-assigned" : ""}" role="option" aria-selected="${current ? "true" : "false"}" data-op="assign-function" data-function="${fn.id}" data-wheel-function="${fn.id}" title="${esc(title + mappedTitle)}">
          ${assignedIndices.length > 0 ? `<span class="tile-wheel-badge${assignedIndices.length > 1 ? " is-multi" : ""}">${esc(assignedLabel)}</span>` : ""}
          ${current ? `<span class="tile-check">${icon("check")}</span>` : ""}
          ${state.showWheelMappedDots && mappedAny ? `<span class="tile-mapped-dot" aria-hidden="true"></span>` : ""}
          <span class="action-icon">${icon(fn.icon)}</span>
          <span class="action-name">${esc(fn.name)}</span>
          <span class="action-meta">${esc(fn.meta)}</span>
        </button>`;
    };
    const displayedFunctions = wheelFilterActive
      ? displayedWheelIds.map((id) => D.getWheelFunction(id)).filter((fn) => fn && fn.id)
      : openCollection
        ? itemFunctions
        : systemFunctions;
    const library = displayedFunctions.map(libraryTile).join("");
    const currentItemSelected = itemFunctionIds.includes(slots[selectedSlot]);
    const itemCollectionTile = `
      <button type="button" class="action-tile is-collection tone-${itemCollection.tone}${currentItemSelected ? " is-selected" : ""}" role="option" aria-selected="${currentItemSelected ? "true" : "false"}" aria-haspopup="menu" data-action-collection="items" aria-label="道具集合，打开二级菜单">
        ${currentItemSelected ? `<span class="tile-check">${icon("check")}</span>` : ""}
        <span class="action-icon">${icon(itemCollection.icon)}</span>
        <span class="action-name">${esc(itemCollection.name)}</span>
        <span class="action-meta">映射猫头鹰一键使用仓库</span>
        <span class="tile-collection-chevron" aria-hidden="true">${icon("chevronRight")}</span>
      </button>`;
    const wheelFilterOptions = [
      { id: "all", label: "全部", count: D.WHEEL_FUNCTIONS.length },
      { id: "common", label: "常用", count: commonWheelIds.length },
      { id: "recent", label: "最近", count: recentWheelIds.length },
      { id: "configured", label: "已配置", count: configuredWheelIds.length }
    ];
    const wheelSearchTools = `
      <div class="action-tools wheel-search-tools">
        <label class="action-search" for="wheelFunctionSearch">
          <span class="action-search-icon">${icon("search")}</span>
          <input id="wheelFunctionSearch" type="search" value="${esc(state.wheelSearch || "")}" placeholder="搜索功能 / 拼音，如 WpCk" autocomplete="off" spellcheck="false" aria-label="搜索系统功能">
          <button class="action-search-clear" type="button" data-op="clear-wheel-search" aria-label="清空功能搜索" title="清空搜索"${wheelSearchRaw ? "" : " hidden"}>${icon("x")}</button>
        </label>
        <div class="action-filter-row" role="group" aria-label="轮盘功能筛选">
          ${wheelFilterOptions
            .map(
              (item) => `<button type="button" class="action-filter${wheelFilter === item.id ? " is-active" : ""}" data-op="set-wheel-filter" data-filter="${item.id}" aria-pressed="${wheelFilter === item.id ? "true" : "false"}">${item.label}<span>${item.count}</span></button>`
            )
            .join("")}
        </div>
      </div>`;
    const wheelSearchEmpty = wheelFilterActive && !displayedFunctions.length
      ? wheelSearchActive
        ? `<div class="action-empty-state wheel-search-empty"><span class="action-empty-icon">${icon("search")}</span><b>未找到匹配功能</b><small>试试功能名、全拼或首字母，例如 HUDONG、WpCk</small><button type="button" class="action-search-reset" data-op="clear-wheel-search">清除搜索</button></div>`
        : `<div class="action-empty-state wheel-filter-empty" role="status"><span class="action-empty-icon">${wheelFilter === "recent" ? icon("clock") : icon("checkCircle")}</span><b>${wheelFilter === "recent" ? "还没有最近功能" : "当前挡位还没有配置功能"}</b><small>${wheelFilter === "recent" ? "在按键映射确认动作或直接设置轮盘映射后，会自动收录到这里。" : "先选择一个轮盘方向，再从功能库选择要使用的系统功能。"}</small></div>`
      : "";
    const wheelContext = wheelFilterActive
      ? wheelSearchActive
        ? `<b>搜索结果 · ${displayedFunctions.length} 项</b><small>${wheelFilter !== "all" ? `${wheelFilterLabels[wheelFilter]} · ` : ""}${esc(wheelSearchRaw)} · 中文 / 全拼 / 首字母</small>`
        : `<b>${wheelFilterLabels[wheelFilter]}功能 · ${displayedFunctions.length} 项</b><small>${wheelFilter === "recent" ? "确认映射或设置轮盘后自动收录" : wheelFilter === "configured" ? "当前扳机挡位已使用的功能" : "轮盘可直接映射的常用功能"}</small>`
      : openCollection
        ? `<b>${esc(openCollection.name)}</b><small>二级菜单 · 共 ${openCollection.items.length} 项</small>`
        : `<b>左上角显示选择方向，右下角显示是否设置</b>`;

    return `
      <section class="page page-wheel" aria-labelledby="wheel-title">
        ${pageHead({
          icon: "joystick",
          kicker: "系统功能 · RADIAL QUICK WHEEL",
          title: "摇杆轮盘",
          description: "双击并按住扳机唤出轮盘，移动右摇杆到目标功能区域，松手即可运行所选功能。",
          side: `
            <span class="page-head-badge is-live"><i></i>8 向轮盘 · ${D.SYSTEM_FUNCTION_ACTIONS.length} 项系统功能 · ${itemFunctionIds.length} 项道具</span>
            `
        }).replace("<h1>摇杆轮盘</h1>", '<h1 id="wheel-title">摇杆轮盘</h1>')}

        <div class="wheel-top-grid">
          <div class="wheel-left-stack">
            <article class="card wheel-entry-card">
              ${cardTitle(2, "双击扳机唤出", "点击键名切换挡位；各挡位独立保存", "")}
              <div class="wheel-entry-body">
                <div class="wheel-entry-list">${triggerTiles}</div>
                <div class="wheel-rules is-inline">
                  <span>${icon("eye")} 按住触发键时显示</span>
                  <span>${icon("x")} 松开触发键时消失</span>
                </div>
              </div>
            </article>

            <article class="card preview-config-card wheel-reset-card">
              <div class="preview-config-head">
                <div class="wheel-current-entry">
                  <small>当前挡位</small>
                  <b><span class="wheel-entry-key">${esc(activeLabel)}</span><span>${esc(activeTriggerName)}</span></b>
                </div>
            <button class="btn btn-outline preview-reset-btn wheel-reset-btn" type="button" data-op="reset-wheel">
              ${icon("rotateCcw")}<span>恢复当前挡位默认</span>
            </button>
              </div>
              <div class="status-stats">
                <span class="status-stat is-good">${icon("checkCircle")}<span>已配置 <b>${configuredCount}</b> 个方向</span></span>
                <span class="status-stat ${state.dirty ? "is-warn" : "is-good"}" id="wheelSaveStatus">${icon(state.dirty ? "clock" : "checkCircle")}<span>${state.dirty ? "未保存修改" : "已保存"}</span></span>
              </div>
            </article>
          </div>

          <article class="card wheel-stage-card">
            ${cardTitle(3, "轮盘预览", "配置视图始终展示轮盘 · 按住预览模拟呼出状态", holdButton)}
            <div class="wheel-stage${previewing ? " is-previewing" : ""}" id="wheelStage">
              <div class="wheel-stage-top">
                <span class="stage-tip">${icon("joystick")}<span class="stage-tip-main"><span>右摇杆八方向选择</span><span class="tip-sep">·</span><span>移动摇杆选择功能区域</span><span class="tip-sep">·</span><span>摇杆选择后松开摇杆运行</span></span></span>
                  <span class="preview-state${previewing ? " is-live" : ""}"><i></i><span id="wheelStateText">${previewing ? "双击并按住 · 轮盘显示 · 浮层已隐藏" : "已松开 · 轮盘隐藏 · 浮层恢复"}</span></span>
              </div>
              <div class="wheel-stage-body">
                <div class="wheel-center-wrap">
                  <div class="wheel-host" id="wheelHost">${renderWheelSvg(state)}</div>
                </div>
              </div>
              <button class="wheel-clear-all-btn" id="wheelClearAllBtn" type="button" data-op="clear-wheel-all" title="清空 ${esc(activeLabel)} 当前挡位的全部轮盘映射" aria-label="清空当前挡位 ${esc(activeLabel)} 的全部轮盘映射"${configuredCount > 0 ? "" : " disabled"}>${icon("trash")}<span>清空轮盘</span></button>
              <div class="wheel-readout">
                <span class="wheel-readout-copy" aria-live="polite"><span>当前方向</span><b id="wheelReadout">${esc(D.WHEEL_DIRECTIONS[activeDirection])} · ${esc(activeFn.name)}</b></span>
                <button class="wheel-clear-key-btn" id="wheelClearKeyBtn" type="button" data-op="clear-wheel-direction" title="清除当前挡位所选方向（方向 ${esc(D.WHEEL_DIRECTIONS[selectedSlot])}）的按键映射" aria-label="清除当前方向 ${esc(D.WHEEL_DIRECTIONS[selectedSlot])} 的按键映射"${selectedEmpty ? " disabled" : ""}>清除按键</button>
              </div>
            </div>
          </article>

          <article class="card actions-card wheel-library-card">
            ${cardTitle(4, "选择系统功能", "先点轮盘方向，再点下方功能进行映射", dotToggleControl("toggle-wheel-mapped-dots", state.showWheelMappedDots, "显示右下角任意扳机挡位已设置提示", "显示或隐藏右下角任意挡位已设置过的提示圆点；默认开启"))}
            ${wheelSearchTools}
            <div class="action-context wheel-library-context${openCollection && !wheelFilterActive ? " is-submenu" : ""}">
              ${openCollection && !wheelFilterActive ? `<button class="action-back" type="button" data-op="action-back" aria-label="返回全部功能">${icon("arrowLeft")}<span>返回</span></button>` : ""}
              <span class="context-icon">${icon(wheelFilterActive ? (wheelSearchActive ? "search" : wheelFilter === "recent" ? "clock" : wheelFilter === "configured" ? "checkCircle" : wheelFilter === "common" ? "star" : "layers") : openCollection ? openCollection.icon : "info")}</span>
              <div>
                ${wheelContext}
              </div>
            </div>
            <div class="action-scroll" role="listbox" aria-label="${openCollection ? esc(openCollection.name) : "系统功能库"}">
              <div class="action-grid">${openCollection || wheelFilterActive ? "" : itemCollectionTile}${library}${wheelSearchEmpty}</div>
            </div>
          </article>
        </div>

        <section class="card stick-card">
          <div class="stick-head">
            <div class="section-title-line"><span class="feature-icon is-small">${icon("joystick")}</span><div class="head-copy"><h2>摇杆手感</h2><small>原版参数保留 · 仅重新组织为图形化控件</small></div></div>
          </div>
          <div class="stick-controls">
            <div class="stick-row stick-row-one">
                ${paramToggle("toggle-stick", "sprint", "推满后双击奔跑", "摇杆推满后，双击推满方向触发奔跑", stick.sprint)}
              ${renderStepper("deadzone", stick.deadzone)}
              ${renderStepper("run", stick.run)}
              ${renderStepper("interval", stick.interval)}
            </div>
          </div>
        </section>
      </section>`;
  }

  /* ------------------------------------------------------------------ */
  /* 3. Scene & extensions page                                          */
  /* ------------------------------------------------------------------ */

  function sceneToggle(flag, label, checked, disabled) {
    return switchButton("toggle-scene", `data-flag="${flag}"`, checked, label, false, disabled ? " is-locked" : "");
  }

  function renderScenePage(state) {
    const scene = state.scene;
    const cfg = deviceCfg(state);
    const stick = state.wheel.stick;
    const wheelHudKeys = [cfg.triggers.l1, cfg.keys.west, cfg.keys.south, cfg.keys.east, cfg.keys.north, cfg.triggers.r1]
      .map((text, index) => `<span class="hud-key${index === 2 ? " is-hot" : ""}">${esc(text)}</span>`)
      .join("");
    const opacity = Number(scene.overlayOpacity) || 82;

    return `
      <section class="page page-scene" aria-labelledby="scene-title">
        ${pageHead({
          icon: "layers",
          kicker: "内置辅助 · SCENE & EXTENSIONS",
          title: "场景与扩展",
          description: "只保留城镇 / 副本自动切层、副本防误触退图，以及浮层、轮盘 HUD 与右摇杆辅助。",
          side: `
            <span class="page-head-badge is-live"><i></i>城镇 / 副本自动切层</span>
            <span class="page-head-badge is-ghost">${icon("shield")} 副本防误触退图</span>`
        }).replace("<h1>场景与扩展</h1>", '<h1 id="scene-title">场景与扩展</h1>')}

        <div class="scene-grid">
          <article class="card scene-rules-card">
            ${featureHead("layers", "场景切换与防误触", "自动切层与退图保护", `<span class="head-badge${scene.autoSwitch ? " is-on" : ""}">自动切层${scene.autoSwitch ? "已开启" : "已关闭"}</span>`)}
            <div class="scene-body scene-body-compact">
              <div class="scene-switch-row">
                <div><b>城镇 / 副本自动切层</b><small>根据场景切换到对应子层；两套键位分别保存、互不共用</small></div>
                ${sceneToggle("autoSwitch", "城镇 / 副本自动切层", scene.autoSwitch)}
              </div>

              <div class="safety-row">
                <div class="safety-copy"><span class="safety-icon">${icon("shield")}</span><div><b>副本防误触退图</b><small>长按 MINUS / View 350ms，避免误触离开副本</small></div></div>
                ${sceneToggle("antiMistouch", "副本防误触退图", scene.antiMistouch)}
              </div>
            </div>
          </article>

          <article class="card overlay-card">
            ${featureHead("eye", "浮层与辅助", "浮层、轮盘 HUD 与右摇杆输入辅助", `<span class="head-badge is-soft">${icon("monitor")} HUD 实时预览</span>`)}
            <div class="overlay-body">
              <div class="overlay-options">
            ${paramToggle("toggle-scene", "dynamicOverlay", "游戏内动态按键浮层", "显示在游戏画面上的按键提示", scene.dynamicOverlay)}
                ${paramToggle("toggle-scene", "miniCopy", "常驻小抄", "持续显示键位备忘", scene.miniCopy)}
                ${paramToggle("toggle-scene", "debugHighlight", "调试按键高亮", "高亮当前按下的按键（调试用）", scene.debugHighlight)}
                <div class="opacity-row">
                  <div class="opacity-head"><span>浮层透明度</span><b id="overlayOpacityValue">${opacity}%</b></div>
                  <input type="range" id="overlayOpacity" min="20" max="100" step="1" value="${opacity}" aria-label="浮层透明度">
                </div>
              </div>
              <div class="overlay-preview-wrap">
                <div class="overlay-preview-head"><span>浮层预览</span><small>HUD</small></div>
                <div class="overlay-preview${scene.dynamicOverlay ? "" : " is-off"}" id="overlayPreview" style="--hud-opacity:${opacity / 100}">
                  <div class="hud-mini-title"><i></i><span>动态按键浮层</span></div>
                  <div class="hud-mini-keys">
                    <span class="is-hot">${esc(cfg.keys.west)}</span>
                    <span>${esc(cfg.keys.south)}</span>
                    <span>${esc(cfg.keys.east)}</span>
                    <span>${esc(cfg.keys.north)}</span>
                    <span>${esc(cfg.triggers.l1)}</span>
                    <span>${esc(cfg.triggers.r2)}</span>
                  </div>
                  <div class="hud-mini-extra${scene.miniCopy ? " is-visible" : ""}">${icon("keyboard")} <span>小抄：${esc(cfg.triggers.l1)} ${esc(cfg.triggers.l2)} ${esc(cfg.triggers.r1)} ${esc(cfg.triggers.r2)}</span></div>
                  <div class="hud-mini-extra is-debug${scene.debugHighlight ? " is-visible" : ""}">${icon("terminal")} <span>高亮：${esc(cfg.keys.west)} / ${esc(cfg.keys.south)} 已触发</span></div>
                  ${scene.dynamicOverlay ? "" : `<div class="hud-mini-off">${icon("eyeOff")} 动态浮层已关闭</div>`}
                </div>
                <small>透明度与辅助开关实时反映到预览</small>
              </div>
              <div class="scene-aux-row">
                <div class="scene-wheel-hud" aria-label="浮动手柄按键 HUD 预览">
                  <div class="scene-wheel-hud-head"><span class="hud-live"></span><b>浮动手柄按键</b><small>HUD</small></div>
                  <div class="scene-wheel-hud-keys">${wheelHudKeys}</div>
                  <div class="scene-wheel-hud-note">${icon("eyeOff")}<span>轮盘按住期间自动隐藏</span></div>
                </div>
                <div class="scene-aux-controls" aria-label="右摇杆输入辅助">
                  ${paramToggle("toggle-stick", "mouse", "右摇杆鼠标模拟", "右摇杆控制指针移动", stick.mouse)}
                  ${renderStepper("mouseSpeed", stick.mouseSpeed)}
                  ${paramToggle("toggle-stick", "l3r3", "L3 + R3 快捷菜单", "定式文 / 内辅", stick.l3r3)}
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>`;
  }

  /* ------------------------------------------------------------------ */
  /* 4. Vibration page                                                   */
  /* ------------------------------------------------------------------ */

  function hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function gauss(x, center, width) {
    const dx = (x - center) / width;
    return Math.exp(-0.5 * dx * dx);
  }

  function eventEnvelope(type, t) {
    if (type === "idle") return 0.06 + 0.06 * gauss(t, 0.5, 0.3);
    if (type === "hit") return 1.0 * gauss(t, 0.38, 0.045) + 0.42 * gauss(t, 0.47, 0.06);
    if (type === "crit") return 1.15 * gauss(t, 0.3, 0.04) + 1.0 * gauss(t, 0.49, 0.06) + 0.3 * gauss(t, 0.62, 0.08);
    if (type === "shake") return 0.42 * gauss(t, 0.42, 0.24) + 0.25 * gauss(t, 0.7, 0.12);
    if (type === "hurt") return 0.95 * gauss(t, 0.32, 0.04) + 0.5 * gauss(t, 0.43, 0.09);
    if (type === "kill") return 0.7 * gauss(t, 0.36, 0.06) + 0.95 * gauss(t, 0.56, 0.07) + 0.2 * gauss(t, 0.74, 0.1);
    return 0.42 * gauss(t, 0.5, 0.24) + 0.16 * gauss(t, 0.72, 0.1);
  }

  function makeWavePaths(type, strengthValue, width, height) {
    const w = width || 440;
    const h = height || 104;
    const n = 118;
    const baseline = h / 2;
    const strength = Math.max(0.08, Math.min(1.2, (Number(strengthValue) || 65) / 100));
    const amp = h * 0.39 * strength;
    const seed = hashString(type || "idle");
    let rnd = seed || 1;
    const random = () => {
      rnd ^= rnd << 13;
      rnd ^= rnd >>> 17;
      rnd ^= rnd << 5;
      return ((rnd >>> 0) / 4294967295) * 2 - 1;
    };
    const line = [];
    const fill = [];
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1);
      const x = t * w;
      const env = eventEnvelope(type, t);
      const carrier =
        Math.sin(i * 1.63 + (seed % 7)) * 0.55 +
        Math.sin(i * 3.71 + (seed % 5) * 0.7) * 0.25 +
        random() * 0.38;
      const y = baseline - amp * env * carrier;
      line.push([x, Math.max(2, Math.min(h - 2, y))]);
    }
    const lineD = line.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
    const areaD = `${lineD} L ${w} ${h} L 0 ${h} Z`;
    return { line: lineD, area: areaD };
  }

  function eventSparkPath(type, strengthValue) {
    return makeWavePaths(type, strengthValue, 96, 34).line;
  }

/* Legacy renderer retained for source history; it is not exported by DNF_VIEW.
 * Its debug-console copy contains prototype-only labels and is not part of the
 * live UI. Do not port this renderer into the production build. */
function renderVibrationPage(state) {
    const vib = state.vibration;
    const enabled = Boolean(vib.enabled);
    const strength = D.getStrength(vib.strength);
    const activeEvent = D.VIBRATION_EVENTS.find((ev) => ev.id === vib.event) || D.VIBRATION_EVENTS[0];
    const wave = makeWavePaths(activeEvent.id, strength.value, 440, 104);
    const disabled = !enabled;
    const strengthButtons = D.STRENGTH_LEVELS.map((level) => {
      const selected = level.id === vib.strength;
      const bars = Array.from({ length: 4 }, (_, i) => `<i class="${i < level.bars ? "is-on" : ""}" style="height:${8 + i * 4}px"></i>`).join("");
      return `
        <button type="button" class="strength-option${selected ? " is-selected" : ""}" data-op="set-strength" data-strength="${level.id}" aria-pressed="${selected ? "true" : "false"}"${disabled ? " disabled" : ""}>
          <span class="strength-bars">${bars}</span>
          <span class="strength-name">${esc(level.label)}</span>
          <small>${level.value}%</small>
        </button>`;
    }).join("");

    const events = D.VIBRATION_EVENTS.map((ev, index) => {
      const selected = ev.id === activeEvent.id;
      return `
        <button type="button" class="event-tile tone-${ev.tone}${selected ? " is-active" : ""}" data-op="play-event" data-event="${ev.id}" aria-pressed="${selected ? "true" : "false"}"${disabled ? " disabled" : ""}>
          <span class="event-icon">${icon(ev.icon)}</span>
          <span class="event-copy"><b>${esc(ev.name)}</b><small>事件 ${String(index + 1).padStart(2, "0")}</small></span>
          <svg class="event-spark" viewBox="0 0 96 34" preserveAspectRatio="none" aria-hidden="true"><path d="${eventSparkPath(ev.id, strength.value)}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>`;
    }).join("");

    const leftLevel = Math.round(strength.value * 0.94);
    const rightLevel = strength.value;
    const consoleDisabled = disabled ? " disabled" : "";

    return `
      <section class="page page-vibration${enabled ? "" : " is-off"}" aria-labelledby="vibration-title">
        ${pageHead({
          icon: "vibration",
          kicker: "高级设置 · ACT12 FEEDBACK",
          title: "打击震动",
          description: "管理 ACT12 原生打击震动、六类事件覆盖与震动强度；保留退图 / 失焦停震和存档自动备份。",
          side: `
            <span class="page-head-badge is-live"><i></i>保存后 1 秒内热生效</span>
            <span class="page-head-badge is-ghost">${icon("usb")} XInput 双马达直通</span>`
        }).replace("<h1>打击震动</h1>", '<h1 id="vibration-title">打击震动</h1>')}

        <div class="vibration-top-grid">
          <article class="card vibration-hero">
    ${featureHead("vibration", "ACT12 原生打击震动", "HIT FEEDBACK · XINPUT DUAL MOTOR", "")}
            <div class="hero-body hero-body-v15">
              <div class="hero-copy">
                <div class="hero-watermark" aria-hidden="true">ACT12</div>
                <span class="hero-eyebrow">NATIVE HIT VIBRATION</span>
                <h3>让每一次命中，都有回应。</h3>
                <p class="hero-copy-two-lines"><span>覆盖命中、暴击、震屏、受击、击杀与结算六类事件。</span><span>退图或窗口失焦时自动停震，不留下持续震动。</span></p>
              </div>
              <div class="strength-panel">
                <div class="strength-head"><div><span>震动强度</span></div></div>
                <div class="strength-options">${strengthButtons}</div>
                <div class="strength-notes">
                  <span>${icon("shield")} 退图 / 失焦自动停震</span>
                  <span>${icon("usb")} XInput 双马达直通</span>
                </div>
              </div>
            </div>
          </article>

          <article class="card debug-console" id="debugConsole">
            <div class="console-head">
              <span class="console-dots" aria-hidden="true"><i></i><i></i><i></i></span>
              <div class="console-title"><h2>震动调试台</h2><small>DEBUG CONSOLE · 界面演示</small></div>
              <span class="console-tag">${icon("terminal")} 调试视图</span>
            </div>
            <div class="console-body">
              <div class="waveform-card">
                <div class="waveform-head">
                  <div><span>测试脉冲</span><b id="consoleEventName">当前预览 · ${esc(activeEvent.name)}</b></div>
                  <span class="wave-time">2.4s</span>
                </div>
                <div class="oscilloscope">
                  <svg viewBox="0 0 440 104" preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                      <linearGradient id="waveFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stop-color="#efb35e" stop-opacity=".36"/>
                        <stop offset="1" stop-color="#efb35e" stop-opacity="0"/>
                      </linearGradient>
                    </defs>
                    <g class="scope-grid">
                      <line x1="0" y1="26" x2="440" y2="26"/><line x1="0" y1="52" x2="440" y2="52"/><line x1="0" y1="78" x2="440" y2="78"/>
                      <line x1="110" y1="0" x2="110" y2="104"/><line x1="220" y1="0" x2="220" y2="104"/><line x1="330" y1="0" x2="330" y2="104"/>
                    </g>
                    <path class="scope-area" id="consoleWaveArea" d="${wave.area}"/>
                    <path class="scope-glow" id="consoleWaveGlow" d="${wave.line}"/>
                    <path class="scope-line" id="consoleWaveLine" d="${wave.line}"/>
                    <line class="scope-playhead" x1="0" y1="0" x2="0" y2="104"/>
                  </svg>
                </div>
                <div class="motor-meters">
                  <div class="motor-meter"><span>左马达</span><div class="meter-track"><i style="width:${leftLevel}%"></i></div><b>${leftLevel}%</b></div>
                  <div class="motor-meter"><span>右马达</span><div class="meter-track"><i style="width:${rightLevel}%"></i></div><b>${rightLevel}%</b></div>
                </div>
              </div>
              <div class="console-info-grid">
                <div><small>后端直连</small><b>XInput / Switch Pro / DualSense</b></div>
                <div><small>下发通道</small><b>XInput 双马达</b></div>
                <div><small>停震保护</small><b>退图 / 失焦自动停震</b></div>
                <div><small>配置备份</small><b>存档导出自动备份</b></div>
              </div>
              <div class="console-log" aria-hidden="true">
                <div class="log-head"><span>事件流</span><small>示意日志 · 不连接底层</small></div>
                <div class="log-lines">
                  <div class="log-line"><span class="log-time">00:00.000</span><span class="log-tag is-ready">BOOT</span><span class="log-text">ACT12 调试视图已就绪</span></div>
                  <div class="log-line"><span class="log-time">00:00.012</span><span class="log-tag is-ready">READY</span><span class="log-text">XInput / Switch Pro / DualSense 原生直连</span></div>
                  <div class="log-line"><span class="log-time">00:00.084</span><span class="log-tag is-event">EVENT</span><span class="log-text" id="consoleLogEvent">${esc(activeEvent.name)}事件 → 下发测试脉冲</span></div>
                  <div class="log-line"><span class="log-time">00:00.146</span><span class="log-tag is-safe">GUARD</span><span class="log-text">退图 / 失焦自动停震已挂载</span></div>
                  <div class="log-line"><span class="log-time">00:00.210</span><span class="log-tag is-safe">BACKUP</span><span class="log-text">存档导出自动备份已启用</span></div>
                </div>
              </div>
              <div class="console-actions">
                <button class="btn btn-test" type="button" id="vibrationTestBtn" data-op="test-vibration"${consoleDisabled}>${icon("play")}<span>试听震动</span></button>
                <p id="vibrateStatus">${enabled ? "待机 · 点击试听当前事件脉冲" : "打击震动已关闭 · 开启后可试听"}</p>
              </div>
            </div>
          </article>
        </div>

        <article class="card events-card">
          ${featureHead("activity", "ACT12 事件覆盖", "六类打击事件 · 点击卡片可预览对应节奏", `<span class="head-note">${icon("info")} 波形为界面示意</span>`)}
          <div class="events-grid">${events}</div>
          <div class="events-foot">
            <span>${icon("usb")} XInput / Switch Pro / DualSense 原生直连</span><i></i>
            <span>${icon("shield")} 退图 / 失焦自动停震</span><i></i>
            <span>${icon("save")} 存档导出自动备份</span><i></i>
            <span>${icon("clock")} 保存后 1 秒内热生效</span>
          </div>
        </article>
      </section>`;
  }

  /* ------------------------------------------------------------------ */
  /* V1.14 — rebuilt scene page, quick menu, game-style overlay preview  */
  /* ------------------------------------------------------------------ */

  function controllerKeyOrder(state) {
    const spec = window.getControllerSpec ? window.getControllerSpec(state.device) : { hotspots: [] };
    return (spec.hotspots || []).map((item) => item.key);
  }

  function layerCodeEntries(state, layerOrId) {
    const layer = typeof layerOrId === "string" ? getLayer(state, layerOrId) : layerOrId;
    const map = layerMapping(state, layer);
    return controllerKeyOrder(state)
      .filter((key) => map[key])
      .map((key) => ({ key, actionId: map[key], action: D.getAction(map[key]) }));
  }

  function layerCodeString(state, layerOrId, separator) {
    const sep = separator || "  ";
    return layerCodeEntries(state, layerOrId)
      .map((entry) => `${entry.key}→${entry.actionId}`)
      .join(sep);
  }

  function advancedLayerLabel(state, layer) {
    return layerDisplay(state, layer).selectLabel || layerDisplay(state, layer).statusName || layerDisplay(state, layer).title;
  }

  function overlayMapRow(state, key, map, debugOn) {
    const actionId = map[key];
    const action = actionId ? D.getAction(actionId) : null;
    const debug = debugOn && actionId && state.selectedKey === key;
    const label = keyLabel(state, key);
    const psGlyph = state.device === "playstation"
      ? { "△": "is-ps-triangle", "□": "is-ps-square", "○": "is-ps-circle", "×": "is-ps-cross" }[label]
      : "";
    const keyHtml = psGlyph
      ? `<span class="gop-glyph ${psGlyph}">${esc(label)}</span>`
      : esc(label);
    return `
    <div class="gop-row${key === "l3" ? " is-l3" : ""}${actionId ? "" : " is-empty"}${debug ? " is-debug" : ""}">
        <span class="gop-key">${keyHtml}</span>
        <span class="gop-eq">=</span>
        <span class="gop-action">${esc(action ? action.name : "未设置")}</span>
    </div>`;
  }

  function overlayNoteActionName(actionId) {
    if (!actionId) return "未设置";
    if (actionId === "mapN") return "地图";
    if (actionId === "escMenu") return "关闭";
    return (D.getAction(actionId) || {}).name || actionId;
  }

  function renderGameOverlayPreview(state, cfg) {
    const scene = state.scene;
    const stick = state.wheel.stick;
    const opacity = Number(scene.overlayOpacity) || 82;
    const scale = Number(scene.overlayScale) || 70;
    const actualScale = overlayActualScale(scale);
    const previewLayer = getLayer(state, state.selectedLayer);
    const previewMap = layerMapping(state, previewLayer);
    const previewDisplay = layerDisplay(state, previewLayer);
    const previewLayerName = previewDisplay.selectLabel || previewDisplay.statusName || previewDisplay.title;
    const previewMode = "常驻显示/松手隐藏";
    const debugOn = Boolean(scene.debugHighlight);
    const spec = window.getControllerSpec ? window.getControllerSpec(state.device) : { image: "" };
  const stickChipStyle = (key, direction) => {
      const spot = (spec.hotspots || []).find((item) => item.key === key);
      if (!spot) return "";
      let centerX = spot.cx + spot.w * 0.22 * direction;
      let top = spot.cy + spot.h / 2 + spot.h * 0.1;
      if (state.device === "playstation") {
        const leftStick = (spec.hotspots || []).find((item) => item.key === "l3");
        const rightStick = (spec.hotspots || []).find((item) => item.key === "r3");
        if (leftStick && rightStick) {
          const axis = 640;
          const leftDistance = (axis - leftStick.cx) + leftStick.w * 0.22;
          const rightDistance = (rightStick.cx - axis) + rightStick.w * 0.22;
          const mirrorDistance = (leftDistance + rightDistance) / 2;
          const leftTop = leftStick.cy + leftStick.h / 2 + leftStick.h * 0.1;
          const rightTop = rightStick.cy + rightStick.h / 2 + rightStick.h * 0.1;
          centerX = axis + (key === "l3" ? -mirrorDistance : mirrorDistance);
          top = (leftTop + rightTop) / 2;
        }
      }
      return ` style="left:${((centerX / 1280) * 100).toFixed(2)}%;top:${((top / 860) * 100).toFixed(2)}%;right:auto;bottom:auto;transform:translateX(-50%)"`;
    };
    const row = (key) => overlayMapRow(state, key, previewMap, debugOn);
    const triggerRow = ["l2", "l1", "r1", "r2"]
      .map((key) => {
        const action = previewMap[key] ? D.getAction(previewMap[key]) : null;
        return `<span class="gop-trigger${action ? "" : " is-empty"}"><b>${esc(triggerLabel(state, key))}</b><i>=</i><span>${esc(action ? action.name : "未设置")}</span></span>`;
      })
      .join("");
    const leftKeys = ["dpad-up", "dpad-left", "dpad-right", "dpad-down", "l3"];
    const rightKeys = ["north", "west", "east", "south", "r3"];
  const createKey = cfg.keys.create;
  const optionsKey = cfg.keys.options;
  const referenceConfig = window.DNF_REFERENCE_BACKGROUNDS || {};
  const referenceSlots = referenceConfig.slots || {};
  const referenceOrder = Array.isArray(referenceConfig.order) ? referenceConfig.order : ["A", "S", "D", "F", "G", "H"];
  const referenceSlotId = referenceSlots[state.referenceBackgroundSlot] ? state.referenceBackgroundSlot : "A";
  const activeReference = referenceSlots[referenceSlotId] || { id: "A", name: "无背景", previewLabel: "A · 无背景", image: "", tag: "", hud: false };
    const miniCopy = scene.miniCopy
      ? `<div class="gop-mini-copy">${icon("keyboard")}<span>${esc(createKey)} = ${esc(overlayNoteActionName(previewMap.create))} · ${esc(optionsKey)} = ${esc(overlayNoteActionName(previewMap.options))}</span></div>`
      : "";
    const debugBadge = debugOn
      ? `<div class="gop-debug">${icon("terminal")}<span>调试高亮：${esc(keyLabel(state, state.selectedKey))} 已触发</span></div>`
      : "";
    const notes = miniCopy || debugBadge ? `<div class="gop-notes">${miniCopy}${debugBadge}</div>` : "";
    const frame = `
      <div class="gop-frame">
        <div class="gop-header">
          <span class="gop-header-title">${esc(previewLayerName)} · ${esc(previewMode)}</span>
          <span class="gop-header-pill">${icon("eye")} 浮层</span>
        </div>
        <div class="gop-triggers">${triggerRow}</div>
        <div class="gop-main">
          <div class="gop-col left">${leftKeys.map(row).join("")}</div>
          <div class="gop-center">
            <div class="gop-pad">
              <img class="gop-pad-photo" src="${esc(spec.image || "")}" alt="" draggable="false" aria-hidden="true">
              <span class="gop-pad-chip is-l2">${esc(cfg.triggers.l2)}</span>
              <span class="gop-pad-chip is-r2">${esc(cfg.triggers.r2)}</span>
              <span class="gop-pad-chip is-l1">${esc(cfg.triggers.l1)}</span>
              <span class="gop-pad-chip is-r1">${esc(cfg.triggers.r1)}</span>
              <span class="gop-pad-chip is-l3"${stickChipStyle("l3", -1)}>L3</span>
              <span class="gop-pad-chip is-r3"${stickChipStyle("r3", 1)}>R3</span>
            </div>
          </div>
          <div class="gop-col right">${rightKeys.map(row).join("")}</div>
        </div>
        ${notes}
        <div class="gop-footer">${icon("info")}<span>短按 ${esc(createKey)} + ${esc(optionsKey)} 切常显 · 长按切按住模式 · L3 + R3 菜单${stick.l3r3 ? "已开启" : "已关闭"}</span></div>
      </div>`;
  const referenceArt = activeReference.image
    ? `<img class="dnf-ref-art" src="${esc(activeReference.image)}" alt="" draggable="false">`
    : "";
  const referenceHud = activeReference.hud
    ? `
  <div class="dnf-ref-brand">
  <span class="dnf-ref-logo">DNF</span>
  <span class="dnf-ref-brand-copy"><b>地下城与勇士</b><small>游戏画面参照 · 1440×900</small></span>
  </div>
  <div class="dnf-ref-map">
  <b>赫顿玛尔</b>
  <span class="dnf-ref-map-grid"><i></i><i></i><i></i><i></i><i></i><i></i></span>
  <small>赛丽亚旅馆</small>
  </div>
  <div class="dnf-ref-vitals">
  <span class="dnf-ref-orb is-hp"><b>HP</b><small>100%</small></span>
  <span class="dnf-ref-orb is-mp"><b>MP</b><small>100%</small></span>
  </div>
  <span class="dnf-ref-npc">赛丽亚</span>`
    : "";
  const referenceTag = activeReference.tag ? `<span class="dnf-ref-scale-tag" data-ui-only="prototype">${esc(activeReference.tag)}</span>` : "";
  const referenceEmpty = referenceSlotId !== "A" && !activeReference.image
    ? `<div class="dnf-ref-empty">${icon("camera")}<b>${esc(activeReference.name || "作者背景")}</b><small>尚未配置图片</small></div>`
    : "";
  const dnfReference = `
  <div class="dnf-ref-layer${activeReference.image ? "" : " is-empty"}${activeReference.hud ? " has-hud" : ""}" data-reference-slot="${esc(referenceSlotId)}" aria-hidden="true">
  ${referenceArt}${referenceHud}${referenceTag}${referenceEmpty}
  </div>`;
  const referenceSlotPicker = `
  <div class="reference-slot-picker" role="group" aria-label="浮层参照背景 ASDFGH">
  <span class="reference-slot-label">背景</span>
  ${referenceOrder.map((slotId) => {
    const slot = referenceSlots[slotId] || { name: slotId };
    const selected = slotId === referenceSlotId;
    return `<button class="reference-slot-btn${selected ? " is-selected" : ""}" type="button" data-op="set-reference-slot" data-reference-slot="${esc(slotId)}" aria-pressed="${selected ? "true" : "false"}" title="${esc(slotId)} · ${esc(slot.name || slotId)}">${esc(slotId)}</button>`;
  }).join("")}
  </div>`;
  return `
  <div class="overlay-preview${scene.dynamicOverlay ? "" : " is-off"}${scene.overlayPosition === "bottom" ? " is-bottom" : " is-top"}" id="overlayPreview" style="--hud-opacity:${opacity / 100};--overlay-scale:${actualScale / 100}">
  ${dnfReference}
  ${
  scene.dynamicOverlay
  ? frame
  : `<div class="overlay-off-mask">${icon("eyeOff")}<b>动态浮层已关闭</b><small>打开“游戏内动态按键浮层”后显示游戏内浮层预览</small></div>`
  }
  ${referenceSlotPicker}
  </div>`;
  }

function renderScenePageV14(state) {
  const scene = state.scene;
  const cfg = deviceCfg(state);
  const stick = state.wheel.stick;
  const referenceConfig = window.DNF_REFERENCE_BACKGROUNDS || {};
  const referenceSlots = referenceConfig.slots || {};
  const referenceSlotId = referenceSlots[state.referenceBackgroundSlot] ? state.referenceBackgroundSlot : "A";
  const activeReference = referenceSlots[referenceSlotId] || { previewLabel: "A · 无背景", name: "无背景" };
    const opacity = Number(scene.overlayOpacity) || 82;
    const overlayScale = Number(scene.overlayScale) || 70;
    const actualOverlayScale = overlayActualScale(overlayScale);
    const overlayScaleText = `大小 ${overlayScale}%`;
    const overlayBottom = scene.overlayPosition === "bottom";
    const quickLocked = !stick.l3r3;
    const quickSwitch = (flag, label, checked) => `
      <button class="switch switch-sm${checked ? " is-on" : ""}" type="button" role="switch" aria-checked="${checked ? "true" : "false"}" aria-label="${esc(label)}" data-op="toggle-quick" data-flag="${flag}"${quickLocked ? " disabled" : ""}>
        <span class="switch-knob"></span>
      </button>`;
    const quickFunctions = D.QUICK_MENU_FUNCTIONS.map((fn) => `
      <div class="quick-fn-row${scene[fn.flag] ? " is-on" : ""}">
        <span class="quick-fn-icon">${icon(fn.icon)}</span>
        <div class="quick-fn-copy"><b><span class="quick-badge">内辅</span>${esc(fn.name)}</b><small>${esc(fn.desc)}</small></div>
        ${quickSwitch(fn.flag, fn.name, scene[fn.flag])}
      </div>`).join("");
    const quickPhraseLocked = quickLocked || !scene.quickChat;
    const quickPhrases = D.QUICK_CHAT_PHRASES.map((fallback, index) => {
      const phrase =
        state.quickPhrases && typeof state.quickPhrases[index] === "string"
          ? state.quickPhrases[index]
          : fallback;
      return `
        <label class="quick-phrase-field" title="快捷语 ${index + 1} · 最多 24 个字符，自动保存">
          <span class="quick-phrase-index">${String(index + 1).padStart(2, "0")}</span>
          <input class="quick-phrase-input" id="quickPhrase${index + 1}" type="text" maxlength="24" value="${esc(phrase)}" placeholder="输入快捷语" autocomplete="off" spellcheck="false" data-quick-phrase="${index}" aria-label="快捷语 ${index + 1}"${quickPhraseLocked ? " disabled" : ""}>
        </label>`;
    }).join("");
    return `
      <section class="page page-scene" aria-labelledby="scene-title">
        ${pageHead({
          icon: "layers",
          kicker: "内置辅助 · SCENE & EXTENSIONS",
          title: "场景与扩展",
          description: "浮层与快捷菜单集中设置",
          side: `
            <span class="page-head-badge is-live"><i></i>浮层实时预览</span>`
        }).replace("<h1>场景与扩展</h1>", '<h1 id="scene-title">场景与扩展</h1>')}

        <div class="scene-grid scene-grid-v15">
          <article class="card overlay-card">
            ${featureHead("eye", "浮层与辅助", "", `<span class="head-badge is-soft">${icon("monitor")} HUD 实时预览</span>`)}
            <div class="overlay-body-v14">
              <div class="overlay-option-grid">
                ${paramToggle("toggle-scene", "dynamicOverlay", "游戏内动态按键浮层", "显示按键提示", scene.dynamicOverlay, false, "guideOverlayHint")}
                ${paramToggle("toggle-scene", "miniCopy", "常驻小抄", "显示键位备忘", scene.miniCopy)}
                ${paramToggle("toggle-scene", "debugHighlight", "调试按键高亮", "高亮当前按键", scene.debugHighlight)}
              </div>
              <div class="overlay-preview-wrap">
                <div class="overlay-preview-head">
  <span>游戏内浮层预览 <em class="overlay-reference-tag" id="overlayReferenceTag">${esc(activeReference.previewLabel || activeReference.name || "A · 无背景")}</em></span>
                  <small id="overlayPreviewMeta">${overlayBottom ? "底部居中" : "顶部居中"} · 透明度 ${opacity}% · ${overlayScaleText}</small>
                </div>
                ${renderGameOverlayPreview(state, cfg)}
              </div>
              <section class="tool-panel overlay-tool-panel overlay-display-panel" aria-label="浮层位置与显示">
                <div class="tool-head"><span class="tool-icon">${icon("monitor")}</span><div><b>浮层位置与显示</b><small>顶部 / 底部居中 · 透明度 / 大小 · 双击窗口</small></div></div>
                <div class="tool-controls overlay-tool-controls overlay-tool-controls-v17">
                  <div class="position-control">
                    <span class="param-label">浮层位置</span>
                    <div class="position-segment" role="group" aria-label="浮层位置">
                      <button type="button" class="position-option${overlayBottom ? "" : " is-selected"}" data-op="set-overlay-position" data-position="top" aria-pressed="${overlayBottom ? "false" : "true"}">顶部居中</button>
                      <button type="button" class="position-option${overlayBottom ? " is-selected" : ""}" data-op="set-overlay-position" data-position="bottom" aria-pressed="${overlayBottom ? "true" : "false"}">底部居中</button>
                    </div>
                  </div>
                  <div class="overlay-sliders">
                    <div class="overlay-slider-row">
                      <div class="opacity-head"><span>浮层透明度</span><b id="overlayOpacityValue">${opacity}%</b></div>
                      <input type="range" id="overlayOpacity" min="20" max="100" step="1" value="${opacity}" aria-label="浮层透明度">
                    </div>
                    <div class="overlay-slider-row">
                      <div class="opacity-head"><span>浮层大小</span><b id="overlayScaleValue">${overlayScale}%</b></div>
                      <input type="range" id="overlayScale" min="40" max="100" step="1" value="${overlayScale}" aria-label="浮层大小">
                    </div>
                  </div>
                  ${renderStepper("wxhbWindow", scene.wxhbWindow)}
                  <button class="btn btn-outline tool-save-btn" type="button" data-op="reset-overlay-assistant" title="重置浮层与辅助内的所有设置为默认方案">${icon("rotateCcw")}<span>重置</span></button>
                </div>
              </section>
            </div>
          </article>

          <article class="card quick-menu-card${quickLocked ? " is-locked" : ""}">
            ${featureHead("message", "手柄内置功能快捷菜单", "默认开启 · 一键发言与内辅功能", `<span class="head-badge${stick.l3r3 ? " is-on" : ""}">快捷菜单${stick.l3r3 ? "已开启" : "已关闭"}</span>`)}
            <div class="quick-menu-body">
              <div class="quick-master">
                <div class="quick-master-copy">
                  <span class="quick-master-icon">${icon("hand")}</span>
                  <div><b>L3 + R3 开启快捷菜单</b></div>
                </div>
                ${switchButton("toggle-stick", 'data-flag="l3r3"', stick.l3r3, "L3 + R3 开启快捷菜单", false)}
              </div>
              <div class="quick-options${quickLocked ? " is-locked" : ""}">
                <div class="quick-chat">
                  <div class="quick-chat-head">
                    <div class="quick-fn-copy"><b><span class="quick-badge">发言</span>一键发言</b><small>开启后使用 · 点击下方文字直接编辑并自动保存</small></div>
                    ${quickSwitch("quickChat", "一键发言", scene.quickChat)}
                  </div>
                  <div class="quick-phrases${scene.quickChat ? "" : " is-off"}">${quickPhrases}</div>
                </div>
                <div class="quick-fn-list">${quickFunctions}</div>
              </div>
            </div>
          </article>
        </div>
      </section>`;
  }

  /* ------------------------------------------------------------------ */
  /* V1.14 — rebuilt vibration & advanced page                           */
  /* ------------------------------------------------------------------ */

  function renderVibrationPageV14(state) {
    const vib = state.vibration;
    const enabled = Boolean(vib.enabled);
    const strength = D.getStrength(vib.strength);
    const scene = state.scene;
    const stick = state.wheel.stick;
    const autoSwitchTitle = `城镇/副本自动切换${scene.autoSwitch ? "已开启" : "已关闭"}`;
    const autoSwitchSubtitle = scene.autoSwitch
      ? "城镇中与副本中分别保存、互不共用"
      : "城镇中与副本中手柄按键映射保持一致";
    const opacity = Number(scene.overlayOpacity) || 82;
    const overlayBottom = scene.overlayPosition === "bottom";
    const advanced = Boolean(state.advancedMode);
    const codeLayer = getLayer(state, state.codeLayer);
    const codeMap = layerMapping(state, codeLayer);
    const spec = window.getControllerSpec ? window.getControllerSpec(state.device) : { hotspots: [] };
    const lockAttr = advanced ? "" : " disabled";
    const strengthButtons = `
      <button type="button" class="strength-option strength-option-off${enabled ? "" : " is-selected"}" data-op="set-vibration-off" aria-pressed="${enabled ? "false" : "true"}">
        <span class="strength-off-icon">${icon("power")}</span>
        <span class="strength-name">关</span>
        <small>0%</small>
      </button>` + D.STRENGTH_LEVELS.map((level) => {
      const selected = enabled && level.id === vib.strength;
      const bars = Array.from({ length: 4 }, (_, i) => `<i class="${i < level.bars ? "is-on" : ""}" style="height:${8 + i * 4}px"></i>`).join("");
      return `
        <button type="button" class="strength-option${selected ? " is-selected" : ""}" data-op="set-strength" data-strength="${level.id}" aria-pressed="${selected ? "true" : "false"}">
          <span class="strength-bars">${bars}</span>
          <span class="strength-name">${esc(level.label)}</span>
          <small>${level.value}%</small>
        </button>`;
    }).join("");
    const keyOptions = (spec.hotspots || [])
      .map((item) => `<option value="${esc(item.key)}"${state.codeKey === item.key ? " selected" : ""}>${esc(keyLabel(state, item.key))} · ${esc(item.key)}</option>`)
      .join("");
    // Match the mapping page's 选择游戏功能 order: individual actions stay in
    // place and each collection expands as one optgroup. This keeps F1–F12
    // together under 扩展按键 instead of scattered through the old ID order.
    const renderActionOption = (id) => {
      const action = D.getAction(id);
      return `<option value="${esc(id)}"${state.codeAction === id ? " selected" : ""}>${esc(action.name)} · ${esc(id)}</option>`;
    };
    const actionOptions = D.TOP_LEVEL_ACTIONS.map((entry) => {
      if (entry.type === "action") return renderActionOption(entry.id);
      const collection = D.ACTION_COLLECTIONS[entry.id];
      return `<optgroup label="${esc(collection.name)}">${collection.items.map(renderActionOption).join("")}</optgroup>`;
    }).join("");
    const layerTabs = D.LAYER_DEFS.map((def) => `
      <button class="adv-layer-tab${def.id === codeLayer.id ? " is-active" : ""}" type="button" data-op="select-code-layer" data-layer="${def.id}" aria-pressed="${def.id === codeLayer.id ? "true" : "false"}"${lockAttr}>${esc(advancedLayerLabel(state, def))}</button>`).join("");
    const codeEntries = layerCodeEntries(state, codeLayer);
    const codeChips = codeEntries.length
      ? codeEntries.map((entry) => `<span class="adv-code-chip"><b>${esc(entry.key)}</b><i>→</i><em>${esc(entry.actionId)}</em></span>`).join("")
      : `<span class="adv-code-empty">此配置层暂无键位代码</span>`;

    return `
      <section class="page page-vibration page-vibration-v14${enabled ? "" : " is-off"}" aria-labelledby="vibration-title">
        ${pageHead({
          icon: "vibration",
          kicker: "高级设置 · ACT12 FEEDBACK",
          title: "震动与高级",
          description: "ACT12 原生打击震动、右摇杆鼠标模拟、自动切换与防误触集中管理；高级键位编辑默认关闭。",
          side: `
            <span class="page-head-badge is-live"><i></i>保存后 1 秒内热生效</span>`
        }).replace("<h1>震动与高级</h1>", '<h1 id="vibration-title">震动与高级</h1>')}

        <div class="vibration-layout">
          <article class="card vibration-hero">
        ${featureHead("vibration", "ACT12 原生打击震动", "HIT FEEDBACK · XINPUT DUAL MOTOR", "")}
            <div class="hero-body hero-body-v15">
              <div class="hero-copy">
                <div class="hero-watermark" aria-hidden="true">ACT12</div>
                <span class="hero-eyebrow">NATIVE HIT VIBRATION</span>
                <h3>让每一次命中，都有回应。</h3>
                <p class="hero-copy-two-lines"><span>覆盖命中、暴击、震屏、受击、击杀与结算六类事件。</span><span>退图或窗口失焦时自动停震，不留下持续震动。</span></p>
              </div>
              <div class="strength-panel">
                <div class="strength-head"><div><span>震动强度</span></div></div>
                <div class="strength-options">${strengthButtons}</div>
                <div class="strength-notes">
                  <span>${icon("shield")} 退图 / 失焦自动停震</span>
                  <span>${icon("usb")} XInput 双马达直通</span>
                </div>
              </div>
              <section class="tool-panel stick-tool-panel" aria-label="右摇杆鼠标模拟">
                <div class="tool-head"><span class="tool-icon">${icon("mouse")}</span><div><b>右摇杆鼠标模拟</b><small>从场景页移入的输入辅助</small></div></div>
                <div class="tool-controls stick-tool-controls">
                  ${paramToggle("toggle-stick", "mouse", "开启鼠标模拟", "右摇杆控制指针移动", stick.mouse)}
                  ${renderStepper("mouseSpeed", stick.mouseSpeed)}
                  ${renderStepper("click", stick.click)}
                </div>
              </section>
            </div>
          </article>

          <article class="card advanced-mode-card${advanced ? " is-enabled" : " is-locked"}">
  ${featureHead("terminal", "高级设置", "高级键位编辑 · 关闭时锁定区灰暗，标题与模式开关保持清晰", `<span class="head-switch"><span class="head-switch-label">高级模式</span>${switchButton("toggle-advanced-mode", "", advanced, "开启高级模式", true)}</span>`)}
            <div class="advanced-mode-body${advanced ? "" : " is-locked"}" aria-disabled="${advanced ? "false" : "true"}">
              <div class="scene-advanced-controls scene-advanced-controls-v15" aria-label="场景辅助">
                ${paramToggle("toggle-scene", "autoSwitch", autoSwitchTitle, autoSwitchSubtitle, scene.autoSwitch, !advanced)}
                ${paramToggle("toggle-scene", "antiMistouch", "副本防误触退图", "长按 MINUS / View 350ms，避免误触离开副本", scene.antiMistouch, !advanced)}
              </div>
              <div class="adv-toolbar">
                <label class="adv-preset"><span>预设</span><select id="advancedPreset"${lockAttr}><option value="custom">自定义实验版键位</option><option value="default">恢复为默认键位</option></select></label>
                <div class="adv-toolbar-actions">
                  <button class="btn btn-mini" type="button" data-op="reset-code-layer"${lockAttr}>${icon("rotateCcw")}<span>恢复默认</span></button>
                  <button class="btn btn-mini adv-preview-btn" type="button" data-op="open-code-preview"${lockAttr} title="打开二级菜单：键位代码预览与直写">${icon("terminal")}<span>键位代码预览</span></button>
                </div>
              </div>
              <div class="adv-layers" role="group" aria-label="键位编辑配置层">${layerTabs}</div>
              <div class="adv-edit-row">
                <label class="adv-field"><span>实体键</span><select id="advancedKeySelect"${lockAttr}>${keyOptions}</select></label>
                <button class="btn btn-mini adv-record-btn" type="button" data-op="record-advanced-key"${lockAttr}>${icon("keyboard")}<span>录键</span></button>
                <span class="adv-arrow">${icon("arrowRight")}</span>
                <label class="adv-field adv-action-field"><span>游戏动作</span><select id="advancedActionSelect"${lockAttr}>${actionOptions}</select></label>
                <button class="btn btn-primary btn-mini" type="button" data-op="apply-advanced-mapping"${lockAttr}>${icon("check")}<span>应用</span></button>
                <button class="btn btn-outline btn-mini" type="button" data-op="clear-advanced-mapping"${lockAttr}>${icon("minus")}<span>清除</span></button>
              </div>
              <div class="adv-code-strip">
                <div class="adv-code-head"><span>当前层键位代码</span><small>${esc(layerDisplay(state, codeLayer).title)} · ${codeEntries.length} 项</small></div>
                <div class="adv-code-chips">${codeChips}</div>
              </div>
            </div>
          </article>
        </div>
      </section>`;
  }

  function renderSchemeManager(state) {
    const active = state.schemes.find((scheme) => scheme.id === state.activeSchemeId) || state.schemes[0];
    const customs = state.schemes.filter((scheme) => scheme.kind === "custom");
    const full = customs.length >= 5;

    const mappingCount = (scheme) => {
      const layers = scheme.id === state.activeSchemeId && state.dirty ? state.layers : (scheme.data && scheme.data.layers) || {};
      return D.LAYER_DEFS.reduce((total, def) => total + Object.keys(layers[def.mappingKey] || {}).length, 0);
    };

    const rows = state.schemes
      .map((scheme) => {
        const isActive = scheme.id === state.activeSchemeId;
        const isDefault = scheme.kind === "default";
        const count = mappingCount(scheme);
        const slotLabel = isDefault ? "" : ` · 方案位 ${String(scheme.slotNumber || 0).padStart(2, "0")}`;
        return `
          <div class="scheme-row${isActive ? " is-active" : ""}${isDefault ? " is-default" : ""}" data-scheme-row="${scheme.id}">
            <span class="scheme-row-icon">${icon(isDefault ? "lock" : "bookmark")}</span>
            <div class="scheme-row-copy">
              <div class="scheme-row-name">
                <b>${esc(scheme.name)}</b>
                ${isActive ? `<span class="scheme-current-tag">当前</span>` : ""}
                ${isDefault ? `<span class="scheme-builtin-tag">默认基线</span>` : ""}
              </div>
              <small>${isDefault ? "已保存好的全部默认设置 · 可编辑，但不能被覆盖保存" : `自定义方案${slotLabel} · ${count} 个按键映射`}</small>
            </div>
            ${
              isDefault
                ? `<span class="scheme-row-locked">${icon("lock")}不可改名 / 删除</span>`
                : `<div class="scheme-row-actions">
                    <button class="scheme-row-btn" type="button" data-op="rename-scheme" data-scheme-id="${scheme.id}" title="重命名此自定义方案">${icon("edit")}<span>改名</span></button>
                    <button class="scheme-row-btn is-danger" type="button" data-op="delete-scheme" data-scheme-id="${scheme.id}" title="删除此自定义方案">${icon("trash")}<span>删除</span></button>
                  </div>`
            }
          </div>`;
      })
      .join("");

    return `
      <div class="scheme-manager">
        <div class="scheme-overview">
          <div class="scheme-overview-main">
            <span class="scheme-overview-kicker">当前正在使用</span>
            <b>${esc(active ? active.name : "默认方案键位")}</b>
            <small>${active && active.kind === "default" ? "默认方案键位 · 已保存基线" : `自定义方案键位${active && active.slotNumber ? " · 方案位 " + String(active.slotNumber).padStart(2, "0") : ""}`}</small>
          </div>
          <div class="scheme-overview-stats">
            <span>自定义方案 <b>${customs.length}</b> / 5</span>
            ${state.dirty ? `<span class="scheme-state-chip is-dirty">${icon("clock")}未保存修改</span>` : `<span class="scheme-state-chip is-saved">${icon("checkCircle")}已保存</span>`}
          </div>
        </div>

        <div class="scheme-list" role="list" aria-label="方案存档列表">${rows}</div>

        <div class="scheme-manager-toolbar">
          <button class="btn btn-outline-gold" type="button" data-op="new-blank-scheme"${full ? " disabled" : ""} title="${full ? "已达到 5 个自定义方案上限" : "新建一个所有映射为空的自定义方案"}">${icon("plus")}<span>新建空白自定义方案</span></button>
          <button class="btn btn-outline" type="button" data-op="open-backup-scheme">${icon("save")}<span>备份当前方案</span></button>
          <button class="btn btn-outline" type="button" data-op="open-import-scheme"${full ? " disabled" : ""} title="${full ? "请先删除一个自定义方案，再导入备份" : "粘贴备份代码导入方案"}">${icon("download")}<span>导入方案</span></button>
        </div>
        ${full ? `<div class="modal-callout is-soft">${icon("lock")}<span>自定义方案已达 5 个上限。删除一个自定义方案后，才能继续新建、导入或把默认方案的修改另存为新方案。</span></div>` : ""}
        <div class="scheme-manager-note">${icon("info")}<span><b>默认方案键位</b>可自由修改，但不会被保存覆盖；对它点击“保存”或“保存并关闭”时，会弹出提示并另存为新的自定义方案。自定义方案支持改名、删除、备份与导入，最多同时保留 5 个。</span></div>
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* 5. Native rapid fire (part of the active scheme)                    */
  /* ------------------------------------------------------------------ */

  function renderRapidFirePage(state) {
    const RF = window.DNF_RAPID_FIRE;
    const preference = RF.normalize(state.rapidFire);
    const enabled = preference.enabled;
    const frequency = preference.frequencyHz;
    const spec = window.getControllerSpec ? window.getControllerSpec(state.device) : { hotspots: [] };
    const hotkey = RF.normalizeHotkey(preference.hotkey);
    const hotkeyText = RF.formatHotkey(hotkey);
    const recording = Boolean(state.rapidFireRecording);
    const poolCount = preference.pool.filter(Boolean).length;
    const poolTiles = Array.from({ length: 8 }, (_, index) => {
      const selectedKey = preference.pool[index];
      const hasKey = Boolean(selectedKey);
      const options = `<option value=""${hasKey ? "" : " selected"}>空</option>` + (spec.hotspots || [])
        .map(
          (item) =>
            `<option value="${esc(item.key)}"${item.key === selectedKey ? " selected" : ""}>${esc(keyLabel(state, item.key))}</option>`
        )
        .join("");
      return `
        <div class="rapid-pool-slot${hasKey ? " is-set" : " is-empty"}">
          <span class="rapid-pool-head">
            <span>槽位 ${String(index + 1).padStart(2, "0")}</span>
            <span class="rapid-pool-head-tools">
              ${hasKey ? `<button class="rapid-pool-clear" type="button" data-op="rapidfire-clear-slot" data-slot="${index}" aria-label="清空连发池槽位 ${index + 1}" title="清空此槽位">清除</button>` : ""}
              ${hasKey ? `<i class="rapid-pool-led" aria-hidden="true"></i>` : ""}
            </span>
          </span>
          <span class="rapid-pool-select">
            <select data-rapid-slot="${index}" aria-label="连发池槽位 ${index + 1}，当前${hasKey ? esc(keyLabel(state, selectedKey)) : "为空"}">${options}</select>
          </span>
        </div>`;
    }).join("");
    const hotkeyButton = `
      <span class="rapid-hotkey-control">
        <button class="rapid-keycap${recording ? " is-recording" : ""}" id="rapidFireHotkeyBtn" type="button" data-op="rapidfire-record-hotkey" aria-pressed="${recording ? "true" : "false"}" aria-label="${recording ? "正在录制键位热键，请按键盘按键，Esc 取消" : hotkey ? `键位热键 ${esc(hotkeyText)}，点击后按键盘按键重新录制` : "键位热键未设置，点击后按键盘按键录制"}">
          <span class="rapid-keycap-value">${recording ? "按下键盘按键…" : esc(hotkeyText)}</span>
          <span class="rapid-keycap-hint">${recording ? "Esc 取消" : "点键帽录制"}</span>
        </button>
        ${hotkey && !recording ? `<button class="rapid-hotkey-clear" type="button" data-op="rapidfire-clear-hotkey" aria-label="清除键位热键" title="清除键位热键">${icon("x")}</button>` : ""}
      </span>`;
    const presets = RF.FREQUENCY.presets
      .map(
        (value) =>
          `<button class="rapid-frequency-preset${frequency === value ? " is-active" : ""}" type="button" role="button" aria-pressed="${frequency === value ? "true" : "false"}" data-op="rapidfire-set-frequency" data-frequency="${value}">${value}<small>Hz</small></button>`
      )
      .join("");
    return `
      <section class="page page-rapidfire" aria-labelledby="rapidfire-title">
        ${pageHead({
          icon: "bolt",
          kicker: "输入优化 · NATIVE RAPID FIRE",
          title: "连发与调整",
          description: "只管理原生连发：运行开关、键位热键、8 键连发池、5–30 Hz 频率与连发重置；随当前方案保存，保存后自动生效。",
          side: `
            <span class="page-head-badge is-live"><i></i>随当前方案保存</span>
            <span class="page-head-badge is-ghost">${icon("shield")} 5–30 Hz</span>`
        }).replace("<h1>连发与调整</h1>", '<h1 id="rapidfire-title">连发与调整</h1>')}

        <div class="rapidfire-layout">
          <div class="rapidfire-column rapidfire-main">
            <article class="card rapidfire-control-card">
              ${featureHead("power", "原生连发", "运行总控与键位热键", `<span class="head-badge${enabled ? " is-on" : ""}">${enabled ? "运行中" : "已关闭"}</span>`)}
              <div class="rapidfire-control-body">
                <div class="rapidfire-master${enabled ? " is-on" : ""}">
                  <div class="rapidfire-master-copy">
                    <span class="rapidfire-master-icon">${icon("bolt")}</span>
                    <div>
                      <b>原生连发开关</b>
                      <small>${enabled ? "连发引擎已启用；键位热键与连发池按当前配置生效" : "默认关闭；先在下方录制键位热键、设置 8 键连发池与频率"}</small>
                    </div>
                  </div>
                  <button class="switch rapidfire-master-switch${enabled ? " is-on" : ""}" id="rapidFireToggle" type="button" role="switch" aria-checked="${enabled ? "true" : "false"}" aria-label="原生连发开关" data-op="toggle-rapidfire"><span class="switch-knob"></span></button>
                </div>
                <div class="rapidfire-control-grid">
                  <div class="rapidfire-field">
                    <span class="rapidfire-field-label">${icon("keyboard")}<span>键位热键</span></span>
                    ${hotkeyButton}
                    <small>${recording ? "正在录制：请按下键盘按键，Esc 取消。" : hotkey ? `当前为 <b>${esc(hotkeyText)}</b>；保存后随当前方案生效。` : "未设置；点击键帽后按键盘按键录制，仅键盘输入有效。"}</small>
                  </div>
                  <div class="rapidfire-config-state">
                    <span class="rapidfire-config-icon">${icon("checkCircle")}</span>
                    <div><small>当前配置</small><b>${hotkey ? esc(hotkeyText) : "未设置键位热键"} · ${frequency} Hz</b><span>${poolCount} 个连发池按键</span></div>
                  </div>
                </div>
  <div class="modal-callout is-soft rapidfire-prototype-note" data-ui-only="prototype">${icon("info")}<span>原型提示：运行开关与频率仅演示界面状态和方案保存，不会向真实硬件发送连发指令。</span></div>
              </div>
            </article>

            <article class="card rapidfire-pool-card">
              ${featureHead("gamepad", "8 键连发池", "为连发引擎指定 8 个实体按键", `<span class="head-badge">已选 ${poolCount} / 8 键</span>`)}
              <div class="rapidfire-pool-body">
                <div class="rapidfire-pool-grid">${poolTiles}</div>
                <p class="rapidfire-pool-note">${icon("info")}<span>每个槽位可放一个按键；设置相同按键会提示重复不会写入，已设置槽位右上角亮起指示灯，清空后显示为空。</span></p>
              </div>
            </article>
          </div>

          <div class="rapidfire-column rapidfire-side">
            <article class="card rapidfire-frequency-card">
              ${featureHead("activity", "连发频率", "5–30 Hz · 预设与自定义", `<span class="head-badge is-soft">${icon("activity")} ${frequency} Hz</span>`)}
              <div class="rapidfire-frequency-body">
                <div class="rapidfire-frequency-hero">
                  <span>当前频率</span>
                  <b><span id="rapidFireFrequencyValue">${frequency}</span><small>Hz</small></b>
                  <em>每秒触发次数</em>
                </div>
                <div class="rapidfire-frequency-presets" role="group" aria-label="连发频率预设">${presets}</div>
                <div class="rapidfire-range-wrap">
                  <input id="rapidFireFrequencyRange" type="range" min="${RF.FREQUENCY.min}" max="${RF.FREQUENCY.max}" step="${RF.FREQUENCY.step}" value="${frequency}" aria-label="连发频率滑块">
                  <div class="rapidfire-range-scale">${RF.FREQUENCY.presets.map((value) => `<span>${value} Hz</span>`).join("")}</div>
                </div>
                <label class="rapidfire-custom-frequency" for="rapidFireFrequencyInput">
                  <span>自定义频率</span>
                  <span class="rapidfire-custom-input"><input id="rapidFireFrequencyInput" type="number" inputmode="numeric" min="${RF.FREQUENCY.min}" max="${RF.FREQUENCY.max}" step="${RF.FREQUENCY.step}" value="${frequency}" aria-label="自定义连发频率"><em>Hz</em></span>
                </label>
                <p class="rapidfire-frequency-note">输入范围 <b>5–30 Hz</b>，按整数步进；超出范围会自动收回到最近的边界值。</p>
              </div>
            </article>

            <article class="card rapidfire-maint-card">
              ${featureHead("wrench", "连发重置", "只恢复当前方案的默认连发设置", "")}
              <div class="rapidfire-maint-body is-reset-only">
                <div class="rapidfire-reset-copy">
                  <span class="rapidfire-reset-icon">${icon("rotateCcw")}</span>
                  <div><b>恢复默认连发</b><small>关闭开关、清空热键，池内保留前三个按键，频率回到 15 Hz。</small></div>
                </div>
                <div class="rapidfire-maint-actions">
                  <button class="btn btn-danger-ghost rapidfire-reset-btn" id="rapidFireResetBtn" type="button" data-op="rapidfire-reset">${icon("trash")}<span>连发重置</span></button>
                </div>
                <p class="rapidfire-maint-note">${icon("shield")}<span>设置随当前方案保存；点击底部「保存」或「保存并关闭」后自动生效。重置前会再次确认。</span></p>
              </div>
            </article>
          </div>
        </div>
      </section>`;
  }

  /* ------------------------------------------------------------------ */
  /* Closed-window overlay                                               */
  /* ------------------------------------------------------------------ */

  function renderClosedOverlay(options) {
    return `
      <div class="closed-screen">
        <div class="closed-card">
          <div class="closed-mark">${icon(options.icon || "check")}</div>
          <span class="closed-eyebrow">${esc(options.eyebrow || "CONFIGURATION")}</span>
          <h2>${esc(options.title)}</h2>
          <p>${esc(options.description)}</p>
          <div class="closed-chips">${options.chips}</div>
          <button class="btn btn-primary btn-reopen" type="button" data-op="reopen">${icon("rotateCcw")}<span>重新打开配置中心</span></button>
        </div>
      </div>`;
  }

  window.DNF_VIEW = {
    esc,
    deviceCfg,
    triggerLabel,
    keyLabel,
    keyShortLabel,
    overlayActualScale,
    formatScalePercent,
    layerDisplay,
    getLayer,
    renderMappingPage,
    renderPersistentSaveBar,
    renderWheelPage,
    renderWheelSvg,
    renderWheelSvgDirection: wheelFunctionForDirection,
    renderScenePage: renderScenePageV14,
    renderVibrationPage: renderVibrationPageV14,
    renderRapidFirePage,
    layerCodeEntries,
    layerCodeString,
    advancedLayerLabel,
    renderClosedOverlay,
    renderSchemeManager,
    makeWavePaths,
    eventSparkPath
  };
})();
