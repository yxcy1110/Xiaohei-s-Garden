// The art is authored in drawing units. The kitten, step length, hands,
// foot strips, contacts, waves and camera input stay in mother-rig units.
// One rig unit corresponds to 16 cm. Only projection into the set uses K.
const preview = typeof location === 'object' && new URLSearchParams(location.search)
const trial = preview && preview.has('test') ? Number(preview.get('unit')) : 0
export const K = trial >= 1 && trial <= 4.6 ? trial : 3.24
export const stageDiscs = rows => rows.map(a => a.map(v => v / K))
export function stagePoint({ x, y, z, ...rest }) {
  const p = { x: x / K, z: z / K, ...rest }
  if (y != null) p.y = y / K
  return p
}
