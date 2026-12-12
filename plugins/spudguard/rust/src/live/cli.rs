//! Arguments reach one of two installed executables, never a command interpreter.
use super::{configured, path};
use crate::{Json, MAX_OUTPUT, Result, device_id, object, parse};
use std::io::Read;
use std::os::{
    fd::OwnedFd,
    unix::{fs::MetadataExt, net::UnixStream},
};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const FAILED: &str = "Local SpudGuard check failed or timed out";
const INVALID: &str = "Unrecognized local report";

fn command(program: &str) -> Result<Command> {
    for dir in ["/usr/local/bin", "/usr/bin", "/opt/spudguard/bin"] {
        let file = Path::new(dir).join(program);
        if !file.try_exists().map_err(|_| FAILED)? {
            continue;
        }
        // Use only system installations. Never follow a link or run a set-ID
        // program or one replaceable by an unprivileged account.
        for component in file.ancestors() {
            let meta = component.symlink_metadata().map_err(|_| FAILED)?;
            if meta.uid() != 0
                || meta.mode() & 0o6022 != 0
                || if component == file {
                    !meta.is_file() || meta.mode() & 0o111 == 0
                } else {
                    !meta.is_dir()
                }
            {
                return Err("Check the installed SpudGuard program and its parent folders");
            }
        }
        let mut cmd = Command::new(file);
        cmd.env_clear().stdin(Stdio::null()).stderr(Stdio::null());
        return Ok(cmd);
    }
    Err("Required SpudGuard program not installed")
}

fn output(mut cmd: Command) -> Result<(i32, Json)> {
    // A private socket gives stdout a deadline without a pipe reader thread that could outlive a request.
    let (mut reader, writer) = UnixStream::pair().map_err(|_| FAILED)?;
    let mut child = cmd
        .stdout(Stdio::from(OwnedFd::from(writer)))
        .spawn()
        .map_err(|_| FAILED)?;
    drop(cmd);
    let end = Instant::now() + Duration::from_secs(4);
    let mut read = || -> Result<(i32, Json)> {
        let mut bytes = Vec::new();
        let mut block = [0; 8192];
        loop {
            reader
                .set_read_timeout(Some(
                    end.checked_duration_since(Instant::now()).ok_or(FAILED)?,
                ))
                .map_err(|_| FAILED)?;
            let n = reader.read(&mut block).map_err(|_| FAILED)?;
            if n == 0 {
                break;
            }
            if n + bytes.len() > MAX_OUTPUT {
                return Err(FAILED);
            }
            bytes.extend_from_slice(&block[..n]);
        }
        while Instant::now() < end {
            if let Some(status) = child.try_wait().map_err(|_| FAILED)? {
                let code = status.code().ok_or(FAILED)?;
                if !matches!(code, 0 | 3 | 4) {
                    return Err(FAILED);
                }
                let doc = parse(std::str::from_utf8(&bytes).map_err(|_| INVALID)?)?;
                if !crate::advisory_only(&doc) {
                    return Err(INVALID);
                }
                return Ok((code, doc));
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        Err(FAILED)
    };
    let result = read();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

fn schema(doc: &Json, name: &str) -> Result<()> {
    if doc.get("schema").and_then(Json::str) == Some(name) {
        Ok(())
    } else {
        Err(INVALID)
    }
}

pub(super) fn blackbox(argv: &[String]) -> Result<Json> {
    let mut cmd = command("spudd")?;
    if configured("SPUDGUARD_SITE") {
        cmd.arg("--site").arg(path("SPUDGUARD_SITE", false)?);
    }
    let audit = argv[0] == "blackbox-audit";
    cmd.arg(if audit {
        "blackbox-audit"
    } else {
        "blackbox-storage"
    })
    .arg("--state")
    .arg(path("SPUDGUARD_STATE", true)?);
    if audit {
        cmd.arg("--pull-inbox")
            .arg(path("SPUDGUARD_PULL_INBOX", true)?);
        if argv[1] == "--random" {
            cmd.arg("--random");
        } else {
            cmd.arg("--device").arg(&argv[2]);
        }
        let window = argv
            .windows(2)
            .find(|p| p[0] == "--window-seconds")
            .map_or("1800", |p| p[1].as_str());
        cmd.args([
            "--window-seconds",
            window,
            "--max-records",
            "1024",
            "--max-bytes",
            "2097152",
            "--ttl-seconds",
            "1800",
        ]);
    } else {
        cmd.arg("--json");
    }
    let (code, doc) = output(cmd)?;
    if code != 0 {
        return Err(FAILED);
    }
    if audit {
        return audit_receipt(&doc);
    }
    schema(&doc, "spudguard.blackbox.storage.v1")?;
    Ok(doc)
}

// Keep the identifiers needed to follow the pull. Never return a manager path.
fn audit_receipt(doc: &Json) -> Result<Json> {
    let field = |key| doc.get(key).and_then(Json::str).ok_or(INVALID);
    let time = |key| doc.get(key).and_then(Json::uint).ok_or(INVALID);
    let id = |key, prefix: &str| -> Result<Json> {
        let value = field(key)?;
        if !value
            .strip_prefix(prefix)
            .is_some_and(|s| s.len() == 16 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        {
            return Err(INVALID);
        }
        Ok(value.into())
    };
    let day = field("utc_day")?;
    if !device_id(field("device")?)
        || !matches!(field("trigger_kind")?, "manual_device" | "manual_random")
        || day.len() != 10
        || !day.bytes().all(|b| b.is_ascii_digit() || b == b'-')
    {
        return Err(INVALID);
    }
    Ok(object([
        ("status", "queued".into()),
        ("audit_id", id("audit_id", "audit-")?),
        ("pull_id", id("pull_id", "pull-")?),
        ("device", field("device")?.into()),
        ("trigger_kind", field("trigger_kind")?.into()),
        ("utc_day", day.into()),
        ("from_ms", time("from_ms")?.into()),
        ("to_ms", time("to_ms")?.into()),
        ("expires_ms", time("expires_ms")?.into()),
    ]))
}

fn check(verb: &str, name: &str) -> Result<(i32, Json)> {
    let mut cmd = command("spudctl")?;
    cmd.args([verb, "--input"])
        .arg(path(name, false)?)
        .arg("--json");
    output(cmd)
}

pub(super) fn readiness() -> Result<Json> {
    let mut verdict = "not_evaluated";
    let mut recovery = "not_evaluated";
    if configured("SPUDGUARD_READINESS") {
        let (code, report) = check("readiness-check", "SPUDGUARD_READINESS")?;
        schema(&report, "spudguard.action-readiness.v1")?;
        verdict = match (code, report.get("verdict").and_then(Json::str)) {
            (0, Some("allow_for_approval")) => "allow_for_approval",
            (3, Some("hold")) => "hold",
            (4, Some("refuse")) => "refuse",
            _ => return Err(INVALID),
        };
        if report.get("execution_available").and_then(Json::bool) != Some(false)
            || report.get("grants_authority").and_then(Json::bool) != Some(false)
            || report.get("requires_owner_signature").and_then(Json::bool) != Some(true)
        {
            return Err(INVALID);
        }
    }
    if configured("SPUDGUARD_RECOVERY") {
        let (code, report) = check("recovery-check", "SPUDGUARD_RECOVERY")?;
        schema(&report, "spudguard.recovery-checklist.v1")?;
        recovery = match (code, report.get("status").and_then(Json::str)) {
            (0, Some("fully_recovered")) => "fully_recovered",
            (3, Some("incomplete")) => "incomplete",
            (3, Some("containment_active")) => "containment_active",
            (4, Some("containment_released_credentials_pending")) => {
                "containment_released_credentials_pending"
            }
            _ => return Err(INVALID),
        };
    }
    Ok(object([
        ("verdict", verdict.into()),
        ("recovery", recovery.into()),
        (
            "stage_a3",
            "FIDO2 owner approval outside fxbot, not verified".into(),
        ),
        ("stage_a4", "Existing holds unchanged, not verified".into()),
        ("execution_available", false.into()),
    ]))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_project_the_receipt() {
        let doc = object([
            ("audit_id", "audit-0123456789abcdef".into()),
            ("device", "a".repeat(64).into()),
            ("pull_id", "pull-0123456789abcdef".into()),
            ("trigger_kind", "manual_random".into()),
            ("utc_day", "2030-01-01".into()),
            ("from_ms", 1.into()),
            ("to_ms", 2.into()),
            ("expires_ms", 3.into()),
            ("ticket_path", "omit".into()),
        ]);
        let data = audit_receipt(&doc).unwrap();
        assert!(!data.encode().contains("omit"));
        assert_eq!(data.get("status").and_then(Json::str), Some("queued"));
        assert!(audit_receipt(&object([])).is_err());
    }
}
