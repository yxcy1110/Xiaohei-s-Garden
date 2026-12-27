// Keep GPU cases sequential. CPU checks run in small batches, then the
// route runner uses its own duration-balanced partitions.
import fs from 'node:fs'
import { report, resolve } from '#tools/lib/paths.mjs'
import { jobs } from './run.mjs'

const tasks = (kind, names) => names.map(name => [kind + '/' + name])
const jsonArg = (kind, name) => report(kind, name + '.json')
// These write what they measured to the one path they are given.
const measured = (kind, names) => names.map(name => [kind + '/' + name, jsonArg(kind, name)])
const unitFiles = () =>
  fs
    .readdirSync(resolve('tests/unit'))
    .filter(n => n.endsWith('.test.mjs'))
    .sort()
    .map(n => 'tests/unit/' + n)
const suites = {
  fast: [['unit'], ['integration/build'], ['physics/stand']],
  integration: [
    ['integration/autonomy', jsonArg('integration', 'autonomy')],
    ['integration/attention'],
    ['integration/camera', jsonArg('integration', 'camera')],
    ['integration/navigation', '--both', '--json', jsonArg('integration', 'navigation')],
    ['integration/navigation', '--both', '--rocks', '--json', jsonArg('integration', 'rocks')],
    ['integration/navigation', '--both', '--arch', '--json', jsonArg('integration', 'arch')],
    ['integration/stones', '--fine', '--json', jsonArg('integration', 'stones')],
    // Words after these pick single cases. A path would pick none of them. The
    // dish takes minutes and goes first, so that nothing has to wait for it.
    ...tasks(
      'integration',
      ['bowl', 'coin', 'things', 'acts', 'course', 'sound', 'visit', 'seek'].map(id => 'replay-' + id)
    )
  ],
  physics: [
    ...tasks('physics', ['stand', 'rig-regression', 'pressure', 'pickup', 'arch']),
    ...measured('physics', ['environment', 'drinking', 'swat', 'buddy', 'offer-contact']),
    ['physics/buddy-reversal'],
    ['physics/companion-endurance', '2', '1']
  ],
  browser: [
    ...measured('browser', ['entrance']),
    ...measured('browser', ['physics-switch']),
    ...tasks('browser', ['home', 'manuals', 'english', 'finder', 'stand', 'studio', 'exchange', 'examples']),
    ...measured('browser', ['buddy', 'underpass', 'weather', 'daylight', 'life', 'outdoors', 'graphics']),
    ...measured('browser', ['hints', 'toys', 'offers', 'keepsake', 'sound', 'tape']),
    ...tasks('browser', ['sound-entry', 'example-resume', 'catchup', 'stick-actions'])
  ],
  render: [
    ['render/butterflies'],
    ['render/meadow'],
    ['render/water', '--measure'],
    ['render/framing'],
    ['render/lamplight'],
    ...measured('render', ['nightfall', 'seasons', 'playthings', 'gate', 'coats']),
    ...measured('render', ['eyes', 'precipitation', 'stability', 'foreground', 'warmup', 'recovery']),
    // Forces garbage collection and only takes named options. Its times say
    // nothing about frames, those belong to the performance group.
    ['render/resource-cycles']
  ],
  performance: [
    ['render/performance', jsonArg('render', 'performance'), '1536', '900', '3756'],
    // Reports frame times without a limit. It fails on what a phone gets wrong.
    ['render/mobile-cost', '--out', jsonArg('render', 'mobile-cost')]
  ]
}
export function command(id, args) {
  if (id === 'unit') return ['--test', '--test-reporter=spec', ...unitFiles()]
  if (id === 'build') return ['tools/build.mjs']
  if (id === 'routes') return ['tools/qa/routes.mjs', String(jobs)]
  return ['tests/' + id + '.mjs', ...args]
}

function entry([id, ...args]) {
  const label = id + (args.includes('--rocks') ? '-rocks' : args.includes('--arch') ? '-arch' : '')
  return { id, args, label }
}
export function schedule(suite = 'fast') {
  const names = ['all', 'unit', 'clips', 'routes', ...Object.keys(suites)]
  if (!names.includes(suite)) throw Error('未知测试组 ' + suite + '，请选择 ' + names.join('、'))
  const includes = key => suite === 'all' || suite === key
  const plan = [],
    seen = new Set()
  function stage(group, tasks, limit = 1) {
    const checks = tasks.map(entry).filter(({ label }) => {
      if (seen.has(label)) return false
      seen.add(label)
      return true
    })
    if (checks.length) plan.push({ group, limit, checks })
  }
  if (suite === 'unit') stage('unit', [['unit']])
  for (const key of ['fast', 'integration', 'physics'])
    if (includes(key)) stage(key, suites[key], Math.min(jobs, 6))
  if (includes('physics') || suite === 'clips') stage('clips', [['physics/library', '--full']])
  if (includes('physics') || suite === 'routes') stage('routes', [['routes']])
  const pages = ['browser', 'render', 'performance'].filter(includes)
  if (pages.length) stage('build', [['build']])
  for (const key of pages) stage(key, suites[key])
  return plan
}
