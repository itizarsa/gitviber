use crate::git;
use crate::state::{acting, in_repo, read_repo, AppState, Res};
use tauri::State;

#[tauri::command]
pub async fn branches(state: State<'_, AppState>) -> Res<Vec<git::Branch>> {
    read_repo(&state, git::branches).await
}

#[tauri::command]
pub async fn switch_branch(state: State<'_, AppState>, name: String, create: bool) -> Res<()> {
    acting(&state, move |r| git::switch_branch(r, &name, create)).await
}

#[tauri::command]
pub async fn tags(state: State<'_, AppState>) -> Res<Vec<String>> {
    in_repo(&state, git::tags).await
}
