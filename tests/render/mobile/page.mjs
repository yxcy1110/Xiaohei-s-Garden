// The game as a phone would be told to show it: a real local file, offline,
// with the screen, touch and name of a phone. The chips stay those of this
// computer, see `differences`.
import { pathToFileURL } from 'node:url'
import { monitor } from '#tools/qa/browser.mjs'

export const phone = { width: 412, height: 915, ratio: 3, threads: 8 }
export const differences = [
  '处理器、显卡、驱动、内存带宽都是这台电脑的，没有手机的大小核、分块渲染、发热和降频。',
  '8 线程只是告诉网页的数字，姿势线程实际跑在电脑的核心上。',
  '屏幕、像素比、触摸和浏览器名字是模拟的。刷新跟着这台电脑，每秒画得越多 CPU 也越高。',
  '显卡闲时会自己降频，同一遍的 GPU 毫秒可能因此变长。',
  '所以毫秒和帧率只能与同一台电脑、同样刷新和忙闲的另一份报告相比，不能当作手机帧率。',
  '绘制命令数和申请的显存与电脑快慢无关，画布大小相同就可以直接比较。'
]

// Upright or on its side. Whoever needs another phone names its `size` instead,
// both when it is opened and when it is checked.
const sizeOf = landscape => {
  const { width, height } = phone
  return landscape ? { width: height, height: width } : { width, height }
}

export async function openPhone(b, { landscape = false, size = sizeOf(landscape), script, arg }) {
  const { ratio, threads } = phone,
    major = b.version().split('.')[0]
  const context = await b.newContext({
    viewport: size,
    screen: size,
    deviceScaleFactor: ratio,
    isMobile: true,
    hasTouch: true,
    offline: true,
    // Chrome on Android always gives this version and model.
    userAgent: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Mobile Safari/537.36`
  })
  const p = await context.newPage(),
    { errors, remote } = monitor(p)
  // A slow computer takes longer. That is a result and not a failure.
  p.setDefaultTimeout(120000)
  p.on('crash', () => errors.push('网页进程崩溃'))
  const cdp = await context.newCDPSession(p)
  await cdp.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: threads })
  await p.addInitScript(script, arg)
  return { p, cdp, errors, remote, close: () => context.close() }
}

// `mobile` is the switch in the address of the page, '1' or '0'. Without it
// the page goes by the device, which is what a player gets.
export function address(file, mobile) {
  const url = pathToFileURL(file)
  if (mobile !== undefined) url.searchParams.set('mobile', mobile)
  return url.href
}

export async function enter(p, url) {
  await p.goto(url)
  const state = await p.waitForFunction(() => {
    if (document.getElementById('stage')?.dataset.ready === 'true') return '就绪'
    const text = document.getElementById('loading')?.textContent ?? ''
    return text.includes('无法启动') && text
  })
  const text = await state.jsonValue()
  if (text !== '就绪') throw Error(text)
}

export const detect = p =>
  p.evaluate(() => {
    const w = window.meadow,
      { renderer, graphics, pace } = w,
      gl = renderer.getContext(),
      ext = gl.getExtension('WEBGL_debug_renderer_info'),
      gpu = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      marks = performance.getEntriesByType('mark').map(e => [e.name, Math.round(e.startTime)])
    return {
      userAgent: navigator.userAgent,
      androidHint: navigator.userAgentData?.mobile ?? null,
      viewport: [innerWidth, innerHeight],
      ratio: devicePixelRatio,
      coarse: matchMedia('(pointer: coarse)').matches,
      touches: navigator.maxTouchPoints,
      threads: navigator.hardwareConcurrency,
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      samples: gl.getParameter(gl.SAMPLES),
      gpu,
      software: /swiftshader|llvmpipe|basic render/i.test(gpu),
      quality: w.quality,
      graphics: graphics?.values ?? null,
      style: w.styleName,
      // Null on a page from before there was such a mode.
      handset: graphics?.handset ?? null,
      pace: pace ? { refresh: pace.period, aim: pace.aim, capped: pace.capped } : null,
      turns: !!w.turns,
      physics: w.kit.s.enabled,
      worker: { ...w.kit.pipe.info },
      marks: Object.fromEntries(marks)
    }
  })

export function phoneProblems(found, landscape = false, size = sizeOf(landscape)) {
  const { ratio, threads } = phone,
    list = []
  const screen = (viewport, ratio) => String(viewport).replace(',', ' × ') + '、像素比 ' + ratio,
    real = screen(found.viewport, found.ratio),
    wanted = screen([size.width, size.height], ratio)
  if (real !== wanted) list.push('手机屏幕没有模拟成功：' + real + '，应为 ' + wanted)
  if (!/Android .* Mobile /.test(found.userAgent) || !found.touches) list.push('手机浏览器身份没有模拟成功')
  if (found.threads !== threads) list.push('线程数没有模拟成功：' + found.threads)
  if (found.worker?.error) list.push('姿势线程出错：' + found.worker.error)
  return list
}

// What this version should make of a phone. The body used to be simulated
// everywhere. Since there is a handset mode it leaves that off, and only the
// address may ask for the mode of a computer on a phone.
export function modeOf({ handset, physics }, asked = null) {
  const known = handset !== null,
    forced = asked === null ? '' : 'mobile=' + asked,
    problems = []
  if (known && handset !== (asked !== '0'))
    problems.push(forced ? '网址里的 ' + forced + ' 没有生效' : '没有自动进入手持模式')
  if (physics !== !handset)
    problems.push(physics ? '手持模式应默认关闭物理，实际开着' : '物理应默认开着，实际关闭')
  const mode = known ? '手持模式' + (handset ? '开' : '关') : '旧版，没有手持模式',
    by = !forced
      ? known
        ? '，由网页自动判断'
        : ''
      : known
        ? '，由网址 ' + forced + ' 强制'
        : '，' + forced + ' 不起作用'
  return { handset, asked, physics, text: mode + by + '。物理默认' + (physics ? '开' : '关'), problems }
}
