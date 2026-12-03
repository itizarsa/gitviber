//! The Compare screen's hard cases: names that share a branch's, odd refs, shallow clones, and
//! merges in a range.

use super::*;
use std::time::Instant;

/// main and a branch that parted from it, each with its own commit.
fn parted(r: &Path, branch: &str) {
    init(r);
    write_commit(r, "shared.txt", "one\ntwo\n", "base");
    run(r, &["switch", "-q", "-c", branch]).unwrap();
    write_commit(r, "f.txt", "f\n", "on the branch");
    run(r, &["switch", "-q", "main"]).unwrap();
    write_commit(r, "m.txt", "m\n", "on main");
}

#[test]
fn refs_that_look_like_options_or_expressions_are_refused_and_odd_real_ones_work() {
    let sb = Sandbox::new("cmp-odd-refs");
    let r = sb.path("r");
    parted(&r, "feature");
    // Git's own porcelain refuses these names; update-ref doesn't.
    run(&r, &["update-ref", "refs/heads/-x", "feature"]).unwrap();
    run(&r, &["update-ref", "refs/heads/ünï/fé", "feature"]).unwrap();
    run(&r, &["update-ref", "refs/tags/--tag", "feature"]).unwrap();

    for good in ["refs/heads/-x", "refs/heads/ünï/fé", "refs/tags/--tag"] {
        let c =
            compare(&r, "refs/heads/main", good, true).unwrap_or_else(|e| panic!("{good}: {e}"));
        assert_eq!(c.ahead, 1, "{good}");
    }
    for bad in [
        "refs/heads/a b",
        "refs/heads/main@{1}",
        "refs/heads/main@{u}",
        "refs/heads/main^",
        "refs/heads/main~1",
        "refs/heads/main:x",
        "refs/heads/main\n",
        "refs/heads/",
        "refs/tags/",
        "refs/stash",
        "refs/notes/x",
        "refs/../x",
        "refs/heads/..",
        "-",
        "--",
        "--all",
        "-p",
        " HEAD",
        "HEAD ",
        "head",
        "@",
        "@{u}",
        "HEAD@{1}",
        "HEAD^",
        "HEAD:shared.txt",
        "abc",
        "ZZZZ0000",
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    ] {
        assert!(compare(&r, bad, "HEAD", true).is_err(), "base {bad:?}");
        assert!(compare(&r, "HEAD", bad, true).is_err(), "head {bad:?}");
    }
}

#[test]
fn a_detached_head_is_a_point_and_a_deleted_branch_says_so() {
    let sb = Sandbox::new("cmp-detached");
    let r = sb.path("r");
    parted(&r, "feature");
    run(&r, &["switch", "-q", "--detach", "feature"]).unwrap();
    let c = compare(&r, "refs/heads/main", "HEAD", true).unwrap();
    assert_eq!((c.ahead, c.behind), (1, 1));

    // A tab restored after the branch was deleted: its name is gone, its commit is not.
    let tip = rev(&r, "feature");
    run(&r, &["switch", "-q", "main"]).unwrap();
    run(&r, &["branch", "-D", "feature"]).unwrap();
    let gone = compare(&r, "refs/heads/main", "refs/heads/feature", true)
        .err()
        .unwrap();
    assert!(gone.contains("feature doesn't exist"), "{gone}");
    assert_eq!(compare(&r, "refs/heads/main", &tip, true).unwrap().ahead, 1);
}

#[test]
fn a_branch_rewritten_since_leaves_its_old_commits_readable_by_id() {
    let sb = Sandbox::new("cmp-rewritten");
    let r = sb.path("r");
    parted(&r, "feature");
    let c = compare(&r, "refs/heads/main", "refs/heads/feature", true).unwrap();
    // The branch is reset to main: the comparison read before names commits no branch holds.
    run(&r, &["branch", "-f", "feature", "main"]).unwrap();
    assert_eq!(
        compare(&r, "refs/heads/main", "refs/heads/feature", true)
            .unwrap()
            .ahead,
        0
    );
    assert_eq!(log_between(&r, &c.base, &c.head, 0, 10).unwrap().len(), 1);
    assert_eq!(range_files(&r, &c.from, &c.head).unwrap().len(), 1);
    // Gone for good (pruned): an error to show, not a crash.
    assert!(range_files(&r, &c.from, &"0".repeat(40)).is_err());
    assert!(log_between(&r, &c.base, &"0".repeat(40), 0, 10).is_err());
}

#[test]
fn a_shallow_clone_has_no_merge_base_to_find_and_still_compares() {
    let sb = Sandbox::new("cmp-shallow");
    let c = sb.remote_with_clones(1);
    let a = &c[0];
    write_commit(a, "m.txt", "m\n", "more on main");
    run(a, &["push", "-q", "origin", "main"]).unwrap();
    run(a, &["switch", "-q", "-c", "feat"]).unwrap();
    write_commit(a, "f.txt", "f\n", "on feat");
    run(a, &["push", "-q", "-u", "origin", "feat"]).unwrap();

    let url = format!("file://{}", sb.path("origin.git").display());
    let shallow = sb.path("shallow");
    run(
        &sb.0,
        &[
            "clone",
            "-q",
            "--depth",
            "1",
            "--no-single-branch",
            &url,
            shallow.to_str().unwrap(),
        ],
    )
    .unwrap();
    identity(&shallow);
    let c = compare(
        &shallow,
        "refs/remotes/origin/main",
        "refs/remotes/origin/feat",
        true,
    )
    .unwrap();
    // Cut off before they parted: no common commit is found, so it's the plain difference.
    assert!(c.unrelated);
    assert_eq!(c.from, c.base);
    assert!(!c.files.is_empty());
}

#[test]
fn open_all_on_a_root_commit_an_empty_one_and_a_huge_one() {
    let sb = Sandbox::new("cmp-open-all");
    let r = sb.path("r");
    init(&r);
    write_commit(&r, "a.txt", "a\n", "root");
    let root = rev(&r, "HEAD");
    run(&r, &["commit", "-q", "--allow-empty", "-m", "nothing"]).unwrap();
    let empty = rev(&r, "HEAD");

    let first = commit_files(&r, &root).unwrap();
    assert_eq!(first.len(), 1);
    assert_eq!(first[0].status, "A");
    assert!(commit_files(&r, &empty).unwrap().is_empty());

    for i in 0..5000 {
        let dir = r.join(format!("d{}", i % 50));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join(format!("f {i} ünï.txt")), format!("{i}\n")).unwrap();
    }
    run(&r, &["add", "-A"]).unwrap();
    run(&r, &["commit", "-q", "-m", "many"]).unwrap();
    let t = Instant::now();
    let files = commit_files(&r, &rev(&r, "HEAD")).unwrap();
    assert_eq!(files.len(), 5000);
    assert!(files.iter().all(|f| f.additions == Some(1)));
    assert!(t.elapsed().as_secs() < 30, "{:?}", t.elapsed());
}

#[test]
fn thousands_of_commits_page_in_order_within_a_budget() {
    let sb = Sandbox::new("cmp-many-commits");
    let r = sb.path("r");
    init(&r);
    write_commit(&r, "a.txt", "a\n", "base");
    let mut stream = String::new();
    for i in 0..3000 {
        let first = if i == 0 { "from refs/heads/main\n" } else { "" };
        stream.push_str(&format!(
            "commit refs/heads/big\ncommitter T <t@example.com> {} +0000\ndata {}\nc{i}\n{first}M 100644 inline n.txt\ndata {}\n{i}\n\n",
            1_700_000_000 + i,
            format!("c{i}").len(),
            i.to_string().len()
        ));
    }
    run_with(
        &r,
        &["fast-import", "--quiet"],
        &[],
        Some(stream.as_bytes()),
    )
    .unwrap();

    let t = Instant::now();
    let c = compare(&r, "refs/heads/main", "refs/heads/big", true).unwrap();
    assert_eq!((c.ahead, c.behind), (3000, 0));
    let (base, head) = (c.base.as_str(), c.head.as_str());
    let mut seen = 0;
    let mut newest_first = vec![];
    while seen < 3000 {
        let page = log_between(&r, base, head, seen, 200).unwrap();
        assert!(!page.is_empty(), "stopped at {seen}");
        newest_first.extend(page.iter().map(|c| c.subject.clone()));
        seen += page.len() as u32;
    }
    assert_eq!(newest_first.len(), 3000);
    assert_eq!(newest_first[0], "c2999");
    assert_eq!(newest_first[2999], "c0");
    assert!(log_between(&r, base, head, 3000, 200).unwrap().is_empty());
    assert!(t.elapsed().as_secs() < 60, "{:?}", t.elapsed());
}
