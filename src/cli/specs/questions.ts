import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

const QUESTION_NOTES = [
  'Run from an agent session in an Orca terminal pane or chat on this computer. Your owner answers in Orca; the answer reaches you as mail from orca:questions, which `orca orchestration check` reads.',
  '--context-file and --note-file read a file or - (stdin), so quotes and backticks need no escaping.'
]

const NOTE_NOTES = [
  'Run from an agent session in an Orca terminal pane or chat on this computer. A note is news for your owner to read in Orca; it asks nothing and sends you no mail. To ask something, use `orca question add`.',
  'Each text flag has a -file twin that reads a file or - (stdin), so quotes and backticks need no escaping.'
]

export const QUESTION_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['question', 'add'],
    summary: 'Ask your owner something that can wait, and keep working',
    usage:
      'orca question add --title <question> [--context <markdown> | --context-file <path>] [--option <label>[ | <detail>]]... [--recommended <n>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'title', 'context', 'context-file', 'option', 'recommended'],
    repeatableFlags: ['option'],
    notes: [
      ...QUESTION_NOTES,
      'Prints the question id. Do not wait for the answer: carry on with other work, or finish your turn.',
      '--title is the question itself (up to 200 characters); --context is what your owner needs to decide (up to 20000). Each --option is a quick-reply button; --recommended is the number of the one you suggest, counting from 1.'
    ],
    examples: [
      "orca question add --title 'Merge without the review?' --context 'The reviewer is out until Monday.' --option 'Merge now' --option 'Wait for Monday' --recommended 2"
    ]
  },
  {
    path: ['question', 'update'],
    summary: 'Change a question that is still waiting for an answer',
    usage:
      'orca question update <id> [--title <question>] [--context <markdown> | --context-file <path>] [--option <label>[ | <detail>]]... [--recommended <n>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'id',
      'title',
      'context',
      'context-file',
      'option',
      'recommended'
    ],
    repeatableFlags: ['option'],
    positionalArgs: ['id'],
    notes: [
      ...QUESTION_NOTES,
      'Name only what changes. Giving any --option replaces all the options (and --recommended), not adds to them, and --recommended works only together with the full --option list, so changing the recommendation resends every option; an empty --context clears it.',
      'Only your own question, and only while it is waiting: once answered or removed it stays as it was, so ask again with `orca question add`.'
    ]
  },
  {
    path: ['question', 'remove'],
    summary: 'Remove a question once you recorded its answer, or no longer need it',
    usage: 'orca question remove <id> [--note <text>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'note', 'note-file'],
    positionalArgs: ['id'],
    notes: [
      ...QUESTION_NOTES,
      'Only your own questions. A removed question stays in `orca question list --all` as history.'
    ]
  },
  {
    path: ['question', 'list'],
    summary: 'List your questions that are waiting or answered',
    usage: 'orca question list [--all] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'all'],
    notes: [
      ...QUESTION_NOTES,
      '--all also lists the questions you removed. An answered question shows its answer until you remove it.'
    ]
  },
  {
    path: ['note', 'add'],
    summary: 'Tell your owner something to read in Orca, without asking anything',
    usage: 'orca note add --title <news> [--body <markdown> | --body-file <path>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'title', 'body', 'body-file'],
    notes: [
      ...NOTE_NOTES,
      'Prints the note id. --title is the news in one line (up to 200 characters); --body is the detail (up to 20000).'
    ],
    examples: [
      "orca note add --title 'Release branch is green' --body 'All checks passed on the rebased branch.'"
    ]
  },
  {
    path: ['note', 'update'],
    summary: 'Change a note your owner has not read yet',
    usage:
      'orca note update <id> [--title <news>] [--body <markdown> | --body-file <path>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'title', 'body', 'body-file'],
    positionalArgs: ['id'],
    notes: [
      ...NOTE_NOTES,
      'Name only what changes; an empty --body clears it. Only your own note, and only until your owner reads it: after that, add a new note.'
    ]
  },
  {
    path: ['note', 'remove'],
    summary: 'Take back a note you no longer want your owner to read',
    usage: 'orca note remove <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    notes: [...NOTE_NOTES, 'Only your own notes. A removed note stays in `orca note list --all`.']
  },
  {
    path: ['note', 'list'],
    summary: 'List your notes your owner has not read yet',
    usage: 'orca note list [--all] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'all'],
    notes: [...NOTE_NOTES, '--all also lists the notes your owner read and the ones you removed.']
  }
]
