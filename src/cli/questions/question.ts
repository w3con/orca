// `orca question …` and `orca note …`: what an agent asks or tells its owner. The host verifies the calling
// session, so no session flag is sent.
import type { SessionBoardEntry } from '../../shared/session-board/session-board-entry'
import type { CommandHandler } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { printResult } from '../output/command-result-output'
import { singleAskFromFlags } from '../bots/bot-item-ask-flags'

type QuestionView = { question: SessionBoardEntry }
// Null: none of the caller's entries has that id, e.g. the owner deleted it from the archive.
type RemovedQuestionView = { question: SessionBoardEntry | null }
type QuestionListView = { questions: SessionBoardEntry[] }
type NoteView = { note: SessionBoardEntry }
type RemovedNoteView = { note: SessionBoardEntry | null }
type NoteListView = { notes: SessionBoardEntry[] }

// New options need a prompt the schema accepts; the host sets it to the question's own title.
const TITLE_KEPT = 'the question'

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
    const response = await client.call<QuestionView>('questions.add', {
      title,
      ...optional('context', await readTextOrFileFlag(flags, cwd, 'context', false)),
      ...(ask ? { ask } : {})
    })
    printResult(response, json, ({ question }) => question.id)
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
    const id = getRequiredStringFlag(flags, 'id')
    const response = await client.call<RemovedQuestionView>('questions.remove', {
      id,
      ...optional('note', await readTextOrFileFlag(flags, cwd, 'note', false))
    })
    printResult(response, json, ({ question }) =>
      question ? formatQuestion({ question }) : `${id}  already gone`
    )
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
    const response = await client.call<NoteView>('notes.add', {
      title: getRequiredStringFlag(flags, 'title'),
      ...optional('body', await readTextOrFileFlag(flags, cwd, 'body', false))
    })
    printResult(response, json, ({ note }) => note.id)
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
    const id = getRequiredStringFlag(flags, 'id')
    const response = await client.call<RemovedNoteView>('notes.remove', { id })
    printResult(response, json, ({ note }) => (note ? formatNote({ note }) : `${id}  already gone`))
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
