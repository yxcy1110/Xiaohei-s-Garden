// Where a report may go, and how it reads on the command line.
import fs from 'node:fs'
import path from 'node:path'
import { artifacts, inside, report, resolve } from '#tools/lib/paths.mjs'

export const kind = 'mobile-cost'

// Only a new JSON file inside artifacts, or an older report of this tool. The
// folder is followed through links before it is trusted.
export function outputFile(name, base = artifacts) {
  const file = name ? resolve(name) : report('render', kind + '.json')
  if (path.extname(file).toLowerCase() !== '.json') throw Error('--out 只能写 .json 文件：' + file)
  const real = place => {
    while (!fs.existsSync(place)) place = path.dirname(place)
    return fs.realpathSync(place)
  }
  if (!inside(base, file) || !inside(real(base), real(file)))
    throw Error('--out 只能放在 ' + base + ' 里：' + file)
  if (fs.existsSync(file)) {
    let old
    try {
      old = JSON.parse(fs.readFileSync(file, 'utf8'))?.kind
    } catch {
      /* not one of ours, whatever it is */
    }
    if (old !== kind) throw Error('--out 指向别的文件，不覆盖：' + file)
  }
  return file
}

const mega = bytes => +(bytes / 1048576).toFixed(1)
const tenThousand = n => +(n / 1e4).toFixed(1)
const range = ({ min, max }) => (min === max ? String(min) : min + '–' + max)
const whole = v => (v == null ? '' : Math.round(v))
const onOff = on => (on ? '开' : '关')

const liveRow = s => ({
  场景: s.name,
  秒: +s.seconds.toFixed(1),
  画出帧数: s.drawn,
  真实画帧每秒: s.drawnPerSecond,
  间隔P50: s.interval?.p50,
  间隔P95: s.interval?.p95,
  最长: s.interval?.worst,
  回调P50: s.main?.p50,
  回调P95: s.main?.p95,
  '迟到%': s.late,
  掉时秒: +s.lost.toFixed(2),
  物理: s.body && onOff(s.body.enabled)
})
const cpuRow = s => ({
  场景: s.name,
  '主线程/秒': whole(s.perSecond.main),
  '其余线程/秒': whole(s.perSecond.threads),
  '网页进程/秒': whole(s.perSecond.page),
  'GPU进程/秒': whole(s.perSecond.gpu),
  '浏览器等/秒': whole(s.perSecond.browser + s.perSecond.other),
  '网页/120步': whole(s.per120Steps?.page),
  '合计/120步': whole(s.per120Steps?.total),
  '别的程序占%': s.host.others,
  主机: s.host.crowded === null ? '未知' : s.host.crowded ? '繁忙' : '正常'
})
const ownRow = o => ({
  段: o.name,
  画出帧数: o.frames,
  强制重画: o.forced,
  只画阴影: o.shadeOnly,
  只画倒影: o.pondOnly,
  两样都画: o.both,
  两样都不画: o.frames - o.shadeOnly - o.pondOnly - o.both,
  物理: onOff(o.physics),
  走步: o.steps,
  软体求解: o.solves,
  绘制: o.draws.mean,
  绘制范围: range(o.draws),
  万三角: tenThousand(o.triangles.mean)
})
const commandRow = v => ({
  机位: v.name,
  命令: Math.round(v.commands.mean),
  绘制: v.draws.mean,
  绘制范围: range(v.draws),
  万三角: tenThousand(v.triangles.mean),
  上传KB: Math.round(v.uploadBytes.mean / 1024),
  GPU毫秒: v.gpu?.mean ?? '',
  GPU最长: v.gpu?.worst ?? ''
})
const passRow = (name, p) => ({
  画面: name,
  目标: p.label,
  大小: p.size.join('×'),
  出现: p.every,
  绘制: p.draws,
  万三角: tenThousand(p.triangles),
  出现时GPU毫秒: p.gpu ?? ''
})
const memoryRow = (name, m) => ({
  时刻: name,
  缓冲MB: mega(m.buffer),
  纹理MB: mega(m.texture),
  渲染缓冲MB: mega(m.renderbuffer),
  合计MB: mega(m.buffer + m.texture + m.renderbuffer),
  最高MB: mega(m.peak)
})

function printHeap([from, to], scenes) {
  const grown = mega(to.usedSize - from.usedSize),
    time = ((to.at - from.at) / 1000).toFixed(0),
    raw = scenes.filter(s => s.heap).map(s => s.name + ' ' + mega(s.heap)),
    row = h => ({ 时刻: h.name, 堆MB: mega(h.usedSize), 堆外数组MB: mega(h.backingStorageSize) })
  console.log('主线程回收以后还在用的内存，不含姿势线程')
  console.table([row(from), row(to)])
  console.log(`${time} 秒里堆${grown < 0 ? '减少' : '增加'} ${Math.abs(grown)} MB，含第一次去各处新建的缓存`)
  if (raw.length) console.log('各段结束时的堆，还没有回收，MB：' + raw.join('，'))
}

export function print({ page, browser, mode, found, refresh, scenes, heap, commands, ...result }, out) {
  const { log } = console
  log('网页', page.file)
  log('版本', page.version ?? '未知', ' 哈希', page.hash.slice(0, 12), ' 浏览器', browser)
  if (found) {
    const { viewport, ratio, buffer, samples, threads, coarse, quality, pace, gpu, software } = found
    log(mode.text)
    log(`屏幕 ${viewport.join('×')}，像素比 ${ratio}，刷新约 ${refresh} 赫兹`)
    log(`画布 ${buffer.join('×')}，${samples} 次采样，画质 ${quality}`)
    log(`${threads} 线程，触摸 ${coarse ? '有' : '没有'}`)
    if (pace) log(`网页自己限帧，每秒约 ${Math.round(1000 / pace.aim)} 帧`)
    log('显卡', gpu, software ? '（软件渲染，GPU 进程的 CPU 会偏高）' : '')
  }
  if (scenes) {
    log('\n实时游玩，单位毫秒。帧数是游戏真正画出的画面，不是回调次数')
    log('间隔是相邻两次画完相隔多久，回调是主线程画一帧用了多久')
    console.table(scenes.filter(s => s.frames).map(liveRow))
    log('CPU 毫秒，每秒 1000 等于占满一个线程，120 步是一秒游戏时间')
    log('网页进程 = 主线程 + 其余线程（姿势、回收、浏览器自己的绘制），不要再相加')
    console.table(scenes.map(cpuRow))
    const { seconds, milliseconds: ms } = scenes[0]
    log(
      `打开用了 ${seconds.toFixed(1)} 秒，CPU 网页 ${whole(ms.page)}，其中主线程 ${ms.main === null ? '未知' : whole(ms.main)}，GPU 进程 ${whole(ms.gpu)} 毫秒`
    )
    printHeap(heap, scenes)
  }
  if (commands) {
    const { own, views, memory } = commands
    log('\n游戏自己画，逐帧旁听。普通帧画了什么只有这里算数')
    console.table(own.map(ownRow))
    log(`停在原地手动画 ${views[0].frames} 个普通帧，每帧平均的 WebGL 命令。GPU 毫秒另外计时`)
    console.table(views.map(commandRow))
    console.table([
      ...own.flatMap(o => o.passes.map(p => passRow(o.name + '（自己画）', p))),
      ...views.flatMap(v => v.passes.map(p => passRow(v.name, p)))
    ])
    log('网页申请的显存，不含画布和驱动自己的开销')
    console.table([memoryRow('打开后', memory.opened), memoryRow('走完机位', memory.after)])
  }
  log('\n与真手机的差别')
  for (const text of result.differences) log('· ' + text)
  if (result.notes.length) log('\n说明')
  for (const text of result.notes) log('· ' + text)
  log(`\n用时 ${result.took} 秒，报告 ${out}`)
  if (result.valid) return
  console.error('\n这次结果无效')
  for (const text of result.problems) console.error('· ' + text)
}
