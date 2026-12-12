import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  AGENT_ONLY_BOT_CHAT_SWEEP_INTERVAL_MS,
  createDailyQuietBotChatSweep,
  QUIET_BOT_CHAT_SWEEP_INTERVAL_MS
} from './bot-finished-chat-sweeps'

/** The daily quiet sweep and the hourly agent-only sweep, run on the chat host's idle-sweep tick. */
export function createBotChatIdleTickSweeps(
  runtime: OrcaRuntimeService
): (now: number) => Promise<void> {
  const sweep = createDailyQuietBotChatSweep(runtime, QUIET_BOT_CHAT_SWEEP_INTERVAL_MS, Date.now())
  // No start time: its first pass runs on the first tick, as the start pass leaves these chats.
  const agentOnlySweep = createDailyQuietBotChatSweep(
    runtime,
    AGENT_ONLY_BOT_CHAT_SWEEP_INTERVAL_MS,
    null,
    undefined,
    'agent-only'
  )
  return async (now: number) => {
    await sweep(now)
    await agentOnlySweep(now)
  }
}
