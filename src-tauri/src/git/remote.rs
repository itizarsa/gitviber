//! Remotes: listing and editing them, and their URLs.

use super::run_text;
use std::path::Path;

/// Any remote-tracking branch of origin's: none means nothing is known to be on origin.
pub(super) fn has_origin(repo: &Path) -> bool {
    run_text(repo, &["for-each-ref", "--count=1", "refs/remotes/origin"])
        .is_ok_and(|s| !s.trim().is_empty())
}

/// Each remote with the URL it fetches from, as `remote_url` reads it (`insteadOf` applied),
/// from one `git remote -v`. None without a URL, where get-url would echo the name back.
pub fn remote_urls(repo: &Path) -> Result<Vec<(String, Option<String>)>, String> {
    let out = run_text(repo, &["remote", "-v"])?;
    let mut list: Vec<(String, Option<String>)> = vec![];
    for line in out.lines() {
        // `<name>\t<url> (fetch)`, a partial clone's with ` [<filter>]` after; `<name>\t` alone
        // for a remote without a URL.
        let (name, rest) = line.split_once('\t').unwrap_or((line, ""));
        let url = rest.rfind(" (fetch)").map(|i| rest[..i].to_string());
        match list.iter_mut().find(|(n, _)| n == name) {
            Some((_, u)) => {
                if u.is_none() {
                    *u = url;
                }
            }
            None => list.push((name.to_string(), url)),
        }
    }
    Ok(list)
}

/// The config an unpublished branch goes by, read in one `git config`: status reads it on
/// every refresh.
#[derive(Default)]
pub(super) struct PublishConfig {
    /// `branch.<b>.merge`: a checked-out PR's refs/pull/<n>/head, for one.
    pub merge: Option<String>,
    push_remote: Option<String>,
    push_default: Option<String>,
}

pub(super) fn publish_config(repo: &Path, branch: Option<&str>) -> PublishConfig {
    // git prints keys with the section and name lowercased; the branch keeps its case.
    let mut pattern = r"^remote\.pushdefault$".to_string();
    if let Some(b) = branch {
        let mut escaped = String::new();
        for c in b.chars() {
            if r"\.^$*+?()[]{}|".contains(c) {
                escaped.push('\\');
            }
            escaped.push(c);
        }
        pattern.push_str(&format!(r"|^branch\.{escaped}\.(merge|pushremote)$"));
    }
    let out = run_text(repo, &["config", "--get-regexp", &pattern]).unwrap_or_default();
    let mut config = PublishConfig::default();
    for line in out.lines() {
        let (key, value) = line.split_once(' ').unwrap_or((line, ""));
        let slot = if key == "remote.pushdefault" {
            &mut config.push_default
        } else if key.ends_with(".merge") {
            &mut config.merge
        } else {
            &mut config.push_remote
        };
        // The last one wins, as with `git config --get`.
        *slot = Some(value.to_string()).filter(|v| !v.is_empty());
    }
    config
}

/// `publish_remote` for a caller that has the remotes and the config at hand already.
pub(super) fn publish_remote_among(
    all: &[String],
    config: &PublishConfig,
) -> Result<String, String> {
    let exists = |r: &&String| all.contains(r);
    let configured = config
        .push_remote
        .as_ref()
        .filter(exists)
        .or_else(|| config.push_default.as_ref().filter(exists))
        .cloned();
    if let Some(r) = configured {
        return Ok(r);
    }
    match all {
        [] => Err("This repository has no remote to publish to. Add one first, e.g. `git remote add origin <url>`.".into()),
        [only] => Ok(only.clone()),
        _ if all.iter().any(|r| r == "origin") => Ok("origin".into()),
        _ => Err(format!(
            "This repository has several remotes ({}). Choose one to publish to.",
            all.join(", ")
        )),
    }
}
