import { useCallback, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { selectOrchestrationWorkerWorkspaceLabel } from '@/lib/orchestration-worker-workspace-label'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Badge } from '@/components/ui/badge'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { SessionBoardEntry } from '../../../../shared/session-board/session-board-entry'
import { ActivitySection } from '../bots/ActivitySection'
import { SessionBoardArchive } from './SessionBoardArchive'
import { SessionBoardEntries } from './SessionBoardEntries'
import { SessionBoardList } from './SessionBoardList'
import { SessionNoteCard } from './SessionNoteCard'
import { SessionQuestionCard } from './SessionQuestionCard'
import { BotNeedsYouItemCard } from './BotNeedsYouItemCard'
import { useSessionBoard } from './use-session-board'
import { useAllWorkspacesBoard } from './use-all-workspaces-board'
import { useBotNeedsYouItems } from './use-bot-needs-you-items'
import { useSessionNames } from './session-board-session-names'
import {
  buildAllFeedItems,
  feedSources,
  sourceKey,
  type FeedItem,
  type FeedSource
} from './all-owner-feed-items'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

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

/** Pure "All" feed layout: source filter chips and the merged list. For fixtures, pass synthetic items. */
export function AllFeedView({
  items,
  onSettleBoard
}: {
  items: readonly FeedItem[]
  onSettleBoard: (entry: SessionBoardEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  const sources = feedSources(items)
  const [filterKey, setFilterKey] = useState<string | null>(null)
  const effectiveKey =
    filterKey && sources.some((s) => sourceKey(s) === filterKey) ? filterKey : null

  const filtered = effectiveKey
    ? items.filter((item) => sourceKey(item.source) === effectiveKey)
    : items

  const countOf = (src: FeedSource): number =>
    items.filter((item) => sourceKey(item.source) === sourceKey(src)).length

  const renderItem = (item: FeedItem): React.JSX.Element => {
    if (item.kind === 'bot') {
      return <BotNeedsYouItemCard key={item.key} bot={item.bot} item={item.item} />
    }
    return item.entry.kind === 'question' ? (
      <SessionQuestionCard
        key={item.key}
        entry={item.entry}
        target={LOCAL_TARGET}
        session={item.source.label}
        onSettled={onSettleBoard}
      />
    ) : (
      <SessionNoteCard
        key={item.key}
        entry={item.entry}
        target={LOCAL_TARGET}
        session={item.source.label}
        onSettled={onSettleBoard}
      />
    )
  }

  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
      {sources.length > 1 ? (
        <ToggleGroup
          type="single"
          value={effectiveKey ?? ''}
          onValueChange={(v) => setFilterKey(v || null)}
          variant="filter-pill"
        >
          <ToggleGroupItem value="">
            {t('sessionQuestions.allSources', 'All')}
            <Badge variant="compactMuted" className="ml-1">
              {items.length}
            </Badge>
          </ToggleGroupItem>
          {sources.map((src) => (
            <ToggleGroupItem key={sourceKey(src)} value={sourceKey(src)}>
              {src.label}
              <Badge variant="compactMuted" className="ml-1">
                {countOf(src)}
              </Badge>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
      {filtered.length > 0 ? (
        <SessionBoardList>{filtered.map(renderItem)}</SessionBoardList>
      ) : (
        <p className="px-2 py-3 text-center text-xs text-muted-foreground">
          {t('sessionQuestions.allEmpty', 'Nothing is waiting for you across your workspaces.')}
        </p>
      )}
      <p className="px-2 pb-1 text-center text-2xs text-muted-foreground">
        {t('sessionQuestions.archiveInWorkspaceMode', 'Archive is in This workspace mode.')}
      </p>
    </div>
  )
}

function WorkspaceFeedPanel(): React.JSX.Element | null {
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

function AllFeedPanel(): React.JSX.Element {
  const allBoard = useAllWorkspacesBoard()
  const botEntries = useBotNeedsYouItems()
  const worktreeIds = [
    ...new Set(allBoard.entries.flatMap((entry) => (entry.worktreeId ? [entry.worktreeId] : [])))
  ]
  const idsKey = worktreeIds.join('\n')
  // A string selector: a fresh function or object would re-render forever.
  const labelsKey = useAppStore(
    useCallback(
      (state) =>
        idsKey
          .split('\n')
          .map((id) => (id ? (selectOrchestrationWorkerWorkspaceLabel(state, id) ?? '') : ''))
          .join('\n'),
      [idsKey]
    )
  )
  const labels = labelsKey.split('\n')
  const workspaceLabel = (worktreeId: string): string | null =>
    labels[worktreeIds.indexOf(worktreeId)] || null
  const nameOf = useSessionNames(null)
  const t = useTranslate()
  const sessionNotOpenLabel = t('sessionQuestions.sessionNotOpen', 'Session not open here')

  const allItems = buildAllFeedItems(
    allBoard.entries,
    botEntries,
    workspaceLabel,
    nameOf,
    sessionNotOpenLabel
  )

  return <AllFeedView items={allItems} onSettleBoard={allBoard.settle} />
}

/** The right sidebar's Questions and messages panel: what the workspace's agent sessions ask and tell their owner. */
export default function SessionQuestionsPanel(): React.JSX.Element | null {
  const t = useTranslate()
  const scope = useAppStore((state) => state.sessionBoardScope)
  const setScope = useAppStore((state) => state.setSessionBoardScope)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pt-2 pb-1">
        <ToggleGroup
          type="single"
          value={scope}
          onValueChange={(v) => {
            if (v === 'workspace' || v === 'all') {
              setScope(v)
            }
          }}
          variant="segmented-card"
        >
          <ToggleGroupItem value="workspace" onPointerDownCapture={() => setScope('workspace')}>
            {t('sessionQuestions.thisWorkspace', 'This workspace')}
          </ToggleGroupItem>
          <ToggleGroupItem value="all" onPointerDownCapture={() => setScope('all')}>
            {t('sessionQuestions.allWorkspaces', 'All')}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {scope === 'all' ? <AllFeedPanel /> : <WorkspaceFeedPanel />}
    </div>
  )
}
