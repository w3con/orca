import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { ActivitySection } from '../bots/ActivitySection'
import { SessionBoardArchive } from './SessionBoardArchive'
import { SessionBoardEntries } from './SessionBoardEntries'
import { useSessionBoard } from './use-session-board'
import { useSessionNames } from './session-board-session-names'

export function SessionBoardView({
  target,
  focusedFeed,
  focusedName,
  others,
  archive,
  archiveTruncated,
  nameOf,
  onSettled
}: {
  /** Null while no workspace is read. */
  target: RuntimeClientTarget | null
  /** The focused session's open entries; null when no agent session is focused. */
  focusedFeed: readonly SessionBoardEntry[] | null
  /** The focused session's own name, for its entries that no tab names. */
  focusedName: string | null
  /** Open entries of the workspace's other sessions. */
  others: readonly SessionBoardEntry[]
  /** What was dealt with or taken back in the whole workspace, newest first. */
  archive: readonly SessionBoardEntry[]
  archiveTruncated: boolean
  /** The tab title of the session an entry came from, or null when no tab here holds it. */
  nameOf: (entry: SessionBoardEntry) => string | null
  onSettled: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (!target || (!focusedFeed && others.length === 0 && archive.length === 0)) {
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
  // The session may be live without a tab in this window, so this does not say it is closed.
  const otherName = (entry: SessionBoardEntry): string =>
    nameOf(entry) ?? t('sessionQuestions.sessionNotOpen', 'Session not open here')
  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
      {focusedFeed?.length ? (
        <SessionBoardEntries
          entries={focusedFeed}
          target={target}
          nameOf={ownName}
          showSession={false}
          onSettled={onSettled}
        />
      ) : focusedFeed ? (
        <p className="px-2 py-3 text-center text-xs text-muted-foreground">
          {t('sessionQuestions.empty', 'Nothing from this session is waiting for you.')}
        </p>
      ) : null}
      {others.length > 0 ? (
        <ActivitySection
          title={
            focusedFeed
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
      <SessionBoardArchive entries={archive} truncated={archiveTruncated} nameOf={otherName} />
    </div>
  )
}

/** The right sidebar's Questions and messages panel: what the workspace's agent sessions ask and tell their owner. */
export default function SessionQuestionsPanel(): React.JSX.Element | null {
  const board = useSessionBoard()
  const nameOf = useSessionNames(board.worktreeId)
  if (!board.loaded && board.target) {
    return null
  }
  return (
    <SessionBoardView
      target={board.target}
      focusedFeed={board.focusedFeed}
      focusedName={nameOf(board.focus)}
      others={board.others}
      archive={board.archive}
      archiveTruncated={board.archiveTruncated}
      nameOf={nameOf}
      onSettled={board.settle}
    />
  )
}
