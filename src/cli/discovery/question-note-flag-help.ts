// Flag help for the commands an agent uses to ask or tell its owner.
export const QUESTION_NOTE_FLAG_HELP: Record<string, Record<string, string>> = {
  'question add': {
    title: '--title <text>         The question itself (up to 200 characters)',
    context: '--context <markdown>   What your owner needs to decide (or --context-file <path>)',
    option: '--option <label>[ | <detail>] A quick-reply button; repeat for several',
    recommended: '--recommended <n>      The number of the option you suggest, counting from 1'
  },
  'question update': {
    id: '--id <id>             The question id `orca question add` printed; also accepted positionally',
    title: '--title <text>         New question text (up to 200 characters)',
    context: '--context <markdown>   New context; empty clears it (or --context-file <path>)',
    option: '--option <label>[ | <detail>] Replaces all options; repeat for several',
    recommended: '--recommended <n>      The number of the option you suggest, counting from 1'
  },
  'question remove': {
    id: '--id <id>             The question id `orca question add` printed; also accepted positionally',
    note: '--note <text>         Why it is removed (or --note-file <path>)'
  },
  'question list': {
    all: '--all                  Also list the questions you removed'
  },
  'note add': {
    title: '--title <text>         The news in one line (up to 200 characters)',
    body: '--body <markdown>      The detail (or --body-file <path>)'
  },
  'note update': {
    id: '--id <id>             The note id `orca note add` printed; also accepted positionally',
    title: '--title <text>         New news line (up to 200 characters)',
    body: '--body <markdown>      New detail; empty clears it (or --body-file <path>)'
  },
  'note remove': {
    id: '--id <id>             The note id `orca note add` printed; also accepted positionally'
  },
  'note list': {
    all: '--all                  Also list the notes your owner read and the ones you removed'
  }
}
