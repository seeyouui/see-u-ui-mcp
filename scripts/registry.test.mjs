import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createQueries, indexRegistry } from '../registry.mjs'

const registry = (...components) => ({ library: 'see-u-ui', version: '1', components })

test('shipped registry includes typed events, multiline props and default values', () => {
  const reg = JSON.parse(readFileSync(new URL('../data/registry.json', import.meta.url), 'utf8'))
  const query = createQueries(reg)
  const api = tag => JSON.parse(query.get_component_api({ tag }))
  assert.equal(reg.total, reg.components.length)
  assert.equal(api('see-backtop').name, 'SeeBackTop')
  assert.deepEqual(api('see-copy').events.map(e => e.bind), ['@on-success', '@on-error', '@on-click'])
  for (const tag of ['see-modal', 'see-action-sheet', 'see-popconfirm', 'see-popup']) {
    assert.ok(api(tag).events.some(e => e.bind === '@update:show'), tag)
  }
  const mode = api('see-image').props.find(p => p.name === 'mode')
  assert.equal(mode?.default, "'scaleToFill'")
  assert.match(mode.type, /'aspectFill'/)
  const text = api('see-text').props
  assert.ok(!text.some(p => p.name === 'duration'))
  assert.match(text.find(p => p.name === 'countUp').type, /duration\?: number/)
})

test('ship usable large-data examples and keep every shared documentation link', () => {
  const reg = JSON.parse(readFileSync(new URL('../data/registry.json', import.meta.url), 'utf8'))
  const query = createQueries(reg)
  const snippets = tag => JSON.parse(query.get_component_examples({ tag })).examples.map(e => e.code).join('\n')
  for (const { tag, docUrl, examples } of reg.components) {
    const api = JSON.parse(query.get_component_api({ tag }))
    assert.equal(api.docUrl, 'https://www.seeuui.cn' + docUrl, tag)
    assert.deepEqual(JSON.parse(query.get_component_examples({ tag })).examples, examples, tag)
  }
  assert.match(snippets('see-tree'), /<see-tree[^>]*v-model[^>]*is-virtual/)
  assert.match(snippets('see-table'), /:selected-keys=/)
  assert.match(snippets('see-index-list'), /is-virtual/)
  assert.match(snippets('see-select'), /:max-tag-count=/)
  assert.match(snippets('see-select'), /:options="groups" is-multiple/)
  assert.match(snippets('see-select'), /value-key="code" label-key="title"/)
  assert.match(snippets('see-select'), /is-multiple[^>]*@on-remove-tag=/)
  const titles = tag => JSON.parse(query.get_component_examples({ tag })).examples.map(e => e.title).join('\n')
  assert.match(titles('see-select'), /includes.*原地/)
  assert.match(titles('see-filter'), /options.*顺序.*value/)
  assert.match(titles('see-select'), /折叠.*读取.*值/)
  assert.match(titles('see-filter'), /getter.*稳定/)
  assert.match(titles('see-marquee'), /插槽.*重测/)
  assert.match(titles('see-upload'), /UploadFileItem.*getFileList/)
  assert.match(snippets('see-upload'), /#preview=.*file\.name/)
  assert.match(snippets('see-filter'), /v-model="values"[^>]*@on-reset=[^>]*@on-confirm=/)
  assert.match(snippets('see-cascader'), /v-model="path"[^>]*:is-close-on-select-leaf="false"/)
  assert.match(snippets('see-calendar'), /mode="multiple"/)
  assert.match(snippets('see-marquee'), /direction="down"[^>]*is-force-scroll[^>]*:is-paused=/)
  assert.match(snippets('see-drag'), /v-model:offset="offset"[^>]*@on-drag-end="save"/)
  assert.match(snippets('see-floating-bubble'), /magnetic="x"[^>]*@on-offset-change="save"/)
  assert.match(snippets('see-fab'), /is-draggable[^>]*drag-axis="x"[^>]*@on-drag-end="save"/)
  assert.match(snippets('see-checkbox-group'), /checkAll\(\)/)
  assert.match(snippets('see-form'), /validateField\(/)
  assert.match(snippets('see-form'), /:key="name" :field="name"/)
  assert.match(snippets('see-form-item'), /field="/)
})

test('serialize each known response once, only on demand, including case aliases', () => {
  const reads = []
  const tracked = key => ({ toJSON() { reads.push(key); return key } })
  const component = {
    tag: 'see-test', category: '基础', titleEn: tracked('summary'),
    props: [tracked('prop')], examples: [tracked('example')],
  }
  const query = createQueries(registry(component))
  assert.deepEqual(reads, [])
  for (const tag of ['see-test', 'SEE-TEST']) {
    query.list_components(tag === 'see-test' ? {} : { category: '' })
    query.list_components({ category: '基础' })
    query.get_component_api({ tag })
    query.get_component_examples({ tag })
  }
  assert.deepEqual(reads, ['summary', 'summary', 'prop', 'example'])
  createQueries(registry(component)).get_component_api({ tag: component.tag })
  assert.equal(reads.length, 5, 'independent registries have independent caches')
})

test('preserve category and component order, empty categories and fallback text', () => {
  const q = createQueries(registry(
    { tag: 'see-a', category: 'B' }, { tag: 'see-b', category: 'A' },
    { tag: 'see-c' }, { tag: 'see-d', category: 'B' },
  ))
  const all = JSON.parse(q.list_components({}))
  assert.deepEqual(all.categories, ['B', 'A'])
  assert.equal(all.total, 4)
  const subset = JSON.parse(q.list_components({ category: 'B' }))
  assert.deepEqual(subset.components.map(c => c.tag), ['see-a', 'see-d'])
  assert.deepEqual(subset.categories, all.categories)
  assert.equal(q.list_components({ category: 'constructor' }), '分组 `constructor` 无组件。可用分组：B、A')
})

test('rank suggestions by prefix, length and input order; never substitute a wrong tag', () => {
  const tags = ['ba', 'ac', 'aa', 'cab', 'az', 'able', 'ab']
  const q = createQueries(registry(...tags.map(t => ({ tag: 'see-' + t }))))
  assert.equal(q.get_component_api({ tag: 'see-a' }), '未找到组件 `see-a`。你是否想找：see-ac, see-aa, see-az, see-ab, see-able')
  assert.equal(q.get_component_examples({ tag: 'b' }), '未找到组件 `b`。你是否想找：see-ba, see-ab, see-cab, see-able')
  assert.equal(q.get_component_api({ tag: 'see-' }), '未找到组件 `see-`。可用 list_components 查看全部标签。')
})

test('format event names, preserve empty payloads, handle missing examples and absolute links', () => {
  const q = createQueries(registry({
    tag: 'see-demo', docUrl: 'https://example.com/demo',
    emits: [{ name: 'onURLChange', payload: '' }, { name: 'update:modelValue' }],
  }))
  const api = JSON.parse(q.get_component_api({ tag: 'SEE-DEMO' }))
  assert.deepEqual(api.events, [
    { bind: '@on-url-change', emit: 'onURLChange', payload: '' },
    { bind: '@update:model-value', emit: 'update:modelValue' },
  ])
  assert.equal(q.get_component_examples({ tag: 'see-demo' }), '组件 `see-demo` 暂无示例，可参考文档：https://example.com/demo')
})

test('sync and runtime reject incomplete registries and report each duplicate once', () => {
  assert.throws(() => indexRegistry(null), /期望对象/)
  assert.throws(() => indexRegistry(registry()), /缺少 components 数组/)
  assert.throws(() => indexRegistry({ components: [{}] }), /缺少 version 字段/)
  const components = ['a', 'b', 'b', 'a', 'b'].map(tag => ({ tag }))
  assert.throws(() => indexRegistry(registry(...components)), /重复 tag：b, a$/)
})
