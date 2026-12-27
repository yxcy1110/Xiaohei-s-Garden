// Paper, dark pine and a little vermilion. The page of the game is assembled
// from one stylesheet that belongs to the whole team, so the few rules of the
// drag travel with it and are added when the cards are bound.
//
// One voice at a time. While something is in the hand the slip above the
// basket is silent and the note beside the ring speaks. Otherwise the slip
// does, and the note stays away. The basket steps back during a drag, since
// the ground behind it is what one is aiming at.
export const offerCss = `
[data-offer]{touch-action:none;-webkit-touch-callout:none;-webkit-user-drag:none}
[data-offer-state=held]{opacity:.62}
.offerLayer{position:fixed;inset:0;z-index:900;pointer-events:none;overflow:hidden;contain:strict}
.offerGhost,.offerNote{position:absolute;left:0;top:0;will-change:transform;opacity:0;transition:opacity .12s}
.offerGhost.on,.offerNote.on{opacity:1}
.offerGhost{width:62px;height:62px;margin:-31px 0 0 -31px;display:grid;place-items:center;border-radius:50%;background:#fffdf2;border:2px solid #fff;box-shadow:0 3px 0 #4d4b2719,0 9px 20px #442f1733}
.offerGhost svg{width:46px;height:46px;overflow:visible}
.offerNote{display:flex;align-items:center;gap:8px;white-space:nowrap;padding:5px 12px 5px 9px;border-radius:18px;background:#fffdf2f2;border:1.5px solid #fff;box-shadow:0 3px 0 #4d4b2719,0 6px 16px #442f1729;color:#22463e;font:650 13px/1.5 'Microsoft YaHei UI','Microsoft YaHei',system-ui,sans-serif;letter-spacing:.02em}
.offerNote i{width:9px;height:9px;border-radius:50%;background:#1f7461;box-shadow:0 0 0 3px #1f746126}
.offerNote[data-tone=water] i{background:#2f86a0;box-shadow:0 0 0 3px #2f86a026}
.offerNote[data-tone=bad]{color:#8d3d1c}
.offerNote[data-tone=bad] i{background:#d9672e;box-shadow:0 0 0 3px #d9672e2b}
#guide{transition:opacity .12s}
body[data-offering=held] #guide{opacity:0}
#guide.aside{opacity:.14}
body[data-offering=held] #hud :is(#nametag,.tools,.tray){opacity:.5}
body[data-offering=held],body[data-offering=held] #stage canvas{cursor:grabbing}
body[data-offering=armed] #stage canvas{cursor:crosshair}
@media (prefers-reduced-motion:reduce){.offerGhost,.offerNote,#guide{transition:none}}
@media (pointer:coarse){.offerNote{font-size:14px;padding:7px 14px 7px 10px}}
`
