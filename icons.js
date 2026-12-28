/* Small, dependency-free line icon set shared by the prototype. */
(function () {
  "use strict";

  const PATHS = {
    bookmark: '<path d="M6 3.5h12v17l-6-4-6 4z"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    crescent: '<path d="M20.6 14.4A8.8 8.8 0 0 1 9.6 3.4a8.8 8.8 0 1 0 11 11Z"/>',
    gamepad:
      '<path d="M7.4 7h9.2a5 5 0 0 1 4.6 6.9l-1.2 2.8a2.3 2.3 0 0 1-3.9.7L14.8 16H9.2l-1.3 1.4a2.3 2.3 0 0 1-3.9-.7L2.8 13.9A5 5 0 0 1 7.4 7Z"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="16" cy="11.2" r=".85"/><circle cx="18.1" cy="13.4" r=".85"/>',
    joystick:
      '<circle cx="12" cy="8" r="4.2"/><path d="M12 12.2v6.6M8.2 20.8h7.6M6 19.2h12"/>',
    layers:
      '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12.5 9 5 9-5M3 17l9 5 9-5"/>',
    vibration:
      '<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4.2 8v8M2 10.4v3.2M19.8 8v8M22 10.4v3.2"/>',
    chevronRight: '<path d="m9 5 7 7-7 7"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    circleDot:
      '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/>',
    home: '<path d="m3 11 9-8 9 8M5.5 9.5V21h13V9.5M9.5 21v-6.5h5V21"/>',
    swords:
      '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" y1="14" x2="9" y2="18"/><line x1="7" y1="17" x2="4" y2="20"/><line x1="3" y1="19" x2="5" y2="21"/>',
    arrowRight: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    arrowUp: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
    arrowDown: '<path d="M12 5v14m6-6-6 6-6-6"/>',
    arrowLeft: '<path d="M19 12H5m6-6-6 6 6 6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.2h.01"/>',
    trash:
      '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/>',
    check: '<path d="m5 12.5 4.2 4.2L19 6.8"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12.2 2.7 2.7 5.4-5.6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.4 2"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
    rotateCcw:
      '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    mousePointer: '<path d="m5 3 13 8-6 1.8L9.8 19z"/>',
    keyboard:
      '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    shield: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/><path d="m9 12 2 2 4-4.2"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1"/>',
    play: '<path d="m8 5 11 7-11 7z"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
    backpack:
      '<path d="M7 8a5 5 0 0 1 10 0v12H7z"/><path d="M10 8V6.5a2 2 0 0 1 4 0V8M9.5 13h5M9.5 17h5"/>',
    zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    scroll:
      '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8 8h7M8 12h7"/>',
    users:
      '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4.5a4 4 0 0 1 0 7.5M18 21a7 7 0 0 0-3-5.7"/>',
    sliders:
      '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="17" r="2"/>',
    camera:
      '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11H3V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.2 8.8-2.4 6.4-6.4 2.4 2.4-6.4z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    wind: '<path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5"/>',
    jump: '<path d="M12 20V5M6.5 10.5 12 5l5.5 5.5M5 20h14"/>',
    hand: '<path d="M8 12.5V5.2a1.7 1.7 0 0 1 3.4 0v5.6-8a1.7 1.7 0 0 1 3.4 0v8-5.6a1.7 1.7 0 0 1 3.4 0v9.2a6 6 0 0 1-6 6h-.8a5.6 5.6 0 0 1-4.6-2.4l-2.9-4.6a1.7 1.7 0 0 1 2.6-2.1Z"/>',
    crosshair:
      '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    package:
      '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9M8 5.2l8 4.6"/>',
    more: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    flame:
      '<path d="M12 22c4 0 7-2.8 7-6.5 0-2.6-1.5-4.6-3.5-6 .2 1.7-.5 3-1.7 3.8.1-3.2-1.3-6.3-4.3-8.8.1 3.4-2.5 5.4-3.6 8.3C4.7 16.3 7.4 22 12 22Z"/><path d="M12 22c2 0 3.5-1.4 3.5-3.3 0-1.4-.8-2.4-2-3.3-.4 1.2-1.2 1.7-1.9 2.1-.7.5-1.2 1.1-1.2 2.1 0 1.5 1.2 2.4 3.6 2.4Z"/>',
    snowflake:
      '<path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9 4l3 2 3-2M9 20l3-2 3 2M3.5 10.2l2.8-3.4 4.2.8M20.5 13.8l-2.8 3.4-4.2-.8M3.5 13.8l2.8 3.4 4.2-.8M20.5 10.2l-2.8-3.4-4.2.8"/>',
    orbit:
      '<circle cx="12" cy="12" r="2.3"/><ellipse cx="12" cy="12" rx="9.5" ry="4.4" transform="rotate(-28 12 12)"/><circle cx="19.5" cy="7.2" r="1.2" fill="currentColor" stroke="none"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
    flask:
      '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>',
    heartPulse:
      '<path d="M20.2 6.2a5 5 0 0 0-7.1 0L12 7.3l-1.1-1.1a5 5 0 0 0-7.1 7.1L12 21l8.2-7.7a5 5 0 0 0 0-7.1Z"/><path d="M4.5 13h3.6l1.5-3 2.8 6 1.5-3h5.6"/>',
    bomb:
      '<circle cx="10.5" cy="14.5" r="6.2"/><path d="m15 10 2.2-2.2M17 5.5c1.7.2 3.2 1.5 3.5 3.5M19.5 4.5l1-2M21 8l2 .5"/>',
    paw: '<circle cx="7" cy="9" r="2"/><circle cx="11" cy="5" r="2"/><circle cx="16" cy="6" r="2"/><circle cx="18" cy="11" r="2"/><path d="M8 16c0-3 2-5 4-5s4 2 4 5c0 2-2 3-4 3s-4-1-4-3Z"/>',
    eyeOff:
      '<path d="M3 3l18 18M10.6 5.2A10.8 10.8 0 0 1 12 5c6 0 10 7 10 7a17.2 17.2 0 0 1-3.2 4.1M6.2 6.3C3.7 8 2 12 2 12s4 7 10 7c1.5 0 2.9-.4 4.2-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    smile:
      '<circle cx="12" cy="12" r="9"/><path d="M8.2 14.2a4.5 4.5 0 0 0 7.6 0M9 9.3h.01M15 9.3h.01"/>',
    terminal:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M12.5 15H17"/>',
    target:
      '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    flag: '<path d="M5 21V4h9l1.5 3H20v8h-6l-1.5-3H5"/>',
    skull:
      '<path d="M12 3a8 8 0 0 0-8 8c0 2.5 1.2 4.5 3 5.6V20h10v-3.4c1.8-1.1 3-3.1 3-5.6a8 8 0 0 0-8-8Z"/><circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none"/><path d="M10 17v3M14 17v3"/>',
    activity: '<path d="M3 12h4l2-7 4 14 2-7h6"/>',
    bolt: '<path d="M13 2 5 13h6l-1 9 8-12h-6z"/>',
    power: '<path d="M12 3v9M6.2 6.2a8 8 0 1 0 11.6 0"/>',
    usb: '<path d="M9 2v6M15 2v6M7 8h10v3.5a5 5 0 0 1-10 0zM12 16.5V22"/>',
    sparkles:
      '<path d="m12 3-1.7 4.3L6 9l4.3 1.7L12 15l1.7-4.3L18 9l-4.3-1.7zM19 15l-.8 2.2L16 18l2.2.8L19 21l.8-2.2L22 18l-2.2-.8zM5 14l-.7 1.8L2.5 16.5l1.8.7L5 19l.7-1.8 1.8-.7-1.8-.7z"/>',
    mouse: '<rect x="7" y="3" width="10" height="18" rx="5"/><path d="M12 3v8M7 11h10"/>',
    route: '<circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="5" r="2.2"/><path d="M8.2 19h5.8a4 4 0 0 0 4-4V7.2M16.4 6.9 18 5l1.6 1.9"/>',
    edit: '<path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="m13.5 7.5 3 3"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    download: '<path d="M12 3v12m-4.5-4.5L12 15l4.5-4.5M4 20h16"/>',
    upload: '<path d="M12 15V3m-4.5 4.5L12 3l4.5 4.5M4 20h16"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    swap: '<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4 4-4-4 4-4"/>',
    touch:
      '<path d="M9 11V5.6a1.7 1.7 0 0 1 3.4 0V10M12.4 10V4.6a1.7 1.7 0 0 1 3.4 0V11M15.8 11V6.5a1.7 1.7 0 0 1 3.4 0v8.4a7 7 0 0 1-7 7h-.5a5.5 5.5 0 0 1-4.5-2.4L4 14.7a1.7 1.7 0 0 1 2.7-2.1L9 15"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
    message: '<path d="M4 5h16v11H9l-5 4z"/>',
    wrench:
      '<path d="M14.7 6.3a4.2 4.2 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4.2 4.2 0 0 0 5.4-5.4l-2.6 2.6-2.3-.6-.6-2.3z"/>',
    store: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6M9 20v-6h6v6"/>',
    book: '<path d="M4 5c2.7-.9 5.2-.7 8 1 2.8-1.7 5.3-1.9 8-1v14c-2.7-.9-5.2-.7-8 1-2.8-1.7-5.3-1.9-8-1zM12 6v14"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="m6 18 12-12"/>'
  };

  function renderIcon(name, className) {
    const body = PATHS[name] || PATHS.info;
    return `<svg class="ui-icon${className ? " " + className : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
  }

  window.DNF_ICONS = { PATHS, renderIcon };
})();
