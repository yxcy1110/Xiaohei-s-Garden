import { shoreStones } from '#game/world/landscape/shore.mjs'
import { quay } from '#game/world/water/quay.mjs'
import { yardPaving } from '#game/world/bridge/paving.mjs'
import { grounds, gravel } from '#game/world/landscape/soil.mjs'
import { lilies } from '#game/world/water/lilies.mjs'
import { waters } from '#game/world/water/water.mjs'
import { span } from '#game/world/bridge/span.mjs'
import { strata } from '#game/world/landscape/strata.mjs'
export function island(parent, u) {
  const terrain = grounds(parent, u, { batch: true })
  const shore = shoreStones(parent, u),
    pads = lilies(parent, u),
    mooring = quay(parent, u)
  gravel(parent)
  const basin = strata(parent, u),
    pond = waters(parent, u)
  const bridgeMesh = span(parent, u),
    patio = yardPaving(parent, u)
  return {
    pond,
    shore,
    mooring,
    pads,
    basin,
    patio,
    bridgeMesh,
    pick: [...terrain, ...patio.pick, pond.sheet, ...bridgeMesh.pick],
    rails: bridgeMesh.rails
  }
}
