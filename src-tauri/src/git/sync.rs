//! Where a branch pushes to, and the base its pushed history starts from.

use super::{config_value, run_text};
use serde::Serialize;
use std::path::Path;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushTarget {
    pub remote: String,
    /// The remote branch it lands on, e.g. origin/dev; None until it exists there.
    pub branch: Option<String>,
    /// Commits it doesn't have yet.
    pub ahead: u32,
}

/// `@{push}` for a branch. Under the default `push.default=simple`, git won't name it for a
/// triangular setup although the push itself works; `current` is what it does then.
pub(super) fn push_target(repo: &Path, branch: &str) -> Option<PushTarget> {
    let mode = config_value(repo, None, "push.default");
    let mut args = vec![];
    if matches!(mode.as_deref(), None | Some("simple")) {
        args.extend(["-c", "push.default=current"]);
    }
    let reference = format!("refs/heads/{branch}");
    args.extend([
        "for-each-ref",
        "--format=%(push:remotename)%1f%(push:short)%1f%(push:track,nobracket)",
        &reference,
    ]);
    let out = run_text(repo, &args).ok()?;
    let f: Vec<&str> = out.trim_end_matches('\n').split('\x1f').collect();
    let remote = f.first().filter(|r| !r.is_empty())?.to_string();
    let track = f.get(2).copied().unwrap_or_default();
    let exists = f.get(1).is_some_and(|b| !b.is_empty()) && track != "gone";
    let ahead = track
        .split(", ")
        .find_map(|p| p.strip_prefix("ahead "))
        .and_then(|n| n.parse().ok())
        .unwrap_or(0);
    Some(PushTarget {
        branch: exists.then(|| f[1].to_string()),
        remote,
        ahead,
    })
}

/// What counts as pushed for HEAD: the branch `git push` lands on (a fork pushes to origin
/// while pulling from upstream), else the upstream.
pub(super) fn pushed_base(repo: &Path) -> String {
    run_text(repo, &["symbolic-ref", "--short", "-q", "HEAD"])
        .ok()
        .and_then(|b| push_target(repo, b.trim()))
        .and_then(|p| p.branch)
        .unwrap_or_else(|| "@{upstream}".into())
}
