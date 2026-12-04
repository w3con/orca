/** Orca's own mail senders (`orca:items`, `orca:questions`, …) have no mailbox: a reply to one reaches nobody. */
export function isOrcaSender(from: string): boolean {
  return from.startsWith('orca:')
}
