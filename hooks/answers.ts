// Final answers: when a turn ends its answer is kept, and the transcript block that holds it
// is drawn in a card, so the answer stands out from the notes written between tool calls.
import type { Answers } from '../types'

const KEEP_ANSWERS = 100

export const squash = (text: string) => text.replace(/\s+/g, ' ').trim()

export const keepAnswer = (list: Answers, answer: string): Answers => {
  const a = squash(answer)
  return a ? [...list.filter(x => x !== a), a].slice(-KEEP_ANSWERS) : list
}

// A block is a final answer when it is one whole, or the closing part of one an answer drawn
// over several blocks ends with (long enough that a short note cannot match by chance).
export const isFinalAnswer = (list: Answers, text: string) => {
  const t = squash(text)
  return t !== '' && list.some(a => a === t || (t.length > 40 && a.endsWith(t)))
}
