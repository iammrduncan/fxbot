// A bot's model is sent only the tools that bot has. libfx gives every session of an agent, one per provider, the same
// tools, and its sessions take none of their own (libfx 0.0.18), so each model request is cut to its bot's on its way
// out, by the session it names. A tool left out still refuses a bot it's off for, should the model call it anyway.

type Fetch = typeof fetch;

// What a session's model is sent of its agent's tools: none named in `hidden`, and each in `changed` with its own
// description, without the input fields it drops, and with the ones it adds.
export type ToolView = {
  hidden: ReadonlySet<string>;
  changed: ReadonlyMap<string, { description: string; drop: readonly string[]; add?: Readonly<Record<string, unknown>> }>;
};

// libfx hands a custom provider's key only to the request it signs, so the session rides in it, as `<key> session=<id>`,
// or `session=<id>` for a server that takes no key, and comes out before the request leaves. The id is empty outside a
// session.
export const tagged = (key: string | undefined, sessionId: string | undefined) => `${key ? `${key} ` : ""}session=${sessionId ?? ""}`;
export function untag(authorization: string | null) {
  const match = /^Bearer (?:(\S+) )?session=(\S*)$/.exec(authorization ?? "");
  return match ? { key: match[1] ?? "", session: match[2] } : undefined;
}

// The session a model request is for, where libfx 0.0.18 puts it (checked by hand): AI Gateway's `x-session-id`, Codex's
// `session-id`, Grok's `x-grok-conv-id`, or a custom provider's key.
export const sessionOf = (headers: Headers) =>
  headers.get("x-session-id") || headers.get("session-id") || headers.get("x-grok-conv-id") || untag(headers.get("authorization"))?.session || undefined;

type Schema = { properties?: Record<string, unknown>; required?: unknown[] };
type Tool = { name?: unknown; parameters?: Schema; inputSchema?: Schema; function?: Tool };

// An input schema without the fields `drop` names, in its properties or its required list, which goes when it's empty,
// and with the fields `add` gives.
function without({ properties, required, ...rest }: Schema, drop: readonly string[], add: Readonly<Record<string, unknown>> = {}): Schema {
  const left = Array.isArray(required) ? required.filter((key) => !drop.includes(key as string)) : [];
  const kept = Object.entries(properties!).filter(([key]) => !drop.includes(key));
  return { ...rest, properties: { ...Object.fromEntries(kept), ...add }, ...(left.length ? { required: left } : {}) };
}

// A request's body with a view's tools, in each shape libfx sends them: Chat Completions' under `function`, the
// Responses API's and AI Gateway's on the tool itself, with the input schema as `parameters` or `inputSchema`. Undefined
// when it changes nothing.
export function reshape(body: string, view: ToolView): string | undefined {
  let request: Record<string, unknown>;
  try {
    request = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (!request || !Array.isArray(request.tools)) return undefined;
  const sent = request.tools as Tool[];
  const tools = sent.flatMap((tool): Tool[] => {
    const own = tool?.function ?? tool;
    const name = typeof own?.name === "string" ? own.name : "";
    if (view.hidden.has(name)) return [];
    const change = view.changed.get(name);
    if (!change) return [tool];
    const field = "inputSchema" in own ? "inputSchema" : "parameters";
    const schema = own[field];
    const next = { ...own, description: change.description, ...(schema?.properties ? { [field]: without(schema, change.drop, change.add) } : {}) };
    return [tool.function ? { ...tool, function: next } : next];
  });
  if (tools.length === sent.length && tools.every((tool, i) => tool === sent[i])) return undefined;
  // A request may not name tools it doesn't send.
  if (tools.length) request.tools = tools;
  else for (const key of ["tools", "tool_choice", "toolChoice", "parallel_tool_calls"]) delete request[key];
  return JSON.stringify(request);
}

// A request's body as text: libfx sends it as text, or as bytes from its native engine. Undefined for any other kind.
const decoder = new TextDecoder();
const textOf = (body: unknown) =>
  typeof body === "string" ? body : body instanceof Uint8Array ? decoder.decode(body) : body instanceof ArrayBuffer ? decoder.decode(body) : undefined;

// An agent's fetch, sending each model request with the tools `toolsFor` gives its session. A request for a session no
// bot has, or one that `toolsFor` can't answer, goes as it is, and a body is read only for a bot that has tools to cut.
export function forBots(fetch: Fetch, toolsFor: (sessionId: string) => Promise<ToolView | undefined>): Fetch {
  return async (input, init = {}) => {
    const session = init.body ? sessionOf(new Headers(init.headers)) : undefined;
    const view = session ? await toolsFor(session).catch(() => undefined) : undefined;
    const body = view && (view.hidden.size || view.changed.size) ? textOf(init.body) : undefined;
    const next = body === undefined ? undefined : reshape(body, view!);
    if (next === undefined) return fetch(input, init);
    const headers = new Headers(init.headers);
    headers.delete("content-length");
    return fetch(input, { ...init, headers, body: next });
  };
}
