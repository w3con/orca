// DIAG (owner build only, temporary): why the hourly agent-only sweep closes nothing.
import { isOrcaSessionId } from '../../shared/agent-session/identity/orca-session-address'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { isHeldInChatTab } from '../runtime/agent-session/lifecycle/structured-agent-session-close'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  clearedInto,
  conversationRecordReader
} from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import {
  agentStoppedForClose,
  botChatLastActivityAt,
  closeableBotChat,
  personEverSentInChat,
  quietCloseMs
} from './bot-finished-chat-close'

export async function logAgentOnlySweepDiag(
  runtime: OrcaRuntimeService,
  now: number,
  closed: number
): Promise<void> {
  const host = getStructuredAgentSessionHost()
  if (!host) {
    console.info('[bot-chat-sweep-diag] no host')
    return
  }
  const store = host.deps.store
  const reader = conversationRecordReader(store)
  const bots = runtime.bots.list()
  const teammateTabs = runtime.teammateChatTabSessionIds?.()
  const counts: Record<string, number> = {}
  const candidates: string[] = []
  const bump = (key: string): void => {
    counts[key] = (counts[key] ?? 0) + 1
  }
  const ids = [...new Set([...store.listVisibleSessionIds(), ...store.listBackgroundSessionIds()])]
  for (const id of ids) {
    const record = isOrcaSessionId(id) ? store.getConversation(id) : null
    const bot = record
      ? bots.find((b) => folderWorkspaceKey(b.folderWorkspaceId) === record.location.workspaceId)
      : undefined
    if (!record || clearedInto(record) !== null || !bot || !isOrcaSessionId(id)) {
      bump('notBotChat')
    } else if (now - botChatLastActivityAt(record) < quietCloseMs('agent-only')) {
      bump('recent')
    } else if (isHeldInChatTab(store, id, runtime, teammateTabs)) {
      bump('held')
    } else if (!agentStoppedForClose(host, id, record)) {
      bump(`agent:${host.agentRunning(id)}:${record.ownerObservation?.claimStatus}`)
    } else if (await personEverSentInChat(host, reader, id)) {
      bump('personSent')
    } else if (!closeableBotChat(runtime, host, bot, reader, id, 'agent-only', teammateTabs)) {
      bump('notCloseable')
      if (candidates.length < 5) {
        candidates.push(`nc:${id}`)
      }
    } else {
      bump('candidate')
      if (candidates.length < 10) {
        candidates.push(id)
      }
    }
  }
  console.info(
    `[bot-chat-sweep-diag] ${new Date(now).toISOString()} agent-only closed=${closed} open=${ids.length} ${JSON.stringify(counts)} sample=${candidates.join(',')}`
  )
}
