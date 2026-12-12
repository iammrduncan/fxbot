//! Case data is evidence, including the model's words. Build the shareable
//! view independently so no identifier or free text can reach an export.
use crate::json::{Json, object};
use crate::views::{at, text};
use crate::{Result, SEVERITIES, UNAVAILABLE, case_id};

const STATES: [&str; 4] = ["pending", "processing", "needs_review", "incomplete"];

pub(crate) fn offline(row: &Json) -> bool {
    ["offline_only", "test_only", "test_event"]
        .iter()
        .any(|key| at(row, &[key]).bool() == Some(true))
        || at(row, &["event", "test_event"]).bool() == Some(true)
        || at(row, &["provenance_limitations", "offline_only"]).bool() == Some(true)
        || at(row, &["queue_live", "status"]).str() == Some("offline_snapshot")
        || at(row, &["status"]).str() == Some("offline_snapshot")
        || at(event(row), &["source_format"]).str() == Some("example-alerts-v1")
}

fn event(row: &Json) -> &Json {
    row.get("event").unwrap_or(row)
}

fn id(row: &Json) -> Option<&str> {
    event(row).get("event_id")?.str().filter(|id| case_id(id))
}

fn severity(row: &Json) -> &'static str {
    let ev = event(row);
    let value = ev
        .get("detector_severity")
        .or_else(|| ev.get("severity"))
        .and_then(Json::str);
    SEVERITIES
        .into_iter()
        .find(|v| Some(*v) == value)
        .unwrap_or("unknown")
}

fn state(row: &Json) -> &'static str {
    let value = row.get("state").and_then(Json::str);
    STATES
        .into_iter()
        .find(|v| Some(*v) == value)
        .unwrap_or("unknown")
}

fn summary(row: &Json) -> Json {
    let ev = event(row);
    let message = ev
        .get("description")
        .or_else(|| ev.get("signature"))
        .or_else(|| row.get("summary"));
    text(message, 240)
}

pub(crate) fn damaged(row: &Json) -> bool {
    !matches!(
        row.get("record_error"),
        None | Some(Json::Null | Json::Bool(false))
    )
}

// A list row can carry a provenance or integrity warning that its detail omits.
// Keep the strictest reading for the same event in either direction.
fn records(source: &Json) -> impl Iterator<Item = &Json> {
    std::iter::once(source).chain(
        ["case_details", "cases"]
            .into_iter()
            .filter_map(|k| source.get(k)?.array())
            .flatten(),
    )
}

fn list(argv: &[String], source: &Json) -> Result<Json> {
    let rows = source
        .get("cases")
        .and_then(Json::array)
        .ok_or(UNAVAILABLE)?;
    let param = |name: &str| {
        argv.windows(2)
            .find(|a| a[0] == name)
            .map(|a| a[1].as_str())
    };
    let limit = param("--limit").and_then(|s| s.parse().ok()).unwrap_or(50);
    let filter = param("--severity");
    let mut warnings = std::collections::BTreeMap::new();
    for item in records(source) {
        if let Some(key) = id(item) {
            let flags = warnings.entry(key).or_insert((false, false));
            flags.0 |= offline(item);
            flags.1 |= damaged(item);
        }
    }
    let mut cases = Vec::new();
    for row in rows {
        if filter.is_some_and(|value| severity(row) != value) {
            continue;
        }
        let key = id(row).ok_or("Invalid case ID")?;
        let (replay, error) = warnings.get(key).copied().ok_or(UNAVAILABLE)?;
        cases.push(object([
            ("event_id", key.into()),
            ("offline_only", (offline(source) || replay).into()),
            ("state", state(row).into()),
            ("severity", severity(row).into()),
            ("summary", if error { Json::Null } else { summary(row) }),
            ("record_error", error.into()),
        ]));
        if cases.len() >= limit {
            break;
        }
    }
    let offline_only = offline(source) || (!cases.is_empty() && cases.iter().all(offline));
    Ok(object([
        ("offline_only", offline_only.into()),
        ("count", cases.len().into()),
        ("cases", Json::Array(cases)),
    ]))
}

fn timestamp(value: &Json) -> Json {
    match value {
        Json::Number(_) => value.clone(),
        Json::String(s)
            if s.len() <= 40
                && s.bytes()
                    .all(|b| b.is_ascii_digit() || b"TZ-:+. ".contains(&b)) =>
        {
            value.clone()
        }
        _ => Json::Null,
    }
}

fn timeline(row: &Json) -> Vec<Json> {
    let mut items = Vec::new();
    if let Some(entries) = row.get("timeline").and_then(Json::array) {
        for item in entries.iter().take(100) {
            items.push(object([
                ("at", timestamp(at(item, &["at"]))),
                ("text", text(item.get("text"), 500)),
            ]));
        }
    } else {
        for (time, label) in [
            (
                at(event(row), &["observed_at"]),
                "The sensor observed the event.",
            ),
            (
                at(row, &["context", "created"]),
                "The manager recorded the case.",
            ),
            (
                at(row, &["context", "updated"]),
                "The case was last updated.",
            ),
        ] {
            if timestamp(time) != Json::Null {
                items.push(object([("at", timestamp(time)), ("text", label.into())]));
            }
        }
    }
    items
}

fn details(row: &Json, wanted: &str, offline_only: bool) -> Json {
    let ev = event(row);
    let model = at(row, &["model_generated_untrusted"]);
    let group = model.get("group_review").is_some_and(|v| *v != Json::Null);
    let mut proposals = Vec::new();
    if !group {
        for decision in at(model, &["proposal_decisions"])
            .array()
            .unwrap_or_default()
            .iter()
            .take(8)
        {
            let status = text(decision.get("status"), 80);
            let reason = text(decision.get("reason"), 240);
            if let Some(reason) = reason.str() {
                proposals.push(format!("{} — {reason}", status.str().unwrap_or("Proposal")).into());
            }
        }
    }
    let line1 = object([
        ("signature_id", text(ev.get("signature_id"), 128)),
        ("category", text(ev.get("category"), 120)),
        ("signature", text(ev.get("signature"), 240)),
    ]);
    let line2 = object([
        ("status", text(model.get("status"), 120)),
        ("reason", text(model.get("reason"), 240)),
        (
            "summary_untrusted",
            text(model.get("summary_untrusted"), 4000),
        ),
        ("group_review", group.into()),
        (
            "citations",
            at(model, &["evidence_ids"])
                .array()
                .map_or(Json::Null, |a| a.len().into()),
        ),
    ]);
    object([
        ("event_id", wanted.into()),
        ("offline_only", offline_only.into()),
        (
            "sanitized_export",
            (row.get("sanitized_export").and_then(Json::bool) == Some(true)).into(),
        ),
        ("severity", severity(row).into()),
        ("state", state(row).into()),
        ("summary", summary(row)),
        ("timeline", Json::Array(timeline(row))),
        ("line1", line1),
        ("line2", line2),
        ("proposed_actions", Json::Array(proposals)),
        ("operator_review_required", true.into()),
    ])
}

fn export(row: &Json, format: &str, offline_only: bool) -> Json {
    let severity = severity(row);
    let state = state(row);
    let count = timeline(row).len();
    let model = at(row, &["model_generated_untrusted"]);
    let review = if !matches!(model, Json::Object(_)) {
        "unavailable"
    } else if model.get("group_review").is_some_and(|v| *v != Json::Null) {
        "group review"
    } else {
        "review present"
    };
    let dossier = if format == "markdown" {
        let source = if offline_only {
            "Offline example or replay"
        } else {
            "Unverified snapshot"
        };
        format!("# SpudGuard case\n\n- Source — {source}\n- Severity — {severity}\n- State — {state}\n- Timeline entries — {count}\n- Line 2 — {review}\n- Execution authority — none\n").into()
    } else {
        object([
            ("severity", severity.into()),
            ("offline_only", offline_only.into()),
            ("state", state.into()),
            ("timeline_entries", count.into()),
            ("line2", review.into()),
            ("execution_authority", "none".into()),
        ])
    };
    object([
        ("offline_only", offline_only.into()),
        ("format", format.into()),
        ("dossier", dossier),
    ])
}

pub fn read(argv: &[String], source: &Json) -> Result<Json> {
    if damaged(source) {
        return Err("Case integrity check failed");
    }
    if argv[0] == "cases" {
        return list(argv, source);
    }
    let wanted = argv[1].as_str();
    let mut selected = None;
    let mut offline_only = offline(source);
    for row in records(source).filter(|row| id(row) == Some(wanted)) {
        if damaged(row) {
            return Err("Case integrity check failed");
        }
        offline_only |= offline(row);
        selected.get_or_insert(row);
    }
    let row = selected.ok_or("Case unavailable")?;
    if argv[0] == "export-case" {
        Ok(export(
            row,
            argv.get(3).map_or("json", String::as_str),
            offline_only,
        ))
    } else {
        Ok(details(row, wanted, offline_only))
    }
}
