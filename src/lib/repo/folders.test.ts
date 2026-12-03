import assert from "node:assert/strict";
import { test } from "node:test";
import type { Checkout, Folder, RepoCheckouts } from "../api/types.ts";
import { placeOf, repoPaths, rowInfo, shownCheckout, tilde, visibleFolders } from "./folders.ts";

const co = (path: string, changes: number | null, main = false): Checkout => ({ path, branch: "b", head: "abc", main, changes });
const repo = (main: string, ...rest: Checkout[]): RepoCheckouts => ({ main, checkouts: [co(main, 2, true), ...rest] });

test("a repo opens in the checkout last shown, else its main folder", () => {
  const rc = repo("/r", co("/wt/a", 0), co("/wt/b", 3));
  assert.equal(shownCheckout(rc, "/wt/a")?.path, "/wt/a");
  assert.equal(shownCheckout(rc, undefined)?.path, "/r");
  // A remembered worktree that was removed falls back to the main folder.
  assert.equal(shownCheckout(rc, "/wt/gone")?.path, "/r");
  assert.equal(shownCheckout(null, "/r"), undefined);
});

test("a row counts its shown checkout and the other checkouts with changes", () => {
  const rc = repo("/r", co("/wt/a", 0), co("/wt/b", 3), co("/wt/c", null));
  assert.deepEqual({ ...rowInfo(rc, undefined), shown: undefined }, { shown: undefined, count: 2, more: 1 });
  const onB = rowInfo(rc, "/wt/b");
  assert.equal(onB.count, 3);
  assert.equal(onB.more, 1, "the main folder's 2 changes");
  const clean = rowInfo(repo("/s"), undefined);
  assert.equal(clean.more, 0);
  assert.deepEqual(rowInfo(undefined, undefined), { shown: undefined, count: 0, more: 0 });
});

const home: Folder = { path: "/h", exists: true, repo: true, repos: ["/h/a", "/h/b"] };
const plain: Folder = { path: "/code", exists: true, repo: false, repos: ["/code/x", "/h/a"] };

test("a repo added on its own is shown once, under the folder that holds it", () => {
  const alone: Folder = { path: "/h/a", exists: true, repo: true, repos: [] };
  const other: Folder = { path: "/z", exists: true, repo: true, repos: [] };
  assert.deepEqual(visibleFolders([alone, home, other]), [home, other]);
  // A repo folder with nested repos of its own stays: it's a home repo too.
  const homeToo: Folder = { ...alone, repos: ["/h/a/sub"] };
  assert.deepEqual(visibleFolders([homeToo, home]), [homeToo, home]);
});

test("repo paths list each repo once, a home folder first", () => {
  assert.deepEqual(repoPaths([home, plain]), ["/h", "/h/a", "/h/b", "/code/x"]);
});

test("a repo is placed in its folder, as the folder's own repo or one inside", () => {
  assert.deepEqual(placeOf([plain, home], {}, "/h"), { folder: home, home: true });
  assert.deepEqual(placeOf([home, plain], {}, "/h/a"), { folder: home, home: false });
  assert.deepEqual(placeOf([home, plain], {}, "/code/x"), { folder: plain, home: false });
  // A folder added by a linked worktree's path is still its repo's, by the main folder git names.
  const wt: Folder = { path: "/wt/feat", exists: true, repo: true, repos: [] };
  assert.deepEqual(placeOf([wt], { "/wt/feat": repo("/main") }, "/main"), { folder: wt, home: true });
  assert.equal(placeOf([home], {}, "/elsewhere"), null);
});

test("paths under the home folder show as ~", () => {
  assert.equal(tilde("/Users/me/repos/x", "/Users/me"), "~/repos/x");
  assert.equal(tilde("/Users/me", "/Users/me/"), "~");
  assert.equal(tilde("/Users/meow/x", "/Users/me"), "/Users/meow/x");
  assert.equal(tilde("/x", null), "/x");
});
