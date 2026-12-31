# 场景预览背景槽与作者换图说明（V2.9）

配套配置：[reference-backgrounds.js](./reference-backgrounds.js)。  
入口：打开 [index.html](./index.html) 后进入“场景与扩展”；浮层预览右下角有 **背景 A S D F G H** 六个可点选按钮。

## 1. 六个槽位的默认用途

| 键 | 默认状态 | 默认图片 | 是否叠加 DNF HUD | 顶部槽位标签 |
| --- | --- | --- | --- | --- |
| A | 无背景（打开默认） | 无 | 否 | `A · 无背景` |
| S | 当前 DNF 风格画面参照 | `assets/reference/dnf-game-reference.svg` | 是 | `S · DNF 画面参照 · 1440×900` |
| D | 作者背景 D | `assets/reference/backgrounds/author-d.svg` | 否 | `D · 作者背景` |
| F | 作者背景 F | `assets/reference/backgrounds/author-f.svg` | 否 | `F · 作者背景` |
| G | 作者背景 G | `assets/reference/backgrounds/author-g.svg` | 否 | `G · 作者背景` |
| H | 作者背景 H | `assets/reference/backgrounds/author-h.svg` | 否 | `H · 作者背景` |

- 打开或刷新页面时默认回到 **A**；A 明确不加载图片、不显示 DNF HUD，只保留深色底图和前景浮层。
- S 是当前原有的 DNF 风格示意背景：含 DNF / 地下城与勇士、赫顿玛尔 / 赛丽亚旅馆、赛丽亚、HP / MP 圆球与“场景示意 · 非实机截图”。它不是官方实机截图。
- D / F / G / H 默认是四张离线占位 SVG，用于证明槽位可点选、可加载。它们不含 DNF HUD，避免将作者图片误标成 DNF 内容。

## 2. 作者如何替换图片

### 方式一：直接替换同名占位文件

将你的图片导出为圆形适配 16:9 的 SVG，替换以下任一文件（保持文件名）：

- `assets/reference/backgrounds/author-d.svg`
- `assets/reference/backgrounds/author-f.svg`
- `assets/reference/backgrounds/author-g.svg`
- `assets/reference/backgrounds/author-h.svg`

无需修改 JavaScript，刷新页面后点对应的 D / F / G / H 即可预览。预览使用 `object-fit: cover`、并在上方叠加深色渐变，因此原图最好按 1440×900 左右设计。

### 方式二：使用 PNG / JPG / WebP 或换路径

编辑 [reference-backgrounds.js](./reference-backgrounds.js) 对应槽位的 `image`，填入相对项目根目录的本地路径，例如：

```js
D: {
  id: "D",
  name: "城镇夜景",
  previewLabel: "D · 城镇夜景",
  image: "assets/reference/backgrounds/town-night.png",
  tag: "作者背景 · 城镇夜景",
  hud: false
}
```

字段说明：

| 字段 | 用途 |
| --- | --- |
| `name` | 点选提示 / 无障碍名称使用的背景名 |
| `previewLabel` | 预览标题右侧标签文字 |
| `image` | 本地相对图片路径；留空时该槽显示“尚未配置图片”占位提示 |
| `tag` | 预览右下角图片上方的短注释；留空则不显示 |
| `hud` | 为 `true` 时叠加 DNF HUD 品牌 / 地图 / 血魔球 / NPC 标记；作者图片建议保持 `false` |

修改配置后无需构建，直接刷新页面即可；如果浏览器缓存了同名图片，可强制刷新或更换文件名。请不要在 `image` 中使用远程 URL，以保持原型离线约定。

## 3. 点选与保存边界

- 点选 A/S/D/F/G/H 只切换当前页面的预览；不会标记方案未保存，不会写入 `getSnapshot()`、C 前缀手柄备份码或 K 前缀键鼠备份码。
- 刷新页面或重新打开会回到默认 A；当前会话切换页面时保留本次选择。
- “重置浮层与辅助”只重置七个浮层参数，不会把当前背景槽改回 A。
- 截图 / 自动验收可访问 `index.html?page=scene&reference=S`（或 D/F/G/H）直接打开指定槽位；不带参数默认 A。
- 切到 A 时，图片与 HUD 元素都不渲染；切到 S 时，原 DNF 参照的背景、HUD、缩放稳定性行为保持不变。

## 4. 验收建议

1. 打开场景页：提示标签为 `A · 无背景`，右下六个按钮 A 高亮，预览后无 DNF 图片 / 地图 / 血魔球。
2. 点 S：标签为 `S · DNF 画面参照 · 1440×900`，背景图加载，浮层仍在其上方，ASDFGH 按钮可选择且不遮住浮层内容。
3. 依次点 D/F/G/H：各自的占位 SVG 加载，标签变为对应作者背景名，DNF HUD 不出现。
4. 在 1440 基准窗口，按钮为 3×2 排列且不重叠浮层框；1600 以上为单行 6 键。
5. 改图后刷新，确认所选槽位的图片路径与 `image` 一致，无报错、无方案脏状态。
