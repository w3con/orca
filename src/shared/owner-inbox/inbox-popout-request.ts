// What the Inbox window may ask the main window to do. The main window owns the Inbox's hosts, stores and writes,
// so each answer, dismissal or filter change runs there, exactly as from the Inbox pane.

export const INBOX_POPOUT_REQUEST_KINDS = [
  'answer',
  'dismiss',
  'read',
  'readNotes',
  'deleteArchived',
  'answerBot',
  'cancelBot',
  'setSourceFilter',
  'setArchiveLimit',
  'retryRead'
] as const

export type InboxPopoutRequestKind = (typeof INBOX_POPOUT_REQUEST_KINDS)[number]

/** `payload` is for the kind's handler in the main window to read; the main process only checks the kind. */
export type InboxPopoutRequest = { kind: InboxPopoutRequestKind; payload: unknown }

/** A failure keeps the `code` a host refused with, which the Inbox's cards read (a reworded question, a gone asker). */
export type InboxPopoutResult =
  | { ok: true; value: unknown }
  | { ok: false; error: { message: string; code?: string } }

export function isInboxPopoutRequest(value: unknown): value is InboxPopoutRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    INBOX_POPOUT_REQUEST_KINDS.some((kind) => kind === value.kind)
  )
}
