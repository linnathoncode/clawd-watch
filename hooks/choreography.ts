// Which animation Clawd plays while Claude waits, and when: the task-to-animation rules,
// the opener, breaks, scrolling and sleep, and how one loop hands over to the next.
import type { AnimId, Frame, Scene, WaitItem } from '../types'

// Timings for the animation Clawd shows while Claude waits, in milliseconds.
const OPENER_MS = 2500 // wave (or hop, if a task just finished) when the wait begins

const SCROLL_AFTER_MS = 90 * 1000 // a long wait bores Clawd: out comes the phone

const SLEEP_AFTER_MS = 3 * 60 * 1000 // a longer one sends Clawd to sleep

const BREAK_EVERY_MS = 30 * 1000 // now and then, a short break

// The break each task takes, and how long it lasts: the exit into it plus one whole
// cycle of the break animation.
const BREAKS: Partial<Record<AnimId, { anim: AnimId; ms: number }>> = {
  writing: { anim: 'stretch', ms: 4000 }, // the laptop stays, so there is no exit
  thinking: { anim: 'idle', ms: 8000 },
  searching: { anim: 'idle', ms: 8000 },
  listening: { anim: 'idle', ms: 8000 },
}

// The slim band's mark: the phase the full card is in, drawn abstract. The task's own
// animation, then scrolling and sleeping as the wait grows long; the opener, breaks and exits
// come and go too quickly for a mark, which stays on the phase they interrupt.
export function markFor(item: WaitItem, now?: number, elapsed = 0): AnimId {
  if (elapsed >= SLEEP_AFTER_MS) return 'sleeping'
  if (elapsed >= SCROLL_AFTER_MS) return 'scrolling'
  return isAmbient(item, now) ? 'idle' : taskAnimation(item)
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
export function taskAnimation(item: WaitItem | undefined): AnimId {
  if (!item) return 'listening'
  if (SEARCH.test(item.hint)) return 'searching'
  if (item.kind === 'subagent') return WRITE.test(item.hint) ? 'writing' : 'thinking'
  if (item.kind === 'shell' && WORK.test(item.hint)) return 'thinking'
  return 'listening'
}

// The animation to show `elapsed` ms into a quiet stretch that opened with `opener`.
// `now` lets a long-running command count as running alongside.
// `lead` is the task the band shows, when one was picked with ‹ ›.
export function pickAnimation(items: readonly WaitItem[], elapsed: number, opener: Scene['opener'], now?: number, lead?: WaitItem): AnimId {
  if (elapsed < OPENER_MS) return opener
  if (elapsed >= SLEEP_AFTER_MS) return 'sleeping'
  if (elapsed >= SCROLL_AFTER_MS) return 'scrolling'
  // The newest task Claude waits on leads: it is the one Claude most likely stopped for.
  // With only servers and watchers running (or one of them shown), Clawd just idles.
  const awaited = items.filter(i => !isAmbient(i, now))
  const first = lead ?? awaited[awaited.length - 1]
  if (!first || isAmbient(first, now)) return 'idle'
  const task = taskAnimation(first)
  // A break from writing is a stretch at the laptop; the others take the headphones off or
  // put the magnifier down and scratch their head.
  const pause = BREAKS[task]
  if (pause && elapsed >= BREAK_EVERY_MS && elapsed % BREAK_EVERY_MS < pause.ms) return pause.anim
  return task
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
