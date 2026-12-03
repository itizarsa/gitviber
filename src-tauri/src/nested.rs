//! Repositories nested in the open one: a home folder of projects whose `.gitignore` leaves
//! them out. Their changes join the open repo's status with paths under their folder
//! (`ledger/src/x.ts`, tagged with `repo`), and a command handed such a path runs in the repo
//! it's in, with the path inside it. Only repos `fs::nested_repo_list` found count, so a path
//! never reaches a folder that isn't one of them.

use crate::git::{self, FileChange, NestedRepo, RepoStatus};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Finding them is a `git status --ignored` per repo, too much for every refresh and command.
const FRESH: Duration = Duration::from_secs(10);

#[derive(Default)]
pub(crate) struct Repos(Mutex<Option<(PathBuf, Instant, Vec<String>)>>);

impl Repos {
    /// The nested repos of `root`, found again once FRESH has passed or another repo opened.
    pub(crate) fn of(&self, root: &Path) -> Vec<String> {
        let mut held = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((r, at, list)) = held.as_ref() {
            if r == root && at.elapsed() < FRESH {
                return list.clone();
            }
        }
        let list = crate::fs::nested_repo_list(root);
        *held = Some((root.to_path_buf(), Instant::now(), list.clone()));
        list
    }

    /// Where `path` is (`one`); a path with no repo folder above it skips finding them.
    pub(crate) fn one(&self, root: &Path, path: &str) -> (PathBuf, String) {
        if !maybe_nested(root, path) {
            return (root.to_path_buf(), path.to_string());
        }
        one(root, &self.of(root), path)
    }

    /// `paths` by repo (`group`).
    pub(crate) fn group(&self, root: &Path, paths: &[String]) -> Vec<(PathBuf, Vec<String>)> {
        if !paths.iter().any(|p| maybe_nested(root, p)) {
            return vec![(root.to_path_buf(), paths.to_vec())];
        }
        group(root, &self.of(root), paths)
    }
}

/// Whether a folder above `path` (below `root`) holds a `.git`: a few stats, so the usual path
/// in an ordinary repo never asks git for its nested repos.
fn maybe_nested(root: &Path, path: &str) -> bool {
    Path::new(path)
        .ancestors()
        .skip(1)
        .filter(|a| !a.as_os_str().is_empty())
        .any(|a| root.join(a).join(".git").exists())
}

/// The deepest of `repos` that `path` is inside, and the path within it.
fn split<'a>(repos: &'a [String], path: &str) -> Option<(&'a str, String)> {
    repos
        .iter()
        .filter(|r| path.len() > r.len() + 1 && path.starts_with(r.as_str()))
        .filter(|r| path.as_bytes()[r.len()] == b'/')
        .max_by_key(|r| r.len())
        .map(|r| (r.as_str(), path[r.len() + 1..].to_string()))
}

/// Where `path` is: the repo to run git in and the path inside it.
pub(crate) fn one(root: &Path, repos: &[String], path: &str) -> (PathBuf, String) {
    match split(repos, path) {
        Some((rel, inner)) => (root.join(rel), inner),
        None => (root.to_path_buf(), path.to_string()),
    }
}

/// `old` (a rename's other path) inside the repo `path` routed to, when it's in the same one.
pub(crate) fn same_repo(root: &Path, repos: &[String], dir: &Path, old: &str) -> String {
    match one(root, repos, old) {
        (d, inner) if d == dir => inner,
        _ => old.to_string(),
    }
}

/// `paths` by the repo each is in, in the order they first come up.
pub(crate) fn group(
    root: &Path,
    repos: &[String],
    paths: &[String],
) -> Vec<(PathBuf, Vec<String>)> {
    let mut out: Vec<(PathBuf, Vec<String>)> = vec![];
    for p in paths {
        let (dir, inner) = one(root, repos, p);
        match out.iter_mut().find(|(d, _)| *d == dir) {
            Some((_, list)) => list.push(inner),
            None => out.push((dir, vec![inner])),
        }
    }
    out
}

/// The diff kinds that read the working tree or index, where a nested repo's file is its own;
/// a commit or range is this repo's history.
pub(crate) fn routes(kind: &str) -> bool {
    matches!(kind, "unstaged" | "staged" | "worktree")
}

/// `root`'s status with each nested repo's changes added under its folder. A repo with none
/// is left out; so is the entry for an untracked nested repo that now has its own section.
pub(crate) fn status(root: &Path, repos: &[String]) -> Result<RepoStatus, String> {
    let mut st = git::status(root)?;
    for rel in repos {
        let dir = root.join(rel);
        // Most are clean: one quick look before the full status, whose remotes and push target
        // cost a few more git calls each refresh.
        let quick = ["status", "--porcelain", "-z", "--untracked-files=normal"];
        if git::run(&dir, &quick).map_or(true, |out| out.is_empty()) {
            continue;
        }
        let Ok(inner) = git::status(&dir) else {
            continue;
        };
        if inner.staged.is_empty() && inner.unstaged.is_empty() && inner.conflicted.is_empty() {
            continue;
        }
        let under = |mut f: FileChange| {
            f.path = format!("{rel}/{}", f.path);
            f.old_path = f.old_path.map(|o| format!("{rel}/{o}"));
            f.repo = Some(rel.clone());
            f
        };
        st.repos.push(NestedRepo {
            path: rel.clone(),
            branch: inner.branch,
            upstream_gone: inner.upstream_gone,
            ahead: inner.ahead,
            behind: inner.behind,
        });
        st.staged.extend(inner.staged.into_iter().map(under));
        st.unstaged.extend(inner.unstaged.into_iter().map(under));
        st.conflicted
            .extend(inner.conflicted.into_iter().map(under));
    }
    let shown: HashSet<&str> = st.repos.iter().map(|r| r.path.as_str()).collect();
    st.unstaged
        .retain(|f| f.nested.is_none() || !shown.contains(f.path.trim_end_matches('/')));
    Ok(st)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_goes_to_the_deepest_repo_it_is_in() {
        let repos = vec!["a".to_string(), "a/b".to_string(), "ab".to_string()];
        let root = Path::new("/r");
        assert_eq!(
            one(root, &repos, "a/x.txt"),
            (root.join("a"), "x.txt".into())
        );
        assert_eq!(one(root, &repos, "a/b/y"), (root.join("a/b"), "y".into()));
        assert_eq!(one(root, &repos, "ab/z"), (root.join("ab"), "z".into()));
        // Not inside one: a sibling with the same start, the folder itself, a climb out.
        assert_eq!(
            one(root, &repos, "abc/z"),
            (root.to_path_buf(), "abc/z".into())
        );
        assert_eq!(one(root, &repos, "a"), (root.to_path_buf(), "a".into()));
        assert_eq!(
            one(root, &repos, "../a/x"),
            (root.to_path_buf(), "../a/x".into())
        );
        let grouped = group(root, &repos, &["a/1".into(), "top".into(), "a/2".into()]);
        assert_eq!(
            grouped,
            vec![
                (root.join("a"), vec!["1".to_string(), "2".to_string()]),
                (root.to_path_buf(), vec!["top".to_string()]),
            ]
        );
    }
}
