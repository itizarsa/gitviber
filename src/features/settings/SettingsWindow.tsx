import type { UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { Toaster } from "@/components/Toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { listenHere, runInMain, SETTINGS_WINDOW_SECTION } from "@/lib/app/settingsWindow";
import { type Action, fromPassedKey, hasHandler, runCommand, useCommands } from "@/lib/commands/keybindings";
import { stepUiScale } from "@/lib/settings";
import { cn } from "@/lib/utils";
import type { Recording } from "./sections/Shortcuts";
import { isSection, type Section, SettingsPanel } from "./SettingsPanel";

const stop = (unlisten: Promise<UnlistenFn>) => void unlisten.then((f) => f()).catch(() => {});

/** The settings window's page (settings_window.rs): Settings alone, kept beside the workspace. */
export function SettingsWindow() {
  const [section, setSection] = useState<Section>(isSection(SETTINGS_WINDOW_SECTION) ? SETTINGS_WINDOW_SECTION : "appearance");
  const [recording, setRecording] = useState<Recording>(null);
  useEffect(() => {
    const unlisten = [
      // ⌘, or a "Settings" button in the main window, once this one is open.
      listenHere<string>("settings-section", ({ payload }) => isSection(payload) && setSection(payload)),
      // The menu bar's items while this window is in front (settings_window.rs): one it has a command
      // for (below) runs here, any other in the main window, brought forward. A key this page let
      // through is nothing here.
      listenHere<string>("menu", ({ payload: id }) => {
        if (fromPassedKey()) return;
        if (hasHandler(id as Action)) runCommand(id as Action);
        else runInMain(id, true);
      }),
    ];
    return () => unlisten.forEach(stop);
  }, []);
  useCommands({
    "tab.close": () => getCurrentWindow().close(),
    "window.reload": () => location.reload(),
    "workbench.openSettings": () => {},
    "help.shortcuts": () => setSection("shortcuts"),
    "view.zoomIn": () => stepUiScale(1),
    "view.zoomOut": () => stepUiScale(-1),
    "view.zoomReset": () => stepUiScale(0),
  });
  return (
    <TooltipProvider>
      <div className="flex h-full bg-elevated glass-elevated">
        <SettingsPanel section={section} onSection={setSection} recording={recording} setRecording={setRecording} Title={Title} titleBar />
      </div>
      <Toaster />
    </TooltipProvider>
  );
}

function Title({ className, children }: { className?: string; children: React.ReactNode }) {
  return <h1 className={cn("text-[13.5px] font-semibold", className)}>{children}</h1>;
}
