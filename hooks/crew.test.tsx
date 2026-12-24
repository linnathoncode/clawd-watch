import { expect, mock, test } from 'claude-code/testing'
import { endInCrew, freshCrew, joinCrew, NO_CREW, restCrew, showsStrip, squaresOf } from './crew'
import { layouts, strip } from './strip'
import { brokenTasks, finishedTasks, stepPick } from './tasks'

const agent = (id: string) => ({ id, kind: 'subagent', label: `Agent ${id}`, hint: '', since: 0 })
const shell = (id: string, command = 'npm test') => ({ id, kind: 'shell', label: id, hint: '', since: 0, command })
const crewOf = (...ids: string[]) => ids.reduce(joinCrew, NO_CREW)

test('the strip shows when subagents are most of the wait and the newest task is one', () => {
  const two = crewOf('a', 'b')
  expect(showsStrip([agent('a'), agent('b')], two, null)).toBe(true)
  expect(showsStrip([agent('a')], crewOf('a'), null)).toBe(false)
  // More than half: two of three is, two of four is not. Servers do not count.
  expect(showsStrip([shell('x'), agent('a'), agent('b')], two, null)).toBe(true)
  expect(showsStrip([shell('x'), shell('y'), agent('a'), agent('b')], two, null)).toBe(false)
  expect(showsStrip([shell('x', 'npm run dev'), shell('y', 'vite'), agent('a'), agent('b')], two, null)).toBe(true)
  // Another kind of task started last: it keeps today's look and its text.
  expect(showsStrip([agent('a'), agent('b'), shell('x')], two, null)).toBe(false)
  expect(showsStrip([], NO_CREW, null)).toBe(false)
})

test('stepping back to an older task brings its text back', () => {
  const items = [agent('a'), agent('b')]
  const back = stepPick(items, null, -1)
  expect(showsStrip(items, crewOf('a', 'b'), back)).toBe(false)
  expect(showsStrip(items, crewOf('a', 'b'), stepPick(items, back, 1))).toBe(true)
})

test('a finished subagent stays as a square, green from the next time Clawd shows', () => {
  let crew = restCrew(crewOf('a', 'b', 'c'))
  expect(squaresOf(crew).map(s => s.done)).toEqual([false, false, false])
  crew = restCrew(endInCrew(crew, ['b']))
  expect(squaresOf(crew)).toEqual([{ done: false, fresh: false }, { done: true, fresh: true }, { done: false, fresh: false }])
  // It turns green once, then stays still; the last one running keeps the strip.
  crew = restCrew(endInCrew(crew, ['a']))
  expect(squaresOf(crew).map(s => s.fresh)).toEqual([true, false, false])
  expect(showsStrip([agent('c')], crew, null)).toBe(true)
})

test('a failed or stopped subagent leaves; a new wait starts a new crew', () => {
  const crew = endInCrew(crewOf('a', 'b', 'c'), ['a'], ['b'])
  expect(crew.members.map(m => m.id)).toEqual(['a', 'c'])
  expect(freshCrew(crew).members.map(m => m.id)).toEqual(['c'])
  expect(joinCrew(crew, 'd').members.map(m => m.id)).toEqual(['a', 'c', 'd'])
  expect(joinCrew(endInCrew(crew, ['c']), 'd').members.map(m => m.id)).toEqual(['d'])
})

test('tells work that finished from work that broke off', () => {
  const notice = (id: string, status: string) => `<task-notification><task-id>${id}</task-id><status>${status}</status></task-notification>`
  const text = notice('a', 'completed') + notice('b', 'failed') + notice('c', 'killed')
  expect(finishedTasks(text)).toEqual(['a', 'b', 'c'])
  expect(brokenTasks(text)).toEqual(['b', 'c'])
})

test('the grid adds rows as it grows or narrows, and always fits the strip', () => {
  expect(layouts(2)[0]).toEqual({ rows: 1, side: 33, columns: 2, needs: 155 })
  expect(layouts(6)[0]?.rows).toBe(1)
  expect(layouts(12)[0]?.rows).toBe(2)
  expect(layouts(40)[0]?.rows).toBe(3)
  for (const n of [1, 2, 3, 7, 24, 40, 140, 300]) {
    const fits = layouts(n)
    for (const l of fits) {
      expect(l.rows * l.columns).toBeGreaterThanOrEqual(n)
      expect(6 + l.rows * (l.side + 3) - 3).toBeLessThanOrEqual(45)
    }
    // Each step down in width has a layout that needs less.
    expect(fits.every((l, i) => i === 0 || l.needs <= (fits[i - 1]?.needs ?? 0))).toBe(true)
  }
  expect(layouts(301)).toEqual([])
})

test('the strip breathes for work, keeps finished squares still, and respects reduced motion', () => {
  const svg = strip([{ done: false }, { done: true }, { done: false }])
  expect(svg.match(/class="work"/g)?.length).toBe(2 * layouts(3).length) // the two working ones, in each layout
  expect(svg).toContain('@keyframes breathe')
  expect(svg).toContain('prefers-reduced-motion:reduce')
  expect(svg).not.toContain('@keyframes smile')
  expect(strip([{ done: true, fresh: true }, { done: false }])).toContain('@keyframes smile')
  // The engine takes at most 131072 characters.
  for (const n of [2, 40, 100, 300, 5000]) expect(strip(Array.from({ length: n }, () => ({ done: false, fresh: false }))).length).toBeLessThan(131_072)
})

test('the row draws the strip without text, and the text again one step back', async ($, on) => {
  const state: Record<string, unknown> = {
    waiting: [agent('a'), agent('b'), agent('c')], resting: true,
    crew: { rests: 1, members: [{ id: 'z', doneAt: 1 }, { id: 'a' }, { id: 'b' }, { id: 'c' }] },
  }
  on('state.get', async ($, e, next) =>
    e.plugin === 'clawd-watch' && e.key in state ? ({ value: { value: state[e.key], version: 1 } }) as never : next(e))
  on('clock.now', async () => ({ value: 100_000 }) as never)
  const ui = await $.ui.mount({
    plugin: 'clawd-watch', surface: 'desktop', component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0 } as never, view: {} as never },
  })
  const text = async () => (await ui.findAll({ type: 'Text' })).map(t => t.text).join(' | ')
  const svgs = async () => await ui.findAll({ type: 'Svg' })
  expect(await text()).toBe('')
  expect((await svgs()).length).toBe(1)
  expect((await svgs())[0]?.props.alt).toBe('Clawd watching 4 agents, 1 done')
  expect((await svgs())[0]?.props.width).toBe(undefined)
  await ui.press({ key: 'prev' })
  expect(await text()).toContain('Waiting on agent: Agent b…')
  await ui.press({ key: 'next' })
  expect(await text()).toBe('')
  // The slim band keeps its own look and text.
  await ui.press({ key: 'toggle' })
  expect(await text()).toContain('Waiting on agent: Agent c…')
})

test('from launch to finish: three agents started at once, one of them done', async ($, on) => {
  const clock = mock.clock(on)
  on('tool.call', (_, e) => ({ result: { agentId: `agent-${(e as { description?: string }).description}` } }) as never)
  on('turn.start', () => ({ turnId: '2' }) as never)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('fs.exists', () => ({ value: false }) as never)
  const rest = async (turnId: string) => {
    await $.turn.complete({ answer: 'Waiting.', durationMs: 1, isAborted: false, turnId, reason: 'answer' })
    await clock.advance(700)
  }
  const band = async () => {
    const ui = await $.ui.mount({
      plugin: 'clawd-watch', surface: 'desktop', component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0 } as never, view: {} as never },
    })
    const alt = (await ui.findAll({ type: 'Svg' })).map(s => s.props.alt).join('|')
    const source = String((await ui.find({ type: 'Svg' }))?.props.source)
    await ui.unmount()
    return { alt, source }
  }
  await Promise.all(['a', 'b', 'c'].map(description =>
    $.tool.call({ tool: 'Agent', description, prompt: 'Go', subagent_type: 'Explore', run_in_background: true } as never)))
  await rest('1')
  expect((await band()).alt).toBe('Clawd watching 3 agents, 0 done')

  const ended = '<task-notification><task-id>agent-b</task-id><status>completed</status></task-notification>'
  await $.turn.start({ text: ended, turnId: '2' } as never)
  await rest('2')
  const after = await band()
  expect(after.alt).toBe('Clawd watching 3 agents, 1 done')
  expect(after.source).toContain('@keyframes smile')
})
