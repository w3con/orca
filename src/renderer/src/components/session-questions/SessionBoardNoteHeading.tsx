/** A note's title as the card's heading, with where it came from after it. */
export function SessionBoardNoteHeading({
  title,
  session
}: {
  title: string
  session: string
}): React.JSX.Element {
  return (
    <>
      <b className="font-medium text-foreground">{title}</b>
      <span className="text-muted-foreground"> · {session}</span>
    </>
  )
}
