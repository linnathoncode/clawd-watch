// Builds sheet/subagents.html, the previews of Clawd with several subagents, from
// sheet/subagents.src.html: inlines Clawd's drawings from sheet/clawd-animations.html, so the
// result is one standalone page.
//
//   node scripts/build-subagents.mjs

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = p => readFileSync(join(root, p), 'utf8')

const sheet = read('sheet/clawd-animations.html')
const from = sheet.indexOf("  const CLAY = '#D97757'")
const to = sheet.indexOf('  const svgFor = a => {')
if (from < 0 || to < from) throw new Error('could not find the drawings in sheet/clawd-animations.html')

const colours = '{ CLAY, LIGHT, SHADE, DARK, INK, PAPER, BLUE, DUST, WOOD, GOLD, TEAL, PLUM, PINK, GREEN }'
const defs = `window.CLAWD = (() => {\n${sheet.slice(from, to)}  return { ANIMS, ALTS, sprite, base, blink, d, r, C: ${colours} };\n})();`

const out = read('sheet/subagents.src.html').replace('<!--@@DEFS@@-->', () => `<script>\n${defs}\n</script>`)
writeFileSync(join(root, 'sheet/subagents.html'), out)
console.log(`sheet/subagents.html: ${(out.length / 1024).toFixed(0)} KB`)
