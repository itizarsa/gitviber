import assert from "node:assert/strict";
import { test } from "node:test";
import type { Worktree } from "../api/index.ts";
import { folderForBranch, hueColor, HUE_NAMES, HUES, isHueChoice, shortPath, worktreeHue, worktreeHues, worktreeName } from "./worktrees.ts";

test("short worktree paths", () => {
  const main = "/Users/me/code/app";
  assert.equal(shortPath(main, main), ".");
  assert.equal(shortPath(`${main}/.claude/worktrees/agent-1`, main), ".claude/worktrees/agent-1");
  assert.equal(shortPath("/Users/me/code/app-hotfix", main), "../app-hotfix");
  assert.equal(shortPath("/Volumes/x/app", main), "/Volumes/x/app");
  // A sibling whose name starts like the main one is not inside it.
  assert.equal(shortPath("/Users/me/code/app2", main), "../app2");
});

test("a worktree's color comes from its folder's name until one is picked", () => {
  const w = (path: string, main = false) => ({ path, main });
  const a = worktreeHue(w("/p/app.worktrees/fix-login"), {});
  assert.ok(a && a in HUES);
  // The same name anywhere is the same color: it's the name people know it by.
  assert.equal(worktreeHue(w("/q/other.worktrees/fix-login"), {}), a);
  const names = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"].map((n) => worktreeHue(w(`/p/x/${n}`), {}));
  assert.ok(new Set(names).size >= 4, "names spread over the colors");
  assert.equal(worktreeHue(w("/p/app", true), {}), null);
  assert.equal(worktreeHue(w("/p/app", true), { "/p/app": "teal" }), "teal");
  assert.equal(worktreeHue(w("/p/app.worktrees/fix-login"), { "/p/app.worktrees/fix-login": "none" }), null);
});

test("a stored color that isn't one of the hues is dropped, whatever the storage holds", () => {
  // Read back from localStorage: hand-edited, an older build's, or another key's leftovers.
  for (const v of ["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf", "Red", "", null, 3, {}]) assert.equal(isHueChoice(v), false, String(v));
  for (const v of [...Object.keys(HUES), "none"]) assert.equal(isHueChoice(v), true, v);
  for (const h of Object.keys(HUES) as (keyof typeof HUES)[]) assert.match(hueColor(h, 0.16), /^oklch\(var\(--tint-l\) var\(--tint-c\) \d+ \/ 0\.16\)$/);
});

test("same-named worktrees in two repos share a color until one is picked for either", () => {
  const a = { path: "/one/app.worktrees/fix-login", main: false };
  const b = { path: "/two/web.worktrees/fix-login", main: false };
  const picked = { [a.path]: "violet" as const };
  assert.equal(worktreeHue(a, picked), "violet");
  assert.equal(worktreeHue(b, picked), worktreeHue(b, {}));
});

test("one repo's worktrees get apart colors where their names hash alike, a pick still standing", () => {
  const w = (name: string) => ({ path: `/p/app.worktrees/${name}`, main: false });
  // Ten names, more than eight hues: the first eight are all different, then they repeat.
  const list = [{ path: "/p/app", main: true }, ...["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map(w)];
  const hues = worktreeHues(list, {});
  assert.equal(hues.get("/p/app"), null);
  const linked = list.slice(1).map((x) => hues.get(x.path)!);
  assert.equal(new Set(linked.slice(0, 8)).size, 8);
  assert.equal(new Set(linked).size, 8);
  // The first keeps its name's own hue; the same list always gives the same colors.
  assert.equal(linked[0], worktreeHue(list[1], {}));
  assert.deepEqual(worktreeHues(list, {}), hues);
  // A pick stands, and the others step around it.
  const picked = { [list[2].path]: linked[0], [list[3].path]: "none" as const };
  const again = worktreeHues(list, picked);
  assert.equal(again.get(list[2].path), linked[0]);
  assert.equal(again.get(list[3].path), null);
  assert.notEqual(again.get(list[1].path), linked[0]);
  assert.ok(HUE_NAMES.includes(again.get(list[1].path)!));
});

const wt = (over: Partial<Worktree>): Worktree => ({
  path: "/p/app",
  head: "abc1234",
  branch: "main",
  detached: false,
  bare: false,
  locked: false,
  lockReason: null,
  inUse: false,
  prunable: false,
  current: false,
  main: false,
  ...over,
});

test("a worktree is named by its branch, then its folder", () => {
  assert.deepEqual(worktreeName(wt({ path: "/p/app.worktrees/vault-tiers" })), { branch: "main", folder: "vault-tiers" });
  // A folder that only repeats the branch adds nothing; a slash in the branch is a dash in the folder.
  assert.deepEqual(worktreeName(wt({ path: "/p/app.worktrees/fix-login", branch: "fix-login" })), { branch: "fix-login", folder: null });
  assert.deepEqual(worktreeName(wt({ path: "/p/app.worktrees/feat-x", branch: "feat/x" })), { branch: "feat/x", folder: null });
  assert.equal(folderForBranch("feat/x/y"), "feat-x-y");
  assert.deepEqual(worktreeName(wt({ path: "/p/det", branch: null })), { branch: "detached @ abc1234", folder: "det" });
  assert.deepEqual(worktreeName(wt({ path: "/p/det", branch: null, head: null })), { branch: "detached @ ?", folder: "det" });
  assert.equal(worktreeName(wt({ path: "/p/x.git", branch: null, bare: true })).branch, "bare");
});

test("worktree names survive odd branches and folders", () => {
  // A folder that differs only by case is shown: it is a different name on a case-sensitive disk.
  assert.deepEqual(worktreeName(wt({ path: "/p/fix-login", branch: "Fix-Login" })), { branch: "Fix-Login", folder: "fix-login" });
  assert.deepEqual(worktreeName(wt({ path: "/p/ünï cödé", branch: "feat/ünï" })), { branch: "feat/ünï", folder: "ünï cödé" });
  // A trailing slash or a root path leaves the folder empty, never "undefined".
  assert.equal(worktreeName(wt({ path: "/p/app.worktrees/x/", branch: "x" })).folder, null);
  assert.equal(typeof worktreeName(wt({ path: "/", branch: "x" })).branch, "string");
  assert.deepEqual(worktreeName(wt({ path: "/p/det", branch: null, detached: true, head: null, bare: false })).branch, "detached @ ?");
});
