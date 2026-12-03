//! The stash: saving, applying, branching from and dropping entries.

use super::{commit_files, run_text, FileChange};
use serde::Serialize;
use std::path::Path;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stash {
    pub sha: String,
    /// Its n in stash@{n} now. Pushes and drops shift it, so actions name the stash by `sha`.
    pub index: usize,
    /// As git words it: "On main: message", or "WIP on main: <commit>" without one.
    pub message: String,
    pub author: String,
    pub timestamp: i64,
}

pub fn stashes(repo: &Path) -> Result<Vec<Stash>, String> {
    let out = run_text(repo, &["stash", "list", "--format=%H%x1f%an%x1f%ct%x1f%gs"])?;
    Ok(out
        .lines()
        .filter_map(|l| {
            let f: Vec<&str> = l.splitn(4, '\x1f').collect();
            (f.len() == 4).then(|| (f[0], f[1], f[2], f[3]))
        })
        .enumerate()
        .map(|(index, (sha, author, time, message))| Stash {
            sha: sha.to_string(),
            index,
            message: message.to_string(),
            author: author.to_string(),
            timestamp: time.parse().unwrap_or(0),
        })
        .collect())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StashFiles {
    /// Tracked changes, against the commit it was made on (its first parent).
    pub files: Vec<FileChange>,
    /// The root commit `-u` keeps untracked files in (its third parent); diffed from nothing.
    pub untracked_sha: Option<String>,
    pub untracked: Vec<FileChange>,
}

pub fn stash_files(repo: &Path, sha: &str) -> Result<StashFiles, String> {
    let files = commit_files(repo, sha)?;
    let third = format!("{sha}^3");
    let untracked_sha = run_text(repo, &["rev-parse", "--verify", "-q", &third])
        .ok()
        .map(|s| s.trim().to_string());
    let mut untracked = match &untracked_sha {
        Some(u) => commit_files(repo, u)?,
        None => vec![],
    };
    for f in &mut untracked {
        f.status = "?".into();
    }
    Ok(StashFiles {
        files,
        untracked_sha,
        untracked,
    })
}
