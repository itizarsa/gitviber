use crate::git;
use crate::state::{in_repo, read_repo, AppState, Res};
use tauri::State;

#[tauri::command]
pub async fn worktrees(state: State<'_, AppState>) -> Res<Vec<git::Worktree>> {
    read_repo(&state, move |r| git::worktrees(r).map(git::with_live_locks)).await
}

#[tauri::command]
pub async fn worktree_state(
    state: State<'_, AppState>,
    path: String,
    upstream: bool,
) -> Res<git::WorktreeState> {
    in_repo(&state, move |r| git::worktree_state(r, &path, upstream)).await
}
