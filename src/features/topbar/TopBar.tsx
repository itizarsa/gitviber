import { getCurrentWindow } from "@tauri-apps/api/window";
import { GitBranch } from "lucide-react";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/Logo";
import type { RepoData } from "@/lib/repo/useRepo";
import { WorktreePicker } from "@/features/worktrees/WorktreePicker";

interface Props {
  repo: RepoData;
  onOpenRepo: (path?: string) => Promise<unknown>;
}

/** titlebar.rs emits "fullscreen" as each full-screen transition starts. */
function useFullscreen() {
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    // getCurrentWindow() throws outside Tauri (the browser-only dev fixture).
    let win;
    try {
      win = getCurrentWindow();
    } catch {
      return;
    }
    // A reload while in full screen gets no event, so ask once.
    win.isFullscreen().then(setFullscreen, () => {});
    const unlisten = win.listen<boolean>("fullscreen", (e) => setFullscreen(e.payload));
    return () => void unlisten.then((f) => f());
  }, []);
  return fullscreen;
}

/**
 * The window's title bar: the branch and worktree on the left (after the traffic lights).
 * Empty space drags the window.
 * Its 40px height matches the native title bar (a compact toolbar, see titlebar.rs), whose
 * traffic lights end at 66pt; the 86px left inset clears them. Full screen moves them out
 * of the window, so the inset goes too, as it does off macOS. The traffic lights ignore page zoom, so both are
 * divided by --ui-scale to stay in points (the height only grows: at 150% a 40pt bar can't
 * fit its buttons).
 */
export function TopBar({ repo, onOpenRepo }: Props) {
  const { status, branches, worktrees } = repo;
  const fullscreen = useFullscreen();
  // Mid-rebase git has HEAD detached; the branch it's rebasing is what the user is on.
  const rebasing = status?.operation?.kind === "rebase" ? status.operation.subject : null;
  const branchName = status?.branch ?? (rebasing ? `rebasing ${rebasing}` : status?.head ? `detached @ ${status.head}` : "…");

  return (
    <header
      data-tauri-drag-region
      className={`flex h-[max(40px,calc(40px/var(--ui-scale,1)))] shrink-0 items-center gap-1 border-b border-border bg-sidebar glass-sidebar pr-2 ${fullscreen ? "pl-2" : "pl-[calc(86px/var(--ui-scale,1))]"}`}
    >
      <Wordmark />
      <div className="mx-2 h-4 w-px bg-border-strong" />
      <span className="flex h-7 max-w-72 min-w-0 items-center gap-1.5 px-2">
        <GitBranch className="size-3.5 shrink-0 text-primary" />
        <span className="truncate font-mono text-[12px]">{branchName}</span>
      </span>
      <WorktreePicker worktrees={worktrees} branches={branches} onOpen={onOpenRepo} />
      {/* Filler: grabbing the bar anywhere empty moves the window. */}
      <div data-tauri-drag-region className="min-w-4 flex-1 self-stretch" />
    </header>
  );
}
