import { Archive, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Commit, errorMessage, type FileChange, type RepoStatus, type Stash, type StashFiles } from "@/lib/api";
import { type Selection, selectionKey } from "@/lib/repo/selection";
import { toast } from "@/lib/app/toast";
import { useListNav } from "@/lib/ui/useListNav";
import { cn } from "@/lib/utils";
import { FileIcon } from "@/components/FileIcon";
import { LineCounts, PathLabel, StatusLetter } from "@/components/StatusBadge";
import { RelativeTime } from "@/components/RelativeTime";
import { useAsyncValue } from "@/hooks/useAsyncValue";

/** The stash list, reread whenever status is: `git stash list` is one cheap reflog walk. */
export function useStashes(status: RepoStatus | null) {
  return useAsyncValue(status && api.stashes, [status], []);
}

/** The Stashes tab: the list to read, or a word on where stashes come from when there are none. */
export function StashesPanel({ repoName, branch, ...props }: Props & { repoName: string; branch: string | null }) {
  if (!props.stashes.length)
    return (
      <div className="flex flex-col items-center gap-1.5 px-6 pt-20 text-center">
        <Archive className="mb-1 size-6 text-border-strong" />
        <div className="text-[12.5px] text-muted-foreground">No stashes</div>
        <div className="text-[11.5px] leading-relaxed text-subtle">
          Stashes made in {repoName}
          {branch && (
            <>
              {" "}
              on <span className="font-mono">{branch}</span>
            </>
          )}{" "}
          show up here to read.
        </div>
      </div>
    );
  return (
    <div className="h-full overflow-x-hidden overflow-y-auto py-0.5">
      <StashList {...props} />
    </div>
  );
}

/** "On main: message" → message and branch; "WIP on main: abc123 subject" keeps its subject. */
function describe(s: Stash) {
  const m = /^(WIP on|On) (.+?): (.*)$/.exec(s.message);
  if (!m) return { text: s.message, branch: null };
  return { text: m[1] === "WIP on" ? `WIP: ${m[3].replace(/^[0-9a-f]+ /, "")}` : m[3], branch: m[2] };
}

/** A stash is a commit: its files open like a commit's, against the commit it was made on. */
const asCommit = (s: Stash, sha: string): Commit => ({
  sha,
  shortSha: `stash@{${s.index}}`,
  authorName: s.author,
  authorEmail: "",
  timestamp: s.timestamp,
  committerName: s.author,
  committedAt: s.timestamp,
  parents: [],
  refs: [],
  subject: describe(s).text,
  body: "",
  unpushed: false,
  onOrigin: false,
  notInHead: false,
});

interface Props {
  stashes: Stash[];
  activeKey: string | null;
  onOpen: (s: Selection, pin?: boolean) => void;
  onHover: (s: Selection) => void;
}

/** Stashes, newest first: open one to see its files. */
export function StashList({ stashes, activeKey, onOpen, onHover }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [files, setFiles] = useState<Record<string, StashFiles>>({});
  const nav = useListNav({ activeKey });

  useEffect(() => {
    if (!open || files[open]) return;
    let live = true;
    api.stashFiles(open).then(
      (f) => live && setFiles((m) => ({ ...m, [open]: f })),
      (e) => live && toast("error", "Could not load stash", errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [open, files]);

  if (!stashes.length) return <div className="py-1 pl-8 text-[11.5px] text-subtle">Nothing stashed</div>;

  const fileRow = (s: Stash, sha: string, f: FileChange) => {
    const sel: Selection = { kind: "commit", commit: asCommit(s, sha), file: f };
    const active = activeKey === selectionKey(sel);
    return (
      <div
        key={`${sha}:${f.path}`}
        role="treeitem"
        aria-level={2}
        aria-selected={active}
        tabIndex={-1}
        data-row={selectionKey(sel)}
        onClick={() => onOpen(sel)}
        onDoubleClick={() => onOpen(sel, true)}
        onMouseEnter={() => onHover(sel)}
        className={cn(
          "group/row relative flex h-[26px] cursor-pointer items-center gap-2 pr-2 pl-8 text-[12px] outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset",
          active ? "bg-primary/15" : "hover:bg-hover focus:bg-hover",
        )}
      >
        {active && <span className="absolute inset-y-0 left-0 w-0.5 bg-primary" />}
        <FileIcon path={f.path} />
        <PathLabel path={f.path} className="flex-1" />
        <LineCounts file={f} />
        <StatusLetter status={f.status} />
      </div>
    );
  };

  return (
    <div role="tree" aria-label="Stashes" {...nav}>
      {stashes.map((s) => {
        const { text, branch } = describe(s);
        const expanded = open === s.sha;
        const list = files[s.sha];
        return (
          <div key={s.sha}>
            <div
              role="treeitem"
              aria-level={1}
              aria-expanded={expanded}
              tabIndex={-1}
              data-row={`stash:${s.sha}`}
              onClick={() => setOpen(expanded ? null : s.sha)}
              className={cn(
                "group/row flex h-[26px] cursor-pointer items-center gap-1.5 pr-2 pl-2 text-[12px] outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset data-[state=open]:bg-hover",
                expanded ? "bg-active" : "hover:bg-hover focus:bg-hover",
              )}
            >
              <ChevronRight className={cn("size-3 shrink-0 text-subtle transition-transform", expanded && "rotate-90")} />
              <Archive className="size-3.5 shrink-0 text-subtle" />
              <span className="min-w-0 flex-1 truncate" title={s.message}>
                {text}
              </span>
              <span className="shrink-0 text-[10.5px] text-subtle">
                {branch && <span className="font-mono">{branch} · </span>}
                <RelativeTime date={s.timestamp} />
              </span>
            </div>
            {expanded && (
              <div className="border-y border-border bg-panel py-0.5">
                {!list && <div className="py-1 pl-8 text-[11.5px] text-subtle">Loading…</div>}
                {list?.files.map((f) => fileRow(s, s.sha, f))}
                {list?.untrackedSha && list.untracked.map((f) => fileRow(s, list.untrackedSha!, f))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
