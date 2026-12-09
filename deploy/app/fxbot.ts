// fxbot's command in an app install: the one line (install.sh) unpacks a release's archive into ~/.fxbot/versions, and
// ~/.fxbot/bin/fxbot runs this file on that archive's own Node. It runs fxbot as the owner's own service: Postgres,
// llama.cpp's embedder, and the server, from the archive, and it does what the app asks of the machine through the
// control folder, as deploy/fxbot does for the container release. On a Mac, the computer's engine is a Linux VM that
// it makes with Lima (docs/_completed/phases/mac-support.md).
//
//   fxbot                      start it in the background, and open it in the browser
//   fxbot stop | status | logs | open
//   fxbot update [version]     to the newest release, or the one named
//   fxbot backup [folder]      the database, the plugins' files, and the key
//   fxbot restore <folder> [--key <file>]
//   fxbot computer on|off      the computer's engine: the Mac's VM, or Linux's setup as root
//   fxbot computer exit [wireguard <file> | tailscale <exit node> | isolated | off] [--dns <addresses>]
//                              where the computers reach the internet from, which the machine (or the Mac's VM) holds
//   fxbot bot export <name or id> [file]  a bot's file, to import on another fxbot; the bot stops here
//   fxbot bot import <file>    a bot from another fxbot's file
//   fxbot uninstall [--purge] [--yes]
//   fxbot run                  what the service runs, in the foreground

import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, closeSync, copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { homedir, release, setPriority, userInfo } from "node:os";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

// This version's folder holds node/, app/, postgres/, llama/, computer/, and on a Mac lima/.
const here = resolve(import.meta.dirname, "..", "..", "..");
const version = basename(here);
const home = process.env.FXBOT_HOME || join(homedir(), ".fxbot");
const at = (...parts: string[]) => join(home, ...parts);
const [data, db, backups, control, models, logs] = ["data", "db", "backups", "control", "models", "logs"].map((name) => at(name));
const keyFile = at("secret.key");

// Settings, as KEY=value lines in ~/.fxbot/fxbot.env. The environment wins, so a check can set any of them. Every line
// also goes to the server, as the release's /etc/fxbot/fxbot.env does.
const file: Record<string, string> = {};
try {
  for (const line of readFileSync(at("fxbot.env"), "utf8").split("\n")) {
    const match = /^\s*([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line);
    if (match) file[match[1]] = match[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
} catch {}
const setting = (name: string, fallback = "") => process.env[name] || file[name] || fallback;
const port = Number(setting("FXBOT_PORT", "8787"));
const address = `http://127.0.0.1:${port}`;

const mac = process.platform === "darwin";
// WSL 2's kernel names Microsoft, and WSL names its distro to every process it starts.
const wsl = /microsoft/i.test(release()) || Boolean(process.env.WSL_DISTRO_NAME);
const target = `${mac ? "darwin" : "linux"}-${process.arch === "arm64" ? "arm64" : "x64"}`;
const service = setting("FXBOT_SERVICE", mac ? "sh.fxbot" : "fxbot");
// The computer's VM is the Mac's. FXBOT_COMPUTER_VM=lima runs the same steps on Linux, with QEMU, for checks.
const vm = mac || setting("FXBOT_COMPUTER_VM") === "lima";
const computerUser = setting("FXBOT_COMPUTER_NAME", "fxbot-computer");
const limaHome = at("lima");
const vmSocket = join(limaHome, "fxbot", "sock", "engine.sock");
const engineSocket = vm ? vmSocket : `/var/lib/${computerUser}/run/engine.sock`;
const tty = Boolean(process.stdin.isTTY && process.stdout.isTTY);

function die(message: string): never {
  console.error(`fxbot: ${message}`);
  process.exit(1);
}
// A command's output, or the error with what it said.
function run(command: string, args: string[], options: { env?: NodeJS.ProcessEnv; input?: string | Buffer; cwd?: string } = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${basename(command)}${args[0] && !args[0].startsWith("-") ? ` ${args[0]}` : ""}: ${(result.stderr || result.stdout || "").trim().split("\n").slice(-5).join("\n") || `exit ${result.status}`}`);
  return result.stdout;
}
const has = (command: string) => spawnSync("sh", ["-c", `command -v ${command}`], { stdio: "ignore" }).status === 0;
async function ask(question: string, yes: boolean) {
  if (!tty) return yes;
  const line = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise<string>((done) => line.question(`${question} ${yes ? "[Y/n]" : "[y/N]"} `, done));
  line.close();
  return answer.trim() ? /^y/i.test(answer.trim()) : yes;
}
function freePort() {
  return new Promise<number>((done, fail) => {
    const server = createServer();
    server.on("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => done(port));
    });
  });
}
// Written beside and renamed, so a reader never sees half of one.
function publish(path: string, body: string, mode = 0o644) {
  writeFileSync(`${path}.next`, body, { mode });
  renameSync(`${path}.next`, path);
}
const quiet = (work: () => unknown) => {
  try {
    work();
  } catch {}
};

// Linux in a container, where the computer's setup may not work: what systemd-detect-virt names, other than WSL.
function container(): string | null {
  if (mac || wsl) return null;
  const found = spawnSync("systemd-detect-virt", ["--container"], { encoding: "utf8" });
  const name = (found.stdout ?? "").trim();
  if (!found.error) return name && name !== "none" && name !== "wsl" ? name : null;
  if (existsSync("/run/.containerenv")) return "podman";
  if (existsSync("/.dockerenv")) return "docker";
  return null;
}

// The engine's socket answers the Docker API.
function engineAnswers(socket = engineSocket, path = "/_ping", timeout = 3000) {
  return new Promise<string | null>((done) => {
    if (!existsSync(socket)) return done(null);
    const req = request({ socketPath: socket, path, timeout }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => done(res.statusCode === 200 ? body : null));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(null));
    req.end();
  });
}
async function healthy(at = address) {
  try {
    return (await fetch(`${at}/api/health`, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

// ---- The service: a LaunchAgent on a Mac, a systemd user unit on Linux, or a process of its own with no systemd.

const plist = join(homedir(), "Library", "LaunchAgents", `${service}.plist`);
const unit = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "systemd", "user", `${service}.service`);
const pidFile = at("run.pid");
const uid = process.getuid?.() ?? 0;
const userManager = () => !mac && spawnSync("systemctl", ["--user", "show-environment"], { stdio: "ignore" }).status === 0;
const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function writeService() {
  const command = at("bin", "fxbot");
  if (mac) {
    mkdirSync(join(homedir(), "Library", "LaunchAgents"), { recursive: true });
    writeFileSync(
      plist,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${escapeXml(service)}</string>
  <key>ProgramArguments</key><array><string>${escapeXml(command)}</string><string>run</string></array>
  <key>EnvironmentVariables</key><dict><key>FXBOT_SUPERVISED</key><string>launchd</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ExitTimeOut</key><integer>150</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>${escapeXml(join(logs, "service.log"))}</string>
  <key>StandardErrorPath</key><string>${escapeXml(join(logs, "service.log"))}</string>
</dict>
</plist>
`,
    );
  } else {
    mkdirSync(resolve(unit, ".."), { recursive: true });
    const quoted = `"${command.replace(/(["\\])/g, "\\$1")}"`;
    writeFileSync(
      unit,
      `[Unit]
Description=fxbot, in ${home}

[Service]
Environment=FXBOT_SUPERVISED=systemd
ExecStart=${quoted} run
Restart=on-failure
RestartSec=2
KillMode=mixed
TimeoutStopSec=150

[Install]
WantedBy=default.target
`,
    );
  }
}

// A process that's there, and not a zombie: in a container whose first process doesn't reap, fxbot's stays one.
function alive(pid: number) {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  return !(spawnSync("ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" }).stdout ?? "").trim().startsWith("Z");
}

function running(): boolean {
  if (mac) return spawnSync("launchctl", ["print", `gui/${uid}/${service}`], { stdio: "ignore" }).status === 0;
  if (existsSync(unit) && userManager()) return spawnSync("systemctl", ["--user", "is-active", "--quiet", `${service}.service`]).status === 0;
  return existsSync(pidFile) && alive(Number(readFileSync(pidFile, "utf8")));
}

// Linger keeps the user's services running with no one logged in, and starts them at boot. Under WSL it's how fxbot
// starts with the distro, since wsl.exe opens no login session.
async function linger() {
  if (mac || !has("loginctl")) return;
  const user = userInfo().username;
  if (/Linger=yes/.test(spawnSync("loginctl", ["show-user", user, "-p", "Linger"], { encoding: "utf8" }).stdout ?? "")) return;
  if (spawnSync("loginctl", ["enable-linger", user], { stdio: "ignore" }).status === 0) return;
  if (wsl && tty) {
    console.log("Under WSL, fxbot starts with Ubuntu only if systemd keeps your services when no one is logged in (linger). That needs your password once.");
    if (spawnSync("sudo", ["loginctl", "enable-linger", user], { stdio: "inherit" }).status === 0) return;
  }
  console.log(`fxbot runs while you're logged in. To keep it running when you aren't, and start it at boot: sudo loginctl enable-linger ${user}`);
}

// Whether something else holds fxbot's port.
function portTaken() {
  return new Promise<boolean>((done) => {
    const server = createServer();
    server.once("error", () => done(true));
    server.listen(port, "127.0.0.1", () => server.close(() => done(false)));
  });
}

async function start() {
  for (const folder of [data, logs]) mkdirSync(folder, { recursive: true });
  if (!running() && (await portTaken()))
    die(`something else listens on port ${port}. Run the line again with another port, such as: curl -fsSL https://fxbot.sh/install.sh | FXBOT_PORT=8780 sh`);
  if (!running()) {
    if (mac) {
      writeService();
      quiet(() => run("launchctl", ["enable", `gui/${uid}/${service}`]));
      run("launchctl", ["bootstrap", `gui/${uid}`, plist]);
    } else if (userManager()) {
      writeService();
      run("systemctl", ["--user", "daemon-reload"]);
      run("systemctl", ["--user", "enable", "--now", `${service}.service`]);
      await linger();
    } else {
      const out = openSync(join(logs, "service.log"), "a");
      const child = spawn(at("bin", "fxbot"), ["run"], { detached: true, stdio: ["ignore", out, out], env: { ...process.env, FXBOT_SUPERVISED: "" } });
      child.unref();
      closeSync(out);
      console.log("This machine has no systemd user manager, so fxbot runs until it stops, and doesn't start at login.");
    }
  }
  process.stdout.write("Starting fxbot");
  for (let tries = 0; !(await healthy()); tries++) {
    if (tries === 300) die(`fxbot didn't answer at ${address}. See: fxbot logs`);
    if (tries % 5 === 4) process.stdout.write(".");
    await sleep(1000);
  }
  console.log(`\nfxbot runs at ${address}`);
  open();
}

function open() {
  const opened = mac
    ? spawnSync("open", [address], { stdio: "ignore" })
    : wsl && has("explorer.exe")
      ? spawnSync("explorer.exe", [address], { stdio: "ignore", cwd: existsSync("/mnt/c") ? "/mnt/c" : undefined })
      : (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) && has("xdg-open")
        ? spawnSync("xdg-open", [address], { stdio: "ignore" })
        : null;
  if (!opened) console.log(`Open ${address} in your browser.`);
}

async function stop(keepAtLogin = false) {
  if (mac) {
    if (!keepAtLogin) quiet(() => run("launchctl", ["disable", `gui/${uid}/${service}`]));
    quiet(() => run("launchctl", ["bootout", `gui/${uid}/${service}`]));
  } else if (existsSync(unit) && userManager()) {
    run("systemctl", ["--user", keepAtLogin ? "stop" : "disable", ...(keepAtLogin ? [] : ["--now"]), `${service}.service`]);
  } else if (existsSync(pidFile)) {
    const pid = Number(readFileSync(pidFile, "utf8"));
    quiet(() => process.kill(pid, "SIGTERM"));
    for (let tries = 0; tries < 160 && alive(pid); tries++) await sleep(1000);
  }
  for (let tries = 0; running() && tries < 160; tries++) await sleep(1000);
}

// ---- Postgres, from the archive, on a loopback port, over TCP only: a socket's path is capped at 103 bytes.

const pg = (name: string, from = here) => join(from, "postgres", "bin", name);
const password = () => readFileSync(at("db.password"), "utf8").trim();
const pgEnv = () => ({ ...process.env, PGPASSWORD: password(), PGUSER: "fxbot", PGHOST: "127.0.0.1" });

function firstStart() {
  for (const folder of [data, backups, control, models, logs]) mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (!existsSync(keyFile)) writeFileSync(keyFile, `${randomBytes(32).toString("base64")}\n`, { mode: 0o600 });
  if (!existsSync(at("db.password"))) writeFileSync(at("db.password"), `${randomBytes(24).toString("hex")}\n`, { mode: 0o600 });
  if (existsSync(join(db, "PG_VERSION"))) return;
  rmSync(db, { recursive: true, force: true });
  const pw = at(".initdb-password");
  writeFileSync(pw, password(), { mode: 0o600 });
  try {
    // The locale doesn't depend on the machine's, and a LaunchAgent starts with no LANG.
    run(pg("initdb"), ["-D", db, "-U", "fxbot", "--auth=scram-sha-256", `--pwfile=${pw}`, "-E", "UTF8", "--locale=C", "--locale-provider=builtin", "--builtin-locale=C.UTF-8"], { env: { ...process.env, LANG: "C", LC_ALL: "C" } });
  } finally {
    rmSync(pw, { force: true });
  }
}

// A postmaster.pid left by a crash names a process that may now be something else, which Postgres would take for
// itself.
function stalePid() {
  const lock = join(db, "postmaster.pid");
  if (!existsSync(lock)) return;
  const pid = Number(readFileSync(lock, "utf8").split("\n")[0]);
  const name = spawnSync("ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" }).stdout?.trim() ?? "";
  if (!pid || !/postgres|postmaster/.test(name)) rmSync(lock, { force: true });
}

async function startPostgres(from = here) {
  const pgPort = await freePort();
  stalePid();
  run(pg("pg_ctl", from), ["start", "-w", "-t", "120", "-D", db, "-l", join(logs, "postgres.log"), "-o", `-p ${pgPort} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`]);
  const sql = (query: string) => run(pg("psql", from), ["-p", String(pgPort), "-d", "postgres", "-Atc", query], { env: pgEnv() }).trim();
  if (sql("select 1 from pg_database where datname = 'fxbot'") !== "1") sql("create database fxbot");
  return pgPort;
}
const stopPostgres = (from = here) => quiet(() => run(pg("pg_ctl", from), ["stop", "-w", "-t", "60", "-m", "fast", "-D", db]));
const psql = (pgPort: number, query: string) => run(pg("psql"), ["-p", String(pgPort), "-d", "fxbot", "-Atc", query], { env: pgEnv() }).trim();
const migrations = (pgPort: number) => {
  try {
    return psql(pgPort, "select count(*) from fxbot_migrations");
  } catch {
    return "0";
  }
};

// A backup in place of the database, which is dropped and made again, then the plugins' files from its tarball.
function restoreInto(pgPort: number, folder: string) {
  run(pg("psql"), ["-p", String(pgPort), "-d", "postgres", "-q", "-c", "drop database if exists fxbot with (force)", "-c", "create database fxbot"], { env: pgEnv() });
  run(pg("pg_restore"), ["-p", String(pgPort), "-d", "fxbot", "--no-owner", "--exit-on-error", join(folder, "database.dump")], { env: pgEnv() });
  if (existsSync(join(folder, "data.tar.gz"))) run("tar", ["-xzf", join(folder, "data.tar.gz"), "-C", data]);
}

// ---- The embedder: llama.cpp's server with EmbeddingGemma 2, which fxbot downloads and checks itself.

const model = {
  url: "https://huggingface.co/ggml-org/embeddinggemma-2-GGUF/resolve/main/embeddinggemma-2-Q8_0.gguf",
  sha256: "2188ac1deca4b77dffefd603c2776a9d76d9d74ec01841392982ebb840b09135",
  file: join(models, "embeddinggemma-2-Q8_0.gguf"),
  // The name the container release's embedder gives it, so vectors made by one are the other's after a restore.
  alias: "ggml-org/embeddinggemma-2-GGUF:Q8_0",
};
// With curl, as the one line downloads: Node's fetch can fail an assertion and take the process down when a large body
// is written to disk as it comes.
async function download(url: string, path: string, sha256?: string) {
  await new Promise<void>((done, fail) => {
    const curl = spawn("curl", ["-fsSL", "--retry", "3", "-o", `${path}.partial`, url], { stdio: ["ignore", "ignore", "pipe"] });
    let said = "";
    curl.stderr.on("data", (chunk) => (said += chunk));
    curl.on("error", fail);
    curl.on("close", (code) => (code === 0 ? done() : fail(new Error(`Couldn't download ${url}: ${said.trim() || `curl exited ${code}`}`))));
  });
  const got = await new Promise<string>((done, fail) => {
    const hash = createHash("sha256");
    createReadStream(`${path}.partial`).on("data", (chunk) => hash.update(chunk)).on("end", () => done(hash.digest("hex"))).on("error", fail);
  });
  if (sha256 && got !== sha256) {
    rmSync(`${path}.partial`, { force: true });
    throw new Error(`${basename(path)} didn't match its checksum`);
  }
  renameSync(`${path}.partial`, path);
  return got;
}

// ---- `fxbot run`: the parts in the foreground, until the service stops it.

let logFd = -1;
function log(line: string) {
  const text = `${new Date().toISOString()} fxbot: ${line}\n`;
  if (logFd >= 0) appendFileSync(logFd, text);
  if (tty) process.stdout.write(text);
}

type Part = { name: string; child: ChildProcess | null; wanted: boolean; restarts: number; since: number };
const parts = new Map<string, Part>();

// A part that restarts 2 seconds after an exit nobody asked for, then up to a minute apart. Each keep is a part of its
// own, so a restart an older one planned, such as a release that failed, never runs.
function keep(name: string, launch: () => ChildProcess) {
  const part: Part = { name, child: null, wanted: true, restarts: 0, since: 0 };
  const before = parts.get(name);
  if (before) before.wanted = false;
  parts.set(name, part);
  const go = () => {
    if (!part.wanted || parts.get(name) !== part) return;
    part.since = Date.now();
    const child = launch();
    part.child = child;
    child.on("exit", (code, signal) => {
      if (part.child !== child) return;
      part.child = null;
      if (!part.wanted) return;
      if (Date.now() - part.since > 5 * 60_000) part.restarts = 0;
      const wait = Math.min(60_000, 2000 * 2 ** part.restarts++);
      log(`${name} exited (${signal ?? code}), starting it again in ${wait / 1000} s`);
      setTimeout(go, wait);
    });
  };
  go();
}
async function halt(name: string, grace: number) {
  const part = parts.get(name);
  if (!part) return;
  part.wanted = false;
  const child = part.child;
  if (!child || child.exitCode !== null) return;
  const gone = new Promise((done) => child.once("exit", done));
  child.kill("SIGTERM");
  if ((await Promise.race([gone.then(() => true), sleep(grace).then(() => false)])) === false) {
    child.kill("SIGKILL");
    await gone;
  }
  part.child = null;
}

let pgPort = 0;
let embedPort = 0;
function serverEnv(from: string, serverPort: number): NodeJS.ProcessEnv {
  return {
    ...file,
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith("FXBOT_") && name !== "FXBOT_SUPERVISED")),
    HOME: homedir(),
    USER: userInfo().username,
    LANG: process.env.LANG || "C.UTF-8",
    NODE_ENV: "production",
    PATH: `${join(from, "postgres", "bin")}:${join(from, "node", "bin")}:/usr/bin:/bin:/usr/sbin:/sbin`,
    FXBOT_PORT: String(serverPort),
    FXBOT_DATABASE_URL: `postgres://fxbot:${password()}@127.0.0.1:${pgPort}/fxbot`,
    FXBOT_SECRET_KEY_FILE: keyFile,
    FXBOT_DATA: data,
    FXBOT_BACKUPS: backups,
    FXBOT_CONTROL: control,
    ...(setting("FXBOT_EMBEDDER", "cpu") !== "off" ? { FXBOT_EMBED_URL: `http://127.0.0.1:${embedPort}/v1` } : {}),
    // On Linux the app has no root, so Settings › Computer shows the command that sets the computers' exit.
    ...(vm ? { FXBOT_COMPUTER_SOCKET: vmSocket } : { FXBOT_COMPUTER_EXIT: "fxbot computer exit" }),
    ...(setting("FXBOT_COMPUTER_NAME") ? { FXBOT_COMPUTER_NAME: computerUser } : {}),
  };
}
function startServer(from = here, serverPort = port) {
  keep("server", () =>
    spawn(join(from, "node", "bin", "node"), [join(from, "app", "packages", "server", "src", "index.ts")], {
      cwd: join(from, "app"),
      env: serverEnv(from, serverPort),
      stdio: ["ignore", logFd, logFd],
    }),
  );
}
async function waitHealthy(ms: number, at = address) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(2000)) {
    if (!parts.get("server")?.child) return false;
    if (await healthy(at)) return true;
  }
  return false;
}

function startEmbedder() {
  if (setting("FXBOT_EMBEDDER", "cpu") === "off" || parts.get("embedder")?.child) return;
  const launch = () => {
    const out = openSync(join(logs, "embedder.log"), "a");
    const child = spawn(
      join(here, "llama", "llama-server"),
      ["-m", model.file, "--alias", model.alias, "--embeddings", "-c", "8192", "-b", "2048", "-ub", "2048", "--no-webui", "--host", "127.0.0.1", "--port", String(embedPort)],
      { cwd: join(here, "llama"), stdio: ["ignore", out, out] },
    );
    closeSync(out);
    // It yields the CPU to everything else, as the container release's does.
    if (child.pid) quiet(() => setPriority(child.pid!, 10));
    return child;
  };
  if (existsSync(model.file)) return keep("embedder", launch);
  log("Downloading the embedder's model, EmbeddingGemma 2 (310 MB)");
  download(model.url, model.file, model.sha256).then(
    () => (log("The embedder's model is here"), keep("embedder", launch)),
    (error: Error) => log(`The embedder's model didn't download: ${error.message}. It's tried again at the next start.`),
  );
}

// What the machine did, for the app: the update's steps in status.json, the embedder's and the computer's states.
let steps: string[] = [];
let updateTo = "";
const updateStatus = (state: string, error?: string) => publish(join(control, "status.json"), JSON.stringify({ to: updateTo, state, steps, ...(error ? { error } : {}) }));
const step = (text: string) => (steps.push(text), updateStatus("working"), log(text));
const computerStatus = (state: string, error?: string) => publish(join(control, "computer-status.json"), JSON.stringify({ state, ...(error ? { error } : {}) }));
const embedderStatus = (state: string, embedder: string, to?: string, error?: string) =>
  publish(join(control, "embedder-status.json"), JSON.stringify({ state, embedder, ...(to ? { to } : {}), ...(error ? { error } : {}) }));

// Whether version a is newer than b. A prerelease such as 0.3.0-rc.1 comes before 0.3.0.
function newer(a: string, b: string) {
  if (a === b) return false;
  const [x, xPre] = a.split(/-(.*)/s);
  const [y, yPre] = b.split(/-(.*)/s);
  const nums = (v: string) => v.split(".").map(Number);
  const [p, q] = [nums(x), nums(y)];
  for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return (p[i] ?? 0) > (q[i] ?? 0);
  if (!xPre) return true;
  if (!yPre) return false;
  return xPre.localeCompare(yPre, undefined, { numeric: true }) > 0;
}
const releasesUrl = () => setting("FXBOT_RELEASES_URL", "https://api.github.com/repos/iammrduncan/fxbot/releases/latest");
const downloadsUrl = () => setting("FXBOT_DOWNLOADS_URL", "https://github.com/iammrduncan/fxbot/releases/download");
async function newest() {
  const res = await fetch(releasesUrl(), { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(30_000) });
  const tag = res.ok ? ((await res.json()) as { tag_name?: string }).tag_name : undefined;
  if (!tag) throw new Error("Couldn't find the newest release.");
  return tag.replace(/^v/, "");
}

// A release's archive for this machine, checked against the release's SHA256SUMS before it's unpacked.
async function fetchVersion(to: string) {
  const folder = at("versions", to);
  if (existsSync(join(folder, "app", "deploy", "app", "fxbot.ts"))) return folder;
  const name = `fxbot-${to}-${target}.tar.gz`;
  const base = `${downloadsUrl()}/v${to}`;
  const sums = await fetch(`${base}/SHA256SUMS`, { signal: AbortSignal.timeout(60_000) });
  if (!sums.ok) throw new Error(`Couldn't download ${to}'s SHA256SUMS.`);
  const want = (await sums.text()).split("\n").find((line) => line.trim().endsWith(` ${name}`) || line.trim().endsWith(`*${name}`))?.split(/\s+/)[0];
  if (!want) throw new Error(`${to} has no archive for ${target}.`);
  const partial = at("versions", `.${to}.partial`);
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  const archive = join(partial, name);
  await download(`${base}/${name}`, archive, want);
  run("tar", ["-xzf", archive, "-C", partial]);
  rmSync(archive);
  rmSync(folder, { recursive: true, force: true });
  renameSync(join(partial, to), folder);
  rmSync(partial, { recursive: true, force: true });
  return folder;
}
// The newest two versions stay: the one that runs, and the one before it.
function prune() {
  const all = readdirSync(at("versions")).filter((v) => !v.startsWith("."));
  const before = all.filter((v) => newer(version, v)).sort((a, b) => (newer(a, b) ? -1 : 1))[0];
  for (const v of all) if (v !== version && v !== before) quiet(() => rmSync(at("versions", v), { recursive: true, force: true }));
}

// To a newer release: its archive, then its server on this database, which waits for health, up to 10 minutes for its
// migrations. When it answers, it's the current version, and the service starts again on it. It answers on a port of
// its own meanwhile, so the page, which reloads when fxbot's port names the new version, waits for that restart too.
// When it doesn't answer, the old one runs again, on the backup the new one took before its migrations, if it ran any.
async function update(to: string) {
  steps = [];
  updateTo = to;
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(to)) return updateStatus("failed", `${to} isn't a version such as 0.3.0.`);
  if (!newer(to, version)) return updateStatus("failed", `fxbot ${version} is running, and ${to} isn't newer.`);
  step(`Getting ${to}`);
  let folder: string;
  try {
    folder = await fetchVersion(to);
  } catch (error) {
    return updateStatus("failed", (error as Error).message);
  }
  const before = migrations(pgPort);
  const started = Date.now();
  step(`Starting ${to}`);
  const mark = statSync(join(logs, "fxbot.log")).size;
  await halt("server", 90_000);
  const trial = await freePort();
  startServer(folder, trial);
  if (await waitHealthy(10 * 60_000, `http://127.0.0.1:${trial}`)) {
    publish(at("current"), `${to}\n`);
    step(`Running ${to}`);
    updateStatus("done");
    log(`Running ${to}. The service starts again on it.`);
    return again();
  }
  const why = readFileSync(join(logs, "fxbot.log"), "utf8").slice(mark).split("\n").filter(Boolean).slice(-12).join("\n");
  step(`Going back to ${version}`);
  await halt("server", 90_000);
  // The first backup since the update began is the one from before its migrations.
  const taken = existsSync(backups)
    ? readdirSync(backups)
        .map((name) => join(backups, name))
        .filter((path) => statSync(path).isDirectory() && statSync(path).mtimeMs >= started)
        .sort()
        .at(0)
    : undefined;
  try {
    if (taken) restoreInto(pgPort, taken);
    else if (migrations(pgPort) !== before) return updateStatus("failed", `${to} changed the database and didn't start, and there is no backup from before it. fxbot is stopped. See: fxbot logs`);
  } catch (error) {
    return updateStatus("failed", `${to} didn't start, and ${taken} didn't restore: ${(error as Error).message}. fxbot is stopped. See: fxbot logs`);
  }
  startServer();
  if (!(await waitHealthy(10 * 60_000))) return updateStatus("failed", `${to} didn't start, and neither did ${version} after going back. See: fxbot logs`);
  updateStatus("back", `${to} didn't start, so fxbot went back to ${version}.${why ? `\n\n${why}` : ""}`);
}

// The service again, on the current version: a service manager starts it again after this exit; otherwise it starts
// itself.
async function again() {
  await shutdown();
  if (!process.env.FXBOT_SUPERVISED) {
    const out = openSync(join(logs, "service.log"), "a");
    spawn(at("bin", "fxbot"), ["run"], { detached: true, stdio: ["ignore", out, out], env: { ...process.env, FXBOT_SUPERVISED: "" } }).unref();
    process.exit(0);
  }
  process.exit(75);
}

// The local embedder: the CPU or off. A GPU is Metal on Apple silicon already, and isn't offered elsewhere.
async function embedder(to: string) {
  const from = setting("FXBOT_EMBEDDER", "cpu");
  if (to === "gpu") {
    const error = mac && process.arch === "arm64" ? "On Apple silicon, the embedder runs on the GPU already." : "This install runs the embedder on the CPU.";
    return embedderStatus("failed", from, to, error);
  }
  if (to !== "cpu" && to !== "off") return embedderStatus("failed", from, to, `${to} isn't cpu or off.`);
  embedderStatus("working", from, to);
  const lines = existsSync(at("fxbot.env")) ? readFileSync(at("fxbot.env"), "utf8").split("\n").filter((line) => line && !line.startsWith("FXBOT_EMBEDDER=")) : [];
  publish(at("fxbot.env"), [...lines, `FXBOT_EMBEDDER=${to}`].join("\n") + "\n", 0o600);
  file.FXBOT_EMBEDDER = to;
  if (to === "off") await halt("embedder", 10_000);
  else startEmbedder();
  embedderStatus("done", to);
  // The server reads FXBOT_EMBED_URL when it starts.
  await halt("server", 90_000);
  startServer();
}

// ---- The computer's engine.

// The Mac's VM: Debian 13, made with Lima on Apple's framework, with podman inside, set up by the computer's own setup.
const limactl = () => setting("FXBOT_LIMACTL", join(here, "lima", "bin", "limactl"));
const limaEnv = () => ({ ...process.env, LIMA_HOME: limaHome });
const lima = (...args: string[]) => run(limactl(), args, { env: limaEnv() });
function vmState() {
  try {
    return lima("list", "--format", "{{.Status}}", "fxbot").trim() || null;
  } catch {
    return null;
  }
}
const debian = "https://cloud.debian.org/images/cloud/trixie";
const vmFile = `# The computer's VM: Debian 13, with nothing of the Mac's shared, and only the engine's socket forwarded.
vmType: ${mac ? "vz" : "qemu"}
images:
  # Debian removes a dated image after some months, so its latest comes after.
  - location: ${debian}/20261103-2651/debian-13-genericcloud-arm64-20261103-2651.qcow2
    arch: aarch64
    digest: sha512:5d3ecec46fd29605db4084388a1e2eb82fd19a80202898f962840ea73793261de721e505e3877c829ae86c37fdd2f6c205b0b3b1337a89d0d4b98d9081adc0c2
  - location: ${debian}/20261103-2651/debian-13-genericcloud-amd64-20261103-2651.qcow2
    arch: x86_64
    digest: sha512:d25999de0770d4cde1be72c299ba3ad94eac7ea8fd4d18f8cc86c69df69337e2e8a91d64465a9bfd8f2a78c566fcbcb0842eacc91c09efdef72d719d9f13b535
  - location: ${debian}/daily/latest/debian-13-genericcloud-arm64-daily.qcow2
    arch: aarch64
  - location: ${debian}/daily/latest/debian-13-genericcloud-amd64-daily.qcow2
    arch: x86_64
mounts: []
containerd: { system: false, user: false }
${mac ? "networkOpts:\n  # The VM can't reach the Mac's loopback through host.lima.internal.\n  hostLoopback: false\n" : ""}portForwards:
  - guestSocket: /var/lib/fxbot-computer/run/engine.sock
    hostSocket: "{{.Dir}}/sock/engine.sock"
  # And nothing else: no port the VM listens on reaches the Mac.
  - guestIP: 0.0.0.0
    proto: any
    ignore: true
`;
function vmCan(): string | null {
  if (!mac) return null;
  const sysctl = (name: string) => spawnSync("sysctl", ["-n", name], { encoding: "utf8" }).stdout?.trim();
  if (sysctl("kern.hv_support") !== "1")
    return sysctl("kern.hv_vmm_present") === "1" ? "This Mac can't run the computer's VM: it's a VM itself." : "This Mac can't run the computer's VM: virtualization isn't available on it.";
  if (process.arch !== "arm64") {
    const [major, minor] = (spawnSync("sw_vers", ["-productVersion"], { encoding: "utf8" }).stdout ?? "").trim().split(".").map(Number);
    if (major < 15 || (major === 15 && (minor ?? 0) < 5)) return "On an Intel Mac, the computer's VM needs macOS 15.5 or newer, for Debian 13's kernel.";
  }
  return null;
}
let vmBusy: Promise<void> | null = null;
let vmUsed = Date.now();
async function vmUp() {
  const cannot = vmCan();
  if (cannot) throw new Error(cannot);
  const script = join(here, "computer", "setup.sh");
  const sum = createHash("sha256").update(readFileSync(script)).digest("hex");
  const done = join(limaHome, "fxbot-setup.sha256");
  if (!vmState()) {
    mkdirSync(limaHome, { recursive: true });
    writeFileSync(join(limaHome, "fxbot.yaml"), vmFile);
    log("Making the computer's VM: Debian 13's image (about 340 MB), then podman and the computer's setup inside");
    lima("create", "--name", "fxbot", "--tty=false", join(limaHome, "fxbot.yaml"));
  }
  if (vmState() !== "Running") {
    log("Starting the computer's VM");
    lima("start", "--tty=false", "fxbot");
  }
  // Once, and again after an update brings a different script: Lima's provision scripts run at every boot.
  if (!existsSync(done) || readFileSync(done, "utf8").trim() !== sum) {
    log("Setting up the computer inside its VM");
    run(limactl(), ["shell", "fxbot", "sudo", "bash", "-s"], { env: limaEnv(), input: readFileSync(script) });
    writeFileSync(done, `${sum}\n`);
  }
  for (let tries = 0; !(await engineAnswers()); tries++) {
    if (tries === 60) throw new Error("The computer's VM started, but its engine didn't answer.");
    await sleep(1000);
  }
  vmUsed = Date.now();
}
function vmDown() {
  if (vmState() === "Running") quiet(() => lima("stop", "fxbot"));
}
// With nothing running in it for a while, the VM stops: Apple's framework doesn't give its memory back. The plugin
// asks again when a computer starts. podman's own API also lists the containers a build runs in, so the computer's
// image building counts as running.
async function vmIdle() {
  if (!vm || vmBusy || vmState() !== "Running") return;
  const listed = await engineAnswers(vmSocket, "/v4.0.0/libpod/containers/json?external=true");
  if (listed === null || JSON.parse(listed).length) vmUsed = Date.now();
  if (Date.now() - vmUsed < Number(setting("FXBOT_COMPUTER_IDLE", "30")) * 60_000) return;
  log("Nothing ran in the computer's VM for a while, so it stops until the next computer");
  vmDown();
}

// What the app asks for: the Mac's VM made or started; on Linux, whether root's setup is in place.
async function computer() {
  if (vm) {
    if (vmBusy) return vmBusy;
    computerStatus("working");
    vmBusy = vmUp().then(
      () => computerStatus("done"),
      (error: Error) => (log(`The computer's VM: ${error.message}`), computerStatus("failed", error.message)),
    );
    await vmBusy;
    vmBusy = null;
    return;
  }
  if (await engineAnswers()) return computerStatus("done");
  const inside = container();
  computerStatus(
    "failed",
    inside
      ? `fxbot runs in a container here (${inside}), and the computer needs a machine or a VM of its own. In a terminal, fxbot computer on can try anyway.`
      : "The computer needs root once. In a terminal, run: fxbot computer on",
  );
}

// The app's requests, each moved out of the folder before it's done.
let applying = false;
async function apply() {
  if (applying) return;
  applying = true;
  try {
    const requests = join(control, "requests");
    for (const name of existsSync(requests) ? readdirSync(requests).filter((n) => n.endsWith(".json") && !n.startsWith(".")) : []) {
      let body: { to?: string } & Record<string, unknown> = {};
      try {
        body = JSON.parse(readFileSync(join(requests, name), "utf8"));
      } catch {}
      rmSync(join(requests, name), { force: true });
      if (name === "update.json") await update(String(body.to ?? ""));
      else if (name === "embedder.json") await embedder(String(body.to ?? ""));
      else if (name === "computer.json") await computer();
      else if (name === "computer-exit.json") await exitRequest(body);
      else log(`No such request: ${name}`);
    }
  } finally {
    applying = false;
  }
}

let stopping: Promise<void> | null = null;
function shutdown() {
  stopping ??= (async () => {
    log("Stopping");
    await halt("server", 90_000);
    await halt("embedder", 10_000);
    stopPostgres();
    if (vm) vmDown();
    rmSync(pidFile, { force: true });
  })();
  return stopping;
}

async function serve() {
  mkdirSync(logs, { recursive: true });
  const main = join(logs, "fxbot.log");
  if (existsSync(main) && statSync(main).size > 10 * 1024 * 1024) renameSync(main, `${main}.1`);
  logFd = openSync(main, "a");
  writeFileSync(pidFile, `${process.pid}\n`);
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.on(signal, () => void shutdown().then(() => process.exit(0)));
  log(`Starting fxbot ${version} from ${home}`);
  firstStart();
  // What was running for the app when fxbot stopped won't finish: an update, the embedder's switch, or the computer's
  // setup. A Mac's VM that was set up is done, and starts again when a computer needs it.
  const was = (name: string) => {
    try {
      const run = JSON.parse(readFileSync(join(control, name), "utf8"));
      return run.state === "working" ? run : null;
    } catch {
      return null;
    }
  };
  const cut = was("status.json");
  if (cut) {
    [updateTo, steps] = [cut.to ?? "", cut.steps ?? []];
    updateStatus("failed", `The update to ${cut.to} stopped when fxbot did. Try it again.`);
  }
  const switching = was("embedder-status.json");
  if (switching) embedderStatus("failed", switching.embedder ?? "cpu", switching.to, "The switch stopped when fxbot did. Try it again.");
  if (was("computer-status.json"))
    if (vm && existsSync(join(limaHome, "fxbot-setup.sha256"))) computerStatus("done");
    else computerStatus("failed", "The computer's setup stopped when fxbot did. Try again.");
  pgPort = await startPostgres();
  embedPort = await freePort();
  startEmbedder();
  startServer();
  prune();
  const tick = () => void apply().catch((error: Error) => log(`A request failed: ${error.message}`));
  setInterval(tick, 2000);
  setInterval(() => void vmIdle().catch(() => {}), 60_000);
  tick();
}

// ---- The owner's commands.

function backupTo(folder: string, pgPort: number) {
  if (existsSync(join(folder, "database.dump"))) die(`${folder} has a backup in it already`);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  run(pg("pg_dump"), ["-p", String(pgPort), "-d", "fxbot", "-Fc", "-f", join(folder, "database.dump")], { env: pgEnv() });
  run("tar", ["-czf", join(folder, "data.tar.gz"), "-C", data, "."]);
  copyFileSync(keyFile, join(folder, "secret.key"));
  chmodSync(join(folder, "secret.key"), 0o600);
}
// Postgres for a command: the service's, when it runs, or one started for it.
async function withPostgres<T>(work: (pgPort: number) => T | Promise<T>) {
  const live = existsSync(join(db, "postmaster.pid")) ? Number(readFileSync(join(db, "postmaster.pid"), "utf8").split("\n")[3]) : 0;
  if (live && running()) return work(live);
  firstStart();
  const started = await startPostgres();
  try {
    return await work(started);
  } finally {
    stopPostgres();
  }
}
const stamp = () => new Date().toISOString().replace(/:/g, "-").replace(/\..*/, "");

async function main() {
  const [command = "", ...args] = process.argv.slice(2);
  // Moving a bot only calls the running fxbot, so it runs as anyone, from a checkout too.
  if (uid === 0 && command !== "bot") die("run fxbot as yourself, not root: Postgres doesn't run as root.");
  switch (command) {
    case "":
    case "start":
      return start();
    case "run":
      return serve();
    case "stop":
      await stop();
      return console.log("fxbot is stopped, and won't start at login until you run: fxbot");
    case "open":
      return open();
    case "status": {
      const answers = await healthy();
      console.log(`fxbot ${version} in ${home}: ${running() ? "running" : "stopped"}${answers ? `, answering at ${address}` : ""}`);
      if (vm) console.log(`The computer's VM: ${vmState() ?? "not made"}`);
      else console.log(`The computer's engine: ${(await engineAnswers()) ? "answering" : "not set up"}`);
      return;
    }
    case "logs": {
      const main = join(logs, "fxbot.log");
      if (!existsSync(main)) die("there's no log yet");
      return void spawnSync("tail", tty ? ["-n", "100", "-F", main] : ["-n", "200", main], { stdio: "inherit" });
    }
    case "update": {
      const to = (args[0] ?? (await newest())).replace(/^v/, "");
      if (running()) {
        mkdirSync(join(control, "requests"), { recursive: true });
        publish(join(control, "requests", "update.json"), JSON.stringify({ to }));
        let seen = 0;
        for (let tries = 0; tries < 1800; tries++) {
          await sleep(1000);
          let now: { to?: string; state?: string; steps?: string[]; error?: string } = {};
          try {
            now = JSON.parse(readFileSync(join(control, "status.json"), "utf8"));
          } catch {}
          if (now.to !== to || existsSync(join(control, "requests", "update.json"))) continue;
          for (const line of (now.steps ?? []).slice(seen)) console.log(line);
          seen = now.steps?.length ?? 0;
          if (now.state === "done") return;
          if (now.state === "failed" || now.state === "back") die(now.error ?? now.state);
        }
        die("the update didn't finish in 30 minutes. See: fxbot logs");
      }
      if (!newer(to, version)) die(`fxbot ${version} is here, and ${to} isn't newer.`);
      await fetchVersion(to);
      publish(at("current"), `${to}\n`);
      return console.log(`fxbot ${to} is in place. Start it with: fxbot`);
    }
    case "backup": {
      const folder = resolve(args[0] ?? join(homedir(), "fxbot-backups", stamp()));
      await withPostgres((p) => backupTo(folder, p));
      console.log(`Backed up into ${folder}: database.dump, data.tar.gz with the plugins' files, and secret.key.`);
      return console.log("The backup opens only with its secret.key. Keep the key apart from the rest when the folder goes anywhere else.");
    }
    case "restore": {
      if (!args[0]) die("name a backup folder: fxbot restore <folder> [--key <file>]");
      const folder = resolve(args[0]);
      if (!existsSync(join(folder, "database.dump"))) die(`${folder} has no database.dump`);
      const keyAt = args[1] === "--key" ? resolve(args[2] ?? "") : join(folder, "secret.key");
      const was = running();
      if (was) await stop(true);
      await withPostgres((p) => restoreInto(p, folder));
      if (existsSync(keyAt) && readFileSync(keyAt, "utf8").trim() !== readFileSync(keyFile, "utf8").trim()) {
        copyFileSync(keyFile, `${keyFile}.old`);
        copyFileSync(keyAt, keyFile);
        chmodSync(keyFile, 0o600);
        console.log(`The backup's key is fxbot's key now. The one before is ${keyFile}.old.`);
      } else if (!existsSync(keyAt)) {
        console.log(`This backup has no secret.key beside it. Its keys and tokens open only with the key it was made with: copy that to ${keyFile}, or run: fxbot restore ${folder} --key <file>`);
      }
      console.log(`Restored ${folder}.`);
      return was ? start() : undefined;
    }
    case "computer":
      return args[0] === "exit" ? computerExit(args.slice(1)) : computerCommand(args[0]);
    case "herdr":
      // The container release's door, which the app doesn't need.
      return console.log("The app runs as you, so the herdr plugin reaches your herdr itself, with nothing to open. herdr is herdr's terminal app, installed as you with: curl -fsSL https://herdr.dev/install.sh | sh. sudo fxbot herdr on is for fxbot in containers on a server.");
    case "bot":
      return args[0] === "export" ? botExport(args[1], args[2]) : args[0] === "import" ? botImport(args[1]) : die("fxbot bot export <name or id> [file], or fxbot bot import <file>");
    case "uninstall":
      return uninstall(args);
    case "version":
      return console.log(version);
    default:
      die(`no such command: ${command}. See the top of ${import.meta.filename}`);
  }
}

// Moving a bot to another fxbot (docs/_completed/phases/move-a-bot.md), through the running fxbot's API. The file
// streams to and from disk, so any size goes. deploy/fxbot does the same for the container release.
let typed: { lines: AsyncIterator<string>; close: () => void } | undefined;
// A line the owner types, or the next piped one. A passphrase isn't shown as it's typed.
async function answer(question: string, hidden = false) {
  if (!typed) {
    const line = createInterface({ input: process.stdin, terminal: false });
    typed = { lines: line[Symbol.asyncIterator](), close: () => line.close() };
  }
  if (process.stdin.isTTY) process.stdout.write(question);
  const hide = hidden && process.stdin.isTTY;
  const echo = () => void spawnSync("stty", ["echo"], { stdio: "inherit" });
  const interrupted = () => (echo(), process.exit(130));
  if (hide) spawnSync("stty", ["-echo"], { stdio: "inherit" }), process.once("SIGINT", interrupted);
  try {
    const { value, done } = await typed.lines.next();
    return done ? die("no answer") : value;
  } finally {
    if (hide) echo(), process.off("SIGINT", interrupted), process.stdout.write("\n");
  }
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${address}/api${path}`, init).catch(() => die(`fxbot doesn't answer at ${address}. Start it with: fxbot`));
  const text = await res.text();
  let body: { error?: string } | null = null;
  try {
    body = JSON.parse(text);
  } catch {}
  if (!res.ok || body === null) die(body?.error ?? `fxbot answered HTTP ${res.status}`);
  return body as T;
}
const moveSteps: Record<string, string> = { plugins: "Asking the plugins", chats: "Chats", library: "Library", records: "Records", done: "Done" };
// A long step: its progress on one line, then what it answers.
async function progressed<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${address}/api${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => die(`fxbot doesn't answer at ${address}. Start it with: fxbot`));
  if (!res.ok || !res.body) die(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `fxbot answered HTTP ${res.status}`);
  const live = process.stderr.isTTY;
  let rest = "";
  let last = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop()!;
    for (const line of lines.filter((l) => l.trim())) {
      const got = JSON.parse(line) as { step?: string; done?: number; of?: number; result?: T; error?: string };
      if (live) process.stderr.write("\r\x1b[K");
      if (got.error) die(got.error);
      if ("result" in got) return got.result as T;
      const words = `${moveSteps[got.step!] ?? got.step}${got.of ? ` ${Math.min((got.done ?? 0) + 1, got.of)} of ${got.of}` : ""}…`;
      if (live) process.stderr.write(words);
      else if (got.step !== last) console.error(words);
      last = got.step!;
    }
  }
  die("fxbot stopped before it finished. Look at the bot in fxbot before trying again.");
}
const sized = (bytes: number) => (bytes < 1 << 20 ? `${Math.ceil(bytes / 1024)} KB` : bytes < 1 << 30 ? `${(bytes / (1 << 20)).toFixed(1)} MB` : `${(bytes / (1 << 30)).toFixed(2)} GB`);
const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// What a bot's file holds, as the page says it.
const counted = (c: { chats: number; messages: number; memories: number; items: number; bytes: number }) =>
  `${some(c.chats, "chat")}, ${some(c.messages, "message")}, ${some(c.memories, "memory", "memories")}, and ${some(c.items, "library item")} (${sized(c.bytes)})`;

async function botExport(who?: string, to?: string) {
  if (!who) die("name the bot: fxbot bot export <name or id> [file]");
  const bots = await api<{ id: string; name: string; movedAt: string | null }[]>("/profiles");
  const found = bots.filter((b) => b.id === who).length ? bots.filter((b) => b.id === who) : bots.filter((b) => b.name.toLowerCase() === who.toLowerCase());
  if (found.length > 1) die(`${found.length} bots are named ${who}. Name one by its id: ${found.map((b) => b.id).join(", ")}`);
  const bot = found[0] ?? die(`there's no bot named ${who}. The bots: ${bots.map((b) => b.name).join(", ")}`);
  if (bot.movedAt) die(`${bot.name} moved to another fxbot already. Bring it back from its chat to export it again.`);
  const counts = await api<{ chats: number; messages: number; memories: number; items: number; bytes: number }>(`/profiles/${bot.id}/export`);
  console.log(`${bot.name}: ${counted(counts)}, with what each plugin keeps for it.`);
  console.log(`Once the file is made, ${bot.name} runs nothing here: its chats, routines, chat apps, calls, and computer stop. If ${bot.name} is in Discord, Discord stops here for every bot, and the other fxbot connects with it.`);
  const passphrase = await answer("A passphrase for the file, at least 12 characters: ", true);
  if ((await answer("The passphrase again: ", true)) !== passphrase) die("the two don't match");
  const made = await progressed<{ file: string; size: number; name: string }>(`/profiles/${bot.id}/export`, { passphrase });
  const path = resolve(to ?? made.name);
  const res = await fetch(`${address}/api/moves/${made.file}`);
  if (!res.ok || !res.body) die(`the file didn't download: HTTP ${res.status}. ${bot.name} is moved; bring it back from its chat to try again.`);
  await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), createWriteStream(`${path}.part`, { mode: 0o600 }));
  renameSync(`${path}.part`, path);
  typed?.close();
  console.log(`${bot.name}'s file is ${path} (${sized(made.size)}). Import it on the other fxbot with: fxbot bot import <file>, or from New bot › Import a bot.`);
  console.log("Keep the file and its passphrase as carefully as the bot's keys: together they open both.");
}

async function botImport(from?: string) {
  if (!from) die("name the file: fxbot bot import <file>");
  const path = resolve(from);
  if (!existsSync(path)) die(`there's no file at ${path}`);
  const size = statSync(path).size;
  let sent = 0;
  const live = process.stderr.isTTY;
  const body = Readable.from(
    (async function* () {
      for await (const chunk of createReadStream(path)) {
        sent += chunk.length;
        if (live) process.stderr.write(`\r\x1b[KSending ${Math.floor((100 * sent) / Math.max(1, size))}% of ${sized(size)}…`);
        yield chunk;
      }
    })(),
  );
  const up = await api<{ file: string }>("/moves", { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: Readable.toWeb(body) as unknown as ReadableStream, duplex: "half" } as RequestInit);
  if (live) process.stderr.write("\r\x1b[K");
  const drop = () => fetch(`${address}/api/moves/${up.file}`, { method: "DELETE" }).catch(() => {});
  const passphrase = await answer("The file's passphrase: ", true);
  type Preview = {
    bot: { name: string };
    made: string;
    fxbot: string;
    counts: { chats: number; messages: number; memories: number; items: number; bytes: number };
    blocks: string[];
    replaces: boolean;
    providers: { name: string; here: boolean; signIn: boolean }[];
    servers: { name: string; here: boolean }[];
    skills: { name: string; here: boolean }[];
    plugins: { name: string; problem?: string; parts: string[] }[];
    notes: string[];
  };
  const res = await fetch(`${address}/api/moves/${up.file}/preview`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ passphrase }) });
  const p = (await res.json().catch(() => ({}))) as Preview & { error?: string };
  if (!res.ok) return void (await drop(), die(p.error ?? `fxbot answered HTTP ${res.status}`));
  const { name } = p.bot;
  console.log(`${name}, made ${new Date(p.made).toLocaleString()} on fxbot ${p.fxbot}: ${counted(p.counts)}.`);
  if (p.providers.length) console.log(`Providers: ${p.providers.map((x) => `${x.name}${x.here ? " (here already, kept as it is)" : ""}${x.signIn ? " (sign in again)" : ""}`).join(", ")}.`);
  const others = [...p.servers, ...p.skills];
  if (others.length) console.log(`MCP servers and skills: ${others.map((x) => `${x.name}${x.here ? " (here already)" : ""}`).join(", ")}.`);
  if (p.plugins.length) console.log(`Plugins' parts: ${p.plugins.map((x) => x.name).join(", ")}.`);
  if (p.replaces) console.log(`${name} moved from here before: this takes its place, with what the file holds.`);
  for (const note of p.notes) console.log(note);
  if (p.blocks.length) return void (await drop(), die(p.blocks.join(" ")));
  const leaveOut: string[] = [];
  for (const plugin of p.plugins.filter((x) => x.problem)) {
    console.log(`${plugin.name}: ${plugin.problem}`);
    if (!/^y/i.test((await answer(`Import ${name} without ${plugin.name}'s part? [y/N] `)).trim())) return void (await drop(), die("nothing was imported"));
    leaveOut.push(plugin.name);
  }
  if (!/^y/i.test((await answer(`Import ${name}, on at once? [y/N] `)).trim())) return void (await drop(), console.log("Nothing was imported."), typed?.close());
  typed?.close();
  const done = await progressed<{ bot: string; notes: string[] }>(`/moves/${up.file}/import`, { passphrase, leaveOut });
  console.log(`${name} is here, and on.`);
  for (const note of done.notes) console.log(note);
}

// The computers' exit: where they reach the internet from, which the computer's setup script sets as root, on the
// machine, or on a Mac in the computer's VM, out of the computers' reach. What it says goes to the terminal, when it's
// the owner's command, and its last 20 lines to computer-exit-status.json for Settings › Computer, as it goes:
// Tailscale's URL to sign in is there too.
const exitStatus = (state: string, said: string[], error?: string) =>
  existsSync(control) &&
  publish(join(control, "computer-exit-status.json"), JSON.stringify({ state, said: said.slice(-20), ...(state === "working" ? {} : { at: new Date().toISOString() }), ...(error ? { error } : {}) }));

async function exitRun(way: string, more: string[], echo: boolean): Promise<number> {
  const said: string[] = [];
  const ended = (code: number) => (exitStatus(code === 0 ? "done" : "failed", said, code === 0 ? undefined : (said.at(-1) ?? `It ended with exit ${code}.`)), code);
  exitStatus("working", said);
  const name = setting("FXBOT_COMPUTER_NAME") ? ["--name", computerUser] : [];
  const script = join(here, "computer", "setup.sh");
  // The WireGuard file goes into the VM for the script, which keeps what it needs, and then it goes.
  const inside = `/tmp/fxbot-exit-${process.pid}.conf`;
  if (vm) {
    try {
      await vmUp();
      if (way === "wireguard") lima("copy", more[1], `fxbot:${inside}`);
    } catch (error) {
      said.push(`The computer's VM didn't start: ${(error as Error).message}`);
      return ended(1);
    }
  }
  const args = [...name, "--exit", way, ...(vm && way === "wireguard" ? ["--config", inside, ...more.slice(2)] : more)];
  const child = vm
    ? spawn(limactl(), ["shell", "fxbot", "sudo", "bash", "-s", "--", ...args], { env: limaEnv(), stdio: ["pipe", "pipe", "pipe"] })
    : spawn("sudo", ["bash", script, ...args], { stdio: ["inherit", "pipe", "pipe"] });
  if (vm) child.stdin!.end(readFileSync(script));
  let rest = "";
  const take = (chunk: Buffer) => {
    const lines = (rest + chunk.toString("utf8")).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      if (echo) console.log(line);
      said.push(line);
    }
    if (lines.length) exitStatus("working", said);
  };
  child.stdout!.on("data", take);
  child.stderr!.on("data", take);
  const code = await new Promise<number>((done) => {
    child.on("error", (error) => (said.push(error.message), done(1)));
    child.on("close", (status) => done(status ?? 1));
  });
  if (rest) {
    said.push(rest);
    if (echo) console.log(rest);
  }
  if (vm && way === "wireguard") quiet(() => lima("shell", "fxbot", "rm", "-f", inside));
  return ended(code);
}

async function computerExit([way = "show", ...rest]: string[]) {
  const more: string[] = [];
  if (way === "wireguard") {
    if (!rest[0]) die("name the WireGuard file: fxbot computer exit wireguard <file>");
    more.push("--config", resolve(rest.shift()!));
  } else if (way === "tailscale") {
    if (!rest[0]) die("name the exit node: fxbot computer exit tailscale <exit node>");
    if (vm) die("On a Mac, the computers' exit is WireGuard, or isolated: Tailscale isn't in the computer's VM.");
    more.push("--exit-node", rest.shift()!);
  } else if (!["isolated", "off", "show"].includes(way)) die("fxbot computer exit takes wireguard <file>, tailscale <exit node>, isolated, or off");
  const code = await exitRun(way, [...more, ...rest], true);
  if (code !== 0) process.exit(code);
}

// The computers' exit asked from Settings › Computer, with each field checked as the server did. On Linux and in WSL 2,
// the app has no root, so it says to run the command; on a Mac, the VM's root sets it. A WireGuard file comes in base64,
// and goes into a file only the owner reads, for the run, and then it goes.
async function exitRequest(body: Record<string, unknown>) {
  const field = (name: string, pattern: RegExp) => (typeof body[name] === "string" && pattern.test(body[name] as string) ? (body[name] as string) : "");
  const way = field("way", /^(wireguard|tailscale|isolated|off|show)$/);
  const [node, server, dns] = [field("node", /^[A-Za-z0-9._:-]{1,253}$/), field("server", /^https?:\/\/[A-Za-z0-9._:\/-]{1,200}$/), field("dns", /^[0-9A-Fa-f.:,]{1,200}$/)];
  const fail = (error: string) => exitStatus("failed", [], error);
  if (!way) return fail("The request named no way out: wireguard, tailscale, isolated, off, or show.");
  if (!vm) return fail(`Setting the computers' exit needs root, which the app doesn't have on Linux. In a terminal, run: fxbot computer exit ${way === "show" ? "" : way === "wireguard" ? "wireguard <file>" : way === "tailscale" ? `tailscale ${node || "<exit node>"}` : way}`.trim());
  if (way === "tailscale") return fail("On a Mac, the computers' exit is WireGuard, or isolated: Tailscale isn't in the computer's VM.");
  const more: string[] = [];
  let file = "";
  if (way === "wireguard") {
    const config = field("config", /^[A-Za-z0-9+/=]+$/);
    if (!config) return fail("The request had no WireGuard file.");
    file = join(control, `.exit-${process.pid}.conf`);
    writeFileSync(file, Buffer.from(config, "base64"), { mode: 0o600 });
    more.push("--config", file);
  }
  if (dns) more.push("--dns", dns);
  try {
    await exitRun(way, more, false);
  } finally {
    if (file) rmSync(file, { force: true });
  }
}

async function computerCommand(to?: string) {
  if (to !== "on" && to !== "off") die("name on or off: fxbot computer on");
  if (vm) {
    if (to === "on") {
      if (running()) {
        mkdirSync(join(control, "requests"), { recursive: true });
        publish(join(control, "requests", "computer.json"), JSON.stringify({ to: "on" }));
        console.log("Asked fxbot to make or start the computer's VM. Settings shows how it goes.");
      } else {
        await vmUp();
        console.log("The computer's VM is ready.");
      }
      return;
    }
    if (vmState()) {
      vmDown();
      lima("delete", "--force", "fxbot");
    }
    rmSync(join(limaHome, "fxbot-setup.sha256"), { force: true });
    return console.log("The computer's VM is deleted, with every computer in it.");
  }
  const script = join(here, "computer", "setup.sh");
  const inside = container();
  if (to === "on" && inside) {
    console.log(`fxbot runs in a container here (${inside}). The computer needs systemd, user namespaces, and a firewall of its own, which a container may not allow.`);
    if (!(await ask("Try the computer's setup anyway?", false))) return;
  }
  const args = ["bash", script, ...(to === "on" ? ["--user", userInfo().username] : ["--remove"]), ...(setting("FXBOT_COMPUTER_NAME") ? ["--name", computerUser] : [])];
  console.log(to === "on" ? "The computer's setup needs root once: it installs podman, adds a user for the computers, and a firewall." : "Taking the computer's setup away, as root.");
  const done = spawnSync("sudo", args, { stdio: "inherit" });
  if (done.status !== 0) die(`the computer's setup ended with exit ${done.status ?? done.signal}`);
  if (existsSync(control)) computerStatus(to === "on" ? "done" : "failed", to === "on" ? undefined : "The computer's setup was taken away. Run fxbot computer on to set it up again.");
}

// ~/.fxbot off the machine, after a backup unless --purge, with the service, the Mac's VM, and the line on PATH.
async function uninstall(args: string[]) {
  const purge = args.includes("--purge");
  if (!args.includes("--yes")) {
    if (!tty) die("uninstall asks first. With no terminal, add --yes.");
    console.log(`This removes fxbot from ${home}${purge ? ", with no backup" : ", after a backup into ~/fxbot-backups"}.`);
    if (!(await ask("Uninstall fxbot?", false))) return;
  }
  let kept = "";
  if (!purge && existsSync(join(db, "PG_VERSION"))) {
    kept = join(homedir(), "fxbot-backups", `${stamp()}-uninstall`);
    await withPostgres((p) => backupTo(kept, p));
  }
  await stop();
  quiet(() => rmSync(mac ? plist : unit, { force: true }));
  if (!mac && userManager()) quiet(() => run("systemctl", ["--user", "daemon-reload"]));
  const madeVm = vm && existsSync(limaHome);
  if (vm && vmState()) {
    vmDown();
    quiet(() => lima("delete", "--force", "fxbot"));
  }
  if (!vm && (await engineAnswers()) && tty && (await ask("Take away the computer's setup too, as root (podman stays)?", false)))
    spawnSync("sudo", ["bash", join(here, "computer", "setup.sh"), "--remove"], { stdio: "inherit" });
  else if (!vm && existsSync(`/var/lib/${computerUser}`))
    console.log(`The computer's setup stays. To take it away: curl -fsSL https://raw.githubusercontent.com/iammrduncan/fxbot/v${version}/plugins/computer/host/setup.sh | sudo bash -s -- --remove`);
  unpath();
  if (wsl) unwindows();
  rmSync(home, { recursive: true, force: true });
  console.log(`fxbot is uninstalled.${kept ? ` Its backup is in ${kept}: restore it into a new install with fxbot restore ${kept}` : ""}`);
  // Lima keeps Debian's image and the raw copy it converts for the VM: 322 MB and 1.2 GB on disk, with Lima 2.3.0.
  if (mac && madeVm) console.log("Lima keeps its downloads in ~/Library/Caches/lima, about 1.5 GB. Remove that folder if you don't use Lima for anything else.");
}

// The line install.sh added to the shell's file, and its link in ~/.local/bin.
function unpath() {
  const link = join(homedir(), ".local", "bin", "fxbot");
  quiet(() => readlinkSync(link) === at("bin", "fxbot") && rmSync(link));
  for (const name of [join(process.env.ZDOTDIR || homedir(), ".zshrc"), ".bashrc", ".bash_profile", ".profile", join(".config", "fish", "conf.d", "fxbot.fish")]) {
    const path = resolve(homedir(), name);
    if (!existsSync(path)) continue;
    if (name.endsWith("fxbot.fish")) {
      rmSync(path, { force: true });
      continue;
    }
    const text = readFileSync(path, "utf8");
    const kept = text.replace(/\n?# fxbot's command\n[^\n]*\n?/g, "\n");
    if (kept !== text) writeFileSync(path, kept);
  }
}
// Under WSL: remove the shortcut and settings owned by this install's opt-in.
function unwindows() {
  const optedIn = at("wsl-autostart");
  if (!existsSync(optedIn)) return;
  const [marker, ownership] = readFileSync(optedIn, "utf8").split(/\r?\n/, 2);
  if (!marker) return;
  const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  const unlink = [
    "$path = Join-Path ([Environment]::GetFolderPath('Startup')) " + literal(service + ".lnk"),
    "if (Test-Path -LiteralPath $path) {",
    "  $link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)",
    "  if ($link.Description -ceq " + literal(marker) + ") { [IO.File]::Delete($path) }",
    "}",
  ].join("\n");
  quiet(() => run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", unlink]));
  const windows = (variable: string) => {
    try {
      const value = execFileSync("cmd.exe", ["/c", `echo %${variable}%`], { encoding: "utf8", cwd: existsSync("/mnt/c") ? "/mnt/c" : undefined, stdio: ["ignore", "pipe", "ignore"] }).trim();
      return execFileSync("wslpath", ["-u", value], { encoding: "utf8" }).trim();
    } catch {
      return null;
    }
  };
  const profile = windows("USERPROFILE");
  const config = profile ? join(profile, ".wslconfig") : null;
  if (config && existsSync(config)) {
    const text = readFileSync(config, "utf8");
    if (ownership === "created-config") {
      const general = "\n[general]\n" + marker + "\ninstanceIdleTimeout=-1\n";
      const complete = general + "\n[wsl2]\n" + marker + "\nvmIdleTimeout=-1\n";
      if (text === general || text === complete) {
        rmSync(config);
        return;
      }
    }
    const keys = ["instanceIdleTimeout=-1", "vmIdleTimeout=-1"];
    const kept = text.split(/(?<=\n)/).filter((line, index, lines) =>
      line.trimEnd() !== marker && !(lines[index - 1]?.trimEnd() === marker && keys.includes(line.trimEnd())),
    ).join("");
    if (kept !== text) writeFileSync(config, kept);
  }
}

await main().catch((error: Error) => die(error.message));
