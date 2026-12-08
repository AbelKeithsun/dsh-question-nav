/**
 * The `questionIndex` session projection unit: a pure fold of the session
 * event log into the ordered list of user questions, each tagged with the
 * turn that claimed it. Registered on `ctx.sessionProjections` by the host
 * half (src/index.ts); persistence, replay, and client delivery are the
 * projection seam's (session-projection-cache checkpoints the state, the
 * api-proxy carriers seed + push the wire view).
 *
 * Fold rules mirror the chat messageDefinition classification: an
 * append-origin `user/message` with a human (`user`) source is a question;
 * replacement copies (compaction checkpoints) and injected context are not.
 * Turns come from `turn/start` boundaries, so retry/goal-continuation turns
 * without a question simply produce no entry — dots may skip turn numbers,
 * staying exactly aligned with the Trajectory view's turn labels.
 *
 * Payload discipline (mirrors the built-in turn outline):
 * - the unit is marked `SessionProjectionSummaryExcluded` and declares
 *   `wire.summary: false`, so Session-list summary rows never carry every
 *   question of every Session;
 * - every question is bounded by {@link MAX_TEXT_LENGTH}, so one pasted log
 *   cannot inflate a checkpoint, a push frame, or the client value;
 * - each entry also carries the turn's `turn/start` seq, the anchor a jump
 *   loads through in one request instead of paging blindly.
 *
 * @module dsh-question-nav/projection
 */

import { z } from 'zod'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { SessionProjectionSummaryExcluded } from '@deepseek-ai/dsh-session-projection/types'
import type { QuestionEntry } from './core/question-entry.ts'

/**
 * Upper bound for one question's text in the projection. The hover card is a
 * navigation aid, not a transcript: a pasted multi-megabyte document must not
 * be copied into every checkpoint and push frame.
 */
export const MAX_TEXT_LENGTH = 4000

/** Fold state: the last opened turn (number + start seq) plus every question. */
export interface QuestionIndexState {
  /** Turn of the last `turn/start` (0 before any; turns are 1-based). */
  turn: number
  /** Event seq of that `turn/start` (0 before any); the one-shot jump anchor. */
  turnSeq: number
  /** Every recorded question, in event order. */
  questions: QuestionEntry[]
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** Whole-log question index; excluded from Session summary payloads. */
    questionIndex: SessionProjectionSummaryExcluded<QuestionEntry[]>
  }
  interface SessionProjectionStateMap {
    questionIndex: QuestionIndexState
  }
}

const questionEntrySchema = z.object({
  turn: z.number().int().nonnegative(),
  turnSeq: z.number().int().nonnegative(),
  id: z.string(),
  seq: z.number().int().nonnegative(),
  time: z.number().nonnegative(),
  text: z.string().max(MAX_TEXT_LENGTH),
}).strict()

/** Validates persisted rows after their `ver` gate (the unit's input boundary). */
const questionIndexStateSchema = z.object({
  turn: z.number().int().nonnegative(),
  turnSeq: z.number().int().nonnegative(),
  questions: z.array(questionEntrySchema),
}).strict()

/** Validates the wire payload before it leaves the host. */
const questionIndexViewSchema = z.array(questionEntrySchema)

/** First text block of a user message, bounded for the projection payload. */
function messageText(content: readonly { type?: string; text?: string }[] | undefined): string {
  if (content === undefined || content.length === 0) return ''
  const first = content[0]
  if (typeof first?.text !== 'string') return ''
  return first.text.length > MAX_TEXT_LENGTH
    ? `${first.text.slice(0, MAX_TEXT_LENGTH - 1)}…`
    : first.text
}

/** The `questionIndex` unit registered on `ctx.sessionProjections`. */
export const questionIndexProjectionDefinition: Omit<ProjectionDefinition<'questionIndex', QuestionIndexState>, 'wire'> & {
  wire: NonNullable<ProjectionDefinition<'questionIndex', QuestionIndexState>['wire']>
} = {
  key: 'questionIndex',
  // v2 adds `turnSeq` (jump anchor) and the bounded `text`; v1 checkpoints are
  // replayed rather than migrated.
  stateVersion: 2,
  stateSchema: questionIndexStateSchema,
  init: () => ({ turn: 0, turnSeq: 0, questions: [] }),
  apply: (state, event) => {
    // Every uninteresting event returns the same reference (Object.is gates
    // the change feed and the persisted-cache dirty check).
    switch (event.type) {
      case 'turn/start':
        return event.data.turn === state.turn && event.seq === state.turnSeq
          ? state
          : { ...state, turn: event.data.turn, turnSeq: event.seq }
      case 'user/message': {
        if (event.surfaceOp !== 'append') return state
        if (event.data.source?.kind !== 'user') return state
        const entry: QuestionEntry = {
          turn: state.turn,
          turnSeq: state.turnSeq,
          id: String(event.data.id),
          seq: event.seq,
          time: event.time,
          text: messageText(event.data.content),
        }
        return { ...state, questions: [...state.questions, entry] }
      }
      default:
        return state
    }
  },
  wire: {
    viewSchema: questionIndexViewSchema,
    view: state => state.questions,
    // No Session-list row renders the outline; keep it out of summaries
    // (the built-in turnOutline does the same).
    summary: false,
  },
}
