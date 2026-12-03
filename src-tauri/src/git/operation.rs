//! Merge, rebase and bisect, and finishing or calling off one stopped on conflicts.

use super::{run_text, Operation, REF_KINDS};
use std::path::Path;

pub(crate) fn git_dir(repo: &Path) -> Option<std::path::PathBuf> {
    run_text(repo, &["rev-parse", "--absolute-git-dir"])
        .ok()
        .map(|s| s.trim().into())
}

fn read_trim(path: std::path::PathBuf) -> Option<String> {
    std::fs::read_to_string(path)
        .ok()
        .map(|s| s.trim().to_string())
}

/// `operation` for the repository whose git dir is `dir`.
pub(super) fn operation_in(dir: &Path) -> Option<Operation> {
    // `git am` also uses rebase-apply/, marked by an `applying` file.
    if dir.join("rebase-apply/applying").exists() {
        return Some(Operation {
            kind: "am".into(),
            subject: None,
            step: None,
            total: None,
            split: false,
        });
    }
    for rebase in ["rebase-merge", "rebase-apply"] {
        let d = dir.join(rebase);
        if d.is_dir() {
            let (step, total) = if rebase == "rebase-merge" {
                ("msgnum", "end")
            } else {
                ("next", "last")
            };
            return Some(Operation {
                kind: "rebase".into(),
                // "detached HEAD" when the rebase didn't start on a branch.
                subject: read_trim(d.join("head-name"))
                    .and_then(|h| h.strip_prefix("refs/heads/").map(str::to_string)),
                step: read_trim(d.join(step)).and_then(|v| v.parse().ok()),
                total: read_trim(d.join(total)).and_then(|v| v.parse().ok()),
                split: split_stop(dir, &d),
            });
        }
    }
    let simple = |kind: &str, file: &str| {
        dir.join(file).exists().then(|| Operation {
            kind: kind.into(),
            subject: read_trim(dir.join("MERGE_MSG"))
                .and_then(|m| m.lines().next().map(str::to_string)),
            step: None,
            total: None,
            split: false,
        })
    };
    simple("merge", "MERGE_HEAD")
        .or_else(|| simple("cherry-pick", "CHERRY_PICK_HEAD"))
        .or_else(|| simple("revert", "REVERT_HEAD"))
        .or_else(|| {
            dir.join("BISECT_LOG").exists().then(|| Operation {
                kind: "bisect".into(),
                subject: None,
                step: None,
                total: None,
                split: false,
            })
        })
        .or_else(|| {
            // A multi-commit cherry-pick/revert paused between picks leaves only sequencer/.
            let todo = read_trim(dir.join("sequencer/todo"))?;
            let kind = if todo.starts_with("revert") {
                "revert"
            } else {
                "cherry-pick"
            };
            Some(Operation {
                kind: kind.into(),
                subject: None,
                step: None,
                total: None,
                split: false,
            })
        })
}

/// Whether the rebase in `rebase` stands on the edit line a split wrote (rewrite.rs), whose
/// commit it marked. git may shorten the line's command and id.
fn split_stop(dir: &Path, rebase: &Path) -> bool {
    let (Some(sha), Some(done)) = (
        read_trim(dir.join("gitviber-rewrite/split")),
        read_trim(rebase.join("done")),
    ) else {
        return false;
    };
    let last = done.lines().last().unwrap_or_default();
    let mut words = last.split_whitespace();
    matches!(words.next(), Some("edit" | "e"))
        && words
            .next()
            .is_some_and(|c| c.len() >= 4 && sha.starts_with(c))
}

/// A full ref as people say it: "refs/heads/x" is "x", "refs/remotes/origin/x" "origin/x".
pub fn short_ref(name: &str) -> &str {
    REF_KINDS
        .iter()
        .find_map(|(prefix, _)| name.strip_prefix(prefix))
        .unwrap_or(name)
}
