import type { InboxOwnerActions } from './inbox-owner-actions'

const done = (): Promise<void> => Promise.resolve()

/** Every owner action done at once, as a host that takes them all would. */
export const ACTIONS: InboxOwnerActions = {
  answer: done,
  dismiss: done,
  read: done,
  readNotes: () => Promise.resolve(null),
  deleteArchived: () => Promise.resolve([]),
  answerBot: done,
  cancelBot: done
}
