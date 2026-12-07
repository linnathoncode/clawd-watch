// Builds sheet/states.html, the state planner, from sheet/states.src.html: inlines Clawd's drawings
// from sheet/clawd-animations.html, so the result is one standalone page.
//
//   node scripts/build-states.mjs

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = p => readFileSync(join(root, p), 'utf8')

const sheet = read('sheet/clawd-animations.html')
const from = sheet.indexOf("  const CLAY = '#D97757'")
const to = sheet.indexOf('  const svgFor = a => {')
if (from < 0 || to < from) throw new Error('could not find the drawings in sheet/clawd-animations.html')

const defs = `window.CLAWD = (() => {\n${sheet.slice(from, to)}  return { ANIMS, ALTS, sprite, base };\n})();`
const inline = `<script>\n${defs}\n</script>`

const out = read('sheet/states.src.html').replace('<!--@@DEFS@@-->', () => inline)
writeFileSync(join(root, 'sheet/states.html'), out)
console.log(`sheet/states.html: ${(out.length / 1024).toFixed(0)} KB`)
