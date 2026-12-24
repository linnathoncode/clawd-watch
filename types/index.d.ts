// The animations Clawd can show.
export type AnimId =
  | 'idle' | 'listening' | 'thinking' | 'writing' | 'stretch' | 'sleeping' | 'searching' | 'scrolling' | 'wave'
  | 'bubblegum' | 'yawn' | 'chalkboard' | 'pocketwatch' | 'nightcap' | 'nodding'

// The states a wait moves through. Each has a few animations to pick from (see
// hooks/choreography.ts): the opener, a phase per kind of task, a break from each, the long
// wait and the very long one.
export type Phase = 'listening' | 'thinking' | 'writing' | 'searching'
export type State = 'opener' | Phase | 'servers' | `break-${Phase}` | 'long' | 'sleep'

// The slim band's two marks: orbs going round, quick while Claude waits on work, slow while
// only servers run or Clawd sleeps.
export type Mark = 'orbit' | 'slow'

// A frame on screen: an animation (`writing`), its exit (`writing-out`), or its loop
// without an entrance (`writing~`). hooks/sprites.ts holds the SVG for each.
export type Frame = string

// A background task Claude may be waiting on. `hint` is the text the animation is chosen from.
// `id` is the tool call that started it. `taskId` is the id its notices and TaskStop use
// (for an agent, its agent id, which is also `agentId`). `since` is when it started.
// `command` is a shell task's command line, which tells a server or watcher from a wait.
export type WaitItem = { id: string; kind: string; label: string; hint: string; since: number; taskId?: string; agentId?: string; command?: string }

// A quiet stretch: when Claude went quiet with work running. It also seeds the pick among each
// state's animations, so one stretch keeps its picks and the next one rolls again.
export type Scene = { since: number }

// A frame Clawd shows: when it started, and for an exit, how far into its loop it cut in (ms).
// `slot` is which of the two layers it is drawn in.
export type Showing = { frame: Frame; since: number; elapsed: number; slot: 0 | 1 }

// The frame on screen, and for a moment after a switch, the one before it, still drawn
// underneath while the new one loads.
export type Screen = Showing & { prior?: Showing }

// How the band draws in the desktop app: the full card, or a slim line with a mini Clawd.
export type View = 'full' | 'compact'

// The task picked with ‹ ›, and the tasks it was picked among (their ids, in order).
export type Pick = { id: string; among: string }

// The subagents of one wait, in the order they started. `rests` counts the times Clawd has
// shown; `doneAt` is the count from which a finished one shows as done.
export type Crew = { rests: number; members: { id: string; doneAt?: number }[] }

// The final answers of this session's main-loop turns, whitespace collapsed, newest last.
export type Answers = string[]

declare module 'claude-code' {
  interface PluginState {
    'clawd-watch': { waiting: WaitItem[]; scene: Scene | null; screen: Screen; resting: boolean; view: View; pick: Pick | null; crew: Crew; answers: Answers }
  }
}
