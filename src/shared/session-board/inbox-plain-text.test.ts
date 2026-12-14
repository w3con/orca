import { describe, expect, it } from 'vitest'
import { inboxDisplayText, needsInboxFormatHint } from './inbox-plain-text'

describe('inboxDisplayText', () => {
  it('turns a plain multi-line note into a bold lead and bullets', () => {
    expect(
      inboxDisplayText('Deploy finished\nAll checks passed\n\tLogs are in the run page ')
    ).toBe('**Deploy finished**\n\n- All checks passed\n- Logs are in the run page')
  })

  it('splits a long English paragraph into a lead sentence and bullets', () => {
    expect(
      inboxDisplayText(
        'The nightly import stopped at row 4120. The source file has a broken quote on that line! ' +
          'Should I skip the row? 3 more files are waiting behind it… They are smaller.'
      )
    ).toBe(
      '**The nightly import stopped at row 4120.**\n\n' +
        '- The source file has a broken quote on that line!\n' +
        '- Should I skip the row?\n' +
        '- 3 more files are waiting behind it…\n' +
        '- They are smaller.'
    )
  })

  it('splits a long Russian paragraph and keeps its abbreviations whole', () => {
    expect(
      inboxDisplayText(
        'Сборка прошла, но отчёт не отправлен, т.к. почтовый сервер отклонил вложение. ' +
          'Размер вложения больше лимита, т.е. его нужно сжать. Логи, конфиги и т.д. Лежат в архиве.'
      )
    ).toBe(
      '**Сборка прошла, но отчёт не отправлен, т.к. почтовый сервер отклонил вложение.**\n\n' +
        '- Размер вложения больше лимита, т.е. его нужно сжать.\n' +
        '- Логи, конфиги и т.д. Лежат в архиве.'
    )
  })

  it('never splits inside a number or after e.g.', () => {
    expect(
      inboxDisplayText(
        'The bundle grew to 2.8 MB after the update, mostly from fonts, e.g. Inter and its italic cuts. ' +
          'Version 1.4.2 Was the last one under the limit, and nothing else changed between them.'
      )
    ).toBe(
      '**The bundle grew to 2.8 MB after the update, mostly from fonts, e.g. Inter and its italic cuts.**\n\n' +
        '- Version 1.4.2 Was the last one under the limit, and nothing else changed between them.'
    )
  })

  it('keeps a path with dots in one sentence', () => {
    expect(
      inboxDisplayText(
        'The report is at /Users/sam/work/v2.8/report.final.md and its copy is ~/backup/report.v2.md. ' +
          'Open it before Friday, the review starts with the numbers in its first table.'
      )
    ).toBe(
      '**The report is at /Users/sam/work/v2.8/report.final.md and its copy is ~/backup/report.v2.md.**\n\n' +
        '- Open it before Friday, the review starts with the numbers in its first table.'
    )
  })

  it('leaves Markdown and short plain text as they are', () => {
    const formatted =
      '**Done.** The migration ran in two batches and finished without errors on every shard we have.\n' +
      '- First batch\n- Second batch'
    expect(inboxDisplayText(formatted)).toBe(formatted)
    const paragraphs = 'First line of a plain note.\n\nSecond paragraph.'
    expect(inboxDisplayText(paragraphs)).toBe(paragraphs)
    expect(inboxDisplayText('Tests pass. Ready to merge.')).toBe('Tests pass. Ready to merge.')
  })
})

describe('needsInboxFormatHint', () => {
  it('hints only for long plain text', () => {
    const long = 'word '.repeat(40)
    expect(needsInboxFormatHint(long)).toBe(true)
    expect(needsInboxFormatHint(`**Lead**\n\n- ${long}`)).toBe(false)
    expect(needsInboxFormatHint('Short and plain.')).toBe(false)
    expect(needsInboxFormatHint(undefined)).toBe(false)
  })
})
