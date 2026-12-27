import { motionFile } from './motions.mjs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { createHash } from 'node:crypto'

// All CLI and test entry points also work when called from outside the repository.
export const root = fileURLToPath(new URL('../../', import.meta.url))
export const resolve = (...names) => path.resolve(root, ...names)
export const relative = file => path.relative(root, file).split(path.sep).join('/')
export const inside = (base, file) => {
  const rel = path.relative(base, file)
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}
export const output = resolve(process.env.KITTEN_DIST || 'dist')
// Both paths are relative to this checkout, even when a CLI starts elsewhere.
// Reading these settings never creates a directory or requires a reference pack.
const local = resolve('..', 'kitten-local')
export const defaultArtifacts = path.join(local, 'artifacts')
export const artifacts = resolve(process.env.KITTEN_ARTIFACTS || defaultArtifacts)
export const references = resolve(process.env.KITTEN_REFERENCES || path.join(local, 'references'))
export const report = (...parts) => path.join(artifacts, ...parts)
export const englishGame = 'garden-en.html'
export const files = {
  home: 'index.html',
  game: 'garden-zh.html',
  studio: 'studio.html',
  stand: 'physics.html',
  englishGame
}
// The showcase and the manuals are written along with the home target.
export const shelf = 'gallery.html'
export const model = resolve('assets/kitten/kitten-neutral.glb')
export const blend = resolve('assets/kitten/kitten-neutral.blend')
export const page = (name, folder = output) => path.join(folder, name === 'shelf' ? shelf : files[name])
export const asset = (...parts) => resolve('assets', ...parts)
export const motion = (app, id) => asset('motions', app, motionFile(app, id))
export const reference = (...parts) => path.resolve(references, ...parts)
export const isMain = url => !!process.argv[1] && pathToFileURL(process.argv[1]).href === url
export const read = f => fs.readFileSync(resolve(f), 'utf8').replace(/^\uFEFF/, '')
export const json = f => JSON.parse(read(f))
export const sha256 = data => createHash('sha256').update(data).digest('hex')
export const fileHash = file => sha256(fs.readFileSync(resolve(file)))
export function write(f, data) {
  const file = resolve(f)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, data)
  return file
}
export const writeJson = (f, v) => write(f, JSON.stringify(v, null, 2) + '\n')
export const mkdir = (...parts) => {
  const folder = resolve(...parts)
  fs.mkdirSync(folder, { recursive: true })
  return folder
}
