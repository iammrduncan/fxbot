// The Gateways tab in Settings: each chat app added, its owner and pairing, the bots' places, and the setting. And the
// bots' faces, which the page draws and sends while the app is open, for the chat apps that show one. Built into
// page.js; see the README.
import { useEffect, useRef, useState } from "react";
import { api, go, ui, useBots } from "@fxbot/app";
import qrcode from "qrcode-generator";

async function call(path, method = "GET", body) {
  const res = await api(path, { method, ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? `HTTP ${res.status}`);
  return out;
}
const lookOf = (b) => [b.shape, b.color, b.mood, b.head, b.face, b.outfit, b.tint].join(" ");
const when = (at) => new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });

function Qr({ text }) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  return <div className="gw-qr" role="img" aria-label="QR code of the pairing link" dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }} />;
}

// An app's words for the owner, its status and its pairing steps, with **bold** and [links](https://…).
const words = (line) =>
  line.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\))/).map((part, i) => {
    const bold = /^\*\*(.+)\*\*$/.exec(part);
    const link = /^\[(.+)\]\((https:\/\/[^)\s]+)\)$/.exec(part);
    if (bold) return <strong key={i}>{bold[1]}</strong>;
    if (link) return <a key={i} className="underline" href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>;
    return part;
  });

// An app's pairing steps: a line each.
function Steps({ text }) {
  return <div className="grid gap-1">{text.split("\n").map((line, i) => <p key={i}>{words(line)}</p>)}</div>;
}

function Status({ app }) {
  if (app.update) return <p className="text-sm text-destructive">{app.update}</p>;
  if (!app.running) return <p className="text-sm text-muted-foreground">Not running. Turn it on in Plugins.</p>;
  if (app.missing.length) return <p className="text-sm text-muted-foreground">Fill in its {app.missing.join(", ")} in Plugins.</p>;
  const { connected, as, problem } = app.status;
  return (
    <>
      <p className="flex items-center gap-2 text-sm">
        <span className={`gw-dot ${connected ? "gw-on" : ""}`} aria-hidden="true" />
        {connected ? `Connected${as ? ` as ${as}` : ""}.` : problem ? words(problem) : "Not connected."}
      </p>
      {connected && problem && <p className="text-sm text-muted-foreground">{words(problem)}</p>}
    </>
  );
}

// Others: whether a paired app's bots answer people other than the owner where the app has them, such as a Discord
// server's channels, and the bots' conversations there.
function Others({ app, refresh, bots }) {
  const { Switch } = ui;
  const [error, setError] = useState("");
  const set = (on) => (setError(""), call(`others/${app.name}`, "POST", { on }).then(refresh, (e) => setError(e.message)));
  const id = `gw-others-${app.name}`;
  return (
    <div className="grid gap-2 text-sm">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="grid gap-0.5">
          <span>Answer others {app.others}</span>
          <span className="text-xs text-muted-foreground">
            Anyone there can call on your bots with an @mention, a reply, or a bot's name first. Each channel is a conversation of its own, with everything the bot
            can do, and what needs your OK waits for you. For a bot to answer every message in a channel, pick the channel in the bot's settings, or type /listen
            there.
          </span>
        </label>
        <Switch id={id} checked={app.othersOn} onCheckedChange={set} />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {app.rooms.length + app.listening.length > 0 && (
        <ul className="grid gap-1 text-xs text-muted-foreground" aria-label="Conversations with others">
          {app.listening.map((p) => (
            <li key={p.place}>
              {bots.find((b) => b.id === p.bot)?.name ?? "A bot"} in {p.where}, {p.every === false ? "when called" : "every message"}
            </li>
          ))}
          {app.rooms.slice(0, 10).map((r) => (
            <li key={r.id}>
              {bots.find((b) => b.id === r.bot)?.name ?? "A bot"} in {r.where}
              {r.listening ? ", every message" : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// A bot's channels, in its settings: for each paired chat app with places others are in, such as Discord's servers,
// those where the bot answers every message, keeping one conversation going in each, and the others to add. A private
// bot's are its alone, and in each it answers every message or only those that call on it.
function BotChannels({ bot }) {
  const { Button, NativeSelect, NativeSelectOption, Switch } = ui;
  const bots = useBots() ?? [];
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const load = () => call("listening").then(setState, (e) => setError(e.message));
  useEffect(() => void load(), [bot.id]);
  const set = (app, place, to, every = true) => (setError(""), call(`listening/${app}`, "POST", { place, bot: to, every }).then(load, (e) => setError(e.message)));
  const nameOf = (id) => bots.find((b) => b.id === id)?.name ?? "another bot";
  // A private bot's places can't be picked for another bot.
  const walled = (p) => p.bot && p.bot !== bot.id && bots.find((b) => b.id === p.bot)?.private;
  const alone = bots.find((b) => b.id === bot.id)?.private ?? bot.private;
  return (state?.apps ?? [])
    .filter((app) => app.bots.includes(bot.id))
    .map((app) => {
      const mine = app.places.filter((p) => p.bot === bot.id);
      const rest = app.places.filter((p) => p.bot !== bot.id && !walled(p));
      return (
        <section key={app.name} className="grid gap-2 text-sm" aria-label={`${app.label} channels`}>
          <h2 className="font-medium">{app.label} channels</h2>
          <p className="text-xs text-muted-foreground">
            {alone
              ? `Only ${bot.name} answers in these. ${bot.name} is private, so it answers nowhere else in your servers. In each, it answers every message, or only those that call on it`
              : `${bot.name} answers every message in these`}
            {app.othersOn ? ", from anyone there" : ", but only yours, until you turn on Answer others in Settings › Gateways"}, keeping one conversation going in each.
            {!alone && " In a channel not everyone there can see, it answers only if it's picked here."}
          </p>
          {mine.length > 0 && (
            <ul className="grid gap-1">
              {mine.map((p) => (
                <li key={p.place} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 flex-1">{p.where}</span>
                  {alone && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      Every message
                      <Switch checked={p.every !== false} onCheckedChange={(on) => set(app.name, p.place, bot.id, on)} />
                    </label>
                  )}
                  <Button type="button" size="sm" variant="outline" onClick={() => set(app.name, p.place, null)}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {rest.length > 0 ? (
            <NativeSelect aria-label={`Add a ${app.label} channel`} className="w-full" value="" onChange={(e) => e.target.value && set(app.name, e.target.value, bot.id)}>
              <NativeSelectOption value="">Add a channel…</NativeSelectOption>
              {rest.map((p) => (
                <NativeSelectOption key={p.place} value={p.place}>
                  {p.where}
                  {p.private ? ", hidden from some" : ""}
                  {p.bot ? `, now ${nameOf(p.bot)}'s` : ""}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            !mine.length && <p className="text-xs text-muted-foreground">No channels to pick now. See {app.label} in Settings › Gateways.</p>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </section>
      );
    });
}

function App({ app, refresh, bots }) {
  const { Button } = ui;
  const [error, setError] = useState("");
  const act = (path) => (setError(""), call(path, "POST").then(refresh, (e) => setError(e.message)));
  return (
    <section className="grid gap-3 rounded-xl border p-3" aria-label={app.label}>
      <h3 className="font-medium">{app.label}</h3>
      <Status app={app} />
      {app.running && app.status.stopped && (
        <div>
          <Button size="sm" variant="outline" onClick={() => act(`resume/${app.name}`)}>
            Connect again
          </Button>
        </div>
      )}
      {app.owner ? (
        <div className="grid gap-1 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>
              Paired with <strong>{app.owner.name || "your account"}</strong> since {when(app.owner.at)}.
            </span>
            <Button size="sm" variant="outline" onClick={() => act(`unpair/${app.name}`)}>
              Unpair
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {app.owner.ignored ? `Ignored ${app.owner.ignored} ${app.owner.ignored === 1 ? "message" : "messages"} from others.` : "Only your account is answered."}
          </p>
        </div>
      ) : app.code ? (
        <div className="grid gap-3 text-sm">
          <Steps text={app.code.steps} />
          <p className="gw-code">{app.code.code}</p>
          {app.code.link && (
            <>
              <Qr text={app.code.link} />
              <a className="justify-self-center underline" href={app.code.link} target="_blank" rel="noreferrer">
                Open {app.label}
              </a>
            </>
          )}
          <p className="text-xs text-muted-foreground">The code works once, for 10 minutes. Waiting for it…</p>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Pair your own account: your bots answer you, and others only where you let them.</span>
          <Button size="sm" disabled={!app.running || app.missing.length > 0} onClick={() => act(`pair/${app.name}`)}>
            Pair
          </Button>
        </div>
      )}
      {app.owner && app.others && <Others app={app} refresh={refresh} bots={bots} />}
      {app.places.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {app.places.map((p) => {
            const bot = bots.find((b) => b.id === p.bot);
            return (
              <li key={p.bot} className="flex items-center gap-2">
                {bot && <ui.Blob {...bot} size={20} still />}
                <span>
                  {bot?.name ?? p.name}: {p.main ? "in the main chat" : "its own chat"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

function Gateways() {
  const bots = useBots() ?? [];
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const refresh = () => call("state").then((s) => (setState(s), setError("")), (e) => setError(e.message));
  const waiting = state?.apps.some((a) => a.code);
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, waiting ? 2000 : 10_000);
    return () => clearInterval(timer);
  }, [waiting]);
  if (!state) return error ? <p className="text-sm text-muted-foreground">{error}</p> : null;
  const plugins = (
    <a className="underline" href="/plugins" onClick={(e) => (e.preventDefault(), go("/plugins"))}>
      Plugins
    </a>
  );
  return (
    <div className="grid gap-4">
      <Avatars />
      {state.apps.length ? (
        state.apps.map((app) => <App key={app.name} app={app} refresh={refresh} bots={bots} />)
      ) : (
        <p className="text-sm text-muted-foreground">Add a chat app's plugin from {plugins}.</p>
      )}
      <p className="text-xs text-muted-foreground">
        Each bot Gateways is on for gets a chat in each app: pick them below. A turn no one started there, such as a routine's report, goes too with <strong>own</strong> on.
        {state.permissions ? " A bot's requests to use a tool come with buttons to answer them." : ""}
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

// Each bot's face, drawn once for each look with the app's own Blob, as a 512-pixel PNG and as a JPG on white. The
// sidebar and the tab both draw, so a phone, whose sidebar is closed, sends them too, and `sent` keeps it to one.
const sent = new Set();
function Avatars() {
  const bots = useBots() ?? [];
  const [have, setHave] = useState(null);
  const box = useRef(null);
  const looks = bots.map((b) => `${b.id} ${lookOf(b)}`).join("|");
  useEffect(() => void call("state").then((s) => setHave(s.apps.length ? s.faces : null), () => {}), [looks]);
  const next = have && bots.find((b) => have[b.id] !== lookOf(b));
  useEffect(() => {
    const svg = next && box.current?.querySelector("svg");
    if (!svg) return;
    const look = lookOf(next);
    const key = `${next.id} ${look}`;
    if (sent.has(key)) return void setHave((h) => h && { ...h, [next.id]: look });
    sent.add(key);
    void (async () => {
      // Drawn large, with room for what it wears, then framed by where its pixels are: masks hide parts of what an
      // SVG's own box counts.
      const markup = svg.outerHTML
        .replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"')
        .replace(/viewBox="[^"]*"/, 'viewBox="-30 -30 160 160"')
        .replace(/ width="\d+" height="\d+"/, ' width="1024" height="1024"')
        .replace(/var\(--blob-ink-hi\)/g, "#3d3d3d")
        .replace(/var\(--blob-ink-lo\)/g, "#050505")
        .replace(/var\(--blob-ink\)/g, "#171717");
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
      await image.decode();
      const easel = Object.assign(document.createElement("canvas"), { width: 1024, height: 1024 });
      const ink = easel.getContext("2d", { willReadFrequently: true });
      ink.drawImage(image, 0, 0, 1024, 1024);
      const { data } = ink.getImageData(0, 0, 1024, 1024);
      let [left, top, right, bottom] = [1024, 1024, 0, 0];
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 16) continue;
        const [x, y] = [(i >> 2) & 1023, i >> 12];
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
      const side = Math.max(right - left, bottom - top) * 1.2;
      const draw = (type, background) => {
        const canvas = Object.assign(document.createElement("canvas"), { width: 512, height: 512 });
        const pen = canvas.getContext("2d");
        if (background) (pen.fillStyle = background), pen.fillRect(0, 0, 512, 512);
        pen.drawImage(easel, (left + right - side) / 2, (top + bottom - side) / 2, side, side, 0, 0, 512, 512);
        return canvas.toDataURL(type, 0.9).split(",")[1];
      };
      await call("avatars", "POST", { bot: next.id, look, png: draw("image/png"), jpg: draw("image/jpeg", "#fff") });
    })()
      .catch(() => {})
      .finally(() => setHave((h) => h && { ...h, [next.id]: look }));
  }, [next?.id, next && lookOf(next)]);
  if (!next) return null;
  return (
    <div ref={box} className="gw-easel" aria-hidden="true">
      <ui.Blob shape={next.shape} color={next.color} mood={next.mood} head={next.head} face={next.face} outfit={next.outfit} tint={next.tint} size={512} still />
    </div>
  );
}

export default function setup(app) {
  app.settings(Gateways);
  app.sidebar(Avatars);
  app.botSettings(BotChannels);
}
