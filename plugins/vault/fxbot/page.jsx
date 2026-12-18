// The vault in the app: a bot's forms in its chat, the Vault tab with the forms waiting and the items, and a switch for
// each item in each bot's settings. A secret value goes from here once, and never comes back. Built into page.js; see
// the README.
import { useEffect, useState, useSyncExternalStore } from "react";
import { api, ui, useBots } from "@fxbot/app";

async function call(path, method = "GET", body) {
  const res = await api(path, { method, ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(answer.error ?? `HTTP ${res.status}`);
  return answer;
}

// The open forms, shared by every place that shows them: read often while one is open or a bot works, and when the page
// comes back into view. Only the newest read schedules the next.
let asks = [];
let busy = false;
let timer = null;
let reads = 0;
const listeners = new Set();
async function read() {
  clearTimeout(timer);
  timer = null;
  const mine = ++reads;
  if (document.visibilityState === "visible") {
    const next = await api("asks", { signal: AbortSignal.timeout(10_000) }).then((res) => (res.ok ? res.json() : null), () => null);
    if (next && mine === reads) (asks = next), listeners.forEach((listen) => listen());
  }
  if (mine !== reads) return;
  timer = listeners.size ? setTimeout(read, busy || asks.length ? 3000 : 15000) : null;
}
const subscribe = (listen) => {
  listeners.add(listen);
  if (!timer) void read();
  return () => void listeners.delete(listen);
};
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && listeners.size && void read());
function useAsks() {
  const working = Boolean(useBots()?.some((bot) => bot.busy));
  useEffect(() => {
    const started = working && !busy;
    busy = working;
    if (started) void read();
  }, [working]);
  return useSyncExternalStore(subscribe, () => asks);
}

// Each kind's fields: its name, its label, whether it's secret, and whether it takes lines.
const kinds = {
  login: { label: "Login", fields: [["username", "Username"], ["password", "Password", true]] },
  card: { label: "Card", fields: [["name", "Name on card"], ["number", "Number", true], ["expiry", "Expiry (MM/YY)", true], ["cvc", "Security code", true]] },
  contact: { label: "Contact details", fields: [["name", "Name"], ["email", "Email"], ["phone", "Phone"], ["address", "Address", false, true]] },
  key: { label: "Key", fields: [["variable", "Variable, such as GITHUB_TOKEN"], ["value", "Key", true]] },
  code: { label: "One-time code", fields: [["code", "Code", true]] },
};
const hostOf = (site) => {
  try {
    return new URL(site).host;
  } catch {
    return site;
  }
};
const lines = (text) => text.split(/[\n,]/).map((line) => line.trim()).filter(Boolean);

// A box for a value: masked when it's secret, with a button to see what was typed.
function Field({ id, label, secret, multiline, value, onChange, placeholder }) {
  const [seen, setSeen] = useState(false);
  return (
    <label className="grid gap-1" htmlFor={id}>
      <span className="text-xs text-muted-foreground">{label}</span>
      {multiline ? (
        <ui.Textarea id={id} value={value} rows={3} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      ) : (
        <span className="flex items-center gap-2">
          <ui.Input id={id} className="flex-1" type={secret && !seen ? "password" : "text"} autoComplete="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
          {secret && (
            <ui.Button type="button" size="xs" variant="ghost" onClick={() => setSeen(!seen)}>
              {seen ? "Hide" : "Show"}
            </ui.Button>
          )}
        </span>
      )}
    </label>
  );
}

// A form a bot asked for, in its chat and under Waiting. What's typed goes to the vault's route once, and from there
// into the page or the vault: never to the bot's model, but contact details, which bots read.
function Form({ ask, name }) {
  const [values, setValues] = useState(() => (ask.variable ? { variable: ask.variable } : {}));
  const [site, setSite] = useState(ask.site);
  const [hosts, setHosts] = useState(ask.kind === "key" && ask.site ? hostOf(ask.site) : "");
  const [save, setSave] = useState(ask.kind !== "card");
  const [as, setAs] = useState(ask.name);
  const [use, setUse] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const send = (body) => {
    setError("");
    setSent(true);
    call(`asks/${ask.id}`, "POST", body).then(
      () => void read(),
      (e) => (setError(e.message), setSent(false)),
    );
  };
  const fill = () =>
    send(use ? { answer: "fill", use } : { answer: "fill", values, save, name: as, ...(ask.kind === "login" ? { sites: lines(site) } : ask.kind === "key" ? { sites: lines(hosts) } : {}) });
  const kind = kinds[ask.kind];
  const host = ask.site ? hostOf(ask.site) : "";
  const heading = {
    login: `${name} asks for a login${host ? ` for ${host}` : ""}`,
    card: `${name} asks for a card`,
    contact: `${name} asks for contact details`,
    key: `${name} asks for a key${ask.variable ? `, ${ask.variable}` : ""}`,
    code: `${name} asks for a one-time code${host ? ` for ${host}` : ""}`,
  }[ask.kind];
  const into = ask.fill ? (host || "the page it has open") : "";
  const where =
    ask.kind === "code"
      ? `This goes into ${into}, and isn't kept. ${name} doesn't see what you type.`
      : ask.kind === "contact"
        ? `${save || use ? "This goes into the vault" : "This stays in this chat for a day"}, and ${name} can read it.`
        : `${use || save ? (into ? `This goes into ${into} and the vault.` : "This goes into the vault.") : into ? `This goes into ${into}, and stays for this chat only.` : "This stays for this chat only, for a day."} ${name} doesn't see what you type.`;
  return (
    <section className="grid gap-2 rounded-lg border bg-background p-3 text-sm" aria-label={heading}>
      <p className="font-medium" style={{ overflowWrap: "anywhere" }}>
        {heading}
      </p>
      <p style={{ overflowWrap: "anywhere" }}>{ask.why}</p>
      <p className="text-muted-foreground">{where}</p>
      {ask.saved.length > 0 && (
        <ui.NativeSelect aria-label="Use one you saved" className="w-full" value={use} onChange={(e) => setUse(e.target.value)}>
          <ui.NativeSelectOption value="">Type new ones</ui.NativeSelectOption>
          {ask.saved.map((item) => (
            <ui.NativeSelectOption key={item.id} value={item.id}>
              Use {item.name}
              {item.last4 ? ` (ending ${item.last4})` : ""}
            </ui.NativeSelectOption>
          ))}
        </ui.NativeSelect>
      )}
      {!use && (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            fill();
          }}
        >
          {ask.kind === "login" && <Field id={`${ask.id}-site`} label="Site" value={site} onChange={setSite} placeholder="https://example.com" />}
          {kind.fields.map(([field, label, secret, multiline]) => (
            <Field key={field} id={`${ask.id}-${field}`} label={label} secret={secret} multiline={multiline} value={values[field] ?? ""} onChange={(value) => setValues({ ...values, [field]: value })} />
          ))}
          {ask.kind === "key" && <Field id={`${ask.id}-hosts`} label="Hosts it's for, such as api.github.com" value={hosts} onChange={setHosts} />}
          {ask.kind !== "code" && (
            <label className="flex items-center gap-2">
              <ui.Checkbox checked={save} onCheckedChange={(on) => setSave(on === true)} aria-label="Save to the vault" />
              <span>Save to the vault</span>
            </label>
          )}
          {ask.kind !== "code" && save && <Field id={`${ask.id}-as`} label="Save as" value={as} onChange={setAs} />}
          <button type="submit" hidden />
        </form>
      )}
      {error && <p className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <ui.Button type="button" size="sm" disabled={sent} onClick={fill}>
          Fill in
        </ui.Button>
        <ui.Button type="button" size="sm" variant="ghost" disabled={sent} onClick={() => send({ answer: "decline" })}>
          Decline
        </ui.Button>
      </div>
    </section>
  );
}

// In a bot's chat: each form it asked for, whichever of its chats it asked in.
function Cards({ bot }) {
  return useAsks()
    .filter((ask) => ask.bot === bot.id)
    .map((ask) => <Form key={ask.id} ask={ask} name={bot.name} />);
}

function Waiting() {
  const open = useAsks();
  const bots = useBots() ?? [];
  if (!open.length) return null;
  return (
    <section className="grid gap-2 text-sm" aria-label="Waiting">
      <h2 className="font-medium">Waiting</h2>
      {open.map((ask) => (
        <Form key={ask.id} ask={ask} name={bots.find((bot) => bot.id === ask.bot)?.name ?? "A bot"} />
      ))}
    </section>
  );
}

// What a row says of an item: what bots may read, never a secret.
function about(item) {
  if (item.kind === "login") return [item.sites.map(hostOf).join(", "), item.plain.username].filter(Boolean).join(", ");
  if (item.kind === "card") return [item.plain.last4 && `ending ${item.plain.last4}`, item.plain.name].filter(Boolean).join(", ");
  if (item.kind === "key") return [item.plain.variable, item.sites.join(", ")].filter(Boolean).join(", ");
  return [item.plain.name, item.plain.email].filter(Boolean).join(", ");
}

// Adding an item, or changing one: a secret field left empty keeps its value.
function Editor({ item, onDone }) {
  const bots = useBots() ?? [];
  const [kind, setKind] = useState(item?.kind ?? "login");
  const [name, setName] = useState(item?.name ?? "");
  const [hint, setHint] = useState(item?.hint ?? "");
  const [sites, setSites] = useState((item?.sites ?? []).join("\n"));
  const [values, setValues] = useState(item ? { ...item.plain } : {});
  const [picked, setPicked] = useState(item?.bots ?? null);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const chosen = picked ?? bots.map((bot) => bot.id);
  const save = () => {
    setError("");
    setSent(true);
    const body = { kind, name, hint, values, sites: lines(sites), bots: chosen };
    (item ? call(`items/${item.id}`, "PUT", body) : call("items", "POST", body)).then(onDone, (e) => (setError(e.message), setSent(false)));
  };
  return (
    <form
      className="grid gap-2 rounded-lg border p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {!item && (
        <ui.NativeSelect aria-label="Kind" className="w-full" value={kind} onChange={(e) => (setKind(e.target.value), setValues({}))}>
          {["login", "card", "contact", "key"].map((one) => (
            <ui.NativeSelectOption key={one} value={one}>
              {kinds[one].label}
            </ui.NativeSelectOption>
          ))}
        </ui.NativeSelect>
      )}
      <Field id="vault-name" label="Name" value={name} onChange={setName} placeholder={{ login: "GitHub", card: "Visa", contact: "Home", key: "GitHub token" }[kind]} />
      {kind === "login" && <Field id="vault-sites" label="Sites, one a line" multiline value={sites} onChange={setSites} placeholder="https://github.com" />}
      {kinds[kind].fields.map(([field, label, secret, multiline]) => (
        <Field key={field} id={`vault-${field}`} label={label} secret={secret} multiline={multiline} value={values[field] ?? ""} onChange={(value) => setValues({ ...values, [field]: value })} placeholder={secret && item?.set.includes(field) ? (field === "number" && item.plain.last4 ? `Ending ${item.plain.last4}. Type to replace it.` : "Set. Type to replace it.") : ""} />
      ))}
      {kind === "key" && <Field id="vault-hosts" label="Hosts it's for, one a line" multiline value={sites} onChange={setSites} placeholder="api.github.com" />}
      <Field id="vault-hint" label="A hint bots read, if you like" value={hint} onChange={setHint} placeholder="For work purchases" />
      <div className="grid gap-1">
        <span className="text-xs text-muted-foreground">Bots that may use it</span>
        {bots.map((bot) => (
          <label key={bot.id} className="flex items-center gap-2">
            <ui.Checkbox checked={chosen.includes(bot.id)} onCheckedChange={(on) => setPicked(on === true ? [...chosen, bot.id] : chosen.filter((id) => id !== bot.id))} aria-label={bot.name} />
            <span>{bot.name}</span>
          </label>
        ))}
      </div>
      {error && <p className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <ui.Button type="submit" size="sm" disabled={sent}>
          {item ? "Save" : "Add"}
        </ui.Button>
        <ui.Button type="button" size="sm" variant="ghost" onClick={() => onDone()}>
          Cancel
        </ui.Button>
      </div>
    </form>
  );
}

function Items() {
  const bots = useBots() ?? [];
  const [items, setItems] = useState(null);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState("");
  const load = () => call("items").then(setItems, (e) => setError(e.message));
  useEffect(() => void load(), []);
  if (!items) return error ? <p className="text-sm text-destructive">{error}</p> : null;
  const done = () => (setEditing(null), void load());
  const whose = (item) => (item.bots.length === bots.length && bots.length > 1 ? "every bot" : item.bots.map((id) => bots.find((bot) => bot.id === id)?.name).filter(Boolean).join(", ") || "no bot");
  return (
    <section className="grid gap-2 text-sm" aria-label="Items">
      <h2 className="font-medium">Items</h2>
      <p className="text-muted-foreground">Bots use these by name. They read a login's username, a card's last four digits, contact details, and a key's variable, never a password, a card's number, or a key.</p>
      {items.length === 0 && editing !== "new" && <p className="text-muted-foreground">Nothing yet. Add one here, or a bot asks with a form when it needs one.</p>}
      {items.length > 0 && (
        <div className="divide-y overflow-hidden rounded-xl border">
      {items.map((item) =>
        editing === item.id ? (
          <Editor key={item.id} item={item} onDone={done} />
        ) : (
          <div key={item.id} className="flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted has-focus-visible:bg-muted">
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate">
                {item.name} <span className="text-muted-foreground">· {kinds[item.kind].label}</span>
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {[about(item), `for ${whose(item)}`, item.usedAt ? `last used ${new Date(item.usedAt).toLocaleDateString()}` : "not used yet"].filter(Boolean).join(" · ")}
              </span>
            </span>
            {removing === item.id ? (
              <>
                <ui.Button type="button" size="xs" variant="destructive" onClick={() => call(`items/${item.id}`, "DELETE").then(() => (setRemoving(null), void load()), (e) => setError(e.message))}>
                  Remove {item.name}
                </ui.Button>
                <ui.Button type="button" size="xs" variant="ghost" onClick={() => setRemoving(null)}>
                  Keep
                </ui.Button>
              </>
            ) : (
              <>
                <ui.Button type="button" size="xs" variant="ghost" onClick={() => setEditing(item.id)}>
                  Edit
                </ui.Button>
                <ui.Button type="button" size="xs" variant="ghost" onClick={() => setRemoving(item.id)}>
                  Remove
                </ui.Button>
              </>
            )}
          </div>
        ),
      )}
        </div>
      )}
      {editing === "new" ? (
        <Editor onDone={done} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <ui.Button type="button" size="sm" variant="outline" onClick={() => setEditing("new")}>
            Add an item
          </ui.Button>
        </div>
      )}
      {error && <p className="text-destructive">{error}</p>}
    </section>
  );
}

function Tab() {
  return (
    <div className="grid gap-6">
      <Waiting />
      <Items />
    </div>
  );
}

// A bot's settings: a switch for each item, which changes this bot alone.
function Section({ bot }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const load = () => call(`bots/${bot.id}`).then(setItems, (e) => setError(e.message));
  useEffect(() => void load(), [bot.id]);
  if (!items) return null;
  const flip = (item, on) => {
    setItems(items.map((one) => (one.id === item.id ? { ...one, on } : one)));
    call(`bots/${bot.id}/items/${item.id}`, "PUT", { on }).then(load, (e) => (setError(e.message), void load()));
  };
  return (
    <section className="grid gap-2 text-sm" aria-label="Vault">
      <h2 className="font-medium">Vault</h2>
      {items.length === 0 ? (
        <p className="text-muted-foreground">Nothing in the vault yet. Add items in Settings, under Vault.</p>
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border">
        {items.map((item) => (
          <label key={item.id} className="flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted has-focus-visible:bg-muted">
            <span className="min-w-0 flex-1 truncate">
              {item.name} <span className="text-muted-foreground">· {kinds[item.kind].label}</span>
            </span>
            <ui.Switch aria-label={item.name} checked={item.on} onCheckedChange={(on) => flip(item, on)} />
          </label>
        ))}
        </div>
      )}
      {error && <p className="text-destructive">{error}</p>}
    </section>
  );
}

export default function setup(app) {
  app.chat(Cards);
  app.settings(Tab);
  app.botSettings(Section);
}
