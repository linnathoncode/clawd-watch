// Which animation Clawd plays while Claude waits, and when: the task-to-animation rules,
// the opener, breaks, scrolling and sleep, the pick among each state's animations, and how
// one loop hands over to the next.
import type { AnimId, Frame, Mark, Phase, State, WaitItem } from '../types'

// Timings for the animation Clawd shows while Claude waits, in milliseconds.
export const OPENER_MS = 9000 // the wave, three times over, when the wait begins

const SCROLL_AFTER_MS = 90 * 1000 // a long wait bores Clawd: out comes the phone

const SLEEP_AFTER_MS = 3 * 60 * 1000 // a longer one sends Clawd to sleep

const BREAK_EVERY_MS = 30 * 1000 // now and then, a short break

// The animations each state picks from (the plan worked out in the state planner,
// sheet/states.html). A state with several picks one at random when the wait starts and keeps
// it until the state ends; a break picks again each time it comes round. A break with nothing
// to pick is skipped: the task's own animation keeps playing.
export const PLAN: Record<State, readonly AnimId[]> = {
  opener: ['wave'],
  listening: ['listening', 'bubblegum', 'yawn'],
  thinking: ['thinking'],
  writing: ['writing', 'chalkboard'],
  searching: ['searching'],
  servers: ['idle', 'pocketwatch'],
  'break-listening': [],
  'break-thinking': [],
  'break-writing': ['stretch'],
  'break-searching': [],
  long: ['scrolling'],
  sleep: ['sleeping', 'nightcap', 'nodding'],
}

// How long each task's break lasts: the exit into it plus one whole cycle of the break.
const BREAK_MS: Record<Phase, number> = { writing: 4000, thinking: 8000, searching: 8000, listening: 8000 }

// The slim band's mark for each phase it shows. The opener, breaks and exits come and go too
// quickly for a mark, which stays on the phase they interrupt.
const MARKS: Record<'servers' | 'long' | 'sleep' | Phase, Mark> = {
  listening: 'orbit', thinking: 'orbit', writing: 'orbit', searching: 'orbit', long: 'orbit', servers: 'slow', sleep: 'slow',
}

// One of `state`'s animations for the stretch seeded by `seed` (its start time). `turn` counts
// the breaks, so each one rolls again. The same stretch always picks the same, so the band
// does not change its mind from one tick to the next.
export function pick(state: State, seed: number, turn = 0): AnimId {
  const pool = PLAN[state]
  if (pool.length === 0) return 'idle'
  let h = 2166136261
  for (const c of `${state}|${seed}|${turn}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return pool[(h >>> 0) % pool.length] ?? pool[0] ?? 'idle'
}

// The phase a wait is in once the opener is over, before breaks: what the task shown asks
// for, servers only, or the long waits.
function phaseOf(item: WaitItem | undefined, elapsed: number, now?: number): 'servers' | 'long' | 'sleep' | Phase {
  if (elapsed >= SLEEP_AFTER_MS) return 'sleep'
  if (elapsed >= SCROLL_AFTER_MS) return 'long'
  if (!item || isAmbient(item, now)) return 'servers'
  return taskAnimation(item)
}

// The slim band's mark `elapsed` ms into the wait.
export function markFor(item: WaitItem, now?: number, elapsed = 0): Mark {
  return MARKS[phaseOf(item, elapsed, now)]
}

// Animations that share a prop switch straight to each other, the prop staying put.
const SHARED: readonly AnimId[] = ['writing', 'stretch']

const SEARCH = /\b(grep|rg|find|search\w*|look(ing)? for|locate|explore|scan)\b/i

// A command that works something out (tests, a build, an install) rather than one that just runs.
const WORK = /\b(test\w*|pytest|jest|vitest|build\w*|compil\w*|install\w*|deploy\w*|lint\w*|tsc|cargo|make|gradle|mvn)\b/i

const WRITE = /\b(writ\w*|implement\w*|edit\w*|fix\w*|refactor\w*|creat\w*|add\w*|updat\w*|build\w*|draft\w*)\b/i

// A command that runs alongside Claude rather than one Claude waits on: a dev server, a
// watcher, a tunnel. Matched on the command line alone, since a description like "Set up
// the tests" says nothing about whether it ends.
const SERVE = /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|start|serve|preview|watch)|(?:vite|next|nuxt|astro|remix|wrangler|netlify|vercel|hugo|jekyll)\s+(?:dev|serve)|webpack\s+serve|vite(?:\s|$)|nodemon|uvicorn|gunicorn|flask\s+run|rails\s+s(?:erver)?|manage\.py\s+runserver|php\s+-S|http\.server|http-server|ngrok|cloudflared|(?:docker[- ])?compose\s+up|tail\s+-[fF]|cargo\s+watch|watchexec|live-server)\b|\s--watch\b|\stsc\s+-w\b/i

// A command that has run this long without ending is treated the same way, whatever it is.
const AMBIENT_AFTER_MS = 10 * 60 * 1000

// True when `item` is running alongside Claude, not something Claude is waiting on.
export function isAmbient(item: WaitItem, now?: number): boolean {
  if (item.kind !== 'shell') return false
  return SERVE.test(` ${item.command ?? ''}`) || (now !== undefined && now - item.since > AMBIENT_AFTER_MS)
}

// The animation for what is running, before timing is taken into account.
export function taskAnimation(item: WaitItem | undefined): Phase {
  if (!item) return 'listening'
  if (SEARCH.test(item.hint)) return 'searching'
  if (item.kind === 'subagent') return WRITE.test(item.hint) ? 'writing' : 'thinking'
  if (item.kind === 'shell' && WORK.test(item.hint)) return 'thinking'
  return 'listening'
}

// The animation to show `elapsed` ms into the quiet stretch that started at `seed`.
// `now` lets a long-running command count as running alongside.
// `lead` is the task the band shows, when one was picked with ‹ ›.
export function pickAnimation(items: readonly WaitItem[], elapsed: number, seed = 0, now?: number, lead?: WaitItem): AnimId {
  if (elapsed < OPENER_MS) return pick('opener', seed)
  // The newest task Claude waits on leads: it is the one Claude most likely stopped for.
  // With only servers and watchers running (or one of them shown), Clawd just idles.
  const awaited = items.filter(i => !isAmbient(i, now))
  const phase = phaseOf(lead ?? awaited[awaited.length - 1], elapsed, now)
  if (phase === 'servers' || phase === 'long' || phase === 'sleep') return pick(phase, seed)
  // Every 30 s a short break, if the task has one to take. Breaks are drawn for the
  // laptop (the stretch shares its pose), so they only interrupt an animation in SHARED:
  // a chalkboard wait keeps its chalkboard.
  const base = pick(phase, seed)
  const pause: State = `break-${phase}`
  if (PLAN[pause].length && SHARED.includes(base) && elapsed >= BREAK_EVERY_MS && elapsed % BREAK_EVERY_MS < BREAK_MS[phase])
    return pick(pause, seed, Math.floor(elapsed / BREAK_EVERY_MS))
  return base
}

// The frame to show next on the way from `current` to `target`. A switch never cuts
// from one loop into another: the current animation plays its exit first (one tick),
// then the target comes in with its entrance.
export function nextFrame(current: Frame, target: AnimId): Frame {
  if (current.endsWith('-out')) return target
  const playing = current.replace('~', '') as AnimId
  if (playing === target) return current
  if (SHARED.includes(playing) && SHARED.includes(target)) return `${target}~`
  return `${playing}-out`
}
