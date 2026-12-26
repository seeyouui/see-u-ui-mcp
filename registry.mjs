// Both sync and startup validate the same registry and report duplicate tags in discovery order.
export function indexRegistry(reg) {
  if (!reg || typeof reg !== 'object') throw new Error('数据结构异常：期望对象')
  if (!Array.isArray(reg.components) || !reg.components.length) throw new Error('数据结构异常：缺少 components 数组')
  if (!reg.version) throw new Error('缺少 version 字段')
  const byTag = new Map()
  const duplicates = new Set()
  for (const c of reg.components) {
    if (byTag.has(c.tag)) duplicates.add(c.tag)
    byTag.set(c.tag, c)
  }
  if (duplicates.size) throw new Error('存在重复 tag：' + [...duplicates].join(', '))
  return byTag
}

// Only registry-owned components and lists reach this cache, never arbitrary user input.
function cachedText(render) {
  const cache = new Map()
  return key => {
    if (!cache.has(key)) {
      const value = render(key)
      cache.set(key, typeof value === 'string' ? value : JSON.stringify(value, null, 2))
    }
    return cache.get(key)
  }
}

function fullDocUrl(docUrl) {
  if (!docUrl) return undefined
  if (docUrl.startsWith('http://') || docUrl.startsWith('https://')) return docUrl
  return 'https://www.seeuui.cn' + (docUrl.startsWith('/') ? '' : '/') + docUrl
}

function api(c) {
  return {
    tag: c.tag,
    name: c.name,
    title: c.title,
    category: c.category,
    description: c.description,
    docUrl: fullDocUrl(c.docUrl),
    props: c.props || [],
    events: (c.emits || []).map(e => ({
      bind: '@' + e.name
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
        .toLowerCase(),
      emit: e.name,
      payload: e.payload ?? undefined,
      description: e.description ?? undefined,
    })),
    slots: c.slots || [],
  }
}

function examples(c) {
  if (!c.examples?.length) return '组件 `' + c.tag + '` 暂无示例，可参考文档：' + (fullDocUrl(c.docUrl) || 'https://www.seeuui.cn')
  return { tag: c.tag, count: c.examples.length, examples: c.examples }
}

export function createQueries(reg) {
  const byTag = indexRegistry(reg)
  const groups = new Map()
  for (const c of reg.components) {
    if (!c.category) continue
    if (!groups.has(c.category)) groups.set(c.category, [])
    groups.get(c.category).push(c)
  }
  const categories = [...groups.keys()]
  const list = cachedText(rows => ({
    library: reg.library,
    version: reg.version,
    total: rows.length,
    categories,
    components: rows.map(({ tag, name, title, titleEn, category, description }) =>
      ({ tag, name, title, titleEn, category, description })),
  }))

  // Sort once on the first miss. Stable length order breaks ties within each match type.
  let candidates
  function notFound(tag) {
    const stem = tag.replace(/^see-/, '')
    const prefixes = []
    const matches = []
    if (stem) {
      candidates ??= [...byTag.keys()]
        .map(t => ({ tag: t, stem: t.replace(/^see-/, '') }))
        .sort((a, b) => a.tag.length - b.tag.length)
      for (const c of candidates) {
        if (c.stem.startsWith(stem)) {
          prefixes.push(c.tag)
          if (prefixes.length === 5) break
        } else if (matches.length < 5 && c.stem.includes(stem)) {
          matches.push(c.tag)
        }
      }
    }
    const near = prefixes.concat(matches).slice(0, 5)
    return '未找到组件 `' + tag + '`。' + (near.length ? '你是否想找：' + near.join(', ') : '可用 list_components 查看全部标签。')
  }

  function lookup(render) {
    const read = cachedText(render)
    return ({ tag }) => {
      const c = byTag.get(tag) || byTag.get(tag.toLowerCase())
      return c ? read(c) : notFound(tag)
    }
  }

  return {
    list_components({ category }) {
      const rows = category ? groups.get(category) : reg.components
      return rows ? list(rows) : '分组 `' + category + '` 无组件。可用分组：' + categories.join('、')
    },
    get_component_api: lookup(api),
    get_component_examples: lookup(examples),
  }
}
