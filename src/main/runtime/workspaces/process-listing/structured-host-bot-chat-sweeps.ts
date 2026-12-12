import { closeFinishedThenWakeBotChats } from '../../../bots/bot-chat-restart-wake'
import {
  AGENT_ONLY_BOT_CHAT_SWEEP_INTERVAL_MS,
  createDailyQuietBotChatSweep,
  QUIET_BOT_CHAT_SWEEP_INTERVAL_MS
} from '../../../bots/bot-finished-chat-sweeps'
import type { RuntimeStructuredAgentSessionHostBootstrapContext } from '../../agent-session/installation/runtime-structured-agent-session-bootstrap'
import type { OrcaRuntimeService } from '../../orca-runtime'

/** The chat host's start pass, daily quiet sweep and hourly agent-only sweep that close finished bot
 *  chats; the start pass then wakes the bot chats a restart held. */
export function structuredHostBotChatSweeps(
  runtime: OrcaRuntimeService
): Pick<
  RuntimeStructuredAgentSessionHostBootstrapContext,
  'closeFinishedBotChatsOnStart' | 'onIdleSweepTick'
> {
  const sweep = createDailyQuietBotChatSweep(runtime, QUIET_BOT_CHAT_SWEEP_INTERVAL_MS, Date.now())
  // No start time: its first pass runs on the first tick, as the start pass leaves these chats.
  const agentOnlySweep = createDailyQuietBotChatSweep(
    runtime,
    AGENT_ONLY_BOT_CHAT_SWEEP_INTERVAL_MS,
    null,
    undefined,
    'agent-only'
  )
  return {
    closeFinishedBotChatsOnStart: () => closeFinishedThenWakeBotChats(runtime),
    onIdleSweepTick: async (now: number) => {
      await sweep(now)
      await agentOnlySweep(now)
    }
  }
}
