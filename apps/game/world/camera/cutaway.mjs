// Only the line between the camera and the kitten is clear. Perspective,
// parallel and transitional projections all use the clip-space denominator.
// Depth shadow materials are left intact, including on the piers.
import { Vector3, Vector4 } from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { clamp, mix, smooth } from '#game/world/terrain/land.mjs'
import { courtY } from '#game/world/terrain/valley.mjs'
import { besideSpan, bodyPoints, spanCover } from './span-view.mjs'
const declarations = 'varying vec4 vCutPoint; varying vec2 vCutHeight;\n'
const reveal = `
 if(cutParams.y>0.001 && dot(cameraPosition-cutFrom,cameraPosition-cutFrom)<.01){
  float w=max(.001,vCutPoint.w*cutParams.x);
  float d=length((vCutPoint.xy/w-cutAt.xy)*vec2(.97,.87));
  float radius=cutAt.w*(1.+.105*cutParams.w);
  #ifdef CUT_STONES
  // The stones give way one by one instead of along a circle. The bed below
  // the joints goes first, or it would show where a stone is gone.
  radius*=abs(vKind-3.)<.5?1.5:.82+.66*fract(vTone.a*23.7);
  #endif
  float mask=(1.-smoothstep(radius,radius*1.323,d))*smoothstep(.46,2.07,vCutPoint.z-cutAt.z)*cutParams.y;
  // The foreground can clear a bridge post, never the stone
  // supporting a paw. View-space z alone also selects the floor
  // at shallow angles and used to open speckled holes to the pond.
  float support=smoothstep(.55,.85,vCutHeight.y);
  // The well is batched with paving at one level. Only protect its floor.
  float h=vCutHeight.x-cutParams.z;
  mask*=mix(smoothstep(.42+support*1.87,1.71+support*1.96,h),smoothstep(.09,.49,h),cutParams.w);
  float hash=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  if(mask>hash)discard;
 }`
export function cutaway() {
  const at = new Vector4(),
    from = new Vector4(),
    view = { value: at },
    source = { value: from }
  // rail: bridge posts and moss, stone: its solid masonry, props: the yard.
  const layers = { rail: new Vector4(), stone: new Vector4(), props: new Vector4() }
  const right = new Vector3()
  function add(meshes, layer = 'props') {
    const group = new Set(),
      params = { value: layers[layer] }
    for (const m of meshes) {
      const mat = m.material
      if (group.has(mat) || mat.userData.cutaway) continue
      group.add(mat)
      mat.userData.cutaway = true
      const compile = mat.onBeforeCompile,
        key = mat.customProgramCacheKey()
      mat.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer)
        if (
          !shader.vertexShader.includes('#include <project_vertex>') ||
          !shader.fragmentShader.includes('#include <alphatest_fragment>')
        )
          return
        Object.assign(shader.uniforms, { cutAt: view, cutFrom: source, cutParams: params })
        shader.vertexShader =
          declarations +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            '#include <project_vertex>\n vCutPoint=vec4(mvPosition.xyz,gl_Position.w); vCutHeight=vec2(dot(viewMatrix[1].xyz,mvPosition.xyz)+cameraPosition.y,dot(viewMatrix[1].xyz,normalize(normalMatrix*normal)));'
          )
        shader.fragmentShader =
          (layer === 'stone' ? '#define CUT_STONES\n' : '') +
          declarations +
          'uniform vec4 cutAt,cutParams;uniform vec3 cutFrom;\n' +
          shader.fragmentShader.replace(
            '#include <alphatest_fragment>',
            reveal + '\n #include <alphatest_fragment>'
          )
      }
      mat.customProgramCacheKey = () => key + (layer === 'stone' ? '-stones' : '-sight')
    }
  }
  // The lens looks over the curb by itself. The masonry opens only where that
  // isn't enough. Paws behind a curb are natural and leave every stone in place.
  function covered(camera, centre) {
    const beside = besideSpan(centre.x, centre.z)
    if (!beside) return 0
    const body = bodyPoints(centre, right.setFromMatrixColumn(camera.matrixWorld, 0))
    return beside * smooth(0.36, 0.7, spanCover(body, camera.position))
  }
  // Seconds behind stone, and how far it has opened. A pier that sweeps past or
  // a lens on its way over the bridge must not flash a hole.
  let hidden = 0,
    ajar = 0
  function update(camera, cat, wide, delta = Infinity) {
    const v = cat.mesh.geometry.boundingSphere.center,
      d = cat.display.centre
    at.set(v.x, v.y, v.z, 1).applyMatrix4(cat.mesh.matrixWorld)
    const cover = wide < 0.36 ? covered(camera, at) : 0
    hidden = clamp(hidden + (cover ? delta : -2 * delta), 0, 1)
    ajar = mix(ajar, cover * smooth(0.35, 0.8, hidden), 1 - Math.exp(-8 * delta))
    at.applyMatrix4(camera.matrixWorldInverse)
    from.copy(camera.position)
    const m = camera.projectionMatrix.elements
    const k = 1 / Math.max(0.001, at.z * m[11] + m[15])
    const low = smooth(6.2, 3.4, d.y * K),
      front = smooth(1.0, 0.42, wide),
      stone = ajar * smooth(0.36, 0.06, wide)
    at.w = K * (1.46 + 0.13 * low)
    layers.rail.set(k, Math.max((1 - low) * front, stone), cat.display.support * K, 0)
    layers.stone.set(k, stone, cat.display.support * K, 0)
    layers.props.set(k, front, Math.max(courtY, cat.display.support * K), 1)
  }
  return { add, update }
}
