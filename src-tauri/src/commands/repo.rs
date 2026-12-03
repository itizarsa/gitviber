use crate::state::{blocking, AppState, Res};
use crate::{folders, fs, git, shell, watch};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedRepo {
    root: String,
    /// The main worktree; the projects list is keyed by it, so agent worktrees don't pile up there.
    main: String,
}

#[tauri::command]
pub async fn open_repo(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Res<OpenedRepo> {
    let (root, main) = blocking(move || {
        let path = PathBuf::from(path);
        let root = git::toplevel(&path)?;
        let main = git::main_worktree(Path::new(&root)).unwrap_or_else(|| root.clone());
        Ok((root, main))
    })
    .await?;
    let root_path = PathBuf::from(&root);
    // A new watcher even for the open repo: one deleted and made again at its path left the old
    // one watching nothing (inotify).
    let watcher = watch::start(app, root_path.clone())?;
    *state.watcher.lock().unwrap_or_else(|e| e.into_inner()) = Some(watcher);
    *state.repo.lock().unwrap_or_else(|e| e.into_inner()) = Some(root_path);
    Ok(OpenedRepo { root, main })
}

#[tauri::command]
pub async fn git_info(app: AppHandle, recheck: bool) -> Res<git::GitInfo> {
    blocking(move || {
        let state = app.state::<AppState>();
        if let Some(info) = state
            .git
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
            .filter(|_| !recheck)
        {
            return Ok(info);
        }
        // A git only the login shell's PATH has (MacPorts, nix, one just installed there)
        // shows up once that's read: at launch by waiting for it, on "Check again" by
        // asking the shell afresh.
        if recheck {
            shell::reprobe();
        }
        let before = shell::generation();
        let mut info = git::check_install();
        if !recheck && matches!(info.state, "missing" | "tools") {
            shell::wait_for_first_answer();
            if shell::generation() != before {
                info = git::check_install();
            }
        }
        *state.git.lock().unwrap_or_else(|e| e.into_inner()) = Some(info.clone());
        Ok(info)
    })
    .await
}

#[derive(serde::Serialize)]
pub struct ProjectInfo {
    /// False once the folder was moved or deleted.
    exists: bool,
}

/// For the projects list: which saved folders are still there.
#[tauri::command]
pub async fn project_info(paths: Vec<String>) -> Res<Vec<ProjectInfo>> {
    blocking(move || {
        Ok(paths
            .iter()
            .map(|p| ProjectInfo {
                exists: Path::new(p).is_dir(),
            })
            .collect())
    })
    .await
}

/// The branch of a folder outside the open repo, for a terminal tab there.
#[tauri::command]
pub async fn folder_branch(path: String) -> Res<Option<String>> {
    blocking(move || Ok(git::current_branch(Path::new(&path)))).await
}

/// Reveals a saved project, open or not. reveal_path is confined to the open repo; this only
/// takes the top folder of a git worktree, so the page can't point Finder anywhere else.
#[tauri::command]
pub async fn reveal_project(path: String) -> Res<()> {
    blocking(move || {
        let top = git::toplevel(Path::new(&path))?;
        if Path::new(&top) != Path::new(&path) {
            return Err(format!("not a project folder: {path}"));
        }
        fs::reveal(Path::new(&top), "")
    })
    .await
}

/// After the user said to trust a repository git refused for its owner; see git::trust_folder.
#[tauri::command]
pub async fn trust_folder(path: String) -> Res<()> {
    blocking(move || git::trust_folder(Path::new(&path))).await
}

/// The sidebar's folders: each added folder and the repos in it.
#[tauri::command]
pub async fn folders(paths: Vec<String>) -> Res<Vec<folders::Folder>> {
    blocking(move || {
        Ok(std::thread::scope(|s| {
            let jobs: Vec<_> = paths
                .iter()
                .map(|p| s.spawn(move || git::reading(|| folders::folder(Path::new(p)))))
                .collect();
            jobs.into_iter().filter_map(|j| j.join().ok()).collect()
        }))
    })
    .await
}

/// Each repo's checkouts with their change counts, for the sidebar's rows and the top bar's
/// checkout menu; None for a path git can't read (moved, not a repo any more).
#[tauri::command]
pub async fn repo_checkouts(paths: Vec<String>) -> Res<Vec<Option<folders::RepoCheckouts>>> {
    blocking(move || {
        Ok(std::thread::scope(|s| {
            let jobs: Vec<_> = paths
                .iter()
                .map(|p| s.spawn(move || git::reading(|| folders::checkouts(Path::new(p)).ok())))
                .collect();
            jobs.into_iter().map(|j| j.join().ok().flatten()).collect()
        }))
    })
    .await
}
