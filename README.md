# see-u-ui-mcp

[see-u-ui](https://www.npmjs.com/package/see-u-ui) 组件库的 MCP (Model Context Protocol) 服务。让 AI 助手（Cursor / Claude Code 等）按需查询当前注册表中的组件属性、事件、插槽和示例。

数据来自库的单一数据源 `registry.json`，构建期同步进本包 `data/`，运行时读本地副本，无跨包依赖，可独立发布。

服务启动时按标签和分组建立索引，首次查询后复用格式化结果。缓存只包含已有组件和分组，未命中的输入不会占用缓存。同步数据后请重启服务以加载新快照。

## 工具

| 工具 | 入参 | 作用 |
| --- | --- | --- |
| `list_components` | `category?` | 列出全部组件（可按分组过滤），返回 tag / 组件名 / 标题 / 描述 |
| `get_component_api` | `tag` | 按标签返回完整 API：props（类型/必填/默认值）、events（模板绑定名）、slots |
| `get_component_examples` | `tag` | 按标签返回代码示例 |

> 事件绑定名统一 kebab-case：内部 emit `onClick` 对应模板 `@on-click`。`get_component_api` 返回的 `events[].bind` 即模板可直接使用的绑定名。

当前 Git 快照收录 213 个组件。主库生成器按 Vue 声明提取顶层属性和事件，读取静态默认值，并保留对象内部的配置项。例如，查询 `see-text` 时，`duration` 属于 `countUp`。查询 `see-copy` 会返回 `@on-success`、`@on-error`、`@on-click`。

处理大数据时，可以用 `get_component_examples` 查询 `see-tree`、`see-index-list` 的虚拟滚动和 `see-table` 的受控行选择。`see-select` 提供分组多选和折叠标签的示例，`see-form` 展示如何批量渲染表单项、按字段校验。`see-form-item`、`see-checkbox-group` 会指向各自父组件的文档。

已发布的 `see-u-ui-mcp@1.3.3` 与 Git 源码中的版本号相同，数据快照不同。需要当前组件数据时使用下方本地入口，调用 `list_components` 并核对 `total`。

## 安装

请使用 Node.js 22.12.0 或更高版本。当前 MCP SDK 依赖的 `@hono/node-server` 2.x 需要这个版本。

```bash
# 已发布后（推荐）
npx see-u-ui-mcp

# 或本地克隆
cd see-u-ui-mcp
npm install
npm run sync   # 从同级 see-u-ui 库同步 registry.json（本地开发才需要）
```

## 接入

### Cursor

编辑 `~/.cursor/mcp.json`（或项目内 `.cursor/mcp.json`）：

```json
{
  "mcpServers": {
    "see-u-ui": {
      "command": "npx",
      "args": ["-y", "see-u-ui-mcp"]
    }
  }
}
```

本地开发（未发布）用绝对路径指向入口：

```json
{
  "mcpServers": {
    "see-u-ui": {
      "command": "node",
      "args": ["/path/to/see-u-ui-mcp/index.mjs"]
    }
  }
}
```

### Claude Code

```bash
# 已发布
claude mcp add see-u-ui -- npx -y see-u-ui-mcp

# 本地开发
claude mcp add see-u-ui -- node /path/to/see-u-ui-mcp/index.mjs
```

或手动写入 `.mcp.json`（项目级）/ `~/.claude.json`（用户级），结构同上 Cursor 的 `mcpServers`。

### 通用（任意支持 MCP 的客户端）

传输方式 **stdio**，启动命令 `node index.mjs`（或发布后 `npx see-u-ui-mcp`）。服务启动后在 stderr 打印 `[see-u-ui-mcp] ready`，stdout 仅走 JSON-RPC。

## 验证

```bash
npm test                          # 单元测试和官方 SDK 的 stdio 探针，成功时输出 PROBE_OK
node scripts/probe.mjs /path/to/package/index.mjs  # 验证解包后的服务
npm run bench                     # 当前版本
node scripts/bench.mjs ./old/index.mjs            # 共用 node_modules 的旧版入口
```

对比时使用相同的 Node.js 版本、依赖和注册表。若旧仓库单独安装了依赖，请将 `bench.mjs` 复制到旧仓库的 `scripts/` 下，执行 `node scripts/bench.mjs`。

基准预热后取 9 批的中位数，单位为微秒。每批 `handler` 执行 2,000 次工具回调，每批 `stdio` 通过官方 SDK 串行请求 50 次，包含 JSON-RPC 编解码与进程间传输。两项均不计服务启动时间。

## 维护

库组件有更新时，在 `see-u-ui` 库执行 `pnpm ai:gen` 重建 registry，再在本包 `npm run sync` 同步，最后发版。
