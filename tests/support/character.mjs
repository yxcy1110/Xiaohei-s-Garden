// Node 端动作、性能和接触检查共用同一个母模。浏览器代码不读磁盘。
import { model } from '#tools/lib/model.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { signedVolume, intersections } from '#character/mesh/measure.mjs'
export const { K, inverses, rest, idx } = model(),
  r = new Rig(K, inverses),
  out = rest.slice()
export const V = signedVolume(rest, idx),
  cross = intersections(rest, idx)
