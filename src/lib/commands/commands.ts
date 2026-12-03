/**
 * Every keyboard command in one place, plus the pure chord logic (no DOM or React, so it
 * runs under node:test). A binding is a canonical chord string such as "shift+cmd+e" or
 * "alt+down": modifiers in ⌃⌥⇧⌘ order, then the key. Defaults follow VS Code where it has
 * an equivalent. When two commands share a chord, the one listed first here wins.
 */

import { REVEAL_LABEL } from "../platform.ts";

export const COMMANDS = [
  { id: "workbench.showCommands", title: "Command Palette", category: "General", keys: ["shift+cmd+p"] },
  { id: "workbench.quickOpen", title: "Open File", category: "General", keys: ["cmd+p"] },
  { id: "workbench.openChange", title: "Open Changed File", category: "General", keys: [] },
  { id: "workbench.openSettings", title: "Open Settings", category: "General", keys: ["cmd+,"] },
  // Holding ⌘ alone shows it too (ShortcutOverlay).
  { id: "workbench.shortcutOverlay", title: "Show Shortcut Overlay", category: "General", keys: ["cmd+/"] },
  { id: "file.openRepo", title: "Add Folder", category: "General", keys: ["cmd+o"] },
  { id: "window.reload", title: "Reload Window", category: "General", keys: ["shift+cmd+r"] },
  // The file watcher refreshes on its own; this is for changes it can't see.
  { id: "repo.refresh", title: "Refresh", category: "General", keys: [] },
  { id: "tab.close", title: "Close Tab", category: "General", keys: ["cmd+w"] },
  // The file open in the file view, typed into (lib/editor/edits).
  { id: "file.save", title: "Save", category: "General", keys: ["cmd+s"] },
  { id: "file.reveal", title: REVEAL_LABEL, category: "General", keys: [] },
  { id: "file.revealInExplorer", title: "Reveal in Explorer View", category: "General", keys: [] },
  // The app last picked under "Open in"; the list of apps until there is one.
  { id: "file.openIn", title: "Open in External App", category: "General", keys: ["shift+cmd+o"] },
  // ⌘1–⌘9 pick tabs, as in browsers. Listed before the tabs, so a user who bound ⌘1 here keeps it.
  // Explorer, Search, Changes, History, Stashes; Search isn't a tab, but keeps ⌃2.
  { id: "view.explorer", title: "Show Explorer", category: "View", keys: ["ctrl+1"] },
  { id: "view.search", title: "Show Search", category: "View", keys: ["ctrl+2"] },
  { id: "view.changes", title: "Focus Changes", category: "View", keys: ["ctrl+3"] },
  { id: "view.history", title: "Focus History", category: "View", keys: ["ctrl+4"] },
  { id: "view.stashes", title: "Show Stashes", category: "View", keys: ["ctrl+5"] },
  // ⌘F is Find, which searches the history list too while focus is there.
  { id: "history.search", title: "Search History", category: "View", keys: ["alt+cmd+f"] },
  { id: "view.toggleSidebar", title: "Toggle Sidebar", category: "View", keys: ["cmd+b"] },
  // Settings → Appearance → Sidebar position, from the palette or the View menu.
  { id: "view.moveSidebar", title: "Move Sidebar Left / Right", category: "View", keys: ["alt+cmd+b"] },
  { id: "view.focusGitPanel", title: "Focus Git Panel", category: "View", keys: ["shift+cmd+g"] },
  { id: "view.focusCode", title: "Focus Code View", category: "View", keys: ["cmd+e"] },
  // The id is from when it only showed the panel; kept so a user's binding for it still applies.
  { id: "view.showExplorer", title: "Focus Explorer", category: "View", keys: ["shift+cmd+e"] },
  { id: "view.focusNextPanel", title: "Focus Next Panel", category: "View", keys: ["f6"] },
  { id: "view.focusPrevPanel", title: "Focus Previous Panel", category: "View", keys: ["shift+f6"] },
  { id: "view.zoomIn", title: "Zoom In", category: "View", keys: ["cmd+=", "shift+cmd+="] },
  { id: "view.zoomOut", title: "Zoom Out", category: "View", keys: ["cmd+-"] },
  { id: "view.zoomReset", title: "Reset Zoom", category: "View", keys: ["cmd+0"] },
  { id: "tab.goto1", title: "Go to Tab 1", category: "Tabs", keys: ["cmd+1"] },
  { id: "tab.goto2", title: "Go to Tab 2", category: "Tabs", keys: ["cmd+2"] },
  { id: "tab.goto3", title: "Go to Tab 3", category: "Tabs", keys: ["cmd+3"] },
  { id: "tab.goto4", title: "Go to Tab 4", category: "Tabs", keys: ["cmd+4"] },
  { id: "tab.goto5", title: "Go to Tab 5", category: "Tabs", keys: ["cmd+5"] },
  { id: "tab.goto6", title: "Go to Tab 6", category: "Tabs", keys: ["cmd+6"] },
  { id: "tab.closeOthers", title: "Close Other Tabs", category: "Tabs", keys: ["alt+cmd+t"] },
  { id: "tab.closeLeft", title: "Close Tabs to the Left", category: "Tabs", keys: [] },
  { id: "tab.closeRight", title: "Close Tabs to the Right", category: "Tabs", keys: [] },
  { id: "tab.closeAll", title: "Close All Tabs", category: "Tabs", keys: [] },
  { id: "tab.reopenClosed", title: "Reopen Closed Tab", category: "Tabs", keys: ["shift+cmd+t"] },
  { id: "tab.goto7", title: "Go to Tab 7", category: "Tabs", keys: ["cmd+7"] },
  { id: "tab.goto8", title: "Go to Tab 8", category: "Tabs", keys: ["cmd+8"] },
  { id: "tab.last", title: "Go to Last Tab", category: "Tabs", keys: ["cmd+9"] },
  // ⌘←/⌘→ skip text fields (see runsWhileTyping); ⇧⌘] shows in the menu as it works everywhere.
  { id: "tab.next", title: "Next Tab", category: "Tabs", keys: ["shift+cmd+]", "cmd+right", "ctrl+tab"] },
  { id: "tab.prev", title: "Previous Tab", category: "Tabs", keys: ["shift+cmd+[", "cmd+left", "ctrl+shift+tab"] },
  { id: "tab.moveLeft", title: "Move Tab Left", category: "Tabs", keys: ["alt+left"], local: "the tab strip" },
  { id: "tab.moveRight", title: "Move Tab Right", category: "Tabs", keys: ["alt+right"], local: "the tab strip" },
  { id: "review.nextFile", title: "Next Changed File", category: "Review", keys: ["j"] },
  { id: "review.prevFile", title: "Previous Changed File", category: "Review", keys: ["k"] },
  // Changes then lists the branch's commits and uncommitted work since it left the default branch.
  { id: "review.branch", title: "Review Branch Against Base", category: "Review", keys: [] },
  // Every file of a Changes list in one scroll (the branch's while Changes reviews it).
  { id: "review.openAll", title: "Open All Changes", category: "Review", keys: [] },
  { id: "review.openAllStaged", title: "Open All Staged Changes", category: "Review", keys: [] },
  { id: "review.openAllBranch", title: "Open All Branch Changes", category: "Review", keys: [] },
  // From a file of a commit or a comparison on show: every file of it in one scroll.
  { id: "review.openAllCommit", title: "Open All Changes in This Commit", category: "Review", keys: [] },
  { id: "review.openAllComparison", title: "Open All Changes in This Comparison", category: "Review", keys: [] },
  // On the selected lines of the diff or file on show, else the cursor's (lib/review/notes).
  { id: "review.addNote", title: "Add Review Note", category: "Review", keys: ["c"] },
  { id: "review.copyNotes", title: "Copy Review Notes as Prompt", category: "Review", keys: [] },
  { id: "diff.nextChange", title: "Next Change", category: "Diff", keys: ["f7", "alt+down"] },
  { id: "diff.prevChange", title: "Previous Change", category: "Diff", keys: ["shift+f7", "alt+up"] },
  { id: "diff.toggleSplit", title: "Toggle Unified / Split", category: "Diff", keys: ["alt+s"] },
  { id: "diff.toggleCollapse", title: "Toggle Collapse Unchanged", category: "Diff", keys: ["alt+c"] },
  { id: "diff.toggleWhitespace", title: "Toggle Ignore Whitespace", category: "Diff", keys: ["alt+w"] },
  { id: "editor.toggleWrap", title: "Toggle Word Wrap", category: "Editor", keys: ["alt+z"], inEditor: true },
  { id: "editor.toggleBlame", title: "Toggle Blame", category: "Editor", keys: [] },
  { id: "editor.fontZoomIn", title: "Increase Code Font Size", category: "Editor", keys: ["alt+cmd+="] },
  { id: "editor.fontZoomOut", title: "Decrease Code Font Size", category: "Editor", keys: ["alt+cmd+-"] },
  { id: "editor.fontZoomReset", title: "Reset Code Font Size", category: "Editor", keys: ["alt+cmd+0"] },
  // Searches where focus is (lib/ui/find). Monaco's own ⌘F is taken off (monaco.ts), so this is the only key for its find.
  { id: "editor.find", title: "Find", category: "General", keys: ["cmd+f"] },
  { id: "search.findInFiles", title: "Find in Files", category: "General", keys: ["shift+cmd+f"] },
  // Where the name, import or path under the cursor is defined; ⌘-click does the same (lib/editor/definitions).
  { id: "editor.goToDefinition", title: "Go to Definition", category: "Editor", keys: ["f12", "cmd+enter"], local: "the code view" },
  { id: "editor.peekDefinition", title: "Peek Definition", category: "Editor", keys: ["alt+f12"], local: "the code view" },
  // Where it's used; ⌘-click on a definition itself does the same.
  { id: "editor.goToReferences", title: "Go to References", category: "Editor", keys: ["shift+f12"], local: "the code view" },
  { id: "media.zoomIn", title: "Zoom In Image", category: "Editor", keys: ["=", "shift+="], local: "the image view" },
  { id: "media.zoomOut", title: "Zoom Out Image", category: "Editor", keys: ["-"], local: "the image view" },
  { id: "media.fit", title: "Fit Image", category: "Editor", keys: ["0"], local: "the image view" },
  { id: "explorer.rename", title: "Rename File", category: "Explorer", keys: ["f2"], local: "the explorer" },
  { id: "explorer.delete", title: "Delete File", category: "Explorer", keys: ["cmd+backspace"], local: "the explorer" },
  // The Compare screen: any two branches, tags or commits against each other.
  { id: "git.compareBranches", title: "Compare Branches…", category: "Git", keys: [] },
  // The top bar's checkout menu: another checkout of the repo, or another branch in this one.
  { id: "git.switchWorktree", title: "Pick Checkout or Branch…", category: "Git", keys: [] },
  // Local: only `local` listens for it.
  { id: "git.selectAllChanges", title: "Select All Changes", category: "Git", keys: ["cmd+a"], local: "the changes list" },
  // Where "/" takes ⇧ (Turkish, German ⇧7).
  { id: "history.find", title: "Find in History", category: "Git", keys: ["/", "shift+/"], local: "the history list" },
  { id: "project.forget", title: "Remove from Projects", category: "General", keys: ["backspace", "delete"], local: "the project list" },
] as const satisfies readonly {
  id: string;
  title: string;
  category: string;
  keys: readonly string[];
  /** Where it listens, for a command only one place handles. */
  local?: string;
  outsideText?: boolean;
  /** Runs in a file being edited too, where its ⌥ key would type a symbol: VS Code's editor keys win there (runsInEditor). */
  inEditor?: boolean;
  /** Held down, it runs once: each run changes what the next one would act on. */
  noRepeat?: boolean;
}[];

export type CommandId = (typeof COMMANDS)[number]["id"];
export type Command = (typeof COMMANDS)[number];
export type Overrides = Record<string, string[]>;

export const isCommandId = (id: string): id is CommandId => COMMANDS.some((c) => c.id === id);

/** macOS handles these before the page sees them (quit, hide, minimize, cycle windows, screenshots). */
const MAC_RESERVED = ["cmd+q", "cmd+h", "alt+cmd+h", "cmd+m", "cmd+`", "shift+cmd+3", "shift+cmd+4", "shift+cmd+5"];

/** Whether macOS takes a chord before the page sees it. */
export const isReserved = (chord: string) => MAC_RESERVED.includes(chord);

const MODS = ["ctrl", "alt", "shift", "cmd"] as const;

const NAMED_KEYS: Record<string, string> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Enter: "enter",
  Escape: "escape",
  Tab: "tab",
  " ": "space",
  Backspace: "backspace",
  Delete: "delete",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
  // "+" can't be a token (it's the separator); every layout's plus key means zoom in anyway.
  "+": "=",
  // ⇧⌘] types "}"; named by its key, as menus show it.
  "{": "[",
  "}": "]",
};

/** US names for physical keys, the last resort when ⌥ hid the character. */
const CODE_KEYS: Record<string, string> = {
  Equal: "=",
  Minus: "-",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backquote: "`",
  IntlBackslash: "§",
};

/** The parts of a KeyboardEvent used here (spelled out so tests need no DOM). */
export type KeyLike = { key: string; code: string; altKey: boolean; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean };

// What each physical key types on the user's layout, learned from plain key presses. macOS
// turns ⌥+key into a symbol (⌥S → ß, German ⌥Z → Ω), so ⌥ chords map back through this.
const layout = new Map<string, string>();

const printable = (k: string) => [...k].length === 1 && k !== " ";
// ⌥ output that is still plain ASCII (German ⌥L → @) is taken as typed.
const plainAscii = (k: string) => /^[\x21-\x7e]$/.test(k);

function keyToken(e: KeyLike): string | null {
  if (NAMED_KEYS[e.key]) return NAMED_KEYS[e.key];
  if (/^F\d{1,2}$/.test(e.key)) return e.key.toLowerCase();
  if (!e.altKey && printable(e.key)) {
    const k = e.key.toLowerCase();
    if (!e.shiftKey) layout.set(e.code, k);
    return k;
  }
  if (plainAscii(e.key)) return e.key.toLowerCase();
  // ⌥ produced a symbol or a dead key: fall back to what that key types without ⌥.
  return unmodified(e);
}

/** What the key types without ⌥. */
function unmodified(e: KeyLike): string | null {
  if (layout.has(e.code)) return layout.get(e.code)!;
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
  return CODE_KEYS[e.code] ?? null;
}

/** The canonical chord for a key event, or null for a lone modifier or an unknown key. */
export function eventChord(e: KeyLike): string | null {
  if (["Meta", "Control", "Alt", "Shift", "CapsLock", "Fn"].includes(e.key)) return null;
  const key = keyToken(e);
  if (!key) return null;
  const held = { cmd: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey };
  return [...MODS.filter((m) => held[m]), key].join("+");
}

/**
 * What a key event may mean: the chord as typed, then for a ⌘ or ⌃ chord on a punctuation key the
 * chord a US keyboard names it, so a default like ⌃` stays on that key where the layout types
 * something else there. Letters and digits only count as typed (German ⌘Y, the US Z key, must not
 * run ⌘Z), and so do keys without ⌘ or ⌃: they type, and "?" is not "/".
 */
export function eventChords(e: KeyLike): string[] {
  const chord = eventChord(e);
  if (!chord || !(e.metaKey || e.ctrlKey)) return chord ? [chord] : [];
  const mods = chord.split("+").slice(0, -1);
  const chords = [chord];
  // ⌥ can still type ASCII: German ⌥L is @, and WebKit reports US ⌥⌘N (the dead key) as "~".
  // A default like ⌥⌘N names the key itself.
  const own = e.altKey && plainAscii(e.key) ? unmodified(e) : null;
  if (own) chords.push([...mods, own].join("+"));
  const us = CODE_KEYS[e.code];
  if (us) chords.push([...mods, us].join("+"));
  return [...new Set(chords)];
}

/** Canonical form of a stored chord, or null when it has unknown or repeated modifiers. */
export function canonical(chord: string): string | null {
  const parts = chord.toLowerCase().split("+");
  const key = parts.pop();
  if (!key || parts.some((p) => !(MODS as readonly string[]).includes(p)) || new Set(parts).size !== parts.length) return null;
  return [...MODS.filter((m) => parts.includes(m)), key].join("+");
}

/** Keeps only overrides of known commands whose chords all parse; the rest fall back to defaults. */
export function cleanOverrides(raw: unknown): Overrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Overrides = {};
  for (const [id, keys] of Object.entries(raw)) {
    if (!isCommandId(id) || !Array.isArray(keys)) continue;
    const parsed = keys.map((k) => (typeof k === "string" ? canonical(k) : null));
    if (parsed.every((k) => k !== null)) out[id] = parsed as string[];
  }
  return out;
}

export function bindingsFor(id: CommandId, overrides: Overrides): readonly string[] {
  return overrides[id] ?? COMMANDS.find((c) => c.id === id)!.keys;
}

/** The global command a chord runs: the first listed one bound to it. */
export function commandFor(chord: string, overrides: Overrides): Command | undefined {
  return COMMANDS.find((c) => !("local" in c) && bindingsFor(c.id, overrides).includes(chord));
}

/**
 * Whether a chord still runs its command while focus is in a text field. Letters
 * and ⌥ chords type characters there, ⌃+letter edits the line (⌃A, ⌃K), and ⌘-arrows move the
 * cursor to the line's ends. Other ⌘ chords, ⌃ with anything else (⌃Tab, ⌃1) and F-keys are free.
 */
export function runsWhileTyping(chord: string, command: Command): boolean {
  if ("outsideText" in command) return false;
  const mods = chord.split("+");
  const key = mods.pop()!;
  if (mods.includes("cmd")) return !["left", "right", "up", "down"].includes(key);
  if (mods.includes("ctrl")) return !/^[a-z]$/.test(key);
  return /^f\d+$/.test(key) && !mods.includes("alt");
}

/**
 * Whether a chord runs its `inEditor` command in a file being edited, where `typed` is what its key
 * types. A letter of the user's alphabet stays typed (Polish ⌥Z is ż); a symbol (US ⌥Z is Ω) doesn't.
 */
export function runsInEditor(chord: string, command: Command, typed?: string): boolean {
  return "inEditor" in command && /\b(alt|ctrl|cmd)\+/.test(chord) && !(typed && /^\p{Script=Latin}$/u.test(typed));
}

const GLYPHS: Record<string, string> = {
  ctrl: "⌃",
  alt: "⌥",
  shift: "⇧",
  cmd: "⌘",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
  enter: "↵",
  escape: "⎋",
  tab: "⇥",
  backspace: "⌫",
  delete: "⌦",
  space: "Space",
  pageup: "PgUp",
  pagedown: "PgDn",
  home: "Home",
  end: "End",
  "-": "−",
};

/** ⇧⌘E: one argument, so it can go straight into `.map`. */
export const formatChord = (chord: string) => chordKeys(chord).join("");

/** A chord's keys one by one, as keycaps show them: ⇧ ⌘ E. */
export const chordKeys = (chord: string) => chord.split("+").map((p) => GLYPHS[p] ?? p.toUpperCase());
