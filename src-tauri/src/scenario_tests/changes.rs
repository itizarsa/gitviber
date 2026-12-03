//! Staging and discarding, and status in edge cases.

use super::*;

#[test]
fn detached_head_and_empty_repo() {
    let sb = Sandbox::new("detached");
    let r = sb.path("r");
    init(&r);
    let st = status(&r).unwrap();
    assert!(st.head.is_none() && st.branch.as_deref() == Some("main"));
    assert!(log(&r, None, 0, 10).unwrap().is_empty());
    assert!(branches(&r).unwrap().is_empty());
    write_commit(&r, "a.txt", "a\n", "one");
    write_commit(&r, "a.txt", "b\n", "two");
    let first = log(&r, None, 0, 10).unwrap()[1].sha.clone();
    run(&r, &["checkout", "-q", &first]).unwrap();
    let st = status(&r).unwrap();
    assert!(st.branch.is_none());
    assert_eq!(st.head.as_deref(), Some(&first[..7]));
}

#[test]
fn a_tracked_path_that_became_a_repo_shows_as_nested() {
    let sb = Sandbox::new("wtgitlink");
    let r = repo_with_submodule(&sb);
    write_commit(&r, "dep", "a file\n", "dep");
    fs::remove_file(r.join("dep")).unwrap();
    init(&r.join("dep"));
    write_commit(&r.join("dep"), "y.txt", "y\n", "inner");

    // git shows a type change to a gitlink, not an untracked folder.
    let st = status(&r).unwrap();
    let dep = st.unstaged.iter().find(|f| f.path == "dep").unwrap();
    assert_eq!(dep.status, "T");
    assert!(dep.nested.is_some());
}

/// chmod +x alone has no text diff; status says what changed.
#[test]
fn a_mode_change_is_reported() {
    use std::os::unix::fs::PermissionsExt;
    let sb = Sandbox::new("mode");
    let r = sb.path("r");
    init(&r);
    write_commit(&r, "run.sh", "echo\n", "base");
    fs::set_permissions(r.join("run.sh"), fs::Permissions::from_mode(0o755)).unwrap();
    let st = status(&r).unwrap();
    assert_eq!(st.unstaged[0].mode.as_deref(), Some("100644 → 100755"));
    stage(&r, &["run.sh".into()]).unwrap();
    let st = status(&r).unwrap();
    assert_eq!(st.staged[0].mode.as_deref(), Some("100644 → 100755"));
    assert!(st.unstaged.is_empty());
    // A new file has no old mode to compare.
    fs::write(r.join("new.sh"), "x\n").unwrap();
    stage(&r, &["new.sh".into()]).unwrap();
    let st = status(&r).unwrap();
    assert!(st
        .staged
        .iter()
        .find(|f| f.path == "new.sh")
        .unwrap()
        .mode
        .is_none());
}

/// Changes inside a submodule show as the submodule's row, with nothing of its own to diff.
#[test]
fn a_submodule_with_changes_inside_says_so() {
    let sb = Sandbox::new("subinside");
    let r = repo_with_submodule(&sb);
    fs::write(r.join("sub/l.txt"), "edited\n").unwrap();
    fs::write(r.join("sub/new.txt"), "n\n").unwrap();
    fs::write(r.join("a.txt"), "b\n").unwrap();
    let st = status(&r).unwrap();
    let sub = st.unstaged.iter().find(|f| f.path == "sub").unwrap();
    assert_eq!(sub.submodule.as_deref(), Some("S.MU"));
    let a = st.unstaged.iter().find(|f| f.path == "a.txt").unwrap();
    assert!(a.submodule.is_none());
}

/// A submodule's folder doesn't change as its checkout moves from one new commit to another.
#[test]
fn a_moved_submodule_names_its_commit() {
    let sb = Sandbox::new("submoved");
    let r = repo_with_submodule(&sb);
    let sub = r.join("sub");
    write_commit(&sub, "l.txt", "2\n", "two");
    let oid = |r: &Path| status(r).unwrap().unstaged[0].oid.clone();
    assert_eq!(oid(&r), Some(rev(&sub, "HEAD")));
    write_commit(&sub, "l.txt", "3\n", "three");
    assert_eq!(oid(&r), Some(rev(&sub, "HEAD")));
}
