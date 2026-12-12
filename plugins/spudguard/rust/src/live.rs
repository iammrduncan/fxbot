//! The operator chooses sources at startup. Requests never supply a URL or a file path.
mod cli;
mod console;
mod network;

use crate::{Json, MAX_OUTPUT, Result, UNAVAILABLE, parse};
use std::fs::{self, File};
use std::io::Read;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};

const INVALID: &str = "Check the configured SpudGuard file and its permissions";

fn configured(key: &str) -> bool {
    std::env::var_os(key).is_some()
}
fn setting(key: &str) -> Result<String> {
    std::env::var(key).map_err(|_| UNAVAILABLE)
}

fn canonical(p: &Path) -> Result<()> {
    if !p.is_absolute()
        || p.parent().is_none()
        || p.as_os_str().len() > 4096
        || p.to_string_lossy().chars().any(char::is_control)
        || p.canonicalize().map_err(|_| INVALID)?.as_os_str() != p.as_os_str()
    {
        return Err(INVALID);
    }
    Ok(())
}

fn path(key: &str, dir: bool) -> Result<PathBuf> {
    let p = PathBuf::from(setting(key)?);
    canonical(&p)?;
    let m = fs::symlink_metadata(&p).map_err(|_| INVALID)?;
    if (if dir { !m.is_dir() } else { !m.is_file() }) || m.mode() & 0o022 != 0 {
        return Err(INVALID);
    }
    Ok(p)
}

pub(crate) fn read_file(p: &Path, max: usize) -> Result<String> {
    canonical(p)?;
    let before = fs::symlink_metadata(p).map_err(|_| INVALID)?;
    if !before.is_file() || before.mode() & 0o7777 != 0o600 || before.len() > max as u64 {
        return Err(INVALID);
    }
    #[cfg(target_os = "linux")]
    if before.uid() != fs::metadata("/proc/self").map_err(|_| INVALID)?.uid() {
        return Err(INVALID);
    }
    let f = File::open(p).map_err(|_| INVALID)?;
    let after = f.metadata().map_err(|_| INVALID)?;
    if before.dev() != after.dev() || before.ino() != after.ino() || before.mode() != after.mode() {
        return Err(INVALID);
    }
    let mut bytes = String::new();
    f.take(max as u64 + 1)
        .read_to_string(&mut bytes)
        .map_err(|_| INVALID)?;
    if bytes.len() > max {
        return Err(INVALID);
    }
    Ok(bytes)
}

fn read(key: &str, max: usize) -> Result<Json> {
    let doc = parse(&read_file(Path::new(&setting(key)?), max)?)?;
    if !matches!(doc, Json::Object(_)) || !crate::advisory_only(&doc) {
        return Err(INVALID);
    }
    Ok(doc)
}

pub fn pack() -> Result<Option<(&'static str, Json)>> {
    if configured("SPUDGUARD_PLAYBOOKS") {
        Ok(Some(("file", read("SPUDGUARD_PLAYBOOKS", 65536)?)))
    } else if configured("SPUDGUARD_CONSOLE_URL") {
        Ok(Some(("console", console::fetch(&["playbooks".into()])?)))
    } else {
        Ok(None)
    }
}

pub fn fetch(argv: &[String]) -> Result<Json> {
    let cmd = argv[0].as_str();
    let console = configured("SPUDGUARD_CONSOLE_URL");
    let snapshot = configured("SPUDGUARD_SNAPSHOT");
    match cmd {
        "readiness" => cli::readiness(),
        "blackbox-audit" => cli::blackbox(argv),
        "blackbox-storage" if configured("SPUDGUARD_STATE") => cli::blackbox(argv),
        "backups" if configured("SPUDGUARD_BACKUPS") => read("SPUDGUARD_BACKUPS", 512 * 1024),
        "brief" if configured("SPUDGUARD_BRIEF") => {
            let mut doc = read("SPUDGUARD_BRIEF", MAX_OUTPUT)?;
            if snapshot {
                let health = read("SPUDGUARD_SNAPSHOT", MAX_OUTPUT)?;
                let last = health.get("last_audit").or_else(|| {
                    health
                        .get("feeds")?
                        .get("agents")?
                        .get("last_blackbox_audit")
                });
                if let (Some(last), Json::Object(map)) = (last, &mut doc) {
                    if crate::cases::offline(&health) {
                        map.insert("offline_only".into(), true.into());
                    }
                    map.insert("last_audit".into(), last.clone());
                }
            }
            Ok(doc)
        }
        "network-summary" if configured("SPUDGUARD_NETWORK") => {
            network::daily(&read("SPUDGUARD_NETWORK", MAX_OUTPUT)?)
        }
        _ if snapshot => {
            let doc = read("SPUDGUARD_SNAPSHOT", MAX_OUTPUT)?;
            // A live console can have no JSON case store. A selected local store
            // stays authoritative, even for an empty list or a missing case.
            let has_cases = ["cases", "case_details", "event"]
                .iter()
                .any(|key| doc.get(key).is_some());
            match cmd {
                "cases" | "case-detail" | "export-case" if console && !has_cases => {
                    console::fetch(argv)
                }
                "network-summary" if console && doc.get("network_summary").is_none() => {
                    network::traffic(&console::fetch(argv)?)
                }
                _ => Ok(doc),
            }
        }
        "network-summary" if console => network::traffic(&console::fetch(argv)?),
        _ if console => console::fetch(argv),
        _ => Err(UNAVAILABLE),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::{PermissionsExt, symlink};
    #[test]
    fn reject_links_overruns_and_public_files() {
        let dir = std::env::current_dir()
            .unwrap()
            .join(format!("test-source-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let file = dir.join("sample");
        let link = dir.join("link");
        fs::write(&file, "{}").unwrap();
        fs::set_permissions(&file, fs::Permissions::from_mode(0o600)).unwrap();
        symlink(&file, &link).unwrap();
        assert_eq!(read_file(&file, 2).unwrap(), "{}");
        assert!(read_file(&link, 2).is_err());
        assert!(read_file(&dir.join("./sample"), 2).is_err());
        assert!(read_file(&file, 1).is_err());
        fs::set_permissions(&file, fs::Permissions::from_mode(0o644)).unwrap();
        assert!(read_file(&file, 2).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
