import { useState } from 'react'
import { dismissQuickReplyNavTip } from '../bots/items/BotItemQuickReplyNavTip'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { InboxArchiveView } from './InboxArchiveView'
import { InboxFeedView } from './InboxPanel'
import {
  archived,
  botFeedItem,
  decision,
  feedItem,
  freeText,
  plainLines,
  withOptions
} from './inbox-cards-fixture'
import { ACTIONS } from './inbox-owner-actions-fixture'
import { archivedAt } from './InboxArchiveCard'
import { useInboxArchiveDelete } from './use-inbox-archive-delete'

const noop = (): void => {}

const feed = {
  items: [
    ...[withOptions, plainLines, freeText, decision].map((entry) => feedItem(entry)),
    botFeedItem
  ].sort((a, b) => b.sortAt - a.sortAt),
  archiveTruncated: false
}
const archive = archived.map((entry) => feedItem(entry, archivedAt(entry)))

function Inbox({ page: initial, truncated }: { page: 'feed' | 'archive'; truncated: boolean }) {
  const [page, setPage] = useState(initial)
  const deletes = useInboxArchiveDelete(archive, ACTIONS.deleteArchived)
  return (
    <div className="bg-sidebar">
      {page === 'archive' ? (
        <InboxArchiveView
          archive={archive}
          deletes={deletes}
          truncated={truncated}
          canShowOlder
          onShowOlder={noop}
          onBack={() => setPage('feed')}
        />
      ) : (
        <InboxFeedView
          feed={feed}
          actions={ACTIONS}
          archived={archive.length}
          onOpenArchive={() => setPage('archive')}
        />
      )}
    </div>
  )
}

/** What waits, with the Archive button and its count at the bottom. */
export const inbox = defineFixture({
  width: 360,
  setup: dismissQuickReplyNavTip,
  render: () => <Inbox page="feed" truncated={false} />
})

/** The archive page: what was dealt with, by when it closed, each with a delete, and older entries to load. */
export const archivePage = defineFixture({
  width: 360,
  render: () => <Inbox page="archive" truncated />
})
