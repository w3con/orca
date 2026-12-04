// `orca question …`: what an agent asks its owner. The host verifies the calling session, so no
// session flag is sent.
import type { SessionBoardEntry } from '../../shared/session-board/session-board-entry'
import type { CommandHandler } from '../dispatch/dispatch'
import { getRequiredStringFlag } from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { printResult } from '../output/command-result-output'
import { singleAskFromFlags } from '../bots/bot-item-ask-flags'

type QuestionView = { question: SessionBoardEntry }
type QuestionListView = { questions: SessionBoardEntry[] }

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
