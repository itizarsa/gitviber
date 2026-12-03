//! A commit's details: signature and trailers.

use super::{command, run_text, validate_rev};
use crate::process::exec;
use serde::Serialize;
use std::path::Path;
use std::time::Duration;

/// Where git leaves a message for the next commit, in the order `git commit` joins them.
pub(super) const PREPARED: [&str; 2] = ["SQUASH_MSG", "MERGE_MSG"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetails {
    /// `%G?`: G good, U good but of unknown validity, X/Y good but expired signature/key,
    /// R good but revoked key, B bad, E can't be checked (e.g. missing key), N none.
    pub signature: String,
    pub signer: String,
    /// `commit.gpgSign` is on, so an unsigned commit is worth pointing out.
    pub sign_expected: bool,
    /// Key and value of each trailer (Co-authored-by, Signed-off-by…), in order.
    pub trailers: Vec<(String, String)>,
}

/// What the commit header shows beyond the log: verifying a signature runs gpg or ssh, so
/// it's asked for one commit at a time.
pub fn commit_details(repo: &Path, sha: &str) -> Result<CommitDetails, String> {
    validate_rev(sha)?;
    let out = exec(
        command(
            repo,
            &[
                "log",
                "-1",
                "--format=%G?%x1f%GS%x1f%(trailers:only,unfold)",
                sha,
                "--",
            ],
        ),
        "git log",
        &[],
        None,
        // A verifier waiting on a key server shouldn't leave the header loading for good.
        Some(Duration::from_secs(10)),
    )?;
    let out = String::from_utf8_lossy(&out);
    let mut f = out.splitn(3, '\x1f');
    let mut next = || f.next().unwrap_or_default().trim().to_string();
    let (mut signature, signer, trailers) = (next(), next(), next());
    // An ssh signature with no gpg.ssh.allowedSignersFile reads as N, as if there were none.
    if signature == "N" {
        let raw = run_text(repo, &["cat-file", "commit", sha])?;
        let header = raw.split("\n\n").next().unwrap_or_default();
        if header.lines().any(|l| l.starts_with("gpgsig")) {
            signature = "E".into();
        }
    }
    let sign_expected = run_text(repo, &["config", "--type=bool", "commit.gpgSign"])
        .is_ok_and(|v| v.trim() == "true");
    Ok(CommitDetails {
        signature,
        signer,
        sign_expected,
        trailers: trailers
            .lines()
            .filter_map(|l| l.split_once(':'))
            .map(|(k, v)| (k.trim().to_string(), v.trim().to_string()))
            .collect(),
    })
}
