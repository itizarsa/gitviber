import assert from "node:assert/strict";
import { test } from "node:test";
import type { FileChange, RepoStatus } from "../../lib/api/types.ts";
import { byRepo, innerPath, ownOnly } from "./nestedGroups.ts";

const file = (path: string, repo?: string): FileChange =>
  ({ path, oldPath: null, status: "M", additions: 1, deletions: 0, oid: null, indexOid: null, conflict: null, mode: null, submodule: null, nested: null, ...(repo ? { repo } : {}) }) as FileChange;

const status = (over: Partial<RepoStatus>): RepoStatus => ({ staged: [], unstaged: [], conflicted: [], repos: [], ...over }) as RepoStatus;

test("files go to their repo's group, the open repo first, nested ones in their order", () => {
  const repo = (path: string) => ({ path, branch: "main", upstreamGone: false, ahead: 0, behind: 0 });
  const st = status({
    repos: [repo("a"), repo("b")],
    staged: [file("b/x", "b"), file("top")],
    unstaged: [file("a/y", "a"), file("a/z", "a"), file("other")],
  });
  const groups = byRepo(st);
  assert.deepEqual(
    groups.map((g) => [g.repo?.path ?? null, g.staged.map((f) => f.path), g.unstaged.map((f) => f.path)]),
    [
      [null, ["top"], ["other"]],
      ["a", [], ["a/y", "a/z"]],
      ["b", ["b/x"], []],
    ],
  );
  // A file tagged with a repo the list doesn't have stays with the open repo.
  assert.deepEqual(byRepo(status({ unstaged: [file("c/q", "c")] }))[0].unstaged.map((f) => f.path), ["c/q"]);
});

test("the open repo's own lists leave nested files out", () => {
  const st = status({ repos: [{ path: "a", branch: null, upstreamGone: false, ahead: 0, behind: 0 }], unstaged: [file("a/y", "a"), file("own")] });
  assert.deepEqual(ownOnly(st).unstaged.map((f) => f.path), ["own"]);
  assert.deepEqual(ownOnly(st).repos, []);
  const plain = status({ unstaged: [file("own")] });
  assert.equal(ownOnly(plain), plain);
  assert.equal(innerPath(file("a/b/c.ts", "a/b")), "c.ts");
  assert.equal(innerPath(file("a/b/c.ts")), "a/b/c.ts");
});
