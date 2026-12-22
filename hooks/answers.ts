// Final answers: when a turn ends its answer is kept, and the transcript block that holds it
// is drawn in a card, so the answer stands out from the notes written between tool calls.
import type { SessionMessage } from 'claude-code'

import type { Answers } from '../types'

const KEEP_ANSWERS = 100

export const squash = (text: string) => text.replace(/\s+/g, ' ').trim()

export const keepAnswer = (list: Answers, answer: string): Answers => {
  const a = squash(answer)
  return a ? [...list.filter(x => x !== a), a].slice(-KEEP_ANSWERS) : list
}

// The final answers a transcript already holds, for a session opened again: the live list is
// gone with the process that kept it. A turn runs from one prompt to the next, and its answer
// is the last text in it with no tool call after. An interrupted turn has none, nor has one
// an API error ended.
export const pastAnswers = (messages: readonly Pick<SessionMessage, 'role' | 'text' | 'toolUses' | 'toolResults'>[]): Answers => {
  let list: Answers = []
  let last = ''
  for (const m of messages) {
    if (m.role === 'assistant') {
      if (m.toolUses.length > 0) last = ''
      else if (m.text.trim()) last = m.text.startsWith('API Error') ? '' : m.text
    } else if (!m.toolResults?.length) {
      if (!m.text.startsWith('[Request interrupted')) list = keepAnswer(list, last)
      last = ''
    }
  }
  return keepAnswer(list, last)
}

// A block is a final answer when it is one whole, or the closing part of one an answer drawn
// over several blocks ends with (long enough that a short note cannot match by chance).
export const isFinalAnswer = (list: Answers, text: string) => {
  const t = squash(text)
  return t !== '' && list.some(a => a === t || (t.length > 40 && a.endsWith(t)))
}
