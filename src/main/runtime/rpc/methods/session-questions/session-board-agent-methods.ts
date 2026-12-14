// `questions.*` and `notes.*`: an agent session adds, changes, removes and lists its own entries, as the
// session the host verified. Each kind is one row below; its states and wording are its shared spec.
import type { ZodType } from 'zod'
import {
  NotesAdd,
  NotesList,
  NotesRemove,
  NotesUpdate,
  QuestionsAdd,
  QuestionsList,
  QuestionsRemove,
  QuestionsUpdate
} from '../../../../../shared/rpc-contract/session-questions-params'
import {
  SESSION_BOARD_KIND_SPECS,
  type SessionBoardEntry,
  type SessionBoardKind
} from '../../../../../shared/session-board/session-board-entry'
import type { SessionBoardWords } from '../../../orchestration/db/session-board/session-board-entry-store'
import { defineMethod, InvalidArgumentError, notShared, type RpcContext } from '../../core'
import { askerOf } from './session-question-asker'

type AgentKind<Add, Update, Remove> = {
  kind: SessionBoardKind
  params: {
    add: ZodType<Add>
    update: ZodType<Update>
    remove: ZodType<Remove>
    list: ZodType<{ all?: boolean }>
  }
  /** What the kind's params name besides the title. */
  words: (params: Add | Update) => Omit<SessionBoardWords, 'title'>
  removeNote?: (params: Remove) => string | undefined
}

/** Tells readers of the entry's workspace the board changed; returns the entry. */
export function changed<E extends SessionBoardEntry>(context: RpcContext, entry: E): E {
  context.runtime.notifySessionBoardChanged({ worktreeId: entry.worktreeId })
  return entry
}

function agentMethods<
  Add extends { title: string },
  Update extends { id: string; title?: string },
  Remove extends { id: string }
>(spec: AgentKind<Add, Update, Remove>) {
  const { kind } = spec
  const { plural } = SESSION_BOARD_KIND_SPECS[kind]
  const db = (context: RpcContext) => context.runtime.getOrchestrationDb()
  return [
    defineMethod({
      name: `${plural}.add`,
      ...notShared('workspace'),
      params: spec.params.add,
      handler: async (params: Add, context: RpcContext) => {
        const asker = await askerOf(context)
        const { body, replies } = spec.words(params)
        const entry = db(context).addSessionBoardEntry({
          kind,
          asker,
          title: params.title,
          body: body ?? '',
          ...(replies ? { replies } : {})
        })
        return { [kind]: changed(context, entry) }
      }
    }),
    defineMethod({
      name: `${plural}.update`,
      ...notShared('workspace'),
      params: spec.params.update,
      handler: async (params: Update, context: RpcContext) => {
        const asker = await askerOf(context)
        const change = { title: params.title, ...spec.words(params) }
        // An update that names nothing is a mistake, not a quiet no-op.
        if (Object.values(change).every((value) => value === undefined)) {
          throw new InvalidArgumentError(
            'Name what to change: the title, the text, or the options.'
          )
        }
        const entry = db(context).updateSessionBoardEntry(kind, params.id, asker, change)
        return { [kind]: changed(context, entry) }
      }
    }),
    defineMethod({
      name: `${plural}.remove`,
      ...notShared('workspace'),
      params: spec.params.remove,
      handler: async (params: Remove, context: RpcContext) => {
        const asker = await askerOf(context)
        const entry = db(context).removeSessionBoardEntry(
          kind,
          params.id,
          asker,
          spec.removeNote?.(params)
        )
        return { [kind]: changed(context, entry) }
      }
    }),
    defineMethod({
      name: `${plural}.list`,
      ...notShared('workspace'),
      params: spec.params.list,
      handler: async (params: { all?: boolean }, context: RpcContext) => ({
        [plural]: db(context).listSessionBoardEntriesForAsker(kind, await askerOf(context), {
          all: params.all === true
        })
      })
    })
  ]
}

export const SESSION_BOARD_AGENT_METHODS = [
  agentMethods({
    kind: 'question',
    params: {
      add: QuestionsAdd,
      update: QuestionsUpdate,
      remove: QuestionsRemove,
      list: QuestionsList
    },
    words: ({ context, ask }) => ({ body: context, replies: ask }),
    removeNote: ({ note }) => note
  }),
  agentMethods({
    kind: 'note',
    params: { add: NotesAdd, update: NotesUpdate, remove: NotesRemove, list: NotesList },
    words: ({ body }) => ({ body })
  })
].flat()
