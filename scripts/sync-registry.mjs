// 构建期把库里的 SSOT registry.json 拷进包内 data/，使本包自包含可独立发布
// 运行：node scripts/sync-registry.mjs
import fs from 'node:fs'
import path from 'node:path'
import url from 'node:url'

const __dirname = path.dirname(url.fileURLToPath(import.meta.url))
const SRC = path.resolve(__dirname, '../../see-u-ui/scripts/gen-ai-meta/registry.json')
const DATA_DIR = path.resolve(__dirname, '../data')
const DEST = path.join(DATA_DIR, 'registry.json')

if (!fs.existsSync(SRC)) {
  console.error('[sync] 源 registry.json 不存在：' + SRC)
  console.error('[sync] 请先在 see-u-ui 库执行 pnpm ai:registry')
  process.exit(1)
}

let reg
try {
  reg = JSON.parse(fs.readFileSync(SRC, 'utf8'))
} catch (e) {
  console.error('[sync] 源 registry.json 解析失败：' + e.message)
  process.exit(1)
}

if (!Array.isArray(reg.components) || reg.components.length === 0) {
  console.error('[sync] registry.json 数据结构异常：缺少 components 数组')
  process.exit(1)
}

if (!reg.version) {
  console.error('[sync] registry.json 缺少 version 字段')
  process.exit(1)
}

if (reg.total !== reg.components.length) {
  console.warn('[sync] 警告：reg.total (' + reg.total + ') 与 components.length (' + reg.components.length + ') 不一致，已按实际数量修正')
  reg.total = reg.components.length
}

const tags = reg.components.map(c => c.tag)
const dupes = tags.filter((t, i) => tags.indexOf(t) !== i)
if (dupes.length) {
  console.error('[sync] 存在重复 tag：' + [...new Set(dupes)].join(', '))
  process.exit(1)
}

fs.mkdirSync(DATA_DIR, { recursive: true })
fs.writeFileSync(DEST, JSON.stringify(reg, null, 2) + '\n', 'utf8')

try {
  const verify = JSON.parse(fs.readFileSync(DEST, 'utf8'))
  if (verify.components.length !== reg.components.length) {
    console.error('[sync] 写入后校验失败：组件数量不匹配')
    process.exit(1)
  }
} catch (e) {
  console.error('[sync] 写入后校验失败：' + e.message)
  process.exit(1)
}

console.log('[sync] ok → data/registry.json  v' + reg.version + '  total=' + reg.total)
