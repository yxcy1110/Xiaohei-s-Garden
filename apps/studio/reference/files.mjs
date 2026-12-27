// Existing motion JSON and shot tables keep their original reference identifiers.
const sources = [
  ['参考甲.mp4', 'reference-a.mp4'],
  ['参考乙.mp4', 'reference-b.mp4'],
  ['参考丙.mp4', 'reference-c.mp4'],
  ['参考乙 · 可灵第一版白底 4 秒.mp4', 'reference-b-white-4s.mp4']
]
const ids = new Map(sources.map(([id, file]) => [file, id]))
const names = new Map(sources)

export const referenceId = file => ids.get(file) ?? file
export const referenceFile = id => names.get(id) ?? id
