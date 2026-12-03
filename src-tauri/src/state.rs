//! What every command shares: the open repo, the locks around it, and the blocking pool.

use crate::{git, suggest};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::State;

#[derive(Default)]
pub(crate) struct AppState {
    pub(crate) repo: Mutex<Option<PathBuf>>,
    pub(crate) watcher: Mutex<Option<notify::RecommendedWatcher>>,
    /// `git --version`, checked once; the page asks again after the user installs git.
    pub(crate) git: Mutex<Option<git::GitInfo>>,
    pub(crate) suggest: suggest::Suggester,
    /// The open repo's nested repos, found again now and then (crate::nested).
    pub(crate) nested: Arc<crate::nested::Repos>,
}

pub(crate) type Res<T> = Result<T, String>;

pub(crate) fn repo(state: &State<AppState>) -> Res<PathBuf> {
    state
        .repo
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
        .ok_or_else(|| "No repository is open.".to_string())
}

/// Git and disk work runs off the async runtime so a slow command never stalls the UI.
pub(crate) async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Res<T> + Send + 'static,
) -> Res<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

/// `f` with the open repo, on the blocking pool.
pub(crate) async fn in_repo<T: Send + 'static>(
    state: &State<'_, AppState>,
    f: impl FnOnce(&Path) -> Res<T> + Send + 'static,
) -> Res<T> {
    let r = repo(state)?;
    blocking(move || f(&r)).await
}

/// `in_repo` for the reads a refresh does: each git call in `f` times out (git::reading).
pub(crate) async fn read_repo<T: Send + 'static>(
    state: &State<'_, AppState>,
    f: impl FnOnce(&Path) -> Res<T> + Send + 'static,
) -> Res<T> {
    in_repo(state, move |r| git::reading(|| f(r))).await
}

/// `f` with the open repo on the blocking pool, for commands that move HEAD (switch_branch):
/// git takes its own locks.
pub(crate) async fn acting<T: Send + 'static>(
    state: &State<'_, AppState>,
    f: impl FnOnce(&Path) -> Res<T> + Send + 'static,
) -> Res<T> {
    let r = repo(state)?;
    blocking(move || f(&r)).await
}
