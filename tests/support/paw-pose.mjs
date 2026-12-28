import assert from 'node:assert/strict'
import { sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { footprint, paws } from '#character/rig/stance.mjs'
import { cranium, muzzleVertex } from '#game/character/landmarks.mjs'
import { K, idx, cross, out, r, rest } from '#tests/support/character.mjs'
import { sideProfile } from '#tests/support/profile.mjs'
import { loadClip } from '#tools/build/content.mjs'

const profile = sideProfile(r, idx)
export const rows = r.art.plant.ids.map(ids => r.art.plant.rowsFor(ids))
const pads = rows.map(ids => ids.filter(i => rest[3 * i + 1] < 0.022))
const mean = (ids, k) => ids.reduce((v, i) => v + out[3 * i + k], 0) / ids.length

// A rotating forepaw can balance on its wrist. Track the material of the
// pad separately from the changing contact patch on the floor.
export function action(id) {
  const clip = loadClip('game', id)
  return t => {
    const p = sample(clip, t)
    r.pose(p)
    subdivide(K, r.cPose, out)
    const tag = id + ' ' + t
    assert.equal(cross(out).length, 0, tag)
    const pose = {
      p,
      headY: mean(cranium, 1),
      headZ: mean(cranium, 2),
      noseY: out[3 * muzzleVertex + 1],
      muzzleZ: out[3 * muzzleVertex + 2],
      profile: profile(out)
    }
    for (const [i, key] of paws.entries()) {
      const patch = footprint(out, rows[i])
      if (p[key + '.stance'] === 100) {
        assert.ok(Math.abs(patch.y) < 0.005, tag + ' ' + key)
        assert.ok(
          Math.hypot(patch.x - p[key + '.groundX'], patch.z - p[key + '.groundZ']) < 0.001,
          tag + ' ' + key
        )
      }
      pose[key] = {
        x: mean(pads[i], 0),
        y: mean(pads[i], 1),
        z: mean(pads[i], 2),
        patch,
        lead: Math.max(...Array.from(rows[i], j => out[3 * j + 2])) - out[3 * muzzleVertex + 2]
      }
    }
    return pose
  }
}
