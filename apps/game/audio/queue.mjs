// The order of drawing, the same in the thread and on the page. Steps and
// landings answer the very first key, so they lead. A sound that is asked for
// goes right behind them, ahead of all that nobody has missed yet.
import { opening, sounds } from './catalog.mjs'

export class Queue {
  constructor() {
    this.list = [...sounds].flatMap(([id, [n]]) => Array.from({ length: n }, (_, take) => [id, take]))
    // How many of the next takes are waited for.
    this.soon = this.list.filter(([id]) => opening.has(id)).length
  }
  next() {
    if (this.soon) this.soon--
    return this.list.shift()
  }
  want(id) {
    const later = this.list.splice(this.soon),
      mine = later.filter(take => take[0] === id)
    this.list.push(...mine, ...later.filter(take => take[0] !== id))
    this.soon += mine.length
  }
}
