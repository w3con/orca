import { useAppMenuPaste } from '@/hooks/clipboard/menu/useAppMenuPaste'
import { useAppMenuSelectionActions } from '@/hooks/app-commands/useAppMenuSelectionActions'
import { AgentKanbanBoard } from '../dashboard/board/AgentKanbanBoard'
import { AgentDashboardSettingsMenu } from '../dashboard/settings/AgentDashboardSettingsMenu'
import { useDashboardSnapshot } from './snapshot/useDashboardSnapshot'
import { useAgentDashboardTelemetry } from '../dashboard/board/use-agent-dashboard-telemetry'
import { usePopoutCloseShortcut } from '../popout-window/use-popout-close-shortcut'

export function DashboardPopoutRoot(): React.JSX.Element {
  // The pop-out has no App shell to translate Edit-menu IPC into terminal ownership events.
  useAppMenuPaste()
  useAppMenuSelectionActions()
  usePopoutCloseShortcut()
  useAgentDashboardTelemetry('popout')
  const snapshot = useDashboardSnapshot()
  return <AgentKanbanBoard snapshot={snapshot} headerActions={<AgentDashboardSettingsMenu />} />
}
