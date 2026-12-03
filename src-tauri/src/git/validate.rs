//! Checks on names and revisions from the page, so none can be read as an option.

use super::run;
use std::path::Path;

pub(crate) fn validate_rev(rev: &str) -> Result<(), String> {
    if rev.len() >= 4 && rev.len() <= 64 && rev.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err(format!("invalid commit id: {rev}"))
    }
}

pub(crate) fn validate_branch(repo: &Path, name: &str) -> Result<(), String> {
    // check-ref-format also rejects a leading '-', so the name can't be read as a flag.
    // "@" means HEAD wherever a revision is read, so a branch by that name is a trap.
    if name == "@" {
        return Err(format!("invalid branch name: {name}"));
    }
    run(repo, &["check-ref-format", "--branch", name])
        .map(|_| ())
        .map_err(|_| format!("invalid branch name: {name}"))
}

pub(super) const REF_KINDS: [(&str, &str); 3] = [
    ("refs/heads/", "--branches"),
    ("refs/remotes/", "--remotes"),
    ("refs/tags/", "--tags"),
];

/// A full branch, remote-tracking branch or tag name, never an option or a range.
pub(super) fn validate_full_ref(repo: &Path, name: &str) -> Result<(), String> {
    let kind = REF_KINDS.iter().any(|(prefix, _)| name.starts_with(prefix));
    if !kind || run(repo, &["check-ref-format", name]).is_err() {
        return Err(format!("not a branch or tag: {name}"));
    }
    Ok(())
}

/// A commit id, or one with a trailing `^` for its first parent: the old side of a commit's diff.
pub(crate) fn validate_tree_rev(rev: &str) -> Result<(), String> {
    validate_rev(rev.strip_suffix('^').unwrap_or(rev))
}
