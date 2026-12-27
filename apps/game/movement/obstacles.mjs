// Ordered broad phase. Both the solver and path planner see exactly the
// same immutable obstacle order as they would in an exhaustive pass.
const indices = new WeakMap(),
  none = Object.freeze([])
const step = 3.42
const key = (i, j) => i * 1024 + j
function index(list) {
  const bins = new Map()
  for (const entry of list) {
    const [x, z, r] = entry,
      m = r + 1.42
    for (let i = Math.floor((x - m) / step); i <= Math.floor((x + m) / step); i++) {
      for (let j = Math.floor((z - m) / step); j <= Math.floor((z + m) / step); j++) {
        const id = key(i, j)
        let bin = bins.get(id)
        if (!bin) {
          bin = []
          bins.set(id, bin)
        }
        bin.push(entry)
      }
    }
  }
  const data = { bins, length: list.length }
  indices.set(list, data)
  return data
}
export function nearby(list, x, z) {
  if (list.length < 21) return list
  const old = indices.get(list)
  const { bins } = old?.length === list.length ? old : index(list)
  return bins.get(key(Math.floor(x / step), Math.floor(z / step))) || none
}
