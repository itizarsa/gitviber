import { ChevronDown, Circle, CircleDot, GitBranch } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api, type Checkout, errorMessage } from "@/lib/api";
import { useCommands } from "@/lib/commands/keybindings";
import { plural } from "@/lib/format";
import { folderName } from "@/lib/path";
import { tilde } from "@/lib/repo/folders";
import { checkoutsStore, refreshRepo, rememberCheckout, useHome } from "@/lib/repo/foldersStore";
import type { RepoData } from "@/lib/repo/useRepo";
import { cn } from "@/lib/utils";
import { changeList } from "@/features/changes/changeList";

interface Props {
  repo: RepoData;
  /** The checkout open in the window. */
  root: string;
  /** Its repo's main folder. */
  main: string;
  /** Opens a checkout in this window. */
  onOpenRepo: (path: string) => Promise<unknown>;
}

const heading = "px-2 pt-2 pb-1 text-[10.5px] font-semibold tracking-[0.08em] text-subtle uppercase";
const option = "flex w-full min-w-0 items-center gap-2 rounded-sm px-2 py-1.5 text-left outline-none hover:bg-hover focus-visible:bg-hover";

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="shrink-0 rounded-sm bg-active px-1 text-[10px] leading-4 text-muted-foreground">{children}</span>;
}

/**
 * The top bar's checkout: which checkout of the repo the window shows (picking one only changes
 * what's shown) and, apart from that, the branch this checkout is on (switching it runs
 * `git switch` there, which changes files on disk).
 */
export function CheckoutPicker({ repo, root, main, onOpenRepo }: Props) {
  const { status, branches } = repo;
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const home = useHome();
  useCommands({ "git.switchWorktree": () => setOpen(true) });
  const rc = Object.values(checkoutsStore.use()).find((c) => c?.main === main) ?? null;

  // Fresh counts on open, and the switch flow starting over.
  useEffect(() => {
    if (!open) return;
    void refreshRepo(main);
    setFilter("");
    setConfirm(null);
    setError(null);
  }, [open]);

  const here = rc?.checkouts.find((c) => c.path === root);
  const kind = (here ? here.main : root === main) ? "repo folder" : "worktree";
  // Mid-rebase git has HEAD detached; the branch it's rebasing is what the user is on.
  const rebasing = status?.operation?.kind === "rebase" ? status.operation.subject : null;
  const branchName = status?.branch ?? (rebasing ? `rebasing ${rebasing}` : status?.head ? `detached @ ${status.head}` : "…");
  const dirty = status ? changeList(status).length : 0;
  const repoName = folderName(main);

  // Branches not checked out anywhere first; then those another checkout holds, which git won't switch to here.
  const needle = filter.trim().toLowerCase();
  const local = branches.filter((b) => !b.remote && !b.current && b.name.toLowerCase().includes(needle));
  const ordered = [...local.filter((b) => !b.worktree), ...local.filter((b) => b.worktree)];

  const show = (path: string) => {
    setOpen(false);
    if (path === root) return;
    rememberCheckout(main, path);
    void onOpenRepo(path);
  };
  const doSwitch = async (name: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.switchBranch(name, false);
      setOpen(false);
      await repo.refresh();
      void refreshRepo(main);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const checkoutRow = (c: Checkout) => {
    const current = c.path === root;
    return (
      <button key={c.path} role="menuitemradio" aria-checked={current} onClick={() => show(c.path)} className={option}>
        {current ? <CircleDot className="size-3.5 shrink-0 text-primary" /> : <Circle className="size-3.5 shrink-0 text-subtle" />}
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-mono text-[11.5px]">{c.branch ?? `detached @ ${c.head ?? "?"}`}</span>
            <Badge>{c.main ? "repo folder" : "worktree"}</Badge>
          </span>
          <span dir="rtl" className="block truncate text-left font-mono text-[10.5px] text-subtle" title={c.path}>
            {`‎${tilde(c.path, home)}‎`}
          </span>
        </span>
        <span className={cn("shrink-0 font-mono text-[11px]", c.changes ? "text-modified" : "text-subtle")}>{c.changes ? c.changes : "clean"}</span>
      </button>
    );
  };

  return (
    <Popover open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <PopoverTrigger asChild>
        <button
          aria-label={`${branchName} in the ${kind}: pick a checkout or branch`}
          className="flex h-7 max-w-72 min-w-0 shrink-0 items-center gap-1.5 rounded-md px-2 hover:bg-hover focus-visible:bg-hover data-[state=open]:bg-active"
        >
          <GitBranch className="size-3.5 shrink-0 text-primary" />
          <span className="truncate font-mono text-[12px]">{branchName}</span>
          {kind === "worktree" && <Badge>worktree</Badge>}
          <ChevronDown className="size-3 shrink-0 text-subtle" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-[460px] flex-col overflow-hidden">
        <div className="max-h-[260px] min-h-0 shrink-0 overflow-y-auto p-1" role="menu" aria-label={`Look at ${repoName} in`}>
          <div className={heading}>Look at {repoName} in</div>
          {rc ? rc.checkouts.map(checkoutRow) : <div className="px-2 py-1.5 text-[11.5px] text-subtle">Loading…</div>}
        </div>
        <div className="flex min-h-0 flex-col border-t border-border p-1">
          {confirm === null ? (
            <>
              <div className={heading}>Switch this checkout ({kind}) to</div>
              <div className="px-1 pb-1">
                <Input autoFocus value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter branches" aria-label="Filter branches" />
              </div>
              <div className="max-h-[220px] min-h-0 overflow-y-auto" role="menu">
                {ordered.map((b) => {
                  const elsewhere = b.worktree;
                  return (
                    <button
                      key={b.name}
                      onClick={() => (elsewhere ? show(elsewhere) : setConfirm(b.name))}
                      className={cn(option, elsewhere && "opacity-60")}
                      title={elsewhere ? `Checked out in ${elsewhere}: git allows a branch in one checkout only` : undefined}
                    >
                      <GitBranch className="size-3.5 shrink-0 text-subtle" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-[11.5px]">{b.name}</span>
                        {elsewhere && (
                          <span dir="rtl" className="block truncate text-left font-mono text-[10.5px] text-subtle">
                            {`‎checked out in ${tilde(elsewhere, home)}‎`}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[11px] text-subtle">{elsewhere ? "View it" : "Switch"}</span>
                    </button>
                  );
                })}
                {!ordered.length && <div className="px-2 py-1.5 text-[11.5px] text-subtle">{needle ? "No branch matches." : "No other local branches."}</div>}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2 p-2">
              <div className="text-[12px] font-medium">
                Switch {kind} to <span className="font-mono">{confirm}</span>
              </div>
              <div className="text-[11.5px] leading-relaxed text-muted-foreground">
                {dirty ? (
                  <>
                    <span className="text-foreground">{plural(dirty, "uncommitted file")}</span> will come along to <span className="font-mono">{confirm}</span>. If{" "}
                    <span className="font-mono">{confirm}</span> changed the same files, git refuses and nothing moves.
                  </>
                ) : (
                  <>
                    Clean checkout. {tilde(root, home)} will show <span className="font-mono">{confirm}</span>.
                  </>
                )}
              </div>
              {error && <div className="max-h-32 overflow-auto rounded-sm bg-removed/10 p-2 font-mono text-[11px] whitespace-pre-wrap text-removed select-text">{error}</div>}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => setConfirm(null)}>
                  Cancel
                </Button>
                <Button size="sm" autoFocus disabled={busy} onClick={() => void doSwitch(confirm)}>
                  Switch to {confirm}
                </Button>
              </div>
            </div>
          )}
        </div>
        <div className="shrink-0 border-t border-border px-2.5 py-1.5 text-[10.5px] text-subtle">
          Switching runs git switch in {tilde(root, home)}. Files on disk change.
        </div>
      </PopoverContent>
    </Popover>
  );
}
