//! The folders the sidebar lists and the repos in each, with every checkout of a repo and how
//! many files changed in it. None of it needs the open repo: it reads any folder the user added.

use crate::git;
use serde::Serialize;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};

/// How deep a plain folder is searched for repos, and how many it lists at most.
const SCAN_DEPTH: usize = 3;
const SCAN_MAX: usize = 64;
/// Folders that hold build output or dependencies, never a project of the user's.
const SKIP: &[&str] = &["node_modules", "target", "dist", "build", "vendor", "Pods"];

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub path: String,
    pub exists: bool,
    /// The folder is a repo's checkout itself (a home repo, or a repo added on its own).
    pub repo: bool,
    /// Absolute paths of the repos inside it, sorted.
    pub repos: Vec<String>,
}

/// An added folder: a repo with the repos nested in it (crate::fs::nested_repo_list), or a
/// plain folder with the repos found under it.
pub fn folder(path: &Path) -> Folder {
    let exists = path.is_dir();
    let repo = exists && path.join(".git").exists();
    let repos = if !exists {
        vec![]
    } else if repo {
        crate::fs::nested_repo_list(path)
            .into_iter()
            .map(|rel| path.join(rel).to_string_lossy().into_owned())
            .collect()
    } else {
        scan(path)
    };
    Folder {
        path: path.to_string_lossy().into_owned(),
        exists,
        repo,
        repos,
    }
}

/// Repos under a plain folder: folders with a `.git` dir, breadth first, down to SCAN_DEPTH,
/// at most SCAN_MAX. A repo isn't searched further, and hidden, symlinked and build folders
/// are skipped. A `.git` file is a linked worktree (or submodule): its repo lists it.
pub fn scan(dir: &Path) -> Vec<String> {
    let mut found = vec![];
    let mut queue = VecDeque::from([(dir.to_path_buf(), 0)]);
    while let Some((d, depth)) = queue.pop_front() {
        let Ok(entries) = std::fs::read_dir(&d) else {
            continue;
        };
        let mut kids: Vec<PathBuf> = entries
            .flatten()
            .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
            .filter(|e| {
                let name = e.file_name();
                let name = name.to_string_lossy();
                !name.starts_with('.') && !SKIP.contains(&name.as_ref())
            })
            .map(|e| e.path())
            .collect();
        kids.sort();
        for kid in kids {
            if found.len() >= SCAN_MAX {
                break;
            }
            let git = kid.join(".git");
            if git.is_dir() {
                found.push(kid.to_string_lossy().into_owned());
            } else if !git.exists() && depth + 1 < SCAN_DEPTH {
                queue.push_back((kid, depth + 1));
            }
        }
    }
    found.sort();
    found
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Checkout {
    pub path: String,
    pub branch: Option<String>,
    pub head: Option<String>,
    /// The repo's main folder; the others are linked worktrees.
    pub main: bool,
    /// Changed files as Changes counts them; None when git couldn't say.
    pub changes: Option<u32>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RepoCheckouts {
    /// The main folder: the repo's identity, whichever checkout `path` was.
    pub main: String,
    pub checkouts: Vec<Checkout>,
}

/// Every checkout of the repo at `path` that is on disk, main folder first, with its count.
pub fn checkouts(path: &Path) -> Result<RepoCheckouts, String> {
    let list = git::worktrees(path)?;
    let checkouts: Vec<Checkout> = list
        .into_iter()
        .filter(|w| !w.bare && !w.prunable)
        .map(|w| Checkout {
            changes: change_count(Path::new(&w.path)),
            path: w.path,
            branch: w.branch,
            head: w.head,
            main: w.main,
        })
        .collect();
    let main = checkouts
        .iter()
        .find(|c| c.main)
        .or(checkouts.first())
        .map(|c| c.path.clone())
        .unwrap_or_else(|| path.to_string_lossy().into_owned());
    Ok(RepoCheckouts { main, checkouts })
}

/// Changed files in a checkout, counted as Changes lists them: a conflict once, a file both
/// staged and changed again twice. A nested repo's folder isn't a change of this one.
pub fn change_count(dir: &Path) -> Option<u32> {
    let out = git::run(
        dir,
        &["status", "--porcelain=v1", "-z", "--untracked-files=normal"],
    )
    .ok()?;
    Some(count_porcelain(&out, |p| dir.join(p).join(".git").exists()))
}

fn count_porcelain(out: &[u8], nested: impl Fn(&str) -> bool) -> u32 {
    let mut n = 0;
    let mut fields = out.split(|&b| b == 0);
    while let Some(f) = fields.next() {
        if f.len() < 4 {
            continue;
        }
        let (x, y) = (f[0], f[1]);
        let path = String::from_utf8_lossy(&f[3..]);
        // A rename or copy carries its old path in the next field.
        if matches!(x, b'R' | b'C') {
            fields.next();
        }
        let conflict = x == b'U' || y == b'U' || (x == y && matches!(x, b'A' | b'D'));
        if conflict {
            n += 1;
        } else if x == b'?' {
            if !(path.ends_with('/') && nested(path.trim_end_matches('/'))) {
                n += 1;
            }
        } else {
            n += u32::from(x != b' ') + u32::from(y != b' ');
        }
    }
    n
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("gitviber-folders-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn repo_at(p: &Path) {
        fs::create_dir_all(p.join(".git")).unwrap();
    }

    #[test]
    fn scan_finds_repos_down_to_depth_three_and_skips_the_rest() {
        let d = sandbox("scan");
        repo_at(&d.join("a"));
        repo_at(&d.join("group/b"));
        repo_at(&d.join("x/y/c"));
        // Too deep.
        repo_at(&d.join("x/y/z/d"));
        // Inside a repo, in build output, hidden.
        repo_at(&d.join("a/inner"));
        repo_at(&d.join("node_modules/pkg"));
        repo_at(&d.join(".cache/e"));
        // A linked worktree: its repo lists it.
        fs::create_dir_all(d.join("wt")).unwrap();
        fs::write(d.join("wt/.git"), "gitdir: /elsewhere/.git/worktrees/wt\n").unwrap();
        let rel: Vec<String> = scan(&d)
            .iter()
            .map(|p| p.strip_prefix(d.to_str().unwrap()).unwrap().to_string())
            .collect();
        assert_eq!(rel, ["/a", "/group/b", "/x/y/c"]);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn scan_stops_at_the_cap() {
        let d = sandbox("cap");
        for i in 0..SCAN_MAX + 5 {
            repo_at(&d.join(format!("r{i:03}")));
        }
        assert_eq!(scan(&d).len(), SCAN_MAX);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn a_plain_folder_lists_what_it_found_and_a_missing_one_nothing() {
        let d = sandbox("plain");
        repo_at(&d.join("p"));
        let f = folder(&d);
        assert!(f.exists && !f.repo);
        assert_eq!(f.repos, [d.join("p").to_string_lossy()]);
        let gone = folder(&d.join("nope"));
        assert!(!gone.exists && gone.repos.is_empty());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn porcelain_counts_as_changes_lists_them() {
        let out = b"M  staged.txt\0MM both.txt\0 M work.txt\0R  new.txt\0old.txt\0UU c.txt\0?? u.txt\0?? repo/\0?? dir/\0";
        // both.txt twice, the rename once; repo/ is a nested repo, dir/ a new folder.
        assert_eq!(count_porcelain(out, |p| p == "repo"), 8);
        assert_eq!(count_porcelain(b"", |_| false), 0);
    }

    #[test]
    fn checkouts_lists_the_main_folder_and_its_worktrees_with_counts() {
        let d = sandbox("checkouts");
        let r = d.join("r");
        fs::create_dir_all(&r).unwrap();
        let git = |dir: &Path, args: &[&str]| git::run(dir, args).unwrap();
        git(&r, &["init", "-q", "-b", "main"]);
        git(&r, &["config", "user.email", "t@t"]);
        git(&r, &["config", "user.name", "t"]);
        git(&r, &["config", "commit.gpgsign", "false"]);
        fs::write(r.join("a.txt"), "a\n").unwrap();
        git(&r, &["add", "a.txt"]);
        git(&r, &["commit", "-q", "-m", "a"]);
        git(&r, &["worktree", "add", "-q", "-b", "side", "../wt"]);
        fs::write(d.join("wt/b.txt"), "b\n").unwrap();
        let wt = d.join("wt").canonicalize().unwrap();
        let got = checkouts(&wt).unwrap();
        assert_eq!(
            Path::new(&got.main).canonicalize().unwrap(),
            r.canonicalize().unwrap()
        );
        let summary: Vec<(Option<&str>, bool, Option<u32>)> = got
            .checkouts
            .iter()
            .map(|c| (c.branch.as_deref(), c.main, c.changes))
            .collect();
        assert_eq!(
            summary,
            [
                (Some("main"), true, Some(0)),
                (Some("side"), false, Some(1))
            ]
        );
        let _ = fs::remove_dir_all(&d);
    }
}
