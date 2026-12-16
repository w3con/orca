import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppMenuPaste } from '@/hooks/clipboard/menu/useAppMenuPaste'
import { useAppMenuSelectionActions } from '@/hooks/app-commands/useAppMenuSelectionActions'
import { usePopoutCloseShortcut } from '../popout-window/use-popout-close-shortcut'
import { InboxPanelView } from '../inbox/InboxPanel'
import { useRelayedInboxPanelModel } from './use-relayed-inbox-panel-model'

/** The Inbox window's page: the main window's Inbox, drawn by the same components as the Inbox pane. */
export function InboxPopoutRoot(): React.JSX.Element {
  // The window has no App shell to translate Edit-menu IPC into editing events.
  useAppMenuPaste()
  useAppMenuSelectionActions()
  usePopoutCloseShortcut()
  const model = useRelayedInboxPanelModel()
  return (
    <TooltipProvider>
      <div className="flex h-screen min-h-0 flex-col bg-sidebar text-sidebar-foreground">
        {model ? <InboxPanelView model={model} /> : null}
      </div>
      <Toaster closeButton toastOptions={{ className: 'font-sans text-sm' }} />
    </TooltipProvider>
  )
}
