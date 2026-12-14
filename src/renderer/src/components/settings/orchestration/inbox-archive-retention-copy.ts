import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { searchKeywords } from '../search/settings-search-keywords'

export function getInboxArchiveRetentionTitle(t: Translate = translate): string {
  return t(
    'components.settings.orchestration.inboxArchiveRetentionTitle',
    'Delete Inbox archive after'
  )
}

export function getInboxArchiveRetentionDescription(t: Translate = translate): string {
  return t(
    'components.settings.orchestration.inboxArchiveRetentionDescription',
    "Answered questions and read notes leave this computer's Inbox archive after this long. Each server keeps its own (90 days by default). Agents and their chats are not affected."
  )
}

export function getInboxArchiveRetentionSearchKeywords(): string[] {
  return searchKeywords([
    {
      key: 'components.settings.orchestration.inboxArchiveRetentionKeywordInbox',
      fallback: 'inbox'
    },
    {
      key: 'components.settings.orchestration.inboxArchiveRetentionKeywordArchive',
      fallback: 'archive'
    },
    {
      key: 'components.settings.orchestration.inboxArchiveRetentionKeywordQuestions',
      fallback: 'questions'
    }
  ])
}
