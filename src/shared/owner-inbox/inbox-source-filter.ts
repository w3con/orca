// How the Inbox groups what waits for the owner into sources, and which sources it hides.

/** Coarse to fine: a project group, a project, a workspace, one agent session. */
export const INBOX_SOURCE_LEVELS = ['group', 'project', 'workspace', 'agent'] as const
export type InboxSourceLevel = (typeof INBOX_SOURCE_LEVELS)[number]

export type InboxSourceFilter = {
  level: InboxSourceLevel
  /** Hidden sources as `hiddenInboxSourceKey` names them, so each level keeps its own. */
  hidden: string[]
}

/** The most hidden sources kept; older ones fall off first. */
export const INBOX_HIDDEN_SOURCES_LIMIT = 500

export const DEFAULT_INBOX_SOURCE_FILTER: InboxSourceFilter = { level: 'project', hidden: [] }

function hiddenInboxSourceKey(level: InboxSourceLevel, sourceKey: string): string {
  return `${level}|${sourceKey}`
}

export function normalizeInboxSourceFilter(value: unknown): InboxSourceFilter {
  if (!value || typeof value !== 'object') {
    return DEFAULT_INBOX_SOURCE_FILTER
  }
  const level = 'level' in value ? value.level : undefined
  const hidden = 'hidden' in value && Array.isArray(value.hidden) ? value.hidden : []
  return {
    level: INBOX_SOURCE_LEVELS.find((known) => known === level) ?? 'project',
    hidden: [
      ...new Set(
        hidden.filter(
          (key): key is string => typeof key === 'string' && key !== '' && key.length <= 2048
        )
      )
    ].slice(-INBOX_HIDDEN_SOURCES_LIMIT)
  }
}

/** Keys of the sources hidden at the filter's own level. */
export function hiddenInboxSources(filter: InboxSourceFilter): Set<string> {
  const prefix = hiddenInboxSourceKey(filter.level, '')
  return new Set(
    filter.hidden.flatMap((key) => (key.startsWith(prefix) ? [key.slice(prefix.length)] : []))
  )
}

/** Shows or hides one source at the filter's level, keeping what other levels hide. */
export function withInboxSourceShown(
  filter: InboxSourceFilter,
  sourceKey: string,
  shown: boolean
): InboxSourceFilter {
  const key = hiddenInboxSourceKey(filter.level, sourceKey)
  const rest = filter.hidden.filter((held) => held !== key)
  return { ...filter, hidden: shown ? rest : [...rest, key] }
}
