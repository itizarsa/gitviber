//! The commit identity (user.name / user.email), global and per repository.

use super::run_text;
use std::path::Path;

/// A config value, trimmed; None when unset or empty. `scope`: `--local` or `--global` to
/// read one file, else git's resolved value.
pub fn config_value(repo: &Path, scope: Option<&str>, key: &str) -> Option<String> {
    let mut args = vec!["config"];
    args.extend(scope);
    args.extend(["--get", key]);
    run_text(repo, &args)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}
