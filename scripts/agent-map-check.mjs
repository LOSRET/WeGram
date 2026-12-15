import fs from 'node:fs'
import path from 'node:path'
import {
  AGENT_DIR,
  CODE_MAP_PATH,
  ROOT,
  buildCodeMap,
  listMarkdownFiles,
  readAgentCatalog,
  serializeCodeMap,
} from './agent-map-lib.mjs'

const failures = []
const relative = (absolutePath) => path.relative(ROOT, absolutePath).split(path.sep).join('/')

function check(condition, message) {
  if (!condition) failures.push(message)
}

function nonEmptyLineCount(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines.length
}

function findLayerAgentFiles(relativeDir) {
  const absoluteDir = path.join(ROOT, relativeDir)
  if (!fs.existsSync(absoluteDir)) return []
  const result = []
  const stack = [absoluteDir]
  while (stack.length > 0) {
    const current = stack.pop()
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (['node_modules', 'out', 'dist', '.cache', '.git'].includes(entry.name)) continue
        stack.push(path.join(current, entry.name))
      } else if (entry.name === 'AGENTS.md') {
        result.push(path.join(current, entry.name))
      }
    }
  }
  return result.sort()
}

// 1. The generated code map must match the source tree.
const expectedMap = serializeCodeMap(buildCodeMap())
const actualMap = fs.existsSync(CODE_MAP_PATH) ? fs.readFileSync(CODE_MAP_PATH, 'utf8') : ''
check(
  actualMap === expectedMap,
  'docs/agent/code-map.json is missing or stale. Run `pnpm map:build`.',
)

// 2. Agent metadata and required structure.
const catalog = readAgentCatalog()
const recipeIds = new Set(catalog.recipes.map((entry) => entry.id))
check(catalog.features.length > 0, 'No feature cards found under docs/agent/features.')
check(catalog.recipes.length > 0, 'No recipes found under docs/agent/recipes.')

const cardHeadings = ['## 先看哪里', '## 改动落点', '## 约束与坑', '## 验证']
const recipeHeadings = ['## 何时用', '## 步骤', '## 验证']

for (const card of catalog.features) {
  check(card.aliases.length > 0, `${card.file}: frontmatter needs aliases.`)
  for (const heading of cardHeadings) {
    check(card.raw.includes(`\n${heading}\n`), `${card.file}: missing heading "${heading}".`)
  }
  for (const recipeId of card.recipes) {
    check(recipeIds.has(recipeId), `${card.file}: unknown recipe "${recipeId}".`)
  }
  const lines = nonEmptyLineCount(card.raw)
  const bytes = Buffer.byteLength(card.raw, 'utf8')
  check(lines <= 140, `${card.file}: ${lines} lines exceeds the 140-line feature-card budget.`)
  check(bytes <= 18000, `${card.file}: ${bytes} bytes exceeds the 18 KB feature-card budget.`)
}

for (const recipe of catalog.recipes) {
  check(recipe.aliases.length > 0, `${recipe.file}: frontmatter needs aliases.`)
  for (const heading of recipeHeadings) {
    check(recipe.raw.includes(`\n${heading}\n`), `${recipe.file}: missing heading "${heading}".`)
  }
  const lines = nonEmptyLineCount(recipe.raw)
  const bytes = Buffer.byteLength(recipe.raw, 'utf8')
  check(lines <= 180, `${recipe.file}: ${lines} lines exceeds the 180-line recipe budget.`)
  check(bytes <= 22000, `${recipe.file}: ${bytes} bytes exceeds the 22 KB recipe budget.`)
}

const layerAgents = [...findLayerAgentFiles('apps'), ...findLayerAgentFiles('packages')]

// 3. Budgets for the always-loaded root, layer guides, and the two navigation pages.
const rootPath = path.join(ROOT, 'CLAUDE.md')
const rootText = fs.readFileSync(rootPath, 'utf8')
const rootLines = nonEmptyLineCount(rootText)
const rootBytes = Buffer.byteLength(rootText, 'utf8')
check(rootLines <= 180, `CLAUDE.md: ${rootLines} lines exceeds the 180-line budget.`)
check(rootBytes <= 18000, `CLAUDE.md: ${rootBytes} bytes exceeds the 18 KB budget.`)
check(rootText.includes('pnpm where'), 'CLAUDE.md: routing entry must mention `pnpm where`.')
check(
  rootText.includes('docs/agent/ROUTER.md'),
  'CLAUDE.md: routing entry must link docs/agent/ROUTER.md.',
)

for (const agentPath of layerAgents) {
  const text = fs.readFileSync(agentPath, 'utf8')
  const lines = nonEmptyLineCount(text)
  const bytes = Buffer.byteLength(text, 'utf8')
  const name = relative(agentPath)
  check(lines <= 140, `${name}: ${lines} lines exceeds the 140-line layer AGENTS budget.`)
  check(bytes <= 18000, `${name}: ${bytes} bytes exceeds the 18 KB layer AGENTS budget.`)
}

for (const page of ['README.md', 'ROUTER.md']) {
  const pagePath = path.join(AGENT_DIR, page)
  if (!fs.existsSync(pagePath)) {
    failures.push(`Missing docs/agent/${page}.`)
    continue
  }
  const text = fs.readFileSync(pagePath, 'utf8')
  const lines = nonEmptyLineCount(text)
  const bytes = Buffer.byteLength(text, 'utf8')
  check(lines <= 180, `docs/agent/${page}: ${lines} lines exceeds the 180-line budget.`)
  check(bytes <= 22000, `docs/agent/${page}: ${bytes} bytes exceeds the 22 KB budget.`)
}

// 4. Every card and recipe is discoverable from ROUTER.md.
const routerPath = path.join(AGENT_DIR, 'ROUTER.md')
const routerText = fs.existsSync(routerPath) ? fs.readFileSync(routerPath, 'utf8') : ''
for (const entry of [...catalog.features, ...catalog.recipes]) {
  const target = entry.file.replace('docs/agent/', '')
  check(routerText.includes(target), `docs/agent/ROUTER.md does not link ${entry.file}.`)
}

// 5. Relative Markdown links in the entry docs, agent docs, and layer guides must resolve.
const linkDocs = [
  rootPath,
  ...listMarkdownFiles('docs/agent').map((file) => path.join(ROOT, file)),
  ...layerAgents,
]
let linkCount = 0
for (const docPath of linkDocs) {
  if (!fs.existsSync(docPath)) continue
  const text = fs.readFileSync(docPath, 'utf8').replace(/```[\s\S]*?```/g, '')
  for (const match of text.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    const rawTarget = match[1].trim()
    const target =
      rawTarget.startsWith('<') && rawTarget.endsWith('>') ? rawTarget.slice(1, -1) : rawTarget
    if (/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(target)) continue
    let withoutFragment = target.split('#')[0]
    try {
      withoutFragment = decodeURIComponent(withoutFragment)
    } catch {
      // Keep the original text for the error message below.
    }
    if (!withoutFragment) continue
    const resolved = withoutFragment.startsWith('/')
      ? path.join(ROOT, withoutFragment.slice(1))
      : path.resolve(path.dirname(docPath), withoutFragment)
    linkCount += 1
    check(fs.existsSync(resolved), `${relative(docPath)}: broken link "${target}".`)
  }
}

if (failures.length > 0) {
  console.error(`Agent map check failed (${failures.length}):`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

const symbolCount = JSON.parse(actualMap).files.reduce(
  (total, file) => total + file.symbols.length,
  0,
)
console.log(
  `Agent map check passed: ${catalog.features.length} feature cards, ${catalog.recipes.length} recipes, ${layerAgents.length} layer guides, ${linkCount} links, ${symbolCount} indexed symbols.`,
)
