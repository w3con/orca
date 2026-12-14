import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { BOT_ITEM_ASK_LIMITS, OptionSchema as BotItemAskOptionSchema } from '../bots/bot-item-ask'
import {
  SESSION_BOARD_ARCHIVE_LIMIT_MAX,
  SESSION_BOARD_LIMITS
} from '../session-board/session-board-entry'
import {
  OptionalBoolean,
  OptionalPlainString,
  OptionalString,
  requiredString
} from './rpc-param-primitives'

const entryId = (kind: 'question' | 'note') => requiredString(`Name the ${kind} by its id.`)

/** A question's quick replies, one decision whose question is the title; checked as an ask's decision is. */
export const QuestionRepliesSchema = lazyZodSchema(() =>
  z
    .object({
      options: z
        .array(BotItemAskOptionSchema)
        .max(
          BOT_ITEM_ASK_LIMITS.options,
          `A decision takes up to ${BOT_ITEM_ASK_LIMITS.options} options.`
        ),
      /** Index into `options`. */
      recommended: z.number().int().min(0).optional()
    })
    .refine(
      (replies) =>
        replies.recommended === undefined || replies.recommended < replies.options.length,
      'The recommended option is not one of its options.'
    )
    .refine(
      (replies) =>
        new Set(replies.options.map((option) => option.label)).size === replies.options.length,
      'Each option of a decision needs its own label.'
    )
)

export type QuestionReplies = z.infer<typeof QuestionRepliesSchema>

const TitleLength = (what: string, detailFlag: string) =>
  z
    .string()
    .max(
      SESSION_BOARD_LIMITS.title,
      `The title is ${what}, up to ${SESSION_BOARD_LIMITS.title} characters; put the detail in ${detailFlag}.`
    )

const TextLength = (what: string) =>
  z
    .string()
    .max(
      SESSION_BOARD_LIMITS.body,
      `The ${what} is over ${SESSION_BOARD_LIMITS.body} characters; put the detail in a file and name it.`
    )
    .optional()

export const QuestionsAdd = lazyZodSchema(() =>
  z.object({
    title: requiredString('Missing --title').pipe(TitleLength('the question', '--context')),
    context: OptionalString.pipe(TextLength('context')),
    // The quick replies; the question they answer is the title.
    ask: QuestionRepliesSchema.optional()
  })
)

// An update names only what changes; `ask` replaces all the quick replies.
export const QuestionsUpdate = lazyZodSchema(() =>
  z.object({
    id: entryId('question'),
    title: OptionalString.pipe(TitleLength('the question', '--context').optional()),
    // An empty context clears it.
    context: OptionalPlainString.pipe(TextLength('context')),
    ask: QuestionRepliesSchema.optional()
  })
)

export const QuestionsRemove = lazyZodSchema(() =>
  z.object({
    id: entryId('question'),
    note: OptionalString.pipe(
      z
        .string()
        .max(SESSION_BOARD_LIMITS.body, `The note is over ${SESSION_BOARD_LIMITS.body} characters.`)
        .optional()
    )
  })
)

export const QuestionsList = lazyZodSchema(() => z.object({ all: OptionalBoolean }))

export const QuestionsOwnerAnswer = lazyZodSchema(() =>
  z.object({
    id: entryId('question'),
    text: requiredString('An answer needs its text.').pipe(
      z.string().max(SESSION_BOARD_LIMITS.answer)
    )
  })
)

export const QuestionsOwnerDismiss = lazyZodSchema(() => z.object({ id: entryId('question') }))

export const NotesAdd = lazyZodSchema(() =>
  z.object({
    title: requiredString('Missing --title').pipe(TitleLength('the news', '--body')),
    body: OptionalString.pipe(TextLength('body'))
  })
)

export const NotesUpdate = lazyZodSchema(() =>
  z.object({
    id: entryId('note'),
    title: OptionalString.pipe(TitleLength('the news', '--body').optional()),
    // An empty body clears it.
    body: OptionalPlainString.pipe(TextLength('body'))
  })
)

export const NotesRemove = lazyZodSchema(() => z.object({ id: entryId('note') }))

export const NotesList = lazyZodSchema(() => z.object({ all: OptionalBoolean }))

export const NotesOwnerMarkRead = lazyZodSchema(() => z.object({ id: entryId('note') }))

export const BoardOwnerList = lazyZodSchema(() =>
  z.object({
    paneKey: OptionalString,
    orcaSessionId: OptionalString,
    worktreeId: OptionalString,
    // 0 reads the feed alone.
    archiveLimit: z.number().int().min(0).max(SESSION_BOARD_ARCHIVE_LIMIT_MAX).optional()
  })
)

const BoardOwnerIds = () =>
  z.object({
    ids: z
      .array(requiredString('Name each entry by its id.'))
      .min(1)
      .max(SESSION_BOARD_ARCHIVE_LIMIT_MAX)
  })

export const BoardOwnerDelete = lazyZodSchema(BoardOwnerIds)

export const BoardOwnerMarkRead = lazyZodSchema(BoardOwnerIds)

export const BoardOwnerCount = lazyZodSchema(() => z.object({ worktreeId: OptionalString }))
