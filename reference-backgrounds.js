/* Scene preview background slots — V2.9
 *
 * Authors can customise the images without changing app logic:
 *   1. Put a local image under assets/reference/backgrounds/.
 *   2. Point the matching slot's `image` below at that relative path.
 *   3. Optionally change `name` / `previewLabel` and `tag`.
 *
 * A  = intentionally no background.
 * S  = the current DNF reference image plus its HUD annotations.
 * D / F / G / H = author-reserved backgrounds. The bundled SVGs are
 *                   replaceable placeholders. Set `hud: true` if the
 *                   selected image should also show the DNF HUD layer.
 */
(function () {
  "use strict";

  const slots = {
    A: {
      id: "A",
      name: "无背景",
      previewLabel: "A · 无背景",
      image: "",
      tag: "",
      hud: false
    },
    S: {
      id: "S",
      name: "DNF 画面参照",
      previewLabel: "S · DNF 画面参照 · 1440×900",
      image: "assets/reference/dnf-game-reference.svg",
      tag: "场景示意 · 非实机截图",
      hud: true
    },
    D: {
      id: "D",
      name: "作者背景 D",
      previewLabel: "D · 作者背景",
      image: "assets/reference/backgrounds/author-d.svg",
      tag: "作者背景槽 · 可替换图片",
      hud: false
    },
    F: {
      id: "F",
      name: "作者背景 F",
      previewLabel: "F · 作者背景",
      image: "assets/reference/backgrounds/author-f.svg",
      tag: "作者背景槽 · 可替换图片",
      hud: false
    },
    G: {
      id: "G",
      name: "作者背景 G",
      previewLabel: "G · 作者背景",
      image: "assets/reference/backgrounds/author-g.svg",
      tag: "作者背景槽 · 可替换图片",
      hud: false
    },
    H: {
      id: "H",
      name: "作者背景 H",
      previewLabel: "H · 作者背景",
      image: "assets/reference/backgrounds/author-h.svg",
      tag: "作者背景槽 · 可替换图片",
      hud: false
    }
  };

  window.DNF_REFERENCE_BACKGROUNDS = {
    order: ["A", "S", "D", "F", "G", "H"],
    slots
  };
})();
