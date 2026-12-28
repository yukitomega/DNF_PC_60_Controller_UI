/* Presentation data for the prototype. The game-action catalogue is
 * transcribed from the supplied reference lists, with 互动 added and the
 * system-function collection added in V1.6. Existing action IDs keep their
 * original order so older backups remain readable.
 */
(function () {
  "use strict";

  const DEVICE_CONFIG = {
    playstation: {
      name: "PlayStation",
      model: "DualSense",
      triggers: { l1: "L1", l2: "L2", r1: "R1", r2: "R2" },
      triggerNames: { l1: "左肩键", l2: "左扳机", r1: "右肩键", r2: "右扳机" },
      keys: {
        south: "×",
        east: "○",
        west: "□",
        north: "△",
        l1: "L1",
        l2: "L2",
        r1: "R1",
        r2: "R2",
        l3: "L3",
        r3: "R3",
        "dpad-up": "↑",
        "dpad-down": "↓",
        "dpad-left": "←",
        "dpad-right": "→",
        create: "Create",
        options: "Options",
        touchpad: "触摸板"
      }
    },
    xbox: {
      name: "Xbox",
      model: "Xbox Wireless",
      triggers: { l1: "LB", l2: "LT", r1: "RB", r2: "RT" },
      triggerNames: { l1: "左肩键", l2: "左扳机", r1: "右肩键", r2: "右扳机" },
      keys: {
        south: "A",
        east: "B",
        west: "X",
        north: "Y",
        l1: "LB",
        l2: "LT",
        r1: "RB",
        r2: "RT",
        l3: "L3",
        r3: "R3",
        "dpad-up": "↑",
        "dpad-down": "↓",
        "dpad-left": "←",
        "dpad-right": "→",
        create: "View",
        options: "Menu",
        touchpad: "Share"
      }
    },
    switch: {
      name: "Switch",
      model: "Switch Pro",
      triggers: { l1: "L", l2: "ZL", r1: "R", r2: "ZR" },
      triggerNames: { l1: "左肩键", l2: "左扳机", r1: "右肩键", r2: "右扳机" },
      keys: {
        south: "B",
        east: "A",
        west: "Y",
        north: "X",
        l1: "L",
        l2: "ZL",
        r1: "R",
        r2: "ZR",
        l3: "L3",
        r3: "R3",
        "dpad-up": "↑",
        "dpad-down": "↓",
        "dpad-left": "←",
        "dpad-right": "→",
        create: "Minus",
        options: "Plus",
        touchpad: "Capture"
      }
    }
  };

  const SCENE_DEFAULT_MAPPING = {
    south: "attack",
    east: "zSkill",
    west: "interact",
    north: "jump",
    l3: "escMenu"
  };

  const LAYER_DEFS = [
    {
      id: "town",
      group: "scene",
      kind: "general",
      mappingKey: "town",
      icon: "home",
      parent: "root",
      defaultMapping: {
        south: "enterConfirm",
        east: "escMenu",
        west: "interact",
        north: "mouseRight",
        options: "escMenu",
        create: "mapN",
        touchpad: "mapN",
        r3: "mouseLeft"
      }
    },
    {
      id: "dungeon",
      group: "scene",
      kind: "general",
      mappingKey: "dungeon",
      icon: "swords",
      parent: "root",
      defaultMapping: {
        south: "zSkill",
        east: "buff",
        west: "attack",
        north: "jump",
        l3: "ctrlKey",
        create: "mapN",
        touchpad: "mapN",
        r3: "mouseLeft",
        options: "escMenu"
      }
    },
    {
      id: "l1",
      group: "hold",
      kind: "skill-upper",
      mappingKey: "l1",
      triggerKey: "l1",
      defaultMapping: { south: "upperSkill4", east: "upperSkill5", west: "upperSkill1", north: "upperSkill2", r1: "upperSkill3", r2: "upperSkill6" }
    },
    {
      id: "l2",
      group: "hold",
      kind: "skill",
      mappingKey: "l2",
      triggerKey: "l2",
      defaultMapping: { south: "skill4", east: "skill5", west: "skill1", north: "skill2", r1: "skill3", r2: "skill6" }
    },
    {
      id: "r1",
      group: "hold",
      kind: "item-r1",
      mappingKey: "r1",
      triggerKey: "r1",
      defaultMapping: { west: "item5", north: "item6", east: "petSkill" }
    },
    {
      id: "r2",
      group: "hold",
      kind: "item-r2",
      mappingKey: "r2",
      triggerKey: "r2",
      defaultMapping: { west: "item1", north: "item2", south: "item3", east: "item4" }
    },
    {
      id: "combo-l2r2",
      group: "advanced",
      kind: "general",
      mappingKey: "combo-l2r2",
      advancedKey: "comboL2R2",
      icon: "link",
      defaultMapping: SCENE_DEFAULT_MAPPING
    },
    {
      id: "combo-r2l2",
      group: "advanced",
      kind: "general",
      mappingKey: "combo-r2l2",
      advancedKey: "comboR2L2",
      icon: "link",
      defaultMapping: SCENE_DEFAULT_MAPPING
    }
  ];

  const LAYER_GROUPS = [
    { id: "scene", title: "基础层", meta: "TREE", layers: ["town", "dungeon"] },
    { id: "hold", title: "按住扳机", meta: "HOLD", layers: ["l1", "l2", "r1", "r2"] },
    { id: "advanced", title: "扩展高级配置层", meta: "COMBO", layers: ["combo-l2r2", "combo-r2l2"] }
  ];

  /* The complete in-game action list transcribed from the four supplied
   * reference screenshots, in their original order, plus 互动. The menu is
   * presented as two levels by ACTION_COLLECTIONS below. */
  const GENERAL_ACTIONS = [
    "attack", "jump", "zSkill", "buff",
    "skill1", "skill2", "skill3", "skill4", "skill5", "skill6",
    "upperSkill1", "upperSkill2", "upperSkill3", "upperSkill4", "upperSkill5", "upperSkill6",
    "petSkill",
    "tabSwitch",
    "item1", "item2", "item3", "item4", "item5", "item6",
    "ext7", "ext8", "ext9", "ext0",
    "keyF1", "keyF2", "keyF3", "keyF4", "keyF5", "keyF6", "f7", "f8",
    "mouseLeft", "mouseRight", "mouseMiddle",
    "enterConfirm", "escMenu", "ctrlKey",
    "bag", "skillBar", "profile", "mapN", "equip", "party", "settings", "duel", "friends", "guild", "auction",
    "dirUp", "dirDown", "dirLeft", "dirRight",
    "interact",
    "favor", "questList", "activeQuest", "profession", "partners",
    "mentorship", "blacklist", "mailbox", "shop", "tutorialList",
    "keyboardSetup", "selectCharacter", "selectChannel", "returnTown", "exitGame",
    "appearanceWindow", "petWindow", "detailInfoToggle", "characterNameToggle", "deathTowerPause",
    "videoRecord", "dungeonProgress", "abyssGateInfo", "mood",
    /* V1.13: 通用功能键 F7–F12 are appended after the existing 82 actions.
     * Appending keeps every existing index in the DNF6 backup codec stable. */
    "keyF7", "keyF8", "keyF9", "keyF10", "keyF11", "keyF12"
  ];
  const ACTION_GROUPS = {
    general: GENERAL_ACTIONS,
    "skill-upper": GENERAL_ACTIONS,
    skill: GENERAL_ACTIONS,
    "item-r1": GENERAL_ACTIONS,
    "item-r2": GENERAL_ACTIONS
  };

  const SYSTEM_FUNCTION_ACTIONS = [
    "bag", "skillBar", "profile", "favor", "questList", "activeQuest", "profession", "mapN",
    "partners", "party", "friends", "guild", "mentorship", "blacklist", "mailbox",
    "duel", "auction",
    "shop", "tutorialList",
    "equip", "settings", "keyboardSetup", "selectCharacter", "selectChannel", "returnTown", "exitGame",
    "ext7", "ext8", "ext9", "ext0", "f7", "f8",
    "appearanceWindow", "petWindow", "detailInfoToggle", "characterNameToggle", "deathTowerPause",
    "videoRecord", "dungeonProgress", "abyssGateInfo", "mood"
  ];

  const ACTION_COLLECTIONS = {
    skills: {
      id: "skills",
      name: "技能",
      icon: "sparkles",
      tone: "violet",
      items: ["skill1", "skill2", "skill3", "skill4", "skill5", "skill6", "upperSkill1", "upperSkill2", "upperSkill3", "upperSkill4", "upperSkill5", "upperSkill6", "petSkill"]
    },
    items: {
      id: "items",
      name: "道具",
      icon: "flask",
      tone: "emerald",
      items: ["item1", "item2", "item3", "item4", "item5", "item6"]
    },
    extension: {
      id: "extension",
      name: "扩展按键",
      icon: "keyboard",
      tone: "slate",
      /* The anchor keeps the collection tile at its historical top-level
       * position; the items order controls the second-level menu only. */
      anchor: "keyF1",
      items: [
        "dirUp", "dirDown", "dirLeft", "dirRight",
        "keyF1", "keyF2", "keyF3", "keyF4", "keyF5", "keyF6",
        "keyF7", "keyF8", "keyF9", "keyF10", "keyF11", "keyF12"
      ]
    },
    system: {
      id: "system",
      name: "系统功能",
      icon: "list",
      tone: "sky",
      items: SYSTEM_FUNCTION_ACTIONS
    }
  };
  const ACTION_COLLECTION_ORDER = ["skills", "items", "extension", "system"];

  /* Top-level menu: individual actions stay in their original order while each
   * collection replaces the first position where one of its members appeared. */
  const TOP_LEVEL_ACTIONS = (() => {
    const absorbed = new Set();
    const collectionAt = new Map();
    ACTION_COLLECTION_ORDER.forEach((collectionId) => {
      const collection = ACTION_COLLECTIONS[collectionId];
      collection.items.forEach((item) => absorbed.add(item));
      if (collection.items.length) collectionAt.set(collection.anchor || collection.items[0], collectionId);
    });
    const entries = [];
    GENERAL_ACTIONS.forEach((id) => {
      const collectionId = collectionAt.get(id);
      if (collectionId) entries.push({ type: "collection", id: collectionId });
      if (!absorbed.has(id)) entries.push({ type: "action", id });
    });
    return entries;
  })();

  const ACTION_LIBRARY = {
    attack: { name: "普通攻击/决斗场准备", icon: "swords", tone: "gold", meta: "按键 X" },
    jump: { name: "跳跃", icon: "jump", tone: "sky", meta: "按键 C" },
    zSkill: { name: "技能", icon: "zap", tone: "violet", meta: "按键 Z" },
    buff: { name: "Buff/通用", icon: "sparkles", tone: "amber", meta: "按键 Space" },
    skill1: { name: "技能1", icon: "zap", tone: "violet", meta: "按键 A" },
    skill2: { name: "技能2", icon: "flame", tone: "amber", meta: "按键 S" },
    skill3: { name: "技能3", icon: "snowflake", tone: "sky", meta: "按键 D" },
    skill4: { name: "技能4", icon: "shield", tone: "emerald", meta: "按键 F" },
    skill5: { name: "技能5", icon: "orbit", tone: "pink", meta: "按键 G" },
    skill6: { name: "技能6", icon: "star", tone: "gold", meta: "按键 H" },
    upperSkill1: { name: "扩展技能1", icon: "bolt", tone: "cyan", meta: "按键 F1" },
    upperSkill2: { name: "扩展技能2", icon: "flame", tone: "amber", meta: "按键 F2" },
    upperSkill3: { name: "扩展技能3", icon: "snowflake", tone: "sky", meta: "按键 F3" },
    upperSkill4: { name: "扩展技能4", icon: "shield", tone: "emerald", meta: "按键 F4" },
    upperSkill5: { name: "扩展技能5", icon: "sparkles", tone: "violet", meta: "按键 F5" },
    upperSkill6: { name: "扩展技能6", icon: "star", tone: "pink", meta: "按键 F6" },
    petSkill: { name: "宠物技能", icon: "paw", tone: "teal", meta: "按键 V" },
    tabSwitch: { name: "界面隐藏/显示", icon: "eye", tone: "slate", meta: "按键 Tab" },
    item1: { name: "道具1", icon: "flask", tone: "emerald", meta: "按键 1" },
    item2: { name: "道具2", icon: "heartPulse", tone: "rose", meta: "按键 2" },
    item3: { name: "道具3", icon: "bomb", tone: "amber", meta: "按键 3" },
    item4: { name: "道具4", icon: "scroll", tone: "sky", meta: "按键 4" },
    item5: { name: "道具5", icon: "flask", tone: "emerald", meta: "按键 5" },
    item6: { name: "道具6", icon: "heartPulse", tone: "rose", meta: "按键 6" },
    ext7: { name: "个人菜单", icon: "user", tone: "emerald", meta: "按键 7" },
    ext8: { name: "社区菜单", icon: "users", tone: "sky", meta: "按键 8" },
    ext9: { name: "功能互动菜单", icon: "hand", tone: "amber", meta: "按键 9" },
    ext0: { name: "服务菜单", icon: "more", tone: "teal", meta: "按键 0" },
    keyF1: { name: "F1", icon: "keyboard", tone: "slate", meta: "按键 F1" },
    keyF2: { name: "F2", icon: "keyboard", tone: "slate", meta: "按键 F2" },
    keyF3: { name: "F3", icon: "keyboard", tone: "slate", meta: "按键 F3" },
    keyF4: { name: "F4", icon: "keyboard", tone: "slate", meta: "按键 F4" },
    keyF5: { name: "F5", icon: "keyboard", tone: "slate", meta: "按键 F5" },
    keyF6: { name: "F6", icon: "keyboard", tone: "slate", meta: "按键 F6" },
    f7: { name: "副本/决斗技能说明", icon: "book", tone: "slate", meta: "按键 F7" },
    f8: { name: "武器外观工坊", icon: "swords", tone: "gold", meta: "按键 F8" },
    mouseLeft: { name: "点击/确认", icon: "mouse", tone: "sky", meta: "鼠标左键" },
    mouseRight: { name: "穿脱/菜单", icon: "mouse", tone: "amber", meta: "鼠标右键" },
    mouseMiddle: { name: "鼠标中键", icon: "mouse", tone: "slate", meta: "鼠标按键" },
    enterConfirm: { name: "回车确认", icon: "keyboard", tone: "gold", meta: "按键 Enter" },
    escMenu: { name: "关闭系统菜单/所有已开启窗口", icon: "power", tone: "rose", meta: "按键 Esc" },
    ctrlKey: { name: "查看物品名称", icon: "keyboard", tone: "slate", meta: "按键 Ctrl" },
    bag: { name: "物品窗口", icon: "backpack", tone: "emerald", meta: "按键 I" },
    skillBar: { name: "技能窗口", icon: "sliders", tone: "violet", meta: "按键 K" },
    profile: { name: "状态窗口", icon: "user", tone: "sky", meta: "按键 M" },
    favor: { name: "好感度窗口", icon: "heartPulse", tone: "rose", meta: "按键 ," },
    questList: { name: "主线任务窗口", icon: "scroll", tone: "amber", meta: "按键 W" },
    activeQuest: { name: "任务窗口", icon: "flag", tone: "teal", meta: "按键 Q" },
    profession: { name: "副职业窗口", icon: "package", tone: "blue", meta: "按键 ." },
    mapN: { name: "城镇地图/地下城地图", icon: "map", tone: "gold", meta: "按键 N" },
    partners: { name: "推荐伙伴", icon: "star", tone: "gold", meta: "按键 [" },
    party: { name: "队伍信息", icon: "users", tone: "rose", meta: "按键 ]" },
    friends: { name: "好友", icon: "smile", tone: "teal", meta: "按键 L" },
    guild: { name: "公会", icon: "shield", tone: "emerald", meta: "按键 ;" },
    mentorship: { name: "师徒", icon: "link", tone: "teal", meta: "按键 '" },
    blacklist: { name: "黑名单", icon: "ban", tone: "slate", meta: "按键 -" },
    mailbox: { name: "邮件箱", icon: "mail", tone: "sky", meta: "系统功能" },
    duel: { name: "决斗场", icon: "crosshair", tone: "amber", meta: "按键 P" },
    auction: { name: "拍卖行", icon: "scroll", tone: "gold", meta: "按键 B" },
    shop: { name: "商城", icon: "store", tone: "gold", meta: "按键 T" },
    tutorialList: { name: "新手教程列表", icon: "book", tone: "sky", meta: "系统功能" },
    equip: { name: "装备辞典", icon: "book", tone: "emerald", meta: "按键 F9" },
    settings: { name: "游戏设置窗口", icon: "sliders", tone: "slate", meta: "按键 O" },
    keyboardSetup: { name: "键盘设置窗口", icon: "keyboard", tone: "slate", meta: "按键 =" },
    selectCharacter: { name: "选择角色", icon: "user", tone: "violet", meta: "系统功能" },
    selectChannel: { name: "选择频道", icon: "route", tone: "cyan", meta: "系统功能" },
    returnTown: { name: "返回城镇", icon: "home", tone: "amber", meta: "系统功能" },
    exitGame: { name: "结束游戏", icon: "power", tone: "rose", meta: "系统功能" },
    dirUp: { name: "移动(↑)", icon: "arrowUp", tone: "sky", meta: "按键 ↑" },
    dirDown: { name: "移动(↓)", icon: "arrowDown", tone: "violet", meta: "按键 ↓" },
    dirLeft: { name: "移动(←)", icon: "arrowLeft", tone: "amber", meta: "按键 ←" },
    dirRight: { name: "移动(→)", icon: "arrowRight", tone: "teal", meta: "按键 →" },
    interact: { name: "互动", icon: "hand", tone: "emerald", meta: "游戏动作" },
    appearanceWindow: { name: "装扮窗口", icon: "sparkles", tone: "rose", meta: "按键 U" },
    petWindow: { name: "宠物窗口", icon: "paw", tone: "amber", meta: "按键 Y" },
    detailInfoToggle: { name: "详细/简要技能说明", icon: "list", tone: "sky", meta: "按键 R" },
    characterNameToggle: { name: "转换角色名信息", icon: "user", tone: "violet", meta: "按键 E" },
    deathTowerPause: { name: "死亡之塔暂停功能", icon: "skull", tone: "rose", meta: "未绑定" },
    videoRecord: { name: "视频录制开启/关闭", icon: "camera", tone: "teal", meta: "按键 Scroll Lock" },
    dungeonProgress: { name: "地下城进展情况", icon: "flag", tone: "emerald", meta: "按键 End" },
    abyssGateInfo: { name: "深渊模式封印之门信息", icon: "crosshair", tone: "violet", meta: "按键 J" },
    mood: { name: "心情", icon: "smile", tone: "gold", meta: "按键 /" },
    keyF7: { name: "F7", icon: "keyboard", tone: "slate", meta: "按键 F7" },
    keyF8: { name: "F8", icon: "keyboard", tone: "slate", meta: "按键 F8" },
    keyF9: { name: "F9", icon: "keyboard", tone: "slate", meta: "按键 F9" },
    keyF10: { name: "F10", icon: "keyboard", tone: "slate", meta: "按键 F10" },
    keyF11: { name: "F11", icon: "keyboard", tone: "slate", meta: "按键 F11" },
    keyF12: { name: "F12", icon: "keyboard", tone: "slate", meta: "按键 F12" }
  };

  const WHEEL_SHORT_NAMES = {
    bag: "物品",
    skillBar: "技能",
    profile: "状态",
    favor: "好感度",
    questList: "主线任务",
    activeQuest: "任务窗口",
    profession: "副职业",
    mapN: "地图",
    partners: "推荐",
    party: "队伍",
    friends: "好友",
    guild: "公会",
    mentorship: "师徒",
    blacklist: "黑名单",
    mailbox: "邮件箱",
    duel: "决斗场",
    auction: "拍卖行",
    shop: "商城",
    tutorialList: "教程",
    equip: "装备",
    settings: "设置",
    keyboardSetup: "键盘",
    selectCharacter: "选角",
    selectChannel: "频道",
    returnTown: "回城",
    exitGame: "结束",
    ext7: "个人",
    ext8: "社区",
    ext9: "功能互动",
    ext0: "服务",
    f7: "副本决斗",
    f8: "工坊",
    appearanceWindow: "装扮",
    petWindow: "宠物",
    detailInfoToggle: "详细简要",
    characterNameToggle: "角色名",
    deathTowerPause: "死亡塔",
    videoRecord: "录制",
    dungeonProgress: "地下城",
    abyssGateInfo: "深渊",
    mood: "心情"
  };

  /* Wheel-assignable functions: the 41 system functions keep their original
   * order for DNF8 compatibility; the six item slots are appended so old
   * backups retain every index. The wheel UI opens the 道具 collection first. */
  const WHEEL_ITEM_IDS = ACTION_COLLECTIONS.items.items.slice();
  const WHEEL_FUNCTIONS = [...SYSTEM_FUNCTION_ACTIONS, ...WHEEL_ITEM_IDS].map((id) => {
    const action = ACTION_LIBRARY[id];
    return {
      id,
      name: action.name,
      short: WHEEL_SHORT_NAMES[id] || action.name.slice(0, 4),
      meta: action.meta,
      icon: action.icon,
      tone: action.tone
    };
  });

  /* Wheel directions are addressed by numbers: 1 = top, then clockwise to 8. */
  const WHEEL_DIRECTIONS = ["1", "2", "3", "4", "5", "6", "7", "8"];
  const DEFAULT_WHEEL_SLOTS = ["mapN", "bag", "skillBar", "profile", "questList", "friends", "settings", "keyboardSetup"];
  /* New default archive (supplied DNF8): each trigger has its own eight
   * directions. Keep the legacy single array above for old-code fallbacks. */
  const DEFAULT_WHEEL_SLOTS_BY_TRIGGER = {
    l1: ["exitGame", null, "settings", "equip", "returnTown", "selectCharacter", "selectChannel", null],
    l2: ["petWindow", "appearanceWindow", "bag", "item6", "profile", "activeQuest", "questList", "skillBar"],
    r1: ["exitGame", null, "friends", "party", "returnTown", "guild", "mentorship", null],
    r2: ["f8", "profession", "shop", "mood", "mailbox", "auction", "duel", "favor"]
  };

  const PARAM_FIELDS = {
    deadzone: { scope: "wheel.stick", label: "死区", unit: "%", min: 0, max: 40, step: 1 },
    run: { scope: "wheel.stick", label: "奔跑阈值", unit: "%", min: 30, max: 100, step: 1 },
    interval: { scope: "wheel.stick", label: "按键间隔", unit: "ms", min: 20, max: 250, step: 5 },
    click: { scope: "wheel.stick", label: "点按时长", unit: "ms", min: 20, max: 200, step: 1 },
    mouseSpeed: { scope: "wheel.stick", label: "鼠标速度", unit: "", min: 10, max: 100, step: 5 },
    wxhbWindow: { scope: "scene", label: "双击窗口", unit: "ms", min: 120, max: 400, step: 10 }
  };

  const VIBRATION_EVENTS = [
    { id: "hit", name: "命中", icon: "target", tone: "gold" },
    { id: "crit", name: "暴击", icon: "bolt", tone: "amber" },
    { id: "shake", name: "震屏", icon: "activity", tone: "violet" },
    { id: "hurt", name: "受击", icon: "shield", tone: "sky" },
    { id: "kill", name: "击杀", icon: "skull", tone: "rose" },
    { id: "settle", name: "结算", icon: "flag", tone: "emerald" }
  ];

  const STRENGTH_LEVELS = [
    { id: "low", label: "弱", value: 35, bars: 1 },
    { id: "medium", label: "中", value: 65, bars: 2 },
    { id: "high", label: "强", value: 100, bars: 3 }
  ];

  /* V1.14: quick menu content. The master switch is wheel.stick.l3r3; the
   * chat group is one switch (N) and every 内辅 function is its own switch (M). */
  const QUICK_CHAT_PHRASES = [
    "来人组队刷图！",
    "准备好了进图！",
    "翻牌回城啦！",
    "辛苦了，谢谢带图！"
  ];
  const QUICK_MENU_FUNCTIONS = [
    { flag: "quickRepair", name: "一键修理装备", icon: "wrench", desc: "自动修满全身装备耐久" },
    { flag: "quickPickup", name: "一键拾取全图", icon: "hand", desc: "拾取当前地图的全部掉落" },
    { flag: "quickSellWhite", name: "一键卖白装", icon: "store", desc: "批量出售白色品质装备" },
    { flag: "quickDismantleWhite", name: "一键分解白装", icon: "flask", desc: "批量分解白色品质装备" },
    { flag: "quickClaimMail", name: "一键领取邮件", icon: "mail", desc: "领取邮箱内的全部附件" },
    { flag: "quickAutoNext", name: "智能过下一图", icon: "route", desc: "按当前路线继续下一张地图" }
  ];

  /* Creator credit text copied from the reference badge, in the same
   * "功能 · 作者" format. Shared by every feature split out of that section. */
  const CREDITS = {
    hitVibration: "打击震动 · 乃菏"
  };

  function cloneMapping(mapping) {
    return JSON.parse(JSON.stringify(mapping));
  }

  function getAction(id) {
    return ACTION_LIBRARY[id] || { name: id || "未指定", icon: "info", tone: "slate", meta: "动作" };
  }

  function getWheelFunction(id) {
    return WHEEL_FUNCTIONS.find((item) => item.id === id) || { id: id || "", name: "未设置", short: "—", icon: "circleDot", tone: "slate" };
  }

  function getLayerDef(id) {
    return LAYER_DEFS.find((item) => item.id === id) || LAYER_DEFS[0];
  }

  function getStrength(id) {
    return STRENGTH_LEVELS.find((item) => item.id === id) || STRENGTH_LEVELS[1];
  }

  window.DNF_DATA = {
    DEVICE_CONFIG,
    SCENE_DEFAULT_MAPPING,
    LAYER_DEFS,
    LAYER_GROUPS,
    GENERAL_ACTIONS,
    SYSTEM_FUNCTION_ACTIONS,
    ACTION_GROUPS,
    ACTION_LIBRARY,
    ACTION_COLLECTIONS,
    ACTION_COLLECTION_ORDER,
    TOP_LEVEL_ACTIONS,
    WHEEL_FUNCTIONS,
    WHEEL_ITEM_IDS,
    WHEEL_DIRECTIONS,
    DEFAULT_WHEEL_SLOTS,
    DEFAULT_WHEEL_SLOTS_BY_TRIGGER,
    PARAM_FIELDS,
    VIBRATION_EVENTS,
    STRENGTH_LEVELS,
    QUICK_CHAT_PHRASES,
    QUICK_MENU_FUNCTIONS,
    CREDITS,
    cloneMapping,
    getAction,
    getWheelFunction,
    getLayerDef,
    getStrength
  };
})();
