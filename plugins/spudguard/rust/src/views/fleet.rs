use super::{at, code, flag, number, text};
use crate::json::{Json, object};
use crate::{Result, UNAVAILABLE, device_id};

fn device(row: &Json) -> Json {
    row.get("device")
        .and_then(Json::str)
        .filter(|id| device_id(id))
        .map_or(Json::Null, Json::from)
}

pub(super) fn audit(root: &Json) -> Json {
    let row = root
        .get("last_audit")
        .unwrap_or_else(|| at(root, &["feeds", "agents", "last_blackbox_audit"]));
    if !matches!(row, Json::Object(_)) {
        return Json::Null;
    }
    object([
        ("audit_id", code(row, "audit_id")),
        ("offline_only", crate::cases::offline(row).into()),
        ("device", device(row)),
        ("trigger_kind", code(row, "trigger_kind")),
        ("utc_day", code(row, "utc_day")),
        ("status", code(row, "status")),
        (
            "findings_count",
            row.get("findings")
                .or_else(|| row.get("findings_count"))
                .and_then(Json::uint)
                .map_or(Json::Null, Json::from),
        ),
        ("chain_ok", flag(row, "chain_ok")),
        ("created_ms", number(row, "created_ms")),
        ("completed_ms", number(row, "completed_ms")),
    ])
}

fn sensor(row: &Json, silent_after: Option<u64>, blackbox: &Json) -> Json {
    let cpu = number(row, "cpu_millicores");
    let cores = cpu.uint().map_or(Json::Null, |v| {
        Json::Number((v as f64 / 1000.0).to_string())
    });
    let status = match (silent_after, at(row, &["silent_seconds"]).uint()) {
        (Some(_), _) if at(row, &["held"]).str().is_some() => "held".into(),
        (Some(_), _) if at(row, &["delivered"]).bool() == Some(false) => "never_seen".into(),
        (Some(limit), Some(n)) if at(row, &["delivered"]).bool() == Some(true) => {
            if n >= limit {
                "stale".into()
            } else {
                "online".into()
            }
        }
        _ => code(row, "status"),
    };
    object([
        ("device", device(row)),
        (
            "label",
            text(row.get("label").or_else(|| row.get("name")), 80),
        ),
        ("status", status),
        ("cpu_millicores", cpu),
        ("cpu_cores", cores),
        (
            "cpu_budget_millicores",
            number(row, "cpu_budget_millicores"),
        ),
        ("rss_bytes", number(row, "rss_bytes")),
        ("rss_target_bytes", number(row, "rss_target_bytes")),
        ("rss_ceiling_bytes", number(row, "rss_ceiling_bytes")),
        ("used_mib", number(blackbox, "used_mib")),
        ("cap_mib", number(blackbox, "cap_mib")),
        ("fill_percent", number(blackbox, "fill_percent")),
        ("segments", number(blackbox, "segments")),
        ("mode", code(blackbox, "mode")),
        ("state", code(blackbox, "state")),
        ("cause", code(blackbox, "cause")),
        ("held", flag(blackbox, "held")),
        ("pending_pull", flag(blackbox, "pending_pull")),
        ("received_ms", number(blackbox, "received_ms")),
        ("last_audit_ms", number(blackbox, "last_audit_ms")),
        ("last_audit_status", code(blackbox, "last_audit_status")),
        (
            "last_audit_findings",
            number(blackbox, "last_audit_findings"),
        ),
    ])
}

pub(super) fn storage(root: &Json) -> Option<&[Json]> {
    at(root, &["feeds", "agents", "blackbox_storage"])
        .array()
        .or_else(|| at(root, &["sensors"]).array())
}

pub(super) fn rows(root: &Json) -> Option<Vec<Json>> {
    let limit = at(root, &["agent_devices", "silent_after_seconds"]).uint();
    let telemetry = at(root, &["fleet_telemetry"]);
    let devices = match at(telemetry, &["status"]).str() {
        Some("unavailable" | "not_configured") => None,
        _ => at(telemetry, &["devices"]).array(),
    };
    let rows = at(root, &["sensors"])
        .array()
        .or_else(|| at(root, &["agent_devices", "named"]).array())
        .or(devices)
        .or_else(|| storage(root))?;
    // Named sensors and compact storage reports may use unrelated IDs. Only
    // join on a canonical device ID, never on list order or display labels.
    let storage = at(root, &["feeds", "agents", "blackbox_storage"])
        .array()
        .unwrap_or_default();
    Some(
        rows.iter()
            .take(512)
            .map(|row| {
                let matched = at(row, &["device"])
                    .str()
                    .filter(|id| device_id(id))
                    .and_then(|id| {
                        storage
                            .iter()
                            .take(64)
                            .find(|s| at(s, &["device"]).str() == Some(id))
                    });
                sensor(row, limit, matched.unwrap_or(row))
            })
            .collect(),
    )
}

pub(super) fn read(command: &str, root: &Json) -> Result<Json> {
    let sensors = if command == "blackbox-storage" {
        storage(root)
            .ok_or(UNAVAILABLE)?
            .iter()
            .take(512)
            .map(|row| sensor(row, None, row))
            .collect()
    } else {
        rows(root).ok_or(UNAVAILABLE)?
    };
    let resources = at(root, &["resources"]);
    let summary = at(root, &["feeds", "agents", "blackbox_storage_summary"]);
    let mut fields = vec![("sensors".to_owned(), Json::Array(sensors))];
    fields.push(("offline_only".into(), crate::cases::offline(root).into()));
    if command == "resources" {
        fields.push(("threads".into(), number(resources, "threads")));
        fields.push(("ram_bytes".into(), number(resources, "ram_bytes")));
    } else {
        fields.push(("last_audit".into(), audit(root)));
        fields.push(("omitted".into(), number(summary, "omitted")));
    }
    Ok(Json::Object(fields.into_iter().collect()))
}
