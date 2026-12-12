#![forbid(unsafe_code)]

mod cases;
mod demo;
mod door;
mod json;
mod live;
mod operations;
mod views;

use json::{Json, object, parse};
use std::io::{self, Read};
use std::process::ExitCode;

type Result<T> = std::result::Result<T, &'static str>;
const MAX_INPUT: usize = 64 * 1024;
const MAX_OUTPUT: usize = 1024 * 1024;
const BAD_ARGS: &str = "Invalid command or arguments";
const UNAVAILABLE: &str = "Data unavailable";
const SEVERITIES: [&str; 4] = ["low", "medium", "high", "critical"];

#[derive(Clone, Copy, Default)]
struct Mode {
    demo: bool,
    read_only: bool,
}

fn case_id(id: &str) -> bool {
    id.len() <= 128
        && !id.contains("..")
        && id.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._:-".contains(&c))
}

fn device_id(id: &str) -> bool {
    id.len() == 64
        && id
            .bytes()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}

fn within(s: &str, low: u32, high: u32) -> bool {
    !s.starts_with('0')
        && s.bytes().all(|b| b.is_ascii_digit())
        && s.parse::<u32>().is_ok_and(|n| (low..=high).contains(&n))
}

fn validate(argv: &[String], mode: Mode) -> Result<()> {
    let args: Vec<_> = argv.iter().map(String::as_str).collect();
    let Some((command, args)) = args.split_first() else {
        return Err(BAD_ARGS);
    };
    let valid = match (*command, args) {
        (
            "status" | "overview" | "sensors" | "brief" | "network-summary" | "backups"
            | "blackbox-storage" | "playbooks" | "windows" | "resources" | "readiness",
            [],
        ) => true,
        ("cases", args) => {
            let args = match args {
                ["--severity", severity, rest @ ..] if SEVERITIES.contains(severity) => rest,
                _ => args,
            };
            args.is_empty() || matches!(args, ["--limit", n] if within(n, 1, 100))
        }
        ("case-detail" | "advisory-note", [id])
        | ("export-case", [id] | [id, "--format", "markdown" | "json"]) => case_id(id),
        ("blackbox-audit", args) => {
            let options = match args {
                ["--random", rest @ ..] => rest,
                ["--sensor", id, rest @ ..] if device_id(id) => rest,
                _ => return Err(BAD_ARGS),
            };
            options.is_empty() || matches!(options, ["--window-seconds", n] if within(n, 60, 3600))
        }
        (
            "propose-window",
            ["away", "--hours", h]
            | [
                "maintenance",
                "--hours",
                h,
                "--kind",
                "gateway_settings" | "storage",
            ],
        ) => within(h, 1, 24),
        ("render-resource-dropin", []) | ("playbook-diff", ["-"]) => true,
        (
            "render-resource-dropin",
            ["--memory-bytes", m, "--cpu-percent", c, "--blackbox-mib", b],
        ) => within(m, 16_000_000, 40_000_000) && within(c, 1, 50) && within(b, 16, 10240),
        _ => false,
    };
    if !valid {
        return Err(BAD_ARGS);
    }
    if mode.read_only
        && matches!(
            *command,
            "blackbox-audit" | "advisory-note" | "propose-window"
        )
    {
        return Err("Read-only mode");
    }
    Ok(())
}

fn advisory_only(value: &Json) -> bool {
    match value {
        Json::Array(items) => items.iter().all(advisory_only),
        Json::Object(fields) => fields.iter().all(|(k, v)| {
            if k == "execution_authority" {
                v.str() == Some("none")
            } else {
                advisory_only(v)
            }
        }),
        _ => true,
    }
}

fn takes_input(command: &str) -> bool {
    matches!(
        command,
        "advisory-note" | "propose-window" | "playbook-diff"
    )
}

fn run(argv: &[String], input: &str, mode: Mode) -> Result<Json> {
    validate(argv, mode)?;
    let command = argv[0].as_str();
    if input.len() > MAX_INPUT || takes_input(command) == input.is_empty() {
        return Err("Unexpected, missing or oversized input");
    }
    let data = match command {
        "status" => object([("read_only", mode.read_only.into())]),
        "playbooks"
        | "playbook-diff"
        | "propose-window"
        | "render-resource-dropin"
        | "advisory-note" => operations::run(argv, input, mode.demo)?,
        _ => {
            let source = if mode.demo {
                demo::fetch(argv)?
            } else {
                live::fetch(argv)?
            };
            if !advisory_only(&source) {
                return Err("Invalid execution authority");
            }
            match command {
                "cases" | "case-detail" | "export-case" => cases::read(argv, &source)?,
                "readiness" | "blackbox-audit" => source,
                _ => views::read(command, &source)?,
            }
        }
    };
    if !advisory_only(&data) {
        return Err("Invalid execution authority");
    }
    Ok(object([
        ("command", command.into()),
        ("data", data),
        ("demo", mode.demo.into()),
        ("execution_authority", "none".into()),
    ]))
}

fn reply(result: Result<Json>, mode: Mode) -> (String, bool) {
    let error = match result {
        Ok(value) => {
            let out = value.encode();
            if out.len() <= MAX_OUTPUT {
                return (out, true);
            }
            "Response too large"
        }
        Err(error) => error,
    };
    (
        object([
            ("demo", mode.demo.into()),
            ("error", error.into()),
            ("execution_authority", "none".into()),
        ])
        .encode(),
        false,
    )
}

fn local_pack(name: &str) -> Result<String> {
    if !name.ends_with(".json")
        || name.len() > 80
        || name.starts_with('.')
        || name.contains("..")
        || !name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_-.".contains(&b))
    {
        return Err(BAD_ARGS);
    }
    let dir = std::env::var_os("SPUDGUARD_PACK_DIR").ok_or(UNAVAILABLE)?;
    live::read_file(&std::path::Path::new(&dir).join(name), MAX_INPUT)
}

fn cli(mode: &mut Mode) -> Result<Json> {
    mode.demo = match std::env::var("SPUDGUARD_DEMO") {
        Ok(v) if v == "1" => true,
        Ok(v) if v == "0" => false,
        Err(std::env::VarError::NotPresent) => false,
        _ => return Err("Invalid demo setting"),
    };
    let mut argv = std::env::args_os()
        .skip(1)
        .map(|v| v.into_string().map_err(|_| BAD_ARGS))
        .collect::<Result<Vec<_>>>()?;
    while let Some(flag) = argv.first() {
        match flag.as_str() {
            "--demo" => mode.demo = true,
            "--read-only" => mode.read_only = true,
            _ => break,
        }
        argv.remove(0);
    }
    if argv.first().is_some_and(|s| s == "door") {
        return door::serve(&argv[1..], mode);
    }
    // Only a human at the CLI may opt into a local pack. The door and demo
    // accept the pack itself, never a path.
    if !mode.demo && argv.len() == 2 && argv[0] == "playbook-diff" && argv[1] != "-" {
        let input = local_pack(&argv[1])?;
        argv[1] = "-".into();
        return run(&argv, &input, *mode);
    }
    validate(&argv, *mode)?;
    let mut input = String::new();
    if takes_input(&argv[0]) {
        io::stdin()
            .lock()
            .take(MAX_INPUT as u64 + 1)
            .read_to_string(&mut input)
            .map_err(|_| "Invalid input")?;
    }
    run(&argv, &input, *mode)
}

fn main() -> ExitCode {
    let mut mode = Mode::default();
    let (message, ok) = reply(cli(&mut mode), mode);
    println!("{message}");
    if ok {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}

#[cfg(test)]
mod tests;
