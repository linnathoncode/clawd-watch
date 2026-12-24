// Builds sheet/subagents.html, the previews of Clawd with several subagents, from
// sheet/subagents.src.html: inlines Clawd's drawings from sheet/clawd-animations.html, so the
// result is one standalone page.
// Needs Node 22.13 or newer (it reads a .ts file).
//
//   node scripts/build-subagents.mjs

import { readFileSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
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

// Take B is drawn by the plugin's own code (hooks/strip.ts), so the page shows what ships.
const plain = p => stripTypeScriptTypes(read(p)).replace(/^import .*$/gm, '').replace(/^export /gm, '')
const figure = read('hooks/sprites.ts').match(/^export const FIGURE.*$/gm).join('\n').replace(/^export /gm, '')
const stripped = `window.STRIP = (() => {\n${figure}\n${plain('hooks/strip.ts')}\nreturn strip;\n})();`

const out = read('sheet/subagents.src.html').replace('<!--@@DEFS@@-->', () => `<script>\n${defs}\n${stripped}\n</script>`)
writeFileSync(join(root, 'sheet/subagents.html'), out)
console.log(`sheet/subagents.html: ${(out.length / 1024).toFixed(0)} KB`)
