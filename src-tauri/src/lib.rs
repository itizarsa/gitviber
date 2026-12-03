// macOS only: the code calls AppKit and libproc directly.
#[cfg(not(target_os = "macos"))]
compile_error!("GitViber builds for macOS only.");

mod clipboard;
mod commands;
mod definitions;
#[cfg(debug_assertions)]
mod dev_bridge;
#[cfg(debug_assertions)]
pub mod dev_bundle;
mod diff;
mod display;
mod errors;
mod folders;
mod fs;
mod git;
mod grep;
mod launch;
mod lfs;
mod menu;
mod navigation;
mod objc;
mod open_in;
mod opened;
mod process;
mod quit;
mod relaunch;
#[cfg(test)]
mod scenario_tests;
mod scratch;
mod settings_window;
mod shell;
mod state;
mod suggest;
mod titlebar;
mod translucency;
mod watch;
mod window_state;

use state::AppState;
use tauri::{Emitter, Manager};

/// The page shows its window once its theme is applied (main.tsx, settings.tsx); if it never gets that far, a
/// visible window beats one that seems not to open. Called once the window is built, hidden.
fn show_eventually(window: tauri::WebviewWindow) {
    window_state::restored(&window);
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(3));
        if !window.is_visible().unwrap_or(true) {
            show(&window);
        }
    });
}

/// Shows a window its page kept hidden until the theme applied.
fn show(window: &tauri::WebviewWindow) {
    let _ = window.show();
    translucency::shown(window);
    window_state::shown(window);
}

pub fn run() {
    shell::resolve_in_background();
    let context = tauri::generate_context!();
    // Release builds load the bundled app; only debug builds are served from the dev server.
    let dev_url = if cfg!(debug_assertions) {
        context.config().build.dev_url.clone()
    } else {
        None
    };
    tauri::Builder::default()
        .plugin(navigation::guard(dev_url))
        .plugin(tauri_plugin_dialog::init())
        .plugin(window_state::plugin())
        .menu(menu::build)
        .on_menu_event(|app, event| {
            if event.id() == menu::QUIT {
                return quit::request(app);
            }
            let _ = app.emit_to(
                settings_window::menu_target(app),
                "menu",
                event.id().as_ref(),
            );
        })
        // Closing the main window ends the app: the page saves first, as on ⌘Q.
        .on_window_event(|window, event| {
            if window.label() == settings_window::LABEL {
                settings_window::on_event(window, event);
            }
            if let tauri::WindowEvent::Destroyed = event {
                translucency::forget(window.label());
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && !quit::quitting() {
                    api.prevent_close();
                    quit::request(tauri::Manager::app_handle(window));
                }
            }
        })
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Started {
                // What the workspace started goes with its page; the settings window starts none.
                if webview.label() == "main" {
                    quit::reset();
                }
                if let Some(window) = webview.get_webview_window(webview.label()) {
                    translucency::reset(&window);
                }
            }
        })
        .manage(AppState::default())
        .manage(opened::Opened::default())
        .setup(|app| {
            // `gitviber <path>` on Linux runs the binary with the path; macOS delivers it as an
            // open-documents event instead (below).
            let args: Vec<std::ffi::OsString> = std::env::args_os().collect();
            if let Ok(cwd) = std::env::current_dir() {
                opened::push(app.handle(), opened::from_args(&args, &cwd));
            }
            if let Ok(dir) = app.path().app_log_dir() {
                errors::init(dir);
            }
            menu::keep_typed_key_equivalents();
            translucency::watch_reduce_transparency(app.handle());
            relaunch::watch(app.handle().clone());
            #[cfg(debug_assertions)]
            dev_bridge::start(app.handle().clone());
            if let Some(webview) = app.get_webview_window("main") {
                display::unlock_high_refresh_rate(&webview);
                titlebar::setup(&webview);
                show_eventually(webview);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::log_error,
            commands::app::show_logs,
            commands::app::open_url,
            commands::app::about,
            commands::app::set_menu,
            commands::app::settings_window,
            commands::app::settings_window_menu,
            commands::app::copy_files,
            commands::app::quit,
            commands::app::quit_answer,
            commands::app::show_window,
            commands::app::open_dropped,
            commands::app::take_opened,
            commands::app::set_translucent,
            commands::app::reduce_transparency,
            commands::repo::open_repo,
            commands::repo::git_info,
            commands::repo::project_info,
            commands::repo::folder_branch,
            commands::repo::reveal_project,
            commands::repo::trust_folder,
            commands::repo::folders,
            commands::repo::repo_checkouts,
            commands::changes::status,
            commands::changes::branch_review,
            commands::changes::suggest_guide,
            commands::changes::suggest_cancel,
            commands::history::compare_worktree,
            commands::history::log,
            commands::history::log_compare,
            commands::history::compare_counts,
            commands::history::find_commit,
            commands::history::known_commits,
            commands::history::commit_files,
            commands::history::range_files,
            commands::history::compare_files,
            commands::history::compare,
            commands::history::log_between,
            commands::history::blame,
            commands::history::commit_details,
            commands::files::diff_pair,
            commands::files::media,
            commands::files::media_file,
            commands::files::list_dir,
            commands::files::list_files,
            commands::files::quick_open_files,
            commands::files::list_ignored,
            commands::files::path_kinds,
            commands::files::file_mtimes,
            commands::files::search_files,
            commands::files::definitions,
            commands::files::references,
            commands::files::cancel_search,
            commands::files::read_file,
            commands::files::tree_paths,
            commands::files::text_at,
            commands::files::write_file,
            commands::files::create_file,
            commands::files::create_dir,
            commands::files::rename_path,
            commands::files::trash_path,
            commands::files::reveal_path,
            commands::files::open_in_apps,
            commands::files::open_in_icon,
            commands::files::open_in,
            commands::files::open_in_custom,
            commands::stash::stashes,
            commands::stash::stash_files,
            commands::sync::submodules,
            commands::branches::branches,
            commands::branches::switch_branch,
            commands::branches::tags,
            commands::worktrees::worktrees,
            commands::worktrees::worktree_state,
        ])
        .build(context)
        .expect("error while building GitViber")
        .run(|app, event| match event {
            // A folder dropped on the Dock icon, opened with Finder's Open With or `open -a`.
            tauri::RunEvent::Opened { urls } => opened::push(
                app,
                urls.iter().filter_map(|u| u.to_file_path().ok()).collect(),
            ),
            // Quitting for a newer version installed over this one: it opens once this is gone.
            tauri::RunEvent::Exit => relaunch::on_exit(),
            _ => {}
        });
}
