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
fn an_ignored_nested_repos_changes_join_the_status() {
    let sb = Sandbox::new("nestedstatus");
    let r = home(&sb);
    let repos = Repos::default();
    // The linked worktree is no nested repo, though its folder holds a `.git`.
    assert_eq!(repos.of(&r), vec!["proj".to_string()]);

    // Clean: nothing extra, no section.
    let st = crate::nested::status(&r, &repos.of(&r)).unwrap();
    assert!(
        st.repos.is_empty() && st.unstaged.is_empty(),
        "{:?}",
        st.repos
    );

    fs::write(r.join("proj/src/a.txt"), "a\nb\n").unwrap();
    fs::write(r.join("proj/new.txt"), "n\n").unwrap();
    fs::create_dir_all(r.join("proj/node_modules/x")).unwrap();
    fs::write(r.join("proj/node_modules/x/i.js"), "1\n").unwrap();
    let st = crate::nested::status(&r, &repos.of(&r)).unwrap();
    assert_eq!(st.repos.len(), 1);
    assert_eq!(st.repos[0].path, "proj");
    assert_eq!(st.repos[0].branch.as_deref(), Some("main"));
    let mut paths: Vec<_> = st
        .unstaged
        .iter()
        .map(|f| (f.path.as_str(), f.status.as_str(), f.repo.as_deref()))
        .collect();
    paths.sort();
    // Its own .gitignore keeps node_modules out.
    assert_eq!(
        paths,
        vec![
            ("proj/new.txt", "?", Some("proj")),
            ("proj/src/a.txt", "M", Some("proj")),
        ]
    );

    // The watcher asks the nested repo's rules, not the home repo's, which ignore it all.
    let set = |p: &str| std::collections::HashSet::from([r.join(p)]);
    assert!(crate::watch::any_counts(&r, &set("proj/src/a.txt")));
    assert!(!crate::watch::any_counts(
        &r,
        &set("proj/node_modules/x/i.js")
    ));
    assert!(!crate::watch::not_ignored(&r, &set("proj/src/a.txt")));

    // Stage, unstage and discard by the open repo's paths run in the nested repo.
    for (dir, list) in repos.group(&r, &["proj/src/a.txt".into()]) {
        assert_eq!(dir, r.join("proj"));
        stage(&dir, &list).unwrap();
    }
    let st = crate::nested::status(&r, &repos.of(&r)).unwrap();
    assert_eq!(
        st.staged
            .iter()
            .map(|f| f.path.as_str())
            .collect::<Vec<_>>(),
        vec!["proj/src/a.txt"]
    );
    assert!(status(&r).unwrap().staged.is_empty());
    for (dir, list) in repos.group(&r, &["proj/src/a.txt".into()]) {
        unstage(&dir, &list).unwrap();
        discard(&dir, &list).unwrap();
    }
    assert_eq!(fs::read_to_string(r.join("proj/src/a.txt")).unwrap(), "a\n");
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
