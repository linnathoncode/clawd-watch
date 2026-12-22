import { expect, test } from 'claude-code/testing'
test('the final answer is drawn in a clay border on every surface', async ($, on) => {
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine</Text> })
  await $.turn.complete({ answer: 'Here is the answer.', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' })
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ plugin: 'clawd-watch', component: 'AssistantMessage', requestId: 'm', surface, props: { text: 'Here is the answer.', isFirstOfReply: true } })
    const box = await ui.find({ type: 'Box' })
    expect(await ui.find({ type: 'Text', text: /engine/ })).toBeTruthy()
    expect(box?.props.borderStyle).toBe('round')
    expect(box?.props.borderColor).toBe('#D97757')
    await ui.unmount()
  }
})

test('a session opened again marks the answers it already holds', async ($, on) => {
  on('session.messages', () => ({ value: [
    { role: 'user', text: 'Fix it', toolUses: [] },
    { role: 'assistant', text: 'Looking now.', toolUses: [] },
    { role: 'assistant', text: '', toolUses: [{ id: 't', name: 'Bash', input: {} }] },
    { role: 'user', text: '', toolUses: [], toolResults: [{ tool_use_id: 't', text: 'ok' }] },
    { role: 'assistant', text: 'It is fixed.', toolUses: [] },
  ] }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: undefined }) as never)
  on('store.get', () => ({ value: undefined }) as never)
  on('clock.every', () => ({ deny: 'no ticks in this test' }) as never)
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine</Text> })
  const isMarked = async (text: string) => {
    const ui = await $.ui.mount({ plugin: 'clawd-watch', component: 'AssistantMessage', requestId: text, surface: 'desktop', props: { text, isFirstOfReply: true } })
    const box = await ui.find({ type: 'Box' })
    await ui.unmount()
    return box?.props.borderStyle === 'round'
  }
  expect(await isMarked('It is fixed.')).toBe(false)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await isMarked('It is fixed.')).toBe(true)
  expect(await isMarked('Looking now.')).toBe(false)
})
