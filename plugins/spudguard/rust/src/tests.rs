use super::*;

const DEMO: Mode = Mode {
    demo: true,
    read_only: false,
};
const READ_ONLY: Mode = Mode {
    demo: true,
    read_only: true,
};
const NOTE: &str = r#"{"execution_authority":"none","advisory_summary":"Review the evidence.","confidence":"low"}"#;
const PACK: &str = r#"{"schema":"spudguard.custom-playbooks.v1","pack_name":"Example","pack_version":1,"overrides":[{"scenario_code":"service_or_cron_persistence","severity_floor":"high"}]}"#;

fn words(s: &str) -> Vec<String> {
    s.split_whitespace().map(str::to_owned).collect()
}

#[test]
fn every_demo_tool_is_bounded_and_advisory_only() {
    for (command, input) in [
        ("status", ""),
        ("overview", ""),
        ("cases --severity high --limit 1", ""),
        ("case-detail evt-demo-1", ""),
        ("sensors", ""),
        ("blackbox-storage", ""),
        ("blackbox-audit --random --window-seconds 60", ""),
        ("brief", ""),
        ("network-summary", ""),
        ("backups", ""),
        ("export-case evt-demo-1 --format markdown", ""),
        ("playbooks", ""),
        ("playbook-diff -", PACK),
        ("windows", ""),
        ("propose-window away --hours 1", r#"{"reason":"Travel"}"#),
        (
            "propose-window maintenance --hours 2 --kind storage",
            r#"{"reason":"Review storage"}"#,
        ),
        ("resources", ""),
        ("render-resource-dropin", ""),
        ("advisory-note evt-demo-2", NOTE),
        ("readiness", ""),
    ] {
        let args = words(command);
        let response = run(&args, input, DEMO).unwrap_or_else(|e| panic!("{command}: {e}"));
        let (encoded, ok) = reply(Ok(response.clone()), DEMO);
        assert!(ok && encoded.len() <= MAX_OUTPUT);
        assert_eq!(parse(&encoded).unwrap(), response);
        assert_eq!(
            response.get("execution_authority").and_then(Json::str),
            Some("none")
        );
        assert_eq!(response.get("demo").and_then(Json::bool), Some(true));
        let denied = matches!(
            args[0].as_str(),
            "blackbox-audit" | "advisory-note" | "propose-window"
        );
        assert_eq!(run(&args, input, READ_ONLY).is_err(), denied);
    }
}

#[test]
fn deny_unlisted_arguments_and_authority_mutations() {
    for denied in [
        "",
        "door",
        "approve",
        "apply",
        "schedule",
        "overview --demo",
        "cases --limit 0",
        "cases --limit 101",
        "cases --severity urgent",
        "case-detail ../file",
        "case-detail --help",
        "case-detail incident;id",
        "case-detail bad\u{0}name",
        "case-detail user?x=y",
        "export-case evt-demo-1 --format html",
        "playbook-diff example.json",
        "blackbox-audit --sensor short",
        "blackbox-audit --random --window-seconds 59",
        "blackbox-audit --random --window-seconds 3601",
        "blackbox-audit --random --random",
        "propose-window away --hours 25",
        "propose-window away --hours -2",
        "propose-window maintenance --hours 1",
        "propose-window maintenance --hours 1 --kind other",
        "render-resource-dropin --memory-bytes 16000000 --cpu-percent 51 --blackbox-mib 16",
    ] {
        assert!(validate(&words(denied), DEMO).is_err(), "{denied}");
    }
    for id in [
        "f".repeat(63),
        "F".repeat(64),
        "a".repeat(65),
        "g".repeat(64),
    ] {
        assert!(!device_id(&id));
    }
    assert!(
        validate(
            &words(&format!("blackbox-audit --sensor {}", "a".repeat(64))),
            DEMO
        )
        .is_ok()
    );
    for input in [
        NOTE.replace("none", "apply"),
        NOTE.replace("execution_authority", "x"),
        NOTE.replace("none", "NONE"),
    ] {
        assert!(run(&words("advisory-note evt-demo-1"), &input, DEMO).is_err());
    }
    assert!(!advisory_only(
        &parse(r#"{"a":[{"execution_authority":"owner"}]}"#).unwrap()
    ));
    let (error, ok) = reply(Err(BAD_ARGS), DEMO);
    assert!(!ok && advisory_only(&parse(&error).unwrap()));
}

#[test]
fn json_rejects_ambiguous_and_excessive_values() {
    let input = r#"{"b":"\ud83e\udd54","a":[0,-13,1.25e1,null,false,true,"\\\"\/\n"]}"#;
    let encoded = parse(input).unwrap().encode();
    assert_eq!(
        encoded,
        r#"{"a":[0,-13,12.5,null,false,true,"\\\"/\n"],"b":"🥔"}"#
    );
    for bad in [
        "",
        "true 0",
        "1e",
        "01",
        "-01",
        "1.",
        ".1",
        "--1",
        "1E400",
        "[,]",
        "[1,]",
        "{,}",
        r#"{"a":1,"\u0061":2}"#,
        r#""\q""#,
        r#""\ud800""#,
        r#""\udc00""#,
        r#""\ud800\u0001""#,
        "\"\n\"",
        "\"\u{0}\"",
        "\u{feff}null",
        "{\"x\":NaN}",
        &" ".repeat(MAX_OUTPUT + 1),
        &format!("{}0{}", "[".repeat(64), "]".repeat(64)),
        &format!("\"{}\"", "x".repeat(65537)),
        &format!("[{}0]", "0,".repeat(65536)),
    ] {
        assert!(parse(bad).is_err());
    }
}

#[test]
fn projections_keep_uncertainty_and_omit_unlisted_content() {
    let root = parse(r#"{"schema":"spudguard.shadow-live.health.v1","agent_devices":{"silent_after_seconds":60,"named":[{"delivered":true,"silent_seconds":60,"name":"Studio"}]},"feeds":{"agents":{"blackbox_storage":[{"state":"recording","used_mib":24,"hidden":"omit"}],"last_blackbox_audit":{"findings":2}}},"backup":{"finished_seconds_ago":10}}"#).unwrap();
    let overview = views::read("overview", &root).unwrap();
    assert_eq!(overview.get("stale").and_then(Json::uint), Some(1));
    assert_eq!(overview.get("recording_gaps"), Some(&Json::Null));
    assert_eq!(
        overview.get("blackbox_recording").and_then(Json::uint),
        Some(1)
    );
    assert_eq!(
        views::read("backups", &root).unwrap().get("verified"),
        Some(&Json::Null)
    );
    let storage = views::read("blackbox-storage", &root).unwrap();
    assert_eq!(
        storage
            .get("last_audit")
            .unwrap()
            .get("findings_count")
            .and_then(Json::uint),
        Some(2)
    );
    assert!(!storage.encode().contains("\"hidden\""));
    let cases = run(&words("cases --severity high"), "", DEMO).unwrap();
    assert_eq!(
        cases.get("data").unwrap().get("count").and_then(Json::uint),
        Some(1)
    );
    assert!(run(&words("case-detail unknown"), "", DEMO).is_err());
}

#[test]
fn export_uses_only_enums_and_counts() {
    let source = parse(r#"{"event":{"event_id":"private-id","signature":"private-text","detector_severity":"private-value","src_ip":"private-address"},"state":"private-state","model_generated_untrusted":{"status":"private-model","summary_untrusted":"private-description"},"timeline":[{"text":"private-message"}]}"#).unwrap();
    for format in ["json", "markdown"] {
        let command = words(&format!("export-case private-id --format {format}"));
        let output = cases::read(&command, &source).unwrap().encode();
        assert!(!output.contains("private"));
        assert!(output.contains("unknown"));
    }
}

#[test]
fn replay_markers_survive_projection_and_export() {
    let input = parse(r#"{"cases":[{"event_id":"evt-a","test_event":true}],"queue_live":{"status":"offline_snapshot"}}"#).unwrap();
    for args in [
        "cases",
        "case-detail evt-a",
        "export-case evt-a",
        "export-case evt-a --format markdown",
    ] {
        let data = cases::read(&words(args), &input).unwrap();
        assert_eq!(data.get("offline_only").and_then(Json::bool), Some(true));
        if args.ends_with("markdown") {
            assert!(data.encode().contains("Offline"));
        }
    }
    let list = cases::read(&words("cases"), &input).unwrap();
    let row = &list.get("cases").unwrap().array().unwrap()[0];
    assert_eq!(row.get("offline_only").and_then(Json::bool), Some(true));
    assert_eq!(
        views::read("overview", &input).unwrap().get("offline_only"),
        Some(&true.into())
    );
}

#[test]
fn cases_keep_the_strictest_provenance_across_list_and_detail() {
    for (left, right) in [
        (r#","offline_only":true"#, ""),
        ("", r#","test_event":true"#),
    ] {
        let source = format!(
            r#"{{"cases":[{{"event_id":"evt-a"{left}}}],"case_details":[{{"event":{{"event_id":"evt-a"}}{right}}}]}}"#
        );
        let clean = parse(&source).unwrap();
        let bad = parse(
            &source
                .replace("offline_only", "record_error")
                .replace("test_event", "record_error"),
        )
        .unwrap();
        for command in ["case-detail evt-a", "export-case evt-a"] {
            assert!(cases::read(&words(command), &bad).is_err());
            assert_eq!(
                cases::read(&words(command), &clean)
                    .unwrap()
                    .get("offline_only"),
                Some(&true.into())
            );
        }
        assert!(
            cases::read(&words("cases"), &bad)
                .unwrap()
                .encode()
                .contains(r#""record_error":true"#)
        );
    }
}

#[test]
fn offline_reports_never_lose_their_marker() {
    let example = parse(include_str!("demo.json")).unwrap();
    for cmd in [
        "overview",
        "sensors",
        "brief",
        "network-summary",
        "windows",
        "backups",
        "resources",
        "blackbox-storage",
    ] {
        assert_eq!(
            views::read(cmd, &example).unwrap().get("offline_only"),
            Some(&true.into()),
            "{cmd}"
        );
    }
    let nested = parse(r#"{"sensors":[],"last_audit":{"test_only":true,"findings":1}}"#).unwrap();
    assert_eq!(
        views::read("blackbox-storage", &nested)
            .unwrap()
            .get("offline_only"),
        Some(&true.into())
    );
}
