import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { artifacts, mkdir } from './paths.mjs'

// One new, private directory per invocation. A successful or failed run
// never empties an existing build, a shared cache, or a user-chosen path.
export async function temporary(label, use) {
  assert.match(label, /^[a-z]+$/)
  const parent = fs.realpathSync.native(mkdir(artifacts))
  assert.equal(parent, artifacts, '临时目录不能经过链接')
  const folder = fs.mkdtempSync(path.join(parent, '.' + label + '-'))
  const identity = fs.statSync(folder, { bigint: true })
  try {
    return await use(folder)
  } finally {
    // Check again after child processes have released their handles.
    const actual = fs.lstatSync(folder, { bigint: true })
    assert.ok(
      actual.isDirectory() &&
        !actual.isSymbolicLink() &&
        actual.dev === identity.dev &&
        actual.ino === identity.ino
    )
    assert.equal(fs.realpathSync.native(folder), folder)
    assert.equal(path.dirname(folder), parent)
    assert.match(path.basename(folder), /^\.[a-z]+-[a-zA-Z0-9]{6}$/)
    fs.rmSync(folder, { recursive: true, maxRetries: 4, retryDelay: 200 })
  }
}
