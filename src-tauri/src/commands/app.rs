use crate::state::{blocking, AppState, Res};
use crate::{clipboard, errors, git, launch, menu, process, translucency};
use tauri::{AppHandle, Manager, State};

/// Sync, so it runs on the main thread, where AppKit's pasteboard belongs.
#[tauri::command]
pub fn copy_files(paths: Vec<String>) -> Res<()> {
    clipboard::copy_files(paths)
}

/// The window clear with `blur` behind it, or solid: Window opacity and Background blur
/// (translucency.rs). Sync, so it runs on the main thread, where AppKit's windows belong.
#[tauri::command]
pub fn set_translucent(window: tauri::WebviewWindow, on: bool, blur: u32) -> Res<()> {
    translucency::set(&window, on, blur)
}

#[tauri::command]
pub fn reduce_transparency() -> bool {
    translucency::reduce_transparency()
}

/// Paths opened from outside the window since the page last asked (opened.rs). Off the main
/// thread: resolving a path on a stalled network volume can hang.
#[tauri::command]
pub async fn take_opened(app: AppHandle) -> Res<crate::opened::Taken> {
    blocking(move || Ok(crate::opened::take(&app))).await
}

/// The page saved what it keeps on the way out (quit.rs).
#[tauri::command]
pub fn quit(app: AppHandle) {
    app.exit(0);
}

/// Files and folders dropped on the window: opened as `gitviber <path>` opens them.
#[tauri::command]
pub fn open_dropped(app: AppHandle, paths: Vec<String>) {
    crate::opened::push(&app, paths.into_iter().map(Into::into).collect());
}

/// The page applied its theme: its window shows (lib.rs).
#[tauri::command]
pub fn show_window(window: tauri::WebviewWindow) {
    crate::show(&window);
}

/// Whether the page lets a ⌘Q go, asks about it, or keeps the app (quit.rs).
#[tauri::command]
pub fn quit_answer(app: AppHandle, answer: crate::quit::Answer) {
    crate::quit::answer(&app, answer);
}

/// What a bug report asks for: app version and commit, OS, git, gh and the web view. Nothing
/// about the user or their repos.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct About {
    version: String,
    commit: String,
    os: String,
    arch: String,
    git: Option<String>,
    /// `gh --version`'s version, None when the GitHub CLI isn't installed.
    gh: Option<String>,
    /// "WebKit 20621.1.15" on macOS, "WebKitGTK 2.46.3" on Linux.
    webview: Option<String>,
}

#[tauri::command]
pub async fn about(app: AppHandle) -> Res<About> {
    let version = app.package_info().version.to_string();
    blocking(move || {
        let state = app.state::<AppState>();
        let checked = state.git.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let text = |program: &str, args: &[&str]| {
            let mut cmd = std::process::Command::new(program);
            cmd.args(args)
                .env("PATH", process::search_path())
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::piped())
                .stderr(std::process::Stdio::null());
            process::spawn(&mut cmd)
                .and_then(|c| c.wait_with_output())
                .ok()
                .filter(|o| o.status.success())
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        };
        let os = match std::env::consts::OS {
            "macos" => format!(
                "macOS {}",
                text("sw_vers", &["-productVersion"]).unwrap_or_default()
            ),
            // "Ubuntu 24.04.1 LTS", "Fedora Linux 40 (Workstation Edition)"
            "linux" => std::fs::read_to_string("/etc/os-release")
                .ok()
                .and_then(|f| {
                    let name = f.lines().find_map(|l| l.strip_prefix("PRETTY_NAME="))?;
                    Some(name.trim_matches('"').to_string())
                })
                .unwrap_or_else(|| "Linux".into()),
            other => other.to_string(),
        };
        let engine = match std::env::consts::OS {
            "macos" => "WebKit",
            "linux" => "WebKitGTK",
            _ => "WebView",
        };
        Ok(About {
            version,
            commit: env!("GITVIBER_COMMIT").to_string(),
            os: os.trim().to_string(),
            arch: std::env::consts::ARCH.to_string(),
            // git_info checks it at launch; asked again only if that found none.
            git: checked
                .and_then(|g| g.version)
                .or_else(|| git::check_install().version),
            // "gh version 2.62.0 (2024-11-14)\nhttps://github.com/cli/cli/releases/…"
            gh: text("gh", &["--version"]).and_then(|v| {
                let first = v.lines().next()?;
                Some(first.trim_start_matches("gh version ").to_string())
            }),
            webview: tauri::webview_version()
                .ok()
                .map(|v| format!("{engine} {v}")),
        })
    })
    .await
}

#[tauri::command]
pub fn open_url(url: String) -> Res<()> {
    launch::open_url(&url)
}

/// Help → Show Logs: the error log selected in the file manager, or its folder before the first
/// error has created it.
#[tauri::command]
pub async fn show_logs() -> Res<()> {
    let file = errors::file().ok_or("The log folder could not be found.")?;
    let path = if file.exists() {
        file
    } else {
        file.parent().unwrap_or(file)
    };
    let path = path.to_path_buf();
    blocking(move || launch::reveal(path)).await
}

/// The page's errors (src/lib/app/errorLog.ts), into the app's error log. Async, so the file
/// write for every error toast stays off the main thread.
#[tauri::command]
pub async fn log_error(source: String, message: String) {
    errors::write(&source, &message);
}

/// Settings in a window of its own (settings_window.rs). Async: a window built in a sync command
/// deadlocks on Windows.
#[tauri::command]
pub async fn settings_window(app: AppHandle, section: Option<String>, open: bool) -> Res<bool> {
    crate::settings_window::show(&app, section.as_deref(), open)
}

/// A menu item the settings window passes on (settings_window.rs).
#[tauri::command]
pub fn settings_window_menu(app: AppHandle, id: String, raise: bool) {
    crate::settings_window::run_in_main(&app, &id, raise);
}

#[tauri::command]
pub fn set_menu(
    app: AppHandle,
    handles: State<'_, menu::Handles>,
    items: std::collections::HashMap<String, menu::ItemState>,
    recent: Option<Vec<menu::Recent>>,
) -> Res<()> {
    menu::update(&app, &handles, items, recent).map_err(|e| e.to_string())
}
