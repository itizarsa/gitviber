import { Copy, FolderGit2, FolderOpen, FolderPlus, FolderSearch, PanelLeft, PanelLeftDashed, PanelRight, PanelRightDashed, Settings2, X } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { CountBadge } from "@/components/CountBadge";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Tip } from "@/components/ui/tooltip";
import type { Folder } from "@/lib/api";
import { copyText } from "@/lib/app/clipboard";
import { revealProject } from "@/lib/app/openIn";
import { useShortcut } from "@/lib/commands/keybindings";
import { folderName } from "@/lib/path";
import { REVEAL_LABEL } from "@/lib/platform";
import { rowInfo, tilde, visibleFolders } from "@/lib/repo/folders";
import { checkoutsStore, foldersStore, loadFolders, rememberedCheckout, useFolders, useHome } from "@/lib/repo/foldersStore";
import { cn } from "@/lib/utils";
import { openSettings } from "@/features/settings/SettingsDialog";

// Coming back to the window rereads the list; focus flickers (a dialog, the Dock) don't.
const WAKE_GAP_MS = 2_000;

interface Props {
  /** The checkout open in the window. */
  root: string;
  /** Its repo's main folder. */
  main: string;
  /** The folders added, in the user's order. */
  recent: string[];
  side: "left" | "right";
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  /** Opens a checkout in this window. */
  onOpenRepo: (path: string) => Promise<unknown>;
  onAddFolder: () => void;
  onForgetRepo: (path: string) => void;
  onLocateRepo: (path: string) => void;
}

/**
 * The added folders as a list column at the window's edge: a folder that is a repo is its own
 * row with its nested repos under it; a plain folder is a heading over the repos found in it.
 * One click opens a repo in the checkout it was last shown in. Its foot holds the window's toggles.
 */
export function RepoList({ root, main, recent, side, sidebarOpen, onToggleSidebar, onOpenRepo, onAddFolder, onForgetRepo, onLocateRepo }: Props) {
  useFolders(recent);
  const folders = visibleFolders(foldersStore.use());
  const checkouts = checkoutsStore.use();
  const home = useHome();
  const addKey = useShortcut("file.openRepo");

  // Counts for the repos not open here: reread when the window comes back (the open one follows its watcher).
  useEffect(() => {
    let last = Date.now();
    const wake = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < WAKE_GAP_MS) return;
      last = Date.now();
      void loadFolders(recent);
    };
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [recent.join("\n")]);

  // Until the backend answers: the saved folders by name, so the column isn't blank.
  const shown: Folder[] = folders.length || !recent.length ? folders : recent.map((path) => ({ path, exists: true, repo: true, repos: [] }));

  const row = (path: string, home_: boolean, folder: Folder) => {
    const rc = checkouts[path];
    const repoMain = rc?.main ?? path;
    const info = rowInfo(rc, rememberedCheckout(repoMain));
    const current = repoMain === main;
    const target = info.shown?.path ?? path;
    const branch = info.shown ? (info.shown.branch ?? `detached @ ${info.shown.head ?? "?"}`) : null;
    const missing = home_ && !folder.exists;
    const open = () => (missing ? onLocateRepo(path) : target !== root && void onOpenRepo(target));
    return (
      <RowMenu key={path} path={path} folder={home_ ? folder.path : null} repo current={current} missing={missing} onOpen={open} onForget={onForgetRepo}>
        <button
          aria-current={current}
          onClick={open}
          className={cn(
            "relative flex w-full min-w-0 items-center gap-2 rounded-md py-1 pr-2 text-left outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring",
            home_ ? "pl-2" : "pl-6",
            current && "bg-active",
            missing && "opacity-50",
          )}
        >
          {current && <span className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-primary" />}
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-[12.5px]", home_ && "font-semibold", info.count || current ? "text-foreground" : "text-subtle")}>{folderName(path)}</span>
            <span className="flex min-w-0 items-center gap-1 font-mono text-[10.5px] text-subtle">
              {home_ && <span className="min-w-0 shrink-[2] truncate">{tilde(folder.path, home)} ·</span>}
              {missing ? (
                <span className="truncate">folder not found</span>
              ) : (
                branch && (
                  <>
                    {info.shown && !info.shown.main && <FolderGit2 aria-label="worktree" className="size-3 shrink-0" />}
                    <span className="min-w-0 truncate">{branch}</span>
                    {info.more > 0 && <span className="shrink-0">· +{info.more} more</span>}
                  </>
                )
              )}
            </span>
          </span>
          {info.count > 0 && <CountBadge active={current}>{info.count}</CountBadge>}
        </button>
      </RowMenu>
    );
  };

  return (
    <nav data-repo-list aria-label="Repositories" className={cn("flex w-60 shrink-0 flex-col bg-sidebar glass-sidebar", side === "left" ? "border-r" : "border-l", "border-border")}>
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1.5 pt-1.5 pb-2">
        {shown.map((f) => (
          <div key={f.path} className="mb-2 flex flex-col gap-0.5">
            {f.repo ? (
              row(f.path, true, f)
            ) : (
              <RowMenu path={f.path} folder={f.path} repo={false} current={false} missing={!f.exists} onOpen={() => onLocateRepo(f.path)} onForget={onForgetRepo}>
                <div className={cn("flex min-w-0 items-baseline gap-1.5 px-2 pt-1.5 pb-0.5", !f.exists && "opacity-50")}>
                  <span className="shrink-0 text-[10.5px] font-semibold tracking-[0.08em] text-subtle uppercase">{folderName(f.path)}</span>
                  <span className="min-w-0 truncate font-mono text-[10.5px] text-subtle">{f.exists ? tilde(f.path, home) : "folder not found"}</span>
                </div>
              </RowMenu>
            )}
            {f.repos.map((p) => row(p, false, f))}
            {f.exists && !f.repo && !f.repos.length && folders.length > 0 && <div className="px-2 pl-6 text-[11px] text-subtle">No repositories found</div>}
          </div>
        ))}
        <Tip label="Add a folder: a repo, or one holding repos" shortcut={addKey} side={side === "left" ? "right" : "left"}>
          <button onClick={onAddFolder} className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-subtle outline-none hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">
            <FolderPlus className="size-3.5" /> Add folder
          </button>
        </Tip>
      </div>
      <ListActions side={side} sidebarOpen={sidebarOpen} onToggleSidebar={onToggleSidebar} />
    </nav>
  );
}

/**
 * A row's right-click menu: open (or locate a moved folder), reveal, copy; an added folder can
 * also be removed from the list. `repo`: a repo's row; a plain folder's heading can't be revealed
 * (reveal_project takes a repo's folder only).
 */
function RowMenu({ path, folder, repo, current, missing, onOpen, onForget, children }: { path: string; folder: string | null; repo: boolean; current: boolean; missing: boolean; onOpen: () => void; onForget: (path: string) => void; children: ReactNode }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        {(repo || missing) && (
          <ContextMenuItem disabled={current && !missing} onSelect={onOpen}>
            <FolderOpen /> {missing ? "Locate…" : "Open"}
          </ContextMenuItem>
        )}
        {repo && (
          <ContextMenuItem disabled={missing} onSelect={() => revealProject(path)}>
            <FolderSearch /> {REVEAL_LABEL}
          </ContextMenuItem>
        )}
        <ContextMenuItem onSelect={() => copyText(path, "Path copied")}>
          <Copy /> Copy Path
        </ContextMenuItem>
        {folder !== null && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => onForget(folder)}>
              <X /> Remove from List
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** The window's toggles: the sidebar and Settings. */
function ListActions({ side, sidebarOpen, onToggleSidebar }: { side: "left" | "right"; sidebarOpen: boolean; onToggleSidebar: () => void }) {
  const tip = side === "left" ? "right" : "left";
  const button = "flex size-7 items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-foreground";
  const Sidebar = side === "left" ? (sidebarOpen ? PanelLeft : PanelLeftDashed) : sidebarOpen ? PanelRight : PanelRightDashed;
  return (
    <div className="flex items-center gap-1 border-t border-border px-1.5 py-1.5">
      <Tip label={sidebarOpen ? "Hide sidebar" : "Show sidebar"} shortcut={useShortcut("view.toggleSidebar")} side={tip}>
        <button aria-label="Toggle sidebar" onClick={onToggleSidebar} className={cn(button, sidebarOpen && "text-foreground")}>
          <Sidebar className="size-4" />
        </button>
      </Tip>
      <Tip label="Settings" shortcut={useShortcut("workbench.openSettings")} side={tip}>
        <button aria-label="Settings" onClick={() => openSettings()} className={button}>
          <Settings2 className="size-4" />
        </button>
      </Tip>
    </div>
  );
}
