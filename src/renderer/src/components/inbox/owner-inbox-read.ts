// One read of this computer's owner inbox for a store: one read at a time, asks during it joined into one more
// after it, re-read on the inbox's change notices.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { ownBotHost } from '@/lib/bot-hosts'
import { onOwnerInboxChanged } from '@/lib/owner-inbox-changed-window-event'

export type OwnerInboxRead<T> = {
  /** The last answer; null until one lands. */
  value: () => T | null
  /** What `stamp` said when the last read that finished (answered or failed) was sent; null before one has. */
  finishedWith: () => number | null
  /** Changes what the read holds, ahead of the next read; nothing before an answer has landed. */
  amend: (change: (held: T) => T) => void
  start: () => void
  stop: () => void
  readNow: () => void
}

export function createOwnerInboxRead<T>(options: {
  method: string
  params: () => unknown
  /** What a read records as finished with, taken when it is sent. */
  stamp?: () => number
  /** Told whenever what the read holds changes. */
  onChange: () => void
}): OwnerInboxRead<T> {
  let value: T | null = null
  let finishedWith: number | null = null
  let reading = false
  let again = false
  let stopNotices: (() => void) | null = null

  function read(): void {
    if (reading) {
      again = true
      return
    }
    reading = true
    again = false
    const stamp = options.stamp?.() ?? 0
    void callRuntimeRpc<T>(ownBotHost().target, options.method, options.params(), {
      background: true
    })
      .then((answer) => {
        // A notice during the read means this answer may predate a change already made.
        if (!again || value === null) {
          value = answer
        }
      })
      .catch((error) => {
        console.warn('Failed to read the owner inbox:', error)
      })
      .finally(() => {
        reading = false
        if (stopNotices === null) {
          return
        }
        if (!again || finishedWith === null) {
          // A failed read still lets the Inbox show what else it holds rather than nothing.
          finishedWith = stamp
          options.onChange()
        }
        if (again) {
          read()
        }
      })
  }

  return {
    value: () => value,
    finishedWith: () => finishedWith,
    amend: (change) => {
      if (value !== null) {
        value = change(value)
      }
    },
    start: () => {
      stopNotices = onOwnerInboxChanged(read)
      read()
    },
    stop: () => {
      stopNotices?.()
      stopNotices = null
      value = null
      finishedWith = null
      again = false
    },
    readNow: read
  }
}
