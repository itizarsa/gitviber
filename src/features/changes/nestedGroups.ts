import type { FileChange, NestedRepo, RepoStatus } from "../../lib/api/types.ts";

/** One repo's part of the Changes lists: the open repo's (`repo` null) or a nested one's. */
export interface RepoLists {
  repo: NestedRepo | null;
  conflicted: FileChange[];
  staged: FileChange[];
  unstaged: FileChange[];
}

/** The lists split by repo, each in the order given: the open repo first, then the nested ones in `repos` order. */
export function byRepo(status: RepoStatus): RepoLists[] {
  // A status from before nested repos were listed has none.
  const repos = status.repos ?? [];
  const groups: RepoLists[] = [null, ...repos].map((repo) => ({ repo, conflicted: [], staged: [], unstaged: [] }));
  const at = new Map(repos.map((r, i) => [r.path, i + 1]));
  for (const list of ["conflicted", "staged", "unstaged"] as const) {
    for (const f of status[list]) groups[(f.repo !== undefined && at.get(f.repo)) || 0][list].push(f);
  }
  return groups;
}

/** The open repo's own lists: what a stash or its .gitignore can take. */
export function ownOnly(status: RepoStatus): RepoStatus {
  if (!status.repos?.length) return status;
  const own = (list: FileChange[]) => list.filter((f) => f.repo === undefined);
  return { ...status, conflicted: own(status.conflicted), staged: own(status.staged), unstaged: own(status.unstaged), repos: [] };
}

/** `path` inside the repo it's in: without its nested repo's folder. */
export function innerPath(file: FileChange): string {
  return file.repo === undefined ? file.path : file.path.slice(file.repo.length + 1);
}
