// Tools for the courtyard house: barrel-tile roofs, dressed stone, a baked
// light volume and one hand-painted surface material. Primitive solids come
// from the Craft class; everything else is local to the courtyard.
import * as T from '#three/three.module.js'
import { gustGLSL } from '#game/world/systems/weather.mjs'
import { relayGLSL } from '#game/world/lighting/relay.mjs'
import { clearShade, shadeGLSL, yard } from '#game/world/lighting/lamp-shade.mjs'
import { Craft, K as base, H, tau, hue, blend, mix, clamp, smooth, random } from './farmhouse-kit.mjs'
import { awningGLSL } from './awning-plan.mjs'
import { hangGLSL } from './cloth-wind.mjs'
export { H, tau, hue, blend, mix, clamp, smooth, random }
export const K = { ...base, paper: 18, slat: 19, lamp: 20, porcelain: 22, print: 23 }
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI
export const line = (a, b, step, fn) => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step))
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = a + ((b - a) * i) / n
    return [u, fn(u)]
  })
}
// A smooth path through a few hand-placed points.
export const bend = (pts, n = 4) =>
  new T.CatmullRomCurve3(
    pts.map(p => new T.Vector3(...p)),
    false,
    'centripetal'
  )
    .getPoints((pts.length - 1) * n)
    .map(p => [p.x, p.y, p.z])
export class House extends Craft {
  pick(list) {
    return list[Math.floor(this.r() * list.length)]
  }
  // Parts drawn here receive shadows without casting any. The outer eave
  // uses it, so the front wall keeps a sunlit lower half as in the picture.
  quiet(fn) {
    const a = this.size
    fn(this)
    for (let i = a; i < this.size; i++) if (this.s[i * 4 + 2] < 31.5) this.s[i * 4 + 2] += 32
    return this
  }
  // Dressed blocks with a real chamfer, laid in broken bond on a wall plane.
  blocks(
    palette,
    u0,
    u1,
    y0,
    y1,
    z,
    { long = 3.3, rows = 4, joint = 0.11, bevel = 0.13, proud = 0.26, bed = 0x8d8373, wander = 0.22 } = {}
  ) {
    const h = (y1 - y0) / rows,
      r = this.r
    this.as(K.cement, () =>
      this.quad(
        bed,
        [u0, y0, z + 0.07],
        [u1, y0, z + 0.07],
        [u1, y1 - 0.05, z + 0.07],
        [u0, y1 - 0.05, z + 0.07],
        { f: [0.5, 0.5, 0.62, 0.62] }
      )
    )
    return this.as(K.stone, () => {
      for (let j = 0; j < rows; j++)
        for (let x = u0 - (j % 2) * long * 0.5; x < u1 - 0.05;) {
          const l = long * (1 - wander + 2 * wander * r()),
            a = Math.max(u0, x + joint / 2),
            e = Math.min(u1, x + l - joint / 2)
          x += l
          if (e - a < 0.22) continue
          const lo = y0 + j * h + joint / 2 + 0.03 * r(),
            hi = y0 + (j + 1) * h - joint / 2 - 0.03 * r(),
            f = z + proud * (0.8 + 0.4 * r()),
            c = hue(this.pick(palette)),
            t = 0.87 + 0.25 * r(),
            k = this.size,
            old = this.seed
          this.seed = r()
          // Slightly slack corners stop the bond from looking machine cut.
          for (const [ex, ey] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1]
          ]) {
            const X = (ex ? e : a) + (r() - 0.5) * 0.06,
              Y = (ey ? hi : lo) + (r() - 0.5) * 0.05,
              sx = ex ? 1 : -1,
              sy = ey ? 1 : -1
            this.vert(X - sx * bevel, Y - sy * bevel, f, 0, 0, 1, c, t * (ey ? 1.05 : 0.97), X, Y)
            this.vert(
              X - sx * bevel * 0.25,
              Y - sy * bevel * 0.25,
              f - bevel * 0.5,
              sx * 0.66,
              sy * 0.66,
              0.4,
              c,
              t * (ey ? 1.16 : 0.78),
              X,
              Y
            )
            this.vert(X, Y, z - 0.02, sx * 0.7, sy * 0.7, 0.1, c, t * 0.42, X, Y)
          }
          for (let i = 0; i < 4; i++) {
            const p = k + i * 3,
              q = k + ((i + 1) % 4) * 3
            this.i.push(p + 1, q + 1, q, p + 1, q, p, p + 2, q + 2, q + 1, p + 2, q + 1, p + 1)
          }
          this.i.push(k, k + 3, k + 6, k, k + 6, k + 9)
          this.seed = old
        }
    })
  }
  // One slope of barrel tiles: broad pans, half-round covers with a rolled
  // lip, round end tiles and pointed drips. y(x,d) is the roof surface and d
  // runs down the slope towards +z. skip() removes what another roof hides.
  barrels({
    x0,
    x1,
    cols,
    d0,
    d1,
    course = 2.19,
    y,
    palette,
    first = true,
    last = true,
    skip = null,
    caps = true
  }) {
    const w = (x1 - x0) / cols,
      rows = Math.max(2, Math.round(Math.hypot(d1 - d0, y(x0, d1) - y(x0, d0)) / course)),
      dd = (d1 - d0) / rows,
      r = this.r,
      old = this.seed,
      N = 9
    const slab = (x, d, e) => {
      const a = y(x, d),
        b = y(x, e),
        l = Math.hypot(e - d, b - a)
      return { a, b, dy: (b - a) / l, dz: (e - d) / l }
    }
    // The lowest cover slides into its end tile, so it lies flat and short.
    const cover = (x, d, low) => {
      const e = Math.min(d1 - (caps ? 0.12 : -0.08), d + dd * 1.1 + (r() - 0.5) * 0.08),
        { a, b, dy, dz } = slab(x, d, e),
        R = w * 0.305 * (0.96 + 0.08 * r()),
        jog = (r() - 0.5) * (low ? 0.02 : 0.07),
        skew = (r() - 0.5) * (low ? 0.02 : 0.08)
      const c = hue(this.pick(palette)),
        t = 0.88 + 0.25 * r(),
        k = this.size,
        rise = 0.16 + 0.05 * r() + (r() < 0.04 ? 0.08 : 0),
        lift = low ? 0.08 : rise
      this.seed = r() * 0.98
      const ring = [
        [0, 0.86, 0, 0.62],
        [0.84, 0.98, lift * 0.8, 1],
        [0.87, 1.1, lift, 1.13],
        [1, 1.1, lift, 1.02],
        [1, 1.1, lift, 0.62],
        [1, 0.74, lift, 0.34]
      ]
      for (const [v, s, up, f] of ring) {
        const face = f < 0.7 && v === 1
        for (let i = 0; i <= N; i++) {
          const g = (i / N) * PI,
            p = C(g),
            h = S(g),
            q = R * s,
            o = h * q * 0.98 + up + 0.06,
            yy = mix(a, b, v),
            zz = mix(d, e, v)
          this.vert(
            x + jog + skew * (v - 0.5) - p * q,
            yy + dz * o,
            zz - dy * o,
            face ? -p * 0.2 : -p,
            face ? dy + 0.1 * h : h * dz,
            face ? dz : -h * dy,
            c,
            t * f * (face ? 1 : 1 - 0.2 * Math.abs(p)),
            i / N,
            v
          )
        }
      }
      for (const m of [0, 1, 2, 4])
        for (let i = 1; i <= N; i++) {
          const v = k + (m + 1) * (N + 1) + i,
            W = N + 1
          this.i.push(v - W - 1, v, v - W, v - W - 1, v - 1, v)
        }
    }
    const pan = (x, d) => {
      const e = Math.min(d1 + 0.12, d + dd * 1.06),
        { a, b, dy, dz } = slab(x, d, e),
        c = hue(this.pick(palette)),
        t = 0.62 + 0.26 * r(),
        k = this.size,
        lift = 0.1 + 0.04 * r(),
        M = 4
      this.seed = 1 + r() * 0.98
      for (const [v, up, f] of [
        [0, 0, 0.62],
        [1, lift, 1.06],
        [1, lift, 0.5],
        [1, -0.12, 0.4]
      ])
        for (let i = 0; i <= M; i++) {
          const s = (i / M) * 2 - 1,
            h = s * s * 0.34 - 0.1,
            face = f <= 0.5,
            o = h + up,
            g = -s * 0.55,
            l = Math.hypot(1, g)
          this.vert(
            x + s * w * 0.5,
            mix(a, b, v) + dz * o,
            mix(d, e, v) - dy * o,
            face ? 0 : g / l,
            face ? dy : dz / l,
            face ? dz : -dy / l,
            c,
            t * f * (1 - 0.12 * (1 - s * s)),
            i / M,
            v
          )
        }
      for (const m of [0, 2])
        for (let i = 1; i <= M; i++) {
          const v = k + (m + 1) * (M + 1) + i,
            W = M + 1
          this.i.push(v - W - 1, v, v - W, v - W - 1, v - 1, v)
        }
    }
    const ending = x => {
      const { b, dy, dz } = slab(x, d1 - 0.6, d1),
        R = w * 0.35,
        c = blend(this.pick(palette), 0x8f9c9b, 0.45),
        g = 0.94 + 0.14 * r()
      this.seed = 1 + r() * 0.98
      // A moulded face square to the slope: raised rim, sunk field, a button.
      this.within(
        x,
        b + dz * 0.27 + dy * 0.2,
        d1 - dy * 0.27 + dz * 0.2,
        [H + Math.atan2(-dy, dz), 0, 0],
        () =>
          this.lathe(
            c,
            0,
            0,
            0,
            [
              [R, -0.55],
              [R, 0.0],
              [R, 0.0],
              [R * 0.94, 0.07],
              [R * 0.76, 0.07],
              [R * 0.68, -0.02],
              [R * 0.42, 0.0],
              [R * 0.3, 0.09],
              [0, 0.13]
            ],
            { seg: 14, shade: [0.55, 0.8, 0.95, 1.22, 1.12, 0.56, 0.72, 1.05, 1.2].map(f => f * g) }
          )
      )
    }
    const drip = x => {
      const c = blend(this.pick(palette), 0x7f8f90, 0.25),
        f = 0.86 + 0.2 * r()
      this.seed = 1 + r() * 0.98
      this.sheet(
        6,
        3,
        (i, j) => {
          const s = (i / 6) * 2 - 1,
            q = j / 3,
            edge = (1 - Math.abs(s) ** 1.6) * 0.72 + 0.1
          return [
            x + s * w * 0.4,
            y(x, d1) + s * s * 0.26 - 0.02 - q * edge,
            d1 + 0.12 + 0.05 * q - 0.05 * s * s,
            c,
            f * (q < 0.1 ? 1.15 : 0.94 - 0.16 * q),
            i / 6,
            q
          ]
        },
        { two: true, toward: [0, 0, 1] }
      )
    }
    // Shadows come from one plain sheet under the tiles, never from here.
    this.quiet(() =>
      this.as(K.tile, () => {
        for (let i = 0; i <= cols; i++)
          for (let j = 0; j < rows; j++) {
            const d = d0 + j * dd,
              x = x0 + i * w
            if (i < cols && !skip?.(x + w / 2, d + dd / 2)) pan(x + w / 2, d)
            if ((i || first) && (i < cols || last) && !skip?.(x, d + dd / 2))
              cover(x, d, caps && j === rows - 1)
          }
        if (caps)
          for (let i = 0; i <= cols; i++) {
            if ((i || first) && (i < cols || last) && !skip?.(x0 + i * w, d1 - 0.4)) ending(x0 + i * w)
            if (i < cols && !skip?.(x0 + (i + 0.5) * w, d1 - 0.4)) drip(x0 + (i + 0.5) * w)
          }
      })
    )
    this.seed = old
    return this
  }
  // Strokes on a 10 by 10 square, brushed as tapering ribbons.
  brush(c, strokes, s, lift = 0.02) {
    return this.as(K.plain, () => {
      for (const pts of strokes) {
        const n = pts.length,
          k = this.size,
          col = hue(c)
        pts.forEach(([x, y], i) => {
          const a = pts[Math.max(0, i - 1)],
            b = pts[Math.min(n - 1, i + 1)],
            dx = b[0] - a[0],
            dy = b[1] - a[1],
            l = Math.hypot(dx, dy) || 1,
            w = (i === n - 1 && n > 2 ? 0.24 : i ? 0.46 : 0.58) * (1 + 0.1 * S(x * 3 + y))
          for (const e of [-1, 1])
            this.vert((x - 5 - ((e * dy) / l) * w) * s, (5 - y - ((e * dx) / l) * w) * s, lift, 0, 0, 1, col)
          if (i) {
            const v = k + i * 2
            this.i.push(v - 2, v + 1, v - 1, v - 2, v, v + 1, v - 2, v - 1, v + 1, v - 2, v + 1, v)
          }
        })
      }
    })
  }
}
// Sky visibility in a coarse grid. Eaves, rooms and every jar share it.
// lamp-shade.mjs asks the same cells what stands in the way of the lamps.
// Two answers: with the first `walls` parts alone, and with all of them.
const grid = yard
export function openness(parts, walls = parts.length) {
  const [nx, ny, nz] = grid.n,
    [lx, ly, lz] = grid.lo,
    s = grid.s,
    fill = new Float32Array(nx * ny * nz),
    sy = nx,
    sz = nx * ny,
    dim = v => Math.exp(-1.3 * v)
  let house
  for (const [part, { p, i: ix }] of parts.entries()) {
    if (part === walls) house = fill.map(dim)
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3,
        b = ix[t + 1] * 3,
        c = ix[t + 2] * 3
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2],
        vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2]
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx),
        n = Math.max(1, Math.ceil(Math.sqrt(area) / (s * 0.5))),
        w = area / (n * n * s * s)
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          let g = (i + 0.5) / n,
            h = (j + 0.5) / n
          if (g + h > 1) {
            g = 1 - g
            h = 1 - h
          }
          const X = Math.floor((p[a] + ux * g + vx * h - lx) / s),
            Y = Math.floor((p[a + 1] + uy * g + vy * h - ly) / s),
            Z = Math.floor((p[a + 2] + uz * g + vz * h - lz) / s)
          if (X >= 0 && Y >= 0 && Z >= 0 && X < nx && Y < ny && Z < nz) fill[X + Y * sy + Z * sz] += w
        }
    }
  }
  const all = fill.map(dim)
  return [house ?? all, all]
}
export function lightVolume(through) {
  const [nx, ny, nz] = grid.n,
    count = nx * ny * nz,
    sy = nx,
    sz = nx * ny,
    sum = new Float32Array(count * 4),
    V = new Float32Array(count),
    step = [1, sy, sz],
    dim = grid.n,
    M = 26
  for (let q = 0; q < M; q++) {
    const y = 1 - (2 * (q + 0.5)) / M,
      a = q * 2.399963,
      h = Math.sqrt(1 - y * y),
      d = [h * C(a), y, h * S(a)],
      away = y > 0 ? 1 : 0.55
    let m = 0
    for (const k of [1, 2]) if (Math.abs(d[k]) > Math.abs(d[m])) m = k
    const e = (m + 1) % 3,
      g = (m + 2) % 3,
      dir = Math.sign(d[m]),
      se = d[e] / Math.abs(d[m]),
      sg = d[g] / Math.abs(d[m]),
      fe = Math.floor(se),
      fg = Math.floor(sg),
      we = se - fe,
      wg = sg - fg,
      N = dim[m],
      E = dim[e],
      G = dim[g],
      // What leaves the layer before, with open sky all round it. A cell is
      // asked by four others, so its light is worked out only once.
      wide = E + 3,
      from = new Float64Array(wide * (G + 3)).fill(away),
      [dx, dy, dz] = d
    for (let l = 0; l < N; l++) {
      const i = dir > 0 ? N - 1 - l : l
      for (let k = 0; k < G; k++) {
        let o = i * step[m] + k * step[g],
          r = (k + fg + 1) * wide + fe + 1
        for (let j = 0; j < E; j++, o += step[e], r++) {
          const v =
            (from[r] * (1 - we) + from[r + 1] * we) * (1 - wg) +
            (from[r + wide] * (1 - we) + from[r + wide + 1] * we) * wg
          V[o] = v
          const w = o * 4
          sum[w] += v * dx
          sum[w + 1] += v * dy
          sum[w + 2] += v * dz
          sum[w + 3] += v
        }
      }
      for (let k = 0; k < G; k++) {
        let o = i * step[m] + k * step[g],
          r = (k + 1) * wide + 1
        for (let j = 0; j < E; j++, o += step[e], r++) {
          const t = through[o]
          from[r] = V[o] * t + 0.17 * (1 - t)
        }
      }
    }
  }
  // Blocked cells borrow from open neighbours; a wall must not shade itself.
  const data = new Uint8Array(count * 4),
    near = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1]
    ]
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const o = x + y * sy + z * sz,
          a = [0, 0, 0, 0]
        let w = 0
        const take = (k, g) => {
          for (let c = 0; c < 4; c++) a[c] += sum[k * 4 + c] * g
          w += g
        }
        take(o, through[o] > 0.6 ? 1 : 0.02)
        if (through[o] <= 0.6)
          for (const [i, j, k] of near) {
            const X = x + i,
              Y = y + j,
              Z = z + k
            if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue
            const n = X + Y * sy + Z * sz
            if (through[n] > 0.6) take(n, sum[n * 4 + 3] / M)
          }
        for (let c = 0; c < 3; c++) data[o * 4 + c] = Math.round(255 * clamp((a[c] / w / M) * 3 * 0.5 + 0.5))
        data[o * 4 + 3] = Math.round(255 * clamp(a[3] / w / M))
      }
  const t = new T.Data3DTexture(data, nx, ny, nz)
  t.format = T.RGBAFormat
  t.type = T.UnsignedByteType
  t.minFilter = t.magFilter = T.LinearFilter
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}
const vec = a => `vec3(${a.map(v => v.toFixed(3)).join(',')})`
// One 256 KiB table shared by the timber, roof, garden ware and chalk.
// Look up lattice values with cubic weights, avoiding expansion of a
// four-way hash at every noise call in this relatively large shader.
function pigments() {
  const n = 512,
    a = new Uint8Array(n * n),
    r = random(72154)
  for (let i = 0; i < a.length; i++) a[i] = Math.floor(r() * 256)
  const t = new T.DataTexture(a, n, n, T.RedFormat)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.minFilter = t.magFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
const lib =
  relayGLSL +
  awningGLSL +
  `precision highp sampler3D;
${shadeGLSL}
varying vec3 cL,cM,cT,cR;varying vec4 cS;
uniform sampler2D uGrain;uniform sampler3D uVol;uniform vec4 uSky,uCloud;uniform float uNow;uniform vec4 uLamp,uRoomA,uRoomB,uGlow;uniform vec3 uBulb[4];uniform mat3 normalMatrix;
float gH=0.,gGloss=0.,gSharp=30.,gOcc=1.,gPx=0.,gThin=0.,gRain=0.,gLamp=0.;vec3 gGlow=vec3(0.),gNormal=vec3(0.),gHall=vec3(0.),gLit=vec3(0.);
// Where a look through a pane ends: the wall it meets, its paint, the way there.
vec3 gWall=vec3(0.,0.,-1.),gPaint=vec3(0.),gWay=vec3(0.);
float ht(vec2 p){p=fract(p*vec2(.1031,.1097));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*37.7);}
float vn(vec2 p){vec2 f=fract(p);return textureLod(uGrain,(floor(p)+f*f*(3.-2.*f)+.5)/512.,0.).r;}
float fb(vec2 p){return .5*vn(p)+.31*vn(p*2.03+7.1)+.19*vn(p*4.1+3.7);}
float vf(vec2 p,float f){return mix(.5,vn(p*f),smoothstep(.8,.3,gPx*f));}
float seam(float x,float w,float f){float d=.5-abs(fract(x)-.5);return (1.-smoothstep(w-f*.5,w+f,d))*min(1.,2.6*w/f);}
// Short slanted touches of a flat brush.
float dab(vec2 w,float f){vec2 s=mat2(.86,.5,-.5,.86)*w;return .6*vf(s*vec2(.33,1.),f)+.4*vf(s*vec2(.27,1.)+9.,f*2.6);}
float cloudAt(vec2 x){
 vec2 a=x-uCloud.xy*2.66;
 float v=.49*sin(dot(a,vec2(.117,.062)))+.28*cos(dot(a,vec2(-.079,.116)))+.175*sin(dot(a,vec2(.213,.167)))+.068*sin(dot(a,vec2(.321,-.153)));
 return smoothstep(.49-uSky.w*.718,.936-uSky.w*.697,v);
}
vec3 room(vec2 uv,vec3 ray,float id){
 // A lived-in room behind the glass, traced against its own walls.
 vec3 n=normalize(cM),t=normalize(cross(vec3(0.,1.,0.),n)),d=vec3(dot(ray,t),ray.y,max(.04,-dot(ray,n)));
 float y=cL.y-2.6,cell=(uv.x-.5)*10.,k=10./d.z,side=(d.x>0.?8.-cell:8.+cell)/max(abs(d.x),1e-3);
 float fl=d.y<-1e-3?y/-d.y:99.,ce=d.y>1e-3?(17.-y)/d.y:99.,q=min(min(k,side),min(fl,ce));
 vec3 h=vec3(cell+d.x*q,y+d.y*q,d.z*q),c=vec3(.56,.43,.29);
 if(q==k){
  c=mix(c,vec3(.44,.29,.17),step(h.y,4.));
  vec2 b=abs(vec2(h.x-2.,h.y-10.))-vec2(1.7,2.5);float e=max(b.x,b.y);c=mix(c,mix(vec3(.76,.66,.46),vec3(.34,.20,.11),step(-.2,e)),step(e,0.));
  vec2 w=abs(vec2(h.x+4.,h.y-4.))-vec2(2.2,4.);c=mix(c,vec3(.33,.18,.10),step(max(w.x,w.y),0.));
  gWall=vec3(0.,0.,-1.);
 }else if(q==fl){c=vec3(.42,.29,.18);gWall=vec3(0.,1.,0.);}else if(q==ce){c=vec3(.26,.18,.12);gWall=vec3(0.,-1.,0.);}else{c*=.8;gWall=vec3(-sign(d.x),0.,0.);}
 gPaint=c*(.85+.3*id);gWay=d*q;
 return gPaint*(.66*exp(-.10*h.z)+.05);
}
// The same room with its lamp lit, the one that throws the frame of this
// window on the yard: an enamel shade with a bulb, seen past the bars. It
// lights the walls around it and leaves the ceiling to the dark.
vec3 lived(vec2 uv,vec3 ray,float id){
 room(uv,ray,id);
 vec3 n=normalize(cM),t=normalize(cross(vec3(0.,1.,0.),n)),d=vec3(dot(ray,t),ray.y,max(.04,-dot(ray,n)));
 vec3 w=(cL.x<10.7?uBulb[0]:cL.x<31.||cL.z<-71.5?uBulb[3]:uBulb[1])-cL,b=vec3(dot(w,t),w.y,clamp(-dot(w,n),1.,9.2));
 vec3 v=b-gWay;float l=max(.4,length(v)),fall=52./(l*l+7.)*(.30+.70*max(0.,dot(gWall,v)/l))*(.20+.80*smoothstep(-.16,.22,v.y/l));
 vec3 c=gPaint*mix(vec3(1.,.56,.24),vec3(1.,.72,.42),smoothstep(.2,1.6,fall))*(1.9*fall/sqrt(1.+.9*fall*fall)+.06);
 // Offset of the line of sight from the bulb, where it passes closest.
 float m=dot(b,d)/dot(d,d);vec3 o=d*m-b;
 if(m>0.&&dot(o,o)<30.){
  float e=length(o.xz),up=max(.03,1.12*d.y/length(d)),dish=1.-smoothstep(.86,1.04,length(vec2(e/1.12,(o.y+.18)/up)));
  float lid=(1.-smoothstep(-.06,.06,e-mix(1.14,.2,clamp((o.y+.18)/.72,0.,1.))))*step(-.18,o.y)*(1.-smoothstep(.8,.9,o.y));
  float bulb=(1.-smoothstep(.21,.33,length(o)))*max(dish,1.-smoothstep(-.2,-.1,o.y));
  c=mix(mix(mix(c,vec3(.05,.045,.03),lid),vec3(.98,.68,.34),dish),vec3(2.1,1.7,1.1),bulb)+vec3(1.,.62,.26)*.12/(1.+1.6*dot(o,o));
 }
 return c;
}
float hg(vec2 w,float kd,float sd){
 float v=.022*vn(w*2.6)+.007*vn(w*16.);
 if(kd==1.){vec2 r=mat2(.8,.6,-.6,.8)*w;v=.050*vn(r*.7)+.016*vn(r*3.1+4.)+.002*vn(r*13.);}
 else if(kd==3.)v=.060*vn(w*1.1+sd*19.)+.034*vn(w*3.9+sd*7.)+.010*vn(w*15.);
 else if(kd==5.)v=.040*vn(w*1.9+sd*7.)+.014*vn(w*8.);
 return v;
}
float peel(vec2 w,float y){return .72*vn(w*.20+vec2(1.3,5.7))+.20*vn(w*.63+3.)+.07*vn(w*1.9)+.07*smoothstep(9.,3.,y);}
// Printed flowers and sprigs, shared by cotton and porcelain.
float petals(vec2 p,float n,float r){float a=atan(p.y,p.x),l=length(p);return smoothstep(.05,-.03,l-r*(.62+.38*cos(a*n)))*smoothstep(r*.10,r*.24,l);}
float bloom(vec2 q,float s){
 vec2 g=q/s,i=floor(g);float o=0.;
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec2 k=i+vec2(float(x),float(y));float h=ht(k+17.),j=ht(k+3.);vec2 p=g-k-.5-.34*(vec2(h,j)-.5);float a=h*6.;p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
  o=max(o,h>.34?petals(p,5.,.36):petals(p*vec2(1.,1.5),2.,.44));}
 return o;
}
void surface(inout vec3 c){
 float kd=mod(floor(cS.z+.5),32.),sd=cS.w;vec2 q=cS.xy;vec3 n=normalize(cM),an=abs(n);
 // Bevels interpolate two face normals, so a short normal marks an arris.
 float arris=smoothstep(.95,.78,length(cM));
 vec2 w=an.y>.7?cL.xz:an.x>an.z?cL.zy+31.:cL.xy;
 gPx=max(length(dFdx(cL)),length(dFdy(cL)));float near=smoothstep(.13,.02,gPx),porous=1.;
 vec3 at=(cL+n*.95-${vec(grid.lo)})/${vec(grid.n.map(v => v * grid.s))},ins=step(vec3(0.),at)*step(at,vec3(1.));
 vec4 vol=mix(vec4(.5,.669,.5,.775),texture(uVol,at),ins.x*ins.y*ins.z);vec3 dir=vol.rgb*2.-1.;
 gOcc=clamp((vol.a+.6667*dot(dir,n))/(.775+.225*n.y),0.,1.10);
 float open=clamp(vol.a+.6667*dir.y,0.,1.);
 if(kd==1.){
  // Limewash laid on in washes: warm ochre, cool drift, soot and damp.
  float y=cL.y-1.65,big=fb(w*.13+3.1),m=fb(w*.55+11.),st=.6*vf(vec2(w.x,w.y*.05),1.7)+.4*vf(vec2(w.x+40.,w.y*.08),4.9),d=dab(w,2.),g=fb(w*.15+21.);
  c*=1.05+.11*big+.09*(d-.5)+.03*(vf(w,13.)-.5);
  c=mix(c,c*vec3(1.,.885,.69),.56*smoothstep(.45,.66,g+.14*(d-.5)));
  c*=1.-.055*smoothstep(.030,0.,abs(g+.14*(d-.5)-.47));
  c=mix(c,c*vec3(.86,.91,.97),.50*smoothstep(.5,.7,fb(w*.11+47.)));
  c=mix(c,c*vec3(.80,.72,.62),.42*smoothstep(11.,21.,y)*smoothstep(.45,.74,st));
  float low=smoothstep(10.5,4.6,y+5.*(m-.5));
  c=mix(c,c*vec3(.84,.76,.60),.60*low*(.35+.65*smoothstep(.34,.66,.5*st+.5*m)));
  c=mix(c,c*vec3(.70,.76,.50),.42*smoothstep(8.2,4.6,y+6.*(m-.5))*smoothstep(.48,.68,vn(w*.42+5.)));
  float cr=abs(fb(vec2(w.x*.40,w.y*.17)+vec2(0.,8.))-.5);c*=1.-.17*(1.-smoothstep(.0012,.0035+gPx*.12,cr))*smoothstep(.70,.82,vn(w*.15+17.))*near;
  float pe=peel(w,y),ex=smoothstep(.785,.789+gPx*.08,pe);
  if(pe>.74&&pe<.84){float lift=(peel(w+vec2(0.,.08),y+.08)-pe)*mix(7.,20.,near);c*=1.-clamp(-lift,-.12,.30)*(1.-smoothstep(0.,.035,abs(pe-.785)));}
  if(ex>0.){
   vec2 b=w/vec2(2.,.62);b.x+=.5*mod(floor(b.y),2.);float h=ht(floor(b)),j=max(seam(b.x,.03,gPx/2.),seam(b.y,.09,gPx/.62));
   vec3 br=mix(mix(vec3(.47,.36,.26),vec3(.60,.50,.38),h),vec3(.36,.29,.22),j*.8)*(.74+.40*vf(w,7.));c=mix(c,br*(.66+.34*smoothstep(.785,.83,pe)),ex);
  }
 }else if(kd==2.||kd==3.){
  float m=fb(w*.42+sd*19.),a=vf(w+sd*7.,3.4),b=vf(w+sd*3.,15.),d=dab(w+sd*13.,1.7);
  c*=.90+.24*m+.13*(a-.5)+.12*(b-.5)+.16*(d-.5);c=mix(c,c*vec3(1.06,.99,.87),smoothstep(.42,.68,vn(w*.3+sd*9.)));
  c*=1.-.15*smoothstep(.74,.86,vf(mat2(.8,.6,-.6,.8)*w+sd*2.,23.))*near;
  float cr=abs(vn(w*.8+sd*31.)-.5);c*=1.-.28*near*(1.-smoothstep(.004,.02+gPx*.3,cr))*step(.55,sd);
  c=mix(c,c*1.34+.03,arris*.55);
  float damp=smoothstep(.90,.55,gOcc)*.35+smoothstep(4.2,1.7,cL.y)*.45;
  c=mix(c,vec3(.29,.35,.12)*(.7+.6*b),clamp(damp*smoothstep(.50,.72,fb(w*.5+sd*2.+23.)),0.,.6));
 }else if(kd==4.||kd==13.){
  float bark=step(12.5,kd),st=max(length(dFdx(q)),length(dFdy(q)))/max(gPx,1e-5),cl=smoothstep(2.8,1.5,st);
  float g=mix(.5,vf(vec2(q.x*.11,q.y)+sd*31.,3.6),cl),h=mix(.5,vf(vec2(q.x*.05,q.y)+sd*17.,13.),cl),k=mix(.5,vf(vec2(q.x*.05,q.y)+sd*53.,6.),cl);
  c*=.74+.34*g+.18*h;c=mix(c,c*vec3(1.10,.99,.82),.7*smoothstep(.45,.75,fb(w*.35+sd*7.)));
  c=mix(c,vec3(dot(c,vec3(.32,.52,.16)))*vec3(1.08,1.02,.92),(.08+.34*bark)*smoothstep(.4,.75,fb(w*.3+sd*3.+9.)));
  c*=1.-(.40+.16*bark)*smoothstep(.70,.80,k)*smoothstep(.25,.06,gPx);
  vec2 kn=vec2(q.x*.17+sd*5.,q.y*.9+sd*3.);c*=1.-.26*near*cl*(1.-bark)*smoothstep(.16,.05,length((fract(kn)-.5)*vec2(3.2,1.)))*step(.6,ht(floor(kn)));
  c=mix(c,c*1.5+vec3(.045,.032,.016),arris*.6*(1.-bark));
 }else if(kd==5.){
  // Fired clay: a pale crown and lip, sooty laps, then moss in warm drifts.
  float pan=step(1.,sd);vec2 r=cL.xz+cL.y*.33;
  float a=vf(r+sd*7.,1.7),b=vf(r*1.2+sd*13.,6.),d=dab(r+sd*5.,2.2);
  c*=1.051+.14*(a-.5)+.09*(b-.5)+.09*(d-.5);
  c*=1.-.42*(1.-pan)*smoothstep(.30,.5,abs(q.x-.5));
  c+=vec3(.137,.156,.152)*(1.-pan)*(1.-smoothstep(.036,.174,abs(q.x-.372)))*(.31+.69*smoothstep(.06,.57,q.y))*(.60+.55*d);
  c=mix(c,c*vec3(.74,.90,1.10),.7*smoothstep(.5,.7,fb(cL.xz*.13+31.)));
  c=mix(c,c*vec3(1.16,1.06,.88),.6*smoothstep(.47,.66,fb(cL.xz*.11+2.)));
  // Moss tints whole tiles; two warm drifts sit where the picture has them.
  vec2 m1=(cL.xz-vec2(17.,-71.))*vec2(.085,.16),m2=(cL.xz-vec2(37.,-57.))*vec2(.13,.11);
  float mo=fb(cL.xz*.10+8.)*.78+.44*exp(-dot(m1,m1))+.235*exp(-dot(m2,m2))+.12*(fract(sd*5.3)-.5)+.064*(a-.5);
  c=mix(c,mix(vec3(.497,.372,.093),vec3(.97,.76,.34),.30+.25*d+.35*q.y)*(.45+.53*dot(c,vec3(2.))),.81*smoothstep(.528,.747,mo));
  float crown=1.-smoothstep(.072,.29,abs(q.x-.441));
  c*=mix(.89,1.19,crown*(1.-pan));
  c+=vec3(.192,.144,.08)*(1.-pan)*smoothstep(.73,.81,q.y)*crown*smoothstep(.43,.73,mo+.11*d);
  c=mix(c,vec3(.60,.64,.57),.09*smoothstep(.62,.80,vf(r+3.,1.3)*.6+b*.4));
 }else if(kd==6.){
  vec3 ray=normalize(cR);float id=fract(sd);
  vec3 N=normalize(n+.018*vec3(vn(w*.55+id*20.)-.5,vn(w*.5+id*9.)-.5,vn(w*.6+id*31.)-.5)),R=reflect(ray,N);
  c=room(q,ray,id);
  if(sd<1.5){
   float up=R.y+.03,sky=smoothstep(0.,.03,up-.045*vn(vec2(atan(R.x,R.z)*9.,2.))-.02*vn(vec2(atan(R.x,R.z)*31.,7.)));
   vec3 far=mix(vec3(.74,.93,.95),vec3(.17,.46,.66),clamp(up*2.1,0.,1.));
   far=mix(far,vec3(1.04,1.03,1.),.75*smoothstep(.51,.68,fb(vec2(R.x*2.6,R.y*5.)/(abs(R.z)*.6+.4)+id*.4+3.)));
   far=mix(vec3(.16,.30,.17),far,sky);float fr=.30+.66*pow(1.-clamp(-dot(ray,N),0.,1.),4.);
   gGlow=far*fr;c*=1.-fr;gGloss=.9;gSharp=260.;
  }
  gGlow+=c*(sd<1.5?vec3(.36):vec3(.34,.24,.15));c*=.5;porous=0.;
  float lit=cL.x<10.7?uGlow.y:cL.x<31.||cL.z<-71.5?uGlow.x:uGlow.z;
  if(lit>0.)lampOwn+=lived(q,ray,id)*lit;
 }else if(kd==7.){
  c*=.88+.12*vf(w+sd*9.,3.)+.12*vf(w,14.);gGloss=.42;gSharp=42.;porous=.15;
 }else if(kd==8.){
  // Fine plaits are drawn large and scaled down, so the plait has its own
  // footprint: it fades to its mean before a strand gets as thin as a pixel.
  float e=max(length(dFdx(q)),length(dFdy(q))),g=e/.26,seen=smoothstep(.8,.25,g);
  vec2 b=q/vec2(.42,.26);float p=mod(floor(b.x)+floor(b.y),2.),t=.5+.5*sin(3.1416*fract(p>.5?b.x:b.y)*2.-1.57);
  c*=mix(.93,.52+.62*t,seen)*(.86+.28*vf(q+3.,2.));gH+=.04*t*near*seen*min(1.,gPx/max(e,1e-5));
 }else if(kd==9.){
  float u=q.x-.5,f=fwidth(q.x),vein=1.-smoothstep(.015,.05+f,abs(u)),rib=seam(q.y*5.-abs(u)*3.2,.07,fwidth(q.y)*5.);
  c*=.78+.40*q.y+.16*(sd-.5);c=mix(c,c*1.3+.02,smoothstep(.4,.08,f)*(.6*vein+.24*rib));
  c=mix(c,mix(vec3(.72,.30,.06),vec3(.80,.55,.10),sd)*(.7+.4*q.y),uSky.z*smoothstep(.15,.6,sd+uSky.z*.6));
  gThin=1.;porous=.3;gGloss=.10;gSharp=18.;
 }else if(kd==10.||kd==23.){
  c*=.93+.09*vf(q,22.)+.07*vf(q,3.);gThin=.5;
  if(kd==23.){
   float s=fract(sd*7.),p=s<.34?bloom(q,1.55):s<.67?bloom(q+3.7,1.05):max(bloom(q+9.,1.9),.55*seam(q.x*1.1,.07,gPx*1.1));
   c=mix(c,mix(vec3(.10,.27,.58),vec3(.25,.50,.80),vf(q,5.)),p*.92);
  }
 }else if(kd==12.||kd==22.){
  float a=vf(w,2.4);c*=.92+.10*a+.06*vf(w,17.);gGloss=.60;gSharp=85.;porous=0.;
  if(kd==22.){float p=bloom(q+sd*9.,.62);c=mix(c,mix(vec3(.07,.20,.50),vec3(.20,.42,.76),a),p*.9);}
 }else if(kd==14.){
  float r=length(q);c*=.80+.16*sin(r*24.+4.*vn(q*3.+sd*40.))*smoothstep(.10,.03,gPx)+.24*vf(q+sd*30.,4.);
  float a=atan(q.x,q.y)+sd*20.;c*=1.-.45*near*smoothstep(.93,1.,vn(vec2(a*2.3,1.+sd*9.)))*smoothstep(.1,.5,r);c*=1.-.25*smoothstep(.86,1.,r);
 }else if(kd==15.){
  float m=fb(w*.4+7.),a=vf(w,3.4),b=vf(w,21.);c*=.86+.24*m+.09*(a-.5)+.12*(b-.5);c=mix(c,c*vec3(.70,.70,.56),.5*smoothstep(.5,.75,vf(vec2(w.x,w.y*.12),2.1))*(1.-step(.7,n.y)));
 }else if(kd==16.){
  c*=.84+.30*vf(w,9.);gGloss=.26;gSharp=26.;porous=.3;
 }else if(kd==17.){
  vec2 b=cL.xz/vec2(2.6,2.6);b.x+=.5*mod(floor(b.y),2.);float h=ht(floor(b)),j=max(seam(b.x,.025,gPx/2.6),seam(b.y,.025,gPx/2.6));
  c*=(.78+.3*h)*(.84+.32*fb(w*.7));c=mix(c,c*.42,.8*j);
 }else if(kd==18.){
  c*=.90+.16*vf(w,2.)+.08*vf(vec2(w.x,w.y*.2),12.);c=mix(c,c*vec3(1.1,1.35,1.5)+.02,.22*smoothstep(.58,.78,fb(w*.6+3.)));
  // Loose flakes of gold on the red paper only.
  if(c.r>c.g*2.){vec2 k=w*3.4,i=floor(k),f=fract(k)-.5;float h=ht(i+5.),a=h*19.;f-=.3*(vec2(ht(i+2.),ht(i+9.))-.5);f=mat2(cos(a),sin(a),-sin(a),cos(a))*f;c=mix(c,vec3(.80,.52,.16),near*step(.45,h)*smoothstep(.02,-.01,length(f*vec2(1.,1.9))-.03-.09*fract(h*7.)));}
  porous=.6;
 }else if(kd==19.){
  c*=.80+.30*vf(vec2(q.x*.12,sd*40.),4.)+.18*vf(vec2(q.x*.3,sd*70.),14.);gThin=.45;porous=.5;
  // The blind hangs in front of the lit window of the wing: bamboo lets the
  // light through, strongest on the line to the bulb, down to its frame.
  if(uGlow.z>0.&&cL.x>28.5&&cL.x<31.3&&cL.z>-65.5&&cL.z<-53.&&cL.y>10.){
   vec2 a=abs(cL.zy-vec2(-59.2,12.7))-vec2(4.6,4.1),g=cL.zy-vec2(-57.6,13.6);
   lampOwn+=c*vec3(1.,.56,.22)*uGlow.z*(1.-smoothstep(-.5,.9,max(a.x,a.y)))*(.22+.62*exp(-.05*dot(g,g)));
  }
 }else if(kd==20.){
  // The green back window of the hall is daylight. The flame on the altar
  // burns day and night. An enamel lamp is off by day: a pale bulb in its
  // shade; by night the bulb is round and the enamel fades towards its rim.
  if(c.g>c.r)gGlow=c*1.5;
  else{
   bool eave=cL.z>-70.;float on=eave?uGlow.w:uGlow.x,far=distance(cL,eave?uBulb[2]:uBulb[3]);
   if(far>1.5){gGlow=c*1.5;lampOwn+=c*vec3(1.4,1.05,.7)*uGlow.x;}
   else if(far<.36){gGlow=c*.30;lampOwn+=mix(vec3(1.3,.82,.40),vec3(2.1,1.75,1.2),pow(clamp(-dot(normalize(cR),n),0.,1.),1.4))*on;}
   else{gGlow=c*.25;lampOwn+=mix(vec3(1.3,1.02,.66),vec3(.62,.36,.15),smoothstep(.34,1.16,far))*on;}
  }
 }else c*=.95+.10*vf(w,5.);
 // Rain darkens porous work and leaves a sheen. Snow lies only where the
 // light volume finds open sky above.
 if(cL.y<oilclothAt(cL.xz)-.22)open*=.12;
 gRain=uSky.x*smoothstep(.45,.85,open)*(kd==6.?0.:1.);
 c*=1.-.38*gRain*porous;gGloss=max(gGloss,.5*gRain*max(0.,n.y));gSharp=mix(gSharp,120.,gRain*.7);
 float white=uSky.y*smoothstep(.46,.68,open)*smoothstep(.16,.48,n.y+.30*(vn(w*1.3)-.5))*(kd==6.?0.:1.);
 c=mix(c,vec3(.88,.92,.98)*(.94+.08*vn(w*1.1)),smoothstep(.10,.55,white));gThin*=1.-white;gH*=near;
 // One oil lamp warms the hall and nothing outside it.
 vec3 lo=step(uRoomA.xyz,cL)*step(cL,uRoomB.xyz);float ld=distance(cL,uLamp.xyz);
 gOcc*=1.-.30*lo.x*lo.y*lo.z;
 gLamp=lo.x*lo.y*lo.z*uLamp.w/(1.+ld*ld*.020)*(.55+.45*dot(n,normalize(uLamp.xyz-cL)));
 // After dark the enamel lamp over the table takes over: bright boards below
 // it, the shadow of the table, dim beams, and the flame on the altar behind.
 if(uGlow.x>0.&&lo.x*lo.y*lo.z>.5){
  vec3 v=uBulb[3]-cL,f=uLamp.xyz-cL;float d2=dot(v,v),f2=dot(f,f);v/=sqrt(d2);
  float seen=lampSeen(cL+n*1.1).r,e=112./(d2+15.)*(.05+.95*smoothstep(-.03,.24,v.y))*(.05+.95*max(0.,dot(n,v)))*(.10+.90*seen)+.045*(.4+.6*gOcc);
  float a=5./(f2+4.)*(.25+.75*max(0.,dot(n,f)/sqrt(f2+.01)))*(1.+.10*sin(uNow*9.1+sin(uNow*3.7)*2.)),s=e+a;
  gHall=1.12*(vec3(1.,.63,.30)*e+vec3(1.,.48,.15)*a)/sqrt(1.+1.1*s*s);gLit=v;
 }
 if(kd==1.||kd==2.||kd==3.||kd==5.||kd==15.){
  float e=max(.014,gPx),h0=hg(w,kd,sd);vec2 g=vec2(hg(w+vec2(e,0.),kd,sd)-h0,hg(w+vec2(0.,e),kd,sd)-h0)/e*smoothstep(.12,.02,gPx)*(1.-.7*white);
  vec3 a=an.y>.7||an.x<=an.z?vec3(1.,0.,0.):vec3(0.,0.,1.),b=an.y>.7?vec3(0.,0.,1.):vec3(0.,1.,0.);gNormal=normalMatrix*(n-a*g.x-b*g.y);
 }
}
vec3 relief(vec3 n,vec3 p){
 if(dot(gNormal,gNormal)>0.)return normalize(gNormal);
 if(gH==0.)return n;
 vec3 dx=dFdx(p),dy=dFdy(p),a=cross(dy,n),b=cross(n,dx);float d=dot(dx,a);
 vec3 g=sign(d)*(dFdx(gH)*a+dFdy(gH)*b),r=abs(d)*n-g;return dot(r,r)>0.?normalize(r):n;
}
`
const sway = `${gustGLSL}${hangGLSL}attribute vec4 tone,skin;uniform vec4 uAir;uniform float uNow;
bool isCloth(){float k=mod(skin.z,32.);return tone.a>0.&&(k>9.5&&k<10.5||k>22.5);}
float clothId(){return fract(skin.w*7.)*6.2832;}
vec3 swayed(vec3 p){
 if(tone.a<=0.)return p;
 if(isCloth())return hung(p,tone.a,skin.x,skin.y,clothId());
 float slow=.55+.45*sin(uNow*.9+position.x*.35+position.z*.22)+.22*sin(uNow*2.1+position.y*.8),ph=skin.w*6.2832,k=mod(skin.z,32.);
 vec3 push=vec3(uAir.x,0.,uAir.y)*slow*uAir.z*.62;
 if(k>8.5&&k<9.5)push+=vec3(sin(uNow*3.1+ph),.7*sin(uNow*3.9+ph*1.7),cos(uNow*2.7+ph))*(.05+.10*uAir.z)*(.25+.75*skin.y);
 return p+push*tone.a;
}
`
const head = 'varying vec3 cL,cM,cT,cR;varying vec4 cS;\n' + sway
const body = `#include <begin_vertex>
 cL=position;cM=objectNormal;cT=tone.rgb*tone.rgb*1.4;cS=skin;transformed=swayed(transformed);
 cR=transformed-(cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix);
 if(isOrthographic)cR=-vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);`
// Screen-door fading keeps depth, so a half-hidden wall never shows its
// rafters through its own plaster. Only the mirror of the pond still shows
// it. On the page the glaze of camera/foreground.mjs takes over.
const veil = `#include <clipping_planes_fragment>
 if(opacity<.999&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>opacity)discard;`
const light = `#include <lights_fragment_end>
 {
  vec3 eye=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition),up=normalize(cM);
  // Shade stays warm and coloured; it never drops to neutral grey.
  float o=pow(gOcc,1.1);reflectedLight.indirectDiffuse*=mix(vec3(.24,.185,.155),vec3(1.),o)+vec3(.15,.085,.02)*o*(1.-o)*2.;
  vec3 sky=vec3(.8);
  #if NUM_HEMI_LIGHTS>0
  sky=hemisphereLights[0].skyColor*.55;
  #endif
  #if NUM_DIR_LIGHTS>0
  reflectedLight.directDiffuse*=mix(vec3(1.),vec3(.52,.62,.78),cloudAt(cL.xz));
  vec3 sun=directionalLights[0].direction,full=directionalLights[0].color;float nl=max(0.,dot(normal,sun));
  float lit=clamp(dot(reflectedLight.directDiffuse,vec3(1.))/max(.0001,dot(diffuseColor.rgb*full,vec3(1.))*nl*.3183),0.,1.);
  // Sun on the paving returns to walls and to the underside of the eave.
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*full*vec3(1.,.93,.79)*(.054+.115*(1.-abs(up.y))+.122*max(0.,-up.y))*o;
  if(gThin>0.){float t=pow(clamp(dot(-eye,sun)*.5+.5,0.,1.),2.);reflectedLight.directDiffuse+=diffuseColor.rgb*full*vec3(.95,1.05,.55)*gThin*(.04+.15*t)*gOcc;}
  if(gGloss>0.)reflectedLight.directDiffuse+=full*lit*gGloss*.55*pow(max(0.,dot(normal,normalize(sun+eye))),gSharp);
  #endif
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.56,.22)*gLamp*(.94+.06*sin(uNow*7.+sin(uNow*3.1)*2.));
  lampOwn+=diffuseColor.rgb*gHall*uGlow.x;
  // Glazed jars and the edge of a varnished table catch the bulb above them.
  if(gHall.r>0.)lampOwn+=gHall*uGlow.x*max(.12,gGloss)*pow(max(0.,dot(normal,normalize((viewMatrix*vec4(gLit,0.)).xyz+eye))),gSharp);
  // For the lamps of the yard: how open the place is, how much it mirrors.
  lampNook=gOcc;lampGloss=gGloss;lampRough=.012+2./gSharp;
  float rim=pow(1.-clamp(dot(normal,eye),0.,1.),4.);
  reflectedLight.indirectDiffuse+=sky*(gGlow+vec3(.75,.88,1.)*rim*gGloss*.42*gOcc*step(gThin,.5));
 }`
export function paint(shared) {
  const m = new T.MeshLambertMaterial({ side: T.FrontSide, alphaToCoverage: true, shadowSide: T.BackSide })
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared)
    s.vertexShader =
      head +
      s.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\n if(isCloth())objectNormal=hungNormal(objectNormal,position.xz,tone.a,skin.y,clothId());'
        )
        .replace('#include <begin_vertex>', body)
    s.fragmentShader =
      lib +
      s.fragmentShader
        .replace('#include <clipping_planes_fragment>', veil)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n{vec3 c=cT;surface(c);diffuseColor=vec4(diffuseColor.rgb*c,1.);}'
        )
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\nnormal=relief(normal,-vViewPosition);'
        )
        .replace('#include <lights_fragment_end>', light)
  }
  m.customProgramCacheKey = () => 'courtyard'
  return m
}
const motion = ['uAir', 'uNow', 'groundWind', 'airDrift']
// The shadow pass sways with the wind and drops every quiet part.
export function shade(shared) {
  const m = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  m.onBeforeCompile = s => {
    for (const k of motion) s.uniforms[k] = shared[k]
    s.vertexShader =
      sway +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n transformed=skin.z>31.5?vec3(0.,-900.,0.):swayed(transformed);'
      )
  }
  m.customProgramCacheKey = () => 'courtyard-shade'
  return m
}
export const uniforms = (vol, u = {}) => ({
  uGrain: { value: pigments() },
  uVol: { value: vol },
  shelterPull: { value: 0 },
  uSky: { value: new T.Vector4() },
  uCloud: u.airDrift || { value: new T.Vector4() },
  // The shared gust field; a page without weather gets a light breeze.
  groundWind: u.groundWind || { value: new T.Vector4(0.92, 0.39, 0.6, 0) },
  airDrift: u.airDrift || { value: new T.Vector4() },
  uAir: { value: new T.Vector4(1, 0, 0.35, 0) },
  uNow: { value: 0 },
  uLamp: { value: new T.Vector4(0, 0, 0, 0) },
  // Lit lamps: the hall, the west room, the wing, the lamp under the eave.
  uGlow: { value: new T.Vector4(0, 0, 0, 0) },
  // The bulbs themselves: west room, wing, below the eave, hall.
  uBulb: { value: Array.from({ length: 4 }, () => new T.Vector3()) },
  lampVeil: u.lampVeil || { value: clearShade() },
  uRoomA: { value: new T.Vector4() },
  uRoomB: { value: new T.Vector4() }
})
