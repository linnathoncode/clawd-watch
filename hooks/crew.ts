// The subagents of one wait, finished ones included, and when the strip (hooks/strip.ts) shows
// them. The waiting list drops a task the moment it ends, so who finished is kept here.
import type { Crew, Pick, WaitItem } from '../types'
import { isAmbient } from './choreography'
import type { Square } from './strip'
import { shownTask } from './tasks'

export const NO_CREW: Crew = { rests: 0, members: [] }

// A subagent started. With none of the others still running it is the first of a new crew. That is
// read from the crew itself, so several started at once all join the same one.
export function joinCrew(crew: Crew, id: string): Crew {
  const others = crew.members.filter(m => m.id !== id)
  return { ...crew, members: [...(others.some(m => m.doneAt === undefined) ? others : []), { id }] }
}

// Subagents ended: the ones that finished stay, marked done; one that failed or was stopped leaves.
// They count as done from the next time Clawd shows, so the person sees them turn green.
export function endInCrew(crew: Crew, finished: readonly string[], gone: readonly string[] = []): Crew {
  return {
    ...crew,
    members: crew.members
      .filter(m => !gone.includes(m.id))
      .map(m => (finished.includes(m.id) && m.doneAt === undefined ? { ...m, doneAt: crew.rests + 1 } : m)),
  }
}

// Clawd is about to show again.
export const restCrew = (crew: Crew): Crew => ({ ...crew, rests: crew.rests + 1 })

// The person's own prompt starts the next wait fresh: only what still runs carries over.
export const freshCrew = (crew: Crew): Crew => ({ ...crew, members: crew.members.filter(m => m.doneAt === undefined) })

export const squaresOf = (crew: Crew): Square[] =>
  crew.members.map(m => ({ done: m.doneAt !== undefined, fresh: m.doneAt !== undefined && m.doneAt >= crew.rests }))

// True when the strip takes the row: the task shown is the newest one and a subagent, its crew
// had at least two, and subagents are more than half of what Claude waits on (servers and
// watchers aside). A crew down to its last subagent keeps the strip.
export function showsStrip(items: readonly WaitItem[], crew: Crew, pick: Pick | null, now?: number): boolean {
  const newest = shownTask(items, null, now)
  if (!newest || newest.kind !== 'subagent' || shownTask(items, pick, now)?.id !== newest.id) return false
  const awaited = items.filter(i => !isAmbient(i, now))
  const agents = awaited.filter(i => i.kind === 'subagent')
  return crew.members.length >= 2 && agents.length * 2 > awaited.length
}
