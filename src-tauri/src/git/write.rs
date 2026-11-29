use git2::{Repository, Signature};
use std::path::Path;

fn open_repo(path: &str) -> Result<Repository, String> {
    Repository::open(path).map_err(|e| format!("Git error: {e}"))
}

#[tauri::command]
pub fn git_stage_file(path: String, file: String) -> Result<(), String> {
    let repo = open_repo(&path)?;
    let mut index = repo.index().map_err(|e| format!("Index error: {e}"))?;
    index
        .add_path(Path::new(&file))
        .map_err(|e| format!("Stage error: {e}"))?;
    index.write().map_err(|e| format!("Index write: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn git_unstage_file(path: String, file: String) -> Result<(), String> {
    let repo = open_repo(&path)?;
    let head = repo
        .revparse_single("HEAD")
        .map_err(|e| format!("HEAD error: {e}"))?;
    repo.reset_default(Some(&head), [Path::new(&file)])
        .map_err(|e| format!("Unstage error: {e}"))?;
    let mut index = repo.index().map_err(|e| format!("Index error: {e}"))?;
    index.write().map_err(|e| format!("Index write: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn git_commit(path: String, message: String) -> Result<String, String> {
    let message = message.trim().to_string();
    if message.is_empty() {
        return Err("Commit message is empty".to_string());
    }
    let repo = open_repo(&path)?;
    let mut index = repo.index().map_err(|e| format!("Index error: {e}"))?;
    let tree_id = index.write_tree().map_err(|e| format!("Tree error: {e}"))?;
    let tree = repo.find_tree(tree_id).map_err(|e| format!("Tree error: {e}"))?;
    let signature = repo
        .signature()
        .or_else(|_| Signature::now("NEXTERM", "nexterm@local"))
        .map_err(|e| format!("Signature error: {e}"))?;
    let parent = repo
        .head()
        .and_then(|h| h.peel_to_commit())
        .map_err(|e| format!("HEAD error: {e}"))?;
    let oid = repo
        .commit(
            Some("HEAD"),
            &signature,
            &signature,
            &message,
            &tree,
            &[&parent],
        )
        .map_err(|e| format!("Commit error: {e}"))?;
    Ok(oid.to_string())
}

#[tauri::command]
pub fn git_checkout_branch(path: String, branch: String) -> Result<(), String> {
    if branch.is_empty() || branch.contains("..") || branch.contains(' ') || branch.starts_with('-') {
        return Err("Only a local branch name can be checked out".to_string());
    }
    let repo = open_repo(&path)?;
    let refname = format!("refs/heads/{branch}");
    repo.set_head(&refname).map_err(|e| format!("Checkout error: {e}"))?;
    let mut opts = git2::build::CheckoutBuilder::new();
    opts.safe();
    repo.checkout_head(Some(&mut opts))
        .map_err(|e| format!("Checkout error: {e}"))?;
    Ok(())
}
