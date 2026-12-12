//! Synthetic input to the same projections used for operator snapshots.
//! The fixed audit is a simulation. It never places a ticket.
use crate::{Json, Result, object, parse};

pub fn fetch(argv: &[String]) -> Result<Json> {
    match argv[0].as_str() {
        "readiness" => Ok(object([
            ("verdict", "hold".into()),
            ("recovery", "incomplete".into()),
            (
                "stage_a3",
                "FIDO2 owner approval required outside fxbot".into(),
            ),
            ("stage_a4", "Held in this example".into()),
            ("execution_available", false.into()),
        ])),
        "blackbox-audit" => {
            let random = argv[1] == "--random";
            let device = if random {
                "a".repeat(64)
            } else {
                argv[2].clone()
            };
            let window = argv
                .windows(2)
                .find(|w| w[0] == "--window-seconds")
                .and_then(|w| w[1].parse::<u64>().ok())
                .unwrap_or(1800);
            let end = 1_893_542_400_000u64;
            Ok(object([
                ("status", "simulated".into()),
                ("audit_id", "audit-0000000000000002".into()),
                ("pull_id", "pull-0000000000000001".into()),
                ("device", device.into()),
                (
                    "trigger_kind",
                    if random {
                        "manual_random"
                    } else {
                        "manual_device"
                    }
                    .into(),
                ),
                ("utc_day", "2030-01-02".into()),
                ("from_ms", (end - window * 1000).into()),
                ("to_ms", end.into()),
                ("expires_ms", (end + 1_800_000).into()),
            ]))
        }
        _ => parse(include_str!("demo.json")),
    }
}
