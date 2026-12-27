import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'

// 严格深比较决定结果。仅在失败时借用原缓冲区定位，保留负零和 NaN 的位差。
export function equalArray(actual, expected, label) {
  if (isDeepStrictEqual(actual, expected)) return
  if (!ArrayBuffer.isView(actual) || actual.constructor !== expected?.constructor)
    assert.fail(`${label}，数组类型不同`)
  const [a, b] = [actual, expected].map(v => new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (i === a.length && i === b.length) assert.fail(`${label}，数组属性不同`)
  const at = Math.floor(i / actual.BYTES_PER_ELEMENT)
  assert.fail(`${label}，首个差异下标 ${at}，长度 ${actual.length} / ${expected.length}`)
}
