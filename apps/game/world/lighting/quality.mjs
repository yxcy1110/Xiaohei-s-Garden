import { mobile } from '#game/mobile.mjs'
import { Relief } from '#game/world/systems/pace.mjs'
// Visual budgets do not enter fixed-step simulation, input, or replay.
export const profiles = {
  轻量: { quality: 75, distance: 65, lighting: 45, particles: 40, reflections: 0, shade: true },
  均衡: { quality: 90, distance: 85, lighting: 75, particles: 75, reflections: 65, shade: true },
  精细: { quality: 100, distance: 100, lighting: 100, particles: 100, reflections: 100, shade: true },
  特写: { quality: 120, distance: 125, lighting: 100, particles: 100, reflections: 100, shade: true }
}
// What a phone or tablet opens with. The four above stay on offer there. Below
// 87 the picture goes without extra samples per pixel. A fainter likeness in the
// pond would cost just as many triangles, so it keeps its strength. Light below
// 55 halves the shadow map, and its weave then shows on the head of the kitten.
export const handsetProfile = {
  quality: 85,
  distance: 70,
  lighting: 60,
  particles: 60,
  reflections: 65,
  shade: true
}
export const presets = (handset = mobile) => (handset ? { 手持: handsetProfile, ...profiles } : profiles)
export const ranges = {
  quality: ['分辨率', 50, 125],
  distance: ['植被视距', 65, 135],
  lighting: ['光影细节', 30, 100],
  particles: ['雨雪密度', 25, 100],
  reflections: ['水面倒影', 0, 100]
}

export function validatedGraphics(input, defaults = profiles.精细) {
  const out = { ...defaults }
  if (!input || typeof input !== 'object') return out
  for (const [key, [, min, max]] of Object.entries(ranges)) {
    if (Number.isFinite(input[key])) out[key] = Math.round(Math.min(max, Math.max(min, input[key])))
  }
  if (typeof input.shade === 'boolean') out.shade = input.shade
  return out
}
export const profileName = (values, all = presets()) =>
  Object.keys(all).find(id => Object.keys(values).every(k => values[k] === all[id][k])) || '自定义'
export const shadowSize = v => (v < 55 ? 1024 : v < 90 ? 1536 : 2048)

// Keep Three's shadow-capable programs. receiveShadow is a uniform in both
// the standard materials and our getShadowMask() shaders, so turning it off
// skips the lookups without compiling a second set. Only objects which used
// to receive shadows should get them back. The gift pool can grow at play.
function shadowReceivers(scene) {
  const muted = new WeakSet()
  const added = e => e.child.traverse(mute)
  const removed = e => e.child.traverse(restore)
  function mute(object) {
    if (object.receiveShadow) {
      muted.add(object)
      object.receiveShadow = false
    }
    if (object.isGroup || object.isScene) {
      object.addEventListener('childadded', added)
      object.addEventListener('childremoved', removed)
    }
  }
  function restore(object) {
    if (muted.delete(object)) object.receiveShadow = true
    if (object.isGroup || object.isScene) {
      object.removeEventListener('childadded', added)
      object.removeEventListener('childremoved', removed)
    }
  }
  return on => scene.traverse(on ? restore : mute)
}

// A handset has a drawer of its own. What was once picked for a computer, or
// before there was a budget for phones, is neither used nor overwritten there.
const storageKey = 'kitten.graphics.05',
  handsetKey = 'kitten.graphics.handset.06',
  depthKey = 'kitten.depthOfField.06'
export function graphics(w, persistent, handset = mobile) {
  const key = handset ? handsetKey : storageKey
  let values = { ...(handset ? handsetProfile : profiles.精细) },
    // A phone that struggles may lower its own default, never a player's choice.
    chosen = false,
    every = false
  const { renderer, scene, sun } = w
  const target = w.params.u.renderBudget.value,
    receive = shadowReceivers(scene),
    relief = handset ? new Relief(scale) : null
  const loose = () => !!relief && !chosen,
    share = () => (loose() ? relief.share : 1)
  function scale() {
    const quality = (values.quality / 100) * share()
    if (w.quality === quality) return
    w.quality = quality
    w.resize(quality)
  }
  function save() {
    if (!persistent) return
    try {
      localStorage.setItem(key, JSON.stringify(handset ? { ...(chosen && values), every } : values))
    } catch {
      /* file: storage may be disabled */
    }
  }
  function set(next) {
    const v = (values = validatedGraphics(next, values))
    target.set(v.distance / 100, v.lighting / 100, v.particles / 100, v.reflections / 100)
    scale()
    const shadow = sun.shadow
    const size = Math.min(renderer.capabilities.maxTextureSize, shadowSize(v.lighting))
    if (size !== shadow.mapSize.x) {
      shadow.mapSize.set(size, size)
      shadow.map?.dispose()
      shadow.map = null
      shadow.needsUpdate = true
    }
    // Leave enabled (part of the program key) alone. With neither automatic
    // nor requested updates Three skips the entire shadow pass.
    const pass = renderer.shadowMap
    if (pass.autoUpdate !== v.shade) {
      pass.autoUpdate = v.shade
      pass.needsUpdate = false
      receive(v.shade)
    }
  }
  function apply(next, remember = true) {
    chosen = true
    set(next)
    if (remember) save()
  }
  // Back to what a handset opens with, free to give way once more. No picture is
  // written down, so the next visit opens like the first. The same numbers sent
  // through apply() stay put.
  function adapt() {
    if (!relief) return
    chosen = false
    relief.reset()
    set(handsetProfile)
    save()
  }
  // The lens is independent of the graphics preset. Switching it must not
  // persist temporary graphics changes or reallocate the shadow map.
  w.depthOfField = false
  if (persistent && !handset) {
    try {
      w.depthOfField = localStorage.getItem(depthKey) === 'true'
    } catch {
      /* keep the full scene in focus */
    }
  }
  function setDepthOfField(on) {
    if (handset) return false
    w.depthOfField = !!on
    if (persistent) {
      try {
        localStorage.setItem(depthKey, String(w.depthOfField))
      } catch {
        return false
      }
    }
    return true
  }
  if (persistent || handset) {
    let prefs = null
    try {
      if (persistent) prefs = JSON.parse(localStorage.getItem(key))
    } catch {
      /* keep defaults */
    }
    if (handset) {
      every = prefs?.every === true
      chosen = !!prefs && Object.keys(ranges).some(k => Number.isFinite(prefs[k]))
    }
    set(prefs)
  }
  return {
    apply,
    adapt,
    setDepthOfField,
    handset,
    get values() {
      return { ...values }
    },
    // Whether the resolution may give way by itself, and the share of it left
    // after a slow phone has helped itself.
    get auto() {
      return loose()
    },
    get share() {
      return share()
    },
    // Every refresh of a fast screen instead of an even sixty. Handsets only.
    get every() {
      return every
    },
    set every(on) {
      every = !!on
      save()
    },
    // The loop reports each picture here. Only the default gives way.
    frame(gap, busy, aim) {
      if (loose()) relief.frame(gap, busy, aim)
    },
    rest: () => relief?.rest()
  }
}
