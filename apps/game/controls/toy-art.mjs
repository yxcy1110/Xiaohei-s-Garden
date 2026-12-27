// Small drawings of what is really in the yard, see life/offer-models.mjs. The
// card and the picture that follows the finger are one and the same. One ink
// line, flat washes and a single highlight, so they sit next to the painted
// garden without looking glossy.
const ink = '#4a3a28',
  pine = '#2f6f5c',
  rust = '#c4552a'
// The two balls differ in colour and in the arrow: away from you, or back.
const yarn = (deep, shade, pale) =>
  `<circle cx="24" cy="26" r="13.5" fill="${deep}"/>` +
  `<path d="M13.6 17.4c7.6-.6 17 5.4 19.6 18.4M18.6 13.7c8.7 1.5 16.6 8.6 18.6 17.6M10.7 24c6.4.6 13.4 6.2 14.8 15.4" stroke="${shade}"/>` +
  `<path d="M31.8 14.9c-7.7 2.9-15.2 9.4-18.6 19.3" stroke="${pale}" stroke-width="1.9"/>`
const art = {
  // Dark back, honeyed flank with scales, pale belly and a plain forked tail.
  鱼干:
    '<path d="M4.5 25.6C10.6 16 23 13.6 33.4 21l9.4-7.2c-2.2 4.2-2.7 7.6-1.7 11.2-.8 3.7 0 7.4 2.3 11.2L33.2 29.6C22.8 36.8 10.2 35 4.5 25.6Z" fill="#e2a24a"/>' +
    '<path d="M6.6 23.2C13 15.9 23.8 14.7 33.2 21.3 24 18.9 14.6 19.2 6.6 23.2Z" fill="#8a5a2f" stroke="none"/>' +
    '<path d="M9.4 29.2c6.4 4.2 14.6 4.1 21.6-.4" stroke="#f8dfa6" stroke-width="2.4"/>' +
    '<path d="M15.6 19.6c-2 3.4-2 7.8.3 11.2" stroke="#8a5a2f"/>' +
    '<path d="M20.4 21.6c1.6 1.5 1.6 3.4 0 4.9m4.6-5.2c1.6 1.5 1.6 3.4 0 4.9m4.4-4.2c1.3 1.2 1.3 2.7 0 3.9" stroke="#b06f2c"/>' +
    '<path d="m36.4 21.8 3.4-2.4m-3.2 5.7 3.6 0m-3.7 3.3 3.5 2.6" stroke="#b06f2c" stroke-width="1.3"/>' +
    '<circle cx="10.8" cy="24.4" r="2.1" fill="#fff4d3" stroke="none"/><circle cx="10.6" cy="24.5" r="1.1" fill="#241c18" stroke="none"/>',
  // An old letter in rice paper. The strokes of ink still show in the folds.
  纸团:
    '<path d="m9.5 20.5 5.6-7.8 8.7-2.5 8.8 2.7 6.6 7.3-.9 9-5.4 7.2-9.3 1.7-9.2-3-5.3-6.7Z" fill="#fdf4dc"/>' +
    '<path d="m9.5 20.5 9.3 3.3 5-13.6M18.8 23.8l-4.4 11.3m4.4-11.3 11.6 1.9 8.8-5.5m-8.8 5.5-6.8 12.4m6.8-12.4 2.5 10.7" stroke="#b9a67d"/>' +
    '<path d="m24.6 14.8 5.6 1.3m-4.2 2.6 3 .8M13 27l1.5 3.6m18-1.6 1.7 3.4" stroke="#4b5a5c" stroke-width="1.9"/>',
  // A hollow wooden bean with a burnt slit, dry beans in it and a red cord.
  响豆:
    '<path d="M12.4 21.6C6.6 21.4 3 15.6 6.4 12.4c3.4-3.1 7.6 2.2 6.8 8.6M12.6 23.8C9 25.6 6.4 28.8 4.6 33.6M13.6 25c-2 3.8-3 7.4-3 12" stroke="#d8452b" stroke-width="2.6"/>' +
    '<path d="M12.6 25.2c-.4-7.6 6-12.4 12.6-11.6 3.4.4 5.6.5 8.8-.2 6.6-1.4 10.6 4 9.8 11-.8 7.8-7.2 12.6-15.8 12.6-8.8 0-14.9-4.4-15.4-11.8Z" fill="#cd8840"/>' +
    '<path d="M18.4 18.6c4.6-2 9.2-1.4 13.4-.8M16.8 22c7.4-2 15.2-.9 22.6-1.6" stroke="#a9652c"/>' +
    '<path d="M31.6 16.4c3.4-.9 6.2-.2 7.6 2.2" stroke="#f3c98a" stroke-width="2.2"/>' +
    '<path d="M18.6 27.4c6 3.8 13.6 3.8 20-.4" stroke="#3a2113" stroke-width="5.2"/>' +
    '<g fill="#f0d9a0" stroke="none"><circle cx="25.2" cy="29.7" r="2"/><circle cx="32.6" cy="29.4" r="2"/></g>' +
    '<circle cx="13" cy="23" r="2.7" fill="#b93420"/>',
  铜钱:
    '<circle cx="24" cy="24.5" r="15" fill="#d8a845"/><circle cx="24" cy="24.5" r="11.7" stroke="#a87a25"/>' +
    '<path d="M19.3 19.8h9.4v9.4h-9.4Z" fill="#fff6dd"/>' +
    '<path d="M24 14.6v2.8m0 14.2v2.8M14.1 24.5h2.6m14.6 0h2.6" stroke="#a87a25"/>' +
    '<path d="M12.6 19.5c1.2-3 3.1-5.2 5.8-6.7" stroke="#ffe9ac" stroke-width="2.2"/>',
  传球:
    yarn('#e8622d', '#a93f17', '#ffcb7d') +
    `<path d="M29 8.5c4.7.3 9 2.4 12 6.1m.6-4.9-.5 5-5-.6" stroke="${pine}" stroke-width="2.4"/>`,
  衔回:
    '<g transform="translate(5.5 -3.5) scale(.9)">' +
    yarn('#3d8f72', '#1d5242', '#f2e3a8') +
    `</g><path d="M39.5 33.5c-6 8.3-20.5 9.7-29 3.2m.2 5.2-.4-5.4 5.3-.7" stroke="${rust}" stroke-width="2.4"/>`,
  羽毛:
    '<path d="M6 42 30 7" stroke="#b98a45" stroke-width="3.2"/><path d="M30 7c5.5 1.5 7.5 5 6 10.5"/>' +
    '<path d="M36 17.5c7 5.5 7.5 14.5.5 22-6.5-5-8-14-.5-22Z" fill="#5fa79a"/>' +
    `<path d="M36.3 22c.6 5 .6 11 .2 19M36.5 29.5l3.7-2.5m-3.6 7.4 3.5-2.7m-3.7-3.5-3.3-2.2" stroke="${pine}"/>` +
    '<path d="M12.5 32.5 15 34m2.5-9 2.5 1.7" stroke="#7f5a26"/>'
}
export const toyArt = id =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" stroke="${ink}" stroke-width="1.7">${art[id]}</svg>`
