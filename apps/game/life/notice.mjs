import { fitSwat } from './paw-reach.mjs'
import { channel } from '#animation/motion.mjs'
import { rad, wrap } from '#core/math.mjs'
import { clamp, mix, smooth } from '#game/world/terrain/terrain.mjs'
import { gap, heading } from './targets.mjs'
import { DT } from '#core/time.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { roofAt } from '#game/world/courtyard/eaves.mjs'
import { free } from '#game/movement/actions.mjs'
import { traceOf } from './senses.mjs'
import { lips, neck, woolEnd } from './muzzle.mjs'
import { fitTap, tapClip } from './tap.mjs'

// The contact keys specify reach and chin height on level ground. Undo
// just the difference in elevation due to the support plane, in actor units.
// This is local forward kinematics, before the one soft-body pass.
export function fitContact(k, d, p) {
  const q = k.environment?.life?.q,
    a = q?.task
  // The one that the player may ask for as well, without a job.
  if (k.g && q && d.id === tapClip) return fitTap(k, q, d.t, p)
  if (!k.g || !a || d.id !== a.clip) return
  if (d.id === '拨球') return fitSwat(k, a, d.t, p)
  if (!a.spot) return
  const sip = d.id === '喝水',
    found = a.gift != null && a.meet && Object.hasOwn(lips, d.id)
  if (!sip && !found && d.id !== '叼起' && d.id !== '放球') return
  const g = k.g
  const h = Math.hypot(1, g.leanX, g.leanZ)
  const slope = g.leanX * Math.sin(d.a) + g.leanZ * Math.cos(d.a)
  const plane = ((a.release ?? a.spot.target).y - g.o.y) * h
  if (found) {
    // The paws stopped a little off, and a coin lies flat where a fruit stands
    // high. The neck takes the lips to the very point. Stretching lowers them.
    const { turn, reach } = neck(d.id, d, d.a, a.meet),
      { ahead, up } = lips[d.id]
    const by = plane + a.meet.up * h - up + 0.29 * reach - (ahead + reach) * slope
    const w = smooth(0, 9, d.t) * smooth(d.lib[d.id].end, d.lib[d.id].end - 10, d.t)
    const add = (key, v) => {
      p[key] = channel(key, p[key] + w * v)
    }
    add('head.turn', turn)
    add('head.reach', reach)
    add('action.chin', clamp(1.05 * by, -0.27, 0.225))
    return
  }
  const shift = sip ? plane + 0.115 * h - 0.255 - 1.3 * slope : plane + 0.339 * (h - 1) - 1.36 * slope
  const factor = smooth(0, 9, d.t) * smooth(d.lib[d.id].end, d.lib[d.id].end - 10, d.t)
  if (d.id === '叼起' && a.ball != null) {
    // A ball of the player's is not moved into place. The neck goes to it.
    const { turn, reach } = neck(d.id, d, d.a, woolEnd(a.spot.target, d))
    p['head.turn'] = channel('head.turn', p['head.turn'] + factor * turn)
    p['head.reach'] = channel('head.reach', p['head.reach'] + factor * reach)
  }
  // A steep bank pitches the entire cat forward. Counter-rotate at
  // the cranium and draw in at the neck so the muzzle keeps its reach.
  const tilt = sip ? factor * clamp((-slope - 0.08) * 42, 0, 10.5) : 0
  if (tilt) {
    p['head.nod'] = channel('head.nod', p['head.nod'] + tilt)
    p['head.reach'] = channel('head.reach', p['head.reach'] - 0.0145 * tilt)
  }
  p['action.chin'] = channel(
    'action.chin',
    p['action.chin'] - 0.0124 * tilt + factor * clamp(shift * (sip ? 1.016 : 1.06), -0.105, 0.225)
  )
}

// Where a noticed object is thought to be. A hard task keeps the head.
function regard(q, a) {
  const s = q.sense
  if (!q.auto || (a?.gift == null && s.focus == null)) return null
  const t = traceOf(q, a?.gift ?? s.focus)
  return t ? { t, x: t.x, y: t.y + t.lift + 0.16, z: t.z } : null
}
// Ears turn to a find before the head does, and still do with the chin in the
// bowl. A fright folds them back. Fades by itself when there is nothing left.
function pricked(f, d, q, a, look) {
  const theta = look ? wrap(heading(d, look) - d.a) : 0
  const w = look && !d.held ? (q.seconds < look.t.look || a?.gift != null ? 1 : 0.4) : 0
  f.ear = mix(f.ear ?? 0, w * clamp(theta * 0.62, -1, 1), 0.13)
  f.cant = mix(f.cant ?? 0, a?.tilt && ['张望', '回看', '找一找'].includes(a.stage) ? a.tilt : 0, 0.034)
  const scare = a?.fled ? smooth(0.02, 0.1, a.age) * smooth(1.5, 0.35, a.age) * (a.flinch ?? 1) : 0
  f.fear = mix(f.fear ?? 0, scare, 0.16)
}

// A single target for the eyes, ears and head, including ball bounces.
export function notice(d, q, env) {
  const { rain, snow } = env.air
  const outside = (rain || snow) && roofAt(d.x * K, d.z * K) < (d.basis + 1.9) * K
  const tired = smooth(0.56, 0.19, q.needs.energy)
  d.mood.squint = (outside ? 9 * rain + 5 * snow : 0) + 14 * tired + 7 * smooth(0.59, 0.32, q.needs.joy)
  d.mood.curious = smooth(0.43, 0.76, q.needs.joy) * smooth(0.29, 0.79, q.needs.play)
  const a = q.task,
    look = regard(q, a)
  if (!a && !look && !d.interest) return
  const f = (d.interest ??= { turn: 0, nod: 0, w: 0, hold: 0 })
  if (look || f.ear) pricked(f, d, q, a, look)
  if (look && !q.toy) return gazeAt(d, q, f, look, a)
  const carrying = !!q.toy?.carried
  const target = carrying
    ? a?.home
    : q.toy || (a?.id === '玩伴' ? env.buddy : a?.id === '追蝶' ? env.butterflies[a.index] : a?.spot?.target)
  const theta = target ? wrap(heading(d, target) - d.a) : 0
  const w = a && target && free(d.id) && !d.held ? smooth(1.91, 0.72, Math.abs(theta)) : 0
  if (w) {
    const pitch = Math.atan2(target.y - d.basis - 1.54, Math.max(0.76, gap(d, target) - 0.45))
    f.turn = mix(f.turn, clamp((theta / rad) * 0.67, -23, 23), 0.091)
    f.nod = mix(f.nod, clamp((pitch / rad) * 0.32, -13, 9), 0.083)
    // Look first, then turn the head. A short-lived intent lets the gaze
    // controller take over cleanly when a toy disappears or a player acts.
    if (w > 0.18 && d.mood.auto && d.mood.name === '自然') {
      const playing = q.toy || a.id === '追蝶'
      d.mood.intend({
        kind: a.id,
        x: target.x,
        y: target.y,
        z: target.z,
        hold: 1.9 * DT,
        size: playing ? 4.7 : -2.4,
        lids: a.id === '喝水' ? 4 : 0
      })
    }
  }
  f.w = mix(f.w, w, w ? 0.105 : 0.159)
  f.hold = mix(f.hold, +carrying, 0.141)
  if (!a && f.w + f.hold + Math.abs(f.ear ?? 0) + Math.abs(f.cant ?? 0) + (f.fear ?? 0) < 0.0001)
    d.interest = null
}
const settled = new Set(['坐姿', '趴下'])
// Eyes first, the head a moment later and slower than after a ball, so that a
// handful of things thrown at once does not shake it about.
function gazeAt(d, q, f, look, a) {
  const { t } = look,
    theta = wrap(heading(d, look) - d.a),
    keen = a?.gift != null || q.seconds < t.look,
    able = (free(d.id) || settled.has(d.id)) && !d.held && !(a?.fled && a.stage === '躲开')
  const w = able && keen ? smooth(2.3, 0.9, Math.abs(theta)) * smooth(0.06, 0.24, q.seconds - t.since) : 0
  if (w) {
    const pitch = Math.atan2(look.y - d.basis - 1.54, Math.max(0.76, gap(d, look) - 0.45))
    f.turn = mix(f.turn, clamp((theta / rad) * 0.67, -24, 24), 0.041)
    f.nod = mix(f.nod, clamp((pitch / rad) * 0.32, -13, 9), 0.041)
  }
  if (able && keen && Math.abs(theta) < 1.7 && d.mood.auto && d.mood.name === '自然')
    d.mood.intend({
      kind: t.kind,
      x: look.x,
      y: look.y,
      z: look.z,
      hold: 1.9 * DT,
      // Small pupils in a fright, wide ones at a treat or a toy.
      size: a?.fled && a.age < 1.4 ? -15 : 5.2
    })
  f.w = mix(f.w, w, w ? 0.047 : 0.04)
  f.hold = mix(f.hold, 0, 0.141)
}
export function expressInterest(d, p) {
  const f = d.interest,
    m = d.mood
  if (!f) return
  const use = (key, n, w) => {
    p[key] = channel(key, mix(p[key], n, w))
  }
  use('head.turn', f.turn, f.w)
  use('head.nod', f.nod, 0.65 * f.w)
  use('earL.stand', 12, 0.45 * f.w)
  use('earR.stand', 12, 0.45 * f.w)
  if (f.ear || f.fear || f.cant) {
    const add = (key, v) => {
      p[key] = channel(key, p[key] + v)
    }
    for (const ear of ['earL', 'earR']) {
      add(ear + '.turn', 17 * f.ear)
      add(ear + '.fold', 24 * f.fear)
      add(ear + '.tilt', -20 * f.fear)
      add(ear + '.stand', -0.12 * f.fear)
    }
    add('head.cant', 14 * f.cant)
    add('head.nod', -9 * f.fear)
    add('head.reach', -0.04 * f.fear)
  }
  if (!m.auto || m.name !== '自然') return
  if (!Object.hasOwn(m.values, 'mouth.open')) use('mouth.open', 28, f.hold)
}
