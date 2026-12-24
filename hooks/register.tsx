import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Answers, Crew, Pick, Scene, Screen, View, WaitItem } from '../types'
import { isFinalAnswer, keepAnswer, pastAnswers } from './answers'
import { markFor, nextFrame, OPENER_MS, pick, pickAnimation } from './choreography'
import { endInCrew, freshCrew, joinCrew, NO_CREW, restCrew, showsStrip, squaresOf } from './crew'
import { EXIT_SLACK_MS, exitFrame, slots } from './drawing'
import { MINIS } from './minis'
import { strip, STRIP_HEIGHT, stripLabel } from './strip'
import { brokenTasks, describeTask, describeWaiting, field, finishedTasks, names, queuedText, short, shownTask, stepPick } from './tasks'

// The plugin entry point: Clawd's state atoms, the engine hooks that keep them current, and
// the card and slim band drawn above the prompt. The rules live in the modules imported above.

const waiting = atom({ plugin: 'clawd-watch', key: 'waiting' } as const, [] as WaitItem[])
// When Claude last went quiet with work still running, and how that quiet stretch opens.
const scene = atom({ plugin: 'clawd-watch', key: 'scene' } as const, null as Scene | null)
// The frame on screen, with when it started, in one value: a redraw never sees one without the other.
const screen = atom({ plugin: 'clawd-watch', key: 'screen' } as const, { frame: 'listening', since: 0, elapsed: 0, slot: 0 } as Screen)
// Whether Claude has been quiet long enough for Clawd to show.
const resting = atom({ plugin: 'clawd-watch', key: 'resting' } as const, false)
// The full card or the slim band; kept in the store too, so new sessions open the same way.
const view = atom({ plugin: 'clawd-watch', key: 'view' } as const, 'full' as View)
// The task picked with ‹ ›, if any.
const picked = atom({ plugin: 'clawd-watch', key: 'pick' } as const, null as Pick | null)
// The subagents of this wait, finished ones included.
const crew = atom({ plugin: 'clawd-watch', key: 'crew' } as const, NO_CREW as Crew)
// The final answers of recent turns, so the transcript can mark them.
const answers = atom({ plugin: 'clawd-watch', key: 'answers' } as const, [] as Answers)

const CLAY = '#D97757'

const FORGET_AFTER_MS = 2 * 60 * 60 * 1000 // a task this old lost its end notice: stop waiting on it
// How long Claude stays quiet before Clawd shows. A turn that follows straight on (a queued
// prompt, a task's notice) starts inside it, so Clawd does not flash up between the two.
const SETTLE_QUIET_MS = 600

// The desktop app draws each SVG in a frame of its own, which is blank until it loads, and
// it keeps a frame only while its SVG stays the same. So each switch draws the new frame
// in the other layer and leaves the old one underneath for a moment.
const UNDERLAY_MS = 200
// Clawd's size in the full card, and the mini one in the slim band: one screen pixel per
// sprite pixel, so it stays crisp.
const FULL = { width: 80, height: 55 }
const MINI = { width: 32, height: 22 }
const BLANK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 22"/>'

// Drops the tasks whose finished notices are in `text`; true when any was dropped.
async function finish($: EngineInterface, text: string): Promise<boolean> {
  const done = finishedTasks(text)
  if (done.length === 0) return false
  const before = await read($, waiting)
  if (!before.some(i => names(i, done))) return false
  const ended = before.filter(i => names(i, done))
  const broken = brokenTasks(text)
  await update($, waiting, items => items.filter(i => !names(i, done))).catch(() => {})
  await update($, crew, c => endInCrew(c ?? NO_CREW, ended.filter(i => !names(i, broken)).map(i => i.id), ended.filter(i => names(i, broken)).map(i => i.id))).catch(() => {})
  return true
}

// Drops what can no longer be running: an agent the session lists as ended (one paused on
// work of its own is listed as `waiting`, not ended), and anything so old its end notice
// must have been lost.
async function sweep($: EngineInterface, now: number): Promise<void> {
  const items = await read($, waiting)
  if (items.length === 0) return
  const agents = items.some(i => i.agentId) ? await $.agent.list() : []
  const dead = agents.filter(a => /completed|failed|killed/.test(a.status)).map(a => a.id)
  const finished = agents.filter(a => /completed/.test(a.status)).map(a => a.id)
  const gone = (i: WaitItem) => now - i.since > FORGET_AFTER_MS || (!!i.agentId && dead.includes(i.agentId))
  if (!items.some(gone)) return
  await update($, waiting, all => all.filter(i => !gone(i)))
  const lost = items.filter(gone)
  const well = (i: WaitItem) => !!i.agentId && finished.includes(i.agentId)
  await update($, crew, c => endInCrew(c ?? NO_CREW, lost.filter(well).map(i => i.id), lost.filter(i => !well(i)).map(i => i.id)))
}

// Claude went quiet with work running. A quiet stretch already under way carries on, so
// a wake-up does not replay the opener or restart the break and sleep timers. A task ending
// inside one restarts its clock just past the opener: Clawd wakes from boredom or sleep and
// goes back to the task that is left (with fresh picks), without waving again.
async function quiet($: EngineInterface, taskEnded: boolean): Promise<void> {
  const current = await read($, scene)
  if (current && !taskEnded) return
  const now = await $.clock.now()
  const since = current ? now - OPENER_MS : now
  await update($, scene, (): Scene => ({ since }))
  // A fresh stretch shows its opener at once; one carried on reaches its new animation through an exit.
  if (!current) {
    await update($, screen, (): Screen => ({ frame: pick('opener', since), since, elapsed: 0, slot: 0 }))
  }
}

// Fills in the final answers of a conversation opened again from its transcript, on top of
// `known`, so its turns are marked as they were when they ran.
async function recall($: EngineInterface, known: Answers): Promise<void> {
  const past = pastAnswers(await $.session.messages())
  await update($, answers, () => past.reduce(keepAnswer, known))
}

// A trace for testing: while a `.clawd-trace` file sits in the working directory, every
// change in what Clawd waits on and shows goes to `.clawd-trace.log` beside it.
const TRACE_LOG = '.clawd-trace.log'
const traced = { on: false, start: 0, last: '', lines: [] as string[] }

async function trace($: EngineInterface, note?: string): Promise<void> {
  if (!traced.on) return
  const now = await $.clock.now()
  const items = await read($, waiting)
  const current = await read($, scene)
  const state = `frame=${(await read($, screen)).frame} scene=${current ? `@${Math.round((now - current.since) / 1000)}s` : 'none'} waiting=[${items.map(i => i.label).join(' | ')}]`
  // The scene's age moves every tick: only the rest of the state counts as a change.
  const key = state.replace(/@\d+s/, '')
  if (!note && key === traced.last) return
  // Short helper runs in the same folder (with nothing in flight) must not overwrite the log.
  if (traced.lines.length === 0 && items.length === 0) return
  traced.last = key
  if (!traced.start) traced.start = now
  traced.lines.push(`${((now - traced.start) / 1000).toFixed(0).padStart(4)}s  ${note ? `${note}  ` : ''}${state}`)
  await $.fs.write(TRACE_LOG, `${traced.lines.join('\n')}\n`)
}

// Where a prompt the person typed comes from: the terminal, a phone or web client, the desktop app.
const PERSON: readonly string[] = ['composer', 'bridge', 'sdk']

export const register: Register = on => {
  // Set when a task ends, so the next quiet moment hands over to what is left instead of carrying on.
  let taskEnded = false
  // Set while Claude works: Clawd is hidden then, so it holds its frame until Claude is quiet.
  let busy = false
  // The wait between Claude going quiet and Clawd showing.
  let settling: Timer | null = null

  // Track background work ourselves: a launch adds it, its completion notice removes it.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    if (result.isError) return result
    // Work a background agent starts inside itself is the agent's to wait on, not Claude's.
    if (e.agentId) return result

    if (e.tool === 'TaskStop') {
      // A stopped task sends no end notice, so it is dropped here.
      const stopped = [field(result.result, 'task_id'), e.task_id, e.shell_id].filter((id): id is string => !!id)
      if (stopped.length > 0) {
        const gone = (await read($, waiting)).filter(i => names(i, stopped)).map(i => i.id)
        await update($, waiting, items => items.filter(i => !names(i, stopped))).catch(() => {})
        await update($, crew, c => endInCrew(c ?? NO_CREW, [], gone)).catch(() => {})
      }
      return result
    }

    const since = await $.clock.now()
    let item: WaitItem | null = null
    if ((e.tool === 'Bash' || e.tool === 'PowerShell') && e.run_in_background) {
      const taskId = field(result.result, 'backgroundTaskId')
      item = { id: e.tool_use_id, kind: 'shell', label: short(e.description ?? e.command), hint: `${e.description ?? ''} ${e.command}`, since, taskId, command: e.command }
    } else if (e.tool === 'Agent' && e.run_in_background !== false) {
      // The launch answers with the agent's id: its notices and the agent list use it.
      const agentId = field(result.result, 'agentId')
      item = { id: e.tool_use_id, kind: 'subagent', label: short(e.description), hint: `${e.description} ${e.subagent_type ?? ''}`, since, taskId: agentId, agentId }
    } else if (e.tool === 'Monitor') {
      const taskId = field(result.result, 'taskId')
      item = { id: e.tool_use_id, kind: 'monitor', label: short(e.description), hint: e.description, since, taskId }
    }
    if (item) {
      const added = item
      // Bookkeeping only: never let it fail the tool call.
      await update($, waiting, items => [...items.filter(i => i.id !== added.id), added]).catch(() => {})
      if (added.kind === 'subagent') await update($, crew, c => joinCrew(c ?? NO_CREW, added.id)).catch(() => {})
    }
    return result
  })

  // A fresh or resumed session has none of our work in flight. The clock that
  // moves Clawd between animations starts here and runs for the session.
  on('session.start', async ($, e, next) => {
    await update($, waiting, () => [])
    await update($, scene, () => null)
    await update($, picked, () => null)
    await update($, crew, () => NO_CREW)
    await recall($, (await read($, answers)) ?? []).catch(() => {})
    const saved = await $.store.get('view').catch(() => undefined)
    await update($, view, () => (saved === 'compact' ? 'compact' : 'full'))
    await $.command.register({ name: 'clawd-reset', description: 'Clear the background work Clawd is waiting on' })

    // Moves Clawd on to its next frame, if it is time.
    const step = async (): Promise<void> => {
      const current = await read($, scene)
      const items = await read($, waiting)
      // Nothing left to wait on: the quiet stretch is over.
      if (current && items.length === 0) await update($, scene, () => null)
      if (!current || items.length === 0 || busy) return
      const t = await $.clock.now()
      const target = pickAnimation(items, t - current.since, current.since, t, shownTask(items, await read($, picked), t))
      const playing = await read($, screen)
      const now = playing.frame
      // An exit runs until its props have left and Clawd stands.
      if (now.endsWith('-out') && t < playing.since + exitFrame(now, playing.elapsed).ms) return
      const frame = nextFrame(now, target)
      // Write only on a change, so the drawing is not redrawn (and restarted) every second.
      if (frame === now) return
      const elapsed = frame.endsWith('-out') ? t - playing.since : 0
      const { prior: _, ...before } = playing
      await update($, screen, (): Screen => ({ frame, since: t, elapsed, slot: before.slot === 0 ? 1 : 0, prior: before }))
      // The frame before stays underneath until the new one has loaded, then goes.
      $.clock.after(UNDERLAY_MS, () => void update($, screen, s => (s.since === t && s.prior ? { ...s, prior: undefined } : s)).catch(() => {}))
      // The next animation comes in the moment the exit is over, not at the next tick,
      // so Clawd never stands about between the two.
      if (frame.endsWith('-out')) $.clock.after(exitFrame(frame, elapsed).ms + EXIT_SLACK_MS, () => void step().catch(() => {}))
    }

    $.clock.every(1000, async () => {
      await trace($).catch(() => {})
      await sweep($, await $.clock.now()).catch(() => {})
      await step()
    })
    return next(e)
  })

  // /resume, /clear and a rewind swap the conversation without a new start: its answers go with it.
  on('session.load', async ($, e, next) => {
    const result = await next(e)
    if (result.id) await recall($, []).catch(() => {})
    return result
  })

  // A way out when a task's end was missed: /clawd-reset forgets everything in flight.
  on('command.run', { command: 'clawd-reset' }, async $ => {
    await update($, waiting, () => [])
    await update($, scene, () => null)
    await update($, crew, () => NO_CREW)
    return { text: 'Clawd is no longer waiting on anything.' }
  })

  // A finished task's notice can arrive as a delivery or as the text of the turn it wakes.
  on('session.receive', async ($, e, next) => {
    if (e.origin.kind === 'task-notification' && (await finish($, e.text))) taskEnded = true
    return next(e)
  })

  // A task stopped while Claude is idle sends its notice to the queue, where it waits for
  // the next prompt: Clawd reads it the moment it is queued, not when it is delivered.
  on('session.append', { door: 'queue' }, async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId) {
      const text = queuedText(e.message.content)
      if (text.includes('<task-notification>') && (await finish($, text).catch(() => false))) taskEnded = true
    }
    return result
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId) return next(e)
    busy = true
    settling?.cancel()
    settling = null
    await update($, resting, () => false).catch(() => {})
    if (await finish($, e.text)) taskEnded = true
    return next(e)
  })

  // A local task's notice, and an agent's hand-back, come in as a submission of their own.
  // Only the person's own prompt starts the next quiet moment fresh, with its own wave and timers.
  on('prompt.submit', async ($, e, next) => {
    // The desktop app hands the person's prompts over as an SDK host's.
    if (PERSON.includes(e.origin.kind)) {
      await update($, scene, () => null).catch(() => {})
      await update($, crew, c => freshCrew(c ?? NO_CREW)).catch(() => {})
    } else if (await finish($, e.text)) taskEnded = true
    await trace($, `prompt.submit(${e.origin.kind})`).catch(() => {})
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    // A background agent's turn ending is not its end: it may be waiting on work of
    // its own. Its end notice drops it.
    if (e.agentId) return result
    if (e.reason === 'answer') await update($, answers, list => keepAnswer(list ?? [], e.answer)).catch(() => {})

    traced.on = await $.fs.exists('.clawd-trace').catch(() => false)
    settling?.cancel()
    settling = $.clock.after(SETTLE_QUIET_MS, () => {
      settling = null
      void (async () => {
        const items = await read($, waiting)
        if (items.length > 0) await quiet($, taskEnded)
        taskEnded = false
        busy = false
        await update($, crew, c => restCrew(c ?? NO_CREW))
        await update($, resting, () => true)
      })().catch(() => {})
    })
    return result
  })

  // The marked answer is drawn after the turn ends: the answer is only known then.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.props.isSummary || !isFinalAnswer(await read($, answers), e.props.text)) return next(e)
    const { Box } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" borderStyle="round" borderColor={CLAY} paddingX={1}>
        {await next(e)}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const items = await read($, waiting)
    if (e.props.hasSurvey || e.props.isWorking || items.length === 0 || !(await read($, resting))) return next(e)

    const now = await $.clock.now()
    if (e.surface === 'terminal') {
      const { Text } = $.ui.resolve(e)
      return <Text color={CLAY}>[o_o] {describeWaiting(items, now)}…</Text>
    }

    const lead = shownTask(items, await read($, picked), now)
    if (!lead) return next(e)
    const compact = (await read($, view)) === 'compact'
    const size = compact ? MINI : FULL
    const count = items.length > 1 ? `${items.indexOf(lead) + 1}/${items.length}` : ''
    // The full card draws the frame on screen; the slim band reads it too, so it is drawn
    // again when the phase changes, and picks its mark from how long the wait has run.
    const playing = await read($, screen)
    const layers = compact ? [] : slots(playing)
    const since = (await read($, scene))?.since ?? now
    const mark = compact ? MINIS[markFor(lead, now, now - since)] : undefined
    const { Box, Text, Svg, Button } = $.ui.resolve(e)

    const toggle = () => {
      const nextView: View = compact ? 'full' : 'compact'
      void update($, view, () => nextView).catch(() => {})
      void $.store.set('view', nextView).catch(() => {})
    }
    // Reads the tasks afresh: the drawing that made the button may be a moment old.
    const move = (by: number) => () =>
      void (async () => {
        const all = await read($, waiting)
        const t = await $.clock.now()
        await update($, picked, p => stepPick(all, p, by, t))
      })().catch(() => {})

    const controls = (
      <Box display="none" hover={{ display: 'flex' }}>
        {count ? <Button key="prev" label="‹" plain dimColor onPress={move(-1)} /> : null}
        {count ? <Button key="next" label="›" plain dimColor onPress={move(1)} /> : null}
        <Button key="toggle" label={compact ? '︽' : '︾'} plain dimColor onPress={toggle} />
      </Box>
    )

    // Several subagents: the strip has the whole row, with no text. It is given a height but no
    // width, so it takes the room there is and lays itself out in that.
    const team = (await read($, crew)) ?? NO_CREW
    if (!compact && showsStrip(items, team, await read($, picked), now)) {
      const squares = squaresOf(team)
      return (
        <Box key="clawd" flexDirection="row" alignItems="center" gap={1}>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            <Svg source={strip(squares)} alt={stripLabel(squares)} height={STRIP_HEIGHT} isInteractive />
          </Box>
          {controls}
        </Box>
      )
    }

    // The band is one hover scope (its key), a single row. On hover the controls show at its
    // trailing end: ‹ › when there is more than one task, and the arrow that opens or shrinks
    // the band. They sit in the row rather than over it: rows and offsets count whole cells,
    // and a desktop draws each Button as a native button, so an overlay strip took rows of its
    // own and its button landed outside the card. Both layers of Clawd are always there, so a
    // frame keeps its place (and its drawing) while the other layer changes; a Box measures
    // in characters and lines, so a blank SVG gives the stack its size in pixels. The slim
    // band draws the task's mark instead, which changes only with the task.
    return (
      <Box key="clawd" flexDirection="row" alignItems="center" gap={1}>
        <Box position="relative">
          <Svg source={BLANK} alt="Clawd" width={size.width} height={size.height} />
          {layers.map((source, i) => (
            <Box key={`layer${i}`} position="absolute" top={0} left={0}>
              {source ? <Svg source={source} alt="Clawd" width={size.width} height={size.height} isInteractive /> : null}
            </Box>
          ))}
          {mark ? (
            <Box key="mark" position="absolute" top={0} left={0}>
              <Svg source={mark} alt="Clawd" width={size.width} height={size.height} isInteractive />
            </Box>
          ) : null}
        </Box>
        <Box flexShrink={1} minWidth={0}>
          <Text color={CLAY} weight="medium" wrap={compact ? 'truncate-end' : 'wrap'}>
            {describeTask(lead, now)}…
          </Text>
        </Box>
        {count ? <Text dimColor>{count}</Text> : null}
        <Box flexGrow={1} />
        {controls}
      </Box>
    )
  })
}
