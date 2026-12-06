import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { SessionBoardList } from './SessionBoardList'
import { SessionNoteCard } from './SessionNoteCard'
import { SessionQuestionCard } from './SessionQuestionCard'

/** Open questions and unread notes as one chronological feed of cards. */
export function SessionBoardEntries({
  entries,
  target,
  nameOf,
  showSession,
  onSettled
}: {
  entries: readonly SessionBoardEntry[]
  target: RuntimeClientTarget
  nameOf: (entry: SessionBoardEntry) => string
  /** Notes name their session beside the title where the feed holds more than the focused one's. */
  showSession: boolean
  onSettled: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  return (
    <SessionBoardList>
      {entries.map((entry) =>
        entry.kind === 'question' ? (
          <SessionQuestionCard
            key={entry.id}
            entry={entry}
            target={target}
            session={nameOf(entry)}
            onSettled={onSettled}
          />
        ) : (
          <SessionNoteCard
            key={entry.id}
            entry={entry}
            target={target}
            session={showSession ? nameOf(entry) : null}
            onSettled={onSettled}
          />
        )
      )}
    </SessionBoardList>
  )
}
