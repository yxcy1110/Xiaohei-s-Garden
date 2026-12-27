// The handset and keyboard keep their input bearing during a crossing.
// The lens can lower towards the opening without turning a held direction.
import * as T from '#three/three.module.js'
import { mix, clamp, smooth, bridgeX, bridgeZ, bridgeHalf, water } from '#game/world/terrain/land.mjs'
import { spanOpening, spanCurb } from '#game/world/bridge/span.mjs'
import { K } from '#game/world/terrain/units.mjs'
const half = Math.PI / 2,
  wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
export function cameraAid(r, target, base, dt, hard, sip = 0) {
  const x = target.x * K - bridgeX,
    z = target.z * K - bridgeZ
  // When leaving on the far side the viewing ray still passes through the
  // arch long after the swimmer is in sunlight. Wait for the lens as well.
  const side = r.side ?? (Math.sin(r.yaw) > 0.001 ? 1 : -1),
    beyond = -x * side
  // A low dry ledge beside a pier is outside the swimmable opening.
  // Do not pull a short lens through the masonry to show the arch.
  const pier =
    smooth(13, 17, Math.abs(z)) *
    smooth(bridgeHalf + 1.6, bridgeHalf + 5.5, Math.abs(x)) *
    smooth(water - 0.19, water + 0.24, base * K)
  const portal =
    (1 - pier) *
    smooth(34, 14.6, Math.abs(x)) *
    smooth(26.6, 16.9, Math.abs(z)) *
    smooth(4.63, 0.41, base * K)
  if (portal > 0.86) r.inTunnel = true
  const exit = r.inTunnel
    ? smooth(8, 14, beyond) *
      smooth(53, 33.8, beyond) *
      smooth(25, 15, Math.abs(z)) *
      smooth(8.6, 3.29, base * K)
    : 0
  const near = Math.max(portal, exit)
  if (!near) {
    r.freeArch = false
    r.inTunnel = false
  }
  // Zoomed-out or explicitly orbited shots keep the photographer's angle.
  const want = r.freeArch ? 0 : near * smooth(57, 19, r.zoom) * (1 - sip)
  if (r.side == null && want > 0) r.side = side
  const next = mix(r.assist || 0, want, hard ? 1 : 1 - Math.exp(-dt * 6.68))
  const f = (r.assist = hard || !sip ? next : clamp(next, r.assist - 0.96 * dt, r.assist + 0.96 * dt))
  if (f < 0.0005 && want === 0) r.side = null
  const heading = wrap((r.side || 1) * half - r.yaw)
  const yaw = (r.viewYaw = wrap(r.yaw + heading * f))
  const angle = (r.viewPitch = mix(r.angle, clamp(0.114 + r.angle * 0.084, 0.045, 0.186), f))
  return { f, yaw, angle, pass: smooth(17, 35, beyond) * f }
}
export function releaseAid(r) {
  if (r.assist > 0.001) {
    r.freeArch = true
    r.yaw = r.viewYaw
    r.angle = r.viewPitch
    if (r.sipping < 0.01) r.zoom = Math.min(r.zoom, r.distance / K)
    r.assist = 0
    r.side = null
  }
}
// Only show a soft locator through solid masonry in a distant view.
// The mark shares the live silhouette, excludes the submerged body and
// is neither a hole in the arch nor a second physics/skinning pass.
export function underpass(cat) {
  const amount = { value: 0 }
  const sig = new T.Mesh(
    cat.mesh.geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthFunc: T.GreaterDepth,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: { amount },
      vertexShader: `
  varying float rim,y;
  void main(){
   vec4 p=modelViewMatrix*vec4(position,1.);
   rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz)));
   y=(modelMatrix*vec4(position,1.)).y;
   gl_Position=projectionMatrix*p;
  }`,
      fragmentShader: `
  uniform float amount;
  varying float rim,y;
  void main(){
   if(y<${water.toFixed(4)})discard;
   gl_FragColor=vec4(mix(vec3(.109,.165,.18),vec3(1.,.865,.43),smoothstep(.416,1.,rim)),amount*(.396+.55*rim));
  }`
    })
  )
  sig.name = '拱影 · 位置提示'
  sig.renderOrder = 66
  sig.visible = false
  sig.raycast = () => {}
  cat.mesh.add(sig)
  return (camera, visible) => {
    const pos = cat.display.centre
    sig.visible = false
    if (
      !visible ||
      pos.y * K > 3.5 ||
      Math.abs(pos.x * K - bridgeX) > 56 ||
      Math.abs(pos.z * K - bridgeZ) > 33
    )
      return
    const A = camera.position
    const hx = pos.x * K,
      hy = (pos.y + 1.765) * K,
      hz = pos.z * K
    // Fit a short ray against the analytical arch, using the same profile
    // as the masonry. Only obstructed fragments are tinted by GreaterDepth.
    const l = Math.hypot(A.x - hx, A.y - hy, A.z - hz),
      n = Math.max(1, Math.ceil(l / 0.87))
    let blocked = 0
    for (let j = 2; j < n; j++) {
      const t = j / n,
        x = mix(hx, A.x, t) - bridgeX,
        z = mix(hz, A.z, t),
        y = mix(hy, A.y, t)
      if (Math.abs(x) > bridgeHalf || Math.abs(z - bridgeZ) > 34 || y > spanCurb(z) + 0.6) continue
      if (y < 11.8 && Math.abs(z - bridgeZ) < spanOpening(y)) continue
      blocked += 0.21
    }
    amount.value = Math.min(0.942, blocked)
    sig.visible = blocked > 0
  }
}
