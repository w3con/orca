import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  SessionBoardEntry,
  SessionBoardOwnerList
} from '../../../../shared/session-board/session-board-entry'
import { ActivitySection } from '../bots/ActivitySection'
import { SessionBoardArchive } from './SessionBoardArchive'
import { SessionBoardEntries } from './SessionBoardEntries'
import { useSessionBoard } from './use-session-board'
import { useSessionNames } from './session-board-session-names'

export function SessionBoardView({
  target,
  focused,
  focusedName,
  others,
  nameOf,
  onSettled
}: {
  /** Null while no workspace is read. */
  target: RuntimeClientTarget | null
  /** The focused session's feed and archive; null when no agent session is focused. */
  focused: SessionBoardOwnerList | null
  /** The focused session's own name, for its entries that no tab names. */
  focusedName: string | null
  /** Open entries of the workspace's other sessions. */
  others: readonly SessionBoardEntry[]
  /** The tab title of the session an entry came from, or null once it is closed. */
  nameOf: (entry: SessionBoardEntry) => string | null
  onSettled: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (!target || (!focused && others.length === 0)) {
    return (
      <p className="px-4 py-6 text-center text-xs text-muted-foreground">
        {t(
          'sessionQuestions.noSession',
          'Focus an agent session to see what it asks and tells you.'
        )}
      </p>
    )
  }
  const ownName = (entry: SessionBoardEntry): string =>
    nameOf(entry) ?? focusedName ?? t('sessionQuestions.thisSession', 'This session')
  const otherName = (entry: SessionBoardEntry): string =>
    nameOf(entry) ?? t('sessionQuestions.closedSession', 'Closed session')
  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
      {focused?.feed.length ? (
        <SessionBoardEntries
          entries={focused.feed}
          target={target}
          nameOf={ownName}
          showSession={false}
          onSettled={onSettled}
        />
      ) : focused ? (
        <p className="px-2 py-3 text-center text-xs text-muted-foreground">
          {t('sessionQuestions.empty', 'Nothing from this session is waiting for you.')}
        </p>
      ) : null}
      {others.length > 0 ? (
        <ActivitySection
          title={
            focused
              ? t('sessionQuestions.otherSessions', 'Other sessions in this workspace')
              : t('sessionQuestions.workspaceSessions', 'Sessions in this workspace')
          }
          count={others.length}
        >
          <SessionBoardEntries
            entries={others}
            target={target}
            nameOf={otherName}
            showSession
            onSettled={onSettled}
          />
        </ActivitySection>
      ) : null}
      {focused ? (
        <SessionBoardArchive
          entries={focused.archive}
          truncated={focused.archiveTruncated}
          nameOf={ownName}
        />
      ) : null}
    </div>
  )
}

/** The right sidebar's Questions and messages panel: what the focused agent session asks and tells its owner. */
export default function SessionQuestionsPanel(): React.JSX.Element | null {
  const board = useSessionBoard()
  const nameOf = useSessionNames(board.worktreeId)
  if (!board.loaded && board.target) {
    return null
  }
  return (
    <SessionBoardView
      target={board.target}
      focused={board.focused}
      focusedName={nameOf(board.focus)}
      others={board.others}
      nameOf={nameOf}
      onSettled={board.settle}
    />
  )
}
