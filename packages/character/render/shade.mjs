import { Vector4 } from '#three/three.module.js'
// Low-frequency, camera-independent interreflection. Sample internal spheres
// from the *deformed* mesh once per refresh. No render target, depth history,
// pose cache or view-space mask. Same occluders for all simultaneous cameras.
export function occluders(K) {
  const list = [],
    radii = [],
    balls = []
  function site(ids, r) {
    const sample = Uint16Array.from(ids, i => 3 * i)
    if (!sample.length) throw Error('缺少局部采样点')
    list.push(sample)
    radii.push(r)
    balls.push(new Vector4())
  }
  const every = (ids, n = 2) => ids.filter((_, i) => i % n === 0)
  site(
    every(
      K.regions.head.filter(i => {
        const [, y] = K.controls[i]
        return y > 1.44 && y < 1.71
      }),
      3
    ),
    0.85
  )
  for (const back of [0, 1])
    site(
      every(
        K.regions.body.filter(i => {
          const [x, y, z] = K.controls[i]
          return y > 0.31 && y < 0.72 && Math.abs(x) > 0.235 && (back ? z < -0.405 : z > -0.191)
        }),
        3
      ),
      back ? 0.39 : 0.348
    )
  for (const k of ['fore.L', 'fore.R', 'hind.L', 'hind.R']) {
    const limb = K.regions[k]
    for (const i of [0, 2, 4, 6])
      site(every(limb.slice(i * 24, i * 24 + 24)), [0.181, 0, 0.169, 0, 0.161, 0, 0.126][i])
  }
  for (let i of [1, 4, 7, 9]) site(every(K.regions.tail.slice(i * 20, i * 20 + 20)), 0.163)
  // Two sites per ear sit between the inside and outside walls. They
  // cast a broad contact shadow on the crown when the pinna folds down.
  for (const k of ['ear.L', 'ear.R']) {
    const ear = K.regions[k]
    site([...ear.slice(86, 93), ...ear.slice(247, 254)], 0.149)
    site([...ear.slice(132, 139), ...ear.slice(212, 219)], 0.129)
  }
  function update(pos, pose) {
    const width = pose['tail.unit'] ? (pose['tail.width'] ?? 100) / 100 : 1
    for (let i = 0; i < balls.length; i++) {
      const ids = list[i]
      let x = 0,
        y = 0,
        z = 0
      for (let j = 0; j < ids.length; j++) {
        const n = ids[j]
        x += pos[n]
        y += pos[n + 1]
        z += pos[n + 2]
      }
      const u = 1 / ids.length
      balls[i].set(x * u, y * u, z * u, radii[i] * (i >= 19 && i < 23 ? width : 1))
    }
  }
  return { update, balls }
}
export const vertexLight = `
 uniform vec4 balls[27];
 float shade(vec3 v,vec3 n){
   float ao=0.,accum=0.;
   for(int i=0;i<27;i++){
     vec3 d=balls[i].xyz-v;
     float scale=inversesqrt(dot(d,d)+.00004);
     float r=min(1.,balls[i].w*scale);
     float cs=dot(n,d)*scale;
     // Projected solid angle of a sphere, softened across the horizon.
     float u=clamp((cs+.49*r)/(r+.001),0.,1.);
     float blocked=r*r*max(cs,.5*r*u*u);
     ao=max(ao,blocked);accum+=blocked;
   }
   return min(.85,.66*ao+.11*min(1.22,accum));
 }
`
