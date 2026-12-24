// The strip Clawd shows while several subagents work: one soft dark screen across the whole
// row, Clawd at its left end, and a square per subagent running out from him. A working square
// breathes (clay); a finished one is green and still. The strip lays itself out with media
// queries on its own width, since a plugin is not told how many pixels its row has.
import { FIGURE, FIGURE_CSS } from './sprites'

export type Square = { done: boolean; fresh?: boolean } // `fresh` turns green as the strip appears

export const STRIP_HEIGHT = 45

// In px: a square's side for 1, 2 and 3 rows. With the same gap and margin each fills the height.
const SIDES = [33, 15, 9] as const
const GAP = 3
const PAD = 6
const LEFT = 80 // where the squares start, Clawd before them
const SNUG = 230 // rows are added once the squares would run wider than this
const MOST = 300 // past this many no panel fits squares, so only the bar is drawn

const CLAY = '#D97757'
const DONE = '#6CC174'
const SCREEN = '#0E1113' // darker than the app's dark panel, so it shows there without an outline

// Columns when `n` squares make `rows` rows, and the px they take.
const columns = (n: number, rows: number) => Math.ceil(n / rows)
const wide = (n: number, rows: number) => columns(n, rows) * ((SIDES[rows - 1] ?? 9) + GAP) - GAP

// The layouts for `n` squares: rows, square side, and the strip width each one needs. The first
// is the one shown given room; a narrower strip moves on to the next, and then to the bar.
export function layouts(n: number): { rows: number; side: number; columns: number; needs: number }[] {
  if (n > MOST) return []
  return SIDES.map((side, i) => ({ rows: i + 1, side, columns: columns(n, i + 1), needs: LEFT + wide(n, i + 1) + PAD }))
    .filter(l => l.rows === SIDES.length || wide(n, l.rows) <= SNUG)
}

export function strip(squares: readonly Square[]): string {
  const n = squares.length
  const done = squares.filter(s => s.done).length
  const share = n ? done / n : 0
  const fresh = squares.some(s => s.fresh)
  const fits = layouts(n)

  const grids = fits.map(l => {
    const cells = squares.map((s, i) => {
      const col = i % l.columns
      const row = Math.floor(i / l.columns)
      const box = `x="${LEFT + col * (l.side + GAP)}" y="${PAD + row * (l.side + GAP)}" width="${l.side}" height="${l.side}"`
      if (s.done && !s.fresh) return `<rect ${box} fill="${DONE}"/>`
      // Each square breathes a little after the one before it, so a slow ripple runs along the rows.
      const lag = ((col * 0.22 + row * 0.4) % 3.6) - 3.6
      const working = `<rect class="work" ${box} fill="${CLAY}" style="animation-delay:${lag.toFixed(2)}s"/>`
      return s.fresh ? `<g class="ends">${working}</g><rect class="done" ${box} fill="${DONE}"/>` : working
    })
    return `<g class="grid r${l.rows}">${cells.join('')}</g>`
  })
  const shows = fits.map((l, i) => {
    const roomier = fits[i - 1]
    return `@media (min-width:${l.needs}px)${roomier ? ` and (max-width:${roomier.needs - 0.02}px)` : ''}{.r${l.rows}{display:inline}}`
  })
  const last = fits[fits.length - 1]
  if (last) shows.push(`@media (min-width:${last.needs}px){.bar{display:none}}`)

  const css = `${FIGURE_CSS}
    #clawd-strip{display:block;width:100vw;height:${STRIP_HEIGHT}px}
    .screen{width:100%;rx:9px} .grid{display:none} .grid rect,.bar rect{rx:2px} ${shows.join('')}
    .all{width:calc(100% - ${LEFT + PAD}px)} .share{width:calc((100% - ${LEFT + PAD}px) * ${share.toFixed(4)})}
    .look{transform:translate(1px,0)}
    .blink{animation:blink 4.4s infinite} .squash{animation:stand 3.6s ease-in-out infinite}
    .work{transform-origin:50% 50%;animation:breathe 3.6s ease-in-out infinite}
    @keyframes blink{0%,90%,97%,100%{transform:scaleY(1)}93.5%{transform:scaleY(.1)}}
    @keyframes stand{0%,100%{transform:scale(1,1)}50%{transform:scale(.99,1.03)}}
    @keyframes breathe{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.82);opacity:.55}}
    ${fresh ? `.ends{opacity:0;animation:ends 1.2s steps(1)} .done{transform-origin:50% 50%;animation:done 1.8s ease-out}
    .eyes-n{animation:eyes 3s steps(1)} .eyes-h{animation:smile 3s steps(1)}
    @keyframes ends{0%{opacity:1}100%{opacity:0}}
    @keyframes done{0%,66%{opacity:0;transform:scale(.82)}67%{opacity:1;transform:scale(.82)}84%{transform:scale(1.06)}100%{opacity:1;transform:scale(1)}}
    @keyframes eyes{0%{opacity:1}42%{opacity:0}95%{opacity:1}} @keyframes smile{0%{opacity:0}42%{opacity:1}95%{opacity:0}}` : ''}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}`.replace(/\s+/g, ' ')

  return `<svg id="clawd-strip" xmlns="http://www.w3.org/2000/svg" width="1600" height="${STRIP_HEIGHT}" role="img" aria-label="${stripLabel(squares)}"><style>${css}</style>`
    + `<rect class="screen" height="${STRIP_HEIGHT}" fill="${SCREEN}"/>`
    + `<svg x="6" y="1" width="64" height="44" viewBox="8 8.5 16 11" shape-rendering="crispEdges">${FIGURE}</svg>`
    + `<g class="bar"><rect class="all" x="${LEFT}" y="15" height="15" fill="${CLAY}"/><rect class="share" x="${LEFT}" y="15" height="15" fill="${DONE}"/></g>`
    + `${grids.join('')}</svg>`
}

export function stripLabel(squares: readonly Square[]): string {
  return `Clawd watching ${squares.length} agents, ${squares.filter(s => s.done).length} done`
}
