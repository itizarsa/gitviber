import { invoke } from "@tauri-apps/api/core";
import type { About, Blame, Branch, Commit, CommitDetails, Comparison, Definition, DefinitionRequest, DiffKind, DiffPair, Entry, FileChange, Folder, FileText, GitInfo, GraphRefs, GuideAgent, Guided, GuideTarget, LogFilter, OpenInApp, Opened, OpenedRepo, ProjectInfo, RepoCheckouts, RepoStatus, SearchQuery, SearchResult, Stash, StashFiles, SuggestKind, Whitespace, Worktree, WorktreeState } from "./types";

/** Commits per history page: every list asks for this many, and a full page means there may be more. */
export const LOG_PAGE = 200;

export const api = {
  /** A web page in the system browser. */
  openUrl: (url: string) => invoke<void>("open_url", { url }),
  openRepo: (path: string) => invoke<OpenedRepo>("open_repo", { path }),
  /** Checked once per launch; `recheck` runs `git --version` again. */
  gitInfo: (recheck = false) => invoke<GitInfo>("git_info", { recheck }),
  status: () => invoke<RepoStatus>("status"),
  about: () => invoke<About>("about"),
  /** macOS: the window clear with `blur` behind it, or solid (Window opacity, Background blur). */
  setTranslucent: (on: boolean, blur: number) => invoke<void>("set_translucent", { on, blur }),
  /** macOS's Reduce transparency accessibility setting; false elsewhere. */
  reduceTransparency: () => invoke<boolean>("reduce_transparency"),
  /**
   * HEAD's history, or `rev`'s: a remote-tracking branch (refs/remotes/…), e.g. a fork's original.
   * `all`: every branch, remote-tracking branch and tag it lets through, with what HEAD lacks marked.
   */
  log: (skip: number, limit: number, rev: string | null = null, filter: LogFilter | null = null, all: GraphRefs | null = null) =>
    invoke<Commit[]>("log", { rev, skip, limit, filter, all }),
  /** Comparing HEAD with a full ref: what it has that HEAD doesn't (`incoming`), or the other way. */
  logCompare: (ref: string, incoming: boolean, skip: number, limit: number) => invoke<Commit[]>("log_compare", { with: ref, incoming, skip, limit }),
  /** Each submodule, the commit recorded for it, and how its checkout stands ("missing", "moved", "conflict", "ok"). */
  submodules: () => invoke<{ path: string; sha: string; state: "missing" | "moved" | "conflict" | "ok" }[]>("submodules"),
  /** What a full ref changed since it and HEAD parted (a PR of it), as a range and its files. */
  compareFiles: (ref: string) => invoke<{ base: string; head: string; files: FileChange[] }>("compare_files", { with: ref }),
  /** What HEAD's branch changed since it left a full ref, uncommitted work included: the merge base, and files from it to the working tree. */
  branchReview: (base: string) => invoke<{ base: string; files: FileChange[] }>("branch_review", { base }),
  /** The working tree against a commit itself, no merge base: its full id, and the files from it to the working tree. */
  compareWorktree: (sha: string) => invoke<{ base: string; files: FileChange[] }>("compare_worktree", { sha }),
  /** Two points (HEAD, a full ref, or a commit id) against each other; `mergeBase`: the files are what `head` changed since they parted, as a PR shows them. */
  compare: (base: string, head: string, mergeBase: boolean) => invoke<Comparison>("compare", { base, head, mergeBase }),
  /** The commits `head` has that `base` doesn't, newest first (both commit ids, from a comparison). */
  logBetween: (base: string, head: string, skip: number, limit: number) => invoke<Commit[]>("log_between", { base, head, skip, limit }),
  /** [HEAD has and `ref` doesn't, `ref` has and HEAD doesn't]. */
  compareCounts: (ref: string) => invoke<[number, number]>("compare_counts", { with: ref }),
  /** The commit a SHA or SHA prefix names, if exactly one, or a full ref's tip (refs/heads/…). */
  findCommit: (sha: string) => invoke<Commit | null>("find_commit", { sha }),
  /** The full id of the commit each SHA or prefix names (null: none, or several); at most 500 at once. */
  knownCommits: (shas: string[]) => invoke<(string | null)[]>("known_commits", { shas }),
  commitFiles: (sha: string) => invoke<FileChange[]>("commit_files", { sha }),
  /** Files changed from `from` to `to`, both commit ids: a run of a PR's commits, from the first one's parent. */
  rangeFiles: (from: string, to: string) => invoke<FileChange[]>("range_files", { from, to }),
  diffPair: (kind: DiffKind, path: string, oldPath: string | null, sha: string | null, base: string | null = null, whitespace: Whitespace | null = null) =>
    invoke<DiffPair>("diff_pair", { kind, path, oldPath, sha, base, whitespace }),
  /** Raw bytes of one side of a diff (`original` = the before side), for media previews. */
  media: (kind: DiffKind, path: string, oldPath: string | null, sha: string | null, base: string | null, original: boolean) =>
    invoke<ArrayBuffer>("media", { kind, path, oldPath, sha, base, original }),
  /** That side as a file to copy: the working tree's own, or a stored version saved under its name. */
  mediaFile: (kind: DiffKind, path: string, oldPath: string | null, sha: string | null, base: string | null, original: boolean) =>
    invoke<string>("media_file", { kind, path, oldPath, sha, base, original }),
  /** Ends the app, once the page saved what it keeps (lib/app/quit). */
  quit: () => invoke<void>("quit"),
  /** After a ⌘Q: the page asks the user first, they cancelled, or it saves now (quit.rs). */
  quitAnswer: (answer: "asking" | "stay" | "go") => invoke<void>("quit_answer", { answer }),
  /** Brings the settings window forward, on `section` if given, opening it when `open`; false when there's none to bring. */
  settingsWindow: (section: string | null, open: boolean) => invoke<boolean>("settings_window", { section, open }),
  /** Files and folders dropped on the window, opened as `gitviber <path>` opens them (takeOpened). */
  openDropped: (paths: string[]) => invoke<void>("open_dropped", { paths }),
  /** Paths opened from outside the window (a CLI, the Dock, a second launch) since last asked. */
  takeOpened: () => invoke<Opened>("take_opened"),
  /** Absolute paths onto the pasteboard as Finder copies files; an image carries its picture too. macOS only. */
  copyFiles: (paths: string[]) => invoke<void>("copy_files", { paths }),
  listDir: (path: string) => invoke<Entry[]>("list_dir", { path }),
  /** Tracked and untracked files, not ignored ones: what quick open searches. */
  listFiles: () => invoke<string[]>("list_files"),
  /** This repo's files and its nested repositories' (`repos`, relative to the root), for quick open. */
  quickOpenFiles: () => invoke<{ files: string[]; repos: string[] }>("quick_open_files"),
  /** Ignored files, and ignored folders whole (node_modules, not what's in it): what the explorer's filter adds to listFiles. */
  listIgnored: () => invoke<Entry[]>("list_ignored"),
  /** Each repo path's kind on disk, null when it's missing: ignored files and folders, which listFiles leaves out. */
  pathKinds: (paths: string[]) => invoke<("file" | "dir" | null)[]>("path_kinds", { paths }),
  /** Rejects with SEARCH_CANCELLED when a newer search stops it. */
  searchFiles: (query: SearchQuery) => invoke<SearchResult>("search_files", { query }),
  cancelSearch: () => invoke<void>("cancel_search"),
  /** Rejects with DEFINITIONS_CANCELLED when a newer lookup stops it. */
  definitions: (request: DefinitionRequest) => invoke<Definition[]>("definitions", { request }),
  /** Where the name is used, its definition and imports included; rejects like `definitions`. */
  references: (request: DefinitionRequest) => invoke<Definition[]>("references", { request }),
  /** Modified times (ms) of repo files; null: not on disk. */
  fileMtimes: (paths: string[]) => invoke<(number | null)[]>("file_mtimes", { paths }),
  readFile: (path: string) => invoke<FileText>("read_file", { path }),
  /** Every file in a commit (`<sha>`, or `<sha>^` for its parent): where its links resolve. */
  treePaths: (rev: string) => invoke<string[]>("tree_paths", { rev }),
  textAt: (rev: string, path: string) => invoke<FileText>("text_at", { rev, path }),
  /** `git blame` of the working-tree file. */
  blame: (path: string) => invoke<Blame>("blame", { path }),
  branches: () => invoke<Branch[]>("branches"),
  switchBranch: (name: string, create: boolean) => invoke<void>("switch_branch", { name, create }),
  /** Tag names, newest first. */
  tags: () => invoke<string[]>("tags"),
  worktrees: () => invoke<Worktree[]>("worktrees"),
  /** Uncommitted files in one of this repo's worktrees, and commits found nowhere else. */
  /** `upstream`: also whether a squash or rebase merge upstream took its commits, which reads diffs. */
  worktreeState: (path: string, upstream = true) => invoke<WorktreeState>("worktree_state", { path, upstream }),
  /**
   * Runs the user's agent CLI (`command`, e.g. "claude -p") in the repo with `prompt`: an explanation
   * of `target` (or its risks, `kind`), with the range it read. Rejects with SUGGEST_CANCELLED on cancel.
   */
  suggestGuide: (command: string, prompt: string, target: GuideTarget, agent: GuideAgent, kind: "guide" | "risks") => invoke<Guided>("suggest_guide", { command, prompt, target, agent, kind }),
  /** Stops the run of `kind`, leaving the others. */
  suggestCancel: (kind: SuggestKind) => invoke<void>("suggest_cancel", { kind }),
  /** Signature status and trailers of one commit (verifying runs gpg/ssh, so one at a time). */
  commitDetails: (sha: string) => invoke<CommitDetails>("commit_details", { sha }),
  writeFile: (path: string, content: string) => invoke<void>("write_file", { path, content }),
  createFile: (path: string) => invoke<void>("create_file", { path }),
  createDir: (path: string) => invoke<void>("create_dir", { path }),
  renamePath: (from: string, to: string) => invoke<void>("rename_path", { from, to }),
  /** Moves to the system Trash, so it can be put back. */
  trashPath: (path: string) => invoke<void>("trash_path", { path }),
  revealPath: (path: string) => invoke<void>("reveal_path", { path }),
  /** Known editors, terminals and git apps found on this machine (open_in.rs). */
  openInApps: () => invoke<OpenInApp[]>("open_in_apps"),
  /** A found app's icon as PNG bytes; empty where there's none (off macOS). */
  openInIcon: (app: string) => invoke<ArrayBuffer>("open_in_icon", { app }),
  /** `path` in the worktree ("" for all of it) in an app; editors that can go to `line` do. `project`: the worktree as a project, with `path` open in it. */
  openIn: (app: string, path: string, line: number | undefined, project: boolean) => invoke<void>("open_in", { app, path, line, project }),
  /** The same with the user's own command. */
  openInCustom: (command: string, path: string, line: number | undefined, project: boolean) => invoke<void>("open_in_custom", { command, path, line, project }),
  /** Any saved project's folder, not just the open repo's. */
  revealProject: (path: string) => invoke<void>("reveal_project", { path }),
  projectInfo: (paths: string[]) => invoke<ProjectInfo[]>("project_info", { paths }),
  /** Each added folder and the repos in it, for the sidebar. */
  folders: (paths: string[]) => invoke<Folder[]>("folders", { paths }),
  /** Each repo's checkouts and their change counts; null for one git can't read. */
  repoCheckouts: (paths: string[]) => invoke<(RepoCheckouts | null)[]>("repo_checkouts", { paths }),
  folderBranch: (path: string) => invoke<string | null>("folder_branch", { path }),
  /** Adds the repository git refuses at `path` for its owner to the global safe.directory: the folder git's error names, only while git refuses it. */
  trustFolder: (path: string) => invoke<void>("trust_folder", { path }),
  stashes: () => invoke<Stash[]>("stashes"),
  stashFiles: (sha: string) => invoke<StashFiles>("stash_files", { sha }),
  /** The menu bar's items that changed (menu.rs), and File → Open Recent when it did. */
  setMenu: (items: Record<string, unknown>, recent: unknown) => invoke<void>("set_menu", { items, recent }),
  /** Into the app's error log (errors.rs). */
  logError: (source: string, message: string) => invoke<void>("log_error", { source, message }),
  /** Selects the error log in the file manager. */
  showLogs: () => invoke<void>("show_logs"),
};
