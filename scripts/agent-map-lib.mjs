import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const AGENT_DIR = path.join(ROOT, 'docs', 'agent')
export const CODE_MAP_PATH = path.join(AGENT_DIR, 'code-map.json')

const require = createRequire(path.join(ROOT, 'apps', 'desktop', 'package.json'))
const ts = require('typescript')

const SOURCE_ROOTS = [
  ...fs
    .readdirSync(path.join(ROOT, 'packages'), { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && fs.existsSync(path.join(ROOT, 'packages', entry.name, 'src')),
    )
    .map((entry) => `packages/${entry.name}/src`)
    .sort(),
  'apps/desktop/src/main',
  'apps/desktop/src/preload',
  'apps/desktop/src/renderer/src',
]

function toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function walkSourceFiles(relativeDir) {
  const absoluteDir = path.join(ROOT, relativeDir)
  const result = []
  for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
    const relative = `${relativeDir}/${entry.name}`
    if (entry.isDirectory()) {
      result.push(...walkSourceFiles(relative))
      continue
    }
    if (!/\.(ts|tsx)$/.test(entry.name) || /\.d\.ts$/.test(entry.name)) continue
    result.push(relative)
  }
  return result
}

function layerOf(filePath) {
  if (filePath.startsWith('packages/protocol/')) return 'protocol'
  if (filePath.startsWith('packages/adapter-contract/')) return 'adapter-contract'
  if (filePath.startsWith('packages/mock-')) return 'mock'
  if (filePath.startsWith('apps/desktop/src/main/')) return 'main'
  if (filePath.startsWith('apps/desktop/src/preload/')) return 'preload'
  if (filePath.startsWith('apps/desktop/src/renderer/')) return 'renderer'
  return 'other'
}

function hasModifier(node, kind) {
  return Boolean(node.modifiers?.some((modifier) => modifier.kind === kind))
}

function compact(text) {
  return text.replace(/\s+/g, ' ').trim()
}

function clip(text, length = 220) {
  const value = compact(text)
  return value.length > length ? `${value.slice(0, length - 1)}…` : value
}

function symbolKind(node) {
  if (ts.isFunctionDeclaration(node)) return 'function'
  if (ts.isClassDeclaration(node)) return 'class'
  if (ts.isInterfaceDeclaration(node)) return 'interface'
  if (ts.isTypeAliasDeclaration(node)) return 'type'
  if (ts.isEnumDeclaration(node)) return 'enum'
  return 'const'
}

function symbolDetail(node, sourceFile, sourceText, kind) {
  const start = node.getStart(sourceFile)
  if (kind === 'function') {
    if (node.body) {
      return clip(sourceText.slice(start, node.body.getStart(sourceFile)))
    }
    return clip(node.getText(sourceFile))
  }
  if (kind === 'class') {
    if (node.members?.length) {
      const firstMember = node.members[0]
      return clip(sourceText.slice(start, firstMember.getStart(sourceFile)).replace(/[{\s]+$/, ''))
    }
    return clip(node.getText(sourceFile))
  }
  if (kind === 'interface') {
    const heritage = node.heritageClauses
      ?.map((clause) => compact(clause.getText(sourceFile)))
      .join(' ')
    return clip(`interface ${node.name.text}${heritage ? ` ${heritage}` : ''}`)
  }
  return clip(node.getText(sourceFile))
}

function parseSourceFile(relativePath) {
  const absolutePath = path.join(ROOT, relativePath)
  const sourceText = fs.readFileSync(absolutePath, 'utf8')
  const kind = relativePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sourceFile = ts.createSourceFile(
    relativePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    kind,
  )
  const symbols = []
  const importSpecifiers = []

  for (const node of sourceFile.statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      importSpecifiers.push(node.moduleSpecifier.text)
      continue
    }
    if (ts.isVariableStatement(node)) {
      const exported = hasModifier(node, ts.SyntaxKind.ExportKeyword)
      for (const declaration of node.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue
        const type = declaration.type ? `: ${compact(declaration.type.getText(sourceFile))}` : ''
        let initializer = ''
        if (
          declaration.initializer &&
          (ts.isArrowFunction(declaration.initializer) ||
            ts.isFunctionExpression(declaration.initializer))
        ) {
          initializer = ' = <function>'
        }
        symbols.push({
          name: declaration.name.text,
          kind: 'const',
          line: sourceFile.getLineAndCharacterOfPosition(declaration.getStart(sourceFile)).line + 1,
          exported,
          detail: clip(`${declaration.name.text}${type}${initializer}`),
        })
      }
      continue
    }
    const named =
      ts.isFunctionDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isEnumDeclaration(node)
    if (!named || !node.name) continue
    const kindName = symbolKind(node)
    symbols.push({
      name: node.name.text,
      kind: kindName,
      line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
      exported:
        hasModifier(node, ts.SyntaxKind.ExportKeyword) ||
        hasModifier(node, ts.SyntaxKind.DefaultKeyword),
      detail: symbolDetail(node, sourceFile, sourceText, kindName),
    })
  }

  return {
    path: relativePath,
    layer: layerOf(relativePath),
    test: /\.(test|spec)\.(ts|tsx)$/.test(relativePath),
    lines: sourceText.split('\n').length,
    imports: [...new Set(importSpecifiers)].sort(),
    symbols,
  }
}

function buildPackageEntries() {
  const entries = new Map()
  for (const entry of fs.readdirSync(path.join(ROOT, 'packages'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const manifestPath = path.join(ROOT, 'packages', entry.name, 'package.json')
    if (!fs.existsSync(manifestPath)) continue
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    const sourceEntry = `packages/${entry.name}/src/index.ts`
    if (manifest.name && fs.existsSync(path.join(ROOT, sourceEntry)))
      entries.set(manifest.name, sourceEntry)
  }
  return entries
}

function resolveImports(files) {
  const fileSet = new Set(files.map((file) => file.path))
  const packageEntries = buildPackageEntries()
  const resolveSpecifier = (fromPath, specifier) => {
    if (packageEntries.has(specifier)) return packageEntries.get(specifier)
    if (!specifier.startsWith('.')) return null
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), specifier))
    const variants = [base]
    if (/\.(js|jsx|mjs|cjs)$/.test(base)) variants.push(base.replace(/\.(js|jsx|mjs|cjs)$/, ''))
    for (const variant of [...variants]) {
      if (/\.(ts|tsx)$/.test(variant)) continue
      variants.push(
        `${variant}.ts`,
        `${variant}.tsx`,
        `${variant}/index.ts`,
        `${variant}/index.tsx`,
      )
    }
    return variants.find((candidate) => fileSet.has(candidate)) ?? null
  }
  for (const file of files) {
    file.imports = [
      ...new Set(
        file.imports.map((specifier) => resolveSpecifier(file.path, specifier)).filter(Boolean),
      ),
    ].sort()
  }
}

export function buildCodeMap() {
  const paths = [...new Set(SOURCE_ROOTS.flatMap((root) => walkSourceFiles(root)))].sort()
  const files = paths.map((relativePath) => parseSourceFile(relativePath))
  resolveImports(files)
  return {
    schemaVersion: 1,
    generatedBy: 'pnpm map:build',
    roots: SOURCE_ROOTS,
    files,
  }
}

export function serializeCodeMap(map) {
  const files = map.files.map((file) => `    ${JSON.stringify(file)}`).join(',\n')
  return [
    '{',
    `  "schemaVersion": ${map.schemaVersion},`,
    `  "generatedBy": ${JSON.stringify(map.generatedBy)},`,
    `  "roots": ${JSON.stringify(map.roots)},`,
    '  "files": [',
    files,
    '  ]',
    '}',
    '',
  ].join('\n')
}

export function readCodeMap() {
  return JSON.parse(fs.readFileSync(CODE_MAP_PATH, 'utf8'))
}

export function testsForFile(map, sourcePath) {
  const extension = path.posix.extname(sourcePath)
  const base = sourcePath.slice(0, -extension.length)
  const localTests = new Set([`${base}.test.ts`, `${base}.test.tsx`])
  return map.files
    .filter((file) => file.test && (file.imports.includes(sourcePath) || localTests.has(file.path)))
    .map((file) => file.path)
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)
  if (!match) return null
  const fields = {}
  for (const line of match[1].split(/\r?\n/)) {
    const separator = line.indexOf(':')
    if (separator === -1) continue
    fields[line.slice(0, separator).trim()] = line.slice(separator + 1).trim()
  }
  return fields
}

function listMarkdown(directory) {
  if (!fs.existsSync(directory)) return []
  return fs
    .readdirSync(directory)
    .filter((name) => name.endsWith('.md'))
    .sort()
}

function readEntries(kind) {
  const directory = path.join(AGENT_DIR, kind)
  return listMarkdown(directory).map((name) => {
    const filePath = path.join(directory, name)
    const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n')
    const fields = parseFrontmatter(raw) ?? {}
    const list = (value) =>
      (value ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    return {
      id: name.replace(/\.md$/, ''),
      kind,
      title: fields.title ?? name.replace(/\.md$/, ''),
      aliases: list(fields.aliases),
      recipes: list(fields.recipes),
      file: `docs/agent/${kind}/${name}`,
      raw,
      body: raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ''),
    }
  })
}

export function readAgentCatalog() {
  return {
    features: readEntries('features'),
    recipes: readEntries('recipes'),
  }
}

export function listMarkdownFiles(relativeDir = 'docs/agent') {
  const absoluteDir = path.join(ROOT, relativeDir)
  const result = []
  for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
    const relative = `${relativeDir}/${entry.name}`
    if (entry.isDirectory()) result.push(...listMarkdownFiles(relative))
    else if (entry.name.endsWith('.md')) result.push(relative)
  }
  return result.sort()
}

export function toPosixPath(filePath) {
  return toPosix(filePath)
}
