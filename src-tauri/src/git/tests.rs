use super::*;
use crate::scenario_tests::{stage, test_commit};
use std::fs;
use std::path::{Path, PathBuf};

fn temp_repo(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("gitviber-test-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    for args in [
        vec!["init", "-q", "-b", "main"],
        vec!["config", "user.name", "Test"],
        vec!["config", "user.email", "test@example.com"],
        vec!["config", "commit.gpgsign", "false"],
    ] {
        run(&dir, &args).unwrap();
    }
    dir
}

fn commit_file(repo: &Path, path: &str, content: &str, msg: &str) {
    fs::write(repo.join(path), content).unwrap();
    stage(repo, &[path.into()]).unwrap();
    test_commit(repo, msg).unwrap();
}

#[test]
fn known_commits_take_short_and_full_ids_and_nothing_else() {
    let repo = temp_repo("known");
    commit_file(&repo, "a.txt", "a\n", "first");
    let head = run_text(&repo, &["rev-parse", "HEAD"]).unwrap();
    let head = head.trim().to_string();
    let tree = run_text(&repo, &["rev-parse", "HEAD^{tree}"]).unwrap();
    let asked = [
        head[..7].to_string(),
        "0000000".into(),
        "not-hex".into(),
        head.clone(),
        tree.trim().into(),
        "abc".into(),
    ];
    let known = known_commits(&repo, &asked).unwrap();
    assert_eq!(
        known,
        [Some(head.clone()), None, None, Some(head), None, None]
    );
    assert_eq!(known_commits(&repo, &["zz".into()]).unwrap(), [None]);
    let _ = fs::remove_dir_all(&repo);
}

#[test]
fn toplevel_tells_no_repo_from_git_failing() {
    let dir = std::env::temp_dir().join(format!("gitviber-test-norepo-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let err = toplevel(&dir.join("missing")).unwrap_err();
    assert!(err.starts_with("Folder not found"), "{err}");
    assert_eq!(toplevel(&dir).unwrap_err(), NOT_A_REPO);
    // A .git file pointing nowhere is a broken repo, so git's own message comes through.
    // Not checked for the path: git 2.55 prints "not a git repository: (null)", and 2.56 "gitfile
    // does not point to a valid repository: <path>".
    fs::write(dir.join(".git"), "gitdir: /nowhere/at/all\n").unwrap();
    let err = toplevel(&dir).unwrap_err();
    assert_ne!(err, NOT_A_REPO);
    assert!(
        err.contains("not a git repository")
            || err.contains("does not point to a valid repository"),
        "{err}"
    );
    let _ = fs::remove_dir_all(&dir);
}
