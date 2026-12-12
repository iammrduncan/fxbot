//! Reduce traffic to counts here. Source and destination addresses never leave this module.
use crate::{Json, Result, UNAVAILABLE, object};
use std::collections::BTreeMap;

fn count(v: &Json, key: &str) -> Result<u64> {
    v.get(key).and_then(Json::uint).ok_or(UNAVAILABLE)
}
fn items<'a>(v: &'a Json, key: &str) -> Result<&'a [Json]> {
    v.get(key).and_then(Json::array).ok_or(UNAVAILABLE)
}
fn category(protocol: u64) -> &'static str {
    match protocol {
        1 => "ICMP",
        6 => "TCP",
        17 => "UDP",
        58 => "ICMPv6",
        _ => "Other",
    }
}
fn top(values: BTreeMap<&str, u64>) -> Json {
    let mut ordered: Vec<_> = values.into_iter().collect();
    ordered.sort_by_key(|(_, n)| std::cmp::Reverse(*n));
    Json::Array(
        ordered
            .into_iter()
            .map(|(label, n)| object([("category", label.into()), ("count", n.into())]))
            .collect(),
    )
}

pub(super) fn daily(doc: &Json) -> Result<Json> {
    if doc.get("schema").and_then(Json::str) != Some("spudguard.network_summary/v1") {
        return Err(UNAVAILABLE);
    }
    let period = doc.get("period").ok_or(UNAVAILABLE)?;
    let (from, to) = (count(period, "from_unix")?, count(period, "to_unix")?);
    if from % 86_400 != 0 || to.checked_sub(from) != Some(86_400) {
        return Err("Expected one complete UTC day");
    }
    let coverage = doc.get("coverage").ok_or(UNAVAILABLE)?;
    let missing = count(coverage, "slots_missing")?;
    let complete = count(coverage, "slots_expected")? > 0
        && count(coverage, "slots_expected")? == count(coverage, "slots_complete")?
        && missing == 0
        && count(coverage, "slots_partial")? == 0;
    let (mut flows, mut bytes) = (0u64, Some(0u64));
    let mut groups = BTreeMap::<_, u64>::new();
    let protocols = items(doc, "protocols")?;
    for item in protocols {
        let value = item.get("traffic").ok_or(UNAVAILABLE)?;
        let n = count(value, "flows")?;
        let total = groups.entry(category(count(item, "number")?)).or_default();
        *total = total.saturating_add(n);
        flows = flows.saturating_add(n);
        let known = count(value, "flows_without_bytes")? == 0
            && value.get("saturated").and_then(Json::bool) == Some(false)
            && [
                "bytes_sampled",
                "bytes_sampling_mixed",
                "bytes_sampling_unknown",
            ]
            .iter()
            .all(|k| {
                matches!(value.get(k), None | Some(Json::Null))
                    || value.get(k).and_then(Json::uint) == Some(0)
            });
        bytes = bytes
            .filter(|_| known)
            .and_then(|sum| sum.checked_add(value.get("bytes_no_sampling_stated")?.uint()?));
    }
    let status = if complete && !protocols.is_empty() {
        "daily"
    } else {
        "daily_partial"
    };
    Ok(object([(
        "network_summary",
        object([
            ("offline_only", crate::cases::offline(doc).into()),
            ("from_unix", from.into()),
            ("to_unix", to.into()),
            ("slots_missing", missing.into()),
            ("status", status.into()),
            (
                "flows",
                if protocols.is_empty() {
                    Json::Null
                } else {
                    flows.into()
                },
            ),
            (
                "bytes",
                bytes
                    .filter(|_| !protocols.is_empty())
                    .map_or(Json::Null, Json::from),
            ),
            ("categories", top(groups)),
        ]),
    )]))
}

pub(super) fn traffic(doc: &Json) -> Result<Json> {
    if doc.get("schema").and_then(Json::str) != Some("spudguard.traffic_export/v1") {
        return Err(UNAVAILABLE);
    }
    let omitted = count(doc, "source_omitted_records")?;
    let mut bytes = (omitted == 0).then_some(0u64);
    let mut groups = BTreeMap::<_, u64>::new();
    for row in items(doc, "rows")? {
        let key = row.get("key").ok_or(UNAVAILABLE)?;
        let label = match (count(key, "protocol")?, count(key, "dst_port")?) {
            (6, 22) => "SSH port",
            (6, 80) => "HTTP port",
            (6, 443) => "HTTPS port",
            (17, 443) => "QUIC port",
            (6 | 17, 53) => "DNS port",
            (17, 123) => "NTP port",
            (number, _) => category(number),
        };
        let total = groups.entry(label).or_default();
        *total = total.saturating_add(count(row, "records")?);
        if count(row, "missing_byte_records")? != 0
            || row.get("counter_saturated").and_then(Json::bool) != Some(false)
        {
            bytes = None;
        }
        bytes = bytes.and_then(|sum| sum.checked_add(row.get("bytes")?.uint()?));
    }
    Ok(object([(
        "network_summary",
        object([
            ("offline_only", crate::cases::offline(doc).into()),
            (
                "from_unix",
                (count(doc, "started_ns")? / 1_000_000_000).into(),
            ),
            (
                "to_unix",
                (count(doc, "observed_ns")? / 1_000_000_000).into(),
            ),
            ("omitted_records", omitted.into()),
            ("status", "collection_epoch".into()),
            ("flows", count(doc, "source_records_seen")?.into()),
            ("bytes", bytes.map_or(Json::Null, Json::from)),
            ("categories", top(groups)),
        ]),
    )]))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn daily_is_one_utc_day_even_with_missing_slots() {
        let report = r#"{"schema":"spudguard.network_summary/v1","period":{"from_unix":0,"to_unix":86400},"coverage":{"slots_expected":24,"slots_complete":23,"slots_missing":1,"slots_partial":0},"protocols":[]}"#;
        assert!(
            daily(&crate::parse(report).unwrap())
                .unwrap()
                .encode()
                .contains("daily_partial")
        );
        for invalid in [
            report.replace("86400", "86401"),
            report.replace(":0,\"to_unix\":86400", ":1,\"to_unix\":86401"),
        ] {
            assert!(daily(&crate::parse(&invalid).unwrap()).is_err());
        }
    }
    #[test]
    fn count_only_retained_categories_and_mark_missing_bytes() {
        let sample=crate::parse(r#"{"schema":"spudguard.traffic_export/v1","source_omitted_records":1,"source_records_seen":3,"started_ns":1,"observed_ns":2,"rows":[{"key":{"protocol":6,"dst_port":443,"src":"omit"},"records":2,"missing_byte_records":0,"counter_saturated":false,"bytes":1}]}"#).unwrap();
        let result = traffic(&sample).unwrap();
        let summary = result.get("network_summary").unwrap();
        assert_eq!(summary.get("bytes"), Some(&Json::Null));
        assert!(result.encode().contains("HTTPS port"));
        assert!(!result.encode().contains("\"omit\""));
    }
}
