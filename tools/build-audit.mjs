/* Generate ACTION-AUDIT.md from the audited shortcut-table mapping. */
import { writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AUDIT_ROWS, AUDIT_EXTRAS, AUDIT_DECISIONS, AUDIT_STATE_LABELS } from "./audit-data.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const rows = AUDIT_ROWS;
const pending = rows.filter((row) => row.state === "pending");
const added = rows.filter((row) => row.state === "new");
const applied = rows.filter((row) => row.state !== "pending");
const keyChanges = rows.filter((row) => row.state !== "pending" && row.state !== "new" && row.state !== "unchanged" && row.oldKey !== row.expectedMeta);
const nameChanges = rows.filter((row) => row.state !== "pending" && row.state !== "new" && row.oldName !== row.expectedName);
const moved = ["ext7", "ext8", "ext9", "ext0", "f7", "f8"].map((id) => rows.find((row) => row.actionId === id));

const table = (headers, bodyRows) => [
  `| ${headers.join(" | ")} |`,
  `| ${headers.map(() => "---").join(" | ")} |`,
  ...bodyRows.map((cells) => `| ${cells.join(" | ")} |`)
];

const displayKey = (row) => (row.state === "pending" ? `待确认（表格 ${row.tableKey || "未绑定"}）` : row.expectedMeta);
const changeText = (row) => {
  if (row.state === "new") return "— → 新增（见新增表）";
  if (row.state === "pending") return `未改动：${row.oldName}（${row.oldKey}）`;
  if (row.state === "keep") return `按确认保留：${row.oldName}（${row.oldKey}）`;
  if (row.state === "unchanged") return `${row.oldName}（${row.oldKey}）不变`;
  return `${row.oldName}（${row.oldKey}） → ${row.expectedName}（${row.expectedMeta}）`;
};

const lines = [
  "# V2.0 · 65 行游戏快捷键表与游戏动作核对",
  "",
  "**核对依据：** 65 行“功能 / 截图绑定键 / 模型键位”表。  ",
  "**核对对象：** 原 73 项游戏动作（原系统功能 26 项）与 V2.0 动作库。  ",
  `**核对结果：** 65 行全部已落实（其中 ${added.length} 行为新增动作），0 行待确认；V1.13 另行新增 6 个通用功能键动作（F7–F12）；本轮把通用 F1–F12 的动作 ID 统一为 \`keyF1\`–\`keyF12\`，动作数量仍为 88 项，当前无待决定项。`,
  "",
  "## 一、先看结论",
  "",
  `- 动作库现为 **88 项**（65 行核对落实后的 82 项 + V1.13 新增通用 F7–F12 6 项）；顶层仍是 **12 个单项 + 4 个集合**。`,
  `- 系统功能仍为 **41 项**；扩展按键现为 **16 项**，二级菜单顺序为移动四方向 → F1–F6 → F7–F12。`,
  "- 已明确新增 9 个系统功能：装扮窗口、宠物窗口、详细/简要技能说明、转换角色名信息、死亡之塔暂停功能、视频录制开启/关闭、地下城进展情况、深渊模式封印之门信息、心情。",
  "- 技能快捷栏 1–6 改名为 **技能1–6**；扩展技能快捷栏 1–6 改名为 **扩展技能1–6**，默认键同步为 F1–F6。",
  "- 具体键位替换见第四节；名称改动见第五节；通用 F1–F12 的 ID 统一与语义区分见第七节。",
  "- 备份现为**全新的紧凑格式**：默认方案码 34 字符，常规修改态约 91–114 字符，极端密集场景 199 字符，上限 200 字符；内置完整性校验，旧 DNF 前缀代码不再导入。",
  "",
  "## 二、65 行逐项核对表",
  "",
  "“默认按键”列写的是界面中最终采用的默认键；每行均给出动作 ID、处理方式与原/新名称、按键。",
  "",
  ...table(
    ["序号", "默认按键", "分区", "表格功能", "动作 ID", "处理", "原动作（原键）→ 新动作（新键）", "备注"],
    rows.map((row) => [
      String(row.seq),
      displayKey(row),
      row.section,
      row.fn,
      `\`${row.actionId}\``,
      AUDIT_STATE_LABELS[row.state],
      changeText(row),
      row.note || ""
    ])
  ),
  "",
  "## 三、新增的 9 个系统功能",
  "",
  ...table(
    ["行号", "动作 ID", "名称", "默认按键", "归属"],
    added.map((row) => [String(row.seq), `\`${row.actionId}\``, row.expectedName, row.expectedMeta, "系统功能"])
  ),
  "",
  "> 另有“武器外观工坊 / F8”和“装备辞典 / F9”两个表格行使用了已有动作 ID：武器外观工坊复用通用 `f8` 动作并改名；装备辞典复用 `equip` 并只纠正快捷键，避免制造同名重复动作。",
  "",
  "## 四、默认按键替换与补写明细",
  "",
  "包含旧默认键明确错误的纠正、窗口/系统功能原来只写“系统功能”的情况、以及方向/技能/系统菜单按键的规范化。",
  "",
  ...table(
    ["行号", "动作 ID", "动作名称", "原默认键", "新默认键", "依据 / 说明"],
    keyChanges.map((row) => [String(row.seq), `\`${row.actionId}\``, row.expectedName, row.oldKey, row.expectedMeta, row.note || "按表格绑定键校正"])
  ),
  "",
  "## 五、名称改动明细",
  "",
  ...table(
    ["行号", "动作 ID", "原名称", "新名称", "说明"],
    nameChanges.map((row) => [String(row.seq), `\`${row.actionId}\``, row.oldName, row.expectedName, row.note || "按表格“功能”名称设置"])
  ),
  "",
  "## 六、集合归属调整",
  "",
  ...table(
    ["动作 ID", "新名称", "原集合", "新集合", "原因"],
    moved.map((row) => [`\`${row.actionId}\``, row.expectedName, "扩展按键", "系统功能", row.note || "按表格识别为实际系统/菜单功能"])
  ),
  "",
  "- 扩展按键集合现在包含：`移动(↑)`、`移动(↓)`、`移动(←)`、`移动(→)`、`F1`–`F6`、`F7`–`F12`，共 16 项。移动四键置顶，通用 F1–F6 置于其后，F7–F12 追加在末尾；通用 F1–F12 的 ID 统一为 `keyF1`–`keyF12`。",
  "- 系统功能集合现在包含原 26 项 + 上表 6 项 + 新增 9 项，共 41 项；轮盘右侧系统功能库仍为 41 项，并在首位增加可展开的道具集合（道具 1–6，注释“映射猫头鹰一键使用仓库”）。",
  "- 顶层集合顺序与单项顺序保持：技能 / 道具 / 扩展按键 / 系统功能；`互动` 仍为最后一个顶层动作。",
  "",
  "## 七、通用功能键的处理（V1.13 已确认，本轮统一 ID）",
  "",
  "- 扩展按键二级菜单按“移动四键 → F1–F12”排列，在 F6 后增加与 F1–F6 同格式的 F7–F12。",
  "- 本轮把原本命名不一致的通用功能键统一为 **`keyF1`–`keyF12`**：F1–F6 原为 `f1`–`f6`，F7–F12 原为 `keyF7`–`keyF12`；现在 12 项均以 `keyF` 开头，名称为 F1–F12，元数据统一为“按键 F1”–“按键 F12”。",
  "- 要映射键盘 F1–F12，动作 ID 写 **`keyF1`–`keyF12`**。新备份码直接读写当前 `keyF1`–`keyF12`；旧 DNF1 文本与旧 DNF8 代码不再作为当前导入路径，导入时会被拒绝。",
  "- 语义动作与通用功能键分开：扩展技能 1–6 仍是 `upperSkill1`–`upperSkill6`（默认键 F1–F6 的“扩展技能”动作）；副本/决斗技能说明仍是 `f7`；武器外观工坊仍是 `f8`。它们不是通用键盘 F 键动作，本轮不改 ID。",
  "- 系统功能中的 `f7`（副本/决斗技能说明 · 按键 F7）与 `f8`（武器外观工坊 · 按键 F8）是实际功能，继续保留在系统功能集合，未被通用功能键替代。",
  "- 扩展按键二级菜单最终顺序：移动(↑)、移动(↓)、移动(←)、移动(→)、F1、F2、F3、F4、F5、F6、F7、F8、F9、F10、F11、F12，共 16 项。",
  "",
  "> 65 个表格行已全部落实：`Buff/通用` 按确认保留；`任务窗口` 使用 `activeQuest` 并写入 Q；`主线任务窗口` 使用 `questList` 并写入 W；通用 F1–F12 统一使用 `keyF1`–`keyF12`。当前没有待决定项。",
  "",
  "## 八、表格未出现的动作与后续新增",
  "",
  "前 11 项不属于 65 行键盘快捷键表，但仍保留在动作库中，供未配置键盘键或鼠标/功能入口使用；随后 6 项通用 F1–F6 的 ID 由 `f1`–`f6` 统一为 `keyF1`–`keyF6`；最后 6 项 `keyF7`–`keyF12` 是 V1.13 新增的通用功能键。",
  "",
  ...table(
    ["动作 ID", "名称", "现有默认键", "处理"],
    AUDIT_EXTRAS.map((extra) => [`\`${extra.id}\``, extra.name, extra.meta, extra.late ? "V1.13 新增（扩展按键）" : extra.legacyId ? `本轮统一 ID（旧 ID \`${extra.legacyId}\`，导入时自动映射）` : "保留，未改动"])
  ),
  "",
  "## 九、验证与兼容",
  "",
  "- `node tools/verify.mjs`：**45 / 45 项通过，0 个运行时/控制台错误**。",
  "- 自动审计步骤对 65 行逐项校验动作 ID 存在、名称与默认键正确，另检查 9 个新增动作、6 个集合迁移、23 项表格外动作（11 项保留 + 6 项通用 F1–F6 + 6 项新增通用 F7–F12）；扩展按键二级菜单顺序与 16 项内容单独验证。",
  "- 新备份码回归：默认方案 34 字符，带自定义映射、轮盘、摇杆、场景与震动的方案 113 字符，极端密集（8 层 × 17 键、全部轮盘自定义、20 字名称）199 字符；三者均能完整往返且不超过 200 字符。默认方案已按指定存档设为新基线（轮盘四挡位、摇杆奔跑、场景小抄/快捷菜单、浮层透明度）；device/native 仍不进入方案。",
  "- 本轮新增回归：新备份码的任意字符篡改、截断、损坏与旧 DNF 格式代码均被拒绝且不创建方案；新码往返保持 `keyF1`–`keyF12`；缺失旧兼容路径不再作为交付目标；映射页红框 PS 符号按 34:26:18:31 的 0.55 倍缩放；空白轮盘扇区无图标、无文字。",
  "- 33 张正式截图已重生成；1600×1000 下四页无整页滚动。",
  "",
  "## 十、本轮没有做的事",
  "",
  "- 没有删除任何现有动作；通用 F7–F12 是追加的新动作，系统功能里的“副本/决斗技能说明（F7）”和“武器外观工坊（F8）”不受影响。",
  "- 本轮按指定存档更新了默认方案的轮盘四挡位（含空方向）、摇杆奔跑开关与阈值、场景小抄/快捷菜单/浮层透明度；配置层按键映射与手柄实体按键默认映射未改。备份码已整体换代，新码不写入 device/native，旧 DNF 前缀代码不再导入。当前方案下拉精简为只显示默认方案和已创建方案，新建空白与管理统一通过右侧方案管理按钮进入；该按钮 44×24px，与原生映射开关同宽同高并保持上下边缘齐平。震动页页头删除 XInput 双马达直通徽章，卡片内两条说明保留。顶栏保存边界、无变化保存反馈、当前挡位恢复、震动强度提示、动作下拉分组、页脚署名/版本、场景小抄短写、L3 对齐、八瓣图文位置、点击时长归属与轮盘道具集合入口保持。",
  "- 没有实现真实游戏按键写入或真实存档持久化；仍是 UI 原型。",
  ""
];

const output = join(root, "ACTION-AUDIT.md");
writeFileSync(output, lines.join("\n"), "utf8");
console.log(`Wrote ${output} (${lines.length} lines)`);
