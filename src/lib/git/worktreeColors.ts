import { loadWorktreeColors, saveWorktreeColor } from "../repo/session";
import { createStore } from "../store";
import type { HueChoice } from "./worktrees";

// The colors picked for worktrees, kept with the rest of a worktree's state (repo/session).
const picked = createStore<Record<string, HueChoice>>(loadWorktreeColors());

/** The colors picked, by worktree path, for worktreeHues. */
export const useWorktreeColors = picked.use;

export function setWorktreeColor(path: string, choice: HueChoice) {
  saveWorktreeColor(path, choice);
  picked.set(loadWorktreeColors());
}
