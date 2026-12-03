//! A home repo whose .gitignore leaves out the repos inside it: their changes in its status,
//! and staging, unstaging and discarding a nested file through the open repo.

use super::*;
use crate::nested::Repos;

/// A home repo ignoring everything but its own files (`/*` with `!` lines), holding a project
/// repo with one commit and an agent worktree of its own.
fn home(sb: &Sandbox) -> PathBuf {
    let r = sb.path("home");
    init(&r);
    write_commit(&r, ".gitignore", "/*\n!/.gitignore\n!/notes.md\n", "ignore");
    write_commit(&r, "notes.md", "n\n", "home");
    let p = r.join("proj");
    init(&p);
    write_commit(&p, ".gitignore", "node_modules/\n", "ignore");
    write_commit(&p, "src/a.txt", "a\n", "proj");
    run(&r, &["worktree", "add", "-q", "-b", "agent", "wt"]).unwrap();
    r
}

#[test]
fn a_path_reaches_only_a_nested_repo_that_was_found() {
    let sb = Sandbox::new("nestedroute");
    let r = home(&sb);
    let repos = Repos::default();
    // The agent worktree's folder has a `.git` too, but isn't a nested repo: its paths stay
    // the open repo's, where git refuses them as ignored, instead of running in the worktree.
    fs::write(r.join("wt/notes.md"), "changed\n").unwrap();
    assert_eq!(
        repos.one(&r, "wt/notes.md"),
        (r.clone(), "wt/notes.md".into())
    );
    assert!(stage(&r, &["wt/notes.md".into()]).is_err());
    assert!(status(&r.join("wt")).unwrap().staged.is_empty());
    // Nor does a climb out of the repo, or the nested folder itself.
    assert_eq!(repos.one(&r, "../home/proj/src/a.txt").0, r);
    assert_eq!(repos.one(&r, "proj").0, r);
    // A file of the nested repo does.
    assert_eq!(
        repos.one(&r, "proj/src/a.txt"),
        (r.join("proj"), "src/a.txt".into())
    );
}
