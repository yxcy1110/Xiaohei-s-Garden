import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { sound } from '#game/audio/sound.mjs'
import { Bank } from '#game/audio/bank.mjs'
import { RATE } from '#game/audio/dsp.mjs'

// Hold the device promise open while changing activation, pause and volume.
// No browser, real audio device, synthesis thread or input events here.
function fixture(t, allowed = true) {
  const activation = { isActive: true }
  const devices = [],
    routes = [],
    output = Promise.withResolvers()
  const loads = t.mock.method(Bank.prototype, 'load', () => {})
  const node = () => ({
    connect: to => to,
    gain: { setTargetAtTime() {} },
    pan: {},
    frequency: {},
    type: '',
    Q: {},
    delayTime: {},
    threshold: {},
    knee: {},
    ratio: {},
    attack: {},
    release: {}
  })
  class Context {
    state = 'running'
    currentTime = 0
    createGain = node
    createDynamicsCompressor = node
    createDelay = node
    createBiquadFilter = node
    createStereoPanner = node
    constructor(options) {
      this.options = options
      this.target = options?.sinkId ?? ''
      devices.push(this)
    }
    get sinkId() {
      return this.target
    }
    async setSinkId(id) {
      routes.push(id)
      await output.promise
      this.target = id
    }
    async suspend() {
      this.state = 'suspended'
    }
    async resume() {
      this.state = 'running'
    }
    async close() {
      this.state = 'closed'
    }
  }
  const globals = {
    AudioContext: Context,
    isSecureContext: true,
    document: {
      hasFocus: () => true,
      addEventListener() {},
      featurePolicy: { allowsFeature: () => allowed }
    },
    navigator: { userActivation: activation },
    addEventListener() {}
  }
  for (const [key, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (before) Object.defineProperty(globalThis, key, before)
      else delete globalThis[key]
    })
  }
  const world = {}
  return { api: sound(world, false), world, activation, devices, routes, output, loads }
}

const preferred = { latencyHint: 'balanced', sampleRate: RATE }

test('没有激活或总音量为零不唤醒，策略不允许选择输出时直接用原设备', t => {
  const { api, activation, devices, routes } = fixture(t, false)
  activation.isActive = false
  api.set('on', true)
  activation.isActive = true
  api.set('master', 0)
  api.set('on', true)
  assert.equal(devices.length, 0)
  api.set('master', 75)
  api.set('on', true)
  assert.deepEqual(
    devices.map(d => d.options),
    [preferred]
  )
  assert.deepEqual(routes, [])
  assert.ok(api.live)
})

test('默认输出接通前音频时钟暂停，接通时已静音就不恢复', async t => {
  const { api, devices, routes, output } = fixture(t)
  api.set('on', true)
  api.set('on', true)
  assert.deepEqual(
    devices.map(d => d.options),
    [{ ...preferred, sinkId: { type: 'none' } }]
  )
  assert.deepEqual(routes, [''])
  assert.equal(api.info().context, 'suspended')
  api.set('on', false)
  output.resolve()
  await setImmediate()
  assert.equal(api.info().context, 'suspended')
  api.set('on', true)
  assert.ok(api.live)
  assert.equal(devices.length, 1)
})

test('暂停后没有绘制也要记录静音，再恢复时不能卡在暂停的设备上', async t => {
  const { api, world, output } = fixture(t)
  api.set('on', true)
  world.paused = true
  output.resolve()
  await setImmediate()
  assert.equal(api.info().live, false)
  world.paused = false
  api.set('master', 75)
  assert.ok(api.live)
})

for (const expired of [false, true])
  test('默认输出被拒绝，' + (expired ? '等下次激活' : '立即回退') + '且只准备一次样本', async t => {
    const { api, activation, devices, routes, output, loads } = fixture(t)
    api.set('on', true)
    const bank = api.graph.bank
    activation.isActive = !expired
    output.reject(new Error('拒绝'))
    await setImmediate()
    assert.equal(devices[0].state, 'closed')
    if (expired) {
      assert.equal(api.graph, null)
      activation.isActive = true
      api.set('on', true)
    }
    assert.deepEqual(routes, [''])
    assert.deepEqual(devices[1].options, preferred)
    assert.ok(api.live)
    assert.equal(loads.mock.callCount(), 1)
    assert.equal(api.graph.bank, bank)
    assert.equal(bank.ctx, devices[1])
  })
