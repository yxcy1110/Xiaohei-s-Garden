// What became of each activity, one row per task, read once after every step.
// Something found on the way keeps its gift while its name turns into 进食 or
// 引金, and the game counts it as 探物, see leave() in life.mjs. So a row goes by
// q.task.gift and by q.wins, never by the name alone or by the words on screen.
export const done = '完成',
  swayed = '让路',
  failed = '失败'
const total = wins => Object.values(wins).reduce((a, b) => a + b, 0)
const place = d => [+d.x.toFixed(5), +d.z.toFixed(5)]

export class Outcomes {
  constructor(q) {
    this.rows = []
    this.repeats = 0
    this.task = q.task
    this.turn = q.turn
    // The one under way.
    this.row = null
  }
  open(q, d, at, id, gift) {
    const last = this.rows.at(-1),
      [x, z] = place(d)
    // Two different fruits are no repeat. Coming back to the same one is.
    if (last && (gift ?? id) === (last.gift ?? last.id)) this.repeats++
    this.row = gift == null ? { id, at, x, z } : { id, gift, at, x, z }
    this.rows.push(this.row)
    this.wins = { ...q.wins }
  }
  close(q, d, at, state, act) {
    const { row } = this,
      [x1, z1] = place(d)
    this.row = null
    return Object.assign(row, { end: at, x1, z1, act, state, note: q.message })
  }
  // Returns the row that ended in this step, if any.
  look(q, d, at) {
    const { task: old, turn, row, wins } = this,
      { task } = q
    this.task = task
    this.turn = q.turn
    if (task === old) {
      if (old || q.turn === turn) return null
      // Chosen and given up within one step, its task was never to be seen.
      this.open(q, d, at, q.last)
      return this.close(q, d, at, failed, q.last)
    }
    if (row) {
      const gained = total(q.wins) - total(wins),
        own = (q.wins[row.id] || 0) - (wins[row.id] || 0)
      // An errand may be dropped for a find or a ball, and for nothing else.
      const lured = !gained && (task?.gift ?? task?.ball) != null
      this.close(q, d, at, own === 1 && gained === 1 ? done : lured ? swayed : failed, old.id)
    }
    if (task) this.open(q, d, at, task.gift == null ? task.id : '探物', task.gift)
    return row
  }
}
