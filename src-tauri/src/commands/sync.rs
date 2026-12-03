use crate::git;
use crate::state::{in_repo, AppState, Res};
use tauri::State;

#[tauri::command]
pub async fn submodules(state: State<'_, AppState>) -> Res<Vec<git::Submodule>> {
    in_repo(&state, git::submodules).await
}
