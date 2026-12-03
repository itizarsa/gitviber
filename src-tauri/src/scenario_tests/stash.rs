//! Reading the stash: the list, and a stash's files.

use super::*;

/// A stash made outside the app (with untracked files) is listed, and its files and untracked
/// side read.
#[test]
fn a_stash_with_untracked_files_is_listed_and_read() {
    let sb = Sandbox::new("stash");
    let r = sb.path("r");
    init(&r);
    write_commit(&r, "a.txt", "a\n", "base");
    fs::write(r.join("a.txt"), "a changed\n").unwrap();
    fs::write(r.join("new.txt"), "new\n").unwrap();
    run(&r, &["stash", "push", "-q", "-u", "-m", "wip: both"]).unwrap();
    let list = stashes(&r).unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].message, "On main: wip: both");
    let files = stash_files(&r, &list[0].sha).unwrap();
    assert_eq!(files.files.len(), 1);
    assert_eq!(files.files[0].path, "a.txt");
    assert_eq!(files.untracked.len(), 1);
    assert_eq!(
        (
            files.untracked[0].path.as_str(),
            files.untracked[0].status.as_str()
        ),
        ("new.txt", "?")
    );
    // The untracked side opens as a diff from nothing.
    let u = files.untracked_sha.unwrap();
    let pair = diff_pair(&r, "commit", "new.txt", None, Some(&u), None, None, |_| {
        FileText::default()
    })
    .unwrap();
    assert_eq!(
        (pair.original.exists, pair.modified.text.as_str()),
        (false, "new\n")
    );
}
