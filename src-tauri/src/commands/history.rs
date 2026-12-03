use crate::state::{in_repo, read_repo, AppState, Res};
use crate::{fs, git};
use std::path::Path;
use tauri::State;

#[tauri::command]
pub async fn log(
    state: State<'_, AppState>,
    rev: Option<String>,
    skip: u32,
    limit: u32,
    filter: Option<git::LogFilter>,
    all: Option<git::GraphRefs>,
) -> Res<Vec<git::Commit>> {
    let filter = filter.unwrap_or_default();
    // Searching every diff for code, or one path's history (followed through renames), can
    // rightly take minutes on a long history.
    let slow = filter.code.as_deref().is_some_and(|c| !c.is_empty()) || !filter.paths.is_empty();
    let read = move |r: &Path| {
        // Only pathspecs, but the rule holds: no path from the frontend reaches outside the repo.
        for p in &filter.paths {
            fs::resolve(r, p)?;
        }
        match (all, rev) {
            (Some(_), Some(_)) => Err("all branches, or one: not both".into()),
            (Some(refs), None) => git::log_all(r, &refs, skip, limit, &filter),
            (None, rev) => git::log_filtered(r, rev.as_deref(), skip, limit, &filter),
        }
    };
    if slow {
        in_repo(&state, read).await
    } else {
        read_repo(&state, read).await
    }
}

#[tauri::command]
pub async fn log_compare(
    state: State<'_, AppState>,
    with: String,
    incoming: bool,
    skip: u32,
    limit: u32,
) -> Res<Vec<git::Commit>> {
    in_repo(&state, move |r| {
        git::log_compare(r, &with, incoming, skip, limit)
    })
    .await
}

#[tauri::command]
pub async fn compare_counts(state: State<'_, AppState>, with: String) -> Res<(u32, u32)> {
    in_repo(&state, move |r| git::compare_counts(r, &with)).await
}

/// The working tree against commit `sha` itself, no merge base: History's Compare with Working Tree.
#[tauri::command]
pub async fn compare_worktree(state: State<'_, AppState>, sha: String) -> Res<git::BranchReview> {
    in_repo(&state, move |r| git::worktree_review(r, &sha)).await
}

#[tauri::command]
pub async fn compare_files(state: State<'_, AppState>, with: String) -> Res<git::CompareFiles> {
    in_repo(&state, move |r| git::compare_files(r, &with)).await
}

/// Two points of history compared (Compare screen): `merge_base` for what a pull request shows.
#[tauri::command]
pub async fn compare(
    state: State<'_, AppState>,
    base: String,
    head: String,
    merge_base: bool,
) -> Res<git::Comparison> {
    read_repo(&state, move |r| git::compare(r, &base, &head, merge_base)).await
}

/// The commits `head` has that `base` doesn't, newest first (both commit ids).
#[tauri::command]
pub async fn log_between(
    state: State<'_, AppState>,
    base: String,
    head: String,
    skip: u32,
    limit: u32,
) -> Res<Vec<git::Commit>> {
    read_repo(&state, move |r| {
        git::log_between(r, &base, &head, skip, limit)
    })
    .await
}

#[tauri::command]
pub async fn find_commit(state: State<'_, AppState>, sha: String) -> Res<Option<git::Commit>> {
    in_repo(&state, move |r| git::find_commit(r, &sha)).await
}

#[tauri::command]
pub async fn known_commits(
    state: State<'_, AppState>,
    shas: Vec<String>,
) -> Res<Vec<Option<String>>> {
    read_repo(&state, move |r| git::known_commits(r, &shas)).await
}

#[tauri::command]
pub async fn commit_files(state: State<'_, AppState>, sha: String) -> Res<Vec<git::FileChange>> {
    in_repo(&state, move |r| git::commit_files(r, &sha)).await
}

/// What a run of a PR's commits changed together: from the first one's parent to the last.
#[tauri::command]
pub async fn range_files(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> Res<Vec<git::FileChange>> {
    in_repo(&state, move |r| git::range_files(r, &from, &to)).await
}

#[tauri::command]
pub async fn blame(state: State<'_, AppState>, path: String) -> Res<git::Blame> {
    in_repo(&state, move |r| {
        fs::resolve(r, &path)?;
        git::blame(r, &path)
    })
    .await
}

#[tauri::command]
pub async fn commit_details(state: State<'_, AppState>, sha: String) -> Res<git::CommitDetails> {
    in_repo(&state, move |r| git::commit_details(r, &sha)).await
}
