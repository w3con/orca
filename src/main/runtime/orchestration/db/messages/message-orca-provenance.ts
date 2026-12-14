import { OrchestrationError } from '../../orchestration-error'
import {
  isReservedOrcaSender,
  type OrcaSenderMail
} from '../../../../../shared/orchestration/mailbox/orca-sender'

export type OrcaAuthoredMail = OrcaSenderMail | 'bot-request'

/** The sender and payload of mail some caller wrote: it may not pose as one of Orca's own senders, or
 *  carry a bot request's field, which make a receiver admit the payload's image paths. */
export function callerMailProvenance(msg: {
  from: string
  payload?: string
  orcaAuthored?: OrcaAuthoredMail
}): string | undefined {
  const { from, payload, orcaAuthored } = msg
  if (orcaAuthored !== undefined && orcaAuthored !== 'bot-request') {
    return payload
  }
  if (isReservedOrcaSender(from)) {
    throw new OrchestrationError('invalid_argument', `${from} is Orca's own sender.`)
  }
  if (orcaAuthored === 'bot-request' || !payload) {
    return payload
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    return payload
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !('botRequest' in parsed)) {
    return payload
  }
  return JSON.stringify(
    Object.fromEntries(Object.entries(parsed).filter(([key]) => key !== 'botRequest'))
  )
}
