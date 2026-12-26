// 冒烟探针：用官方 client 起 stdio 连本包，验证 tools/list + 三个工具调用
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import path from 'node:path'
import url from 'node:url'

const __dirname = path.dirname(url.fileURLToPath(import.meta.url))
const ENTRY = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../index.mjs')

const TIMEOUT = setTimeout(async () => {
  console.error('PROBE_TIMEOUT')
  try { await client.close() } catch {}
  process.exit(1)
}, 30_000)
const client = new Client({ name: 'probe', version: '1.0.0' })

try {
  const transport = new StdioClientTransport({ command: process.execPath, args: [ENTRY] })
  await client.connect(transport)

  const tools = await client.listTools()
  console.log('TOOLS=' + tools.tools.map((t) => t.name).join(','))

  const r1 = await client.callTool({ name: 'list_components', arguments: { category: '表单组件' } })
  const d1 = JSON.parse(r1.content[0].text)
  if (d1.total > 0 && d1.components.length > 0) {
    console.log('list_components(表单组件).total=' + d1.total + ' first=' + d1.components[0].tag)
  } else {
    console.log('list_components(表单组件).total=' + d1.total + ' (empty result set)')
  }

  const r2 = await client.callTool({ name: 'get_component_api', arguments: { tag: 'see-button' } })
  const d2 = JSON.parse(r2.content[0].text)
  console.log('get_component_api(see-button) props=' + d2.props.length + ' events=' + JSON.stringify(d2.events.map((e) => e.bind)))

  const r3 = await client.callTool({ name: 'get_component_examples', arguments: { tag: 'see-button' } })
  const d3 = JSON.parse(r3.content[0].text)
  console.log('get_component_examples(see-button).count=' + d3.count)

  const r4 = await client.callTool({ name: 'get_component_api', arguments: { tag: 'see-nope' } })
  const t4 = r4.content[0].text
  if (!t4.includes('未找到')) throw new Error('notFound 分支未返回预期提示：' + t4.slice(0, 60))
  console.log('notFound分支=' + t4.slice(0, 40))

  console.log('PROBE_OK')
} catch (err) {
  console.error('PROBE_FAIL', err)
  process.exitCode = 1
} finally {
  clearTimeout(TIMEOUT)
  await client.close()
}
