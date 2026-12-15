import { describe, expect, it } from 'vitest'
import { OrchestrationError } from '../../orchestration/orchestration-error'
import { mapRuntimeError } from './rpc-response'

describe('owner inbox refusals', () => {
  it.each(['question_changed', 'asker_unavailable'])(
    'reach the client under their own code: %s',
    (code) => {
      const reply = mapRuntimeError(
        'req',
        { runtimeId: 'rt' },
        new OrchestrationError(code, 'refused', { effectsApplied: false })
      )
      expect(reply.error?.code).toBe(code)
    }
  )
})
