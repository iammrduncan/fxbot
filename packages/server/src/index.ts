import { createFxbot, releasesUrlFor, type PluginRef, type PluginSocket, type ItemKind, type LocalEmbedder, type Settings, type UpdateStatus } from "@fxbot/sdk";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { delimiter, extname, join, normalize } from "node:path";
import { PassThrough, Readable, type Duplex } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ReadableStream } from "node:stream/web";
import { constants, createGzip, gzipSync } from "node:zlib";
import { WebSocketServer, type WebSocket } from "ws";
import { canUpdate, lastUpdate, localEmbedder, machine, repository, requestEmbedder, requestUpdate, version, waiting } from "./control.ts";

// Loopback by default. Other devices reach it through `tailscale serve`; the page never holds a secret. In its container
// it listens on FXBOT_HOST, 0.0.0.0, and compose publishes the port on the machine's loopback only. FXBOT_PORT lets a
// check run beside a running server.
const port = Number(process.env.FXBOT_PORT ?? 8787);
const host = process.env.FXBOT_HOST || "127.0.0.1";
const { FXBOT_DATABASE_URL: databaseUrl, FXBOT_SECRET_KEY_FILE: keyFile } = process.env;
if (!databaseUrl) throw new Error("FXBOT_DATABASE_URL is required: fxbot keeps its records in Postgres (see the README)");
if (!keyFile) throw new Error("FXBOT_SECRET_KEY_FILE is required: a file outside the repo with 32 random bytes in base64 (see the README)");

// A plugin's promise that fails with nothing waiting for it is logged, and ends nothing: Node's default would end fxbot,
// every bot and chat with it, for one plugin's slip. It's set before plugins load, so a plugin that slips while it
// starts can't stop fxbot at every start.
process.on("unhandledRejection", (reason) => console.error("Unhandled rejection, kept running:", reason));

const fxbot = await createFxbot({
  databaseUrl,
  secretKey: readFileSync(keyFile, "utf8"),
  vercelClientId: process.env.FXBOT_VERCEL_CLIENT_ID || undefined,
  hfClientId: process.env.FXBOT_HF_CLIENT_ID || undefined,
  dataDir: process.env.FXBOT_DATA,
  backupsDir: process.env.FXBOT_BACKUPS,
  version,
  // GitHub's newest release for the repository in package.json, unless turned off.
  releasesUrl: process.env.FXBOT_UPDATE_CHECK === "off" ? undefined : process.env.FXBOT_RELEASES_URL || releasesUrlFor(repository),
  // MCP sign-ins redirect to the browser's loopback, which reaches the published port.
  localUrl: `http://127.0.0.1:${port}`,
  clientMetadataUrl: process.env.FXBOT_CLIENT_METADATA_URL || undefined,
  registryUrl: process.env.FXBOT_MCP_REGISTRY || undefined,
  everythingUrl: process.env.FXBOT_MCP_EVERYTHING || undefined,
  listsUrl: process.env.FXBOT_LISTS_URL || undefined,
  embedUrl: process.env.FXBOT_EMBED_URL || undefined,
  // Plugin folders, for writing a plugin in a checkout, separated as PATH is.
  pluginDirs: process.env.FXBOT_PLUGIN_DIRS?.split(delimiter).filter(Boolean),
  // The machine's fxbot command, in an install that updates itself: the app's or the container release's.
  machine,
});

// The ui package's build, served beside the API.
const dist = join(import.meta.dirname, "..", "..", "ui", "dist");
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

// A file of the page's, or of a plugin's page code, gzipped for a browser that takes it, from a few kept copies named by
// what names their content. A phone on a slow link waited for megabytes of script that compress to a quarter.
const zipped = new Map<string, Buffer>();
const compressible = /^(text\/|application\/(json|manifest\+json)|image\/svg)/;
function acceptsGzip(req: IncomingMessage) {
  return String(req.headers["accept-encoding"] ?? "").split(",").some((one) => {
    const [encoding, ...parameters] = one.split(";");
    return encoding.trim().toLowerCase() === "gzip" && !parameters.some((parameter) => {
      const [name, value] = parameter.split("=");
      return name.trim().toLowerCase() === "q" && Number(value) === 0;
    });
  });
}
function sendFile(req: IncomingMessage, res: ServerResponse, type: string, data: Buffer, cache: string, key?: string) {
  const gzip = compressible.test(type) && data.length > 1024 && acceptsGzip(req);
  let body = data;
  if (gzip) {
    body = (key && zipped.get(key)) || gzipSync(data, { level: 6 });
    if (key) {
      zipped.delete(key);
      zipped.set(key, body);
      if (zipped.size > 64) zipped.delete(zipped.keys().next().value!);
    }
  }
  res.writeHead(200, { "content-type": type, "x-content-type-options": "nosniff", "cache-control": cache, vary: "accept-encoding", ...(gzip ? { "content-encoding": "gzip" } : {}) }).end(body);
}

const fail = (status: number, message: string): never => {
  throw Object.assign(new Error(message), { status });
};
const json = (res: ServerResponse, status: number, body: unknown) => sendJson(res.req, res, status, Buffer.from(JSON.stringify(body)));
// A JSON answer, the app's or a plugin's. Over 1 KB it's gzipped for a client that takes it, and a GET's carries an
// ETag, so one that hasn't changed costs a 304 and no body, unless the plugin set its own caching: a phone on a slow link
// waited seconds at every launch for the same lists, sent whole. `headers` are the plugin's.
function sendJson(req: IncomingMessage, res: ServerResponse, status: number, data: Buffer, headers: Record<string, string> = {}) {
  const out: Record<string, string> = { "content-type": "application/json", ...headers };
  delete out["content-length"];
  if (status === 200 && (req.method === "GET" || req.method === "HEAD") && !out.etag && !out["cache-control"]) {
    const tag = `W/"${createHash("sha1").update(data).digest("base64url")}"`;
    Object.assign(out, { etag: tag, "cache-control": "no-cache" });
    if (String(req.headers["if-none-match"] ?? "").split(",").some((one) => one.trim() === tag)) return void res.writeHead(304, { etag: tag, "cache-control": "no-cache" }).end();
  }
  const gzip = data.length > 1024 && acceptsGzip(req);
  if (data.length > 1024) out.vary = "accept-encoding";
  if (gzip) out["content-encoding"] = "gzip";
  res.writeHead(status, out).end(gzip ? gzipSync(data, { level: 6 }) : data);
}

// A library file goes out as data: an image under its checked type, every document as plain text, with no sniffing and
// a sandbox that runs nothing, even opened in its own tab. `no-cache` asks again each time, so a deleted item stops
// showing; the SHA-256 is the ETag, so an unchanged one costs a 304.
async function file(req: IncomingMessage, res: ServerResponse, url: URL, read: (ifNoneMatch?: string) => Promise<{ name: string; kind: string; type: string; sha256: string; data: Buffer | null }>) {
  const { name, kind, type, sha256, data } = await read(req.headers["if-none-match"]);
  // A PDF downloads as itself, never opened here: its viewer can't run in this page's sandbox, and its text is read apart.
  const isPdf = type === "application/pdf";
  const headers: Record<string, string> = {
    "content-type": kind === "image" || isPdf ? type : "text/plain; charset=utf-8",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    "cache-control": "private, no-cache",
    etag: `"${sha256}"`,
  };
  if (isPdf || url.searchParams.get("download") === "1") headers["content-disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
  if (!data) return res.writeHead(304, headers).end();
  res.writeHead(200, headers).end(data);
}

// A JSON object, unchecked past that: the SDK checks each field it reads.
async function body<T>(req: IncomingMessage, limit = 1 << 20): Promise<T> {
  const over = `body is over ${limit >> 20} MiB`;
  if (Number(req.headers["content-length"]) > limit) fail(413, over);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) fail(413, over);
    chunks.push(chunk);
  }
  let value: unknown;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {}
  if (value && typeof value === "object" && !Array.isArray(value)) return value as T;
  return fail(400, "body must be a JSON object");
}

// Where a browser lands after signing in, to an MCP server or to a provider. The message can carry the server's own
// words, so it is escaped, and the page runs nothing. A provider's sign-in that's done goes on to fxbot itself, as the
// tab may be the one the owner signed in from: first-run setup's model step, or Settings › Providers.
async function cameBack(res: ServerResponse, finish: () => Promise<{ status: string; error?: string }>, done = "Connected. You can close this tab.", home?: () => Promise<string>) {
  let message: string;
  try {
    const { status, error } = await finish();
    if (status === "done" && home) return void res.writeHead(303, { location: await home(), "cache-control": "no-store", "referrer-policy": "no-referrer" }).end();
    message = status === "done" ? done : `Sign-in failed: ${error}`;
  } catch (error) {
    message = `Sign-in failed: ${(error as Error).message}`;
  }
  const text = message.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  res
    .writeHead(message === done ? 200 : 400, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'", "cache-control": "no-store", "referrer-policy": "no-referrer" })
    .end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>fxbot</title><p style="font:16px system-ui;margin:2rem">${text}</p><p style="font:16px system-ui;margin:2rem"><a href="/">Back to fxbot</a></p>`);
}
const signedIn = (res: ServerResponse, query: URLSearchParams) => cameBack(res, () => fxbot.oauth.callback(query));

// A plugin's own route: the request as a web Request, and its Response streamed back. A closed connection aborts the
// request's signal and cancels the response's body.
async function pluginRoute(req: IncomingMessage, res: ServerResponse, url: URL, name: string) {
  const method = req.method ?? "GET";
  const limit = 12 << 20;
  if (Number(req.headers["content-length"]) > limit) fail(413, "body is over 12 MiB");
  const closed = new AbortController();
  res.once("close", () => closed.abort());
  const headers = Object.entries(req.headers).flatMap(([key, value]) => (value === undefined ? [] : [value].flat().map((one) => [key, one] as [string, string])));
  const chunks = req.iterator({ destroyOnReturn: false });
  let size = 0;
  const input = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await chunks.next();
      if (done) return controller.close();
      size += value.length;
      if (size > limit) {
        return controller.error(Object.assign(new Error("body is over 12 MiB"), { status: 413 }));
      }
      controller.enqueue(value);
    },
    cancel() {
      req.destroy();
    },
  });
  const request = new Request(new URL(url.pathname + url.search, "http://localhost"), {
    method,
    headers,
    signal: closed.signal,
    ...(method === "GET" || method === "HEAD" ? {} : { body: input as unknown as BodyInit, duplex: "half" }),
  } as RequestInit);
  const response = await fxbot.plugins.handle(name, request, url.pathname.split("/").slice(4).join("/"));
  while (size <= limit) {
    const { done, value } = await chunks.next();
    if (done) break;
    size += value.length;
  }
  if (size > limit) fail(413, "body is over 12 MiB");
  // A plugin's JSON goes as the app's does, unless the plugin encoded it itself.
  if (/^application\/json\b/i.test(response.headers.get("content-type") ?? "") && !response.headers.has("content-encoding") && response.body && method !== "HEAD")
    return sendJson(req, res, response.status, Buffer.from(await response.arrayBuffer()), Object.fromEntries(response.headers));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body || method === "HEAD") return void res.end();
  return pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), res).catch(() => {});
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const [, , resource, id, action, extra, more] = url.pathname.split("/");
  const method = req.method;
  const ok = { ok: true };
  if (resource === "health" && !id && method === "GET") return json(res, 200, { ok: true, version });
  if (resource === "update" && !id) {
    if (method === "GET") return json(res, 200, await updateStatus());
    // To the newest release the check found, never one the page names.
    if (method === "POST") return json(res, 202, await startUpdate());
    return fail(404, "not found");
  }
  if (resource === "plugin-requests" && !action) {
    if (!id && method === "GET") return json(res, 200, fxbot.plugins.requests());
    if (id && method === "DELETE") return json(res, 200, (fxbot.plugins.dismiss(id), ok));
    if (id && method === "POST") return json(res, 201, await fxbot.plugins.approve(id, (await body<{ hash: string }>(req)).hash));
  }
  // fxbot's own calls on plugins: the list, search, preview, the page's list, and each plugin by its id. Anything else
  // under a package's name is the package's: its page files and its own routes.
  if (resource === "plugins") {
    if (!id && method === "GET") return json(res, 200, await fxbot.plugins.list());
    if (!id && method === "POST") {
      const { ref, hash } = await body<{ ref: PluginRef; hash: string }>(req);
      return json(res, 201, await fxbot.plugins.add(ref, hash));
    }
    if (id === "pages" && !action && method === "GET") return json(res, 200, await fxbot.plugins.pages());
    if (id === "preview" && !action && method === "POST") return json(res, 200, await fxbot.plugins.preview((await body<{ ref: PluginRef }>(req)).ref));
    if (id === "search" && !action && method === "GET")
      return json(res, 200, await fxbot.plugins.search(url.searchParams.get("q") ?? "", { kind: url.searchParams.get("kind") ?? undefined, everything: url.searchParams.get("everything") === "1" }));
    if (/^[0-9a-f]{12}$/.test(id) && extra === undefined) {
      if (action === "update" && method === "POST") return json(res, 200, await fxbot.plugins.update(id, (await body<{ hash?: unknown }>(req)).hash));
      if (!action && method === "PATCH") return json(res, 200, await fxbot.plugins.change(id, await body(req)));
      if (!action && method === "DELETE") return json(res, 200, (await fxbot.plugins.remove(id), ok));
      if (action === "secrets" && method === "PUT") return json(res, 200, await fxbot.plugins.setSecrets(id, await body(req)));
      if (action === "skills" && method === "GET") return json(res, 200, { text: fxbot.plugins.readSkill(id, url.searchParams.get("file") ?? undefined) });
      if (action === "log" && method === "GET") return json(res, 200, { lines: fxbot.plugins.log(id) });
      if (action === "contents" && method === "GET") return json(res, 200, await fxbot.plugins.contents(id));
      if (action === "settings" && method === "PUT") return json(res, 200, await fxbot.plugins.configure(id, await body(req)));
      // The checked origin is where the sign-in comes back to.
      if (action === "sign-in" && method === "POST") return json(res, 201, await fxbot.oauth.start(id, req.headers.origin));
      return fail(404, "not found");
    }
    // A package's page code and CSS. Its URL names its commit, or its file's time for a local one (`v`), so the browser
    // keeps it: a local plugin's code was fetched whole at every load.
    if (id && action === "files" && method === "GET") {
      const path = url.pathname.split("/").slice(5).join("/");
      const { type, data, pinned } = await fxbot.plugins.file(id, path);
      const version = url.searchParams.get("v");
      return void sendFile(req, res, type, data, pinned || version ? "public, max-age=31536000, immutable" : "no-cache", version ? `${id}/${path}?${version}` : undefined);
    }
    if (id) return pluginRoute(req, res, url, id);
    return fail(405, "method not allowed");
  }
  if (resource === "oauth") {
    if (id === "callback" && !action && method === "GET") return signedIn(res, url.searchParams);
    if (id === "attempts" && action && !extra && method === "GET") return json(res, 200, fxbot.oauth.get(action));
    if (id === "attempts" && action && extra === "paste" && method === "POST") return json(res, 200, await fxbot.oauth.paste(action, (await body<{ address: string }>(req)).address));
    return fail(404, "not found");
  }
  if (resource === "profiles" && action === "plugins" && extra && method === "PUT")
    return json(res, 200, await fxbot.plugins.forBot(id, extra, (await body<{ enabled: boolean }>(req)).enabled));
  if (resource === "settings" && !id) {
    if (method === "GET") return json(res, 200, await fxbot.settings.get());
    if (method === "PATCH") {
      // `local` asks the machine to run its local embedder on the CPU or a GPU, or not at all (control.ts).
      const { local, ...fields } = await body<Partial<Settings> & { local?: LocalEmbedder }>(req);
      if (local !== undefined) {
        if (!canUpdate) fail(400, "Only an install that updates itself switches its local embedder.");
        if (!["cpu", "gpu", "off"].includes(local)) fail(400, "local must be cpu, gpu, or off");
      }
      const settings = await fxbot.settings.update(fields);
      if (local !== undefined) requestEmbedder(local);
      return json(res, 200, settings);
    }
    return fail(405, "method not allowed");
  }
  if (resource === "settings" && id === "embedding" && !action && method === "GET") {
    const run = canUpdate ? localEmbedder() : null;
    // The machine turned its embedder off, as with `fxbot embedder off`, while Settings still asks for it.
    const none = run?.embedder === "off" && !run.switching && (await fxbot.settings.get()).embedder === "local";
    const status = await fxbot.settings.embedding();
    return json(res, 200, {
      ...status,
      ...(none ? { error: "The machine runs no local embedder. Pick Local again to start it, or Off." } : {}),
      canSwitch: canUpdate,
      local: run?.embedder ?? null,
      switching: run?.switching ?? null,
    });
  }
  if (resource === "providers" && extra === undefined) {
    if (!id && method === "GET") return json(res, 200, await fxbot.providers.list());
    if (id === "catalog" && !action && method === "GET") return json(res, 200, await fxbot.providers.catalog());
    if (id === "local" && !action && method === "GET") return json(res, 200, await fxbot.providers.local());
    if (!id && method === "POST") return json(res, 201, await fxbot.providers.add(await body(req)));
    if (id && !action && method === "PATCH") return json(res, 200, await fxbot.providers.update(id, await body(req)));
    if (id && !action && method === "DELETE") return json(res, 200, (await fxbot.providers.remove(id), ok));
    if (id && action === "models" && method === "GET") return json(res, 200, await fxbot.providers.models(id));
    if (id && action === "teams" && method === "GET") return json(res, 200, await fxbot.providers.teams(id));
    return fail(404, "not found");
  }
  if (resource === "sign-ins" && !extra) {
    // The checked origin is where a sign-in that redirects comes back to.
    if (!id && !action && method === "POST") return json(res, 201, await fxbot.signIns.start(await body(req), req.headers.origin));
    if (id && !action && method === "GET") return json(res, 200, fxbot.signIns.get(id));
    if (id && !action && method === "DELETE") return json(res, 200, (fxbot.signIns.cancel(id), ok));
    if (id && action === "callback" && method === "GET")
      return cameBack(res, () => fxbot.signIns.callback(id, url.searchParams), undefined, async () => ((await fxbot.settings.get()).onboarded ? "/settings/providers" : "/"));
    if (id && action === "code" && method === "POST") return json(res, 200, await fxbot.signIns.code(id, (await body<{ code?: unknown }>(req)).code));
    return fail(404, "not found");
  }
  if (resource === "library" && extra === undefined) {
    const query = url.searchParams;
    const optional = (key: string) => query.get(key) ?? undefined;
    if (!id && method === "GET")
      return json(res, 200, await fxbot.library.list({ q: optional("q"), profileId: optional("profile"), kind: optional("kind") as ItemKind | undefined, before: optional("before"), limit: query.has("limit") ? Number(query.get("limit")) : undefined }));
    if (id && !action && method === "GET") return json(res, 200, await fxbot.library.get(id));
    if (id && !action && method === "DELETE") return json(res, 200, (await fxbot.library.remove(id), ok));
    if (id && action === "file" && method === "GET") return file(req, res, url, (etag) => fxbot.library.file(id, etag));
    // A document's text, as a bot reads it, for the library's preview of a PDF.
    if (id && action === "text" && method === "GET") return res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "private, no-cache" }).end(await fxbot.library.text(id));
    return action && action !== "file" && action !== "text" ? fail(404, "not found") : fail(405, "method not allowed");
  }
  // An image's URL from before the library, kept in older chats.
  if (resource === "profiles" && action === "uploads" && method === "GET") return file(req, res, url, (etag) => fxbot.library.upload(id, extra ?? "", etag));
  // The team's memories, which every bot reads. A bot's own are under its profile.
  if (resource === "memories" && action === undefined) {
    if (!id && method === "GET") return json(res, 200, await fxbot.memories.list({ query: url.searchParams.get("query") ?? undefined, limit: Number(url.searchParams.get("limit")) || undefined }));
    if (!id && method === "POST") return json(res, 201, await fxbot.memories.add((await body<{ text?: unknown }>(req)).text));
    if (id && method === "PATCH") return json(res, 200, await fxbot.memories.update(id, (await body<{ text?: unknown }>(req)).text));
    if (id && method === "DELETE") return json(res, 200, (await fxbot.memories.remove(id), ok));
    return fail(405, "method not allowed");
  }
  // One of a bot's memories, made the team's.
  if (resource === "profiles" && action === "memories" && extra && more === "share") {
    if (method === "POST") return json(res, 200, await fxbot.profiles.memories.share(id, extra));
    return fail(405, "method not allowed");
  }
  if (resource === "profiles" && action === "memories" && extra && more === undefined) {
    if (method === "PATCH") return json(res, 200, await fxbot.profiles.memories.update(id, extra, (await body<{ text?: unknown }>(req)).text));
    if (method === "DELETE") return json(res, 200, (await fxbot.profiles.memories.remove(id, extra), ok));
    return fail(405, "method not allowed");
  }
  // A bot's past sessions (docs/_completed/phases/past-sessions.md): the list, one, its stream, a message, and Stop.
  if (resource === "profiles" && id && action === "sessions") {
    const query = url.searchParams;
    if (!extra && method === "GET") return json(res, 200, await fxbot.profiles.sessions(id, { before: query.get("before") ?? undefined, limit: Number(query.get("limit")) || undefined }));
    if (extra && !more && method === "GET") return json(res, 200, await fxbot.profiles.session(id, extra));
    if (extra && more === "messages" && method === "POST") return json(res, 200, await fxbot.send(id, await body(req, 12 << 20), { session: extra }));
    if (extra && more === "stop" && method === "POST") return json(res, 200, (await fxbot.profiles.stop(id, extra), ok));
    if (extra && more === "stream" && method === "GET") {
      const end = await fxbot.sessionEnd(id, extra);
      return ndjson(req, res, end, await fxbot.sessionStream(id, extra, Number(query.get("cursor") ?? 0)));
    }
    return fail(404, "not found");
  }
  // A bot's file on its way between fxbots: sent here to preview and import, or an export's to download once.
  if (resource === "moves" && action !== undefined && extra !== undefined) return fail(404, "not found");
  if (resource === "moves" && !id && method === "PUT") return json(res, 201, await fxbot.moves.upload(req.iterator({ destroyOnReturn: false })));
  if (resource === "moves" && id && !action && method === "GET") {
    const { path, size, name } = await fxbot.moves.download(id);
    res.writeHead(200, { "content-type": "application/octet-stream", "content-length": String(size), "cache-control": "no-store", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` });
    return pipeline(createReadStream(path), res).then(() => fxbot.moves.remove(id), () => {});
  }
  if (resource === "moves" && id && !action && method === "DELETE") return json(res, 200, (await fxbot.moves.remove(id), ok));
  if (resource === "moves" && id && action === "preview" && method === "POST") return json(res, 200, await fxbot.moves.preview(id, (await body<{ passphrase?: unknown }>(req)).passphrase));
  if (resource === "moves" && id && action === "import" && method === "POST") {
    const { passphrase, leaveOut } = await body<{ passphrase?: unknown; leaveOut?: unknown }>(req);
    return progressed(res, (progress) => fxbot.moves.import(id, passphrase, { leaveOut }, progress));
  }
  if (resource === "moves") return fail(404, "not found");
  if (resource !== "profiles" || extra !== undefined) return fail(404, "not found");

  if (!id) {
    // Without each bot's handoff, which only its own chat reads: a list read at every launch and after every reply carried
    // each bot's whole summary.
    if (method === "GET") return json(res, 200, (await fxbot.profiles.list()).map(({ handoff: _, ...bot }) => bot));
    if (method === "POST") return json(res, 201, await fxbot.profiles.create(await body(req)));
    return fail(405, "method not allowed");
  }
  // The owner's order for bots, which a drag in the sidebar sets.
  if (id === "order" && !action) {
    if (method === "PUT") return json(res, 200, await fxbot.profiles.order((await body<{ ids?: unknown }>(req)).ids));
    return fail(405, "method not allowed");
  }
  const profile = await fxbot.profiles.get(id);

  if (!action) {
    if (method === "GET") return json(res, 200, profile);
    if (method === "PATCH") return json(res, 200, await fxbot.profiles.update(id, await body(req)));
    if (method === "DELETE") return json(res, 200, (await fxbot.profiles.remove(id), ok));
  } else if (action === "memories") {
    if (method === "GET") return json(res, 200, await fxbot.profiles.memories.list(id, { query: url.searchParams.get("query") ?? undefined, limit: Number(url.searchParams.get("limit")) || undefined }));
    if (method === "POST") return json(res, 201, await fxbot.profiles.memories.add(id, (await body<{ text?: unknown }>(req)).text));
  } else if (action === "messages" && method === "POST") {
    // libfx takes at most 6 MiB of images in a message, so with base64 a message stays under 12 MiB.
    return json(res, 200, await fxbot.send(id, await body(req, 12 << 20)));
  } else if (action === "stop" && method === "POST") {
    return json(res, 200, (await fxbot.profiles.stop(id), ok));
  } else if (action === "export" && method === "GET") {
    return json(res, 200, await fxbot.profiles.exportCounts(id));
  } else if (action === "export" && method === "POST") {
    const { passphrase } = await body<{ passphrase?: unknown }>(req);
    return progressed(res, (progress) => fxbot.profiles.export(id, passphrase, progress));
  } else if (action === "back" && method === "POST") {
    return json(res, 200, await fxbot.profiles.back(id));
  } else if (action === "earlier" && method === "GET") {
    return json(res, 200, await fxbot.profiles.earlier(id));
  } else if (action === "skills" && method === "GET") {
    return json(res, 200, await fxbot.profiles.skills(id));
  } else if (action === "stream" && method === "GET") {
    const end = await fxbot.streamEnd(id);
    return ndjson(req, res, end, await fxbot.stream(id, Number(url.searchParams.get("cursor") ?? 0), url.searchParams.get("session") ?? undefined));
  }
  return fail(action ? 404 : 405, action ? "not found" : "method not allowed");
}

// A long step's progress as NDJSON, a line for each step, then `{ "result" }`, or `{ "error", "status" }` once the
// headers have gone. A blank line every 15 seconds keeps a quiet step's connection open.
async function progressed(res: ServerResponse, run: (progress: (step: object) => void) => Promise<unknown>) {
  res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" }).flushHeaders();
  const line = (value: object) => res.writable && res.write(`${JSON.stringify(value)}\n`);
  const timer = setInterval(() => res.writable && res.write("\n"), 15_000);
  try {
    line({ result: await run(line) });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    if (status >= 500) console.error("A move failed:", error);
    line({ error: (error as Error).message, status });
  } finally {
    clearInterval(timer);
    res.end();
  }
}

// A chat's lines as NDJSON. A long chat's replay is mostly repeated JSON, which gzip makes many times smaller for a phone.
// Each write is flushed, so a new line still arrives at once.
function ndjson(req: IncomingMessage, res: ServerResponse, end: number, stream: globalThis.ReadableStream<Uint8Array>) {
  const lines = Readable.fromWeb(stream as ReadableStream<Uint8Array>);
  const gzip = acceptsGzip(req);
  res.writeHead(200, {
    "content-type": "application/x-ndjson",
    "cache-control": "no-store",
    "x-fxbot-end": String(end),
    ...(gzip ? { "content-encoding": "gzip", vary: "accept-encoding" } : {}),
  }).flushHeaders();
  // Replays from the cursor up to x-fxbot-end, then stays open for new lines. A closed response cancels the stream.
  // Every 25 seconds a blank line, which clients skip, crosses it too. A device that went away without closing its
  // connection, as a phone that sleeps or loses its network can, is found when a write to it fails, so its reader
  // goes, where a quiet chat kept it until fxbot restarted. And a proxy that cuts a quiet connection keeps this one.
  const beat = new PassThrough();
  const timer = setInterval(() => beat.writable && beat.write("\n"), 25_000);
  return (gzip ? pipeline(lines, beat, createGzip({ flush: constants.Z_SYNC_FLUSH }), res) : pipeline(lines, beat, res)).catch(() => {}).finally(() => clearInterval(timer));
}

// The built page. Paths that are not files get index.html, so the app's routes load.
function page(req: IncomingMessage, res: ServerResponse, pathname: string) {
  let file = normalize(join(dist, pathname));
  if (!file.startsWith(dist) || !statSync(file, { throwIfNoEntry: false })?.isFile()) file = join(dist, "index.html");
  try {
    const data = readFileSync(file);
    const { mtimeMs } = statSync(file);
    // A build's assets are named by their content, so the browser keeps them; the rest it asks about each time.
    const kept = pathname.startsWith("/assets/") && file !== join(dist, "index.html");
    sendFile(req, res, types[extname(file)] ?? "application/octet-stream", data, kept ? "public, max-age=31536000, immutable" : "no-cache", `${file}:${mtimeMs}:${data.length}`);
  } catch {
    json(res, 404, { error: "no build in packages/ui/dist/; run npm run build" });
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    res.setHeader("x-fxbot-version", version);
    // A browser names the page's origin on every write. A write from another site's page is refused, so a site open in
    // the same browser cannot change fxbot. Tools without a browser send no origin.
    const origin = req.headers.origin;
    if (req.method !== "GET" && req.method !== "HEAD" && origin !== undefined && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host))
      return json(res, 403, { error: "This request came from another site." });
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) await api(req, res, url);
    // A loopback redirect from an MCP sign-in, when the browser runs on this machine.
    else if (url.pathname === "/callback" && req.method === "GET") await signedIn(res, url.searchParams);
    // Only reads get the page, so a write elsewhere, such as the sessions queue's delivery over HTTP if it ever fell back
    // to one, is refused instead of answered and taken as done.
    else if (req.method === "GET" || req.method === "HEAD") page(req, res, url.pathname);
    else json(res, 405, { error: "method not allowed" });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    // A request whose connection closed before fxbot had read it, as when a page reloads or its network drops, is no
    // fault of fxbot's, and nobody is left to answer.
    if (req.destroyed && (error as { code?: string }).code === "ECONNRESET") return;
    if (status === 500) console.error(error);
    // An oversized body is not drained. End the error response and close the connection instead of waiting for its EOF.
    if (status === 413) res.shouldKeepAlive = false;
    if (!res.headersSent) json(res, status, { error: error instanceof Error ? error.message : String(error) });
    else res.destroy();
  }
});

// A plugin's own WebSocket, at `/api/plugins/<name>/<path>`. A browser opens one with a GET, which the write check above
// doesn't cover, so the upgrade checks the page's origin itself: a page on another site can't open one.
const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 << 20 });
server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
  const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
  let url: URL;
  try {
    url = new URL(req.url ?? "/", "http://localhost");
  } catch {
    return refuse("400 Bad Request");
  }
  const [, root, resource, name, ...rest] = url.pathname.split("/");
  if (root !== "api" || resource !== "plugins" || !name) return refuse("404 Not Found");
  const origin = req.headers.origin;
  if (origin !== undefined && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) return refuse("403 Forbidden");
  let open: ReturnType<typeof fxbot.plugins.socket>;
  try {
    open = fxbot.plugins.socket(name, rest.join("/"));
  } catch {
    return refuse("404 Not Found");
  }
  const headers = Object.entries(req.headers).flatMap(([key, value]) => (value === undefined ? [] : [value].flat().map((one) => [key, one] as [string, string])));
  const request = new Request(new URL(url.pathname + url.search, "http://localhost"), { headers });
  sockets.handleUpgrade(req, socket, head, (ws) => open(adapt(ws), request));
});
// `ws`'s socket, as a plugin gets it.
function adapt(ws: WebSocket): PluginSocket {
  const socket: PluginSocket = {
    send: (data) => void (ws.readyState === ws.OPEN && ws.send(data)),
    // `ws` throws on a code a close can't carry, or a reason over 123 bytes, in whatever called it, and a throw in an
    // event listener would end fxbot. That socket closes as an error instead.
    close: (code, reason) => {
      try {
        ws.close(code, reason);
      } catch {
        ws.close(1011);
      }
    },
    onmessage: null,
    onclose: null,
    get bufferedAmount() {
      return ws.bufferedAmount;
    },
  };
  // A ping every 30 seconds, which browsers answer by themselves. A device that went away without closing the socket, as
  // a phone that sleeps or loses its network can, misses one, and its socket ends, so its plugin lets go of it: a herdr
  // terminal held herdr's client, and one of its eight places, until fxbot restarted.
  let answered = true;
  const beat = setInterval(() => {
    if (!answered) return void ws.terminate();
    answered = false;
    ws.ping();
  }, 30_000);
  ws.on("pong", () => (answered = true));
  ws.on("message", (data, binary) => socket.onmessage?.(binary ? (data as Buffer) : data.toString()));
  ws.on("close", () => (clearInterval(beat), socket.onclose?.()));
  ws.on("error", () => ws.terminate());
  return socket;
}

server.listen(port, host, () => console.log(`fxbot server on http://${host}:${port}`));

// Stop taking requests, then let libfx finish the turns this process started, for 30 seconds at most. libfx stores each
// step of a turn, so one still running then goes on where it stopped when fxbot starts again. Until this process exits,
// its queue worker takes sessions' messages it can no longer run, so it must not linger.
const drain = 30_000;
async function shutdown() {
  server.close();
  server.closeAllConnections();
  for (const ws of sockets.clients) ws.terminate();
  setTimeout(() => {
    console.log(`Stopped after ${drain / 1000} seconds with turns still running. They go on when fxbot starts again.`);
    process.exit(0);
  }, drain);
  await fxbot.close();
  process.exit(0);
}

// Settings updates an install that updates itself, by asking the machine (control.ts). An update that reached the running
// version is over, and one that failed shows only while its release is still the newest.
async function updateStatus(): Promise<UpdateStatus> {
  const release = fxbot.release();
  const wontRun = release.latest ? await fxbot.plugins.wontRun(release.latest.version) : [];
  const asked = canUpdate ? waiting() : null;
  if (asked) return { ...release, canUpdate, wontRun, updating: { to: asked, steps: ["Asking the machine to update"] } };
  const run = canUpdate ? lastUpdate() : null;
  const shown = run && (run.state === "working" || (run.state !== "done" && run.to === release.latest?.version));
  return { ...release, canUpdate, wontRun, updating: shown ? { to: run.to, steps: run.steps, ...(run.error ? { error: run.error } : {}) } : null };
}
function startUpdate() {
  const { latest } = fxbot.release();
  if (!canUpdate) fail(400, "Settings updates an install. Update a checkout with git.");
  if (!latest) fail(400, `fxbot ${version} is the newest release.`);
  if (waiting() || lastUpdate()?.state === "working") fail(409, "An update is running.");
  requestUpdate(latest!.version);
  return updateStatus();
}
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
