import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { OrchestrationDb } from '../../../orchestration/db/orchestration-db'
import type { OrchestrationCompatibilityEvidence } from '../../../../../shared/orchestration/orchestration-compatibility-evidence'
import type { RpcContext } from '../../core'
import { QUESTION_DISMISSED_NOTE } from '../../../../../shared/session-board/session-board-entry'
import { questionAnswerMailId } from './session-question-answer-delivery'
import { SESSION_QUESTION_METHODS } from './session-question-methods'

const PANE_A = 'tab_a:11111111-1111-4111-8111-111111111111'
const PANE_B = 'tab_b:22222222-2222-4222-8222-222222222222'

describe('session question methods', () => {
  let db: OrchestrationDb
  // The terminal each pane holds now, which is not the one a question recorded.
  let liveHandles: Record<string, string>
  let notifyMessageArrived: ReturnType<typeof vi.fn>

  beforeEach(() => {
    db = new OrchestrationDb(':memory:')
    liveHandles = { [PANE_A]: 'term_live_a', [PANE_B]: 'term_live_b' }
    notifyMessageArrived = vi.fn()
  })
  afterEach(() => db.close())

  function context(caller: 'owner' | 'agent', evidence?: OrchestrationCompatibilityEvidence) {
    const runtime = {
      getOrchestrationDb: () => db,
      getExistingOrchestrationDb: () => db,
      // A pane's launch secret is the terminal's own proof; here the evidence names the pane.
      verifyOrchestrationCompatibilityCaller: (proof?: OrchestrationCompatibilityEvidence) =>
        proof?.paneKey
          ? { paneKey: proof.paneKey, terminalHandle: proof.terminalHandle ?? 'term_old' }
          : null,
      getTerminalWorktreeIdForPaneKey: () => 'wt_1',
      getTerminalHandleForPaneKey: (paneKey: string) => liveHandles[paneKey] ?? null,
      notifyMessageArrived,
      notifySessionBoardChanged: vi.fn()
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double carrying only the fields the code under test reads.
    return {
      caller: caller === 'owner' ? { kind: 'desktop' } : { kind: 'local-cli' },
      orchestrationCompatibilityEvidence: evidence,
      runtime
    } as unknown as RpcContext
  }

  async function call(name: string, params: Record<string, unknown>, ctx: RpcContext) {
    const method = SESSION_QUESTION_METHODS.find((entry) => entry.name === name)!
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the test names each method's own params.
    return await (method.handler as (params: Record<string, unknown>, ctx: RpcContext) => unknown)(
      params,
      ctx
    )
  }

  const asAgentIn = (paneKey: string) =>
    context('agent', { paneKey, terminalHandle: 'term_old', launchToken: 'secret' })

  const QuestionResult = z.object({
    question: z.object({ id: z.string(), state: z.string(), answerText: z.string().nullable() })
  })
  const answer = async (id: string, text: string, ctx: RpcContext) =>
    QuestionResult.parse(await call('questions.owner.answer', { id, text }, ctx)).question

  async function ask(paneKey: string, title: string) {
    return QuestionResult.parse(await call('questions.add', { title }, asAgentIn(paneKey))).question
  }

  async function tell(paneKey: string, title: string) {
    const result = z
      .object({ note: z.object({ id: z.string() }) })
      .parse(await call('notes.add', { title }, asAgentIn(paneKey)))
    return result.note
  }

  const answerMails = () =>
    db.db
      .prepare(
        "SELECT to_handle, subject, body, payload FROM messages WHERE from_handle = 'orca:questions'"
      )
      .all()

  describe('who may do what', () => {
    it('keeps the owner methods from an agent, and a question from any session but its asker', async () => {
      const question = await ask(PANE_A, 'Merge now?')

      const note = await tell(PANE_A, 'Branch is green')
      const archived = await tell(PANE_A, 'Deploy finished')
      await call('notes.owner.markRead', { id: archived.id }, context('owner'))

      for (const [name, params] of [
        ['board.owner.list', {}],
        ['board.owner.count', {}],
        ['notes.owner.markRead', { id: note.id }],
        ['board.owner.markRead', { ids: [note.id] }],
        ['board.owner.delete', { ids: [archived.id] }],
        ['questions.owner.answer', { id: question.id, text: 'yes' }],
        ['questions.owner.dismiss', { id: question.id }]
      ] as const) {
        await expect(
          Promise.resolve().then(() => call(name, params, asAgentIn(PANE_A)))
        ).rejects.toThrow('Only your owner answers questions and reads notes, in Orca.')
      }

      expect(db.getSessionBoardEntry(question.id)).toMatchObject({
        state: 'open',
        answerText: null
      })
      expect(db.getSessionBoardEntry(note.id)).toMatchObject({ state: 'open' })
      expect(db.getSessionBoardEntry(archived.id)).toMatchObject({ state: 'read' })
      expect(answerMails()).toEqual([])
    })

    it('keeps a note from any session but its writer to change or take back', async () => {
      const note = await tell(PANE_A, 'Branch is green')
      const other = asAgentIn(PANE_B)

      for (const [name, params] of [
        ['notes.update', { id: note.id, title: 'Hijacked' }],
        ['notes.remove', { id: note.id }]
      ] as const) {
        await expect(Promise.resolve().then(() => call(name, params, other))).rejects.toMatchObject(
          { code: 'note_not_found' }
        )
      }

      expect(db.getSessionBoardEntry(note.id)).toMatchObject({
        title: 'Branch is green',
        state: 'open'
      })
      expect(await call('notes.list', {}, other)).toEqual({ notes: [] })
    })

    it('refuses a caller that is no verified agent session, and mail posing as the questions sender', async () => {
      await expect(
        Promise.resolve().then(() =>
          call('questions.add', { title: 'Who am I?' }, context('agent'))
        )
      ).rejects.toThrow('Questions and notes come only from an agent')

      expect(() =>
        db.insertMessage({ from: 'orca:questions', to: 'term_live_a', subject: 'Answer: x' })
      ).toThrowError(expect.objectContaining({ code: 'invalid_argument' }))
    })
  })

  describe('reading notes in a batch', () => {
    it('reads only the open notes named, leaving questions and closed entries as they were', async () => {
      const unread = await tell(PANE_A, 'Branch is green')
      const unreadElsewhere = await tell(PANE_B, 'Deploy finished')
      const notNamed = await tell(PANE_A, 'Not in this batch')
      const read = await tell(PANE_A, 'Already read')
      const takenBack = await tell(PANE_A, 'Taken back')
      const question = await ask(PANE_A, 'Merge now?')
      const owner = context('owner')
      await call('notes.owner.markRead', { id: read.id }, owner)
      await call('notes.remove', { id: takenBack.id }, asAgentIn(PANE_A))
      const readBefore = db.getSessionBoardEntry(read.id)

      const ids = [unread.id, unreadElsewhere.id, read.id, takenBack.id, question.id, 'no_such_id']
      const result = z
        .object({ notes: z.array(z.object({ id: z.string(), state: z.string() })) })
        .parse(await call('board.owner.markRead', { ids }, owner))

      expect(result.notes.map(({ id, state }) => [id, state]).toSorted()).toEqual(
        [
          [unread.id, 'read'],
          [unreadElsewhere.id, 'read']
        ].toSorted()
      )
      expect(db.getSessionBoardEntry(unread.id)).toMatchObject({ state: 'read' })
      expect(db.getSessionBoardEntry(unreadElsewhere.id)).toMatchObject({ state: 'read' })
      expect(db.getSessionBoardEntry(notNamed.id)).toMatchObject({ state: 'open' })
      expect(db.getSessionBoardEntry(read.id)).toEqual(readBefore)
      expect(db.getSessionBoardEntry(takenBack.id)).toMatchObject({ state: 'removed' })
      expect(db.getSessionBoardEntry(question.id)).toMatchObject({
        state: 'open',
        answerText: null
      })
    })
  })

  describe('hand-typed agent in a terminal pane (no launch token)', () => {
    const TERM = 'term_hand'
    const INCARNATION = 'pty_h:inc_h'

    function handTypedContext({
      foreground,
      claimedPaneKey = PANE_A
    }: {
      foreground: string | null
      claimedPaneKey?: string
    }) {
      // Terminal is always in PANE_A; the caller may claim a different pane to test the mismatch check.
      const authority = {
        ptyId: 'pty_h',
        processIncarnation: INCARNATION,
        paneKey: PANE_A,
        hostScope: { kind: 'local', hostId: 'local' },
        terminalHandle: TERM,
        runtimeId: 'rt',
        worktreeId: 'wt_1',
        launchTokenHash: null
      }
      const runtime = {
        getOrchestrationDb: () => db,
        verifyOrchestrationCompatibilityCaller: () => null,
        getOrchestrationDispatchAuthority: () => authority,
        identifyLiveTerminalAgent: () => Promise.resolve(foreground),
        getAgentStatusRowsForPane: () => [{ paneKey: PANE_A }],
        getTerminalWorktreeIdForPaneKey: () => 'wt_1',
        getTerminalHandleForPaneKey: (paneKey: string) => liveHandles[paneKey] ?? null,
        notifyMessageArrived,
        notifySessionBoardChanged: vi.fn()
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double with only the fields the code under test reads.
      return {
        caller: { kind: 'local-cli' },
        orchestrationCompatibilityEvidence: { terminalHandle: TERM, paneKey: claimedPaneKey },
        runtime
      } as unknown as RpcContext
    }

    it.each([
      ['foreground is null (plain shell running orca)', null, PANE_A, false],
      ['claude is the foreground in its own pane', 'claude', PANE_A, true],
      [
        'claude is the foreground but claimed paneKey differs from the terminal',
        'claude',
        PANE_B,
        false
      ]
    ] as const)('%s', async (_, foreground, claimedPaneKey, accepted) => {
      if (accepted) {
        const result = await call(
          'questions.add',
          { title: 'Ship?' },
          handTypedContext({ foreground, claimedPaneKey })
        )
        expect(result).toMatchObject({ question: { state: 'open', paneKey: claimedPaneKey } })
      } else {
        await expect(
          call(
            'questions.add',
            { title: 'Ship?' },
            handTypedContext({ foreground, claimedPaneKey })
          )
        ).rejects.toThrow('Questions and notes come only from an agent')
        expect(db.db.prepare('SELECT id FROM session_board_entries').all()).toHaveLength(0)
      }
    })
  })

  describe('delivering the owner answer', () => {
    it('mails the terminal now in the pane once, however often the same answer is sent', async () => {
      const question = await ask(PANE_A, 'Merge now?')
      const owner = context('owner')

      const first = await answer(question.id, 'Wait', owner)
      const again = await answer(question.id, 'Wait', owner)

      expect(first).toMatchObject({ state: 'answered', answerText: 'Wait' })
      expect(again).toEqual(first)
      expect(answerMails()).toEqual([
        {
          to_handle: 'term_live_a',
          subject: 'Answer: Merge now?',
          body: `Wait\n\nOnce you have recorded this answer, run \`orca question remove ${question.id}\`.`,
          payload: JSON.stringify({ questionId: question.id })
        }
      ])
      expect(notifyMessageArrived).toHaveBeenCalledTimes(1)
      expect(notifyMessageArrived).toHaveBeenCalledWith('term_live_a', 'status')
      // Answered, it leaves the owner's feed for the archive but stays on the asker's until it removes it.
      expect(await call('board.owner.list', {}, owner)).toMatchObject({
        feed: [],
        archive: [{ id: question.id, state: 'answered' }]
      })
      expect(await call('questions.list', {}, asAgentIn(PANE_A))).toMatchObject({
        questions: [{ id: question.id, state: 'answered' }]
      })
      await expect(
        Promise.resolve().then(() =>
          call('questions.owner.answer', { id: question.id, text: 'Now' }, owner)
        )
      ).rejects.toMatchObject({ code: 'answer_conflict' })
      await expect(
        Promise.resolve().then(() => call('questions.owner.dismiss', { id: question.id }, owner))
      ).rejects.toMatchObject({ code: 'question_not_open' })
      expect(db.getSessionBoardEntry(question.id)).toMatchObject({ state: 'answered' })
      expect(answerMails()).toHaveLength(1)
    })

    it('archives a question without answering it, with no mail, and keeps an agent from forging that archive', async () => {
      const question = await ask(PANE_A, 'Merge now?')
      const note = await tell(PANE_A, 'Branch is green')
      const owner = context('owner')

      await expect(
        Promise.resolve().then(() =>
          call(
            'questions.remove',
            { id: question.id, note: QUESTION_DISMISSED_NOTE },
            asAgentIn(PANE_A)
          )
        )
      ).rejects.toThrow('reserved')
      await call('questions.owner.dismiss', { id: question.id }, owner)
      await call('questions.owner.dismiss', { id: question.id }, owner)

      expect(db.getSessionBoardEntry(question.id)).toMatchObject({
        state: 'removed',
        closeNote: QUESTION_DISMISSED_NOTE
      })
      await expect(
        Promise.resolve().then(() => call('questions.owner.dismiss', { id: note.id }, owner))
      ).rejects.toMatchObject({ code: 'question_not_found' })
      expect(db.getSessionBoardEntry(note.id)).toMatchObject({ state: 'open' })
      expect(answerMails()).toEqual([])
      expect(notifyMessageArrived).not.toHaveBeenCalled()
    })

    it('leaves the question open when its answer mail cannot be stored', async () => {
      const question = await ask(PANE_A, 'Merge now?')
      db.insertMessage({
        id: questionAnswerMailId(question.id),
        from: 'term_x',
        to: 'term_y',
        subject: 'taken'
      })

      await expect(
        Promise.resolve().then(() =>
          call('questions.owner.answer', { id: question.id, text: 'yes' }, context('owner'))
        )
      ).rejects.toThrow()

      expect(db.getSessionBoardEntry(question.id)).toMatchObject({
        state: 'open',
        answerText: null
      })
      expect(notifyMessageArrived).not.toHaveBeenCalled()
    })

    it('leaves the question open when no terminal is in its pane any more', async () => {
      const question = await ask(PANE_B, 'Ship it?')
      liveHandles = {}

      await expect(
        Promise.resolve().then(() =>
          call('questions.owner.answer', { id: question.id, text: 'yes' }, context('owner'))
        )
      ).rejects.toMatchObject({ code: 'terminal_not_found' })

      expect(db.getSessionBoardEntry(question.id)).toMatchObject({
        state: 'open',
        answerText: null
      })
      expect(answerMails()).toEqual([])
      expect(notifyMessageArrived).not.toHaveBeenCalled()
    })
  })
})
