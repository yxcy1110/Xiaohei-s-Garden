// Plain JSON for a complete state. JSON alone drops the sign of zero, turns an
// endless stroll into null, writes typed arrays as objects and splits a ball
// that is both the toy and a thing in the yard into two. All of that would
// send a take another way than the visit it came from.
const arrays = {
  f64: Float64Array,
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
  u16: Uint16Array,
  i16: Int16Array,
  u8: Uint8Array,
  c8: Uint8ClampedArray,
  i8: Int8Array
}
const names = new Map(Object.entries(arrays).map(([id, type]) => [type, id]))
const odd = { '-0': -0, inf: Infinity, '-inf': -Infinity, nan: NaN, none: undefined }
const oddName = v => {
  if (v === undefined) return 'none'
  if (typeof v !== 'number') return ''
  if (Object.is(v, -0)) return '-0'
  return Number.isNaN(v) ? 'nan' : v === Infinity ? 'inf' : v === -Infinity ? '-inf' : ''
}
const deepest = 40,
  chunk = 0x6000

function toText(a) {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
  let s = ''
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(s)
}
function fromText(id, text) {
  const s = atob(text),
    bytes = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i)
  return new arrays[id](bytes.buffer)
}

// One object under two names is written once. The second place refers to it.
export function pack(value) {
  const count = new Map(),
    ids = new Map()
  const visit = v => {
    if (!v || typeof v !== 'object') return
    const n = (count.get(v) || 0) + 1
    count.set(v, n)
    if (n === 1 && !ArrayBuffer.isView(v)) for (const x of Object.values(v)) visit(x)
  }
  const write = v => {
    const special = oddName(v)
    if (special) return { $: special }
    if (v === null || ['number', 'string', 'boolean'].includes(typeof v)) return v
    if (typeof v !== 'object') throw Error('无法保存 ' + typeof v)
    if (ids.has(v)) return { $ref: ids.get(v) }
    const shared = count.get(v) > 1
    if (shared) ids.set(v, ids.size)
    const body = content(v)
    return shared ? { $id: ids.get(v), $of: body } : body
  }
  const content = v => {
    if (ArrayBuffer.isView(v)) {
      const id = names.get(v.constructor)
      if (!id) throw Error('无法保存 ' + v.constructor.name)
      return { ['$' + id]: toText(v) }
    }
    if (Array.isArray(v)) return Array.from(v, write)
    const out = {}
    for (const [k, x] of Object.entries(v)) {
      if (k[0] === '$') throw Error('无法保存字段 ' + k)
      out[k] = write(x)
    }
    return out
  }
  visit(value)
  return write(value)
}

// The counterpart also reads files from elsewhere. Anything but the forms
// above, or a name that reaches a prototype, ends in an error.
export function unpack(tree) {
  const known = new Map()
  const read = (v, depth, id = null) => {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v
    if (typeof v === 'number' && Number.isFinite(v)) return v
    if (typeof v !== 'object' || depth > deepest) throw Error('记录的起点无法读取')
    const keep = x => {
      if (id !== null) known.set(id, x)
      return x
    }
    if (Array.isArray(v)) {
      const out = keep([])
      for (const x of v) out.push(read(x, depth + 1))
      return out
    }
    const keys = Object.keys(v),
      tag = keys[0]
    if (tag?.[0] === '$') {
      if (tag === '$' && Object.hasOwn(odd, v.$) && keys.length === 1) return odd[v.$]
      if (tag === '$ref' && known.has(v.$ref)) return known.get(v.$ref)
      const body = tag === '$id' && id === null && v.$of
      if (body && typeof body === 'object' && Number.isInteger(v.$id) && !known.has(v.$id))
        return read(body, depth + 1, v.$id)
      const type = tag.slice(1)
      if (Object.hasOwn(arrays, type) && typeof v[tag] === 'string') return keep(fromText(type, v[tag]))
      throw Error('记录的起点无法读取')
    }
    const out = keep({})
    for (const k of keys) {
      if (k === '__proto__' || k[0] === '$') throw Error('记录的起点无法读取')
      out[k] = read(v[k], depth + 1)
    }
    return out
  }
  return read(tree, 0)
}
