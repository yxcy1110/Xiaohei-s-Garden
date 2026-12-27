// One folder per run. Each checkpoint is written once and never touched again,
// so whatever ends a run leaves every finished window readable.
import fs from 'node:fs'
import path from 'node:path'
import { report } from '#tools/lib/paths.mjs'

export const pageName = '长测报告.html'
const two = n => String(n).padStart(2, '0')
export function runId(name = '', d = new Date()) {
  const day = [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join('')
  const clock = [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join('')
  const label = name.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[.-]+|[.-]+$/g, '')
  return day + '-' + clock + (label ? '-' + label.slice(0, 40) : '')
}
// Messages of a file: page carry its full path, and with it a user name.
export const scrub = text =>
  String(text)
    .replace(/file:\/{2,3}[^\s"'<>)]*/gi, '〔本地页面〕')
    .replace(/(?:\\\\|\b[a-z]:[\\/])[^\n"'<>|]*/gi, '〔本地路径〕')

// Rows of numbers stay on one line. Line breaks inside a JSON text are always
// escaped, so this can only join the lines of the formatter itself.
export const compact = value =>
  JSON.stringify(value, null, 2).replace(
    /\[\n\s+([^[\]{}]*?)\n\s*\]/g,
    (_, row) => '[' + row.replace(/\n\s+/g, ' ') + ']'
  ) + '\n'
// A reader, or a power cut, finds the old file or the new one, never a half.
// On Windows a scanner or a viewer may hold the old one for a moment. That must
// not end a run of hours, so try again before giving up.
export function put(file, text, rename = fs.renameSync) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const part = file + '.part'
  fs.writeFileSync(part, text)
  for (let left = 8; ; left--) {
    try {
      return rename(part, file)
    } catch (error) {
      if (!left || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60)
    }
  }
}

export function createStore(id, folder = report('endurance', id)) {
  if (fs.existsSync(path.join(folder, 'run.json'))) throw Error('已有同名运行 ' + id)
  return {
    folder,
    run: run => put(path.join(folder, 'run.json'), compact(run)),
    window: w => put(path.join(folder, 'windows', String(w.n).padStart(4, '0') + '.json'), compact(w)),
    memory: m => put(path.join(folder, 'memory', two(m.n) + '.json'), compact(m)),
    page: html => put(path.join(folder, pageName), html)
  }
}

const alive = pid => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}
export function load(folder) {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
  const all = leaf => {
    const base = path.join(folder, leaf)
    if (!fs.existsSync(base)) return []
    return fs
      .readdirSync(base)
      .filter(f => /^\d+\.json$/.test(f))
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
      .map(f => read(path.join(base, f)))
  }
  const run = read(path.join(folder, 'run.json'))
  // Killed outright, it could not say so itself. run.json stays as it was found.
  if (run.state === 'running' && !alive(run.pid)) {
    run.state = 'interrupted'
    run.reason = '测试程序没有收尾就结束了，可能是关窗、断电或被强行结束'
  }
  return { run, windows: all('windows'), memory: all('memory') }
}
