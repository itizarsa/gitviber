// Where links (lib/links/links) resolve and what opening one does: the repo's file lists, loaded on the
// first ⌘-hover in a tree, and the workspace that opens files. Used by the code view's Go to
// Definition (lib/editor/definitions).
import { api } from "../api";
import { type Alias, type FileIndex, indexFiles, type Link, loadAliases, resolveLink, type Target } from "./links";
import { dirname } from "../path";
import { failed } from "../app/toast";
import { revealInCode } from "../editor/reveal";

/** Where a file's paths resolve: a commit's tree (`<sha>`, `<sha>^`), or the working tree (null) as of `revision`. */
export interface LinkTree {
  rev: string | null;
  revision: number;
}

/** One side of the code view: the file it shows, by its name there, and the tree it's from. */
export interface LinkSide {
  path: string;
  tree: LinkTree;
}

/** The open workspace: its repo's absolute path, and how it opens a file. */
interface LinkHost {
  root: string;
  open(path: string, focus: boolean): void;
}

let host: LinkHost | null = null;
// A file for a workspace that's on its way; a few seconds, so a repo that never shows can't
// have it open on a later visit.
let waiting: { root: string; target: Target; until: number } | null = null;
export function setLinkHost(h: LinkHost | null) {
  host = h;
  const w = waiting;
  if (!h || w?.root !== h.root) return;
  waiting = null;
  if (Date.now() < w.until) openTarget(w.target, true);
}

const indexes = new Map<string, Promise<FileIndex>>();
// Per index: aliases read from a tree that failed to list would outlive it.
const aliasSets = new WeakMap<FileIndex, Map<string, Promise<Alias[]>>>();

/** For a repo switch: the trees were the other repo's. */
export function resetLinks() {
  indexes.clear();
}

function cached<T>(map: Map<string, T>, key: string, make: () => T) {
  let value = map.get(key);
  if (value) return value;
  map.set(key, (value = make()));
  if (map.size > 16) map.delete(map.keys().next().value!);
  return value;
}

const NO_FILES = indexFiles([]);

/** A tree's files. A failure (a PR head not fetched yet) isn't kept: the next hover asks again. */
function indexOf(tree: LinkTree) {
  const key = tree.rev ?? `worktree@${tree.revision}`;
  // The working tree's list at an older revision is out of date, and one full copy of every path
  // piled up per change while an agent wrote files. Only older ones go: a late ask can't evict a newer.
  if (!tree.rev) for (const k of indexes.keys()) if (k.startsWith("worktree@") && Number(k.slice(9)) < tree.revision) indexes.delete(k);
  const loading = cached(indexes, key, () => (tree.rev ? api.treePaths(tree.rev) : api.listFiles()).then(indexFiles));
  return loading.catch(() => {
    if (indexes.get(key) === loading) indexes.delete(key);
    return NO_FILES;
  });
}

/** Resolves links in the file `side` shows. */
export async function resolverFor({ path, tree }: LinkSide) {
  const index = await indexOf(tree);
  const read = async (p: string) => {
    const f = await (tree.rev ? api.textAt(tree.rev, p) : api.readFile(p));
    return f.exists && !f.binary && !f.tooLarge ? f.text : null;
  };
  let byDir = aliasSets.get(index);
  if (!byDir) aliasSets.set(index, (byDir = new Map()));
  const aliases = await cached(byDir, dirname(path), () => loadAliases(path, index, read));
  const root = host?.root ?? "";
  return (link: Link) => resolveLink(link, path, index, aliases, root);
}


/** Opens a link's target: a page in the browser, or a file in a tab at its line. `focus`: the code view takes the keys. */
export function openTarget(target: Target, focus = false) {
  if ("url" in target) return void api.openUrl(target.url).catch(failed("Could not open the link"));
  if (!host) return;
  if (target.line) revealInCode({ path: target.path, line: target.line, column: target.column ?? 1 });
  host.open(target.path, focus);
}

/** Opens a file in the workspace of `root` (a repo's absolute path), now or once it's up: `gitviber a.ts:12`. */
export function openTargetIn(root: string, target: Target) {
  waiting = null;
  if (host?.root === root) openTarget(target, true);
  else waiting = { root, target, until: Date.now() + 10_000 };
}
