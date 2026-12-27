// What came of it, in the order in which it happened: noticed, sniffed, bitten,
// batted, caught, brought back. Written once, on the step of the real contact.
// Two runs can be compared by this list without knowing the seed, and a panel or
// a test need not guess from poses. It is a result and never read by the kitten,
// and it is not an input either: a take must not record it.
const kept = 24
const tidy = v => Math.round(v * 1e3) / 1e3
export const deeds = [
  '察觉',
  '受惊',
  '闻到跟前',
  '咬一口',
  '吃完',
  '碰一碰',
  '拨开',
  '铜钱入场',
  '铜钱归位',
  '铜钱落回',
  '接球',
  '衔起',
  '放下',
  '拍回'
]
export function deed(q, act, { id, kind, x, z }) {
  q.deedNo = (q.deedNo ?? 0) + 1
  q.deeds.push({ n: q.deedNo, act, id, kind, x: tidy(x), z: tidy(z), at: tidy(q.seconds) })
  if (q.deeds.length > kept) q.deeds.shift()
}
