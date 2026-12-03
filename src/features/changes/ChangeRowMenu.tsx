import { Copy, Diff, File, Files, FolderSearch, GitMerge, History, ListTree } from "lucide-react";
import { ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { REVEAL_LABEL } from "@/lib/platform";
import type { Selection } from "@/lib/repo/selection";
import { copyFiles, copyLabel, copyText } from "@/lib/app/clipboard";
import { revealPath } from "@/lib/app/openIn";
import { OpenInMenuItem } from "@/features/workspace/OpenIn";
import { type Change, paths } from "./changeList";

/** The row's right-click menu, modeled on VS Code's Source Control view. `rows`: the selected rows its copy actions cover. */
export function ChangeRowMenu({
  sel,
  rows,
  root,
  onOpen,
  onShowHistory,
  onRevealInExplorer,
}: {
  sel: Change;
  rows: Change[];
  root: string;
  onOpen: (s: Selection, pin?: boolean) => void;
  onShowHistory: (path: string) => void;
  onRevealInExplorer: (path: string) => void;
}) {
  const { file } = sel;
  const onDisk = file.status !== "D";
  const n = rows.length;
  const list = sel.kind === "conflict" ? null : sel.kind;
  // A deleted file has nothing on disk to copy (its old version copies from the diff view), and a
  // submodule is a folder, not a file.
  const onDiskPaths = [...new Set(rows.filter((r) => r.file.status !== "D" && !r.file.nested).map((r) => r.file.path))];
  return (
    <ContextMenuContent>
      <ContextMenuItem onSelect={() => onOpen(sel, true)}>
        {sel.kind === "conflict" ? <GitMerge /> : <Diff />} {sel.kind === "conflict" ? "Open Conflict" : "Open Changes"}
      </ContextMenuItem>
      <ContextMenuItem disabled={!onDisk} onSelect={() => onOpen({ kind: "file", path: file.path }, true)}>
        <File /> Open File
      </ContextMenuItem>
      {list && (
        <ContextMenuItem onSelect={() => onOpen({ kind: "changes", list }, true)}>
          <Files /> {list === "staged" ? "Open All Staged Changes" : "Open All Changes"}
        </ContextMenuItem>
      )}
      <ContextMenuItem disabled={file.status === "?"} onSelect={() => onShowHistory(file.path)}>
        <History /> Show History
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={!onDisk} keepFocus onSelect={() => onRevealInExplorer(file.path)}>
        <ListTree /> Reveal in Explorer View
      </ContextMenuItem>
      <ContextMenuItem disabled={!onDisk} onSelect={() => revealPath(file.path)}>
        <FolderSearch /> {REVEAL_LABEL}
      </ContextMenuItem>
      <OpenInMenuItem path={file.path} disabled={!onDisk} />
      <ContextMenuSeparator />
      {onDiskPaths.length > 0 && (
        <ContextMenuItem onSelect={() => copyFiles(onDiskPaths.map((p) => `${root}/${p}`))}>
          <Copy /> {copyLabel(onDiskPaths)}
        </ContextMenuItem>
      )}
      <ContextMenuItem onSelect={() => copyText(paths(rows).map((p) => `${root}/${p}`).join("\n"), n > 1 ? `${n} paths copied` : "Path copied")}>
        <Copy /> {n > 1 ? "Copy Paths" : "Copy Path"}
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => copyText(paths(rows).join("\n"), n > 1 ? `${n} relative paths copied` : "Relative path copied")}>
        <Copy /> {n > 1 ? "Copy Relative Paths" : "Copy Relative Path"}
      </ContextMenuItem>
    </ContextMenuContent>
  );
}

/** A tree folder's right-click menu. */
export function FolderRowMenu({ path, root, onRevealInExplorer }: { path: string; root: string; onRevealInExplorer: (path: string) => void }) {
  return (
    <ContextMenuContent>
      <ContextMenuItem keepFocus onSelect={() => onRevealInExplorer(path)}>
        <ListTree /> Reveal in Explorer View
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => revealPath(path)}>
        <FolderSearch /> {REVEAL_LABEL}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => copyText(`${root}/${path}`, "Path copied")}>
        <Copy /> Copy Path
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => copyText(path, "Relative path copied")}>
        <Copy /> Copy Relative Path
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
