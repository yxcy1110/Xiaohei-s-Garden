// Lamplight on the graphics card. First the light itself: the text every
// shader of the garden carries, drawn for a list of points and read back as
// numbers, without paint, fog or night. Then the finished page: burnt-out
// pixels, wet flagstones, day, texture units and what it all costs.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { FRONT, floor } from '#game/world/courtyard/house-plan.mjs'
import { profiles } from '#game/world/lighting/quality.mjs'
import { lampFieldGLSL, lampShineGLSL, lamps } from '#game/world/lighting/lamps.mjs'
import { K } from '#game/world/terrain/units.mjs'

const stone = 1.66,
  up = [0, 1, 0],
  faces = [0, 1, 2].flatMap(k => [1, -1].map(s => [0, 1, 2].map(i => (i === k ? s : 0))))
const { p, b, errors, remote } = await open({ width: 864, height: 576, query: 'test=1&sync=1&clean=1' })
try {
  // A context of its own: the page keeps its programs and its counters.
  await p.evaluate(
    ({ text, tints }) => {
      const { u } = window.meadow.params,
        { width, height, depth, data } = u.lampVeil.value.image
      const gl = document.createElement('canvas').getContext('webgl2')
      if (!gl.getExtension('EXT_color_buffer_float')) throw Error('缺少浮点画布')
      const program = gl.createProgram()
      for (const [type, source] of [
        [gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.,0.,1.);}'],
        [
          gl.FRAGMENT_SHADER,
          `precision highp float;uniform sampler2D at,to;uniform float rough;out vec4 color;${text}
           void main(){ivec2 i=ivec2(gl_FragCoord);vec4 P=texelFetch(at,i,0),N=texelFetch(to,i,0);
           color=vec4(rough>0.?lampShine(P.xyz,vec3(0.,1.,0.),normalize(N.xyz-P.xyz),rough):lampLight(P.xyz,N.xyz,0.),1.);}`
        ]
      ]) {
        const shader = gl.createShader(type)
        gl.shaderSource(shader, '#version 300 es\n' + source)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
        gl.attachShader(program, shader)
      }
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
      gl.useProgram(program)
      const where = name => gl.getUniformLocation(program, name)
      const texture = (unit, target, name) => {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(target, gl.createTexture())
        for (const k of ['MIN', 'MAG'])
          gl.texParameteri(target, gl[`TEXTURE_${k}_FILTER`], unit < 2 ? gl.NEAREST : gl.LINEAR)
        for (const k of ['S', 'T', 'R']) gl.texParameteri(target, gl['TEXTURE_WRAP_' + k], gl.CLAMP_TO_EDGE)
        gl.uniform1i(where(name), unit)
      }
      texture(0, gl.TEXTURE_2D, 'at')
      texture(1, gl.TEXTURE_2D, 'to')
      texture(2, gl.TEXTURE_3D, 'lampVeil')
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.uniform3fv(
        where('lampSeat'),
        u.lampSeat.value.flatMap(v => v.toArray())
      )
      gl.uniform3f(where('lampCat'), 0, -99, 0)
      gl.uniform1f(where('lampFine'), 1)
      // Points and their normals, or for a mirror the place of the eye.
      window.sample = ({ at, to, on = [1, 1, 1, 1, 1, 1], rough = 0, bare = false }) => {
        const n = at.length,
          wide = 256,
          high = Math.ceil(n / wide),
          pack = list => {
            const a = new Float32Array(wide * high * 4)
            list.forEach((v, i) => a.set(v, i * 4))
            return a
          }
        gl.uniform4fv(
          where('lampRow'),
          tints.flatMap((c, i) => [...c.map(v => v * on[i]), 1])
        )
        gl.uniform1f(where('rough'), rough)
        gl.activeTexture(gl.TEXTURE2)
        gl.texImage3D(
          gl.TEXTURE_3D,
          0,
          gl.RGBA8,
          width,
          height,
          depth,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          bare ? new Uint8Array(data.length).fill(255) : data
        )
        for (const [i, list] of [at, to].entries()) {
          gl.activeTexture(gl.TEXTURE0 + i)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, high, 0, gl.RGBA, gl.FLOAT, pack(list))
        }
        const buffer = gl.createRenderbuffer(),
          out = new Float32Array(wide * high * 4)
        gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA32F, wide, high)
        gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer())
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, buffer)
        gl.viewport(0, 0, wide, high)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.readPixels(0, 0, wide, high, gl.RGBA, gl.FLOAT, out)
        if (gl.getError() !== gl.NO_ERROR) throw Error('取样失败')
        return at.map((_, i) => [...out.subarray(i * 4, i * 4 + 3)])
      }
    },
    { text: lampFieldGLSL + lampShineGLSL, tints: lamps.map(l => l.tint) }
  )
  const sample = (at, to = at.map(() => up), more = {}) =>
      p.evaluate(v => window.sample(v), { at, to, ...more }),
    peak = c => Math.max(...c)

  // 1. Flagstones on the way out: warm, darker further off, and no step. The
  // places lie a hand apart, so an edge of any kind shows, not only at nine
  // slabs. The last line runs below the rim of the tea table and past its leg:
  // a real shadow, with a soft edge.
  for (const [x, limit] of [
    [12, 0.1],
    [16, 0.1],
    [20.6, 0.1],
    [22.8, 0.2]
  ]) {
    const line = Array.from({ length: 81 }, (_, i) => [x, stone, -66 + i * 0.4]),
      light = await sample(line),
      red = light.map(c => c[0]),
      top = Math.max(...red),
      steps = red.slice(1).map((v, i) => Math.abs(v - red[i]))
    console.log(
      `石板 x=${x} 最亮 ${top.toFixed(3)} 最大落差 ${(Math.max(...steps) / top).toFixed(3)}`,
      `在 z=${line[steps.indexOf(Math.max(...steps))][2].toFixed(1)} 末端 ${(red.at(-1) / top).toFixed(3)}`
    )
    assert.ok(top > 0.2 && Math.max(...steps) < limit * top, `x=${x} 光有断层`)
    assert.ok(red.at(-1) < 0.35 * top, `x=${x} 远处没有变暗`)
    for (const c of light) assert.ok(c[0] >= c[1] && c[1] >= c[2], '色相翻转 ' + c)
  }

  // 2. Close to a lamp the light levels out below white, from any side.
  const near = lamps.flatMap(({ at }) =>
    faces.flatMap(d => [0.4, 1, 2.5, 6].map(r => [at.map((v, k) => v + d[k] * r), d.map(v => -v)]))
  )
  const close = await sample(...[0, 1].map(k => near.map(v => v[k])))
  assert.ok(
    close.every(c => c.every(Number.isFinite) && peak(c) <= 1),
    '灯前过曝'
  )

  // 3. Nothing leaks through a wall. The door stands open: the window of the
  // wing opposite may look in there, the other lamps may not.
  const leaks = {}
  for (const [name, [x0, x1], [z0, z1], on] of [
    ['厢房里', [36, 57], [-68, -50]],
    ['西间里', [-10, 8], [-91, -73]],
    ['堂屋里', [13, 30], [-91, -74], [1, 1, 0, 0, 1, 1]],
    ['屋后', [-10, 58], [-120, -97]]
  ]) {
    const at = [],
      to = []
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 8; j++)
        for (const y of [floor + 0.6, 7, 12])
          for (const n of faces) {
            at.push([x0 + ((x1 - x0) * i) / 8, y, z0 + ((z1 - z0) * j) / 8])
            to.push(n)
          }
    leaks[name] = Math.max(...(await sample(at, to, on && { on })).map(peak))
  }
  console.log('漏光', JSON.stringify(leaks))
  for (const [name, v] of Object.entries(leaks)) assert.ok(v < 0.04, name + ' 漏光 ' + v)

  // 4. The well casts a shadow, the open yard none, a chair of slats no block.
  const spots = { 井后: [-16.2, stone, -39.4], 空地: [22, stone, -62], 摇椅后: [19, stone, -55] },
    seen = await sample(Object.values(spots)),
    free = await sample(Object.values(spots), undefined, { bare: true }),
    share = Object.fromEntries(Object.keys(spots).map((k, i) => [k, seen[i][0] / free[i][0]]))
  console.log('留下的光', JSON.stringify(share))
  assert.ok(share.井后 < 0.9 && share.空地 > 0.9, '影子不对')
  assert.ok(share.摇椅后 > 0.35 && share.摇椅后 < 0.97, '竹椅成了实心板')

  // 5. Wet stone before the door: glints, no sheet of gold. Mirrored light is
  // summed over the whole apron, for an eye that looks towards the house.
  const apron = Array.from({ length: 1200 }, (_, i) => [
    10 + (i % 40) * 0.6,
    stone,
    -66 + Math.floor(i / 40) * 0.8
  ])
  for (const eye of [
    [22, 10, -34],
    [12, 16, -20],
    [30, 7, -44]
  ]) {
    const glint = (
        await sample(
          apron,
          apron.map(() => eye),
          { rough: 0.03 }
        )
      ).map(c => c[0]),
      mean = glint.reduce((a, v) => a + v, 0) / glint.length,
      wide = glint.filter(v => v > 0.25).length / glint.length
    console.log(
      '湿石反光',
      eye.join(','),
      '平均',
      mean.toFixed(3),
      '最亮',
      Math.max(...glint).toFixed(3),
      '亮处占比',
      wide.toFixed(3)
    )
    assert.ok(Math.max(...glint) > 0.02, '湿石没有反光')
    assert.ok(mean < 0.05 && wide < 0.03, '反光铺满门前')
  }

  // The finished page, with every program counted from here on.
  await p.evaluate(K => {
    const w = window.meadow,
      gl = w.renderer.getContext(),
      link = Object.getPrototypeOf(gl).linkProgram
    window.late = 0
    gl.linkProgram = function (...a) {
      window.late++
      return link.apply(this, a)
    }
    window.shot = ([preset, time], [x, z, yaw, angle, zoom]) => {
      w.env.air.reset({ preset, power: 0.5, direction: 23, cycle: false, season: '随天气', time })
      w.kit.reset({ x: x / K, z: z / K, yaw: 0.2 })
      w.ui.buddy('独处')
      w.step(20, {})
      w.rig.reset()
      Object.assign(w.rig, { yaw: (yaw * Math.PI) / 180, angle: (angle * Math.PI) / 180, zoom })
      w.draw(1, true)
      w.draw(1, true)
      const n = gl.drawingBufferWidth * gl.drawingBufferHeight,
        d = new Uint8Array(n * 4)
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, d)
      let white = 0,
        gold = 0
      for (let i = 0; i < d.length; i += 4) {
        if (Math.min(d[i], d[i + 1], d[i + 2]) > 248) white++
        if (d[i] > 235 && d[i + 1] > 170 && d[i + 2] < 190) gold++
      }
      return {
        white: white / n,
        gold: gold / n,
        on: w.params.u.lampOn.value,
        calls: w.renderer.info.render.calls
      }
    }
  }, K)

  // 6. A bulb and a flame may be white. No wall, no slab and no pane may.
  const calls = {}
  for (const [name, view] of Object.entries({
    门前: [16, -44, 12, 14, 13],
    檐灯: [13, -60, 24, 7, 9],
    堂屋: [22.8, -62, 0, 9, 9],
    船埠: [-58, -12, 20, 12, 8]
  }))
    for (const sky of [
      ['晴夏', '夜晚'],
      ['山雨', '夜晚'],
      ['晴夏', '白天']
    ]) {
      const r = await p.evaluate(v => window.shot(...v), [sky, view])
      if (sky[1] === '白天') assert.equal(r.on, 0, name + ' 白天仍有灯')
      else {
        console.log(
          name,
          sky.join(' '),
          '白',
          (100 * r.white).toFixed(3) + '%',
          '金',
          (100 * r.gold).toFixed(3) + '%'
        )
        assert.ok(r.white < 0.004 && r.gold < 0.02, name + sky + ' 过曝 ' + JSON.stringify(r))
      }
      if (name === '门前' && sky[0] === '晴夏') calls[sky[1]] = r.calls
    }

  // 7. One small table for the whole garden. WebGL2 promises sixteen texture
  // units to a fragment shader; volumes take one each like any other.
  const cost = await p.evaluate(
    budgets => {
      const w = window.meadow,
        gl = w.renderer.getContext(),
        kinds = [gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY],
        rows = w.renderer.info.programs.map(({ program, name }) => {
          const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
          let units = 0,
            volumes = 0
          for (let i = 0; i < n; i++) {
            const { type, size } = gl.getActiveUniform(program, i)
            if (kinds.includes(type)) units += size
            if (type === gl.SAMPLER_3D) volumes += size
          }
          return { name, units, volumes }
        })
      const fine = budgets.map(v => {
        w.graphics.apply(v)
        w.draw(1, true)
        return w.params.u.lampFine.value
      })
      return {
        programs: rows.length,
        most: rows.sort((a, b) => b.units - a.units)[0],
        volumes: Math.max(...rows.map(r => r.volumes)),
        bytes: w.params.u.lampVeil.value.image.data.byteLength,
        fine,
        late: window.late
      }
    },
    [profiles.轻量, profiles.精细]
  )
  console.log('开销', JSON.stringify({ calls, ...cost }))
  assert.ok(cost.programs > 20 && cost.most.units <= 16, '贴图单元超过 WebGL2 的保证值')
  assert.ok(cost.volumes >= 1, '没有材质读到遮蔽表')
  assert.ok(cost.bytes <= 400 * 1024)
  assert.ok(calls.夜晚 - calls.白天 <= 4, '灯增加了绘制次数')
  assert.equal(cost.fine.at(-1), 1)
  assert.equal(cost.late, 0, '载入后又编译了着色器')
  assert.ok(lamps[0].at[2] > FRONT)
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  console.log('灯光质感通过')
} finally {
  await b.close()
}
