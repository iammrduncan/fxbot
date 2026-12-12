use super::{at, code, flag, fleet, number, text};
use crate::json::{Json, object};
use crate::{Result, UNAVAILABLE};

pub(super) fn brief(root: &Json) -> Result<Json> {
    let brief = if at(root, &["schema"]).str() == Some("spudguard.daily-brief.v1") {
        root
    } else {
        at(root, &["brief"])
    };
    let needs = at(brief, &["needs_a_person"]);
    let happened = at(brief, &["what_happened"]);
    let day = if brief.get("utc_day").is_some() {
        code(brief, "utc_day")
    } else {
        code(brief, "day")
    };
    let summary = match (brief.get("summary"), number(needs, "count").uint()) {
        (Some(value), _) => text(Some(value), 1000),
        (None, Some(n)) if flag(needs, "complete").bool() == Some(true) => {
            format!("{n} items need a person to review them.").into()
        }
        (None, Some(n)) => {
            format!("At least {n} items need review. The count is incomplete.").into()
        }
        _ => Json::Null,
    };
    let audit = fleet::audit(root);
    if summary == Json::Null && audit == Json::Null && day == Json::Null {
        return Err(UNAVAILABLE);
    }
    Ok(object([
        ("utc_day", day),
        ("summary", summary),
        ("needs_a_person", number(needs, "count")),
        ("complete", flag(needs, "complete")),
        ("manager_ran", flag(brief, "manager_ran")),
        (
            "sensor_records",
            number(at(happened, &["agent_records"]), "stored"),
        ),
        (
            "sensor_gaps",
            number(at(happened, &["sensor_gaps"]), "total"),
        ),
        (
            "gaps_partial",
            flag(at(happened, &["sensor_gaps"]), "partial"),
        ),
        ("last_audit", audit),
    ]))
}

pub(super) fn network(root: &Json) -> Result<Json> {
    let report = at(root, &["network_summary"]);
    if !matches!(report, Json::Object(_)) {
        return Err(UNAVAILABLE);
    }
    let categories = at(report, &["categories"])
        .array()
        .unwrap_or_default()
        .iter()
        .take(32)
        .map(|item| {
            object([
                ("category", text(item.get("category"), 80)),
                ("count", number(item, "count")),
            ])
        })
        .collect();
    Ok(object([
        ("utc_day", code(report, "utc_day")),
        ("status", code(report, "status")),
        ("from_unix", number(report, "from_unix")),
        ("to_unix", number(report, "to_unix")),
        ("flows", number(report, "flows")),
        ("bytes", number(report, "bytes")),
        ("omitted_records", number(report, "omitted_records")),
        ("slots_missing", number(report, "slots_missing")),
        ("categories", Json::Array(categories)),
    ]))
}

pub(super) fn backups(root: &Json) -> Json {
    let report = root
        .get("backups")
        .or_else(|| root.get("backup"))
        .unwrap_or(root);
    let posture = at(report, &["schema"]).str() == Some("spudguard.backup-posture.v1");
    let targets = at(report, &["targets"])
        .array()
        .unwrap_or_default()
        .iter()
        .take(100)
        .map(|target| {
            let latest = at(target, &["latest"]);
            object([
                ("status", code(target, "latest_status")),
                ("trust_domain", code(target, "trust_domain")),
                ("written_at", number(latest, "written_at")),
                ("assurance", code(latest, "assurance")),
                (
                    "last_verified_written_at",
                    number(at(target, &["last_verified_recovery_point"]), "written_at"),
                ),
                (
                    "last_restore_proven_written_at",
                    number(
                        at(target, &["last_restore_proven_recovery_point"]),
                        "written_at",
                    ),
                ),
            ])
        })
        .collect();
    let status = if posture {
        code(report, "overall_state")
    } else if root.get("backups").is_some() {
        code(report, "status")
    } else if flag(report, "running").bool() == Some(true) {
        "running".into()
    } else if number(report, "finished_seconds_ago") != Json::Null {
        "finished".into()
    } else {
        Json::Null
    };
    object([
        ("status", status),
        (
            "age_seconds",
            if report.get("age_seconds").is_some() {
                number(report, "age_seconds")
            } else {
                number(report, "finished_seconds_ago")
            },
        ),
        ("verified", flag(report, "verified")),
        (
            "confidence",
            code(
                report,
                if posture {
                    "overall_trust_domain"
                } else {
                    "confidence"
                },
            ),
        ),
        ("clock_qualified", flag(report, "clock_qualified")),
        ("evaluated_at", number(report, "evaluated_at")),
        ("targets", Json::Array(targets)),
    ])
}
