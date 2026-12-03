import { Check, ChevronsUpDown, Copy, FolderGit2, FolderOpen, GitBranch, Lock } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tip } from "@/components/ui/tooltip";
import { api, type Branch, type Worktree, type WorktreeState } from "@/lib/api";
import { REVEAL_LABEL } from "@/lib/platform";
import { useCommands } from "@/lib/commands/keybindings";
import { pointerMoved } from "@/lib/ui/pointer";
import { isMenuKey, openRowMenu } from "@/lib/ui/useListNav";
import { cn } from "@/lib/utils";
import { plural, relativeTime } from "@/lib/format";
import { type Hue, hueColor, shortPath, worktreeHues, worktreeName } from "@/lib/git/worktrees";
import { useWorktreeColors } from "@/lib/git/worktreeColors";
import { folderName } from "@/lib/path";
import { copyText } from "@/lib/app/clipboard";
import { revealProject } from "@/lib/app/openIn";
import { WorktreeColorMenu } from "./WorktreeColorMenu";
import { usePickerIndex } from "@/hooks/usePickerIndex";

interface Props {
  worktrees: Worktree[];
  /** Each worktree's last commit time, until its state says when it was last worked in. */
  branches: Branch[];
  /** Opens a worktree in this window (the regular open-repo flow). */
  onOpen: (path: string) => void;
}

/**
 * `git worktree list` as a switcher.
 * Rows lead with the branch, the name people know a worktree by; the folder comes second.
 * In a linked worktree the button names both, so a folder that no longer says what it holds shows.
 */
export function WorktreePicker({ worktrees, branches, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(worktrees);
  const { index, setIndex, move } = usePickerIndex(list.length);
  const listId = useId();
  // A `git status` and two rev-lists per worktree: fetched when the menu opens, never before.
  const [states, setStates] = useState<Record<string, WorktreeState>>({});
  const listRef = useRef<HTMLDivElement>(null);
  useCommands({ "git.switchWorktree": () => setOpen(true) });

  useEffect(() => setList(worktrees), [worktrees]);
  // Fresh on open: whether a lock's session is still running is only asked here.
  useEffect(() => {
    if (!open) return;
    let live = true;
    api
      .worktrees()
      .then((fresh) => {
        if (!live) return;
        setList(fresh);
        // A few at a time: a dozen agent worktrees shouldn't mean a dozen `git status` at once.
        const todo = fresh.filter((w) => !w.prunable && !w.bare);
        const next = (): Promise<void> | undefined => {
          const w = todo.shift();
          if (!w || !live) return;
          return api
            .worktreeState(w.path)
            .then(
              (s) => void (live && setStates((c) => ({ ...c, [w.path]: s }))),
              () => {},
            )
            .then(next);
        };
        for (let i = 0; i < 3; i++) next();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open]);
  useEffect(() => {
    if (open) setIndex(Math.max(0, list.findIndex((w) => w.current)));
  }, [open]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-option="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const current = list.find((w) => w.current);
  const linked = !!current && !current.main;
  const colors = useWorktreeColors();

  if (!list.length) return null;
  const extra = list.filter((w) => !w.main).length;
  const main = list.find((w) => w.main && !w.bare);
  const named = linked ? worktreeName(current) : null;
  const hues = worktreeHues(list, colors);
  const hue = current ? (hues.get(current.path) ?? null) : null;
  const usable = (w: Worktree) => !w.current && !w.prunable && !w.bare;
  const then = (fn: (w: Worktree) => void) => (w: Worktree) => {
    setOpen(false);
    fn(w);
  };
  const pick = then((w) => onOpen(w.path));
  // revealProject, not revealPath: that one only reaches inside the open worktree.
  const actions = { pick, reveal: then((w) => void revealProject(w.path)), copy: then((w) => void copyText(w.path, "Path copied")) };

  const hot = list[index];
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isMenuKey(e)) {
      const row = listRef.current?.querySelector<HTMLElement>(`[data-option="${index}"]`);
      if (row) openRowMenu(row);
    } else if (e.metaKey || e.ctrlKey || e.altKey) return;
    else if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Enter" && hot && usable(hot)) pick(hot);
    else return;
    e.preventDefault();
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <Tip label={(linked ? `${named!.branch} in worktree ${folderName(current.path)} (${current.path}) · switch worktree` : extra === 0 ? "Worktrees" : `${plural(extra, "worktree")} besides the main one · switch worktree`)}>
          <PopoverTrigger asChild>
            <button
              aria-label={(linked ? `Worktree ${named!.branch}${named!.folder ? ` in ${named!.folder}` : ""}, switch worktree` : extra === 0 ? "Worktrees" : `Switch worktree (${extra} besides the main one)`)}
              className={cn(
                "relative flex h-7 max-w-56 min-w-0 shrink-0 items-center gap-1.5 rounded-md px-2 hover:bg-hover focus-visible:bg-hover data-[state=open]:bg-active",
                linked && !hue && "bg-primary/10",
              )}
              style={hue ? { background: hueColor(hue, 0.16) } : undefined}
            >
              <FolderGit2 className={cn("size-3.5 shrink-0", linked ? "text-primary" : "text-subtle")} style={hue ? { color: hueColor(hue) } : undefined} />
              {named ? (
                <span className="flex min-w-0 items-baseline gap-1.5">
                  <span className="truncate font-mono text-[12px]">{named.branch}</span>
                  {named.folder && <span className="min-w-0 shrink-[3] truncate font-mono text-[10.5px] text-muted-foreground">{named.folder}</span>}
                </span>
              ) : (
                // Named, so it's found even before there are any. Counted as people count them:
                // the extra checkouts, not the main folder git also lists.
                <span className="text-[12px]">
                  Worktrees{extra > 0 && <span className="text-muted-foreground"> ({extra})</span>}
                </span>
              )}
              <ChevronsUpDown className="size-3 shrink-0 text-subtle" />
            </button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent
          align="start"
          className="flex w-96 flex-col overflow-hidden"
          onKeyDown={onKeyDown}
          // Focus the list, not the hot row's first action: that would open its tooltip.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            listRef.current?.focus();
          }}
        >
          {/* Like a native menu: the highlight leaves with the mouse; ↑↓ bring it back. */}
          <div
            ref={listRef}
            tabIndex={-1}
            role="listbox"
            aria-label="Worktrees"
            aria-activedescendant={index >= 0 && list[index] ? `${listId}-${index}` : undefined}
            onMouseLeave={(e) => pointerMoved(e) && setIndex(-1)}
            className="max-h-[360px] min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-1 outline-none"
          >
            <div aria-hidden className="px-2 pt-2 pb-1 text-[10.5px] font-semibold tracking-[0.08em] text-subtle uppercase">Worktrees</div>
            {list.map((w, i) => (
              <WorktreeRow
                key={w.path}
                id={`${listId}-${i}`}
                i={i}
                w={w}
                hot={i === index}
                usable={usable(w)}
                main={main?.path ?? w.path}
                time={states[w.path]?.updated ?? branches.find((b) => !b.remote && b.name === w.branch)?.timestamp}
                state={states[w.path]}
                hue={hues.get(w.path) ?? null}
                onHover={setIndex}
                actions={actions}
                // Back to the list, not the row, so ↑↓ and the row keys keep working.
                onMenuClosed={() => listRef.current?.isConnected && listRef.current.focus()}
              />
            ))}
          </div>
          <div className="shrink-0 border-t border-border px-2.5 py-1.5 text-[10.5px] text-subtle">
            ↑↓ navigate · ↵ open here{hot && " · ⇧F10 or right-click for more"}
            {/* The lock's reason is otherwise only in a tooltip, out of the keyboard's reach. */}
            {hot?.locked && (
              <>
                <br />
                {hot.inUse ? "In use" : "Locked"}
                {hot.lockReason ? `: ${hot.lockReason}` : ""}
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}

type RowActions = Record<"pick" | "reveal" | "copy", (w: Worktree) => void>;

function WorktreeRow({
  id,
  i,
  w,
  hot,
  usable,
  main,
  time,
  state,
  hue,
  onHover,
  actions: a,
  onMenuClosed,
}: {
  id: string;
  i: number;
  w: Worktree;
  hot: boolean;
  usable: boolean;
  main: string;
  time: number | undefined;
  state: WorktreeState | undefined;
  hue: Hue | null;
  onHover: (i: number) => void;
  actions: RowActions;
  onMenuClosed: () => void;
}) {
  const branch = w.branch ?? (w.bare ? "bare" : `detached @ ${w.head ?? "?"}`);
  const onDisk = !w.prunable && !w.bare;
  const row = (
    <div
      id={id}
      data-option={i}
      role="option"
      aria-selected={hot}
      aria-disabled={!usable}
      onMouseMove={(e) => pointerMoved(e) && onHover(i)}
      onClick={() => usable && a.pick(w)}
      className={cn(
        "flex h-9 items-center gap-2 rounded-sm px-2 select-none",
        hot && "bg-primary text-primary-foreground",
        usable ? "cursor-pointer" : "cursor-default",
        (w.prunable || w.bare) && "opacity-50",
      )}
    >
      {w.current ? (
        <Check className="size-3.5 shrink-0" style={hue && !hot ? { color: hueColor(hue) } : undefined} />
      ) : (
        <GitBranch className={cn("size-3.5 shrink-0", !hue && "opacity-60")} style={hue && !hot ? { color: hueColor(hue) } : undefined} />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={cn("truncate font-mono text-[11.5px]", !w.branch && "opacity-70")}>{branch}</span>
          {/* "main" alone read as the branch: the main folder can be on any. */}
          {w.main && <Chip hot={hot}>main folder</Chip>}
          {w.inUse ? (
            <Tip label={w.lockReason ?? "Locked by a running process"}>
              <Chip hot={hot} tone="live">
                working
              </Chip>
            </Tip>
          ) : (
            w.locked && (
              <Tip label={`Locked${w.lockReason ? `: ${w.lockReason}` : ""}`}>
                <Lock className="size-3 shrink-0 opacity-60" />
              </Tip>
            )
          )}
        </div>
        <div className={cn("flex min-w-0 items-center gap-1 text-[10.5px]", hot ? "opacity-80" : "text-subtle")}>
          <FolderGit2 className="size-3 shrink-0" />
          {/* A worktree away from the project has a long path; rtl cuts its start, not its folder. */}
          <span dir="rtl" className="truncate text-left" title={w.path}>
            {`\u200e${w.main ? folderName(w.path) : shortPath(w.path, main)}\u200e`}
          </span>
        </div>
      </div>
      <span className={cn("flex max-w-36 shrink-0 flex-col items-end text-[10.5px] leading-4", hot ? "opacity-80" : "text-subtle")}>
        <span className="max-w-full truncate">{w.prunable ? "missing" : w.bare ? "" : time ? relativeTime(time) : w.current ? "current" : ""}</span>
        {state && <StateLabel state={state} hot={hot} />}
      </span>
    </div>
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{row}</ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onMenuClosed();
        }}
      >
        {usable && (
          <ContextMenuItem onSelect={() => a.pick(w)}>
            <FolderGit2 /> Open here
          </ContextMenuItem>
        )}
        {!w.bare && <WorktreeColorMenu path={w.path} hue={hue} />}
        {(usable || !w.bare) && <ContextMenuSeparator />}
        {onDisk && (
          <ContextMenuItem onSelect={() => a.reveal(w)}>
            <FolderOpen /> {REVEAL_LABEL}
          </ContextMenuItem>
        )}
        <ContextMenuItem onSelect={() => a.copy(w)}>
          <Copy /> Copy path
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** Uncommitted files and unmerged commits side by side; "merged" or "no changes" only when neither. */
function StateLabel({ state: s, hot }: { state: WorktreeState; hot: boolean }) {
  const parts: [string, string][] = [];
  if (s.uncommitted) parts.push([plural(s.uncommitted, "change"), "text-removed"]);
  if (s.commits) parts.push([plural(s.commits, "commit"), "text-added"]);
  if (!parts.length) parts.push(s.merged ? ["merged", "text-renamed"] : ["no changes", "text-subtle"]);
  return (
    <span className="max-w-full truncate">
      {parts.map(([text, tone], i) => (
        <span key={text} className={cn(!hot && tone)}>
          {i > 0 && " · "}
          {text}
        </span>
      ))}
    </span>
  );
}

function Chip({ hot, tone, className, ...props }: React.ComponentProps<"span"> & { hot: boolean; tone?: "live" }) {
  return (
    <span
      {...props}
      className={cn(
        "shrink-0 rounded-sm px-1 text-[10px] leading-4",
        hot ? "bg-white/20" : tone === "live" ? "bg-primary/15 text-primary" : "bg-active text-muted-foreground",
        className,
      )}
    />
  );
}
