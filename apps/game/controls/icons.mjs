const glyphs = {
  language:
    '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.2" ry="9.5"/><path d="M2.5 12h19"/>',
  friend:
    '<path d="M3 12V6l4 2q5-3 10 0l4-2v6c2 11-20 11-18 0Z"/><path d="M7.5 13v.6m9-.6v.6M11 16q1 1 2 0"/>',
  fly: '<path d="M12 12C7 3-1 2 3 11l3 2c-6 6 4 11 6 1 2 10 12 5 6-1l3-2c4-9-4-8-9 1Zm0 2v-4L9 5m3 5 3-5"/>',
  moon: '<path d="M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Zm-2-11v5m-2.5-2.5h5"/>',
  drop: '<path d="M12 2C9.5 6 5 10.5 5 14a7 7 0 1 0 14 0c0-3.5-4.5-8-7-12Zm-3.5 12c0 1.5.8 2.6 2.3 3"/>',
  meal: '<path d="M3 12h18q0 5-6 7H9q-6-2-6-7Zm5 8h8M5 11a3 3 0 0 1 4-3 3.5 3.5 0 0 1 6-1 4 4 0 0 1 4 4"/>',
  fetch:
    '<circle cx="15" cy="15" r="6"/><path d="M4 3h11a3 3 0 0 1 3 3M7 0 4 3l3 3M3 9h4m-5 5h3m6-3 8 8M18 10q-8 5-6 10"/>',
  coin: '<circle cx="10" cy="14" r="7"/><path d="M8 12h4v4H8zm5-8a6 6 0 0 1 8 8M19 3v5m-2.5-2.5h5"/>',
  gate: '<ellipse cx="12" cy="12" rx="6" ry="10" transform="rotate(33 12 12)"/><path d="M3 9C-2 18 25 18 21 11m-2.5-7v4m-2-2h4"/>',
  feather: '<path d="M4 21 16 9m-9 9Q5 3 21 3q0 6-3 8l-4 1 2 2q-3 4-9 4Z"/>',
  ball: '<circle cx="11.5" cy="11" r="8.3"/><path d="M5 6q10 0 13 10M9 3q10 4 11 11m-17-3 5-3m-4 7 8-5m-6 8 8-5M11 19c5 4 8-2 11 1"/>',
  tray: '<path d="M2 15h20c-.6 3.4-2.3 4.3-5.5 4.3h-9C4.2 19.3 2.6 18.4 2 15Zm4 6h12M4 15l3-5 1 1 4-7 3 6 1-1 4 6M10 8l2 1.5L14 8"/>',
  weather:
    '<path d="M9 8a5 5 0 1 0-3 8m5-11V3m-6 4L3.5 5.5M3 11H1m15-4 1.5-1.5M7 17.8a3.1 3.1 0 0 1 3.2-3.3 4.8 4.8 0 0 1 9.2.6 2.9 2.9 0 1 1 0 5.8h-9.2A3.1 3.1 0 0 1 7 17.8Z"/>',
  basket: '<path d="M3 10h18l-2 9q-.4 2-2 2H7q-2 0-2-2ZM6 10a6 7 0 0 1 12 0M4 15h16M9 10l1 11m5-11-1 11"/>',
  film: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4Z"/>',
  file: '<path d="M6 2h8l5 5v14H6ZM14 2v5h5M9 13h6m-6 4h6"/>',
  open: '<path d="M14 4h6v6m0-6-9 9M18 14v5q0 2-2 2H6q-2 0-2-2V9q0-2 2-2h4"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  paw: '<g stroke="none" fill="currentColor"><ellipse cx="4" cy="11" rx="2.42" ry="3.1" transform="rotate(-25 4 11)"/><ellipse cx="20" cy="11" rx="2.42" ry="3.1" transform="rotate(25 20 11)"/><ellipse cx="9" cy="6" rx="2.48" ry="3.46" transform="rotate(-13 9 6)"/><ellipse cx="15.2" cy="6" rx="2.48" ry="3.46" transform="rotate(13 15 6)"/><path d="M6 15Q12 6 18 15C22 20 17 22 14 21Q12 20 10 21C7 22 2 20 6 15Z"/></g>',
  camera:
    '<path d="M9 4h6l2 3h3a2 2 0 0 1 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2h3Z"/><circle cx="12" cy="13" r="4"/><path d="M18.5 10h.1"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.2 9.3q2.2 2.7 0 5.4m2.8-8q4.6 5.3 0 10.6"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="m15.5 9.5 5 5m0-5-5 5"/>',
  settings:
    '<path d="M4 7h3m5 0h8M4 17h9m5 0h2"/><circle cx="9.5" cy="7" r="2.7"/><circle cx="15.5" cy="17" r="2.7"/>',
  help: '<path d="M8.5 8a3.7 3.2 0 1 1 5 2.9Q12 12 12 13.8M12 17v.13"/><circle cx="12" cy="12" r="9"/>',
  map: '<path d="m2 5 7-2 6 2 7-2v16l-7 2-6-2-7 2ZM9 3v16m6-14v16"/>',
  speed: '<path d="m6 6 5 6-5 6m7-12 5 6-5 6" stroke-width="3.3"/>',
  lift: '<path d="M12 15V2m-5 5 5-5 5 5M4 13v4q1 4 8 4t8-4v-4M4 13l3 2m13-2-3 2"/>',
  press:
    '<path d="M8 14V5a1.8 1.8 0 0 1 3.6 0v6q1.3-2 3.2 0 1.5-1 3.1.6 3-.4 3 2.7 0 6.7-4.5 6.7h-5.1Q8 21 4 15.5q-1-3 1.5-2.8Z"/><path d="M4 9a6.5 6.5 0 1 1 12-3"/>',
  mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
  dots: '<g fill="currentColor" stroke="none"><circle cx="4" cy="12" r="2.4"/><circle cx="12" cy="12" r="2.4"/><circle cx="20" cy="12" r="2.4"/></g>',
  cat: '<path d="M3 11V4q0-2 2-1l4 3a12 12 0 016 0l4-3q2-1 2 1v7c4 13-22 13-18 0ZM8.5 12v2m7-2v2"/>',
  pause: '<path stroke-width="4.2" d="M8 5v14m8-14v14"/>',
  play: '<path fill="currentColor" d="M6 3 21 12 6 21Z"/>',
  check: '<path d="m4 13 5 5L20 6" stroke-width="2.75"/>',
  locate: '<path d="M4 4 20 10 13 13 10 20Z" fill="currentColor"/>',
  pin: '<path d="M19 10c0 4-7 12-7 12S5 14 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>'
}
export const icon = id => '<svg viewBox="0 0 24 24" aria-hidden="true">' + glyphs[id] + '</svg>'
export function decorate(root = document) {
  for (const node of root.querySelectorAll('i[data-svg]')) node.outerHTML = icon(node.dataset.svg)
}
