// Automatically closes a finished bot side chat when it is idle, tabless, and owes nothing.
import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import type { AgentSessionOwnerObservation } from '../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'
import {
  isOrcaSessionId,
  type OrcaSessionId
} from '../../shared/agent-session/identity/orca-session-address'
import type { Bot } from '../../shared/bot-types'
import { isBotGroupMemberSession } from '../../shared/bots/bot-group'
import { botHomeOfSession } from '../../shared/bots/bot-home-of'
import { botOfHomeWorkspace } from '../../shared/bots/bot-homes'
import { findLinkForSession } from '../external-conversations/external-conversation-links'
import { journalSqlReads } from '../native-chat/agent-session-journal/journal-sql-reads'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import {
  closeStructuredAgentSessionChild,
  isHeldInChatTab
} from '../runtime/agent-session/lifecycle/structured-agent-session-close'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  canonicalOrcaSessionId,
  createChatOrcaSessionIdResolver
} from '../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import {
  readAgentSessionRecordStore,
  resolveLineageRunningSession,
  type AgentSessionRecordReader
} from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { isBotBackgroundRun } from './bot-background-run-records'
import {
  hasQueuedRecoverableSubmission,
  isProtectedBackgroundRun
} from './bot-finished-chat-eligibility'
import { sideChatOwesNoRunsOrAutomations } from './bot-side-chat-handover'

/** 'agent-only': a side chat no person ever sent to, closed after a shorter quiet. */
export type FinishedBotChatCloseReason = 'task' | 'quiet' | 'agent-only'
export type QuietBotChatCloseReason = Exclude<FinishedBotChatCloseReason, 'task'>

export const QUIET_BOT_CHAT_CLOSE_MS = 7 * 24 * 60 * 60 * 1000
export const AGENT_ONLY_BOT_CHAT_CLOSE_MS = 60 * 60 * 1000

export const quietCloseMs = (why: QuietBotChatCloseReason): number =>
  why === 'agent-only' ? AGENT_ONLY_BOT_CHAT_CLOSE_MS : QUIET_BOT_CHAT_CLOSE_MS

/** The idle stop asks the provider about its own background work and this close does not, so an
 *  agent-only close waits until that stop ended the agent and released its lease. */
export const agentStoppedForClose = (
  host: StructuredAgentSessionHost,
  sessionId: string,
  record: { ownerObservation: Pick<AgentSessionOwnerObservation, 'claimStatus'> }
): boolean => !host.agentRunning(sessionId) && record.ownerObservation.claimStatus === 'released'

export const botChatLastActivityAt = (
  record: Pick<AgentSessionRecord, 'createdAt' | 'lastTurn' | 'reopenedAt'>
): number => Math.max(record.createdAt, record.lastTurn?.at ?? 0, record.reopenedAt ?? 0)

export const hostNow = (host: StructuredAgentSessionHost): number => host.deps.now?.() ?? Date.now()

export const sideChatOwesNothingSync = (
  runtime: OrcaRuntimeService,
  botId: string,
  fromIds: readonly OrcaSessionId[],
  matchIds: ReadonlySet<string>
): boolean => {
  const db = runtime.getExistingOrchestrationDb
    ? runtime.getExistingOrchestrationDb()
    : runtime.getOrchestrationDb()
  return sideChatOwesNoRunsOrAutomations(
    db,
    runtime.listAutomations?.() ?? [],
    botId,
    fromIds,
    matchIds
  )
}

export function isThreadLinkedChat(
  runtime: Partial<Pick<OrcaRuntimeService, 'getExternalConversationSeam' | 'requireStore'>>,
  ids: readonly string[]
): boolean {
  const seam = runtime.getExternalConversationSeam?.()
  if (seam && ids.some((id) => Boolean(seam.linkForSession(id)))) {
    return true
  }
  try {
    const store = runtime.requireStore?.()
    if (store && ids.some((id) => Boolean(findLinkForSession(store, id)))) {
      return true
    }
  } catch {
    // Store not ready; fall back to seam check above.
  }
  return false
}

export type CloseableBotChat = {
  sessionId: OrcaSessionId
  lastActivityAt: number
  fromIds: OrcaSessionId[]
  matchIds: ReadonlySet<string>
  backgroundRun: boolean
}

/** The tabless side chat running `chatId` in the bot's home on this host, unless it is a
 *  Home Chat, group member, protected background run or
 *  thread-linked chat. */
export function closeableBotChat(
  runtime: OrcaRuntimeService,
  host: StructuredAgentSessionHost,
  bot: Bot,
  store: AgentSessionRecordReader,
  chatId: string,
  why: FinishedBotChatCloseReason,
  teammateTabs?: ReadonlySet<string>
): CloseableBotChat | null {
  const resolved = resolveLineageRunningSession(store, chatId)
  if (resolved.kind !== 'here') {
    return null
  }
  const { record, sessionId } = resolved
  if (!isOrcaSessionId(sessionId) || host.reads.subscriberCount(sessionId) > 0) {
    return null
  }
  const rootId = canonicalOrcaSessionId(sessionId, store)
  const fromIds = [...new Set([rootId, sessionId])]
  const matchIds = new Set<string>([...fromIds, chatId])
  const chatIds = [...matchIds]
  const backgroundRun = isBotBackgroundRun(runtime.lookAround, record)
  if (
    botHomeOfSession(bot, rootId, createChatOrcaSessionIdResolver(store)) !== null ||
    isBotGroupMemberSession(sessionId) ||
    isBotGroupMemberSession(rootId) ||
    !botOfHomeWorkspace([bot], record.location.workspaceId) ||
    (backgroundRun &&
      (why !== 'quiet' || isProtectedBackgroundRun(runtime.lookAround, bot.id, record, chatIds))) ||
    isHeldInChatTab(host.deps.store, sessionId, runtime, teammateTabs)
  ) {
    return null
  }
  return isThreadLinkedChat(runtime, chatIds)
    ? null
    : { sessionId, lastActivityAt: botChatLastActivityAt(record), fromIds, matchIds, backgroundRun }
}

/** When the newest of `ids`' closed items closed; null when none has a close time. */
export function newestItemCloseAt(
  ids: readonly string[],
  lastClosedAt: Readonly<Record<string, number>>
): number | null {
  const closedAt = ids.flatMap((id) => lastClosedAt[id] ?? [])
  return closedAt.length === 0 ? null : Math.max(...closedAt)
}

/** Any reopen counts, also one Orca makes to deliver a prompt to a closed chat: the chat then stays
 *  until a later item closes in it. Closing its tab backgrounds a bot chat rather than closing it,
 *  so it then waits in the bot's Activity until the 7-day quiet close. */
const reopenedSince = (record: Pick<AgentSessionRecord, 'reopenedAt'>, closedAt: number) =>
  (record.reopenedAt ?? 0) > closedAt

/** Whether a finished task chat whose newest item closed at `closedAt` is in use again: since then
 *  its tab was reopened or the agent took a person's send. */
export async function taskChatInUse(
  host: StructuredAgentSessionHost,
  store: AgentSessionRecordReader,
  sessionId: OrcaSessionId,
  closedAt: number
): Promise<boolean> {
  const live = resolveLineageRunningSession(store, sessionId)
  return (
    (live.kind === 'here' && reopenedSince(live.record, closedAt)) ||
    (await personSentSince(host, sessionId, closedAt))
  )
}

/** Whether a person ever sent in the chat running as `sessionId`, in any session of its /clear
 *  lineage; true when the lineage or a journal cannot tell. Reads no conversation open. */
export async function personEverSentInChat(
  host: StructuredAgentSessionHost,
  store: AgentSessionRecordReader,
  sessionId: OrcaSessionId
): Promise<boolean> {
  const walk = resolveLineageRunningSession(store, canonicalOrcaSessionId(sessionId, store))
  if (walk.kind !== 'here' || walk.sessionId !== sessionId) {
    return true
  }
  for (const id of walk.lineage) {
    if (!isOrcaSessionId(id) || (await personSentSince(host, id, -Infinity))) {
      return true
    }
  }
  return false
}

/** Whether a person's send was accepted after `since`; true when the journal cannot tell. */
async function personSentSince(
  host: StructuredAgentSessionHost,
  sessionId: OrcaSessionId,
  since: number
): Promise<boolean> {
  try {
    // A reader-pool read: host.journalReads would open an unloaded conversation.
    const sentAt = await journalSqlReads(
      host.deps.journalDatabase.readers,
      sessionId
    ).latestPersonAcceptedAt()
    return sentAt !== null && sentAt > since
  } catch {
    // Also a legacy chat not yet converted to SQL ("needs conversion"): its sends are unknown, so
    // it stays open until conversion.
    return true
  }
}

/** Closes a finished bot side chat through the normal idle-gated close path when it owes nothing
 *  and nobody is viewing it. Returns true only when the chat was closed. */
export async function closeFinishedBotChat(
  runtime: OrcaRuntimeService,
  botId: string,
  chatId: string,
  why: FinishedBotChatCloseReason,
  teammateTabs?: ReadonlySet<string>
): Promise<boolean> {
  const host = getStructuredAgentSessionHost()
  if (!host || host.deps.store.readOnly || !isOrcaSessionId(chatId)) {
    return false
  }
  const bot = runtime.bots.list().find((entry) => entry.id === botId)
  if (!bot) {
    return false
  }
  const store = readAgentSessionRecordStore()
  if (!store) {
    return false
  }
  const chat = closeableBotChat(runtime, host, bot, store, chatId, why, teammateTabs)
  if (
    !chat ||
    (why !== 'task' && hostNow(host) - chat.lastActivityAt < quietCloseMs(why)) ||
    !sideChatOwesNothingSync(runtime, bot.id, chat.fromIds, chat.matchIds)
  ) {
    return false
  }
  return closeIdleFinishedChat(runtime, host, bot, store, chat, why)
}

/** The items, queued-input and idle-gated close steps for a chat `closeableBotChat` admitted. */
export async function closeIdleFinishedChat(
  runtime: OrcaRuntimeService,
  host: StructuredAgentSessionHost,
  bot: Bot,
  store: AgentSessionRecordReader,
  { sessionId, lastActivityAt, fromIds, matchIds, backgroundRun }: CloseableBotChat,
  why: FinishedBotChatCloseReason
): Promise<boolean> {
  const chatIds = [...matchIds]
  if (why === 'agent-only' && (await personEverSentInChat(host, store, sessionId))) {
    return false
  }
  const itemsRev = runtime.botItems?.itemWrites?.value
  let taskClosedAt: number | null = null
  if (why === 'task') {
    const itemsStore = await runtime.botItems?.existingStore?.().catch(() => null)
    if (!itemsStore) {
      return false
    }
    try {
      const { withOpenItems, lastClosedAt } = await itemsStore.chatsHoldingItems(bot.id, chatIds)
      taskClosedAt = newestItemCloseAt(chatIds, lastClosedAt)
      if (
        withOpenItems.length > 0 ||
        taskClosedAt === null ||
        (await taskChatInUse(host, store, sessionId, taskClosedAt))
      ) {
        return false
      }
    } catch {
      return false
    }
  } else if (runtime.botItems?.existingStore) {
    try {
      const itemsStore = await runtime.botItems.existingStore()
      if (itemsStore) {
        const open = await itemsStore.openInChats(bot.id, chatIds, 1)
        if (open.total !== 0) {
          return false
        }
      }
    } catch {
      return false
    }
  }
  if (await hasQueuedRecoverableSubmission(host, sessionId)) {
    return false
  }
  const recheck = (): boolean => {
    const live = resolveLineageRunningSession(store, sessionId)
    return (
      live.kind === 'here' &&
      live.sessionId === sessionId &&
      // A reopen during the reads above keeps a task chat.
      (taskClosedAt === null || !reopenedSince(live.record, taskClosedAt)) &&
      host.reads.subscriberCount(sessionId) === 0 &&
      (why === 'task' || hostNow(host) - botChatLastActivityAt(live.record) >= quietCloseMs(why)) &&
      // A send or reopen during the reads above moves the chat's activity or starts its agent.
      (why !== 'agent-only' ||
        (botChatLastActivityAt(live.record) === lastActivityAt &&
          agentStoppedForClose(host, sessionId, live.record))) &&
      (!backgroundRun ||
        !isProtectedBackgroundRun(runtime.lookAround, bot.id, live.record, chatIds)) &&
      runtime.botItems?.itemWrites?.value === itemsRev &&
      !isThreadLinkedChat(runtime, chatIds) &&
      sideChatOwesNothingSync(runtime, bot.id, fromIds, matchIds)
    )
  }
  const outcome = await closeStructuredAgentSessionChild(sessionId, {
    runtime,
    admitClose: (work) => work.state === 'idle' && recheck()
  })
  return outcome.stopped
}
