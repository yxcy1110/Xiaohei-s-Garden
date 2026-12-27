// Sound for the garden. The page calls hear() once per drawn frame, after the
// simulation has moved. Everything here only reads the game. Without Web
// Audio, or before the first real touch of a key or pointer, it does nothing.
import { balance, linear } from './balance.mjs'
import { arrive, earFrom, touch } from './hearing.mjs'
import { Bank } from './bank.mjs'
import { Mixer, faint } from './mixer.mjs'
import { Surroundings, catAt } from './surroundings.mjs'
import { Witness } from './witness.mjs'
import { recall, remember, sliders } from './preferences.mjs'
import { RATE, dice } from './dsp.mjs'

// Calls that count as "the kitten said something". One at a time, with rest.
const calls = new Set(['应声', '好奇', '开饭', '离地', '受惊', '哈欠']),
  sudden = new Set(['受惊', '离地']),
  // These wait for a gap. A small friend may answer, but not talk over.
  polite = new Set(['嘿咻', '山雀', '麻雀', '画眉', '竹碰', '轻叹']),
  pause = 6.5
const gestures = ['pointerdown', 'pointerup', 'touchend', 'keydown']

function makeContext(direct) {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext
  if (!Context) return null
  // The waves are made at this rate, so nothing is resampled per voice.
  const preferred = { latencyHint: 'balanced', sampleRate: RATE }
  // On supported browsers the default device can be connected asynchronously.
  // No device list, capture access or choice of a particular speaker.
  if (
    !direct &&
    globalThis.isSecureContext &&
    navigator.userActivation?.isActive &&
    typeof Context.prototype.setSinkId === 'function' &&
    'sinkId' in Context.prototype &&
    document.featurePolicy?.allowsFeature?.('speaker-selection')
  ) {
    try {
      return new Context({ ...preferred, sinkId: { type: 'none' } })
    } catch {
      // Some versions support only string sink IDs.
    }
  }
  for (const options of [preferred, undefined])
    try {
      return new Context(options)
    } catch {
      // Some devices insist on their own rate.
    }
  return null
}

async function defaultOutput(ctx) {
  await ctx.setSinkId('')
  if (ctx.sinkId !== '') throw Error('No default output')
}

export function sound(w, keep = true) {
  const prefs = recall(keep),
    // Own dice: listening must never use up a random number of the game.
    chance = dice(90617),
    witness = new Witness(w.kit, chance),
    surroundings = new Surroundings(chance),
    ear = {},
    cat = {},
    way = { gain: 0, pan: 0, tone: 0 },
    next = new Map(),
    keys = new Array(32).fill(null),
    count = { played: 0, dropped: 0, last: '' },
    listeners = new Set()
  let ctx = null,
    direct = false,
    connecting = false,
    mixer = null,
    bank = null,
    live = false,
    focused = document.hasFocus(),
    timer = 0,
    slot = 0,
    spoke = -99,
    talking = -99,
    refused = false,
    asleep = false

  const wanted = () =>
    prefs.on &&
    prefs.master > 0 &&
    focused &&
    !document.hidden &&
    !w.paused &&
    !w.freeze &&
    !w.tape?.paused &&
    !w.tape?.seeking

  // ---- starting and resting ----------------------------------------------
  // Only ever inside a real gesture; a script alone opens no device.
  function wake(e) {
    if (e.isTrusted) begin()
  }
  function begin() {
    if (refused || !wanted() || navigator.userActivation?.isActive === false) return
    if (!ctx) {
      ctx = makeContext(direct)
      if (!ctx) {
        refused = true
        tell()
        return
      }
      mixer = new Mixer(ctx)
      mixer.volumes(prefs, 0.001)
      if (!bank) {
        bank = new Bank(ctx)
        bank.load()
      } else bank.ctx = ctx
      if (!direct && ctx.sinkId?.type === 'none') connect(ctx)
      tell()
    }
    settle()
    if (ctx && ctx.state !== 'running') resume()
  }
  async function connect(output) {
    // Both operations start inside the gesture. Queue the first steps on a
    // stopped audio clock so no transient plays into the silent destination.
    connecting = true
    try {
      await Promise.all([output.suspend(), defaultOutput(output)])
      connecting = false
      // A pause can arrive before the next draw, even on the first frame.
      if (live && wanted()) resume()
      else settle()
    } catch {
      // If policy or the device rejects routing, keep the samples and use
      // the original constructor while activated, or at the next gesture.
      clearTimeout(timer)
      output.close().catch(() => {})
      direct = true
      live = connecting = false
      ctx = mixer = null
      bank.rest(true)
      if (navigator.userActivation?.isActive) begin()
    }
  }
  const resume = () => {
    if (!connecting) ctx.resume().catch(() => {})
  }
  const canSchedule = () => live && (connecting || ctx.state === 'running')
  function settle() {
    if (!ctx || refused) return
    const now = wanted()
    if (now === live) return
    live = now
    clearTimeout(timer)
    bank.rest(!live)
    witness.skip()
    if (live) {
      mixer.shut(false)
      // The state may still read "running" while a suspend is on its way.
      if (asleep || ctx.state !== 'running') resume()
      asleep = false
    } else {
      mixer.shut(true)
      mixer.clear()
      // The device sleeps too once the fade has passed.
      timer = setTimeout(() => {
        asleep = true
        ctx.suspend().catch(() => {})
      }, 420)
    }
  }

  // ---- one sound -----------------------------------------------------------
  // way already tells how the place reaches the ear. Rests are only counted
  // for sounds that were really heard.
  function start(id, power, delay) {
    const row = balance[id],
      now = ctx.currentTime
    if (!row || now < (next.get(id) ?? -1)) return false
    const call = calls.has(id)
    if (call && now - spoke < (sudden.has(id) ? 1.6 : pause)) return false
    if (now + delay < talking && polite.has(id)) return false
    const loud = linear(row[1]) * Math.min(1, Math.max(0, power)) * way.gain
    if (loud < 0.0006) return false
    const buffer = bank.pick(id, chance)
    if (!buffer) return false
    const bend = row[0] === 'voice' ? 0.022 : 0.05
    if (
      !mixer.play(buffer, {
        group: row[0],
        gain: loud,
        pan: way.pan,
        tone: way.tone,
        rate: 1 + bend * (2 * chance() - 1),
        delay,
        rank: row[3]
      })
    ) {
      count.dropped++
      return false
    }
    next.set(id, now + row[2])
    if (call) {
      spoke = now
      talking = now + buffer.duration + 0.15
      mixer.makeRoom(buffer.duration * 0.7)
    }
    count.played++
    count.last = id
    for (const f of listeners) f(id, loud, way.pan, delay)
    return true
  }
  // Rig units, like everything in the simulation. The optional key makes a
  // repeated report of the same contact silent.
  function cue(id, x, y, z, power = 1, delay = 0, key) {
    if (!canSchedule()) return false
    // Same contact, same key.
    if (key !== undefined) {
      if (keys.includes(key)) return false
      keys[slot++ % keys.length] = key
    }
    touch(ear, x, y, z, way)
    // Small contacts far away are left to the eye.
    if (way.gain < 0.3 * (1 - 0.8 * ear.wide)) return false
    return start(id, power, delay)
  }
  function afar(id, x, y, z, power) {
    arrive(ear, x, y, z, 16, 40, way)
    way.gain *= 1 - 0.35 * ear.wide
    start(id, power, 0)
  }

  // ---- every drawn frame -----------------------------------------------------
  // A device that fails in the middle costs the sound, never the picture.
  function hear(delta) {
    if (!ctx || refused) return
    try {
      follow(delta)
    } catch (error) {
      refused = true
      live = false
      console.error('声音已停用', error)
      ctx.close().catch(() => {})
      tell()
    }
  }
  function follow(delta) {
    settle()
    if (!canSchedule()) {
      witness.skip()
      return
    }
    const { env, kit } = w
    earFrom(w.rig, ear)
    if (!witness.look(cue)) mixer.clear()
    if (surroundings.update(delta, ear, env, catAt(kit.g.o, cat), afar)) {
      for (const l of surroundings.levels) {
        const wave = bank.waves.get(l.id),
          gain = l.gain * linear(balance[l.id][1])
        if (wave) mixer.bed(l.id, wave[0], 'nature', gain, l.pan, l.tone)
        else if (gain >= faint) bank.want(l.id)
      }
      mixer.echo(surroundings.echo)
      touch(ear, kit.g.o.x, kit.st.y + 0.4, kit.g.o.z, way)
      const wave = bank.waves.get('呼噜'),
        purr = witness.content * way.gain * linear(balance.呼噜[1])
      if (wave) mixer.bed('呼噜', wave[0], 'voice', purr, way.pan, way.tone)
      else if (purr >= faint) bank.want('呼噜')
    }
    witness.comfort(delta)
  }

  // ---- choices ---------------------------------------------------------------
  const watchers = new Set()
  function tell() {
    for (const f of watchers) f()
  }
  function set(id, value) {
    if (id === 'on') prefs.on = !!value
    else if (sliders.includes(id)) prefs[id] = Math.min(100, Math.max(0, Math.round(+value) || 0))
    else return
    remember(prefs, keep)
    if (ctx && !refused) mixer.volumes(prefs)
    settle()
    // Turning the sound on is a gesture too.
    if (id === 'on') begin()
    tell()
  }

  for (const id of gestures) addEventListener(id, wake, { capture: true, passive: true })
  addEventListener('blur', () => {
    focused = false
    settle()
  })
  addEventListener('focus', () => {
    focused = true
    settle()
  })
  document.addEventListener('visibilitychange', settle)

  return {
    prefs,
    hear,
    cue,
    set,
    toggle: () => set('on', !prefs.on),
    change: f => watchers.add(f),
    // For checks: f(name, gain, pan, delay) after each sound that was started.
    listen: f => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    get supported() {
      return !refused && !!(globalThis.AudioContext ?? globalThis.webkitAudioContext)
    },
    get live() {
      return !connecting && live && ctx?.state === 'running'
    },
    get graph() {
      return ctx && { ctx, mixer, bank }
    },
    info: () => ({
      context: ctx?.state ?? 'none',
      live,
      ...count,
      busy: mixer?.busy ?? 0,
      beds: mixer ? [...mixer.loops].filter(([, l]) => l.sources.length).map(([id]) => id) : [],
      sounds: bank?.waves.size ?? 0,
      bytes: bank?.bytes ?? 0,
      source: bank?.source ?? ''
    })
  }
}
