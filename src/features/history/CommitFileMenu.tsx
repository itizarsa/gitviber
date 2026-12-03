import { Diff, File, Files } from "lucide-react";
import { ContextMenuContent, ContextMenuItem } from "@/components/ui/context-menu";
import type { Commit, FileChange } from "@/lib/api";
import type { Selection } from "@/lib/repo/selection";

/** Right-click actions on a file of a commit. */
export function CommitFileMenu({ commit: c, file: f, sel, onOpen }: { commit: Commit; file: FileChange; sel: Selection; onOpen: (s: Selection, pin?: boolean) => void }) {
  return (
    <ContextMenuContent>
      <ContextMenuItem onSelect={() => onOpen(sel, true)}>
        <Diff /> Open Changes
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => onOpen({ kind: "file", path: f.path }, true)}>
        <File /> Open File
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => onOpen({ kind: "changes", list: "commit", commit: c }, true)}>
        <Files /> Open All Changes in Commit
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
