import { execFile } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { connect } from "node:net";
import { dirname } from "node:path";
import type { PluginApi } from "@fxbot/sdk";

export type RequestArgs = { argv: string[]; input?: string };
export type Result = { command: string; execution_authority: "none"; demo: boolean; data: Record<string, unknown> };
const helpers = ["/usr/local/bin/spudguard-fxbot", "/usr/bin/spudguard-fxbot", "/opt/homebrew/bin/spudguard-fxbot"];
const outputLimit = 1024 * 1024;
const invalid = "Check SpudGuard's connection settings and mode.";
const offline = "SpudGuard didn't answer. Check the helper or the private door and its permissions.";
const refused = "SpudGuard refused the request. Check the input, mode and available data sources.";
const badReply = "SpudGuard returned an invalid or oversized reply.";
export const actions = ["blackbox-audit", "propose-window", "advisory-note"];

// Settings belong to the owner. A bot can't name a file, executable or host.
function connection({ door = "", command = helpers[0], console_url: url = "", console_token: token = "", demo = "false", mode = "read-only" }: PluginApi["settings"]) {
  if (!["read-only", "advisory"].includes(mode) || !["true", "false"].includes(demo)) throw new Error(invalid);
  const env: NodeJS.ProcessEnv = {};
  if (door) {
    if (door.length > 100 || !/^\/(?:[\w.-]+\/)+spudguard\.sock$/.test(door) || door.split("/").some((s) => s === "." || s === "..")) throw new Error(invalid);
    try {
      const folder = lstatSync(dirname(door));
      const socket = lstatSync(door);
      if (realpathSync(door) !== door || !folder.isDirectory() || (folder.mode & 0o7777) !== 0o700 || socket.uid !== folder.uid ||
          !socket.isSocket() || (socket.mode & 0o7777) !== 0o600 || socket.uid !== process.getuid?.()) throw new Error(offline);
    } catch {
      throw new Error(offline);
    }
  } else {
    if (!helpers.includes(command)) throw new Error(invalid);
    try {
      const file = lstatSync(command);
      if (!file.isFile() || realpathSync(command) !== command || (file.mode & 0o6022) || (file.uid !== 0 && file.uid !== process.getuid?.())) throw new Error(offline);
    } catch {
      throw new Error(offline);
    }
    // Direct calls don't inherit the service's environment, paths to local state or CLI switches.
    if (demo === "false" && (url || token)) {
      const port = url.match(/^http:\/\/(?:127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})$/)?.[1];
      if (!port || Number(port) > 65535 || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error(invalid);
      env.SPUDGUARD_CONSOLE_URL = url;
      env.SPUDGUARD_CONSOLE_TOKEN = token;
    }
  }
  return { mode, demo: demo === "true", command, door, env };
}

function viaDoor(path: string, frame: string, signal: AbortSignal) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    const socket = connect({ path, signal });
    const fail = (reason: string) => {
      reject(new Error(reason));
      socket.destroy();
    };
    socket.on("error", () => fail(offline));
    socket.on("connect", () => socket.end(frame + "\0"));
    socket.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > outputLimit + 1) return fail(badReply);
      chunks.push(chunk);
    });
    socket.on("end", () => {
      const raw = Buffer.concat(chunks);
      if (raw.length < 2 || raw.indexOf(0) !== raw.length - 1) return fail(badReply);
      resolve(raw.subarray(0, -1));
    });
    socket.on("close", () => reject(new Error(offline)));
  });
}

function direct(command: string, env: NodeJS.ProcessEnv, args: RequestArgs, signal: AbortSignal) {
  return new Promise<Buffer>((resolve, reject) => {
    const child = execFile(command, args.argv, { env, signal, maxBuffer: outputLimit, killSignal: "SIGKILL", encoding: "buffer" }, (error, out) => {
      // No stderr, invocation text, environment, or system paths in messages to the bot or page.
      if (error) reject(new Error(error.code === 1 ? refused : offline));
      else resolve(out);
    });
    child.stdin?.on("error", () => reject(new Error(offline)));
    child.stdin?.end(args.input ?? "");
  });
}

function parse(bytes: Buffer, command: string, demo: boolean, token?: string): Result {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const result = JSON.parse(text, (key, value) => {
      if ((key === "execution_authority" && value !== "none") || (key === "applied" && value !== false) ||
          /^(?:authorization|(?:console_|access_|bearer_)?token|password|secret|api_key)$/i.test(key)) throw new Error();
      if (token && (key.includes(token) || (typeof value === "string" && value.includes(token)))) throw new Error();
      if (typeof value === "string" && /\bBearer\s+[\w.-]+/i.test(value)) throw new Error();
      return value;
    });
    if (result?.demo !== demo || result.execution_authority !== "none") throw new Error();
    if (typeof result.error === "string") throw new Error(refused);
    if (result.command !== command || !result.data || typeof result.data !== "object" || Array.isArray(result.data)) throw new Error();
    return { command, demo, execution_authority: "none", data: result.data };
  } catch (error) {
    throw new Error(error instanceof Error && error.message === refused ? refused : badReply);
  }
}

// A configured door is mandatory. Losing a read-only door must never open a direct path.
export async function run(fx: PluginApi, args: RequestArgs, caller: AbortSignal): Promise<Result> {
  const { mode, demo, command, door, env } = connection(fx.settings);
  const [name] = args.argv;
  if (actions.includes(name) && mode !== "advisory") throw new Error("SpudGuard is read-only.");
  const frame = JSON.stringify({ ...args, demo });
  if (Buffer.byteLength(args.input ?? "") > 65536 || Buffer.byteLength(frame) > 131072) throw new Error("SpudGuard input is too long.");
  const signal = AbortSignal.any([caller, fx.signal, AbortSignal.timeout(15_000)]);
  if (signal.aborted) throw new Error(offline);
  let bytes: Buffer;
  try {
    const argv = [...(demo ? ["--demo"] : []), ...(mode === "read-only" ? ["--read-only"] : []), ...args.argv];
    bytes = await (door ? viaDoor(door, frame, signal) : direct(command, env, { ...args, argv }, signal));
  } catch (error) {
    if (signal.aborted) throw new Error("SpudGuard stopped or timed out. Check the receipt before repeating a request.");
    if (error instanceof Error && [badReply, refused].includes(error.message)) throw error;
    throw new Error(offline);
  }
  const result = parse(bytes, name, demo, env.SPUDGUARD_CONSOLE_TOKEN);
  if (name === "status") {
    const readOnly = mode === "read-only" || result.data.read_only !== false;
    result.data = { connection: door ? "Door" : "Direct", mode: readOnly ? "read-only" : "advisory", read_only: readOnly };
  }
  return result;
}
