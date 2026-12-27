import { BufferAttribute, DynamicDrawUsage } from '#three/three.module.js'
import { GLTFLoader } from '#three/GLTFLoader.js'
import { embeddedBytes } from '#platform/dom.mjs'
import { verify } from './binding.mjs'
import { makeKernel } from './kernel.mjs'

// Both editors and the game operate on a writable clone. The original skin is
// used only for bind matrices and its base texture. Never skin the clone twice.
export async function loadKitten() {
  const gltf = await new GLTFLoader().parseAsync(embeddedBytes('glb').buffer, '')
  const source = gltf.scene.getObjectByName('Kitten'),
    K = gltf.asset.extras?.KittenBind
  const ao = embeddedBytes('shadow')
  if (
    !source?.material?.map ||
    source.skeleton?.bones?.length !== 17 ||
    source.geometry.getAttribute('position').count !== ao.length
  )
    throw Error('模型载入不完整')
  source.visible = false
  const meshGeo = source.geometry.clone()
  // Checked before there is a kernel, so against the plain loop.
  const rest = meshGeo.getAttribute('position').array.slice(),
    error = verify(K, rest, source.skeleton).restError
  const kernel = makeKernel(K, meshGeo.index.array)
  if (kernel)
    for (const name of ['position', 'normal']) {
      kernel[name].set(meshGeo.getAttribute(name).array)
      meshGeo.setAttribute(name, new BufferAttribute(kernel[name], 3))
    }
  const posAttr = meshGeo.getAttribute('position').setUsage(DynamicDrawUsage),
    pos = posAttr.array
  meshGeo.getAttribute('normal').setUsage(DynamicDrawUsage)
  meshGeo.setAttribute('cavity', new BufferAttribute(ao, 1, true))
  return { source, K, meshGeo, posAttr, pos, rest, error, kernel }
}
