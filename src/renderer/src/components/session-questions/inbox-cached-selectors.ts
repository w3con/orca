import type { AppState } from '@/store/types'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'

const answers = new Map<string, { inputs: readonly unknown[]; value: string }>()
// Each mounted reader keys one entry; old keys fall off first.
const ANSWERS_KEPT = 16

/** The answer kept for `key` while `inputs` keep their identity, so a store selector skips unrelated updates. */
export function cachedAnswer(key: string, inputs: readonly unknown[]): string | undefined {
  const held = answers.get(key)
  return held &&
    held.inputs.length === inputs.length &&
    inputs.every((input, index) => input === held.inputs[index])
    ? held.value
    : undefined
}

export function keepAnswer(key: string, inputs: readonly unknown[], value: string): string {
  answers.delete(key)
  answers.set(key, { inputs, value })
  if (answers.size > ANSWERS_KEPT) {
    answers.delete(answers.keys().next().value!)
  }
  return value
}

// The active worktree's host picks between same-id worktrees in findWorktreeById.
export const placeInputs = (state: AppState): readonly unknown[] => [
  state.activeWorktreeId,
  state.activeWorkspaceExecutionHostId,
  state.repos,
  state.projectGroups,
  selectFolderWorkspaces(state),
  selectWorktreesByRepo(state)
]
