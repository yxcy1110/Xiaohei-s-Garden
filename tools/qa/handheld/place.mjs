// Only create a new file inside the configured QA directory.
import fs from 'node:fs'
import path from 'node:path'
import { artifacts, inside, resolve } from '#tools/lib/paths.mjs'

export class Refused extends Error {}
export class Taken extends Refused {
  constructor(file) {
    super('已经有同名文件，换个名字 ' + path.basename(file))
  }
}
const refuse = why => {
  throw new Refused(why)
}

// Windows opens a device for these, whatever the ending or the folder.
const devices = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|(com|lpt)[0-9¹²³])$/i
export function checkName(name) {
  if (!name || name.length > 120) refuse('名字是空的或者太长')
  if (/[<>:"/\\|?*\p{C}]/u.test(name)) refuse('名字里有不能用的字符 ' + JSON.stringify(name))
  if (/^\s|[\s.]$/u.test(name)) refuse('名字不能以空格开头，也不能以空格或点结尾 ' + JSON.stringify(name))
  if (devices.test(name.split('.')[0].trimEnd())) refuse('这个名字是系统保留的 ' + name)
  return name
}

const present = file => {
  try {
    return fs.lstatSync(file)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}
// Each folder on the way has to be a real one. A junction counts as a link.
function solid(home, folder) {
  let parent = home
  while (!present(parent)) {
    const next = path.dirname(parent)
    if (next === parent) refuse('找不到输出目录')
    parent = next
  }
  if (fs.realpathSync.native(parent) !== parent) refuse('artifacts 路径经过链接，可能写到项目外')
  let at = home
  for (const part of ['', ...path.relative(home, folder).split(path.sep).filter(Boolean)]) {
    at = path.join(at, part)
    const s = present(at)
    if (!s) return
    if (s.isSymbolicLink() || !s.isDirectory()) refuse('途中有链接或同名文件 ' + path.basename(at))
    if (!inside(fs.realpathSync.native(home), fs.realpathSync.native(at))) refuse('实际位置在 artifacts 外')
  }
}

// A base is supplied only for a private test fixture.
export const outputRoot = base => (base ? path.join(base, 'artifacts') : artifacts)

export function place(request, { base } = {}) {
  if (typeof request !== 'string' || !request.trim() || request.includes('\0')) refuse('没有写输出位置')
  // \\server\share, \\?\ and \\.\ skip the checks Windows makes on a path.
  if (/^[\\/]{2}/.test(request)) refuse('不支持网络路径和设备路径')
  const home = outputRoot(base),
    file = path.resolve(base || resolve(), request)
  if (file === home || !inside(home, file)) refuse('只能写进 ' + home)
  for (const part of path.relative(home, file).split(path.sep)) checkName(part)
  if (path.extname(file).toLowerCase() !== '.html') refuse('输出要以 .html 结尾')
  solid(home, path.dirname(file))
  if (present(file)) throw new Taken(file)
  return file
}

// Exclusive creation, so even a file that appears in between survives.
export function create(file, parts, { base } = {}) {
  file = place(file, { base })
  const home = outputRoot(base)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  solid(home, path.dirname(file))
  let fd
  try {
    fd = fs.openSync(file, 'wx')
  } catch (error) {
    throw error.code === 'EEXIST' ? new Taken(file) : error
  }
  try {
    for (const part of parts) fs.writeFileSync(fd, part)
  } finally {
    fs.closeSync(fd)
  }
  return file
}

export function source(request) {
  const file = path.resolve(resolve(), request)
  const s = fs.statSync(file, { throwIfNoEntry: false })
  if (!s) refuse('找不到游戏页 ' + path.basename(file) + '，先运行 node tools/build.mjs game')
  if (!s.isFile() || path.extname(file).toLowerCase() !== '.html') refuse('游戏页要是一个 .html 文件')
  if (s.size > 160 * 1048576) refuse('文件太大，不像是单页的小院')
  return fs.readFileSync(file)
}
