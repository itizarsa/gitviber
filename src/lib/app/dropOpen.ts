import { getCurrentWebview } from "@tauri-apps/api/webview";
import { api } from "../api";
import { failed } from "./toast";

// Files dropped on the main window open as `gitviber <path>` opens them (opened.rs): a folder as a
// project and a file in its repository. Not under a dialog. The window is outlined while they're dragged.
let outlined = false;
function outline(on: boolean) {
  if (on === outlined) return;
  outlined = on;
  document.body.classList.toggle("gv-drop-window", on);
}
// Tauri reports drags from inside the page too (text in the editor), without paths: no outline.
let carriesFiles = false;
const dropListener = getCurrentWebview().onDragDropEvent(({ payload }) => {
  if (payload.type === "leave") return outline(false);
  if (payload.type !== "over") carriesFiles = payload.paths.length > 0;
  const open = carriesFiles && !document.querySelector('[role="dialog"], [role="alertdialog"]');
  if (payload.type !== "drop") return outline(open);
  outline(false);
  if (open) void api.openDropped(payload.paths).catch(failed("Could not open what was dropped"));
});
dropListener.catch(() => {});
// A hot reload re-runs this module: the old listener goes, or each drop would open twice.
import.meta.hot?.dispose(() => void dropListener.then((stop) => stop()).catch(() => {}));
