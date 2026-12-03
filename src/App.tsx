import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Splash } from "@/components/Splash";
import { Toaster } from "@/components/Toaster";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AboutDialog } from "@/features/app/AboutDialog";
import { CommandPalette, showCommands } from "@/features/palette/CommandPalette";
import { NeedsGit } from "@/features/app/NeedsGit";
import { openSettings, SettingsDialog } from "@/features/settings/SettingsDialog";
import { ShortcutOverlay } from "@/features/app/ShortcutOverlay";
import { Welcome } from "@/features/projects/Welcome";
import { Workspace } from "@/features/workspace/Workspace";
import { api, errorMessage, type GitInfo, NOT_A_REPO, type OpenedRepo } from "@/lib/api";
import { useCommands } from "@/lib/commands/keybindings";
import { useRecentMenu } from "@/lib/commands/menu";
import { stepUiScale } from "@/lib/settings";
import { fallbackFor, latestOnly } from "@/lib/repo/opening";
import { forgetRepo, lastRepo, recentRepos, rememberRepo, setLastRepo, setRepoOrder } from "@/lib/repo/recent";
import { gitFailed } from "@/lib/app/gitFailed";
import { failed, toast } from "@/lib/app/toast";
import { openTargetIn } from "@/lib/links/linkHost";
import { folderName } from "@/lib/path";

export function App() {
  const [opened, setOpened] = useState<OpenedRepo | null>(null);
  const [recent, setRecent] = useState(recentRepos);
  const [booting, setBooting] = useState(true);
  const [git, setGit] = useState<GitInfo | null>(null);

  // Checked alongside the reopen below, not before it: the usual answer is "fine".
  useEffect(() => {
    let live = true;
    api.gitInfo().then((info) => {
      if (!live) return;
      setGit(info);
      // Errors stay until dismissed, and an old git does fail: every repo open lists worktrees.
      if (info.state === "old") toast("error", `git ${info.version} is older than GitViber needs (${info.minimum})`, `Worktrees and some actions will fail. Update git, e.g. brew install git.`);
    }, () => {});
    return () => {
      live = false;
    };
  }, []);
  const recheckGit = useCallback(async () => {
    const info = await api.gitInfo(true).catch(() => null);
    if (info) setGit(info);
    if (info?.state === "ok" || info?.state === "old") toast("success", `Found git ${info.version}`);
  }, []);
  const noGit = git?.state === "missing" || git?.state === "tools";

  // Two quick opens could finish in either order, leaving the backend on one folder and the window
  // on the other. So they run one at a time, each shown once it opened, and one a later open
  // overtook before it started is skipped: both end on the last folder that opened.
  const [opens] = useState(latestOnly);
  // The window's repo as of the last render, for the gone check below.
  const shown = useRef<string | null>(null);
  shown.current = opened?.root ?? null;

  /**
   * Opens a checkout in the window. `remember`: add its repo to the folders list (one opened from
   * outside, or a moved folder found again); a row of the list, or a checkout picked in the top bar,
   * is already there. `replacing`: a saved folder that moved; this repo takes its place. Its root
   * once open; false: it failed; undefined: a later open took over.
   */
  const openRepo = useCallback(async (target: string, quiet = false, remember = false, replacing?: string): Promise<string | false | undefined> => {
    const { turn, latest } = opens.run(() => api.openRepo(target));
    try {
      const repo = await turn;
      if (!repo) return;
      if (remember) {
        // Repos are listed by their main folder; an entry saved under this worktree's path, or the moved folder, turns into it.
        setRepoOrder([...new Set(recentRepos().map((p) => (p === repo.root || p === replacing ? repo.main : p)))]);
        rememberRepo(repo.main);
        setRecent(recentRepos());
      }
      setLastRepo(repo.root);
      setOpened(repo);
      return repo.root;
    } catch (e) {
      if (!latest()) return;
      if (quiet) return false;
      if (e === NOT_A_REPO) {
        toast("info", `${folderName(target)} isn't in a git repository`);
        return false;
      }
      gitFailed("Could not open repository", e, { "safe-directory": [{ label: "Trust this folder", run: () => void api.trustFolder(target).then(() => openRepo(target, quiet, remember, replacing), failed("Could not trust the folder")) }] });
      return false;
    }
  }, [opens]);

  /** A listed folder: the repo it is, else the first repo found in it. */
  const openFolder = useCallback(async (path: string) => {
    const [f] = await api.folders([path]).catch(() => []);
    const target = f?.repo ? path : f?.repos[0];
    if (target) return openRepo(target);
    toast("info", f?.exists === false ? `${folderName(path)} no longer exists` : `No git repositories in ${folderName(path)}`);
    return false;
  }, [openRepo]);

  /** Adds a folder to the list, a repo or one holding repos, and opens it (or its first repo). */
  const addFolder = useCallback(async () => {
    const target = await open({ directory: true, title: "Add a folder" });
    if (typeof target !== "string") return;
    if (!recentRepos().includes(target)) {
      rememberRepo(target);
      setRecent(recentRepos());
    }
    const [f] = await api.folders([target]).catch(() => []);
    if (f?.repo) return openRepo(target, false, true);
    if (f?.repos[0]) return openRepo(f.repos[0]);
    toast("info", `No git repositories in ${folderName(target)}`, "It stays in the list; repos cloned into it show up there.");
  }, [openRepo]);

  // The last path opened from outside wins (opened.rs); a file shows once its repository is open.
  const openAsked = useCallback(async () => {
    const { open: targets, missing } = await api.takeOpened().catch(() => ({ open: [], missing: [] }));
    for (const path of missing) toast("error", "No such file or folder", path);
    const asked = targets.at(-1);
    if (!asked) return false;
    const root = await openRepo(asked.folder, false, true);
    if (root && asked.file) openTargetIn(root, { path: asked.file, line: asked.line ?? undefined, column: asked.column ?? undefined });
    if (root && targets.length > 1) toast("info", `Opened ${folderName(asked.file ?? asked.folder)}`, `The last of the ${targets.length} given: one opens at a time.`);
    return root !== false;
  }, [openRepo]);

  const booted = useRef<Promise<void>>(Promise.resolve());
  // Reopen the last repository on launch, unless the launch named one (`gitviber <path>`, a
  // folder dropped on the Dock icon). Agent worktrees are short-lived: if the last one is gone,
  // fall back to the project it was under, else the first project.
  useEffect(() => {
    const last = lastRepo();
    const fallback = fallbackFor(recentRepos(), last);
    booted.current = (async () => {
      if (await openAsked()) return;
      // Not false: it opened, or something opened meanwhile took over.
      if (last && (await openRepo(last, true)) !== false) return;
      // A plain folder (not a repo itself) opens its first repo.
      if (fallback && (await openRepo(fallback, true)) === false) await openFolder(fallback);
    })().finally(() => setBooting(false));
  }, [openRepo, openFolder, openAsked]);

  // The open worktree was deleted from outside (an agent done with it, `git worktree remove`):
  // its project takes its place, as at launch.
  const onRepoGone = useCallback(
    async (gone: OpenedRepo) => {
      // Too late: another repo is open, or on its way.
      if (shown.current !== gone.root || opens.busy()) return;
      const next = fallbackFor(recentRepos(), gone.root, gone.main);
      const root = next ? await openRepo(next, true) : false;
      if (root === false) setOpened(null);
      toast("info", `${folderName(gone.root)} no longer exists`, root ? `Opened ${folderName(root)} in its place.` : undefined);
    },
    [openRepo, opens],
  );

  // Paths opened from outside while the app runs (opened.rs): the last one wins. One that comes
  // during the launch's own reopen waits for it (`booted`), so the last repository can't replace it.
  useEffect(() => {
    let live = true;
    let unlisten: Promise<() => void> | undefined;
    try {
      unlisten = listen("opened", async () => {
        await booted.current;
        if (live) await openAsked();
      });
      unlisten.catch(() => {});
    } catch {
      // Not in Tauri (the browser-only dev fixture).
    }
    return () => {
      live = false;
      void unlisten?.then((stop) => stop()).catch(() => {});
    };
  }, [openAsked]);

  const onOpen = useCallback((p: string) => openRepo(p), [openRepo]);
  const onReorder = useCallback((list: string[]) => {
    setRepoOrder(list);
    setRecent(list);
  }, []);
  const onLocate = useCallback(
    async (p: string) => {
      const target = await open({ directory: true, title: `Locate ${folderName(p)}` });
      if (typeof target === "string") await openRepo(target, false, true, p);
    },
    [openRepo],
  );
  const onForget = useCallback((p: string) => {
    forgetRepo(p);
    setRecent(recentRepos());
  }, []);
  // The open project stays: the top bar still shows it.
  const onClearRecent = useCallback(() => {
    setRepoOrder(opened ? [opened.main] : []);
    setRecent(recentRepos());
  }, [opened]);
  useRecentMenu(recent, openFolder, onClearRecent);

  // App-wide commands, so they also work on the welcome screen.
  useCommands({
    "file.openRepo": () => void addFolder(),
    "workbench.openSettings": () => openSettings(),
    "workbench.showCommands": showCommands,
    "help.shortcuts": () => openSettings("shortcuts"),
    "view.zoomIn": () => stepUiScale(1),
    "view.zoomOut": () => stepUiScale(-1),
    "view.zoomReset": () => stepUiScale(0),
    "window.reload": () => location.reload(),
  });

  return (
    <TooltipProvider>
      {opened ? (
        <WorkspaceBoundary key={opened.root} onAddFolder={addFolder}>
          <Workspace root={opened.root} main={opened.main} recent={recent} onOpenRepo={onOpen} onAddFolder={addFolder} onForgetRepo={onForget} onLocateRepo={onLocate} onRepoGone={onRepoGone} />
        </WorkspaceBoundary>
      ) : (
        !booting &&
        (git && noGit ? <NeedsGit info={git} onRecheck={recheckGit} /> : <Welcome recent={recent} onOpenRepo={(p) => void (p ? openFolder(p) : addFolder())} onForgetRepo={onForget} onReorderRepos={onReorder} onLocateRepo={onLocate} />)
      )}
      <SettingsDialog />
      <AboutDialog />
      <CommandPalette />
      <ShortcutOverlay />
      <Toaster />
      <Splash ready={!booting} />
    </TooltipProvider>
  );
}

/** Without this, a render error anywhere in the workspace unmounts the app and leaves a black window. */
function WorkspaceBoundary({ children, onAddFolder }: { children: ReactNode; onAddFolder: () => void }) {
  return (
    <ErrorBoundary
      fallback={(e, componentStack) => (
        <div data-tauri-drag-region className="flex h-full flex-col items-center justify-center gap-3 bg-background p-6">
          <div className="text-[13px] font-medium">Something went wrong in this window</div>
          <pre className="max-h-[50vh] max-w-3xl overflow-auto rounded-md border border-border bg-panel p-3 font-mono text-[11px] whitespace-pre-wrap text-subtle select-text">
            {/* The component stack names what threw; the JS stack alone is minified in release builds. */}
            {`${e instanceof Error && e.stack ? e.stack : errorMessage(e)}\n${componentStack}`}
          </pre>
          <div className="flex gap-2">
            <Button onClick={() => location.reload()}>Reload</Button>
            <Button variant="secondary" onClick={() => onAddFolder()}>
              Add a folder…
            </Button>
          </div>
        </div>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
