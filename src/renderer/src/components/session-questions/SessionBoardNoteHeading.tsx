/** A note's title as the card's heading, with the session it came from after it when that is not obvious. */
export function SessionBoardNoteHeading({
  title,
  session
}: {
  title: string
  session?: string | null
}): React.JSX.Element {
  return (
    <>
      <b className="font-medium text-foreground">{title}</b>
      {session ? <span className="text-muted-foreground"> · {session}</span> : null}
    </>
  )
}
