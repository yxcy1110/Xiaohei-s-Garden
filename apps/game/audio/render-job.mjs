// Draws the waves in its own thread, hands them over and is dismissed. What is
// waited for is drawn without a break. Everything else takes turns with rests
// of the same length, so the thread leaves room for the kitten's poses on a
// small processor. While nobody listens it does nothing.
import { renderSound } from './catalog.mjs'
import { Queue } from './queue.mjs'

const queue = new Queue(),
  // Shorter turns would mostly wait for timers.
  turn = 8
let quiet = false
// The thread exists because somebody listens. A first message would have to
// wait until the busy page has a moment to pass it on. Loaded with nobody to
// hand the waves to, it only gets ready.
let timer = self.postMessage ? setTimeout(work) : 0

function draw() {
  const [id, variant] = queue.next(),
    wave = renderSound(id, variant)
  self.postMessage({ id, variant, wave }, [wave.buffer])
}
function work() {
  while (queue.soon) draw()
  const start = performance.now()
  let spent = 0
  while (queue.list.length && spent < turn) {
    draw()
    spent = performance.now() - start
  }
  if (queue.list.length) timer = setTimeout(work, spent)
  else self.postMessage({ done: true })
}

self.onmessage = ({ data }) => {
  if (data.want) queue.want(data.want)
  if ('quiet' in data) quiet = data.quiet
  clearTimeout(timer)
  if (!quiet && queue.list.length) work()
}
