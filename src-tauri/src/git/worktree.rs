//! Linked worktrees: listing, adding, renaming, locking and removing them.

use super::{default_branch, is_nested_repo, landed, run, run_text};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Worktree {
    pub path: String,
    pub head: Option<String>,
    /// Short branch name; None when detached (or bare).
    pub branch: Option<String>,
    pub detached: bool,
    pub bare: bool,
    pub locked: bool,
    /// Why it's locked, if the locker said; Claude Code writes "claude session … (pid N …)".
    pub lock_reason: Option<String>,
    /// The lock names a process that's still running: someone is working in it right now.
    /// Only the `worktrees` command fills this in (see `with_live_locks`).
    pub in_use: bool,
    /// Its directory is gone; `git worktree prune` would drop the entry.
    pub prunable: bool,
    /// The worktree this window has open.
    pub current: bool,
    /// The main worktree (git always lists it first).
    pub main: bool,
}

pub fn worktrees(repo: &Path) -> Result<Vec<Worktree>, String> {
    let raw = run_text(repo, &["worktree", "list", "--porcelain", "-z"])?;
    let here = repo.canonicalize().ok();
    let mut list: Vec<Worktree> = vec![];
    // NUL-separated fields; an empty field ends each worktree's record.
    let mut fields = raw.split('\0');
    while let Some(first) = fields.next() {
        let Some(path) = first.strip_prefix("worktree ") else {
            continue;
        };
        let mut w = Worktree {
            path: path.to_string(),
            head: None,
            branch: None,
            detached: false,
            bare: false,
            locked: false,
            lock_reason: None,
            in_use: false,
            prunable: false,
            current: here.is_some() && Path::new(path).canonicalize().ok() == here,
            main: list.is_empty(),
        };
        for field in fields.by_ref().take_while(|f| !f.is_empty()) {
            let (key, val) = field.split_once(' ').unwrap_or((field, ""));
            match key {
                // An unborn branch reports an all-zero HEAD.
                "HEAD" if val.chars().any(|c| c != '0') => {
                    w.head = Some(val.chars().take(7).collect())
                }
                "branch" => w.branch = Some(val.trim_start_matches("refs/heads/").to_string()),
                "detached" => w.detached = true,
                "bare" => w.bare = true,
                "locked" => {
                    w.locked = true;
                    w.lock_reason = (!val.is_empty()).then(|| val.to_string());
                }
                "prunable" => w.prunable = true,
                _ => {}
            }
        }
        list.push(w);
    }
    Ok(list)
}

/// Marks worktrees whose lock names a live pid; only the worktree list shows that.
pub fn with_live_locks(mut list: Vec<Worktree>) -> Vec<Worktree> {
    for w in &mut list {
        let pid = w.lock_reason.as_deref().and_then(|r| {
            let rest = &r[r.find("pid ")? + 4..];
            rest.split(|c: char| !c.is_ascii_digit())
                .next()?
                .parse::<u32>()
                .ok()
        });
        w.in_use = pid.is_some_and(process_alive);
    }
    list
}

/// `kill -0` without spawning `kill`: true when the process exists and is ours to signal.
pub(crate) fn process_alive(pid: u32) -> bool {
    // 0 and anything past pid_t would name a whole process group, or every process.
    libc::pid_t::try_from(pid).is_ok_and(|pid| pid > 0 && unsafe { libc::kill(pid, 0) } == 0)
}

/// What the projects list keys this repo by: its main worktree, unless that is bare or gone.
pub fn main_worktree(repo: &Path) -> Option<String> {
    worktrees(repo)
        .ok()?
        .into_iter()
        .find(|w| w.main && !w.bare && Path::new(&w.path).is_dir())
        .map(|w| w.path)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeState {
    /// Files `git status` lists: gone for good if the folder is deleted.
    pub uncommitted: u32,
    /// Commits the default branch lacks; on the default branch itself, commits no remote has.
    /// 0 for a branch squash- or rebase-merged upstream: their changes are all there.
    pub commits: u32,
    /// Committed on, then fully taken into the default branch, or squash- or rebase-merged
    /// upstream. A branch that never moved is in it too, but has nothing to call merged.
    pub merged: bool,
    /// Unix seconds of the last thing done in it: HEAD moving (made, committed, checked out)
    /// or an uncommitted file changing. Its branch's last commit says neither for a fresh
    /// worktree, nor while an agent edits without committing.
    pub updated: Option<u64>,
}

/// Where one of this repo's worktrees stands: uncommitted files, and commits found nowhere else.
/// `upstream`: also whether a squash or rebase merge upstream took them, which reads diffs.
pub fn worktree_state(repo: &Path, path: &str, upstream: bool) -> Result<WorktreeState, String> {
    let all = worktrees(repo)?;
    let w = all
        .iter()
        .find(|w| w.path == path)
        .ok_or_else(|| format!("not a worktree of this repository: {path}"))?;
    if w.bare || w.prunable {
        return Err(format!("this worktree has no files on disk: {path}"));
    }
    let dir = Path::new(&w.path);
    // Worktrees kept inside this one (.claude/worktrees/*) show as untracked folders.
    let real = |p: &Path| p.canonicalize().ok();
    let others: Vec<_> = all
        .iter()
        .filter_map(|o| real(Path::new(&o.path)))
        .collect();
    let raw = run(
        dir,
        &["status", "--porcelain=v2", "-z", "--untracked-files=all"],
    )?;
    // Not following symlinks: a link made now to an old file is new work.
    let mtime = |p: &Path| {
        let t = std::fs::symlink_metadata(p)
            .and_then(|m| m.modified())
            .ok()?;
        t.duration_since(std::time::UNIX_EPOCH)
            .ok()
            .map(|d| d.as_secs())
    };
    // The newest entry's own time, not the log file's: gc rewrites every worktree's reflog.
    let mut updated = reflog_time(dir);
    let mut uncommitted = 0;
    let mut touched = |p: Option<&[u8]>| {
        uncommitted += 1;
        // A deleted file has no time; its folder changed when it went.
        let Some(mut path) = p.map(|p| dir.join(os_path(p))) else {
            return;
        };
        while !path.exists() && path.pop() && path.starts_with(dir) {}
        updated = updated.max(mtime(&path));
    };
    let mut records = raw.split(|b| *b == 0);
    while let Some(rec) = records.next() {
        match rec.first() {
            Some(b'?') => {
                let p = String::from_utf8_lossy(&rec[2..]);
                let root = real(&dir.join(p.as_ref()));
                if !(is_nested_repo(dir, &p) && root.is_some_and(|r| others.contains(&r))) {
                    touched(rec.get(2..));
                }
            }
            Some(b'1') => touched(path_after(rec, 8)),
            Some(b'u') => touched(path_after(rec, 10)),
            // A rename's original path follows as its own record.
            Some(b'2') => {
                touched(path_after(rec, 9));
                records.next();
            }
            _ => {}
        }
    }
    let count = |args: &[&str]| -> u32 {
        run_text(dir, args)
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .unwrap_or(0)
    };
    // The default branch anywhere counts: locally (merged, not pushed yet), on origin, or on
    // another remote, like a fork's upstream, where its PRs land while origin's copy lags.
    let default = default_branch(repo);
    let mut bases = vec![];
    let local = format!("refs/heads/{default}");
    if run(dir, &["rev-parse", "--verify", "-q", &local]).is_ok() {
        bases.push(local);
    }
    let remote = format!("refs/remotes/*/{default}");
    if run_text(dir, &["for-each-ref", "--count=1", &remote]).is_ok_and(|s| !s.trim().is_empty()) {
        bases.push(format!("--glob={remote}"));
    }
    // The default branch itself can only be measured against the remotes.
    if w.branch.as_deref() == Some(default.as_str()) {
        bases.clear();
    }
    let mut args = vec!["rev-list", "--count", "HEAD", "--not"];
    if bases.is_empty() {
        args.push("--remotes");
    }
    args.extend(bases.iter().map(String::as_str));
    let commits = count(&args);
    // One reflog entry is the branch's creation: it never moved.
    let moved = |b: &str| {
        run_text(
            dir,
            &["reflog", "show", "--format=%H", &format!("refs/heads/{b}")],
        )
        .is_ok_and(|log| log.lines().count() > 1)
    };
    // Squash- or rebase-merged on the remote, which deleted the branch: its commits aren't in
    // the default branch, but all they changed is.
    let squashed = upstream
        && commits > 0
        && !bases.is_empty()
        && w.branch
            .as_deref()
            .is_some_and(|b| !landed(repo, Some(b)).is_empty());
    Ok(WorktreeState {
        uncommitted,
        commits: if squashed { 0 } else { commits },
        merged: squashed
            || !bases.is_empty() && commits == 0 && w.branch.as_deref().is_some_and(moved),
        updated,
    })
}

/// When HEAD last moved, from its newest reflog entry; works for files and reftable alike.
fn reflog_time(dir: &Path) -> Option<u64> {
    let out = run_text(
        dir,
        &["log", "-g", "-1", "--date=unix", "--format=%gd", "HEAD"],
    )
    .ok()?;
    // "HEAD@{1790936093}"
    let (_, t) = out.trim().split_once("@{")?;
    t.strip_suffix('}')?.parse().ok()
}

fn os_path(p: &[u8]) -> PathBuf {
    use std::os::unix::ffi::OsStrExt;
    std::ffi::OsStr::from_bytes(p).into()
}

/// A porcelain v2 status record's path: the field after `n` space-separated ones.
fn path_after(rec: &[u8], n: usize) -> Option<&[u8]> {
    rec.splitn(n + 1, |b| *b == b' ').nth(n)
}
