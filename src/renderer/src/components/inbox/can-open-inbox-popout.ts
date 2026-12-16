import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'

/** A browser tab cannot open a second Orca window, so a web client has only the Inbox pane. */
export function canOpenInboxPopout(): boolean {
  return !isPairedWebClientWindow()
}
