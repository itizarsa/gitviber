import type { Worktree } from "../api";
import { folderName } from "../path.ts";

/** Where a worktree sits, as short as it can be said: inside the main one, or beside it. */
export function shortPath(path: string, main: string) {
  if (path === main) return ".";
  if (path.startsWith(`${main}/`)) return path.slice(main.length + 1);
  const parent = main.slice(0, main.lastIndexOf("/"));
  if (parent && path.startsWith(`${parent}/`)) return `../${path.slice(parent.length + 1)}`;
  return path;
}

/** Worktree folders are named after their branch, "/" being a folder separator. */
export const folderForBranch = (branch: string) => branch.replaceAll("/", "-");

/**
 * A worktree as the top bar names it: its branch first, the name people know it by, and its
 * folder second, so one that no longer says what it holds (a "vault-tiers" on main) shows.
 * `folder` is null when it's only the branch's own name.
 */
export function worktreeName(w: Pick<Worktree, "path" | "branch" | "head" | "bare">) {
  const branch = w.branch ?? (w.bare ? "bare" : `detached @ ${w.head ?? "?"}`);
  const folder = folderName(w.path);
  return { branch, folder: folder === folderForBranch(branch) ? null : folder };
}

/** The worktree colors: OKLCH hues spread around the wheel, drawn at each theme's --tint-l and --tint-c. */
export const HUES = { red: 25, orange: 60, yellow: 100, green: 150, teal: 190, blue: 245, violet: 295, pink: 345 } as const;
export type Hue = keyof typeof HUES;
/** A worktree's color as the user set it; "none" turns the default off. */
export type HueChoice = Hue | "none";
export const HUE_NAMES = Object.keys(HUES) as Hue[];

// Own keys only: "toString" is `in` every object.
export const isHueChoice = (v: unknown): v is HueChoice => v === "none" || (typeof v === "string" && Object.hasOwn(HUES, v));

/**
 * A worktree's color: the one picked for it, else one its folder's name always gives. The main
 * worktree has none unless picked: it's the baseline the others stand out from.
 */
export function worktreeHue(w: Pick<Worktree, "path" | "main">, picked: Record<string, HueChoice>): Hue | null {
  const p = picked[w.path];
  if (p) return p === "none" ? null : p;
  if (w.main) return null;
  let h = 0x811c9dc5;
  for (const c of folderName(w.path)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return HUE_NAMES[(h >>> 0) % HUE_NAMES.length];
}

/**
 * The colors of one repo's worktrees, by path. A picked one stands; each other linked one takes
 * its name's hue unless one before it in `list` already has that, then the least used from there
 * on round the wheel: names that hash alike still get apart, until there are more than eight.
 */
export function worktreeHues(list: Pick<Worktree, "path" | "main">[], picked: Record<string, HueChoice>): Map<string, Hue | null> {
  const used = new Map<Hue, number>(HUE_NAMES.map((h) => [h, 0]));
  const take = (h: Hue) => used.set(h, used.get(h)! + 1);
  for (const w of list) {
    const p = picked[w.path];
    if (p && p !== "none") take(p);
  }
  const out = new Map<string, Hue | null>();
  for (const w of list) {
    const named = worktreeHue(w, picked);
    if (picked[w.path] || !named) {
      out.set(w.path, named);
      continue;
    }
    const start = HUE_NAMES.indexOf(named);
    let best = named;
    for (let k = 1; k < HUE_NAMES.length; k++) {
      const h = HUE_NAMES[(start + k) % HUE_NAMES.length];
      if (used.get(h)! < used.get(best)!) best = h;
    }
    take(best);
    out.set(w.path, best);
  }
  return out;
}

/** The CSS color of `hue`, `alpha` of it over what's behind. */
export const hueColor = (hue: Hue, alpha = 1) => `oklch(var(--tint-l) var(--tint-c) ${HUES[hue]}${alpha < 1 ? ` / ${alpha}` : ""})`;
