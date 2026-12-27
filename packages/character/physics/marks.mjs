// Zero is unused. Return the last stamp before a block of consecutive
// increments. A JS number can outgrow its typed marks long before it loses
// integer precision. Clear stale marks before reusing any stamp.
export function reserveMarks(marks, last, count = 1) {
  const max = marks instanceof Int32Array ? 0x7fffffff : 0xffffffff
  if (Number.isInteger(last) && last >= 0 && last <= max - count) return last
  marks.fill(0)
  return 0
}
