// What Clawd waits on, as text: labels for the band, the task picked with ‹ ›, and the
// task-notification and tool-result parsing that says when a task ended.
import type { Pick, WaitItem } from '../types'
import { isAmbient } from './choreography'
import { mod } from './drawing'

const KIND: Record<string, string> = { shell: 'command', subagent: 'agent', monitor: 'monitor', workflow: 'workflow' }

export function describeWaiting(items: readonly WaitItem[], now?: number): string {
  const awaited = items.filter(i => !isAmbient(i, now))
  const alongside = items.length - awaited.length
  const last = awaited[awaited.length - 1]
  if (!last) {
    const server = items[items.length - 1]
    if (!server) return 'Waiting on background work'
    return `Running in background: ${server.label}${items.length > 1 ? ` (+${items.length - 1} more)` : ''}`
  }
  const what = `${KIND[last.kind] ?? last.kind}: ${last.label}`
  const extra = [awaited.length > 1 ? `+${awaited.length - 1} more` : '', alongside ? `+${alongside} running` : ''].filter(Boolean)
  return `Waiting on ${what}${extra.length ? ` (${extra.join(', ')})` : ''}`
}

// One task, as the band says it.
export function describeTask(item: WaitItem, now?: number): string {
  return isAmbient(item, now) ? `Running in background: ${item.label}` : `Waiting on ${KIND[item.kind] ?? item.kind}: ${item.label}`
}

// The tasks a pick was made among: a task starting or ending makes the pick stale, and the
// band goes back to the newest task.
export const among = (items: readonly WaitItem[]) => items.map(i => i.id).join(' ')

// The task the band shows: the one picked with ‹ ›, else the newest one Claude waits on
// (with only servers running, the newest server).
export function shownTask(items: readonly WaitItem[], pick: Pick | null, now?: number): WaitItem | undefined {
  const chosen = pick && pick.among === among(items) ? items.find(i => i.id === pick.id) : undefined
  if (chosen) return chosen
  const awaited = items.filter(i => !isAmbient(i, now))
  return awaited[awaited.length - 1] ?? items[items.length - 1]
}

// The pick `by` tasks on from the one shown, going round.
export function stepPick(items: readonly WaitItem[], pick: Pick | null, by: number, now?: number): Pick | null {
  const current = shownTask(items, pick, now)
  if (items.length < 2 || !current) return null
  const next = items[mod(items.indexOf(current) + by, items.length)]
  return next ? { id: next.id, among: among(items) } : null
}

export const short = (text: string) => {
  const line = (text.split(/\r?\n/)[0] ?? '').trim()
  return line.length > 60 ? `${line.slice(0, 57)}...` : line
}

// The ids (tool_use ids, and task ids) of the tasks whose notifications in `text` say they ended.
// One turn can carry several notifications, so each one is read on its own.
export function finishedTasks(text: string): string[] {
  return endNotices(text).map(n => n.id)
}

// The ones among them that did not finish their work: failed, killed or stopped.
export function brokenTasks(text: string): string[] {
  return endNotices(text).filter(n => !n.ok).map(n => n.id)
}

function endNotices(text: string): { id: string; ok: boolean }[] {
  const done: { id: string; ok: boolean }[] = []
  // A background agent's final report can come as a hand-back message from the agent.
  for (const m of text.matchAll(/<agent-message from="([^"]+)">\s*\[Subagent hand-back\]/g)) if (m[1]) done.push({ id: m[1], ok: true })
  const blocks = text.match(/<task-notification>[\s\S]*?<\/task-notification>/g) ?? (done.length ? [] : [text])
  for (const block of blocks) {
    // An agent that stops while its own background work runs sends a "completed"
    // notice that is not its end; its real end comes as another notice later.
    if (/background work of its own still running|is waiting on its own background work/.test(block)) continue
    const status = /<status>([^<]+)<\/status>/.exec(block)?.[1]
    if (!status || !ENDED.test(status)) continue
    // A notice names the call that started the task, the task itself, or both.
    // For an agent, the task id is its agent id.
    for (const tag of ['tool-use-id', 'task-id']) {
      const id = new RegExp(`<${tag}>([^<]+)</${tag}>`).exec(block)?.[1]
      if (id) done.push({ id, ok: /completed/.test(status) })
    }
  }
  return done
}

const ENDED = /completed|failed|killed|stopped/

// The text of a queued row's blocks.
export function queuedText(blocks: readonly unknown[]): string {
  return blocks.map(b => (b && typeof b === 'object' && 'text' in b && typeof b.text === 'string' ? b.text : '')).join('\n')
}

// True when `item` is the task one of `ids` names: by its tool call, task id or agent id.
export function names(item: WaitItem, ids: readonly string[]): boolean {
  return [item.id, item.taskId, item.agentId].some(id => id !== undefined && ids.includes(id))
}

// A string field of a tool's result, whatever else the result carries.
export function field(result: unknown, key: string): string | undefined {
  const value = (result as Record<string, unknown> | null | undefined)?.[key]
  return typeof value === 'string' ? value : undefined
}
