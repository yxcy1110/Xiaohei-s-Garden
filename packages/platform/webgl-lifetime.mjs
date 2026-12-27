import { EventDispatcher } from '#three/three.module.js'

// Three r180 creates fresh GL managers on restore, but the old managers'
// dispose callbacks stay on the surviving resources. Match only their hooks,
// including depth attachments and the shadow material cache. Calling dispose()
// on the assets themselves would also notify the editor and other renderers.
const hooks = new Set([
  'onGeometryDispose',
  'onInstancedMeshDispose',
  'onTextureDispose',
  'onRenderTargetDispose',
  'disposeEvent',
  'onMaterialDispose',
  'disposeTexture',
  'onUniformsGroupsDispose'
])
const dispatcher = EventDispatcher.prototype
const add = dispatcher.addEventListener
const attached = new WeakSet()
const confirmed = new WeakSet()

// A user hook can register its own onGeometryDispose during a draw. Only
// Three's self-removing handlers qualify. The offline bundle preserves the
// original r180 source. Check a function once, when first subscribed.
function glHook(fn) {
  if (confirmed.has(fn)) return true
  if (!hooks.has(fn?.name)) return false
  const source = Function.prototype.toString.call(fn)
  if (!source.includes("removeEventListener( 'dispose', " + fn.name + ' )')) return false
  confirmed.add(fn)
  return true
}

export function trackContext(renderer, repaint) {
  if (attached.has(renderer)) return
  attached.add(renderer)
  const canvas = renderer.domElement
  // The editor and pose viewer clear manually. Three resets the GL clear
  // alpha to one on restore, hiding the page's paper behind opaque black.
  const clear = () => renderer.setClearColor(0, 0)
  clear()
  canvas.addEventListener('webglcontextrestored', () => {
    clear()
    repaint?.()
  })
  // A strong registry would retain detached assets on older browsers.
  if (typeof WeakRef !== 'function' || typeof FinalizationRegistry !== 'function') return

  const refs = new Set(),
    listeners = new WeakMap(),
    retired = new FinalizationRegistry(ref => refs.delete(ref))

  function subscribe(type, fn) {
    add.call(this, type, fn)
    if (type !== 'dispose' || !glHook(fn)) return
    let group = listeners.get(this)
    if (!group) {
      const ref = new WeakRef(this)
      refs.add(ref)
      retired.register(this, ref, ref)
      listeners.set(this, (group = new WeakSet()))
    }
    group.add(fn)
  }

  // A renderer may call another renderer synchronously. Restore the enclosing
  // scope even if a user callback throws. No scene walks or per-frame arrays.
  for (const method of ['render', 'compile', 'setRenderTarget', 'initRenderTarget', 'initTexture']) {
    const run = renderer[method]
    renderer[method] = function () {
      const previous = dispatcher.addEventListener
      if (previous === subscribe) return run.apply(this, arguments)
      dispatcher.addEventListener = subscribe
      try {
        return run.apply(this, arguments)
      } finally {
        dispatcher.addEventListener = previous
      }
    }
  }

  function release() {
    for (const ref of refs) {
      retired.unregister(ref)
      const resource = ref.deref()
      if (!resource) continue
      const owned = listeners.get(resource)
      for (const fn of resource._listeners?.dispose?.slice() ?? []) {
        if (owned.has(fn)) resource.removeEventListener('dispose', fn)
      }
      listeners.delete(resource)
    }
    refs.clear()
  }

  // Even a resize during the outage can register a new render target.
  // Run before Three replaces its managers and any page redraws.
  canvas.addEventListener('webglcontextrestored', release, true)
}
