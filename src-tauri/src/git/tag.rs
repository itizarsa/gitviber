//! Tags, local and on remotes.

use super::run_text;
use std::path::Path;

/// Tag names, newest first.
pub fn tags(repo: &Path) -> Result<Vec<String>, String> {
    let out = run_text(
        repo,
        &[
            "for-each-ref",
            "--sort=-creatordate",
            "--format=%(refname:lstrip=2)",
            "refs/tags",
        ],
    )?;
    Ok(out.lines().map(str::to_string).collect())
}
