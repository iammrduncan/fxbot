import type { ComputerExit, LocalEmbedder, MachineJob, PluginMachine } from "@fxbot/sdk";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

// The running version, and updates in an install that updates itself: the app (deploy/app/fxbot.ts) or the container
// release (deploy/fxbot). fxbot never runs the update itself, and in a container never holds the podman or docker
// socket: it writes a request into its control folder (FXBOT_CONTROL), and the machine's fxbot command carries it out
// and writes its steps to status.json. A checkout updates with git.

const root = resolve(import.meta.dirname, "..", "..", "..");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string; repository?: string | { url: string } };
export const version = manifest.version;
export const repository = typeof manifest.repository === "string" ? manifest.repository : (manifest.repository?.url ?? "");

const folder = process.env.FXBOT_CONTROL;
export const canUpdate = Boolean(folder);

// What the machine wrote about the last update: `back` means the new release didn't start and the old one runs again.
export type UpdateRun = { to: string; state: "working" | "done" | "failed" | "back"; steps: string[]; error?: string };

export function lastUpdate(): UpdateRun | null {
  try {
    return JSON.parse(readFileSync(join(folder!, "status.json"), "utf8")) as UpdateRun;
  } catch {
    return null;
  }
}

// The request the machine hasn't taken yet, if any.
export function waiting(): string | null {
  try {
    return (JSON.parse(readFileSync(join(folder!, "requests", "update.json"), "utf8")) as { to?: string }).to ?? null;
  } catch {
    return null;
  }
}

// Written under a dot name and renamed: systemd ignores names that start with a dot, so it sees only a whole request.
function request(name: string, body: unknown, mode = 0o644) {
  const requests = join(folder!, "requests");
  mkdirSync(requests, { recursive: true });
  writeFileSync(join(requests, `.${name}`), JSON.stringify(body), { mode });
  renameSync(join(requests, `.${name}`), join(requests, name));
}
export const requestUpdate = (to: string) => request("update.json", { to });

// The machine's local embedder for memory search: what it runs, from its embedder-status.json (the CPU until it says
// otherwise), and a switch it hasn't finished, or why one failed.
export function localEmbedder(): { embedder: LocalEmbedder; switching: { to: LocalEmbedder; error?: string } | null } {
  const asked = join(folder!, "requests", "embedder.json");
  let run: { embedder?: LocalEmbedder; state?: string; to?: LocalEmbedder; error?: string } = {};
  try {
    run = JSON.parse(readFileSync(join(folder!, "embedder-status.json"), "utf8"));
  } catch {}
  const embedder = run.embedder ?? "cpu";
  // The machine may take the request between the check and the read.
  try {
    if (existsSync(asked)) return { embedder, switching: { to: (JSON.parse(readFileSync(asked, "utf8")) as { to: LocalEmbedder }).to } };
  } catch {}
  if (run.state === "working" && run.to) return { embedder, switching: { to: run.to } };
  if (run.state === "failed" && run.to) return { embedder, switching: { to: run.to, ...(run.error ? { error: run.error } : {}) } };
  return { embedder, switching: null };
}
export const requestEmbedder = (to: LocalEmbedder) => request("embedder.json", { to });

// The computers' exit, for the machine's command, which takes each field only from its own characters: the WireGuard
// file in base64, in a request only fxbot's own user reads, as it holds the tunnel's key.
const fits = (value: string | undefined, pattern: RegExp, what: string) => {
  if (value !== undefined && !pattern.test(value)) throw new Error(`The computers' exit: ${what} isn't one the machine takes.`);
  return value;
};
function exitRequest(exit: ComputerExit) {
  const body: Record<string, string> = { way: exit.way };
  if (exit.way === "wireguard") body.config = Buffer.from(exit.config, "utf8").toString("base64");
  if (exit.way === "tailscale") {
    body.node = fits(exit.node, /^[A-Za-z0-9._:-]{1,253}$/, "the exit node")!;
    if (exit.loginServer) body.server = fits(exit.loginServer, /^https?:\/\/[A-Za-z0-9._:\/-]{1,200}$/, "the control server")!;
  }
  if ("dns" in exit && exit.dns) body.dns = fits(exit.dns, /^[0-9A-Fa-f.:,]{1,200}$/, "the DNS")!;
  if (!["wireguard", "tailscale", "isolated", "off", "show"].includes(exit.way)) throw new Error("The computers' exit: no such way.");
  request("computer-exit.json", body, 0o600);
}

// A job's state from its status file, or asked while its request waits.
function job(ask: string, file: string): MachineJob | null {
  if (existsSync(join(folder!, "requests", ask))) return { state: "asked" };
  try {
    const run = JSON.parse(readFileSync(join(folder!, file), "utf8")) as MachineJob;
    if (!["working", "done", "failed"].includes(run.state)) return null;
    return { state: run.state, ...(run.error ? { error: run.error } : {}), ...(Array.isArray(run.said) ? { said: run.said.map(String) } : {}), ...(run.at ? { at: String(run.at) } : {}) };
  } catch {
    return null;
  }
}

// A plugin's jobs for the machine, both the computer plugin's: `computer`, its engine, set up as root by the fxbot
// command, or the Mac's VM, made or started by the app's, and `computer-exit`, the computers' exit, which the command
// sets as root, or the app in the Mac's VM. Each writes how it went to its status file. None in a checkout.
export const machine: PluginMachine | undefined = folder
  ? {
      ask(name: "computer" | "computer-exit", exit?: ComputerExit) {
        if (name === "computer") return request("computer.json", { to: "on" });
        if (name === "computer-exit" && exit) return exitRequest(exit);
        throw new Error(`The machine has no job ${String(name)}.`);
      },
      status(name) {
        if (name === "computer") return job("computer.json", "computer-status.json");
        if (name === "computer-exit") return job("computer-exit.json", "computer-exit-status.json");
        return null;
      },
    }
  : undefined;
