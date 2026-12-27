import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'
import { model, blendPath } from '#tools/lib/model.mjs'
import { verify } from '#character/mesh/binding.mjs'
import { writeJson, report } from '#tools/lib/paths.mjs'
const { K, idx, rest, json } = model()
function topology(faces, n) {
  const adj = Array.from({ length: n }, () => new Set()),
    edges = new Map()
  for (const f of faces)
    for (let j = 0; j < f.length; j++) {
      const a = f[j],
        b = f[(j + 1) % f.length],
        e = Math.min(a, b) * n + Math.max(a, b)
      adj[a].add(b)
      adj[b].add(a)
      edges.set(e, (edges.get(e) || 0) + 1)
    }
  const visited = new Set([0])
  for (const a of visited) for (const b of adj[a]) visited.add(b)
  assert.equal(visited.size, n)
  const nonManifold = [...edges.values()].filter(i => i !== 2).length
  assert.equal(nonManifold, 0)
  return { faces: faces.length, connected: visited.size, nonManifold }
}

test('Blender 与中性 GLB 的 KittenBind、骨骼顺序和封闭拓扑一致', () => {
  const b = zstdDecompressSync(fs.readFileSync(blendPath))
  assert.ok(b.includes('KittenBind.json'))
  // Blender 5.2 文件中的 JSON 按行存于各 DATA 块。逐字段比对，不执行任何嵌入内容。
  let cursor = b.indexOf('"schema":"kitten.neutral.1"')
  const lines = ['{']
  while (cursor > 0 && cursor < b.length) {
    const end = b.indexOf(0, cursor)
    assert.ok(end >= cursor)
    const line = b.subarray(cursor, end).toString()
    lines.push(line)
    if (line === '}') break
    assert.equal(b.toString('ascii', end + 1, end + 5), 'DATA')
    cursor = end + 33
  }
  const doc = JSON.parse(lines.join(''))
  assert.deepEqual(Object.keys(doc).sort(), Object.keys(K).sort())
  for (const key of Object.keys(K)) assert.deepEqual(doc[key], K[key], key)
  assert.deepEqual(
    json.skins[0].joints.map(i => json.nodes[i].name),
    K.bones.map(b => b.name)
  )

  const data = {
    ...verify(K, rest),
    blendHeader: b.toString('ascii', 0, 17),
    sameBindFields: Object.keys(doc).length,
    schema: K.schema,
    bones: K.bones.length,
    nodes: K.nodes.length,
    tets: K.tets.length,
    negative: K.bindW.flat().filter(w => w < 0).length,
    contacts: Object.values(K.footContacts).flat().length,
    contactMaxHeight: Math.max(
      ...Object.values(K.footContacts)
        .flat()
        .map(i => K.nodes[i][1])
    ),
    controls: topology(K.quads, K.controls.length),
    display: topology(
      Array.from({ length: idx.length / 3 }, (_, i) => idx.subarray(3 * i, 3 * i + 3)),
      rest.length / 3
    )
  }

  assert.equal(data.controls.connected, 4395)
  assert.equal(data.display.connected, 17574)
  assert.ok(data.restError < 1e-5 && data.translationError < 1e-5)
  assert.ok(data.negative > 0)
  writeJson(report('physics', 'bind.json'), data)
})
test('点序、带符号权重和绑定版本错误会被拦截', () => {
  const changed = rest.slice()
  changed.set(rest.subarray(3, 6))
  assert.throws(() => verify(K, changed))
  assert.throws(() => verify({ ...K, bindW: K.bindW.map(row => row.map(Math.abs)) }, rest))
  assert.throws(() => verify({ ...K, schema: 'kitten.neutral.2' }, rest))
})
