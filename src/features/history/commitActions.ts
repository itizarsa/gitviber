import type { Commit, GraphRefs, RepoStatus } from "@/lib/api";
import type { Points } from "@/lib/repo/compareMark";

/** Refs are full names (refs/heads/…). */
export interface RefMenu {
  hide: (refs: string[]) => void;
  only: (ref: string) => void;
}

/** What a commit's context menu needs from the panel. */
export interface Actions {
  status: RepoStatus | null;
  remotes: Set<string>;
  refMenu?: RefMenu;
  showRefs?: GraphRefs;
  /** Opens every file of the commit in one scroll. */
  openAll: (commit: Commit) => void;
  /** Opens the agent CLI's guided review of the commit, asking for one if there's none. */
  explain: (commit: Commit) => void;
  /** The same for commits picked together (newest first, as listed): one review of their span. */
  explainMany: (commits: Commit[]) => void;
  /** Lists that can show a comparison in their place. */
  comparePoints?: (points: Points) => void;
  filterAuthor?: AuthorFilter;
}

/** Narrowing History to a commit's author, through the search box: only lists it searches have one. */
export interface AuthorFilter {
  set: (c: Commit) => void;
  /** The search is that author already. */
  has: (c: Commit) => boolean;
}

