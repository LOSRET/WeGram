import fs from 'node:fs'
import path from 'node:path'
import { CODE_MAP_PATH, ROOT, buildCodeMap, serializeCodeMap } from './agent-map-lib.mjs'

const map = buildCodeMap()
const text = serializeCodeMap(map)
fs.mkdirSync(path.dirname(CODE_MAP_PATH), { recursive: true })
fs.writeFileSync(CODE_MAP_PATH, text, 'utf8')

const symbolCount = map.files.reduce((total, file) => total + file.symbols.length, 0)
const testCount = map.files.filter((file) => file.test).length
console.log(
  `Agent code map written: ${path.relative(ROOT, CODE_MAP_PATH).split(path.sep).join('/')} (${map.files.length} files, ${symbolCount} symbols, ${testCount} tests)`,
)
