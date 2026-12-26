#!/usr/bin/env node
// see-u-ui MCP server — 基于 registry.json 提供组件查询工具（stdio transport）
import fs from 'node:fs'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { createQueries } from './registry.mjs'

let reg, queries
try {
  reg = JSON.parse(fs.readFileSync(new URL('./data/registry.json', import.meta.url), 'utf8'))
  queries = createQueries(reg)
} catch (err) {
  const reason = err.code === 'ENOENT' ? '缺失，请先执行 npm run sync'
    : err instanceof SyntaxError ? '解析失败：' + err.message : err.message
  console.error('[see-u-ui-mcp] data/registry.json ' + reason)
  process.exit(1)
}

const server = new McpServer({ name: 'see-u-ui-mcp', version: reg.version })

function register(name, options) {
  const query = queries[name]
  server.registerTool(name, options, async args => {
    try {
      return { content: [{ type: 'text', text: query(args) }] }
    } catch (err) {
      return { content: [{ type: 'text', text: '工具执行出错：' + err.message }], isError: true }
    }
  })
}

register('list_components', {
  title: '列出组件',
  description:
    '列出 see-u-ui 组件库的全部组件（可按 category 过滤）。返回每个组件的 tag、组件名、中英文标题、分组、一句话描述。用于总览或查找组件。',
  inputSchema: {
    category: z
      .string()
      .optional()
      .describe('按分组过滤，如：基础组件、表单组件、布局组件、数据组件、反馈组件、导航组件、内容解析、业务组件'),
  },
})

register('get_component_api', {
  title: '查询组件 API',
  description:
    '按 tag（如 see-button）返回单个组件的完整 API：props（含类型/必填/默认值/说明）、events（模板绑定名，kebab-case，如 @on-click）、slots。用于生成使用该组件的准确代码。',
  inputSchema: {
    tag: z.string().describe('组件标签，见 list_components，如 see-button、see-input'),
  },
})

register('get_component_examples', {
  title: '查询组件示例',
  description: '按 tag（如 see-button）返回该组件的可用代码示例（标题 + HTML 模板片段）。用于参考真实用法。',
  inputSchema: {
    tag: z.string().describe('组件标签，见 list_components，如 see-button、see-input'),
  },
})

const transport = new StdioServerTransport()
process.on('SIGINT', async () => { await server.close(); process.exit(0) })
process.on('SIGTERM', async () => { await server.close(); process.exit(0) })
await server.connect(transport)
console.error('[see-u-ui-mcp] ready · v' + reg.version + ' · ' + reg.components.length + ' components')
