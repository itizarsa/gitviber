import { api } from "../api";
import { listenHere } from "./settingsWindow";

// ⌘Q (quit.rs) ends the app without unloading the page: what saves on the way out (unsaved edits)
// runs as for a reload, then the app goes.
/** Runs what saves on pagehide, for a way out that doesn't unload the page (quit, an update's relaunch). */
export const saveNow = () => window.dispatchEvent(new Event("pagehide"));

let leaving = false;
try {
  // `now`: a second ⌘Q; the first is answered here, as nothing is left to ask about.
  listenHere<boolean>("quit", async ({ payload: now }) => {
    if (!now) await api.quitAnswer("go").catch(() => {});
    if (leaving) return;
    leaving = true;
    saveNow();
    void api.quit().catch(() => {});
  }).catch(() => {});
} catch {
  // Not in Tauri (the browser-only dev fixture).
}
