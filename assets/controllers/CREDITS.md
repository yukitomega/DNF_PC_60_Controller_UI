# 手柄透明线稿素材说明

本目录中的三张 PNG 是从用户提供的第二张线稿参考图（`assets/sources/controller-lineart-reference.jpg`）中提取并统一处理的透明线稿：

| 文件 | 手柄 | 来源 | 处理 |
| --- | --- | --- | --- |
| `playstation.png` | PlayStation DualSense 风格线稿 | 用户提供的参考图 | 裁切 → 按亮度提取白色线稿 → 透明背景 → 统一到 1280×860 画布 |
| `xbox.png` | Xbox Wireless Controller 风格线稿 | 用户提供的参考图 | 同上 |
| `switch.png` | Switch Pro Controller 风格线稿 | 用户提供的参考图 | 同上 |

`assets/sources/controller-lineart-reference.jpg` 是唯一原始输入；`tools/prepare_controllers.py` 负责重新生成三张 PNG，并可用 `--grid` 输出坐标测量网格。

## 使用说明

- 这三张图仅作为本次 **UI 原型**中的手柄外观示意与映射交互素材，手柄上的前 / 后肩键热区、发光效果、标签与连线均由前端代码叠加，不包含在图片中。
- 参考图中的 Switch Pro 同侧肩键视觉上没有明显分离，因此原型在两侧肩键区域额外叠加了“后 / 前”标记与虚线热区；这属于交互示意，不代表厂商官方标注。
- PlayStation、DualSense、Xbox、Nintendo Switch 等名称、标志及相关外观设计的权利归各自权利人所有。若该界面进入公开发布、商业发行或品牌宣传阶段，请确认素材与品牌使用授权，或替换为已获许可的图片；合规由发布方最终确认。
- 若后续把线稿替换为其他透明手柄图，只需保持 1280×860 画布比例并同步调整 `controllers.js` 中对应的 17 个热区坐标。
