import { Fragment, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useListFilter } from "@/components/ListFilter";
import { Windowed } from "@/components/Windowed";
import type { Commit, FileChange, RepoStatus } from "@/lib/api";
import { focusPanel } from "@/lib/ui/panels";
import { rangeOf, toggled } from "@/lib/ui/pick";
import { lastInputWasKey } from "@/lib/ui/pointer";
import { isMenuKey, moveTarget, openRowMenu, pageOf } from "@/lib/ui/useListNav";
import { matchesCommand } from "@/lib/commands/keybindings";
import { type Selection, selectionKey } from "@/lib/repo/selection";
import { rowInPlace } from "@/lib/repo/leaving";
import { SubmoduleList, useSubmodules } from "./SubmoduleList";
import { type Change, changeList, filtered, sumLines } from "./changeList";
import { ChangeRowMenu, FolderRowMenu } from "./ChangeRowMenu";
import { collapsedSections, FolderRow, NestedRow, NothingChanged, ReviewSummary, Row, Section, SectionBtn } from "./ChangeRows";
import { changesView, closedFolders, folderKey, type Item, itemsOf, type Mtimes, ordered, toggleFolder } from "./changesView";
import { foldersOf } from "@/lib/ui/pathTree";
import { primaryKey } from "@/lib/platform";
import { useNotes } from "@/lib/review/noteStore";
import { ReviewNotes } from "@/features/review/ReviewNotes";

interface Props {
  status: RepoStatus;
  activeKey: string | null;
  onOpen: (s: Selection, pin?: boolean) => void;
  /** Hovering a row starts loading it, so the click feels instant. */
  onHover: (s: Selection) => void;
  /** Shows the file in the explorer, opening the panel if it's hidden. */
  onRevealInExplorer: (path: string) => void;
  /** History, filtered to this file's commits. */
  onShowHistory: (path: string) => void;
  /** The files' modified times, while sorting by them. */
  mtimes: Mtimes | null;
  /** For the empty state: the repo's name, its last commit, and the way to the other views. */
  repoName: string;
  lastCommit: Commit | null;
  onShowView: (view: "explorer" | "history") => void;
}

// Row and NestedRow are h-[26px].
const ROW_HEIGHT = 26;

const SECTION_OF: Record<Change["kind"], string> = { conflict: "Conflicts", staged: "Staged", unstaged: "Changes" };

export function ChangesPanel({ status: full, activeKey, onOpen, onHover, onRevealInExplorer, onShowHistory, mtimes, repoName, lastCommit, onShowView }: Props) {
  const filter = useListFilter("git", "Filter changed files");
  const filtering = !!filter.needle;
  const view = changesView.use();
  const closed = closedFolders.use();
  // Each list in the order shown (by name or newest first, as a tree or not), which ranges and ↑/↓ follow.
  const status = useMemo(
    () => ordered(filtering ? filtered(full, (f) => filter.matches(f.path, f.oldPath)) : full, view, mtimes),
    // filter.matches follows the needle.
    [full, filter.needle, view, mtimes],
  );
  const all = changeList(status);
  const index = new Map(all.map((c, i) => [selectionKey(c), i]));
  const firstOfPath = new Map<string, Change>();
  for (const c of all) if (!firstOfPath.has(c.file.path)) firstOfPath.set(c.file.path, c);
  // A picked file that got staged or unstaged is found in its new list, like its tab.
  const here = (c: Change): Change | undefined => all[index.get(selectionKey(c)) ?? -1] ?? firstOfPath.get(c.file.path);
  const active = activeKey === null ? undefined : all[index.get(activeKey) ?? -1];

  // The rows each list shows: its files, or in the tree view its folders and the files of open ones.
  const listed = useMemo(() => {
    const of = (kind: Change["kind"], list: FileChange[]) => itemsOf(kind, list, view, mtimes, closed);
    return { conflict: of("conflict", status.conflicted), staged: of("staged", status.staged), unstaged: of("unstaged", status.unstaged) };
  }, [status, view, mtimes, closed]);
  const keyOf = (it: Item) => (it.type === "folder" ? it.key : selectionKey(it));
  // What ↑/↓ go along: the rows shown, but not nested repositories, which can't be picked.
  const nav = (["conflict", "staged", "unstaged"] as const).flatMap((kind) => listed[kind].filter((it) => it.type === "folder" || !it.file.nested));
  const navKeys = nav.map(keyOf);
  const navIndex = new Map(navKeys.map((k, i) => [k, i]));
  const shownFiles = navKeys.flatMap((k) => (index.has(k) ? [all[index.get(k)!]] : []));
  const folderRows = (it: Item & { type: "folder" }): Change[] => it.files.filter((f) => !f.nested).map((file) => ({ kind: it.kind, file }));

  // Opening a file in a closed folder (J/K, a tab) opens the folders around it. Once per file and
  // view: the panel runs this again on each show, and a folder closed around the open file stays closed.
  const opened = useRef("");
  useEffect(() => {
    const at = `${activeKey}\0${view.tree}`;
    if (!view.tree || !active || opened.current === at) return;
    opened.current = at;
    for (const p of foldersOf(active.file.path)) toggleFolder(folderKey(active.kind, p), true);
    // Not on `active`, a new object each status.
  }, [activeKey, view.tree]);

  // Rows picked with ⌘/⇧ around `focus`, the file the open tab was on. Once the tab moves to
  // another file (a plain click, J/K), the selection is just the open row again.
  const [picked, setPicked] = useState<{ rows: Change[]; anchor: Change; focus: string } | null>(null);
  const stale = !!picked && !!active && active.file.path !== picked.focus;
  const [listFocused, setListFocused] = useState(false);
  useEffect(() => {
    if (stale) setPicked(null);
  }, [stale]);
  const selected = new Map<string, Change>();
  for (const c of picked && !stale ? picked.rows : active ? [active] : []) {
    const row = here(c);
    if (row) selected.set(selectionKey(row), row);
  }
  const anchor = (picked && !stale && here(picked.anchor)) || active;
  const selectedOf: Record<Change["kind"], Change[]> = { conflict: [], staged: [], unstaged: [] };
  for (const c of selected.values()) selectedOf[c.kind].push(c);
  /** What an action on a row covers: the selected rows of its kind if it's selected, else just the row. */
  const targets = (c: Change) => (selected.has(selectionKey(c)) ? selectedOf[c.kind] : [c]);

  const range = (from: Change, to: Change) => rangeOf(shownFiles, from, to, selectionKey);

  // ⌘-click toggles a row, ⇧-click picks the range from the anchor. The open tab follows the clicked row either way.
  const pick = (c: Change, e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }) => {
    if (primaryKey(e)) setPicked({ rows: toggled([...selected.values()], c, selectionKey), anchor: c, focus: c.file.path });
    else if (e.shiftKey && anchor) setPicked({ rows: range(anchor, c), anchor, focus: c.file.path });
    else setPicked(null);
    onOpen(c);
  };

  const submodules = useSubmodules(full);

  const total = changeList(full);
  const { add, del } = sumLines(total.map((c) => c.file));

  // A row that left (the agent staged or reverted the file) holding focus passes the keyboard's
  // focus to the row now in its place. Its tab follows the file.
  const list = useRef<HTMLDivElement>(null);
  const lostFocus = useRef<string | null>(null);
  const shown = useRef(all);
  // A row to focus once it renders: a long list renders only what's near the screen.
  const [reach, setReach] = useState<string | null>(null);
  const rowEl = (key: string) => list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`);
  const focusKey = (key: string) => {
    const el = rowEl(key);
    if (!el) return setReach(key);
    el.focus();
    el.scrollIntoView({ block: "nearest" });
  };
  useLayoutEffect(() => {
    // In a closed section: the list's first row, so ↑/↓ still work. Nothing at all: the panel, not the page.
    const focusRow = (to: Change | undefined) => {
      const el = to && rowEl(selectionKey(to));
      if (el) return el.focus();
      if (to && !collapsedSections.get().includes(SECTION_OF[to.kind])) return setReach(selectionKey(to));
      const first = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])].find((r) => index.has(r.dataset.row ?? ""));
      if (first) first.focus();
      else focusPanel("git");
    };
    if (reach !== null) {
      setReach(null);
      const el = rowEl(reach);
      if (el) {
        el.focus();
        el.scrollIntoView({ block: "nearest" });
      } else focusRow(undefined);
    }

    const before = shown.current;
    const lost = lostFocus.current;
    shown.current = all;
    lostFocus.current = null;
    const from = lost !== null && !index.has(lost) ? lost : null;
    const was = from === null ? undefined : before.find((c) => selectionKey(c) === from);
    if (!was || from === null) return;
    const key = rowInPlace(before.filter((c) => c.kind === was.kind).map(selectionKey), index, from);
    const other = was.kind === "staged" ? "unstaged" : "staged";
    const to = key === undefined ? (all.find((c) => c.kind === other) ?? all[0]) : all[index.get(key) ?? -1];
    if (lastInputWasKey()) focusRow(to);
  });

  // One tab stop for the whole list (the active row), so Tab reaches its actions, not every row.
  const tabStop = activeKey !== null && navIndex.has(activeKey) ? activeKey : (navKeys[0] ?? null);

  // ↑/↓ (Home/End, PageUp/PageDown) from a focused row (clicking one focuses it), ⇧ to extend the
  // selection, ⌘A (git.selectAllChanges) for all of it, Esc to let it go; ↵ keeps the preview tab, Space opens it like a
  // click, → goes to its code, ⇧F10 opens its menu. The other lists share the moves through useListNav.
  const onListKey = (e: React.KeyboardEvent) => {
    const key = e.target instanceof HTMLElement ? e.target.dataset.row : undefined;
    const i = key === undefined ? -1 : (navIndex.get(key) ?? -1);
    if (key === undefined || i < 0) return;
    const item = nav[i];
    // Undefined on a folder.
    const cur: Change | undefined = all[index.get(key) ?? -1];
    if (matchesCommand("git.selectAllChanges", e.nativeEvent)) {
      e.preventDefault();
      const first = cur ?? active ?? all[0];
      if (!first) return;
      setPicked({ rows: all, anchor: anchor ?? first, focus: (active ?? first).file.path });
      if (!active) onOpen(first);
      return;
    }
    if (e.altKey || e.ctrlKey) return;
    const move = e.metaKey ? null : moveTarget(e.key, i, nav.length, pageOf(e.target as HTMLElement));
    // A folder's row: the nearest one above that is less deep.
    const parent = (): Item | undefined =>
      item.depth
        ? nav
            .slice(0, i)
            .reverse()
            .find((it) => it.type === "folder" && it.depth < item.depth!)
        : undefined;
    if (isMenuKey(e)) openRowMenu(e.target as HTMLElement);
    else if (e.key === "Escape") {
      // Only when there's a selection to drop; otherwise Esc isn't ours to take.
      if (!picked || stale) return;
      setPicked(null);
    } else if (e.metaKey) return;
    else if (move !== null) {
      // A focused row that isn't open yet (Tab into a list with nothing open) opens first.
      const toKey = cur && key !== activeKey ? key : navKeys[move];
      const to: Change | undefined = all[index.get(toKey) ?? -1];
      // A folder takes focus only; ⇧ keeps the selection as it is.
      if (!to) focusKey(toKey);
      else {
        const from = anchor ?? cur ?? to;
        if (e.shiftKey) setPicked({ rows: range(from, to), anchor: from, focus: to.file.path });
        else setPicked(null);
        onOpen(to);
      }
    } else if (e.shiftKey) return;
    else if (item.type === "folder") {
      const closedKey = folderKey(item.kind, item.path);
      if (e.key === "Enter" || e.key === " ") toggleFolder(closedKey);
      else if (e.key === "ArrowRight") {
        if (!item.open) toggleFolder(closedKey, true);
        else if (navKeys[i + 1]) focusKey(navKeys[i + 1]);
      } else if (e.key === "ArrowLeft") {
        const up = parent();
        if (item.open) toggleFolder(closedKey, false);
        else if (up) focusKey(keyOf(up));
      } else return;
    } else if (!cur) return;
    else if (e.key === "ArrowRight") {
      if (key !== activeKey) onOpen(cur);
      focusPanel("code");
    } else if (e.key === "ArrowLeft") {
      const up = parent();
      if (!up) return;
      focusKey(keyOf(up));
    } else if (e.key === "Enter") onOpen(cur, true);
    else if (e.key === " ") pick(cur, e);
    else return;
    e.preventDefault();
  };

  const row = (it: Item & { type: "file" }) => {
    const sel: Change = { kind: it.kind, file: it.file };
    const key = selectionKey(sel);
    const rows = targets(sel);
    return (
      <Row
        key={key}
        sel={sel}
        active={activeKey === key}
        selected={selected.has(key)}
        dim={!listFocused && activeKey !== key}
        tabStop={tabStop === key}
        onClick={(e) => pick(sel, e)}
        onOpen={onOpen}
        onHover={onHover}
        lostFocus={lostFocus}
        depth={it.depth}
        label={it.name}
        menu={() => (
          <ChangeRowMenu
            sel={sel}
            rows={rows}
            root={status.root}
            onOpen={onOpen}
            onShowHistory={onShowHistory}
            onRevealInExplorer={onRevealInExplorer}
          />
        )}
      />
    );
  };

  const folderRow = (it: Item & { type: "folder" }) => {
    const rows = folderRows(it);
    return (
      <FolderRow
        key={it.key}
        rowKey={it.key}
        path={it.path}
        label={it.label}
        depth={it.depth}
        open={it.open}
        count={it.files.length}
        tabStop={tabStop === it.key}
        onToggle={() => toggleFolder(folderKey(it.kind, it.path))}
        // Its files left (staged, say): focus goes on as from the first of them.
        lostFocus={{ ref: lostFocus, as: rows[0] ? selectionKey(rows[0]) : it.key }}
        menu={() => (
          <FolderRowMenu path={it.path} root={status.root} onRevealInExplorer={onRevealInExplorer} />
        )}
      />
    );
  };

  /** A section's rows; with thousands, only those near the screen (and the open, tab-stop and `reach` rows). */
  const rowsOf = (items: Item[], title: string) => {
    const keep = [activeKey, tabStop, reach].map((k) => items.findIndex((it) => keyOf(it) === k));
    const render = (it: Item) => (it.type === "folder" ? folderRow(it) : it.file.nested ? <NestedRow key={it.file.path} file={it.file} depth={it.depth} label={it.name} /> : row(it));
    return (
      <div role="tree" aria-label={title} aria-multiselectable>
        <Windowed count={items.length} height={ROW_HEIGHT} keep={keep} render={(i) => render(items[i])} />
      </div>
    );
  };

  const conflicts = status.conflicted.length > 0 && (
    <Section
      title="Conflicts"
      count={status.conflicted.length}
      tone="text-conflict"
    >
      {rowsOf(listed.conflict, "Conflicts")}
    </Section>
  );
  const staged = status.staged.length > 0 && (
    <Section
      title="Staged"
      count={status.staged.length}
      action={<SectionBtn onClick={() => onOpen({ kind: "changes", list: "staged" }, true)}>Open All</SectionBtn>}
    >
      {rowsOf(listed.staged, "Staged")}
    </Section>
  );
  const changes = status.unstaged.length > 0 && (
    <Section
      title="Changes"
      count={status.unstaged.length}
      action={<SectionBtn onClick={() => onOpen({ kind: "changes", list: "unstaged" }, true)}>Open All</SectionBtn>}
    >
      {rowsOf(listed.unstaged, "Changes")}
    </Section>
  );
  const reviewNotes = useNotes().length > 0 && <ReviewNotes changes={all} onOpen={onOpen} />;
  const submoduleList = submodules.length > 0 && (
    <Section title="Submodules" count={submodules.length}>
      <SubmoduleList submodules={submodules} />
    </Section>
  );
  // In the list or, closed, below it: RepoPanes' way, so a closed section stays out of the way.
  const sections = ([
    ["Conflicts", conflicts],
    ["Staged", staged],
    ["Changes", changes],
    ["Review Notes", reviewNotes],
    ["Submodules", submoduleList],
  ] as [string, ReactNode][]).filter(([, s]) => s);
  const collapsed = collapsedSections.use();

  return (
    <div className="flex h-full flex-col">
      {filter.bar}
      {total.length > 0 && <ReviewSummary files={total.length} add={add} del={del} />}
      <div
        ref={list}
        onKeyDown={onListKey}
        // React focus events bubble out of portals too, so a row's open context menu still counts as the list.
        onFocus={() => setListFocused(true)}
        onBlur={(e) => setListFocused(e.currentTarget.contains(e.relatedTarget))}
        // The empty space below the rows lets go of the selection, like Finder.
        onClick={(e) => e.target === e.currentTarget && setPicked(null)}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-2 outline-none">
        {!all.length && !status.unstaged.length && (filter.needle ? <div className="px-4 py-6 text-center text-[12px] text-subtle">No changed files match.</div> : <NothingChanged repo={repoName} branch={full.branch} commit={lastCommit} onShowView={onShowView} />)}
        {sections.filter(([t]) => !collapsed.includes(t)).map(([t, s]) => <Fragment key={t}>{s}</Fragment>)}
      </div>
      {sections.some(([t]) => collapsed.includes(t)) && (
        <div className="shrink-0 border-t border-border [&>:last-child>:first-child]:border-b-0">
          {sections.filter(([t]) => collapsed.includes(t)).map(([t, s]) => <Fragment key={t}>{s}</Fragment>)}
        </div>
      )}
      {status.operation && (
        <div className="shrink-0 border-t border-border bg-panel px-3 py-2.5 text-[11.5px] text-muted-foreground">
          A {status.operation.kind} is in progress.
        </div>
      )}
    </div>
  );
}
