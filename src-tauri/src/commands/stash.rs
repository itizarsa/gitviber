use crate::git;
use crate::state::{in_repo, AppState, Res};
use tauri::State;

#[tauri::command]
pub async fn stashes(state: State<'_, AppState>) -> Res<Vec<git::Stash>> {
    in_repo(&state, git::stashes).await
}

#[tauri::command]
pub async fn stash_files(state: State<'_, AppState>, sha: String) -> Res<git::StashFiles> {
    in_repo(&state, move |r| git::stash_files(r, &sha)).await
}
