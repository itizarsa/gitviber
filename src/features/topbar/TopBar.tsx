import { getCurrentWindow } from "@tauri-apps/api/window";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/Logo";
import { useShortcut } from "@/lib/commands/keybindings";
import { folderName } from "@/lib/path";
import { placeOf, tilde, visibleFolders } from "@/lib/repo/folders";
import { checkoutsStore, foldersStore, useHome } from "@/lib/repo/foldersStore";
import type { RepoData } from "@/lib/repo/useRepo";
import { showQuickOpen } from "@/features/palette/CommandPalette";
import { CheckoutPicker } from "./CheckoutPicker";

interface Props {
  repo: RepoData;
  /** The checkout open in the window. */
  root: string;
  /** Its repo's main folder. */
  main: string;
  onOpenRepo: (path: string) => Promise<unknown>;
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
 * The window's title bar: where the window is (folder / repo / checkout, then its path) on the
 * left after the traffic lights, quick open on the right. Empty space drags the window.
 * Its 40px height matches the native title bar (a compact toolbar, see titlebar.rs), whose
 * traffic lights end at 66pt; the 86px left inset clears them. Full screen moves them out
 * of the window, so the inset goes too, as it does off macOS. The traffic lights ignore page zoom, so both are
 * divided by --ui-scale to stay in points (the height only grows: at 150% a 40pt bar can't
 * fit its buttons).
 */
export function TopBar({ repo, root, main, onOpenRepo }: Props) {
  const fullscreen = useFullscreen();
  const place = placeOf(visibleFolders(foldersStore.use()), checkoutsStore.use(), main);
  const home = useHome();
  const quickKey = useShortcut("workbench.quickOpen");
  // The home repo is its folder: no repo segment after it.
  const crumbs = place ? (place.home ? [folderName(place.folder.path)] : [folderName(place.folder.path), folderName(main)]) : [folderName(main)];

  return (
    <header
      data-tauri-drag-region
      className={`flex h-[max(40px,calc(40px/var(--ui-scale,1)))] shrink-0 items-center gap-1 border-b border-border bg-sidebar glass-sidebar pr-2 ${fullscreen ? "pl-2" : "pl-[calc(86px/var(--ui-scale,1))]"}`}
    >
      <Wordmark />
      <div className="mx-2 h-4 w-px bg-border-strong" />
      <nav aria-label="Checkout" className="flex min-w-0 items-center gap-1 text-[12px]">
        {crumbs.map((c, i) => (
          <span key={i} className="flex shrink-0 items-center gap-1">
            <span className={i === crumbs.length - 1 ? "font-medium text-foreground" : "text-muted-foreground"}>{c}</span>
            <span className="text-subtle">/</span>
          </span>
        ))}
        <CheckoutPicker repo={repo} root={root} main={main} onOpenRepo={onOpenRepo} />
        <span dir="rtl" className="min-w-0 truncate text-left font-mono text-[11px] text-subtle" title={root}>
          {`\u200e${tilde(root, home)}\u200e`}
        </span>
      </nav>
      {/* Filler: grabbing the bar anywhere empty moves the window. */}
      <div data-tauri-drag-region className="min-w-4 flex-1 self-stretch" />
      <button
        onClick={() => showQuickOpen()}
        className="flex h-7 w-60 shrink-0 items-center gap-2 rounded-md border border-border px-2 text-[12px] text-subtle outline-none hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Search className="size-3.5 shrink-0" />
        <span className="truncate">Go to file in any repo</span>
        {quickKey && <kbd className="ml-auto shrink-0 font-mono text-[11px] opacity-70">{quickKey}</kbd>}
      </button>
    </header>
  );
}
