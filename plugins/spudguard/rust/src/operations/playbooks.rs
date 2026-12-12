//! Compare JSON packs with the v1 catalogue, never with a site's possibly tighter policy.
//! No action is callable. Field names and class codes here are data from the pack format.
use super::{keys, list, text};
use crate::json::{Json, object, parse};
use crate::{Result, live};
use std::collections::BTreeSet;

const SCHEMA: &str = "spudguard.custom-playbooks.v1";
const SEVERITY: [&str; 4] = ["low", "medium", "high", "critical"];
const MODES: [&str; 3] = [
    "autonomous_reversible",
    "autonomous_collect_and_stage",
    "human_approval_required",
];
const LINES: [&str; 3] = ["line2_may_propose", "line3_permitted", "line4_permitted"];
const BLOCK: &str = "block_address";
const RESTRICT: &str = "restrict_guest";
const ISOLATE: &str = "isolate_guest";
const COLLECT: &str = "collect_evidence";
const FIX: &str = "exact_undo_fix";
const GUEST: &[&str] = &[RESTRICT, COLLECT];
const LOGIN: &[&str] = &[BLOCK, RESTRICT, COLLECT];
const ESCALATED: &[&str] = &[ISOLATE, RESTRICT, COLLECT];
const REPAIR: &[&str] = &[FIX, RESTRICT, COLLECT];

// Scenario, minimum severity, mode index (most to least permissive), seconds to wait,
// actions on Lines 2 and 3 (same set), actions on Line 4.
struct Floor(
    &'static str,
    &'static str,
    usize,
    u32,
    &'static [&'static str],
    &'static [&'static str],
);
const CATALOGUE: [Floor; 16] = [
    Floor(
        "external_brute_force_no_success",
        "medium",
        0,
        0,
        &[BLOCK],
        &[BLOCK],
    ),
    Floor(
        "brute_force_then_login_success",
        "high",
        0,
        600,
        LOGIN,
        LOGIN,
    ),
    Floor(
        "unauthorized_root_shell_or_priv_esc",
        "high",
        0,
        600,
        GUEST,
        GUEST,
    ),
    Floor(
        "service_or_cron_persistence",
        "medium",
        1,
        600,
        REPAIR,
        GUEST,
    ),
    Floor(
        "trust_or_account_tampering",
        "medium",
        1,
        600,
        REPAIR,
        GUEST,
    ),
    Floor(
        "secret_or_canary_decoy_access",
        "high",
        1,
        600,
        GUEST,
        GUEST,
    ),
    Floor(
        "agentic_automated_attacker_burst",
        "high",
        0,
        600,
        GUEST,
        GUEST,
    ),
    Floor(
        "cross_source_intrusion_chain",
        "high",
        0,
        900,
        ESCALATED,
        GUEST,
    ),
    Floor("internal_lan_lateral_sweep", "medium", 1, 600, GUEST, GUEST),
    Floor(
        "outbound_c2_or_threat_intel_contact",
        "medium",
        1,
        900,
        ESCALATED,
        GUEST,
    ),
    Floor(
        "suspected_data_exfiltration_or_dns_tunnel",
        "medium",
        1,
        900,
        ESCALATED,
        GUEST,
    ),
    Floor(
        "gateway_exploit_against_exposed_service",
        "high",
        1,
        600,
        LOGIN,
        LOGIN,
    ),
    Floor(
        "defense_tool_tampering_or_sensor_blinded",
        "medium",
        2,
        600,
        GUEST,
        GUEST,
    ),
    Floor(
        "storage_or_backup_tampering_ransomware",
        "medium",
        2,
        900,
        ESCALATED,
        GUEST,
    ),
    Floor(
        "rogue_or_unexpected_lan_device",
        "medium",
        2,
        0,
        &[COLLECT],
        &[],
    ),
    Floor(
        "kev_exploited_service_exposure",
        "medium",
        2,
        0,
        &[FIX],
        &[],
    ),
];

fn strings(items: &[&str]) -> Json {
    Json::Array(items.iter().copied().map(Json::from).collect())
}

impl Floor {
    fn view(&self) -> Json {
        object([
            ("scenario_code", self.0.into()),
            ("severity_floor", self.1.into()),
            ("line4_yolo_mode", MODES[self.2].into()),
            ("owner_window_secs", self.3.into()),
            (LINES[0], strings(self.4)),
            (LINES[1], strings(self.4)),
            (LINES[2], strings(self.5)),
        ])
    }
}

fn rank(choices: &[&str], s: &str) -> Result<usize> {
    choices
        .iter()
        .position(|x| *x == s)
        .ok_or("Unknown policy level")
}

fn validate_texts(row: &Json, key: &str, signals: bool) -> Result<usize> {
    let mut unique = BTreeSet::new();
    for v in list(row, key, if signals { 24 } else { 8 })? {
        let value = text(Some(v), if signals { 64 } else { 160 })?;
        if !unique.insert(value)
            || (signals
                && !value
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"_-".contains(&b)))
        {
            return Err("Duplicate or invalid playbook item");
        }
    }
    Ok(unique.len())
}

fn actions<'a>(row: &'a Json, key: &str, allowed: &'a [&str]) -> Result<Vec<&'a str>> {
    if row.get(key).is_none() {
        return Ok(allowed.to_vec());
    }
    let mut kept = Vec::new();
    for item in list(row, key, 5)? {
        let name = text(Some(item), 32)?;
        if !allowed.contains(&name) || kept.contains(&name) {
            return Err("Added or duplicate action");
        }
        kept.push(name);
    }
    Ok(kept)
}

fn check_override(row: &Json, f: &Floor) -> Result<Json> {
    keys(
        row,
        &[
            "scenario_code",
            "enabled",
            "severity_floor",
            LINES[0],
            LINES[1],
            LINES[2],
            "line4_yolo_mode",
            "owner_window_secs",
            "max_lease_secs",
            "extra_checks",
            "extra_lookalike_disqualifiers",
            "operator_note",
        ],
    )?;
    let choice = |key, default| match row.get(key) {
        Some(v) => text(Some(v), 64),
        None => Ok(default),
    };
    let severity = choice("severity_floor", f.1)?;
    let mode = choice("line4_yolo_mode", MODES[f.2])?;
    if rank(&SEVERITY, severity)? < rank(&SEVERITY, f.1)? || rank(&MODES, mode)? < f.2 {
        return Err("A severity or approval floor would be weakened");
    }
    let enabled = match row.get("enabled") {
        None => true,
        Some(value) => value.bool().ok_or("Invalid enabled flag")?,
    };
    let wait = match row.get("owner_window_secs") {
        None => u64::from(f.3),
        Some(v) => v.uint().ok_or("Invalid owner window")?,
    };
    if !(u64::from(f.3)..=86400).contains(&wait) {
        return Err("Shortened or excessive owner window");
    }
    let l2 = actions(row, LINES[0], f.4)?;
    let l3 = actions(row, LINES[1], f.4)?;
    let mut l4 = actions(row, LINES[2], f.5)?;
    if row.get(LINES[2]).is_some() && l4.iter().any(|s| !l3.contains(s)) {
        return Err("Line 4 would exceed Line 3");
    }
    l4.retain(|s| l3.contains(s));
    // A single cap must satisfy every remaining timed action on every line.
    let mut caps = Vec::new();
    for (line, allowed) in [&l2, &l3, &l4].iter().enumerate() {
        for &class in allowed.iter() {
            match class {
                BLOCK => caps.push(900),
                RESTRICT | ISOLATE => caps.push(if line == 2 { 900 } else { 1800 }),
                _ => {}
            }
        }
    }
    if let Some(value) = row.get("max_lease_secs") {
        let cap = caps.into_iter().min().ok_or("No timed action to limit")?;
        if !value.uint().is_some_and(|n| (60..=cap).contains(&n)) {
            return Err("Lease outside compiled bounds");
        }
    }
    let checks = validate_texts(row, "extra_checks", false)?;
    let exclusions = validate_texts(row, "extra_lookalike_disqualifiers", false)?;
    Ok(object([
        ("scenario_code", f.0.into()),
        ("enabled", enabled.into()),
        ("severity_floor", severity.into()),
        ("line4_yolo_mode", mode.into()),
        ("owner_window_secs", wait.into()),
        (
            "max_lease_secs",
            row.get("max_lease_secs").cloned().unwrap_or(Json::Null),
        ),
        (LINES[0], strings(&l2)),
        (LINES[1], strings(&l3)),
        (LINES[2], strings(&l4)),
        ("extra_checks", checks.into()),
        ("extra_lookalike_disqualifiers", exclusions.into()),
    ]))
}

fn validate(pack: &Json) -> Result<(Vec<Json>, Vec<Json>)> {
    keys(
        pack,
        &[
            "schema",
            "pack_name",
            "pack_version",
            "overrides",
            "advisory_scenarios",
        ],
    )?;
    if pack.encode().len() > 65536
        || pack.get("schema").and_then(Json::str) != Some(SCHEMA)
        || !pack
            .get("pack_version")
            .and_then(Json::uint)
            .is_some_and(|n| u32::try_from(n).is_ok())
    {
        return Err("Invalid playbook pack");
    }
    text(pack.get("pack_name"), 64)?;
    let mut seen = BTreeSet::new();
    let mut changes = Vec::new();
    let mut advisory = Vec::new();
    for row in list(pack, "overrides", 16)? {
        let code = text(row.get("scenario_code"), 64)?;
        let floor = CATALOGUE
            .iter()
            .find(|f| f.0 == code)
            .ok_or("Unknown scenario")?;
        if !seen.insert(code) {
            return Err("Duplicate override");
        }
        if let Some(note) = row.get("operator_note") {
            text(Some(note), 500)?;
        }
        changes.push(check_override(row, floor)?);
    }
    for row in list(pack, "advisory_scenarios", 16)? {
        keys(
            row,
            &[
                "code",
                "title",
                "severity_floor",
                "trigger_signals",
                "checks",
                "lookalike_disqualifiers",
                "operator_note",
            ],
        )?;
        let code = text(row.get("code"), 64)?;
        if code.len() < 3
            || !code
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
            || CATALOGUE.iter().any(|f| f.0 == code)
            || !seen.insert(code)
        {
            return Err("Invalid or duplicate advisory code");
        }
        text(row.get("title"), 160)?;
        let severity = text(row.get("severity_floor"), 16)?;
        rank(&SEVERITY, severity)?;
        validate_texts(row, "trigger_signals", true)?;
        validate_texts(row, "checks", false)?;
        validate_texts(row, "lookalike_disqualifiers", false)?;
        if let Some(note) = row.get("operator_note") {
            text(Some(note), 500)?;
        }
        advisory.push(object([
            ("code", code.into()),
            ("severity_floor", severity.into()),
        ]));
    }
    Ok((changes, advisory))
}

pub(super) fn inventory(demo: bool) -> Result<Json> {
    let pack = if demo {
        Some((
            "demo",
            parse(
                r#"{"schema":"spudguard.custom-playbooks.v1","pack_name":"Example","pack_version":1,"overrides":[{"scenario_code":"external_brute_force_no_success","severity_floor":"high"}]}"#,
            )?,
        ))
    } else {
        live::pack()?
    };
    let mut source = "compiled_only";
    let (changes, advisory) = if let Some((name, value)) = pack {
        source = name;
        validate(&value)?
    } else {
        (vec![], vec![])
    };
    Ok(object([
        ("source", source.into()),
        (
            "playbooks",
            Json::Array(CATALOGUE.iter().map(Floor::view).collect()),
        ),
        ("overrides", Json::Array(changes)),
        ("advisory_scenarios", Json::Array(advisory)),
    ]))
}

pub(super) fn diff(input: &str) -> Result<Json> {
    let (changes, advisory) = validate(&parse(input)?)?;
    let original = CATALOGUE
        .iter()
        .filter(|f| {
            changes
                .iter()
                .any(|c| c.get("scenario_code").and_then(Json::str) == Some(f.0))
        })
        .map(Floor::view)
        .collect();
    Ok(object([
        ("compiled", Json::Array(original)),
        ("proposed", Json::Array(changes)),
        ("advisory_scenarios", Json::Array(advisory)),
        ("applied", false.into()),
    ]))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_floor_is_accepted_and_lowering_it_fails() {
        for f in &CATALOGUE {
            let Json::Object(fields) = f.view() else {
                unreachable!()
            };
            assert!(check_override(&f.view(), f).is_ok());
            for (key, bad) in [
                ("severity_floor", Json::from("low")),
                ("owner_window_secs", 86401.into()),
                ("line4_permitted", strings(&[ISOLATE])),
                ("max_lease_secs", 1801.into()),
                ("bypass", true.into()),
            ] {
                let mut changed = fields.clone();
                changed.insert(key.to_string(), bad);
                assert!(check_override(&Json::Object(changed), f).is_err());
            }
        }
    }
    #[test]
    fn validate_the_whole_pack_without_echoing_notes() {
        let input = r#"{"schema":"spudguard.custom-playbooks.v1","pack_name":"Example","pack_version":1,"overrides":[{"scenario_code":"service_or_cron_persistence","line3_permitted":[],"max_lease_secs":1800,"operator_note":"omit me"}]}"#;
        let output = diff(input).unwrap().encode();
        assert!(!output.contains("omit me"));
        for bad in [
            input.replace("1800", "59"),
            input.replace("1800", "1801"),
            input.replace("[]", "[],\"line4_permitted\":[\"restrict_guest\"]"),
            input.replace("[]", "[],\"owner_window_secs\":599"),
            input.replace("[]", "[],\"line4_yolo_mode\":\"autonomous_reversible\""),
        ] {
            assert!(diff(&bad).is_err());
        }
    }
}
