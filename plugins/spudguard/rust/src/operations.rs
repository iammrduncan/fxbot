//! Pure previews. Only the playbook inventory reads owner-configured data.
mod playbooks;

use crate::Result;
use crate::json::{Json, object, parse};

pub fn run(argv: &[String], input: &str, demo: bool) -> Result<Json> {
    match argv[0].as_str() {
        "playbooks" => playbooks::inventory(demo),
        "playbook-diff" => playbooks::diff(input),
        "advisory-note" => advisory(&argv[1], input),
        "propose-window" => proposal(argv, input),
        "render-resource-dropin" => dropin(argv),
        _ => Err("Unknown preview"),
    }
}

fn keys(value: &Json, allowed: &[&str]) -> Result<()> {
    match value {
        Json::Object(map) if map.keys().all(|s| allowed.contains(&s.as_str())) => Ok(()),
        _ => Err("Expected an object with only documented fields"),
    }
}

fn text(value: Option<&Json>, max: usize) -> Result<&str> {
    let s = value.and_then(Json::str).ok_or("Missing text")?;
    if s.trim().is_empty()
        || s.chars().count() > max
        || s.chars().any(|c| {
            c.is_control()
                || matches!(c as u32,
        0xad | 0x34f | 0x61c | 0x180b..=0x180f | 0x200b..=0x200f | 0x2028..=0x202e | 0x2060..=0x206f
        | 0xfe00..=0xfe0f | 0xfeff | 0xfff0..=0xffff | 0xe0000..=0xe0fff)
        })
    {
        return Err("Empty, hidden or oversized text");
    }
    Ok(s)
}

fn list<'a>(value: &'a Json, key: &str, max: usize) -> Result<&'a [Json]> {
    match value.get(key) {
        None => Ok(&[]),
        Some(v) => v
            .array()
            .filter(|a| a.len() <= max)
            .ok_or("Missing or oversized list"),
    }
}

// The case ID belongs to fxbot. Only reply has the shape of a Line 3 external reply.
fn advisory(case_id: &str, input: &str) -> Result<Json> {
    if input.len() > 16 * 1024 {
        return Err("Advisory too large");
    }
    let reply = parse(input)?;
    keys(
        &reply,
        &[
            "execution_authority",
            "advisory_summary",
            "confidence",
            "suggested_checks",
            "agrees_with_line2",
        ],
    )?;
    if reply.get("execution_authority").and_then(Json::str) != Some("none")
        || !matches!(
            reply.get("confidence").and_then(Json::str),
            Some("low" | "medium" | "high")
        )
        || !matches!(
            reply.get("agrees_with_line2"),
            None | Some(Json::Bool(_) | Json::Null)
        )
    {
        return Err("Invalid advisory reply");
    }
    let summary = reply
        .get("advisory_summary")
        .and_then(Json::str)
        .ok_or("Missing summary")?;
    text(Some(&Json::from(summary.replace('\n', " "))), 1000)?;
    for check in list(&reply, "suggested_checks", 8)? {
        text(Some(check), 200)?;
    }
    Ok(object([
        ("case_id", case_id.into()),
        ("reply", reply),
        ("applied", false.into()),
    ]))
}

fn proposal(argv: &[String], input: &str) -> Result<Json> {
    let body = parse(input)?;
    keys(&body, &["reason"])?;
    let reason = text(body.get("reason"), 160)?;
    if reason.trim() != reason {
        return Err("Trim the reason first");
    }
    let hours = argv[3].parse::<u32>().map_err(|_| "Invalid hours")?;
    Ok(object([
        ("kind", argv[1].as_str().into()),
        ("hours", hours.into()),
        (
            "scope",
            argv.get(5)
                .map(|s| Json::from(s.as_str()))
                .unwrap_or(Json::Null),
        ),
        ("reason", reason.into()),
        ("applied", false.into()),
    ]))
}

fn dropin(argv: &[String]) -> Result<Json> {
    let number = |index: usize, default: u64| -> Result<u64> {
        argv.get(index)
            .map_or(Ok(default), |s| s.parse().map_err(|_| "Invalid budget"))
    };
    let (memory, cpu, mib) = (number(2, 32_000_000)?, number(4, 50)?, number(6, 5120)?);
    let systemd = format!("[Service]\nMemoryMax={memory}\nCPUQuota={cpu}%\n");
    let blackbox = format!(
        "[blackbox]\nenabled = true\nmax_bytes = {}\nmin_free_bytes = 2147483648\non_full = \"keep_oldest\"\nsegment_max_bytes = 16777216\nallow_pull = false\n",
        mib * 1_048_576
    );
    Ok(object([
        ("systemd",systemd.into()),("blackbox",blackbox.into()),("applied",false.into()),
        ("review","Measure the sensor and helpers together. Review free space, recording policy and current pull settings on one host before rollout.".into()),
        ("above_target",(memory>32_000_000).into()),
    ]))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn advisory_rejects_every_extra_power_and_hidden_text() {
        let valid = r#"{"execution_authority":"none","advisory_summary":"Review\nrecords","confidence":"low","suggested_checks":["Check freshness"],"agrees_with_line2":true}"#;
        assert!(advisory("example", valid).is_ok());
        for bad in [
            valid.replace("none", "owner"),
            valid.replace("execution_authority", "execute"),
            valid.replace("true", "1"),
            valid.replace("low", "certain"),
            valid.replace("Check", r"\u202e"),
            valid.replace("Review", &"x".repeat(1001)),
            valid.replace("true", r#"true,"approved":false"#),
        ] {
            assert!(advisory("example", &bad).is_err());
        }
    }
}
