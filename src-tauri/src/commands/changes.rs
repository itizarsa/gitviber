use crate::state::{in_repo, read_repo, AppState, Res};
use crate::{git, suggest};
use tauri::State;

#[tauri::command]
pub async fn status(state: State<'_, AppState>) -> Res<git::RepoStatus> {
    let nested = state.nested.clone();
    read_repo(&state, move |r| crate::nested::status(r, &nested.of(r))).await
}

#[tauri::command]
pub async fn branch_review(state: State<'_, AppState>, base: String) -> Res<git::BranchReview> {
    in_repo(&state, move |r| git::branch_review(r, &base)).await
}

/// The same, for a guided review of a commit, a pull request or the branch since it left its
/// base, or for its risks (`kind`): the two run side by side, on the same range.
#[tauri::command]
pub async fn suggest_guide(
    state: State<'_, AppState>,
    command: String,
    prompt: String,
    target: suggest::Target,
    agent: suggest::Agent,
    kind: suggest::Kind,
) -> Res<suggest::Guided> {
    if !matches!(kind, suggest::Kind::Guide | suggest::Kind::Risks) {
        return Err("not a guided review's run".into());
    }
    let cancel = state.suggest.start(kind);
    let flag = cancel.clone();
    let out = in_repo(&state, move |r| {
        suggest::run_guide(r, &command, &prompt, &target, &agent, &flag)
    })
    .await;
    state.suggest.finish(kind, &cancel);
    out
}

#[tauri::command]
pub fn suggest_cancel(state: State<'_, AppState>, kind: suggest::Kind) {
    state.suggest.cancel(kind)
}
