// Accept a path to an older entry point to run the identical workload on both revisions.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { fileURLToPath, pathToFileURL } from 'node:url'

const entry = process.argv[2] ? pathToFileURL(process.argv[2]) : new URL('../index.mjs', import.meta.url)
const requests = [
  ['list_components', {}],
  ['list_components', { category: '表单组件' }],
  ['get_component_api', { tag: 'see-button' }],
  ['get_component_examples', { tag: 'see-button' }],
  ['get_component_api', { tag: 'see-ca' }],
]

// Observe the SDK's public registration method to measure the real handlers, including
// the text response wrapper, without including the JSON-RPC and pipe round trip.
async function handlers() {
  const register = McpServer.prototype.registerTool
  const tools = new Map()
  let server
  McpServer.prototype.registerTool = function (name, options, handler) {
    server = this
    tools.set(name, handler)
    return register.call(this, name, options, handler)
  }
  try {
    await import(entry)
  } finally {
    McpServer.prototype.registerTool = register
    await server?.close()
  }
  if (!server) throw new Error('请将 bench.mjs 复制到目标仓库的 scripts 目录后运行，确保使用同一份 SDK')
  return (name, args) => tools.get(name)(args)
}

async function measure(label, count, call) {
  for (const [name, args] of requests) {
    const samples = []
    for (let round = 0; round < 10; round++) {
      const start = performance.now()
      for (let i = 0; i < count; i++) {
        const result = await call(name, args)
        if (result.isError || !result.content[0].text) throw new Error(name + ' failed')
      }
      if (round) samples.push((performance.now() - start) * 1000 / count)
    }
    const median = samples.sort((a, b) => a - b)[4]
    console.log(label, name, JSON.stringify(args), median.toFixed(3), 'µs/call')
  }
}

console.log(process.version, fileURLToPath(entry), 'median of 9 warm batches')
await measure('handler', 2000, await handlers())
const client = new Client({ name: 'bench', version: '1.0.0' })
try {
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(entry)] }))
  await measure('stdio', 50, (name, args) => client.callTool({ name, arguments: args }))
} finally {
  await client.close()
}
