//! One NUL-terminated JSON request per connection. Neither transport settings
//! nor local filenames are accepted in a request.
use crate::{BAD_ARGS, Json, Mode, Result, parse, reply, run};
use std::fs::{self, Permissions};
use std::io::{Read, Write};
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::Path;
use std::time::{Duration, Instant};

const MAX_REQUEST: usize = 128 * 1024;
const BAD_SOCKET: &str = "Use a new socket in a private 0700 directory";
const BAD_FRAME: &str = "Invalid or oversized door request";
const TIMEOUT: &str = "Door request timed out";

fn bind(name: &str) -> Result<UnixListener> {
    if !name.starts_with('/')
        || !name.ends_with(".sock")
        || name.len() > 100
        || name[1..].split('/').any(|s| {
            matches!(s, "" | "." | "..")
                || !s
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
        })
    {
        return Err(BAD_SOCKET);
    }
    let parent = Path::new(name).parent().ok_or(BAD_SOCKET)?;
    let dir = fs::symlink_metadata(parent).map_err(|_| BAD_SOCKET)?;
    if !dir.is_dir() || dir.mode() & 0o7777 != 0o700 {
        return Err(BAD_SOCKET);
    }
    #[cfg(target_os = "linux")]
    if fs::metadata("/proc/self").map_err(|_| BAD_SOCKET)?.uid() != dir.uid() {
        return Err(BAD_SOCKET);
    }
    // Check every ancestor, including symlinks. A sticky temporary directory
    // may contain our private directory, but an untrusted writer must not move it.
    let mut private = false;
    for path in parent.ancestors().collect::<Vec<_>>().into_iter().rev() {
        let meta = fs::symlink_metadata(path).map_err(|_| BAD_SOCKET)?;
        if !meta.is_dir()
            || (meta.uid() != dir.uid() && meta.uid() != 0)
            || (meta.mode() & 0o1000 == 0
                && (meta.mode() & 0o002 != 0 || (!private && meta.mode() & 0o020 != 0)))
        {
            return Err(BAD_SOCKET);
        }
        private |= meta.uid() == dir.uid() && meta.mode() & 0o777 == 0o700;
    }
    // Binding refuses existing paths. Never unlink an existing socket or file.
    let listener = UnixListener::bind(name).map_err(|_| BAD_SOCKET)?;
    if fs::symlink_metadata(name).map_err(|_| BAD_SOCKET)?.uid() != dir.uid() {
        return Err(BAD_SOCKET);
    }
    fs::set_permissions(name, Permissions::from_mode(0o600)).map_err(|_| BAD_SOCKET)?;
    Ok(listener)
}

fn frame(stream: &mut UnixStream, deadline: Instant) -> Result<String> {
    let mut bytes = Vec::new();
    let mut buf = [0u8; 4096];
    loop {
        stream
            .set_read_timeout(Some(deadline.saturating_duration_since(Instant::now())))
            .map_err(|_| TIMEOUT)?;
        let n = stream.read(&mut buf).map_err(|_| TIMEOUT)?;
        if n == 0 {
            return Err(BAD_FRAME);
        }
        let last = buf[n - 1] == 0;
        let chunk = &buf[..n - usize::from(last)];
        if bytes.len() + chunk.len() > MAX_REQUEST || chunk.contains(&0) {
            return Err(BAD_FRAME);
        }
        bytes.extend_from_slice(chunk);
        if last {
            return String::from_utf8(bytes).map_err(|_| BAD_FRAME);
        }
    }
}

fn dispatch(text: &str, mode: Mode) -> Result<Json> {
    let Json::Object(mut fields) = parse(text)? else {
        return Err(BAD_FRAME);
    };
    let demo = fields
        .remove("demo")
        .and_then(|v| v.bool())
        .ok_or(BAD_FRAME)?;
    if demo != mode.demo {
        return Err("Demo setting does not match the door");
    }
    let Some(Json::Array(words)) = fields.remove("argv") else {
        return Err(BAD_FRAME);
    };
    if words.len() > 7 {
        return Err(BAD_ARGS);
    }
    let argv = words
        .into_iter()
        .map(|word| match word {
            Json::String(s) if s.len() <= 128 => Ok(s),
            _ => Err(BAD_ARGS),
        })
        .collect::<Result<Vec<_>>>()?;
    let input = match fields.remove("input") {
        Some(Json::String(s)) => s,
        None => String::new(),
        _ => return Err(BAD_FRAME),
    };
    if !fields.is_empty() {
        return Err(BAD_FRAME);
    }
    run(&argv, &input, mode)
}

fn handle(mut stream: UnixStream, mode: Mode) -> std::io::Result<()> {
    let start = Instant::now();
    let result =
        frame(&mut stream, start + Duration::from_secs(3)).and_then(|text| dispatch(&text, mode));
    let (mut message, _) = reply(result, mode);
    message.push('\0');
    let mut rest = message.as_bytes();
    let deadline = start + Duration::from_secs(15);
    while !rest.is_empty() {
        stream.set_write_timeout(Some(deadline.saturating_duration_since(Instant::now())))?;
        let n = stream.write(rest)?;
        if n == 0 {
            break;
        }
        rest = &rest[n..];
    }
    Ok(())
}

pub fn serve(argv: &[String], mode: &mut Mode) -> Result<Json> {
    let mut args = argv.iter().map(String::as_str);
    let mut socket = None;
    while let Some(key) = args.next() {
        match key {
            "--socket" if socket.is_none() => socket = Some(args.next().ok_or(BAD_ARGS)?),
            "--read-only" => mode.read_only = true,
            "--demo" => mode.demo = true,
            _ => return Err(BAD_ARGS),
        }
    }
    let listener = bind(socket.ok_or(BAD_ARGS)?)?;
    // Fixed workers bound concurrent reads, child processes and memory use.
    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| {
                for incoming in listener.incoming() {
                    match incoming {
                        Ok(stream) => {
                            let _ = handle(stream, *mode);
                        }
                        Err(_) => std::thread::sleep(Duration::from_millis(100)),
                    }
                }
            });
        }
    });
    Err("Door stopped")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::Shutdown;
    use std::os::unix::fs::DirBuilderExt;

    const MODE: Mode = Mode {
        demo: true,
        read_only: true,
    };

    #[test]
    fn reject_bad_requests_and_mode_confusion() {
        for invalid in [
            r#"{"argv":["overview"]}"#,
            r#"{"argv":["overview"],"demo":false}"#,
            r#"{"argv":["overview"],"demo":true,"read_only":false}"#,
            r#"{"argv":["overview"],"demo":true,"input":"extra"}"#,
            r#"{"argv":["overview"],"demo":true,"demo":true}"#,
            r#"{"argv":["blackbox-audit","--random"],"demo":true}"#,
            r#"{"argv":["--demo","overview"],"demo":true}"#,
            r#"{"argv":["playbook-diff","example.json"],"demo":true}"#,
            r#"{"argv":["case-detail","bad\u0000id"],"demo":true}"#,
            r#"{"argv":[null],"demo":true}"#,
        ] {
            assert!(dispatch(invalid, MODE).is_err());
        }
        let (mut a, mut b) = UnixStream::pair().unwrap();
        std::thread::scope(|scope| {
            scope.spawn(|| a.write_all(&vec![b'x'; MAX_REQUEST + 1]).unwrap());
            assert_eq!(
                frame(&mut b, Instant::now() + Duration::from_secs(2)),
                Err(BAD_FRAME)
            );
        });
        let (mut a, _b) = UnixStream::pair().unwrap();
        assert_eq!(
            frame(&mut a, Instant::now() + Duration::from_millis(10)),
            Err(TIMEOUT)
        );
    }

    #[test]
    fn real_socket_permissions_frames_and_read_only_mode() {
        let dir = std::env::temp_dir().join(format!("sg-door-{}", std::process::id()));
        fs::DirBuilder::new().mode(0o700).create(&dir).unwrap();
        let path = dir.join("spudguard.sock");
        let name = path.to_str().unwrap();
        fs::set_permissions(&dir, Permissions::from_mode(0o755)).unwrap();
        assert!(bind(name).is_err());
        fs::set_permissions(&dir, Permissions::from_mode(0o700)).unwrap();
        fs::write(&path, "existing").unwrap();
        assert!(bind(name).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "existing");
        fs::remove_file(&path).unwrap();
        let listener = bind(name).unwrap();
        assert!(bind(name).is_err());
        assert_eq!(fs::metadata(&path).unwrap().mode() & 0o777, 0o600);
        for (request, error) in [
            ("{\"argv\":[\"overview\"],\"demo\":true}\0", None),
            (
                "{\"argv\":[\"blackbox-audit\",\"--random\"],\"demo\":true}\0",
                Some("Read-only mode"),
            ),
            ("{\"argv\":[\"overview\"],\"demo\":true}", Some(BAD_FRAME)),
        ] {
            let mut client = UnixStream::connect(name).unwrap();
            client.write_all(request.as_bytes()).unwrap();
            client.shutdown(Shutdown::Write).unwrap();
            handle(listener.accept().unwrap().0, MODE).unwrap();
            let response = frame(&mut client, Instant::now() + Duration::from_secs(2)).unwrap();
            let result = parse(&response).unwrap();
            assert_eq!(result.get("error").and_then(Json::str), error);
            assert_eq!(
                result.get("execution_authority").and_then(Json::str),
                Some("none")
            );
            if error.is_none() {
                assert_eq!(
                    result
                        .get("data")
                        .unwrap()
                        .get("online")
                        .and_then(Json::uint),
                    Some(2)
                );
            }
        }
        drop(listener);
        fs::remove_file(&path).unwrap();
        fs::remove_dir(&dir).unwrap();
    }
}
