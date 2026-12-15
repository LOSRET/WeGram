import fs from 'node:fs'
import path from 'node:path'
import { ROOT, readAgentCatalog, readCodeMap, testsForFile } from './agent-map-lib.mjs'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const query = args
  .filter((arg) => arg !== '--json')
  .join(' ')
  .trim()
const map = readCodeMap()
const catalog = readAgentCatalog()

function normalize(value) {
  return value.normalize('NFKC').toLowerCase()
}

function asciiTerms(value) {
  const matches = value.match(/[A-Za-z_][A-Za-z0-9_]*(?::[A-Za-z_][A-Za-z0-9_]*)?/g) ?? []
  return [...new Set(matches.map((term) => term.toLowerCase()).filter((term) => term.length >= 2))]
}

function looksLikeCodeAlias(alias) {
  return (
    /^[A-Za-z_][A-Za-z0-9_:-]*$/.test(alias) &&
    (alias.length >= 4 || /[_:]/.test(alias)) &&
    (/[A-Z]/.test(alias.slice(1)) || /[_:]/.test(alias) || alias.includes('-'))
  )
}

function scoreEntry(entry, q, tokens) {
  const aliases = entry.aliases.map((alias) => normalize(alias))
  const hits = []
  let score = 0
  if (q.length >= 2 && normalize(entry.title).includes(q)) score += 12
  for (let index = 0; index < aliases.length; index += 1) {
    const alias = aliases[index]
    if (alias.length < 2) continue
    let matched = false
    if (q === alias) {
      score += 30
      matched = true
    } else if (q.includes(alias)) {
      score += 10 + alias.length * 2
      matched = true
    } else if (tokens.includes(alias)) {
      score += 8 + alias.length
      matched = true
    }
    if (matched && !hits.includes(entry.aliases[index])) hits.push(entry.aliases[index])
  }
  return { score, hits }
}

function matchScore(term, candidate) {
  if (candidate === term) return 14
  if (candidate.startsWith(term)) return 8
  if (candidate.includes(term)) return 4
  return 0
}

if (!query) {
  console.log('用法: pnpm where "<中文功能名 / 英文标识符 / 协议通道>"')
  console.log('\n可用功能卡:')
  for (const feature of catalog.features) console.log(`  ${feature.title}  (${feature.file})`)
  process.exit(0)
}

const normalizedQuery = normalize(query)
const directTerms = asciiTerms(query)
const cardMatches = catalog.features
  .map((entry) => ({ entry, ...scoreEntry(entry, normalizedQuery, directTerms) }))
  .filter((item) => item.score > 0)
  .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
  .slice(0, 4)
const recipeMatches = catalog.recipes
  .map((entry) => ({ entry, ...scoreEntry(entry, normalizedQuery, directTerms) }))
  .filter((item) => item.score > 0)
  .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
  .slice(0, 4)

const recipeById = new Map(catalog.recipes.map((entry) => [entry.id, entry]))
const recommendedRecipes = []
for (const card of cardMatches.slice(0, 2)) {
  for (const id of card.entry.recipes) {
    const recipe = recipeById.get(id)
    if (recipe && !recommendedRecipes.some((entry) => entry.id === id))
      recommendedRecipes.push(recipe)
  }
}

const expandedTerms = []
for (const card of cardMatches.slice(0, 2)) {
  for (const alias of card.entry.aliases) {
    if (!looksLikeCodeAlias(alias)) continue
    const normalized = alias.toLowerCase()
    if (!directTerms.includes(normalized) && !expandedTerms.includes(normalized)) {
      expandedTerms.push(normalized)
    }
  }
}

const directMultiplier = 1
const expandedMultiplier = 0.55
const fileScores = new Map()
for (const file of map.files) {
  if (file.test) continue
  const pathLower = file.path.toLowerCase()
  let bestPathScore = 0
  for (const term of directTerms) {
    const value = matchScore(term, pathLower)
    if (value > 0) bestPathScore = Math.max(bestPathScore, value * 0.6 * directMultiplier)
  }
  for (const term of expandedTerms) {
    const value = matchScore(term, pathLower)
    if (value > 0) bestPathScore = Math.max(bestPathScore, value * 0.6 * expandedMultiplier)
  }
  const matchingSymbols = []
  for (const symbol of file.symbols) {
    const nameLower = symbol.name.toLowerCase()
    let score = 0
    for (const term of directTerms) score += matchScore(term, nameLower) * directMultiplier
    for (const term of expandedTerms) score += matchScore(term, nameLower) * expandedMultiplier
    if (score > 0) matchingSymbols.push({ ...symbol, score })
  }
  matchingSymbols.sort((a, b) => b.score - a.score || a.line - b.line)
  const score = bestPathScore + (matchingSymbols[0]?.score ?? 0)
  if (score > 0) fileScores.set(file.path, { file, score, symbols: matchingSymbols.slice(0, 4) })
}

const codeFiles = [...fileScores.values()]
  .sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path))
  .slice(0, 16)

const relatedTests = new Set()
for (const item of codeFiles) {
  for (const testPath of testsForFile(map, item.file.path)) relatedTests.add(testPath)
}

const literalHits = []
const literalTerms = directTerms.filter((term) => term.length >= 5 || /[_:]/.test(term))
const scanOrder = [...map.files.filter((file) => !file.test), ...map.files.filter((file) => file.test)]
for (const term of literalTerms) {
  let sourceHits = 0
  let testHits = 0
  for (const file of scanOrder) {
    if (sourceHits >= 8 && testHits >= 4) break
    if (file.test && testHits >= 4) continue
    if (!file.test && sourceHits >= 8) continue
    const lines = fs.readFileSync(path.join(ROOT, file.path), 'utf8').split(/\r?\n/)
    for (let index = 0; index < lines.length; index += 1) {
      if (!lines[index].toLowerCase().includes(term)) continue
      const hit = {
        file: file.path,
        line: index + 1,
        term,
        text: lines[index].trim().slice(0, 180),
      }
      literalHits.push(hit)
      if (file.test) testHits += 1
      else sourceHits += 1
      if (sourceHits >= 8 || testHits >= 4) break
    }
  }
}

const result = {
  query,
  cards: cardMatches.map((item) => ({
    title: item.entry.title,
    file: item.entry.file,
    hits: item.hits,
  })),
  recipes: recipeMatches.map((item) => ({
    title: item.entry.title,
    file: item.entry.file,
    hits: item.hits,
  })),
  recommendedRecipes: recommendedRecipes.map((entry) => ({ title: entry.title, file: entry.file })),
  files: codeFiles.map((item) => ({
    path: item.file.path,
    layer: item.file.layer,
    score: Number(item.score.toFixed(2)),
    symbols: item.symbols.map((symbol) => ({
      name: symbol.name,
      kind: symbol.kind,
      line: symbol.line,
      detail: symbol.detail,
    })),
  })),
  tests: [...relatedTests].sort().slice(0, 20),
  literalHits,
}

if (asJson) {
  console.log(JSON.stringify(result, null, 2))
} else {
  console.log(`查询：${query}`)
  if (result.cards.length === 0) {
    console.log('功能卡：未命中。可运行 `pnpm where` 查看全部卡片，或改用英文标识符/协议通道。')
  } else {
    console.log('功能卡：')
    for (const card of result.cards) {
      console.log(
        `  - ${card.title}  (${card.file})${card.hits.length ? `  命中: ${card.hits.join(', ')}` : ''}`,
      )
    }
  }
  const recipes = [
    ...result.recipes,
    ...result.recommendedRecipes
      .filter((item) => !result.recipes.some((recipe) => recipe.file === item.file))
      .map((item) => ({ ...item, hits: [] })),
  ]
  if (recipes.length > 0) {
    console.log('改动配方：')
    for (const recipe of recipes) {
      console.log(
        `  - ${recipe.title}  (${recipe.file})${recipe.hits?.length ? `  命中: ${recipe.hits.join(', ')}` : ''}`,
      )
    }
  }
  if (result.files.length > 0) {
    console.log('代码候选（先读功能卡，再按需打开这些位置）：')
    for (const file of result.files) {
      console.log(`  [${file.layer}] ${file.path}`)
      for (const symbol of file.symbols) {
        console.log(`      L${symbol.line} ${symbol.kind} ${symbol.detail}`)
      }
    }
  }
  if (result.tests.length > 0) {
    console.log('相关测试：')
    for (const testPath of result.tests) console.log(`  ${testPath}`)
  }
  if (result.literalHits.length > 0) {
    console.log('字面量/通道命中：')
    for (const hit of result.literalHits) {
      console.log(`  ${hit.file}:${hit.line}  ${hit.text}`)
    }
  }
  console.log(
    '下一步：打开命中的功能卡，只看它指向的文件/行段和直接依赖；新增跨层路径时按配方执行。改动后若入口/流程/约束变化，更新对应卡片；符号有增减时运行 `pnpm map:build`。',
  )
}
