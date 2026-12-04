import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { BotItemAskSchema } from '../bots/bot-item-ask'
import { SESSION_BOARD_LIMITS } from '../session-board/session-board-entry'
import { OptionalBoolean, OptionalString, requiredString } from './rpc-param-primitives'

const EntryId = requiredString('Name the question by its id.')

export const QuestionsAdd = lazyZodSchema(() =>
  z.object({
    title: requiredString('Missing --title').pipe(
      z
        .string()
        .max(
          SESSION_BOARD_LIMITS.title,
          `The title is the question, up to ${SESSION_BOARD_LIMITS.title} characters; put the detail in --context.`
        )
    ),
    context: OptionalString.pipe(
      z
        .string()
        .max(
          SESSION_BOARD_LIMITS.body,
          `The context is over ${SESSION_BOARD_LIMITS.body} characters; put the detail in a file and name it.`
        )
        .optional()
    ),
    ask: BotItemAskSchema.optional()
  })
)

export const QuestionsRemove = lazyZodSchema(() =>
  z.object({
    id: EntryId,
    note: OptionalString.pipe(
      z
        .string()
        .max(SESSION_BOARD_LIMITS.body, `The note is over ${SESSION_BOARD_LIMITS.body} characters.`)
        .optional()
    )
  })
)

export const QuestionsList = lazyZodSchema(() => z.object({ all: OptionalBoolean }))

export const QuestionsOwnerList = lazyZodSchema(() =>
  z.object({
    paneKey: OptionalString,
    orcaSessionId: OptionalString,
    worktreeId: OptionalString
  })
)

export const QuestionsOwnerAnswer = lazyZodSchema(() =>
  z.object({
    id: EntryId,
    text: requiredString('An answer needs its text.').pipe(
      z.string().max(SESSION_BOARD_LIMITS.answer)
    )
  })
)
