import path from 'node:path'
import { parse } from 'acorn'
import { inside, json, read, relative, resolve } from '#tools/lib/paths.mjs'

const aliases = Object.entries(json('package.json').imports).map(([key, src]) => [
  key.slice(0, -1),
  src.slice(2, -1)
])
const locations = ['apps', 'packages', 'vendor'].map(name => resolve(name))
const posix = path.posix

export function moduleName(file) {
  if (!locations.some(base => inside(base, resolve(file)))) throw Error('不是应用模块 ' + file)
  return 'kitten/' + file.slice(file.indexOf('/') + 1)
}
export function resolveImport(importer, specifier) {
  let name
  if (specifier.startsWith('.')) name = posix.join(posix.dirname(importer), specifier)
  else {
    const pair = aliases.find(([alias]) => specifier.startsWith(alias))
    if (!pair) throw Error(importer + ' 引用了无法离线解析的依赖 ' + specifier)
    name = posix.join(pair[1], specifier.slice(pair[0].length))
  }
  const file = relative(resolve(name))
  if (!/\.(?:mjs|js)$/.test(file) || !locations.some(base => inside(base, resolve(file))))
    throw Error(importer + ' 的依赖路径无效 ' + specifier)
  return file
}
const parseModule = source => parse(source, { ecmaVersion: 'latest', sourceType: 'module' })
export function importEdges(file, source) {
  const out = []
  for (const node of parseModule(source).body) {
    if (
      !['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) ||
      !node.source
    )
      continue
    const { start, end, value } = node.source
    out.push({ start, end, file: resolveImport(file, value) })
  }
  return out
}

// Parse the original specifiers, never user scripts, JSON strings, GLSL or comments.
// A stateful cache can serve all three applications within one build.
export function compiler() {
  const modules = new Map()
  function load(file) {
    if (modules.has(file)) return modules.get(file)
    const original = read(file).replaceAll('\r', '')
    const edges = importEdges(file, original)
    let source = '',
      cursor = 0
    for (const edge of edges) {
      source += original.slice(cursor, edge.start) + JSON.stringify(moduleName(edge.file))
      cursor = edge.end
    }
    source += original.slice(cursor)
    const item = { file, name: moduleName(file), dependencies: edges.map(e => e.file), source }
    modules.set(file, item)
    return item
  }
  return (entry, workers = []) => {
    const graph = new Map()
    function visit(file) {
      const unit = load(file)
      const last = graph.get(unit.name)
      if (last) {
        if (last.file !== file) throw Error('离线模块重名 ' + last.file + ' ' + file)
        return
      }
      graph.set(unit.name, unit)
      unit.dependencies.forEach(visit)
    }
    visit(entry)
    workers.forEach(visit)
    const imports = {},
      plans = {}
    for (const [name, unit] of graph)
      imports[name] = 'data:text/javascript;base64,' + Buffer.from(unit.source).toString('base64')
    for (const file of workers) plans[moduleName(file)] = linkWorker(graph, moduleName(file))
    return { graph, imports, plans }
  }
}

// Chrome's opaque file origin does not reliably load module-worker dependencies.
// Prepare a checked, acyclic link plan for the small CPU-only graph. The HTML
// keeps just one copy of the source shared with the main thread. No parser is
// shipped, and code for optional workers is decoded only when first used.
function linkWorker(graph, root) {
  const core = 'kitten/three/three.core.js'
  const linked = new Map(),
    stack = new Set(),
    parts = []
  function visit(name) {
    if (name === 'kitten/three/three.module.js') name = core
    if (stack.has(name)) throw Error('工作线程存在循环导入 ' + name)
    if (linked.has(name)) return linked.get(name)
    const unit = graph.get(name)
    if (!unit) throw Error('工作线程缺少依赖 ' + name)
    stack.add(name)
    const edits = [],
      exports = new Map(),
      used = new Set()
    for (const node of parseModule(unit.source).body) {
      if (node.type === 'ImportDeclaration') {
        const dep = visit(node.source.value),
          fields = []
        for (const spec of node.specifiers) {
          if (spec.type !== 'ImportSpecifier') throw Error('工作线程仅支持具名导入 ' + name)
          const key = spec.imported.name
          if (!dep.exports.has(key)) throw Error(name + ' 未找到 ' + key + '，来源 ' + dep.name)
          dep.used.add(key)
          fields.push(key + ':' + spec.local.name)
        }
        edits.push([
          node.start,
          node.end,
          fields.length ? 'const {' + fields.join(',') + '} = __part' + dep.id + ';' : ''
        ])
      }
      if (node.type === 'ExportNamedDeclaration') {
        if (node.source) throw Error('工作线程不允许跨模块转发 ' + name)
        const def = node.declaration
        if (def) {
          const vars = def.type === 'VariableDeclaration' ? def.declarations : [def]
          for (const { id } of vars) {
            if (id.type !== 'Identifier') throw Error('工作线程导出应有明确名称 ' + name)
            exports.set(id.name, id.name)
          }
          edits.push([node.start, def.start, ''])
        } else {
          for (const spec of node.specifiers) exports.set(spec.exported.name, spec.local.name)
          edits.push([node.start, node.end, ''])
        }
      } else if (node.type.startsWith('Export')) throw Error('工作线程不支持 ' + node.type + ' ' + name)
    }
    const part = { name, id: parts.length, edits, exports, used }
    stack.delete(name)
    parts.push(part)
    linked.set(name, part)
    return part
  }
  visit(root)
  return parts.map(({ name, edits, exports, used }) => [
    name,
    edits,
    [...used].map(key => key + ':' + exports.get(key)).join(',')
  ])
}
