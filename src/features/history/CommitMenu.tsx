import { Files, Copy, Eye, EyeOff, GitCompare, GitCompareArrows, ListFilter, Sparkles, SquareDashedMousePointer } from "lucide-react";
import { Fragment } from "react";
import { ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator } from "@/components/ui/context-menu";
import { type Commit } from "@/lib/api";
import { copyText } from "@/lib/app/clipboard";
import { type Actions } from "./commitActions";
import { groupRefs } from "./groupRefs";
import { commitMark } from "@/lib/repo/compareMark";

/** Right-click actions on a commit. */
export function CommitMenu({ commit: c, actions }: { commit: Commit; actions: Actions }) {
  const { status, refMenu } = actions;
  // The badges shown; a detached HEAD's names no ref to hide.
  const graphRefs = refMenu ? groupRefs(c.refs, actions.remotes, actions.showRefs).filter((r) => r.refs.length) : [];
  const short = c.shortSha;
  const root = status?.root;
  const mark = commitMark.use(root);
  const point = { sha: c.sha, label: short };
  const compare = actions.comparePoints;

  return (
    <ContextMenuContent>
      <ContextMenuItem onSelect={() => actions.openAll(c)}>
        <Files /> Open All Changes
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => actions.explain(c)}>
        <Sparkles /> Explain Commit
      </ContextMenuItem>
      {compare && root && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => compare({ base: point, head: null })}>
            <GitCompareArrows /> Compare with Working Tree
          </ContextMenuItem>
          {mark?.sha === c.sha ? (
            <ContextMenuItem onSelect={commitMark.clear}>
              <SquareDashedMousePointer /> Clear Compare Selection
            </ContextMenuItem>
          ) : (
            <ContextMenuItem onSelect={() => commitMark.pick({ ...point, root }, short)}>
              <SquareDashedMousePointer /> Select for Compare
            </ContextMenuItem>
          )}
          {mark && mark.sha !== c.sha && (
            <ContextMenuItem onSelect={() => compare({ base: mark, head: point })}>
              <GitCompare /> Compare with <span className="font-mono">{mark.label}</span>
            </ContextMenuItem>
          )}
        </>
      )}
      {refMenu && graphRefs.length > 0 && (
        <>
          <ContextMenuSeparator />
          {graphRefs.map((r) => (
            <Fragment key={r.refs[0]}>
              <ContextMenuItem onSelect={() => refMenu.hide(r.refs)}>
                <EyeOff /> Hide <span className="font-mono">{r.name}</span> in graph
              </ContextMenuItem>
              {r.kind !== "tag" && (
                <ContextMenuItem onSelect={() => refMenu.only(r.refs[0])}>
                  <Eye /> Show only <span className="font-mono">{r.name}</span>
                </ContextMenuItem>
              )}
            </Fragment>
          ))}
        </>
      )}
      {actions.filterAuthor && c.authorName && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem disabled={actions.filterAuthor.has(c)} onSelect={() => actions.filterAuthor?.set(c)}>
            <ListFilter /> Filter by author {c.authorName}
          </ContextMenuItem>
        </>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => copyText(c.sha, "SHA copied")}>
        <Copy /> Copy SHA
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => copyText(short, "Short SHA copied")}>
        <Copy /> Copy short SHA
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => copyText(c.body ? `${c.subject}\n\n${c.body}` : c.subject, "Message copied")}>
        <Copy /> Copy message
      </ContextMenuItem>
    </ContextMenuContent>
  );
}

/** Right-click actions on several commits picked together (newest first, as listed). */
export function PickedMenu({ commits, actions }: { commits: Commit[]; actions: Actions }) {
  const n = commits.length;
  return (
    <ContextMenuContent>
      <ContextMenuLabel className="normal-case">{n} commits</ContextMenuLabel>
      <ContextMenuItem onSelect={() => actions.explainMany(commits)}>
        <Sparkles /> Explain {n} Commits
      </ContextMenuItem>
      {n === 2 && actions.comparePoints && (
        <>
          <ContextMenuSeparator />
          {/* Newest first: the older one is the old side. */}
          <ContextMenuItem onSelect={() => actions.comparePoints?.({ base: { sha: commits[1].sha, label: commits[1].shortSha }, head: { sha: commits[0].sha, label: commits[0].shortSha } })}>
            <GitCompare /> Compare These Two
          </ContextMenuItem>
        </>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => copyText(commits.map((c) => c.sha).join("\n"), "SHAs copied")}>
        <Copy /> Copy SHAs
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
