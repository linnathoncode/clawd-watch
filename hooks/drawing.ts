// Turns a frame into the SVG on screen: the laptop glow phase, the two layers, and exits
// that ease each body part back to standing from wherever its loop had it.
import type { Frame, Screen, Showing } from '../types'
import type { Part } from './sprites'
import { EXITS, SPRITES } from './sprites'

// The laptop screen's flicker loop, in ms (the sheet's glow). Each frame at the laptop
// starts the flicker where the clock has it, so a switch keeps the light steady.
const GLOW_MS = 1100

// `since` is when the frame started, so the same frame always draws the same SVG.
export function inPhase(svg: string, since: number): string {
  if (!svg.includes('class="glow"')) return svg
  return svg.replace('</style>', `[id^=clawd-] .glow{animation-delay:-${since % GLOW_MS}ms !important}</style>`)
}

// The SVG a frame draws.
export function drawing({ frame, since, elapsed }: Showing): string {
  const svg = frame.endsWith('-out') ? exitFrame(frame, elapsed).svg : (SPRITES[frame] ?? SPRITES.listening ?? '')
  return inPhase(svg, since)
}

// What each of the two layers draws.
export function slots(s: Screen): [string | null, string | null] {
  const out: [string | null, string | null] = [null, null]
  if (s.prior) out[s.prior.slot] = drawing(s.prior)
  out[s.slot] = drawing(s)
  return out
}

// An exit brings Clawd back to standing from wherever the loop it cut into had him (see
// scripts/build-sprites.mjs): each part eases from its pose at that moment, worked out here
// from the loop's keyframes, while the props leave.
export const LEAVE_MS = 500 // an exit with nothing to settle: the props leaving

export const EXIT_SLACK_MS = 50 // the drawing starts a moment after the frame is written

export const mod = (x: number, m: number) => ((x % m) + m) % m

// CSS timing functions, as the share of the way from one keyframe to the next at `t`.
const CURVES: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
}

export function eased(timing: string, t: number): number {
  const steps = /steps\(\s*(\d+)/.exec(timing)
  if (steps) return Math.floor(t * Number(steps[1])) / Number(steps[1])
  const bezier = /cubic-bezier\(([^)]*)\)/.exec(timing)
  const [x1, y1, x2, y2] = bezier ? (bezier[1] ?? '').split(',').map(Number) : (CURVES[timing] ?? CURVES.ease ?? [0, 0, 1, 1])
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3
  // The curve's x runs one way from 0 to 1: find where it is `t`, then read y there.
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (at(x1 ?? 0, x2 ?? 1, mid) < t) lo = mid
    else hi = mid
  }
  return at(y1 ?? 0, y2 ?? 1, (lo + hi) / 2)
}

// A transform as its functions, two-argument ones always given both: `translate(1px)` is
// `translate(1px,0)`, `scale(.9)` is `scale(.9,.9)`; `none` is no functions.
type Fn = { name: string; args: { n: number; unit: string }[] }

function functions(value: string): Fn[] {
  return [...value.matchAll(/([\w]+)\(([^)]*)\)/g)].map(([, name = '', list = '']) => {
    const args = list.split(',').map(s => {
      const m = /(-?[\d.]+)([a-z%]*)/.exec(s.trim())
      return { n: Number(m?.[1] ?? 0), unit: m?.[2] ?? '' }
    })
    if ((name === 'translate' || name === 'scale') && args.length === 1) args.push(name === 'scale' ? { ...args[0]! } : { n: 0, unit: '' })
    return { name, args }
  })
}

const still = (fn: Fn): Fn => ({ name: fn.name, args: fn.args.map(a => ({ n: fn.name.startsWith('scale') ? 1 : 0, unit: a.unit })) })

// The pose `share` of the way from transform (or opacity) `a` to `b`.
export function between(a: string, b: string, share: number): string {
  if (!/\(/.test(a + b) && a !== 'none' && b !== 'none') return String(Number(a) + (Number(b) - Number(a)) * share)
  let fa = functions(a)
  let fb = functions(b)
  if (fa.length === 0) fa = fb.map(still)
  if (fb.length === 0) fb = fa.map(still)
  // Different functions do not blend: take the nearer pose.
  if (fa.length !== fb.length || fa.some((f, i) => f.name !== fb[i]?.name || f.args.length !== fb[i]?.args.length)) return share < 0.5 ? a : b
  const num = (n: number) => String(Math.round(n * 1000) / 1000)
  return fa
    .map((f, i) => `${f.name}(${f.args.map((x, j) => {
      const y = fb[i]?.args[j] ?? x
      return num(x.n + (y.n - x.n) * share) + (x.unit || y.unit)
    }).join(',')})`)
    .join(' ')
}

// Where `part` has Clawd `elapsed` ms into its loop.
export function poseAt(part: Part, elapsed: number): string {
  const frames = part.frames
  const first = frames[0]?.value ?? 'none'
  // Before a delayed part starts, it has its pose at the start.
  if (elapsed < part.delay) return first
  const run = elapsed - part.delay
  let at = (mod(run, part.ms) / part.ms) * 100
  if (part.alternate && Math.floor(run / part.ms) % 2 === 1) at = 100 - at
  const j = Math.max(0, frames.findLastIndex(f => f.at <= at))
  const from = frames[j]
  const to = frames[j + 1]
  if (!from) return first
  if (!to || to.at === from.at) return from.value
  return between(from.value, to.value, eased(from.ease ?? part.timing, (at - from.at) / (to.at - from.at)))
}

// The exit `frame`, cut in `elapsed` ms into its loop, and how long it takes.
export function exitFrame(frame: Frame, elapsed: number): { svg: string; ms: number } {
  const exit = EXITS[frame]
  let svg = SPRITES[frame] ?? ''
  if (!exit) return { svg, ms: LEAVE_MS }
  exit.parts.forEach((p, i) => {
    svg = svg.replace(`__P${i}__`, poseAt(p, elapsed))
  })
  return { svg, ms: exit.ms }
}
