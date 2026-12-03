import { isComparePoint, type Selection, selectionKey } from "./selection";
import { isRecord, putRecent, readJson } from "../storage";
import { isNote, type ReviewNote } from "../review/notes";
import { type HueChoice, isHueChoice } from "../git/worktrees";

/** What a worktree's window looked like, so reopening the app picks up where it was. */
interface WorkspaceSnapshot {
  tabs: { key: string; sel: Selection; preview: boolean }[];
  active: string | null;
  listTab: string;
  /** The full ref the branch is reviewed against, while Changes shows that review ("" before one is picked). */
  review?: string | null;
}

const KEY = "gitviber.workspaces";
const EDITS_KEY = "gitviber.fileEdits";
const NOTES_KEY = "gitviber.reviewNotes";
const COLORS_KEY = "gitviber.worktreeColors";
// Agent worktrees come and go; keep only the most recently used.
const MAX = 30;

const all = (key: string) => readJson(key, {}, isRecord);
/** Stores `value` under `root` (null removes it), keeping the MAX most recently saved roots. */
const put = (key: string, root: string, value: unknown) => putRecent(key, root, value, MAX);

/** Tabs of features this fork removed: an upstream build's saved window may still hold them. */
const GONE_KINDS = ["browser", "vault", "pull", "issue"];
/** Guided reviews this fork removed (a PR's, a branch's, the uncommitted changes'): only Explain's commit and commits stay. */
const GONE_GUIDES = ["pull", "branch", "changes"];

export function loadWorkspace(root: string): WorkspaceSnapshot | null {
  const s = all(KEY)[root] as WorkspaceSnapshot | undefined;
  if (!s || !Array.isArray(s.tabs)) return null;
  // Keys are re-derived: their format changes (PRs went from number to url), and a stale key
  // would stop the list row matching its tab. A tab too malformed to key is dropped.
  const rekey = (sel: Selection) => {
    try {
      // The key doesn't read a comparison's sides, but its tab and screen do.
      if (sel.kind === "compare" && !(isComparePoint(sel.base) && isComparePoint(sel.head))) return null;
      // Kinds of tab this build no longer has, saved by an older one.
      if (GONE_KINDS.includes(sel.kind as string) || (sel.kind === "guide" && GONE_GUIDES.includes(sel.of as string))) return null;
      return selectionKey(sel);
    } catch {
      return null;
    }
  };
  const tabs = s.tabs.flatMap((t) => {
    const sel = t?.sel;
    const key = typeof t?.key === "string" && typeof sel?.kind === "string" ? rekey(sel) : null;
    return key ? [{ ...t, sel, old: t.key, key }] : [];
  });
  const active = tabs.find((t) => t.old === s.active)?.key ?? null;
  return { ...s, tabs: tabs.map(({ old: _, ...t }) => t), active };
}

export function saveWorkspace(root: string, snapshot: WorkspaceSnapshot) {
  put(KEY, root, snapshot);
}

/** A file edited in the file view and not saved: its text, and the file's when the edit began. */
export interface FileEdit {
  text: string;
  base: string;
}

export function loadEdits(root: string): Record<string, FileEdit> {
  const saved = all(EDITS_KEY)[root];
  if (!isRecord(saved)) return {};
  const ok = (e: unknown): e is FileEdit => isRecord(e) && typeof e.text === "string" && typeof e.base === "string";
  return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, FileEdit] => ok(entry[1])));
}

/** False when storage is full: the edits then live only until the app quits. */
export function saveEdits(root: string, edits: Record<string, FileEdit>) {
  return put(EDITS_KEY, root, Object.keys(edits).length ? edits : null);
}

export function loadNotes(root: string): ReviewNote[] {
  const saved = all(NOTES_KEY)[root];
  return Array.isArray(saved) ? saved.filter(isNote) : [];
}

/** False when storage is full: the notes then live only until the app quits. */
export function saveNotes(root: string, notes: ReviewNote[]) {
  return put(NOTES_KEY, root, notes.length ? notes : null);
}

/** The colors picked for worktrees, by path (lib/git/worktreeColors); the rest take their name's. */
export function loadWorktreeColors(): Record<string, HueChoice> {
  return Object.fromEntries(Object.entries(all(COLORS_KEY)).filter((e): e is [string, HueChoice] => isHueChoice(e[1])));
}

export function saveWorktreeColor(path: string, choice: HueChoice) {
  put(COLORS_KEY, path, choice);
}
