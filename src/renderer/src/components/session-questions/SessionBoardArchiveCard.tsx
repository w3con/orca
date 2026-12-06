import { useTranslate } from '@/i18n/use-translate'
import {
  QUESTION_DISMISSED_NOTE,
  type SessionBoardEntry
} from '../../../../shared/session-board/session-board-entry'
import { BotItemActivityCard } from '../bots/items/BotItemActivityCard'
import { BotItemMarkdown } from '../bots/items/BotItemMarkdown'
import { SessionBoardAvatar } from './SessionBoardAvatar'
import { SessionBoardNoteHeading } from './SessionBoardNoteHeading'

const LINE = 'text-[13px] leading-[19px] text-muted-foreground [overflow-wrap:anywhere]'

function QuestionOutcome({ entry }: { entry: SessionBoardEntry }): React.JSX.Element {
  const t = useTranslate()
  if (entry.answerText) {
    return (
      <p className={LINE}>
        {t('sessionQuestions.archiveAnswer', 'Answer:')}{' '}
        <span className="text-foreground">{entry.answerText}</span>
      </p>
    )
  }
  if (entry.closeNote === QUESTION_DISMISSED_NOTE) {
    return (
      <p className={LINE}>
        {t('sessionQuestions.archiveDismissed', 'Archived without an answer.')}
      </p>
    )
  }
  return (
    <p className={LINE}>
      {entry.closeNote ? (
        <>
          {t('sessionQuestions.archiveClosedWith', 'Closed by the agent:')}{' '}
          <span className="text-foreground">{entry.closeNote}</span>
        </>
      ) : (
        t('sessionQuestions.archiveClosed', 'Closed by the agent.')
      )}
    </p>
  )
}

/** A card of the archive: the question with how it ended, or the note as it was read or taken back. */
export function SessionBoardArchiveCard({
  entry,
  session,
  showSession
}: {
  entry: SessionBoardEntry
  /** The session's name, or its stand-in once its tab is closed. */
  session: string
  /** A note names its session beside its title only where that is not the focused one. */
  showSession: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const at = entry.closedAt ?? entry.updatedAt
  if (entry.kind === 'question') {
    return (
      <BotItemActivityCard
        quiet
        role="article"
        aria-label={entry.title}
        avatar={<SessionBoardAvatar kind="question" />}
        name={session}
        at={at}
      >
        <p className={`${LINE} mb-1`}>{entry.title}</p>
        <QuestionOutcome entry={entry} />
      </BotItemActivityCard>
    )
  }
  return (
    <BotItemActivityCard
      quiet
      role="article"
      aria-label={entry.title}
      avatar={<SessionBoardAvatar kind="note" />}
      name={entry.title}
      heading={
        <SessionBoardNoteHeading title={entry.title} session={showSession ? session : null} />
      }
      at={at}
    >
      {entry.body.trim() ? <BotItemMarkdown text={entry.body} /> : null}
      {entry.state === 'removed' ? (
        <p className={`${LINE} mt-1`}>
          {t('sessionQuestions.archiveNoteTakenBack', 'The agent took this note back.')}
        </p>
      ) : null}
    </BotItemActivityCard>
  )
}
