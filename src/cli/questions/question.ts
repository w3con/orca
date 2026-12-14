// `orca question …` and `orca note …`: what an agent asks or tells its owner. The host verifies the calling
// session, so no session flag is sent.
import type { SessionBoardEntry } from '../../shared/session-board/session-board-entry'
import type { CommandHandler } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { printResult } from '../output/command-result-output'
import { singleAskFromFlags } from '../bots/bot-item-ask-flags'
import {
  INBOX_FORMAT_HINT,
  needsInboxFormatHint
} from '../../shared/session-board/inbox-plain-text'

type QuestionView = { question: SessionBoardEntry }
type QuestionListView = { questions: SessionBoardEntry[] }
type NoteView = { note: SessionBoardEntry }
type NoteListView = { notes: SessionBoardEntry[] }

// New options need a prompt the schema accepts; the host sets it to the question's own title.
const TITLE_KEPT = 'the question'

// Accepted as sent; a long plain text only earns a one-line nudge on stderr, after the id.
function hintIfPlain(text: string | undefined): void {
  if (needsInboxFormatHint(text)) {
    process.stderr.write(`${INBOX_FORMAT_HINT}\n`)
  }
}

function optional(name: string, value: string | undefined): Record<string, string> {
  return value === undefined ? {} : { [name]: value }
}

function formatQuestion({ question }: QuestionView): string {
  return `${question.id}  ${question.state}  ${question.title}`
}

function formatQuestionList({ questions }: QuestionListView): string {
  if (questions.length === 0) {
    return 'No questions.'
  }
  return questions
    .map((question) =>
      [
        formatQuestion({ question }),
        ...(question.answerText === null ? [] : [`  Answer: ${question.answerText}`])
      ].join('\n')
    )
    .join('\n')
}

function formatNote({ note }: NoteView): string {
  return `${note.id}  ${note.state}  ${note.title}`
}

export const QUESTION_HANDLERS: Record<string, CommandHandler> = {
  'question add': async ({ client, flags, cwd, json }) => {
    const title = getRequiredStringFlag(flags, 'title')
    const ask = singleAskFromFlags(flags, title)
    const context = await readTextOrFileFlag(flags, cwd, 'context', false)
    const response = await client.call<QuestionView>('questions.add', {
      title,
      ...optional('context', context),
      ...(ask ? { ask } : {})
    })
    printResult(response, json, ({ question }) => question.id)
    hintIfPlain(context)
  },
  'question update': async ({ client, flags, cwd, json }) => {
    const title = getOptionalStringFlag(flags, 'title')
    const ask = singleAskFromFlags(flags, title ?? TITLE_KEPT)
    const response = await client.call<QuestionView>('questions.update', {
      id: getRequiredStringFlag(flags, 'id'),
      ...optional('title', title),
      ...optional('context', await readTextOrFileFlag(flags, cwd, 'context', false)),
      ...(ask ? { ask } : {})
    })
    printResult(response, json, formatQuestion)
  },
  'question remove': async ({ client, flags, cwd, json }) => {
    const response = await client.call<QuestionView>('questions.remove', {
      id: getRequiredStringFlag(flags, 'id'),
      ...optional('note', await readTextOrFileFlag(flags, cwd, 'note', false))
    })
    printResult(response, json, formatQuestion)
  },
  'question list': async ({ client, flags, json }) => {
    const response = await client.call<QuestionListView>(
      'questions.list',
      flags.has('all') ? { all: true } : {}
    )
    printResult(response, json, formatQuestionList)
  }
}

export const NOTE_HANDLERS: Record<string, CommandHandler> = {
  'note add': async ({ client, flags, cwd, json }) => {
    const title = getRequiredStringFlag(flags, 'title')
    const body = await readTextOrFileFlag(flags, cwd, 'body', false)
    const response = await client.call<NoteView>('notes.add', {
      title,
      ...optional('body', body)
    })
    printResult(response, json, ({ note }) => note.id)
    hintIfPlain(body)
  },
  'note update': async ({ client, flags, cwd, json }) => {
    const response = await client.call<NoteView>('notes.update', {
      id: getRequiredStringFlag(flags, 'id'),
      ...optional('title', getOptionalStringFlag(flags, 'title')),
      ...optional('body', await readTextOrFileFlag(flags, cwd, 'body', false))
    })
    printResult(response, json, formatNote)
  },
  'note remove': async ({ client, flags, json }) => {
    const response = await client.call<NoteView>('notes.remove', {
      id: getRequiredStringFlag(flags, 'id')
    })
    printResult(response, json, formatNote)
  },
  'note list': async ({ client, flags, json }) => {
    const response = await client.call<NoteListView>(
      'notes.list',
      flags.has('all') ? { all: true } : {}
    )
    printResult(response, json, ({ notes }) =>
      notes.length === 0 ? 'No notes.' : notes.map((note) => formatNote({ note })).join('\n')
    )
  }
}
