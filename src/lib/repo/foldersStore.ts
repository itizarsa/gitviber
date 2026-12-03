import { homeDir } from "@tauri-apps/api/path";
import { useEffect } from "react";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { api, type Folder, type RepoCheckouts } from "../api";
import { createStore } from "../store";
import { isRecord, putRecent, readJson } from "../storage";
import { repoPaths } from "./folders";

// The sidebar's folders and each repo's checkouts, outside the workspace: it remounts for each
// repo opened, and the list shouldn't blank and reload on every click.
export const foldersStore = createStore<Folder[]>([]);
/** By the repo path a folder lists; null when git couldn't read it. */
export const checkoutsStore = createStore<Record<string, RepoCheckouts | null>>({});

let loadedFor: string | null = null;
let loading = 0;

/** Lists `paths` again, then every repo's checkouts. */
export async function loadFolders(paths: string[]) {
  const seq = ++loading;
  loadedFor = paths.join("\n");
  const list = await api.folders(paths).catch(() => null);
  if (!list || seq !== loading) return;
  foldersStore.set(list);
  await refreshCheckouts(repoPaths(list));
}

/** Loads them once per list of folders: a remount with the same list keeps what's there. */
export function useFolders(paths: string[]) {
  const key = paths.join("\n");
  useEffect(() => {
    if (key !== loadedFor) void loadFolders(paths);
  }, [key]);
}

export async function refreshCheckouts(paths: string[]) {
  if (!paths.length) return;
  const got = await api.repoCheckouts(paths).catch(() => null);
  if (!got) return;
  checkoutsStore.set({ ...checkoutsStore.get(), ...Object.fromEntries(paths.map((p, i) => [p, got[i]])) });
}

/** The rows of the repo whose main folder is `main`, after its status changed. */
export function refreshRepo(main: string) {
  const all = checkoutsStore.get();
  const paths = Object.keys(all).filter((p) => p === main || all[p]?.main === main);
  return refreshCheckouts(paths.length ? paths : [main]);
}

// The checkout each repo was last shown in, by its main folder: clicking its row opens that one.
const CHECKOUT_KEY = "gitviber.checkouts";
const MAX = 200;
export function rememberedCheckout(main: string): string | undefined {
  const v = readJson(CHECKOUT_KEY, {}, isRecord)[main];
  return typeof v === "string" ? v : undefined;
}
export function rememberCheckout(main: string, path: string) {
  putRecent(CHECKOUT_KEY, main, path, MAX);
}

/** The home folder, for showing paths under it as ~; null until Tauri says (always, in the browser-only fixture). */
export function useHome() {
  return useAsyncValue(
    async () => {
      try {
        return await homeDir();
      } catch {
        return null;
      }
    },
    [],
    null as string | null,
  );
}
