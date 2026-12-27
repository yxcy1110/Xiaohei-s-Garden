import path from 'node:path'
import fs from 'node:fs'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { FPS } from '#core/time.mjs'
import { fileHash, inside, mkdir, output, report } from '#tools/lib/paths.mjs'

// Generated previews contain only frames of our local Three.js scenes.
// H.264 and yuv420p keep the final files playable as ordinary offline videos.
export function inspectMovie(file, { width, height, count }) {
  const { streams } = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=width,height,codec_name,nb_frames,r_frame_rate,duration,pix_fmt',
        '-of',
        'json',
        file
      ],
      { windowsHide: true }
    )
  )
  assert.equal(streams.length, 1, '预览应当只包含一条无声视频轨')
  const s = streams[0]
  assert.deepEqual(
    [s.width, s.height, s.codec_name, s.pix_fmt, +s.nb_frames, s.r_frame_rate],
    [width, height, 'h264', 'yuv420p', count, FPS + '/1']
  )
  assert.ok(Math.abs(+s.duration - count / FPS) < 1e-5, '预览时长不符')
  return s
}
export async function movie({ name, width, height, count, source, png = false, crf = 21 }, render) {
  if (!name || path.basename(name) !== name || /[\\/]/.test(name)) throw Error('媒体名无效')
  const folder = mkdir(output, 'media')
  const pending = mkdir(report('media'))
  const target = path.join(pending, name + '.tmp.mp4'),
    published = path.join(folder, name + '.mp4')
  assert.ok(inside(folder, published) && inside(pending, target))
  const original = fileHash(source)
  const ff = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-vcodec',
      png ? 'png' : 'mjpeg',
      '-framerate',
      String(FPS),
      '-i',
      'pipe:0',
      '-an',
      '-c:v',
      'libx264',
      '-vf',
      (png
        ? 'scale=out_range=tv:out_color_matrix=bt709'
        : 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709') + ',format=yuv420p',
      '-pix_fmt',
      'yuv420p',
      '-color_range',
      'tv',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-preset',
      png ? 'fast' : 'slow',
      '-crf',
      String(crf),
      '-movflags',
      '+faststart',
      target
    ],
    { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true }
  )
  let failure
  let frames = 0
  ff.stdin.on('error', error => {
    failure = error
  })
  const done = once(ff, 'close').catch(error => {
    failure = error
  })
  try {
    await render(async data => {
      if (failure) throw failure
      if (!ff.stdin.write(data)) await once(ff.stdin, 'drain')
      frames++
    })
  } finally {
    ff.stdin.end()
    const code = await done
    if (failure) throw failure
    assert.equal(code[0], 0, '视频编码未完成')
  }
  assert.equal(frames, count)
  assert.equal(original, fileHash(source), '录制过程中页面发生变更，保留原视频')
  const stream = inspectMovie(target, { width, height, count })
  const movieHash = fileHash(target)
  // Publish only the checked recording. Both paths are
  // fixed to the local artifact and media folders by the specification above.
  fs.renameSync(target, published)
  return { pageHash: original, movieHash, stream, frames, bytes: fs.statSync(published).size }
}
