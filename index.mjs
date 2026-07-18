#!/usr/bin/env node
// see-u-ui MCP server — 基于 registry.json 提供组件查询工具（stdio transport）
import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const __dirname = path.dirname(url.fileURLToPath(import.meta.url))
const REG_PATH = path.join(__dirname, 'data/registry.json')

if (!fs.existsSync(REG_PATH)) {
  console.error('[see-u-ui-mcp] data/registry.json 缺失，请先执行 npm run sync')
  process.exit(1)
}
let reg
try {
  reg = JSON.parse(fs.readFileSync(REG_PATH, 'utf8'))
} catch (e) {
  console.error('[see-u-ui-mcp] data/registry.json 解析失败：' + e.message)
  process.exit(1)
}
if (typeof reg !== 'object' || reg === null) {
  console.error('[see-u-ui-mcp] data/registry.json 数据结构异常：期望对象')
  process.exit(1)
}
if (!Array.isArray(reg.components) || reg.components.length === 0) {
  console.error('[see-u-ui-mcp] data/registry.json 数据结构异常：缺少 components 数组')
  process.exit(1)
}
if (!reg.version) {
  console.error('[see-u-ui-mcp] data/registry.json 缺少 version 字段')
  process.exit(1)
}
const tags = reg.components.map(c => c.tag)
const dupes = tags.filter((t, i) => tags.indexOf(t) !== i)
if (dupes.length) {
  console.error('[see-u-ui-mcp] data/registry.json 存在重复 tag：' + [...new Set(dupes)].join(', '))
  process.exit(1)
}
const byTag = new Map(reg.components.map((c) => [c.tag, c]))
function findComponent(tag) {
  return byTag.get(tag) || byTag.get(tag.toLowerCase())
}

// 统一把结果包成 MCP text content
function text(obj) {
  return { content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] }
}
function fullDocUrl(docUrl) {
  if (!docUrl) return undefined
  if (docUrl.startsWith('http://') || docUrl.startsWith('https://')) return docUrl
  if (!docUrl.startsWith('/')) docUrl = '/' + docUrl
  return 'https://www.seeuui.cn' + docUrl
}
function notFound(tag) {
  const stem = tag.replace(/^see-/, '')
  if (!stem) return text('未找到组件 `' + tag + '`。可用 list_components 查看全部标签。')
  const near = reg.components
    .map((c) => c.tag)
    .filter((t) => {
      const tStem = t.replace(/^see-/, '')
      return tStem.startsWith(stem) || tStem.includes(stem)
    })
    .sort((a, b) => {
      const aStem = a.replace(/^see-/, '')
      const bStem = b.replace(/^see-/, '')
      const aPrefix = aStem.startsWith(stem) ? 0 : 1
      const bPrefix = bStem.startsWith(stem) ? 0 : 1
      return aPrefix - bPrefix || a.length - b.length
    })
    .slice(0, 5)
  return text('未找到组件 `' + tag + '`。' + (near.length ? '你是否想找：' + near.join(', ') : '可用 list_components 查看全部标签。'))
}

const server = new McpServer({ name: 'see-u-ui-mcp', version: reg.version })

server.registerTool(
  'list_components',
  {
    title: '列出组件',
    description:
      '列出 see-u-ui 组件库的全部组件（可按 category 过滤）。返回每个组件的 tag、组件名、中英文标题、分组、一句话描述。用于总览或查找组件。',
    inputSchema: {
      category: z
        .string()
        .optional()
        .describe('按分组过滤，如：基础组件、表单组件、布局组件、数据组件、反馈组件、导航组件、内容解析、业务组件'),
    },
  },
  async ({ category }) => {
    try {
      let list = reg.components
      if (category) list = list.filter((c) => c.category === category)
      const cats = [...new Set(reg.components.map((c) => c.category).filter(Boolean))]
      if (category && list.length === 0) {
        return text('分组 `' + category + '` 无组件。可用分组：' + cats.join('、'))
      }
      return text({
        library: reg.library,
        version: reg.version,
        total: list.length,
        categories: cats,
        components: list.map((c) => ({
          tag: c.tag,
          name: c.name,
          title: c.title,
          titleEn: c.titleEn,
          category: c.category,
          description: c.description,
        })),
      })
    } catch (err) {
      return { content: [{ type: 'text', text: '工具执行出错：' + err.message }], isError: true }
    }
  },
)

server.registerTool(
  'get_component_api',
  {
    title: '查询组件 API',
    description:
      '按 tag（如 see-button）返回单个组件的完整 API：props（含类型/必填/默认值/说明）、events（模板绑定名，kebab-case，如 @on-click）、slots。用于生成使用该组件的准确代码。',
    inputSchema: {
      tag: z.string().describe('组件标签，见 list_components，如 see-button、see-input'),
    },
  },
  async ({ tag }) => {
    try {
      const c = findComponent(tag)
      if (!c) return notFound(tag)
      return text({
        tag: c.tag,
        name: c.name,
        title: c.title,
        category: c.category,
        description: c.description,
        docUrl: fullDocUrl(c.docUrl),
        props: c.props || [],
        events: (c.emits || []).map((e) => ({
          // 模板绑定名统一 kebab-case：内部 emit onClick → 模板 @on-click
          bind: '@' + e.name
            .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
            .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
            .toLowerCase(),
          emit: e.name,
          payload: e.payload ?? undefined,
          description: e.description ?? undefined,
        })),
        slots: c.slots || [],
      })
    } catch (err) {
      return { content: [{ type: 'text', text: '工具执行出错：' + err.message }], isError: true }
    }
  },
)

server.registerTool(
  'get_component_examples',
  {
    title: '查询组件示例',
    description: '按 tag（如 see-button）返回该组件的可用代码示例（标题 + HTML 模板片段）。用于参考真实用法。',
    inputSchema: {
      tag: z.string().describe('组件标签，见 list_components，如 see-button、see-input'),
    },
  },
  async ({ tag }) => {
    try {
      const c = findComponent(tag)
      if (!c) return notFound(tag)
      if (!c.examples?.length) return text('组件 `' + c.tag + '` 暂无示例，可参考文档：' + (fullDocUrl(c.docUrl) || 'https://www.seeuui.cn'))
      return text({ tag: c.tag, count: c.examples.length, examples: c.examples })
    } catch (err) {
      return { content: [{ type: 'text', text: '工具执行出错：' + err.message }], isError: true }
    }
  },
)

const transport = new StdioServerTransport()
process.on('SIGINT', async () => { await server.close(); process.exit(0) })
process.on('SIGTERM', async () => { await server.close(); process.exit(0) })
await server.connect(transport)
console.error('[see-u-ui-mcp] ready · v' + reg.version + ' · ' + reg.components.length + ' components')
