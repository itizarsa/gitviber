import { Sparkles } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Commit, GraphRefs, RepoStatus } from "@/lib/api";
import { type GraphRow, graphRows } from "@/lib/git/commitGraph";
import { pointerMoved } from "@/lib/ui/pointer";
import type { Selection } from "@/lib/repo/selection";
import { failed, toast } from "@/lib/app/toast";
import { useListNav } from "@/lib/ui/useListNav";
import { type Actions, type RefMenu } from "./commitActions";
import { CommitMenu, PickedMenu } from "./CommitMenu";
import { CommitFileMenu } from "./CommitFileMenu";
import { usePickedCommits } from "./usePickedCommits";
import type { Points } from "@/lib/repo/compareMark";
import type { AuthorFilter } from "./commitActions";
import { CommitRow, type Reveal } from "./CommitRow";
import { openGuide } from "@/features/review/guides";

interface Props {
  commits: Commit[];
  status: RepoStatus | null;
  /** Remote-tracking branch names (origin/main…), to group decorations. */
  remotes: Set<string>;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  activeKey: string | null;
  onOpen: (s: Selection, pin?: boolean) => void;
  onHover: (s: Selection) => void;
  /** HEAD, when the list is another branch's history (a fork's original) rather than HEAD's. */
  headSha?: string;
  /** What an empty list says. */
  empty?: string;
  /** Draw branches and merges; off for search results, whose neighbours aren't parent and child. */
  graph?: boolean;
  /** Blame's link: open this commit and this file in it, once per `id` (each click is new). */
  reveal?: Reveal | null;
  /** Every branch is listed: HEAD's keeps the first lane even below newer branches' tips. */
  pinHead?: boolean;
  /** Scroll to this commit and open it; `onJumped` says it's done, so the request can go. */
  jump?: string | null;
  onJumped?: () => void;
  /** The all-branches graph's choices, offered on the refs a commit is decorated with. */
  refMenu?: RefMenu;
  /** Only these refs' badges show, as the all-branches graph walks only them. */
  showRefs?: GraphRefs;
  /** Shows what changed between two commits, or one and the working tree, in place of the list. */
  onComparePoints?: (points: Points) => void;
  /** Narrows the history to a commit's author; only for the lists the search box looks through. */
  filterAuthor?: AuthorFilter;
}

export function HistoryPanel({ commits, status, remotes, hasMore, loadMore, activeKey, onOpen, onHover, headSha, empty = "No commits yet.", graph = true, reveal = null, pinHead = false, jump = null, onJumped, refMenu, showRefs, onComparePoints, filterAuthor }: Props) {
  const [open, setOpen] = useState<string | null>(reveal?.sha ?? null);
  // On a new reveal only: an effect would run again each time the kept panel shows, reopening it.
  const [revealed, setRevealed] = useState(reveal);
  if (reveal !== revealed) {
    setRevealed(reveal);
    if (reveal) setOpen(reveal.sha);
  }
  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ el: HTMLElement; top: number } | null>(null);
  // HEAD's own history starts at the HEAD the user sees.
  const head = headSha ?? commits[0]?.sha ?? "";
  const bySha = (sha: string | undefined) => commits.find((x) => x.sha === sha);
  const { selection, many, pickedSet, click, onMove, onEscape, clear } = usePickedCommits(commits, open);

  // Picked commits explained together: their span, oldest through newest, so any commits between
  // them come along (the diff can't leave them out). Counted along first parents where loaded.
  const explainSpan = (cs: Commit[]) => {
    const [newest, oldest] = [cs[0], cs[cs.length - 1]];
    if (!newest || !oldest) return;
    let at: Commit | undefined = newest;
    let count = 1;
    while (at && at.sha !== oldest.sha) {
      at = bySha(at.parents[0]);
      count++;
    }
    const spanned = at ? count : cs.length;
    if (spanned > cs.length) toast("info", `Explaining ${spanned} commits`, `${oldest.shortSha} to ${newest.shortSha} takes in the ${spanned - cs.length} between them too.`);
    openGuide({ kind: "guide", of: "commits", oldest, newest, count: spanned }, status, onOpen);
  };

  const actions: Actions = {
    status,
    openAll: (c) => onOpen({ kind: "changes", list: "commit", commit: c }, true),
    explain: (c) => openGuide({ kind: "guide", of: "commit", commit: c }, status, onOpen),
    explainMany: (cs) => explainSpan(cs),
    remotes,
    refMenu,
    showRefs,
    comparePoints: onComparePoints,
    filterAuthor,
  };

  // Opening a commit collapses the one above it; WebKit has no scroll anchoring, so without
  // this the clicked row jumps up by the collapsed file list, often out of view.
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (a && scroller.current) scroller.current.scrollTop += a.el.getBoundingClientRect().top - a.top;
  }, [open]);

  const toggle = (sha: string, el: HTMLElement) => {
    anchor.current = { el, top: el.getBoundingClientRect().top };
    setOpen(open === sha ? null : sha);
  };

  // Without the graph, one line joins each row to the next.
  const rows = useMemo(() => {
    if (!graph) return graphRows(commits.map((c, i) => ({ sha: c.sha, parents: i + 1 < commits.length ? [commits[i + 1].sha] : [] })));
    return graphRows(commits, pinHead && commits.some((c) => c.sha === head) ? head : undefined);
  }, [commits, graph, pinHead, head]);

  // A jump waits for its commit to be listed: the caller loads pages until it is.
  useEffect(() => {
    if (!jump) return;
    const row = scroller.current?.querySelector(`[data-row="commit:${jump}"]`);
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    setOpen(jump);
    onJumped?.();
  }, [jump, commits, onJumped]);
  // Hovering a commit brings its branch forward, and a merge's merged-in one. Only the lines
  // involved change: rewriting a stylesheet restyled the whole app on each row a scroll carried by.
  const lit = useRef<{ row: GraphRow; lines: Element[] } | null>(null);
  const light = (row: GraphRow | null) => {
    const list = scroller.current;
    if (!list || (lit.current?.row ?? null) === row) return;
    for (const el of lit.current?.lines ?? []) el.removeAttribute("data-lit");
    const ids = row ? new Set([row.id, ...row.out.map((l) => l.id)]) : [];
    const lines = [...ids].flatMap((id) => [...list.querySelectorAll(`[data-lane="${id}"]`)]);
    for (const el of lines) el.setAttribute("data-lit", "");
    lit.current = row ? { row, lines } : null;
    list.toggleAttribute("data-dim", !!row);
  };
  // Rows scrolling under a still pointer get a mousemove too; only a real move lights a row.
  const point = (row: GraphRow, e: React.MouseEvent) => pointerMoved(e) && light(row);

  const more = () => loadMore().catch(failed("Could not load history"));
  const nav = useListNav({ activeKey, loadMore: hasMore ? more : null, onMove });

  if (!commits.length) {
    return <div className="px-6 pt-20 text-center text-[12px] text-subtle">{empty}</div>;
  }

  return (
    <div
      ref={scroller}
      onScroll={() => light(null)}
      onMouseLeave={() => light(null)}
      className="h-full overflow-x-hidden overflow-y-auto py-1 [&[data-dim]_[data-lane]:not([data-lit])]:opacity-25"
    >
      <div
        role="tree"
        aria-label="History"
        aria-multiselectable
        {...nav}
        onKeyDown={(e) => {
          // Esc lets the picked commits go; without any, it isn't this list's to take.
          if (e.key === "Escape" && onEscape()) {
            e.preventDefault();
            e.stopPropagation();
          } else nav.onKeyDown(e);
        }}
      >
        {commits.map((c, i) => (
          <CommitRow
            key={c.sha}
            commit={c}
            remotes={remotes}
            graph={rows[i]}
            isHead={c.sha === head}
            showRefs={showRefs}
            onPoint={point}
            open={open === c.sha}
            picked={pickedSet.has(c.sha)}
            reveal={reveal?.sha === c.sha ? reveal : null}
            onClick={(e) => {
              if (!click(c, e)) toggle(c.sha, e.currentTarget);
            }}
            onMenu={() => !pickedSet.has(c.sha) && clear()}
            filterAuthor={filterAuthor && (() => filterAuthor.set(c))}
            activeKey={activeKey}
            onOpen={onOpen}
            onHover={onHover}
            onExplain={() => actions.explain(c)}
            fileMenu={(f, sel) => <CommitFileMenu commit={c} file={f} sel={sel} onOpen={onOpen} />}
            menu={many && pickedSet.has(c.sha) ? <PickedMenu commits={selection} actions={actions} /> : <CommitMenu commit={c} actions={actions} />}
          />
        ))}
      </div>
      {many && (
        // Picked commits' own bar: what they can do together that a click can't show.
        <div className="sticky bottom-0 z-20 flex items-center gap-2 border-t border-border bg-sidebar px-3 py-1.5 text-[11.5px] glass-sidebar">
          <span className="text-muted-foreground">{selection.length} commits picked</span>
          <Button size="sm" variant="secondary" className="ml-auto h-6 gap-1 px-2 text-[11.5px]" onClick={() => explainSpan(selection)}>
            <Sparkles className="size-3.5" /> Explain
          </Button>
          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11.5px]" onClick={clear} aria-label="Unpick the commits">
            Clear
          </Button>
        </div>
      )}
      {hasMore && (
        <div className="p-2">
          <Button variant="secondary" size="sm" className="w-full" onClick={more}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
