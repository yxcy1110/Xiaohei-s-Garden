// Local, silent H.264 video track. Read just the non-fragmented constant-rate
// sample table of the supplied sources. Ignore audio and any other tracks.
// Unknown layouts are left to the browser video element.
function tables(buffer) {
  const view = new DataView(buffer),
    u = i => view.getUint32(i),
    word = i => view.getUint16(i)
  const tag = i => String.fromCharCode(...new Uint8Array(buffer, i, 4))
  const must = (ok, msg = '不支持的视频封装') => {
    if (!ok) throw Error(msg)
  }
  function boxes({ a = 0, end = buffer.byteLength } = {}) {
    const out = []
    while (a + 8 <= end) {
      const type = tag(a + 4),
        len = u(a),
        header = len === 1 ? 16 : 8
      const last = len === 1 ? a + Number(view.getBigUint64(a + 8)) : len ? a + len : end
      must(last > a && last <= end && last >= a + header)
      out.push({ type, a: a + header, end: last })
      a = last
    }
    return out
  }
  const find = (p, t) => boxes(p).find(b => b.type === t)
  const moov = find(undefined, 'moov')
  must(moov)
  const media = boxes(moov)
    .filter(b => b.type === 'trak')
    .map(b => find(b, 'mdia'))
    .find(b => b && tag(find(b, 'hdlr').a + 8) === 'vide')
  must(media)
  const md = find(media, 'mdhd').a,
    scale = u(md + (view.getUint8(md) === 1 ? 20 : 12))
  const stbl = find(find(media, 'minf'), 'stbl')
  const list = Object.fromEntries(boxes(stbl).map(box => [box.type, box]))
  const avc = find({ a: list.stsd.a + 8, end: list.stsd.end }, 'avc1')
  must(avc && avc.a + 78 <= avc.end)
  const desc = find({ a: avc.a + 78, end: avc.end }, 'avcC')
  must(desc)
  const codec =
    'avc1.' +
    [1, 2, 3]
      .map(i =>
        view
          .getUint8(desc.a + i)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  const config = {
    codec,
    description: buffer.slice(desc.a, desc.end),
    hardwareAcceleration: 'prefer-software',
    optimizeForLatency: true
  }
  const width = word(avc.a + 24),
    height = word(avc.a + 26)
  const { stsz, stss, stsc, stts, stco, co64, ctts } = list
  const num = u(stsz.a + 8),
    fixed = u(stsz.a + 4)
  must(num > 0 && num < 1000000 && width > 0 && height > 0)
  must(
    u(stts.a + 4) === 1 && u(stts.a + 8) === num && (!ctts || (u(ctts.a + 4) === 1 && u(ctts.a + 8) === num)),
    '需用原生解码处理变帧率或重排帧'
  )
  const fps = scale / u(stts.a + 12)
  must(fps > 0 && fps < 500)
  const rows = (box, count) => {
    const n = u(box.a + 4)
    must(box.a + 8 + n * count <= box.end)
    return n
  }
  const keys = new Set()
  if (stss) for (let i = 0, n = rows(stss, 4); i < n; i++) keys.add(u(stss.a + 8 + 4 * i) - 1)
  const map = []
  for (let i = 0, n = rows(stsc, 12); i < n; i++) map.push([u(stsc.a + 8 + 12 * i), u(stsc.a + 12 + 12 * i)])
  const frames = []
  let sync = -1
  for (let i = 0, j = 0, n = rows(stco || co64, stco ? 4 : 8); i < n; i++) {
    while (j + 1 < map.length && map[j + 1][0] <= i + 1) j++
    let p = stco ? u(stco.a + 8 + 4 * i) : Number(view.getBigUint64(co64.a + 8 + 8 * i))
    for (let k = 0; k < map[j][1]; k++) {
      const f = frames.length
      must(f < num)
      const size = fixed || u(stsz.a + 12 + f * 4)
      if (!stss || keys.has(f)) sync = f
      must(size && p + size <= buffer.byteLength && sync >= 0)
      frames.push({ sync, p, size })
      p += size
    }
  }
  must(frames.length === num)
  return { frames, config, width, height, fps, count: num }
}
export { tables }

async function precise(file, paint, fail) {
  if (!globalThis.VideoDecoder || file.size > 150e6) throw Error('浏览器原生视频')
  const raw = await file.arrayBuffer()
  const { frames, config, width, height, fps, count } = tables(raw)
  if (!(await VideoDecoder.isConfigSupported(config)).supported) throw Error('此编解码器只能原生播放')
  const keep = Math.min(count, Math.max(10, Math.min(256, Math.floor(145000000 / (1.5 * width * height)))))
  const cache = new Map()
  let decoder,
    next = -1,
    wanted = -1,
    busy = false,
    dead = false,
    ended = false,
    submitted = 0
  const ahead = Math.min(keep - 2, Math.max(7, Math.floor(keep * 0.65)))
  function clear() {
    if (decoder && decoder.state !== 'closed') decoder.close()
    decoder = null
    next = -1
    ended = false
  }
  function close() {
    dead = true
    clear()
    for (const frame of cache.values()) frame.close()
    cache.clear()
  }
  const onError = err => {
    if (!dead) {
      close()
      fail(err)
    }
  }
  function start(n) {
    clear()
    const active = (decoder = new VideoDecoder({
      error(err) {
        if (active === decoder) onError(err)
      },
      output(frame) {
        if (dead || active !== decoder) {
          frame.close()
          return
        }
        const i = Math.round((frame.timestamp * fps) / 1e6)
        if (i < wanted - keep + ahead + 1 || i > wanted + keep) {
          frame.close()
          return
        }
        const old = cache.get(i)
        if (old) old.close()
        cache.set(i, frame)
        if (cache.size > keep) {
          let key = null,
            max = -1
          for (const f of cache.keys()) {
            const d = Math.abs(f - wanted)
            if (d > max) {
              max = d
              key = f
            }
          }
          cache.get(key).close()
          cache.delete(key)
        }
        if (wanted === i) paint(frame, i)
      }
    }))
    decoder.configure(config)
    next = frames[n].sync
    submitted = next
  }
  function pump() {
    if (dead || busy || wanted < 0 || wanted >= count) return
    if (!decoder || wanted >= next + ahead * 2 || (wanted < submitted - 5 && !cache.has(wanted))) {
      try {
        start(wanted)
      } catch (e) {
        onError(e)
        return
      }
    }
    if (ended || next > Math.min(count - 1, wanted + ahead)) return
    busy = true
    const active = decoder
    const feed = () => {
      if (dead || active !== decoder) return
      try {
        const end = Math.min(count, wanted + ahead + 1)
        if (next < count && next < end && active.decodeQueueSize < 18) {
          for (let j = 0; j < 15 && next < end; j++, next++) {
            const f = frames[next]
            active.decode(
              new EncodedVideoChunk({
                type: f.sync === next ? 'key' : 'delta',
                timestamp: Math.round((next * 1e6) / fps),
                duration: Math.round(1e6 / fps),
                data: new Uint8Array(raw, f.p, f.size)
              })
            )
          }
        }
        submitted = Math.max(submitted, next - active.decodeQueueSize)
        if (next === count && !ended) {
          ended = true
          active.flush().then(
            () => {
              if (active === decoder) {
                busy = false
                pump()
              }
            },
            e => {
              if (active === decoder) onError(e)
            }
          )
          return
        }
        if (next < end || active.decodeQueueSize > 0) {
          setTimeout(feed, 2)
          return
        }
        busy = false
        if (wanted < submitted - 5 && !cache.has(wanted)) pump()
      } catch (e) {
        onError(e)
      }
    }
    feed()
  }
  function request(n) {
    if (dead) return
    wanted = n
    if (cache.has(n)) paint(cache.get(n), n)
    if (n < 0 || n >= count) return
    if (busy && ((n < submitted - 8 && !cache.has(n)) || n >= next + ahead * 3)) {
      clear()
      busy = false
    }
    pump()
  }
  return { request, close, width, height, count, fps, engine: '精确帧' }
}
async function browserMovie(file, paint, fail) {
  const url = URL.createObjectURL(file)
  const el = document.createElement('video')
  el.muted = true
  el.volume = 0
  el.playsInline = true
  el.preload = 'auto'
  el.src = url
  const close = () => {
    el.onseeked = el.onerror = null
    el.removeAttribute('src')
    el.load()
    URL.revokeObjectURL(url)
  }
  try {
    await new Promise((ok, no) => {
      el.onloadedmetadata = ok
      el.onerror = () => no(Error('无法读取本地视频'))
    })
    const fps = 24,
      width = el.videoWidth,
      height = el.videoHeight,
      count = Math.round(el.duration * fps)
    if (!width || !height || !Number.isFinite(count)) throw Error('视频轨道不可读')
    let target = -1
    el.onerror = () => fail(Error('视频解码失败'))
    el.onseeked = () => {
      if (el.seeking || target < 0 || target >= count) return
      if (Math.abs(el.currentTime * fps - (target + 0.25)) > 0.6) {
        request(target)
        return
      }
      paint(el, target)
    }
    function request(n) {
      target = n
      if (n >= 0 && n < count) el.currentTime = (n + 0.25) / fps
    }
    return { request, close, width, height, count, fps, engine: '原生 24 fps' }
  } catch (e) {
    close()
    throw e
  }
}
export async function movie(file, paint, fail) {
  try {
    return await precise(file, paint, fail)
  } catch {
    return await browserMovie(file, paint, fail)
  }
}
