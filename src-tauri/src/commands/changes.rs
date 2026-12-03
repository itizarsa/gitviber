use crate::state::{
    acting, blocking, in_repo, indexed, indexed_once, read_repo, watch_network, with_index_lock,
    AppState, Res,
};
use crate::{git, handoff, lines, network, suggest};
use std::path::Path;
use tauri::ipc::Channel;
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

#[tauri::command]
pub async fn stage(state: State<'_, AppState>, paths: Vec<String>, allow_nested: bool) -> Res<()> {
    let nested = state.nested.clone();
    indexed(&state, move |r| {
        for (dir, list) in nested.group(r, &paths) {
            git::stage_with(&dir, &list, allow_nested)?;
        }
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn unstage(state: State<'_, AppState>, paths: Vec<String>) -> Res<()> {
    let nested = state.nested.clone();
    indexed(&state, move |r| {
        for (dir, list) in nested.group(r, &paths) {
            git::unstage(&dir, &list)?;
        }
        Ok(())
    })
    .await
}

/// Removes a stale index.lock that `path`, from git's error, names; see git::remove_index_lock.
/// Not while one of ours writes the index.
#[tauri::command]
pub async fn remove_index_lock(state: State<'_, AppState>, path: String) -> Res<()> {
    indexed_once(&state, move |r| git::remove_index_lock(r, &path)).await
}

#[tauri::command]
pub async fn discard(state: State<'_, AppState>, paths: Vec<String>) -> Res<()> {
    let index = state.index.clone();
    let nested = state.nested.clone();
    in_repo(&state, move |r| {
        for (dir, paths) in nested.group(r, &paths) {
            let list = paths.clone();
            let write = move |r: &Path| git::discard(r, &list).map(|_| vec![]);
            crate::backup::replace(&dir, "discarded", &paths, &index, write)?;
        }
        Ok(())
    })
    .await
}

/// Stages, unstages or discards some of a file's changed lines; a discard can be undone.
#[tauri::command]
pub async fn change_lines(state: State<'_, AppState>, mut request: lines::Request) -> Res<()> {
    // A nested repo's file: its lines change there, by its path in it.
    let root = crate::state::repo(&state)?;
    let (dir, path) = state.nested.one(&root, &request.path);
    if dir != root {
        let repos = state.nested.of(&root);
        request.old_path = request
            .old_path
            .map(|o| crate::nested::same_repo(&root, &repos, &dir, &o));
        request.path = path;
    }
    if request.action != "discard" {
        let lock = state.index.clone();
        return blocking(move || with_index_lock(&lock, &dir, |r| lines::run(r, &request))).await;
    }
    let index = state.index.clone();
    blocking(move || {
        let paths = [request.path.clone()];
        let write = move |r: &Path| lines::run(r, &request).map(|_| vec![]);
        crate::backup::replace(&dir, "discarded", &paths, &index, write).map(|_| ())
    })
    .await
}

#[tauri::command]
pub async fn commit(
    state: State<'_, AppState>,
    message: String,
    options: git::CommitOptions,
    op: String,
    progress: Channel<network::Progress>,
) -> Res<()> {
    let lock = state.index.clone();
    let net = watch_network(&state, op, progress);
    acting(&state, move |r| {
        with_index_lock(&lock, r, |r| git::commit(r, &message, &options, &net))
    })
    .await
}

/// Staged files GitHub would refuse, asked about before they're committed.
#[tauri::command]
pub async fn large_staged(state: State<'_, AppState>) -> Res<Vec<git::LargeFile>> {
    in_repo(&state, git::large_staged).await
}

#[tauri::command]
pub async fn commit_template(state: State<'_, AppState>) -> Res<Option<String>> {
    in_repo(&state, move |r| Ok(git::commit_template(r))).await
}

#[tauri::command]
pub async fn recent_authors(state: State<'_, AppState>) -> Res<Vec<String>> {
    in_repo(&state, git::recent_authors).await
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

/// A guided review handed to Claude Code in a terminal: the line to type at the shell's prompt.
#[tauri::command]
pub async fn handoff_command(
    command: String,
    model: Option<String>,
    effort: Option<String>,
    name: String,
    text: String,
    send: bool,
) -> Res<String> {
    blocking(move || {
        handoff::command(&handoff::Handoff {
            command: &command,
            model: model.as_deref(),
            effort: effort.as_deref(),
            name: &name,
            text: &text,
            send,
        })
    })
    .await
}

#[tauri::command]
pub fn suggest_cancel(state: State<'_, AppState>, kind: suggest::Kind) {
    state.suggest.cancel(kind)
}

#[tauri::command]
pub async fn resolve_side(state: State<'_, AppState>, path: String, side: git::Side) -> Res<()> {
    let nested = state.nested.clone();
    indexed(&state, move |r| {
        let (dir, path) = nested.one(r, &path);
        git::resolve_side(&dir, &path, side)
    })
    .await
}

/// A conflicted file's sides: merged again in diff3 style for each conflict's base, and how
/// each ends.
#[tauri::command]
pub async fn conflict_base(
    state: State<'_, AppState>,
    path: String,
) -> Res<Option<git::ConflictSides>> {
    let nested = state.nested.clone();
    read_repo(&state, move |r| {
        let (dir, path) = nested.one(r, &path);
        git::conflict_sides(&dir, &path)
    })
    .await
}
