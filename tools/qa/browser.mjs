import { climates } from './climate.mjs'
import { screenshot } from '#tools/qa/evidence.mjs'
import { chromium } from 'playwright'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { page as entry, report, mkdir } from '#tools/lib/paths.mjs'

// Standalone debugging commands capture all views. Whole suites retain
// a compact set of review shots, plus any failures.
export const capture = (name, mode = process.env.KITTEN_CAPTURE) =>
  mode !== 'minimal' ||
  /failure|失败/i.test(name) ||
  climates.some(row => row.name === name) ||
  ['入口 · 1440', '三视图施力.jpg', '调整下蹲三视图'].includes(name)

export function launch() {
  return chromium.launch({
    channel: process.env.BROWSER || 'chrome',
    headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--no-first-run']
  })
}
export function monitor(p, { log = false, errors = [], remote = [] } = {}) {
  p.on('pageerror', error => {
    errors.push(error.message)
    console.error(error.message.slice(0, 290), error.stack?.slice(0, 240))
  })
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 1024))
    if (log || m.type() === 'error') console.log(m.type(), m.text().slice(0, 440))
  })
  p.on('request', r => {
    if (/^https?:/.test(r.url())) remote.push(r.url())
  })
  p.setDefaultTimeout(45000)
  return { errors, remote }
}

// Use the real standalone file, a new profile, and an offline context. All
// entry points own their browser until close(). On failed startup close here.
export async function open({
  app = 'game',
  width = 1440,
  height = 900,
  query = app === 'game' ? 'test=1' : '',
  hash = '',
  mobile = false,
  file = entry(app),
  screens = report('screens', app),
  log = false
} = {}) {
  const b = await launch()
  try {
    const p = await b.newPage({
      viewport: { width, height },
      offline: true,
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: 'reduce'
    })
    const { errors, remote } = monitor(p, { log })
    const url = pathToFileURL(file)
    url.search = query
    url.hash = hash
    await p.goto(url.href)
    try {
      // The launcher ('home') only leads on to the garden. The page with the
      // films and the comparison is 'shelf'.
      await p.waitForSelector(app === 'shelf' ? '.hero' : '#stage[data-ready=true]')
    } catch (error) {
      console.error((await p.locator('body').innerText()).slice(0, 350))
      throw error
    }
    const snap = async (name, opts = {}) => {
      if (!capture(name)) return
      const ext = path.extname(name)
      const filename = path.join(mkdir(screens), ext ? name : name + '.png')
      return screenshot(p, { path: filename, ...opts })
    }
    return { p, b, errors, remote, snap }
  } catch (error) {
    await b.close()
    throw error
  }
}
export async function openStudio({ width = 1440, height = 930, ...options } = {}) {
  const { p, b, errors, remote } = await open({ app: 'studio', width, height, ...options })
  const snap = async (name, el) => {
    if (!capture(name)) return
    await p.evaluate(
      () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))
    )
    await screenshot(el || p, { path: path.join(mkdir(report('screens', 'studio')), name + '.png') })
  }
  const read = () => p.locator('#stage').evaluate(el => ({ ...el.dataset }))
  return { page: p, browser: b, errors, remote, snap, read }
}
