// Two looks into the garden and one at the browser, for the moments a run counts.
//
// On a handset the garden times its own callback and hands the figure to its
// quality. A pose goes out to a worker and comes back. Both are overheard on the
// very objects of this garden. No prototype and nothing of the browser's own is
// changed, and whenever a run waits or ends all of it is taken out again.
const slots = 64, // for poses under way, several times what the workers take
  tooLong = 3000 // the page hung or slept, which the run reports by itself

// Listens in front of one method. What others put around it before stays inside.
// What others put around it later is not ours to remove, so ours stays there and
// from then on only passes the call along.
function borrow(object, key, heard) {
  const inner = object?.[key]
  if (typeof inner !== 'function') return null
  const own = Object.hasOwn(object, key)
  let on = true
  function outer(...args) {
    if (on) heard(...args)
    return inner.apply(this, args)
  }
  try {
    object[key] = outer
  } catch {
    // A frozen object. The run goes without this figure.
    return null
  }
  return () => {
    on = false
    if (object[key] !== outer) return
    try {
      if (own) object[key] = inner
      else delete object[key]
    } catch {
      /* sealed in the meantime, ours is silent */
    }
  }
}

export function probe(host) {
  // Number and time of the poses sent last. An answer finds its own by number.
  const sent = new Float64Array(slots),
    sentAt = new Float64Array(slots)
  let graphics = null,
    pipe = null,
    undo = [],
    observer = null,
    live = false,
    from = 0,
    spent = NaN
  let trips = null,
    count = 0,
    left = 0,
    tasks = null

  function forget() {
    sent.fill(-1)
    spent = NaN
  }
  function sending() {
    if (!live) return
    // The garden numbers a pose first thing when it sends it.
    const next = pipe.index + 1,
      i = next & (slots - 1)
    sent[i] = next
    sentAt[i] = host.now()
  }
  // Runs after the garden's own handler. An answer that came too late to be of
  // use counts like any other.
  function received({ data }) {
    const index = data?.index,
      i = index & (slots - 1)
    if (!live || sent[i] !== index) return
    sent[i] = -1
    const took = host.now() - sentAt[i]
    if (took > tooLong || count === trips.length) left++
    else trips[count++] = took
  }
  function note(entries) {
    if (!live) return
    for (const { startTime, duration } of entries) {
      if (startTime < from) continue
      tasks[0]++
      tasks[1] = Math.max(tasks[1], duration)
    }
  }

  function hang(w) {
    graphics = w?.graphics
    pipe = w?.kit?.pipe
    forget()
    undo.push(borrow(graphics, 'frame', (gap, used) => (spent = used)))
    const sends = borrow(pipe, 'push', sending)
    if (!sends) return
    undo.push(sends)
    for (const job of Array.isArray(pipe.jobs) ? pipe.jobs : []) {
      const worker = job?.w
      if (typeof worker?.addEventListener !== 'function') continue
      worker.addEventListener('message', received)
      undo.push(() => worker.removeEventListener('message', received))
    }
  }
  function release() {
    for (const back of undo) back?.()
    undo = []
    graphics = pipe = null
  }

  return {
    // Everything a run may keep is set aside here.
    start(room) {
      trips = new Float32Array(room)
      count = left = 0
      tasks = null
    },
    // A moment ahead of the first figure, so the page is used to it by then.
    attach(w) {
      hang(w)
      observer = host.longTasks?.(note) ?? null
      if (observer) tasks ??= [0, 0]
    },
    open(stamp) {
      forget()
      from = stamp
      live = true
    },
    // The garden can be replaced while a run is on.
    follow(w) {
      if (w.graphics === graphics && w.kit?.pipe === pipe) return
      release()
      hang(w)
    },
    // What the garden needed for the picture it just drew, once. NaN if unknown.
    take() {
      const used = spent
      spent = NaN
      return used
    },
    detach() {
      observer?.flush()
      observer?.stop()
      observer = null
      live = false
      release()
    },
    result() {
      const out = { trips: trips.slice(0, count), left, tasks }
      trips = null
      return out
    }
  }
}
