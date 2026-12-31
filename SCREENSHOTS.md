# 界面截图说明

**适用版本：** V3.4.0（界面版本标识 `v3.4 Prototype`）  
**基准窗口：** 1440×900  
**截图目录：** [screenshots/](./screenshots/)  
**配套文档：** [README.md](./README.md) · [FEATURES.md](./FEATURES.md) · [HANDOFF-SPEC.md](./HANDOFF-SPEC.md)

> 本文全部截图均为仓库随附的离线 UI / 交互原型画面，用于说明界面结构、交互状态、弹窗层级和数据契约，不代表真实手柄、驱动或游戏运行环境。截图中的“月城雪兔”“月城雪兔制作”及外链属于界面展示内容；场景 S 的 DNF 风格画面是离线示意素材，不是实机画面。
>
> 图片全部使用仓库相对路径。克隆或下载仓库后可直接查看，也可以点击清单中的文件名打开原图。

## 一、截图范围

| 类别 | 数量 | 位置 | 说明 |
| --- | ---: | --- | --- |
| 界面 / 状态截图 | 48 张 | `screenshots/01…49` 中除 `39` 外的顶层 PNG | 五个工作页面、关键交互状态、弹窗、方案与备份、核心设置两种模式、新手向导 |
| 分辨率对比图 | 1 张 | [screenshots/39-screen-1080p-vs-2k.png](./screenshots/39-screen-1080p-vs-2k.png) | 1080P 与 2K 屏幕布局对照，不是单独的界面状态 |
| 方案总览图 | 1 张 | [00-overview.png](./00-overview.png) | 四个重点页面的同图总览，2040×1600 |
| 局部放大图 | 2 张 | `screenshots/zoom/` | 用于核对动作圆点提示的局部 2× 对照 |
| 原生屏幕源图 | 2 张 | `screenshots/screen-sources/` | 1920×1080 与 2560×1440 的屏幕源图 |

`screenshots/` 目录顶层共 49 张 PNG；加上 2 张局部放大图、2 张原生屏幕源图和根目录总览图，可核对的文件共 54 张。当前自动化状态为 **67 / 67 通过**，0 个运行时 / 控制台错误。

## 二、关键界面逐图说明

### 2.1 五个工作页面

| 按键映射 | 摇杆轮盘 |
| :---: | :---: |
| ![按键映射页](./screenshots/01-mapping.png) | ![摇杆轮盘页](./screenshots/02-wheel.png) |
| **图｜按键映射** — 左侧配置层、中间手柄实体键舞台、右侧动作库；选层、选键、选动作后仍需底部“确认映射”才会写入。 | **图｜摇杆轮盘** — 四个入口的启用状态、八方向轮盘预览、47 项功能库与筛选，底部是摇杆手感参数。 |

| 场景与扩展：默认 A 槽 | 连发与调整 |
| :---: | :---: |
| ![场景与扩展页](./screenshots/03-scene.png) | ![连发与调整页](./screenshots/37-rapidfire.png) |
| **图｜场景与扩展** — 默认选择 A 槽（无背景）；左侧为浮层与辅助设置，右侧为快捷菜单、快捷语和六个内辅占位开关。 | **图｜连发与调整** — 默认关闭、未设置热键、已选 3 个槽位、频率 15 Hz；频率范围 5–30 Hz，连发字段随方案保存。 |

| 震动与高级：高级模式关闭 | 场景与扩展：S 槽参照背景 |
| :---: | :---: |
| ![震动与高级页](./screenshots/04-vibration.png) | ![场景 S 背景槽](./screenshots/46-scene-background-s.png) |
| **图｜震动与高级** — ACT12 四档强度与右摇杆鼠标模拟；高级模式关闭时，下方八层编辑区显示锁定蒙版且控件禁用。 | **图｜S 槽** — 选择 S 后出现 DNF 风格参照背景、HUD 与“场景示意 · 非实机截图”标签，用于验证浮层比例和位置。 |

### 2.2 关键操作状态

| 轮盘双击按住预览 | 连发开启并随方案保存 |
| :---: | :---: |
| ![轮盘预览状态](./screenshots/08-wheel-preview.png) | ![连发开启状态](./screenshots/38-rapidfire-active.png) |
| **图｜轮盘预览** — 双击并按住 L1 后显示轮盘，当前方向高亮，顶部反馈“浮层已隐藏”等时序状态；松开右摇杆提交一次。 | **图｜连发开启** — 示例为 F8 热键、20 Hz、已选 5 个槽位；开关和池内按键随当前方案保存，原型不发送真实连发指令。 |

| 高级模式开启 | D 槽作者占位背景 |
| :---: | :---: |
| ![高级模式开启](./screenshots/27-advanced-mode-on.png) | ![场景 D 背景槽](./screenshots/47-scene-background-d.png) |
| **图｜高级模式开启** — 高级区解除蒙版，显示八层切换、实体键与动作下拉、应用 / 清除 / 恢复默认，以及键位代码预览入口。 | **图｜D 槽** — 显示可替换的作者占位背景；右下 ASDFGH 槽位中 D 被选中，标注“作者背景槽 · 可替换图片”。 |

### 2.3 弹窗、方案与备份

| 开源与专栏弹窗 | 方案管理 |
| :---: | :---: |
| ![开源与专栏弹窗](./screenshots/48-about-creator.png) | ![方案管理弹窗](./screenshots/11-scheme-manager.png) |
| **图｜开源与专栏** — 点击左上档案卡打开；两张外链卡片分别为 GitHub 开源仓库与 B站专栏，底部署名“月城雪兔制作”；仅右上角 × 关闭。 | **图｜方案管理** — 默认方案与最多 5 个自定义方案；支持新建、改名、删除、备份当前方案和导入，默认方案不可被覆盖保存。 |

| 手柄方案备份码（C 码） | 键鼠方案备份码（K 码） |
| :---: | :---: |
| ![手柄备份码弹窗](./screenshots/13-backup-code.png) | ![键鼠备份码弹窗](./screenshots/45-keyboard-backup-code.png) |
| **图｜C 码** — 当前手柄方案完整快照，前缀为 `C`；包含八层映射、轮盘、摇杆、场景、快捷菜单、震动与连发，不包含手柄类型和原生映射。 | **图｜K 码** — 当前键鼠方案备份，前缀为 `K`；示例为 21 字符，已绑定 80 项、未绑定 8 项，不改变当前手柄方案。 |

| 核心设置：首次默认键鼠 | 核心设置：已手动切至手柄 |
| :---: | :---: |
| ![核心设置首次键鼠](./screenshots/36-core-settings.png) | ![核心设置已切至手柄](./screenshots/49-core-controller-switched.png) |
| **图｜首次默认键鼠** — 当前模式为“键鼠按键配置”；说明区提示首次默认、切至手柄时自动备份现有键鼠设置、切换不随方案保存，并提醒保留键鼠备份码。 | **图｜已手动切至手柄** — 成功切换后的“手柄按键配置”；键鼠备份显示最近更新，说明区写明 DNF 系统按键固定为默认键位、后续打开无需重复切换。 |

| 导入方案备份 | 首次启动确认 |
| :---: | :---: |
| ![导入方案弹窗](./screenshots/14-import-code.png) | ![首次启动确认](./screenshots/34-first-run-prompt.png) |
| **图｜导入方案** — 只接受 C 前缀手柄方案码；校验成功后创建新的自定义方案并切换，失败时保留输入且不修改现有方案。 | **图｜首次启动确认** — 全新本机配置首次打开时的教程确认；选择“打开”进入七步向导，“关闭”只标记已读并进入主界面。 |

### 2.4 新手向导

| 向导第 01 步：备份键鼠设置 | 向导第 07 步：保存当前方案 |
| :---: | :---: |
| ![新手向导第一步](./screenshots/35-guide-active.png) | ![新手向导第七步](./screenshots/44-guide-save-step.png) |
| **图｜第 01 步** — 蒙版高亮顶栏“核心设置”，提示先备份键鼠方案；提示框右上角可关闭，右下角进入下一步。 | **图｜第 07 步** — 提示框收窄并指向底部保存区，放大高亮“保存 / 保存并关闭”；关闭向导后回到打开前的页面。 |

## 三、全部顶层截图清单（01–49）

| 编号 | 文件 | 图片说明 |
| :---: | --- | --- |
| 01 | [01-mapping.png](./screenshots/01-mapping.png) | 按键映射页总览：配置层、实体键舞台、88 项动作库、待确认与保存状态。 |
| 02 | [02-wheel.png](./screenshots/02-wheel.png) | 摇杆轮盘页总览：四入口、八方向轮盘、47 项功能与筛选、手感参数。 |
| 03 | [03-scene.png](./screenshots/03-scene.png) | 场景与扩展页总览：默认 A 槽无背景，浮层、快捷菜单与快捷语入口。 |
| 04 | [04-vibration.png](./screenshots/04-vibration.png) | 震动与高级页：ACT12 四档强度；高级模式关闭并显示锁定蒙版。 |
| 05 | [05-mapping-l1.png](./screenshots/05-mapping-l1.png) | 按住 L1 配置层：切换层并选中实体键后的映射舞台。 |
| 06 | [06-xbox.png](./screenshots/06-xbox.png) | Xbox 映射页：Xbox 手柄线稿、键名与热区。 |
| 07 | [07-switch.png](./screenshots/07-switch.png) | Switch 映射页：Switch 手柄线稿、键名与热区。 |
| 08 | [08-wheel-preview.png](./screenshots/08-wheel-preview.png) | 轮盘双击按住预览：当前方向高亮，浮层 / HUD 状态反馈。 |
| 09 | [09-mapping-pending.png](./screenshots/09-mapping-pending.png) | 映射待确认：动作已选中但尚未确认，不会立刻覆盖当前映射。 |
| 10 | [10-mapping-callouts-off.png](./screenshots/10-mapping-callouts-off.png) | 关闭“显示现在所有按键映射”后的按键映射舞台。 |
| 11 | [11-scheme-manager.png](./screenshots/11-scheme-manager.png) | 方案管理：默认 / 自定义方案列表，新建、改名、删除、备份与导入入口。 |
| 12 | [12-default-save-prompt.png](./screenshots/12-default-save-prompt.png) | 默认方案保存提示：保存修改时进入另存流程，不覆盖默认方案。 |
| 13 | [13-backup-code.png](./screenshots/13-backup-code.png) | C 前缀手柄方案备份码弹窗，包含当前方案完整快照。 |
| 14 | [14-import-code.png](./screenshots/14-import-code.png) | 导入方案备份：只接受 C 前缀，校验成功后新建自定义方案。 |
| 15 | [15-advanced-layers.png](./screenshots/15-advanced-layers.png) | 展开“扩展高级配置层”，显示 L2→R2 与 R2→L2 组合层。 |
| 16 | [16-action-collection.png](./screenshots/16-action-collection.png) | 动作库“技能集合”二级菜单示例。 |
| 17 | [17-custom-scheme.png](./screenshots/17-custom-scheme.png) | 自定义方案状态：自建方案作为当前方案显示。 |
| 18 | [18-system-functions.png](./screenshots/18-system-functions.png) | 动作库“系统功能”集合二级菜单。 |
| 19 | [19-wheel-duplicate.png](./screenshots/19-wheel-duplicate.png) | 同一轮盘入口重复功能时的提示状态。 |
| 20 | [20-blank-wheel.png](./screenshots/20-blank-wheel.png) | 新建空白自定义方案：八层与 4×8 轮盘槽位的初始空白状态。 |
| 21 | [21-system-functions-new.png](./screenshots/21-system-functions-new.png) | 系统功能集合尾部条目。 |
| 22 | [22-mapping-action-dots.png](./screenshots/22-mapping-action-dots.png) | 开启动作圆点提示后的映射页：动作库显示使用位置指示。 |
| 23 | [23-wheel-dots-off.png](./screenshots/23-wheel-dots-off.png) | 关闭圆点提示后的轮盘功能库。 |
| 24 | [24-extension-keys.png](./screenshots/24-extension-keys.png) | 扩展按键集合顶部条目。 |
| 25 | [25-extension-keys-f7-f12.png](./screenshots/25-extension-keys-f7-f12.png) | 扩展按键集合底部条目（F7–F12）。 |
| 26 | [26-clear-layer-confirm.png](./screenshots/26-clear-layer-confirm.png) | 清空当前层按键的二次确认框。 |
| 27 | [27-advanced-mode-on.png](./screenshots/27-advanced-mode-on.png) | 高级模式开启：八层可编辑，解锁动作、应用 / 清除与代码预览。 |
| 28 | [28-code-preview-modal.png](./screenshots/28-code-preview-modal.png) | 键位代码预览与界面内校验弹窗。 |
| 29 | [29-quick-menu-enabled.png](./screenshots/29-quick-menu-enabled.png) | 快捷菜单部分开启示例；六个内辅自动化仍是待评审占位开关。 |
| 30 | [30-auto-switch-off.png](./screenshots/30-auto-switch-off.png) | 自动切换关闭：映射页顶部显示“城镇/副本自动切换已关闭”。 |
| 31 | [31-scene-l1-title.png](./screenshots/31-scene-l1-title.png) | 按住 L1 时的场景预览标题与常驻 / 松手隐藏提示。 |
| 32 | [32-scene-overlay-100.png](./screenshots/32-scene-overlay-100.png) | 浮层大小调到 100% 后的场景预览。 |
| 33 | [33-scene-xbox.png](./screenshots/33-scene-xbox.png) | Xbox 手柄线稿下的场景预览。 |
| 34 | [34-first-run-prompt.png](./screenshots/34-first-run-prompt.png) | 首次启动确认弹窗：打开进入七步向导，关闭则标记为已熟悉。 |
| 35 | [35-guide-active.png](./screenshots/35-guide-active.png) | 新手向导第 01 步：先备份键鼠设置，高亮顶栏“核心设置”。 |
| 36 | [36-core-settings.png](./screenshots/36-core-settings.png) | 核心设置首次打开：默认键鼠按键配置；说明区写明切换时自动备份、模式不随方案保存。 |
| 37 | [37-rapidfire.png](./screenshots/37-rapidfire.png) | 连发默认状态：关闭、无热键、3 个连发槽位、15 Hz。 |
| 38 | [38-rapidfire-active.png](./screenshots/38-rapidfire-active.png) | 连发开启示例：F8 热键、20 Hz、5 个槽位。 |
| 39 | [39-screen-1080p-vs-2k.png](./screenshots/39-screen-1080p-vs-2k.png) | 1080P 与 2K 屏幕布局对比图，不是单独的界面状态。 |
| 40 | [40-guide-mapping-step.png](./screenshots/40-guide-mapping-step.png) | 新手向导第 03 步：切到按键映射并高亮目标。 |
| 41 | [41-guide-wheel-step.png](./screenshots/41-guide-wheel-step.png) | 新手向导第 04 步：切到摇杆轮盘并高亮目标。 |
| 42 | [42-guide-scene-step.png](./screenshots/42-guide-scene-step.png) | 新手向导第 05 步：切到场景与扩展并高亮“浮层与辅助”。 |
| 43 | [43-guide-more-step.png](./screenshots/43-guide-more-step.png) | 新手向导第 06 步：说明“连发与调整 / 震动与高级”更多功能。 |
| 44 | [44-guide-save-step.png](./screenshots/44-guide-save-step.png) | 新手向导第 07 步：提示从底部保存或保存并关闭。 |
| 45 | [45-keyboard-backup-code.png](./screenshots/45-keyboard-backup-code.png) | K 前缀键鼠方案备份码弹窗：21 字符，已绑定 80 项、未绑定 8 项。 |
| 46 | [46-scene-background-s.png](./screenshots/46-scene-background-s.png) | 场景 S 槽：DNF 风格参照背景、HUD 与离线示意标签。 |
| 47 | [47-scene-background-d.png](./screenshots/47-scene-background-d.png) | 场景 D 槽：作者占位背景，右下角显示可替换标签。 |
| 48 | [48-about-creator.png](./screenshots/48-about-creator.png) | 开源与专栏弹窗：GitHub 仓库、B站专栏与“月城雪兔制作”署名。 |
| 49 | [49-core-controller-switched.png](./screenshots/49-core-controller-switched.png) | 用户手动切至手柄后的核心设置：手柄按键配置、键鼠备份最近更新、固定 DNF 系统键位与无需重复切换说明。 |

## 四、附加图与对照图

| 文件 | 图片说明 |
| --- | --- |
| [00-overview.png](./00-overview.png) | 四个重点页面的方案总览图（2040×1600）：“按键映射”“摇杆轮盘”“场景与扩展”“连发与调整”同图对照。 |
| [screenshots/zoom/22-mapping-action-dots-zoom.png](./screenshots/zoom/22-mapping-action-dots-zoom.png) | 动作圆点提示开启状态的局部 2× 放大，用于核对提示位置和可读性。 |
| [screenshots/zoom/23-wheel-dots-off-zoom.png](./screenshots/zoom/23-wheel-dots-off-zoom.png) | 轮盘功能圆点关闭状态的局部 2× 放大对照。 |
| [screenshots/screen-sources/1920x1080.png](./screenshots/screen-sources/1920x1080.png) | 1920×1080 原生屏幕源图，用于分辨率对比与兼容回归留档。 |
| [screenshots/screen-sources/2560x1440.png](./screenshots/screen-sources/2560x1440.png) | 2560×1440 原生屏幕源图，用于分辨率对比与兼容回归留档。 |

## 五、截图使用约定

- 截图只说明 UI 原型已经实现的界面和交互状态，不代表真实输入检测、系统按键写入、驱动或连发引擎已经实现。
- 所有保存、备份、切换、连发、震动与场景操作均为前端状态演示；六项内辅自动化开关为待评审占位项。
- 场景 D / F / G / H 是作者可替换的占位背景；S 是离线示意素材；A 是无背景状态。替换方法见 [REFERENCE-BACKGROUNDS.md](./REFERENCE-BACKGROUNDS.md)。
- 正式程序上线前，请按 [HANDOFF-SPEC.md §14](./HANDOFF-SPEC.md) 删除或替换带 `data-ui-only` 的原型专用提示，再按最终产品版本重新生成截图。
