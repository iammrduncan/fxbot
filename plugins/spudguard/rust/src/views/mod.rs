//! Project documented fields only. An absent measurement stays unknown.
mod fleet;
mod reports;

use crate::json::{Json, object};
use crate::{Result, SEVERITIES, UNAVAILABLE};

pub(super) fn at<'a>(v: &'a Json, path: &[&str]) -> &'a Json {
    path.iter()
        .try_fold(v, |v, key| v.get(key))
        .unwrap_or(&Json::Null)
}

fn number(row: &Json, key: &str) -> Json {
    row.get(key)
        .and_then(Json::uint)
        .map_or(Json::Null, Json::from)
}

fn flag(row: &Json, key: &str) -> Json {
    row.get(key)
        .and_then(Json::bool)
        .map_or(Json::Null, Json::from)
}

fn code(row: &Json, key: &str) -> Json {
    row.get(key)
        .and_then(Json::str)
        .filter(|s| {
            !s.is_empty()
                && s.len() <= 128
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b))
        })
        .map_or(Json::Null, Json::from)
}

// Internal summaries can contain untrusted evidence. Omit suspect text as
// a whole. Case exports never include free text, even after this check.
pub(super) fn text(value: Option<&Json>, max: usize) -> Json {
    let Some(s) = value.and_then(Json::str) else {
        return Json::Null;
    };
    let lower = s.to_ascii_lowercase();
    let hidden = s.chars().any(|c| c.is_control() || matches!(c, '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{feff}'));
    if hidden
        || s.chars().count() > max
        || [
            "secret",
            "token",
            "credential",
            "password",
            "authorization",
            "bearer",
            "private key",
            "api_key",
            "apikey",
            "api-key",
        ]
        .iter()
        .any(|k| lower.contains(k))
        || s.contains(['<', '>', '/', '\\', '@', '='])
        || s.split_whitespace()
            .any(|w| w.len() > 48 || w.matches('.').count() >= 2 || w.matches(':').count() >= 2)
    {
        return "Withheld".into();
    }
    s.into()
}

fn windows(root: &Json) -> Json {
    let settings = at(root, &["windows"]);
    let owner = at(root, &["playbooks", "owner"]);
    let quiet = at(root, &["quiet_hours"]);
    let away = match settings.get("away").or_else(|| owner.get("away")) {
        Some(Json::Bool(b)) => (*b).into(),
        Some(Json::String(s)) if s == "yes" => true.into(),
        Some(Json::String(s)) if s == "no" => false.into(),
        _ => Json::Null,
    };
    object([
        ("away", away),
        ("away_until", number(owner, "away_until")),
        ("maintenance", flag(settings, "maintenance")),
        ("quiet_hours", flag(settings, "quiet_hours")),
        ("quiet_hours_enabled", flag(quiet, "enabled")),
        ("start_utc_minute", number(quiet, "start_utc_minute")),
        ("end_utc_minute", number(quiet, "end_utc_minute")),
        ("held", number(quiet, "held")),
    ])
}

fn overview(root: &Json) -> Json {
    let counts = root
        .get("open_cases")
        .or_else(|| root.get("severities"))
        .unwrap_or_else(|| at(root, &["case_facets", "severities"]));
    let windows = windows(root);
    let backups = reports::backups(root);
    let sensors = fleet::rows(root);
    let storage = fleet::storage(root);
    let count = |rows: Option<&[Json]>, key: &str, value: &str| {
        let Some(rows) = rows else { return Json::Null };
        if !rows.iter().any(|r| at(r, &[key]).str().is_some()) {
            return Json::Null;
        }
        rows.iter()
            .filter(|r| at(r, &[key]).str() == Some(value))
            .count()
            .into()
    };
    let health = root.get("health").unwrap_or(root);
    let manager = if health.get("status").is_some() {
        code(health, "status")
    } else if at(root, &["schema"]).str() == Some("spudguard.shadow-live.health.v1") {
        if number(root, "poll_failures_in_a_row")
            .uint()
            .is_some_and(|n| n > 0)
        {
            "poll_failures".into()
        } else {
            "snapshot".into()
        }
    } else {
        Json::Null
    };
    let generated = match root.get("generated_at") {
        Some(n @ Json::Number(_)) => n.clone(),
        _ => Json::Null,
    };
    object([
        ("generated_at", generated),
        ("offline_only", crate::cases::offline(root).into()),
        (
            "cases_offline",
            (crate::cases::offline(root) || at(root, &["cases_offline"]).bool() == Some(true))
                .into(),
        ),
        ("manager_status", manager),
        ("collector_status", code(root, "collector_status")),
        ("online", count(sensors.as_deref(), "status", "online")),
        ("stale", count(sensors.as_deref(), "status", "stale")),
        (
            "open_cases",
            object(SEVERITIES.map(|k| (k, number(counts, k)))),
        ),
        ("blackbox_recording", count(storage, "state", "recording")),
        (
            "blackbox_omitted",
            number(
                at(root, &["feeds", "agents", "blackbox_storage_summary"]),
                "omitted",
            ),
        ),
        ("coverage_gaps", number(root, "coverage_gaps")),
        (
            "recording_gaps",
            root.get("recording_gaps")
                .or_else(|| at(root, &["brief", "what_happened", "sensor_gaps"]).get("total"))
                .and_then(Json::uint)
                .map_or(Json::Null, Json::from),
        ),
        ("away", flag(&windows, "away")),
        ("maintenance", flag(&windows, "maintenance")),
        ("quiet_hours", flag(&windows, "quiet_hours")),
        ("backup_status", code(&backups, "status")),
    ])
}

pub fn read(command: &str, root: &Json) -> Result<Json> {
    if !matches!(root, Json::Object(_)) {
        return Err(UNAVAILABLE);
    }
    let mut result = match command {
        "overview" => Ok(overview(root)),
        "sensors" | "blackbox-storage" | "resources" => fleet::read(command, root),
        "windows" => Ok(windows(root)),
        "backups" => Ok(reports::backups(root)),
        "brief" => reports::brief(root),
        "network-summary" => reports::network(root),
        _ => Err(UNAVAILABLE),
    }?;
    let replay = crate::cases::offline(root)
        || crate::cases::offline(at(&result, &["last_audit"]))
        || crate::cases::offline(at(
            root,
            &[match command {
                "network-summary" => "network_summary",
                _ => command,
            }],
        ));
    if let Json::Object(map) = &mut result {
        map.insert("offline_only".into(), replay.into());
    }
    Ok(result)
}
