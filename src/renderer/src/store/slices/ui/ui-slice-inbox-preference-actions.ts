import type { UISlice, UISliceSet } from './ui-slice-contract'
import {
  DEFAULT_INBOX_SOURCE_FILTER,
  normalizeInboxSourceFilter
} from '../../../../../shared/session-board/inbox-source-filter'

/** The right sidebar Inbox's source level and hidden sources, persisted desktop-wide. */
export function createInboxPreferenceActions(set: UISliceSet): Partial<UISlice> {
  return {
    inboxSourceFilter: DEFAULT_INBOX_SOURCE_FILTER,
    setInboxSourceFilter: (filter) => {
      const inboxSourceFilter = normalizeInboxSourceFilter(filter)
      set({ inboxSourceFilter })
      window.api.ui.set({ inboxSourceFilter }).catch(console.error)
    }
  }
}
