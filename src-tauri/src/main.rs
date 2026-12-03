fn main() {
    // `tauri dev`: on as an app bundle, which macOS gives notifications (dev_bundle.rs).
    #[cfg(debug_assertions)]
    gitviber_lib::dev_bundle::relaunch();
    gitviber_lib::run()
}
