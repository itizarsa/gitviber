use crate::state::{blocking, in_repo, AppState, Res};
use crate::{clipboard, definitions, fs, git, grep, open_in};
use std::path::PathBuf;
use tauri::State;

/// The repo a diff of `path` reads and its paths there: a nested repo's file's own for the
/// working tree and index kinds (crate::nested), this repo for history.
fn diff_repo(
    state: &State<'_, AppState>,
    kind: &str,
    path: String,
    old_path: Option<String>,
) -> Res<(PathBuf, String, Option<String>)> {
    let root = crate::state::repo(state)?;
    if !crate::nested::routes(kind) {
        return Ok((root, path, old_path));
    }
    let (dir, inner) = state.nested.one(&root, &path);
    if dir == root {
        return Ok((root, path, old_path));
    }
    let repos = state.nested.of(&root);
    let old = old_path.map(|o| crate::nested::same_repo(&root, &repos, &dir, &o));
    Ok((dir, inner, old))
}

#[tauri::command]
pub async fn diff_pair(
    state: State<'_, AppState>,
    kind: String,
    path: String,
    old_path: Option<String>,
    sha: Option<String>,
    base: Option<String>,
    whitespace: Option<String>,
) -> Res<git::DiffPair> {
    let (dir, path, old_path) = diff_repo(&state, &kind, path, old_path)?;
    blocking(move || {
        let r = dir.as_path();
        git::diff_pair(
            r,
            &kind,
            &path,
            old_path.as_deref(),
            sha.as_deref(),
            base.as_deref(),
            whitespace.as_deref(),
            // The file view reads what a link points to, as editors do.
            |p| match kind.as_str() {
                "worktree" => fs::read_file(r, p),
                _ => fs::read_diff_side(r, p),
            },
        )
    })
    .await
}

/// Raw bytes, not JSON: a video as a number array would be several times its size.
#[tauri::command]
pub async fn media(
    state: State<'_, AppState>,
    kind: String,
    path: String,
    old_path: Option<String>,
    sha: Option<String>,
    base: Option<String>,
    original: bool,
) -> Res<tauri::ipc::Response> {
    let (dir, path, old_path) = diff_repo(&state, &kind, path, old_path)?;
    let bytes = blocking(move || {
        let r = dir.as_path();
        git::media(
            r,
            &kind,
            &path,
            old_path.as_deref(),
            sha.as_deref(),
            base.as_deref(),
            original,
            |p| fs::read_media(r, p),
        )
    })
    .await?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// One side of a diff as a file to copy: the working tree's own, or a stored version saved under its name.
#[tauri::command]
pub async fn media_file(
    state: State<'_, AppState>,
    kind: String,
    path: String,
    old_path: Option<String>,
    sha: Option<String>,
    base: Option<String>,
    original: bool,
) -> Res<String> {
    let (dir, path, old_path) = diff_repo(&state, &kind, path, old_path)?;
    blocking(move || {
        let r = dir.as_path();
        let side = if original {
            old_path.as_deref().unwrap_or(&path)
        } else {
            &path
        };
        if git::side_on_disk(&kind, sha.as_deref(), base.as_deref(), original)? {
            return Ok(fs::resolve(r, side)?.to_string_lossy().into_owned());
        }
        let name = std::path::Path::new(side)
            .file_name()
            .map_or("file".into(), |n| n.to_string_lossy().into_owned());
        let bytes = git::media(
            r,
            &kind,
            &path,
            old_path.as_deref(),
            sha.as_deref(),
            base.as_deref(),
            original,
            |p| fs::read_media(r, p),
        )?;
        clipboard::save_named(&name, &bytes)
    })
    .await
}

#[tauri::command]
pub async fn list_dir(state: State<'_, AppState>, path: String) -> Res<Vec<fs::Entry>> {
    in_repo(&state, move |r| fs::list_dir(r, &path)).await
}

#[tauri::command]
pub async fn list_files(state: State<'_, AppState>) -> Res<Vec<String>> {
    in_repo(&state, fs::list_files).await
}

/// What quick open searches: this repo's files and its nested repositories'.
#[tauri::command]
pub async fn quick_open_files(state: State<'_, AppState>) -> Res<fs::QuickOpenFiles> {
    in_repo(&state, fs::quick_open_files).await
}

#[tauri::command]
pub async fn list_ignored(state: State<'_, AppState>) -> Res<Vec<fs::Entry>> {
    in_repo(&state, fs::list_ignored).await
}

/// Whether each path (repo-relative) is a file, a folder, or neither: for terminal links.
#[tauri::command]
pub async fn path_kinds(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Res<Vec<Option<fs::Kind>>> {
    in_repo(&state, move |r| Ok(fs::kinds(r, &paths))).await
}

/// When each path (repo-relative) was last modified, in ms since 1970; None: not on disk.
/// Changes sorts by it, read once per refresh.
#[tauri::command]
pub async fn file_mtimes(state: State<'_, AppState>, paths: Vec<String>) -> Res<Vec<Option<f64>>> {
    in_repo(&state, move |r| {
        Ok(paths
            .iter()
            .map(|p| {
                let (_, at) = fs::stamp(r, p)?;
                let since = at.duration_since(std::time::UNIX_EPOCH).ok()?;
                Some(since.as_millis() as f64)
            })
            .collect())
    })
    .await
}

/// Search in files; a newer search stops this one, which then fails with grep::CANCELLED.
#[tauri::command]
pub async fn search_files(state: State<'_, AppState>, query: grep::Query) -> Res<grep::Found> {
    in_repo(&state, move |r| grep::search(r, &query)).await
}

/// Stops the running search: its query was cleared, or the view went.
#[tauri::command]
pub fn cancel_search() {
    grep::cancel();
}

/// Go to Definition in the code view; a newer lookup stops this one (definitions::CANCELLED).
#[tauri::command]
pub async fn definitions(
    state: State<'_, AppState>,
    request: definitions::Request,
) -> Res<Vec<definitions::Location>> {
    in_repo(&state, move |r| definitions::find(r, &request)).await
}

/// Go to References in the code view; a newer lookup stops this one (definitions::CANCELLED).
#[tauri::command]
pub async fn references(
    state: State<'_, AppState>,
    request: definitions::Request,
) -> Res<Vec<definitions::Location>> {
    in_repo(&state, move |r| definitions::references(r, &request)).await
}

#[tauri::command]
pub async fn read_file(state: State<'_, AppState>, path: String) -> Res<git::FileText> {
    in_repo(&state, move |r| Ok(fs::read_file(r, &path))).await
}

#[tauri::command]
pub async fn tree_paths(state: State<'_, AppState>, rev: String) -> Res<Vec<String>> {
    in_repo(&state, move |r| git::tree_paths(r, &rev)).await
}

#[tauri::command]
pub async fn text_at(state: State<'_, AppState>, rev: String, path: String) -> Res<git::FileText> {
    in_repo(&state, move |r| git::text_at(r, &rev, &path)).await
}

#[tauri::command]
pub async fn write_file(state: State<'_, AppState>, path: String, content: String) -> Res<()> {
    in_repo(&state, move |r| fs::write_file(r, &path, &content)).await
}

#[tauri::command]
pub async fn create_file(state: State<'_, AppState>, path: String) -> Res<()> {
    in_repo(&state, move |r| fs::create_file(r, &path)).await
}

#[tauri::command]
pub async fn create_dir(state: State<'_, AppState>, path: String) -> Res<()> {
    in_repo(&state, move |r| fs::create_dir(r, &path)).await
}

#[tauri::command]
pub async fn rename_path(state: State<'_, AppState>, from: String, to: String) -> Res<()> {
    in_repo(&state, move |r| fs::rename_entry(r, &from, &to)).await
}

#[tauri::command]
pub async fn trash_path(state: State<'_, AppState>, path: String) -> Res<()> {
    in_repo(&state, move |r| fs::trash(r, &path)).await
}

#[tauri::command]
pub async fn reveal_path(state: State<'_, AppState>, path: String) -> Res<()> {
    in_repo(&state, move |r| fs::reveal(r, &path)).await
}

/// The apps "Open in…" can use, as installed right now.
#[tauri::command]
pub async fn open_in_apps() -> Res<Vec<open_in::Installed>> {
    blocking(|| Ok(open_in::installed())).await
}

/// An app's icon as a small PNG; empty off macOS. Raw bytes, as `media`.
#[tauri::command]
pub async fn open_in_icon(app: String) -> Res<tauri::ipc::Response> {
    blocking(move || Ok(open_in::icon(&app).unwrap_or_default()))
        .await
        .map(tauri::ipc::Response::new)
}

/// `path` in the open worktree ("" for all of it) in a known app; editors go to `line`.
/// `project`: the worktree as a project, with the file in it (open_in::open).
#[tauri::command]
pub async fn open_in(
    state: State<'_, AppState>,
    app: String,
    path: String,
    line: Option<u32>,
    project: bool,
) -> Res<()> {
    in_repo(&state, move |r| {
        open_in::open(r, &path, line, &app, project)
    })
    .await
}

/// The same with the user's own command template.
#[tauri::command]
pub async fn open_in_custom(
    state: State<'_, AppState>,
    command: String,
    path: String,
    line: Option<u32>,
    project: bool,
) -> Res<()> {
    in_repo(&state, move |r| {
        open_in::open_custom(r, &path, line, &command, project)
    })
    .await
}
