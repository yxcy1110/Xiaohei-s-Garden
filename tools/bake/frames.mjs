import { shots } from '#studio/reference/chapters.mjs'
export const bookmarked = ['乙-白底扑跃96帧', '丙-落座与星星眼', '甲-完整动作', '乙-完整动作', '丙-完整动作']
export function markers(id, m) {
  const steps = new Set([m.end])
  const nth = m.end > 200 ? 15 : 12
  for (let f = nth; f < m.end; f += nth) steps.add(f)
  if (id.endsWith('完整动作')) for (const [n] of shots['参考' + id[0] + '.mp4']) steps.add(n)
  const fav = {
    '乙-白底扑跃96帧': [25, 29, 31, 34, 41, 43, 48, 51, 55, 56, 58, 64, 68, 82],
    '丙-落座与星星眼': [4, 12, 18, 20, 22, 28, 65, 68],
    '丙-完整动作': [930, 940, 948, 954, 956, 958, 964, 1004],
    '乙-完整动作': [410, 415, 422, 431, 445, 450, 459, 468],
    '甲-完整动作': [146, 211, 228, 329, 365, 560]
  }
  for (const f of fav[id] || []) steps.add(f)
  return [...steps].filter(n => n > 0 && n <= m.end).sort((a, b) => a - b)
}
