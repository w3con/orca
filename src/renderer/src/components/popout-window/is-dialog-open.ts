/** Whether a dialog is open in this document; it owns the keyboard and paints above every layer. */
export function isDialogOpen(): boolean {
  return document.querySelector('[role="dialog"][data-state="open"]') !== null
}
