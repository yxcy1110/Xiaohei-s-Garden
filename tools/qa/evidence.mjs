// Receipts are local, one per generated file. Tests never walk a user's
// gallery or infer ownership from an extension or folder name alone.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { artifacts, defaultArtifacts, inside, isMain, sha256 } from '#tools/lib/paths.mjs'

export const lifetime = 7 * 86400000
export const mediaTypes =
  'png apng jpg jpeg jfif gif webp avif bmp tif tiff heif heic mp4 m4v webm mov mkv avi wmv mpg mpeg ogv flv'.split(
    ' '
  )
const extensions = new Set(mediaTypes)
export function mediaFile(name) {
  return extensions.has(path.posix.extname(name).slice(1).toLowerCase())
}
const allowed = /^(screens|browser|render|reel|captures)\//u
const owned = /^([a-f0-9]{64})\.json$/

function plain(file, directory) {
  try {
    const s = fs.lstatSync(file)
    if (s.isSymbolicLink() || (directory ? !s.isDirectory() : !s.isFile() || s.nlink !== 1)) return
    if (fs.realpathSync.native(file) === file) return s
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
  }
}
function fingerprint(file) {
  const digest = createHash('sha256')
  const buf = Buffer.allocUnsafe(1024 * 256)
  const fd = fs.openSync(file, 'r')
  try {
    let n
    while ((n = fs.readSync(fd, buf)) > 0) digest.update(buf.subarray(0, n))
  } finally {
    fs.closeSync(fd)
  }
  return digest.digest('hex')
}

export function evidenceStore(base = artifacts) {
  const receipts = path.join(base, '.evidence')
  // Never automatically prune a user-selected output root. Unit tests can
  // supply an isolated temporary subdirectory under the current output root.
  const safe = () =>
    (artifacts === defaultArtifacts || base !== artifacts) &&
    inside(artifacts, base) &&
    plain(artifacts, true) &&
    plain(base, true)
  const normalized = file => path.relative(base, file).split(path.sep).join('/')
  const valid = name =>
    typeof name === 'string' &&
    allowed.test(name) &&
    mediaFile(name) &&
    !/[\\:\x00-\x1f]/u.test(name) &&
    normalized(path.resolve(base, name)) === name &&
    inside(base, path.resolve(base, name))

  function register(file) {
    file = path.resolve(file)
    const name = normalized(file)
    if (!safe() || !valid(name)) return false
    const stat = plain(file, false)
    if (!stat) return false
    if (!fs.existsSync(receipts)) fs.mkdirSync(receipts, { recursive: true })
    if (!plain(receipts, true)) return false
    const output = path.join(receipts, sha256(name) + '.json')
    if (fs.existsSync(output) && !plain(output, false)) return false
    const payload = { name, time: stat.mtimeMs, size: stat.size, digest: fingerprint(file) }
    fs.writeFileSync(output, JSON.stringify(payload))
    return true
  }

  function prune({ now = Date.now(), dryRun = false } = {}) {
    const result = { expired: 0, bytes: 0, preserved: 0 }
    if (!safe() || !plain(receipts, true)) return result
    for (const key of fs.readdirSync(receipts)) {
      const match = owned.exec(key)
      if (!match) continue
      const receipt = path.join(receipts, key)
      const marker = plain(receipt, false)
      if (!marker || marker.size > 8192) continue
      try {
        const entry = JSON.parse(fs.readFileSync(receipt, 'utf8'))
        const name = entry?.name
        if (
          !valid(name) ||
          sha256(name) !== match[1] ||
          !Number.isFinite(entry.time) ||
          now - entry.time < lifetime
        )
          continue
        const file = path.resolve(base, name)
        const stat = plain(file, false)
        if (
          stat &&
          stat.size === entry.size &&
          stat.mtimeMs === entry.time &&
          fingerprint(file) === entry.digest
        ) {
          if (!dryRun) fs.unlinkSync(file)
          result.expired++
          result.bytes += stat.size
        } else result.preserved++
        // A file edited after capture belongs to its editor. Release ownership.
        if (!dryRun) fs.unlinkSync(receipt)
      } catch (error) {
        if (!(error instanceof SyntaxError) && !['EBUSY', 'ENOENT', 'EPERM', 'EACCES'].includes(error.code))
          throw error
        result.preserved++
      }
    }
    return result
  }
  return { register, prune }
}

export const { register: registerEvidence, prune: pruneEvidence } = evidenceStore()
export async function screenshot(target, options) {
  const bytes = await target.screenshot(options)
  if (options?.path) registerEvidence(options.path)
  return bytes
}
if (isMain(import.meta.url)) console.log(pruneEvidence({ dryRun: process.argv.includes('--dry-run') }))
