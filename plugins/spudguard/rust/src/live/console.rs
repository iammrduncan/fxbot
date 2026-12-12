//! Only fixed GETs to the numeric loopback listener. No redirects, DNS or proxy settings.
use super::{configured, read_file, setting};
use crate::{Json, MAX_OUTPUT, Result, object, parse};
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream};
use std::path::Path;
use std::time::{Duration, Instant};

const INVALID: &str = "Expected http:// followed by the numeric loopback address and port";
const FAILED: &str = "Could not read SpudGuard console";
const NO_STORE: &str = "The console has no JSON case store";
const MAX_HEADERS: usize = 8192;

fn address(url: &str) -> Result<SocketAddr> {
    let host = url.strip_prefix("http://").ok_or(INVALID)?;
    let addr: SocketAddr = host.parse().map_err(|_| INVALID)?;
    if addr.port() == 0
        || host != addr.to_string()
        || !(addr.ip() == IpAddr::V4(Ipv4Addr::LOCALHOST)
            || addr.ip() == IpAddr::V6(Ipv6Addr::LOCALHOST))
    {
        return Err(INVALID);
    }
    Ok(addr)
}

fn credential() -> Result<String> {
    let invalid = "Invalid console credential";
    let value = if configured("SPUDGUARD_TOKEN_FILE") {
        if configured("SPUDGUARD_CONSOLE_TOKEN") {
            return Err(invalid);
        }
        let file = setting("SPUDGUARD_TOKEN_FILE")?;
        read_file(Path::new(&file), 256)?
            .trim_end_matches(['\n', '\r'])
            .to_owned()
    } else {
        setting("SPUDGUARD_CONSOLE_TOKEN")?
    };
    if !(32..=128).contains(&value.len())
        || !value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
    {
        return Err(invalid);
    }
    Ok(value)
}

fn response(raw: &[u8]) -> Result<Json> {
    let split = raw
        .windows(4)
        .position(|part| part == b"\r\n\r\n")
        .filter(|n| *n <= MAX_HEADERS)
        .ok_or(FAILED)?;
    let mut lines = std::str::from_utf8(&raw[..split])
        .map_err(|_| FAILED)?
        .split("\r\n");
    let mut status = lines.next().ok_or(FAILED)?.split_ascii_whitespace();
    if !matches!(status.next(), Some("HTTP/1.0" | "HTTP/1.1")) {
        return Err(FAILED);
    }
    let code = status.next();
    let mut length = None;
    for line in lines {
        let (key, val) = line.split_once(':').ok_or(FAILED)?;
        if key.eq_ignore_ascii_case("transfer-encoding")
            || key.eq_ignore_ascii_case("content-encoding")
        {
            return Err(FAILED);
        }
        if key.eq_ignore_ascii_case("content-length") {
            if length.is_some() {
                return Err(FAILED);
            }
            length = Some(val.trim().parse::<usize>().map_err(|_| FAILED)?);
        }
    }
    let body = &raw[split + 4..];
    if length != Some(body.len()) || body.len() > MAX_OUTPUT {
        return Err(FAILED);
    }
    match code {
        Some("200") => parse(std::str::from_utf8(body).map_err(|_| FAILED)?),
        Some("503") if body == b"store_not_configured" => Err(NO_STORE),
        _ => Err(FAILED),
    }
}

fn get(addr: SocketAddr, token: &str, route: &str) -> Result<Json> {
    let end = Instant::now() + Duration::from_secs(3);
    let mut stream =
        TcpStream::connect_timeout(&addr, Duration::from_secs(1)).map_err(|_| FAILED)?;
    stream
        .set_write_timeout(Some(Duration::from_secs(1)))
        .map_err(|_| FAILED)?;
    let request = format!(
        "GET {route} HTTP/1.1\r\nHost: {addr}\r\nAuthorization: Bearer {token}\r\nAccept: application/json\r\nConnection: close\r\n\r\n"
    );
    stream.write_all(request.as_bytes()).map_err(|_| FAILED)?;
    let mut raw = Vec::new();
    let mut buf = [0; 8192];
    loop {
        stream
            .set_read_timeout(Some(
                end.checked_duration_since(Instant::now()).ok_or(FAILED)?,
            ))
            .map_err(|_| FAILED)?;
        let n = stream.read(&mut buf).map_err(|_| FAILED)?;
        if n == 0 {
            break;
        }
        if raw.len() + n > MAX_HEADERS + 4 + MAX_OUTPUT {
            return Err(FAILED);
        }
        raw.extend_from_slice(&buf[..n]);
    }
    let doc = response(&raw)?;
    // Check after decoding JSON escapes too. Never let a reflected credential leave the bridge.
    if !crate::advisory_only(&doc) || doc.encode().contains(token) {
        return Err(FAILED);
    }
    Ok(doc)
}

// Live consoles may expose a sanitized export for a known event instead of a
// listable evidence store. Keep its provenance and omit all identity fields.
fn incident(doc: &Json, id: &str) -> Result<Json> {
    if doc.get("schema").and_then(Json::str) != Some("spudguard.sanitized-incident-export.v1")
        || doc.get("case_id").and_then(Json::str) != Some(id)
        || crate::cases::damaged(doc)
        || !crate::advisory_only(doc)
    {
        return Err(FAILED);
    }
    let number = |key| {
        doc.get(key)
            .and_then(Json::uint)
            .map_or(Json::Null, Json::from)
    };
    let field = |key| {
        doc.get(key)
            .and_then(Json::str)
            .map_or(Json::Null, Json::from)
    };
    let first = |key| {
        doc.get(key)
            .and_then(Json::array)
            .and_then(|a| a.first())
            .and_then(Json::str)
            .map_or(Json::Null, Json::from)
    };
    let model = if let Some(summary) = doc.get("ai_verdict_summary").and_then(Json::str) {
        object([("summary_untrusted", summary.replace('\n', " ").into())])
    } else {
        Json::Null
    };
    let timeline = doc
        .get("timeline_notes")
        .and_then(Json::array)
        .unwrap_or_default()
        .iter()
        .take(100)
        .filter_map(Json::str)
        .map(|s| match s.split_once(": ") {
            Some((label @ ("Observed" | "Case opened" | "Last updated" | "Archived"), time)) => {
                object([("text", label.into()), ("at", time.into())])
            }
            _ => object([("text", s.into())]),
        })
        .collect();
    Ok(object([
        (
            "event",
            object([
                ("event_id", id.into()),
                ("detector_severity", field("severity")),
                ("signature_id", first("rule_codes")),
                ("signature", first("summary_lines")),
            ]),
        ),
        ("state", field("state")),
        ("sanitized_export", true.into()),
        ("offline_only", crate::cases::offline(doc).into()),
        ("model_generated_untrusted", model),
        ("timeline", Json::Array(timeline)),
        (
            "context",
            object([
                ("created", number("created_utc")),
                ("updated", number("updated_utc")),
            ]),
        ),
    ]))
}

pub(super) fn fetch(argv: &[String]) -> Result<Json> {
    let addr = address(&setting("SPUDGUARD_CONSOLE_URL")?)?;
    let token = credential()?;
    let mut route = match argv[0].as_str() {
        "case-detail" | "export-case" => format!("/api/v1/case?source=active&id={}", argv[1]),
        "cases" => "/api/v1/cases?source=active".into(),
        "network-summary" => "/traffic.json".into(),
        "playbooks" => "/playbooks/export.json".into(),
        _ => "/api/v1/overview".into(),
    };
    if argv[0] == "cases" {
        for pair in argv[1..].chunks_exact(2) {
            route.push_str(if pair[0] == "--severity" {
                "&severity="
            } else {
                "&limit="
            });
            route.push_str(&pair[1]);
        }
    }
    let mut doc = match get(addr, &token, &route) {
        Err(NO_STORE)
            if matches!(argv[0].as_str(), "case-detail" | "export-case")
                && argv[1].strip_prefix("evt-").is_some_and(crate::device_id) =>
        {
            let id = &argv[1];
            return incident(&get(addr, &token, &format!("/cases/{id}/export.json"))?, id);
        }
        result => result?,
    };
    if argv[0] == "overview" {
        // A store can be unconfigured even while the manager's health is available.
        if let (Json::Object(fields), Ok(facets)) = (
            &mut doc,
            get(addr, &token, "/api/v1/case-facets?source=active"),
        ) {
            if let Some(counts) = facets.get("severities") {
                fields.insert(
                    "cases_offline".into(),
                    crate::cases::offline(&facets).into(),
                );
                fields.insert("open_cases".into(), counts.clone());
            }
        }
    }
    Ok(doc)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{net::TcpListener, thread};
    #[test]
    fn export_must_bind_to_the_requested_case() {
        let source=parse(r#"{"schema":"spudguard.sanitized-incident-export.v1","case_id":"evt-example","severity":"high","host_label":"omit","usernames":["omit"],"timeline_notes":["Case opened"],"ai_verdict_summary":"Review"}"#).unwrap();
        assert!(incident(&source, "evt-other").is_err());
        let case = incident(&source, "evt-example").unwrap();
        assert!(!case.encode().contains("omit"));
        assert_eq!(case.get("timeline").unwrap().array().unwrap().len(), 1);
    }
    #[test]
    fn numeric_loopback_only() {
        let base = format!("http://{}:8080", Ipv4Addr::LOCALHOST);
        assert!(address(&base).is_ok());
        for bad in [
            "http://example.org:80",
            "http://localhost:80",
            "http://[::]:80",
            "http://[::1]:0",
            &format!("{base}/"),
            &format!("{base}\r\nX: y"),
            &format!("{base}@example.org"),
        ] {
            assert!(address(bad).is_err());
        }
    }
    #[test]
    fn no_redirects_or_ambiguous_frames() {
        for invalid in [
            "HTTP/1.1 301 Moved\r\nContent-Length: 2\r\n\r\n{}",
            "HTTP/1.1 200 OK\r\nContent-Length: 1\r\n\r\n{}",
            "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nContent-Length: 2\r\n\r\n{}",
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Length: 2\r\n\r\n{}",
        ] {
            assert!(response(invalid.as_bytes()).is_err());
        }
    }
    #[test]
    fn get_only_and_reflection_protection() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = thread::spawn(move || {
            for body in ["{}", r#"{"value":"\u0078yz"}"#] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut request = Vec::new();
                while !request.ends_with(b"\r\n\r\n") {
                    let mut byte = [0];
                    stream.read_exact(&mut byte).unwrap();
                    request.push(byte[0]);
                }
                let text = String::from_utf8(request).unwrap();
                assert!(text.starts_with(&format!(
                    "GET /api/v1/overview HTTP/1.1\r\nHost: {addr}\r\n"
                )));
                write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });
        assert!(get(addr, "xyz", "/api/v1/overview").is_ok());
        assert!(get(addr, "xyz", "/api/v1/overview").is_err());
        handle.join().unwrap();
    }
}
