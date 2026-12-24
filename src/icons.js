// 全部图标均为内置 SVG，桌面断网也能显示。
(() => {
  const shapes = {
    brand:
      '<path d="M7 2h10v7l4.6 6.1v3.1l-2.3 3.1-1.8-1.4 1.8-2.5v-1.6L15 10H9l-4.3 5.8v1.6l1.8 2.5-1.8 1.4-2.3-3.1v-3.1L7 9Z" stroke-width="1.65"/><path d="M10 2v5h4V2" stroke-width="1.65"/>',
    folder: '<path d="M2 19V5a1 1 0 0 1 1-1h6l3 3h8a1 1 0 0 1 1 1v3M2 19h18l2-9H5l-3 9Z"/>',
    down: '<path d="m5 9 7 7 7-7"/>',
    save: '<path d="M4 3h12l5 5v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4Z M7 3v6h9V3M7 21v-8h10v8"/>',
    screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    sliders:
      '<path d="M2 5h4m4 0h12M2 12h12m4 0h4M2 19h7m4 0h9"/><circle cx="8" cy="5" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="11" cy="19" r="2"/>',
    edit: '<path d="m16 4 4 4M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1Z"/>',
    open: '<path d="M6 3v4l-4 5 4 5v4M18 3v4l4 5-4 5v4"/>',
    close: '<path d="M5 3v4l4 5-4 5v4M19 3v4l-4 5 4 5v4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="m10 2-.6 2.4-2.1.9-2.2-1.1L2.5 8l1.8 1.8v4.4L2.5 16l2.6 3.8 2.2-1.1 2.1.9L10 22h4l.6-2.4 2.1-.9 2.2 1.1 2.6-3.8-1.8-1.8V9.8L21.5 8l-2.6-3.8-2.2 1.1-2.1-.9L14 2Z"/>',
    list: '<path d="M9 5h13M9 12h13M9 19h13" stroke-width="2.6"/><path d="M3 5h.5M3 12h.5M3 19h.5" stroke-width="3.2"/>',
    pin: '<path d="M19 10c0 5-7 12-7 12s-7-7-7-12a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
    axes: '<path d="M5 3v16h16M5 19 17 7M2 6l3-3 3 3M18 16l3 3-3 3M12 7h5v5"/>',
    dots: '<path d="M5 12h.1m6.9 0h.1m6.9 0h.1" stroke-width="3.7"/>',
    plus: '<path d="M12 4v16M4 12h16"/>',
    minus: '<path d="M4 12h16"/>',
    cross: '<path d="M5 5l14 14M5 19 19 5"/>',
    undo: '<path d="M3 9h11a7 7 0 0 1 0 14" transform="translate(0 -2)"/><path d="M8 2 3 7l5 5"/>',
    redo: '<path d="M21 7H10a7 7 0 0 0 0 14M16 2l5 5-5 5"/>',
    move: '<circle cx="4.7" cy="18.5" r="2.3"/><circle cx="19.5" cy="5" r="2.3"/><path d="M6.5 17C10 10 12 8 17.5 6"/>',
    wait: '<circle cx="12" cy="12" r="9.4"/><path d="M12 6v6l4 2"/>',
    comment: '<path d="M3 4h18v13H9l-6 4Z M7 9h10M7 13h5"/>',
    log: '<path d="M5 3h14v18H5ZM9 8h6M9 12h6M9 16h4"/>',
    help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 5 2.2c-1 .9-2 1.2-2 2.4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9.4"/><path d="M12 11v5M12 7h.01" stroke-width="2.5"/>',
    check: '<circle cx="12" cy="12" r="9.4"/><path d="m7.5 12 3 3 6-6"/>',
    step: '<path d="M4 4v16l11-8ZM19 4v16"/>',
    play: '<path d="M6 4v16l13-8Z" fill="currentColor"/>',
    stop: '<rect x="4" y="4" width="16" height="16" rx="1"/>',
    pause: '<path d="M8 4v16M16 4v16" stroke-width="3.5"/>',
    done: '<path d="m5 12 4 4L19 6" stroke-width="2.8"/>',
  };
  globalThis.icon = (name) =>
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    shapes[name] +
    '</svg>';
  document.querySelectorAll('[data-icon]').forEach((e) => (e.outerHTML = globalThis.icon(e.dataset.icon)));
})();
