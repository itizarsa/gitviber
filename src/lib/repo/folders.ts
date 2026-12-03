import type { Checkout, Folder, RepoCheckouts } from "../api/types.ts";

/** What a repo's row in the sidebar says: the checkout it opens, its count, and how many other checkouts have changes. */
export interface RowInfo {
  shown: Checkout | undefined;
  count: number;
  more: number;
}

/** The checkout a repo opens in: the one last shown if it's still there, else its main folder. */
export function shownCheckout(rc: RepoCheckouts | null | undefined, remembered: string | undefined): Checkout | undefined {
  if (!rc) return undefined;
  return rc.checkouts.find((c) => c.path === remembered) ?? rc.checkouts.find((c) => c.main) ?? rc.checkouts[0];
}

export function rowInfo(rc: RepoCheckouts | null | undefined, remembered: string | undefined): RowInfo {
  const shown = shownCheckout(rc, remembered);
  const more = rc ? rc.checkouts.filter((c) => c !== shown && (c.changes ?? 0) > 0).length : 0;
  return { shown, count: shown?.changes ?? 0, more };
}

/**
 * The folders as the sidebar shows them: a repo added on its own that another folder already
 * lists inside it (a project of a home repo, added before the home repo was) isn't shown twice.
 */
export function visibleFolders(folders: Folder[]): Folder[] {
  const inside = new Set(folders.flatMap((f) => f.repos));
  return folders.filter((f) => !(f.repo && !f.repos.length && inside.has(f.path)));
}

/** Every repo path the folders list, each once: a repo folder itself, then the repos inside. */
export function repoPaths(folders: Folder[]): string[] {
  return [...new Set(folders.flatMap((f) => [...(f.repo ? [f.path] : []), ...f.repos]))];
}

/** A repo row is `main`'s when it's that folder, or a checkout of the same repo. */
const isRepo = (path: string, main: string, checkouts: Record<string, RepoCheckouts | null>) => path === main || checkouts[path]?.main === main;

/**
 * Where the repo whose main folder is `main` sits in the sidebar: its folder, and whether it's
 * that folder's own repo (`home`) or one inside it. Null when no folder lists it.
 */
export function placeOf(folders: Folder[], checkouts: Record<string, RepoCheckouts | null>, main: string): { folder: Folder; home: boolean } | null {
  for (const folder of folders) {
    if (folder.repo && isRepo(folder.path, main, checkouts)) return { folder, home: true };
  }
  for (const folder of folders) {
    if (folder.repos.some((p) => isRepo(p, main, checkouts))) return { folder, home: false };
  }
  return null;
}

/** `path` with the home folder shown as ~. */
export function tilde(path: string, home: string | null) {
  if (!home) return path;
  const h = home.replace(/\/+$/, "");
  return path === h ? "~" : path.startsWith(`${h}/`) ? `~${path.slice(h.length)}` : path;
}
