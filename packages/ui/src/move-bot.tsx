import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { MoveCounts, MovePreview, MoveStep, Profile } from "@fxbot/sdk/client";
import { client } from "./client.ts";

// Moving a bot to another fxbot (docs/_completed/phases/move-a-bot.md): its settings' last section makes its file, and the new-bot
// dialog takes one in. The file is locked with a passphrase the owner picks, and fxbot keeps no copy of it.

const minPassphrase = 12;
const bytes = (size: number) =>
  size < 1024 ? `${size} B` : size < 1 << 20 ? `${(size / 1024).toFixed(1)} KB` : size < 1 << 30 ? `${(size / (1 << 20)).toFixed(1)} MB` : `${(size / (1 << 30)).toFixed(2)} GB`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const counted = (c: MoveCounts) =>
  `${plural(c.chats, "chat")}, ${plural(c.messages, "message")}, ${plural(c.memories, "memory", "memories")}, and ${plural(c.items, "library item")} (${bytes(c.bytes)})`;
// A step's words: a count where it has one.
const stepWords: Record<string, string> = { plugins: "Asking the plugins", chats: "Chats", library: "Library", records: "Records", done: "Done" };
const said = (step: MoveStep | null) => (step ? `${stepWords[step.step] ?? step.step}${step.of ? ` ${Math.min((step.done ?? 0) + 1, step.of)} of ${step.of}` : ""}…` : "");
const label = "grid gap-1.5 text-sm font-medium";
// A file made here, kept in the browser for the hour the server keeps it, so a reload before Download still finds it.
type Made = { file: string; size: number; name: string };
const keptAt = (bot: string) => `fxbot:export:${bot}`;
function kept(bot: string): Made | null {
  try {
    const saved = JSON.parse(localStorage.getItem(keptAt(bot)) ?? "null") as (Made & { at: number }) | null;
    return saved && Date.now() - saved.at < 60 * 60 * 1000 ? saved : null;
  } catch {
    return null;
  }
}
const keep = (bot: string, made: Made | null) => {
  try {
    if (made) localStorage.setItem(keptAt(bot), JSON.stringify({ ...made, at: Date.now() }));
    else localStorage.removeItem(keptAt(bot));
  } catch {}
};
const problem = "rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive";

// The bot's settings' last section: the passphrase twice, then Export, then Download.
export function MoveBot({ profile, onMoved }: { profile: Profile; onMoved: (profile: Profile) => void }) {
  const [counts, setCounts] = useState<MoveCounts | null>(null);
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [step, setStep] = useState<MoveStep | null>(null);
  const [made, setMade] = useState<Made | null>(() => (profile.movedAt ? kept(profile.id) : null));
  const [error, setError] = useState("");
  useEffect(() => void client.profiles.exportCounts(profile.id).then(setCounts, () => {}), [profile.id]);
  const short = [...pass].length < minPassphrase;
  async function exportBot(event: FormEvent) {
    event.preventDefault();
    if (short || pass !== again) return;
    if (!confirm(`Make ${profile.name}'s file? Once it's made, ${profile.name} runs nothing here until you bring it back.`)) return;
    setError("");
    setStep({ step: "plugins" });
    try {
      const file = await client.profiles.export(profile.id, pass, setStep);
      setMade(file);
      keep(profile.id, file);
      setPass("");
      setAgain("");
      onMoved(await client.profiles.get(profile.id));
    } catch (e) {
      setError((e as Error).message);
    }
    setStep(null);
  }
  return (
    <section aria-labelledby="move" className="mx-auto mt-10 grid max-w-xl gap-3">
      <h2 id="move" className="font-medium">
        Move to another fxbot
      </h2>
      <p className="text-sm text-muted-foreground">
        One file with {profile.name}'s chats, memories, library, providers with their keys, and each plugin's part, such as its pages, routines, and its computer's home, which holds its browser's sign-ins.
        {counts && ` Here: ${counted(counts)}.`} Import it on the other fxbot, which runs the same release, from New bot.
      </p>
      <p className="text-sm text-muted-foreground">
        Once the file is made, {profile.name} runs nothing here: its chats, routines, chat apps, calls, and computer stop. If {profile.name} is in Discord, Discord stops on this fxbot for
        every bot, since one Discord app connects to one fxbot at a time, and the other fxbot connects with it.
      </p>
      {profile.movedAt && !made ? (
        <p className="text-sm">
          {profile.name} moved on {new Date(profile.movedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}. Bring it back from its chat to export it again.
        </p>
      ) : made ? (
        <div className="grid gap-2 text-sm">
          <p>
            The file is ready. It downloads once, and goes from here in an hour. Keep it and its passphrase as carefully as {profile.name}'s keys: they open both.
          </p>
          <div>
            <a href={client.moves.url(made.file)} download={made.name} onClick={() => keep(profile.id, null)} className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              Download {made.name} ({bytes(made.size)})
            </a>
          </div>
        </div>
      ) : (
        <form onSubmit={exportBot} className="grid gap-3">
          <label className={label}>
            Passphrase
            <Input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} disabled={Boolean(step)} />
            <span className="font-normal text-muted-foreground">At least {minPassphrase} characters. fxbot keeps no copy, and the file can't be opened without it.</span>
          </label>
          <label className={label}>
            The passphrase again
            <Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} disabled={Boolean(step)} />
            {again && again !== pass && <span className="font-normal text-destructive">The two don't match.</span>}
          </label>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="outline" disabled={Boolean(step) || short || pass !== again}>
              Export
            </Button>
            {step && <span className="text-sm text-muted-foreground">{said(step)}</span>}
          </div>
        </form>
      )}
      {error && <p className={problem}>{error}</p>}
    </section>
  );
}

// The new-bot dialog's other way in: a bot's file from another fxbot, sent here, then its passphrase, what it brings,
// and Import.
export function ImportBot({ onImported, onCancel }: { onImported: (profile: Profile) => void; onCancel: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [sent, setSent] = useState<{ done: number; of: number } | null>(null);
  const [file, setFile] = useState<string | null>(null);
  const [pass, setPass] = useState("");
  const [preview, setPreview] = useState<MovePreview | null>(null);
  const [leaveOut, setLeaveOut] = useState<string[]>([]);
  const [step, setStep] = useState<MoveStep | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const work = async (run: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await run();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const send = (picked: File) =>
    work(async () => {
      setPreview(null);
      setFile(null);
      setSent({ done: 0, of: picked.size });
      const { file } = await client.moves.upload(picked, (done, of) => setSent({ done, of }));
      setFile(file);
    });
  const look = (event: FormEvent) => (event.preventDefault(), void work(async () => setPreview(await client.moves.preview(file!, pass))));
  const bring = () =>
    work(async () => {
      setStep({ step: "chats" });
      try {
        const { bot } = await client.moves.import(file!, pass, leaveOut, setStep);
        onImported(await client.profiles.get(bot));
      } finally {
        setStep(null);
      }
    });
  // What stops it: the file's own blocks, and a plugin's problem unless its part is left out.
  const stopped = preview ? [...preview.blocks, ...preview.plugins.filter((p) => p.problem && !leaveOut.includes(p.name)).map((p) => p.problem!)] : [];
  return (
    <div className="grid content-start gap-5 text-sm">
      <p className="text-muted-foreground">A bot's file from another fxbot on the same release, made in its settings with Move to another fxbot. The bot arrives here with its chats, memories, library, and plugins' parts, and starts at once.</p>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={picker} type="file" accept=".fxbot" className="hidden" onChange={(e) => e.target.files?.[0] && void send(e.target.files[0])} />
        <Button type="button" variant="outline" onClick={() => picker.current?.click()} disabled={busy}>
          {file ? "Pick another file" : "Pick the file"}
        </Button>
        {sent && !file && busy && <span className="text-muted-foreground">Sending {Math.floor((100 * sent.done) / Math.max(1, sent.of))}% of {bytes(sent.of)}…</span>}
        {file && <span className="text-muted-foreground">Sent.</span>}
      </div>
      {file && (
        <form onSubmit={look} className="grid gap-3">
          <label className={label}>
            Its passphrase
            <Input type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} disabled={busy} />
          </label>
          <div>
            <Button type="submit" variant="outline" disabled={busy || !pass}>
              Open
            </Button>
          </div>
        </form>
      )}
      {preview && (
        <div className="grid gap-3">
          <p>
            <strong>{preview.bot.name}</strong>, made {new Date(preview.made).toLocaleString()} on fxbot {preview.fxbot}: {counted(preview.counts)}.
          </p>
          {preview.providers.length > 0 && (
            <p>
              Providers:{" "}
              {preview.providers
                .map((p) => `${p.name}${p.here ? " (here already, kept as it is)" : ""}${p.signIn ? " (sign in again)" : ""}`)
                .join(", ")}
              .
            </p>
          )}
          {(preview.servers.length > 0 || preview.skills.length > 0) && (
            <p>
              {[...preview.servers.map((s) => `${s.name}${s.here ? " (here already)" : ""}`), ...preview.skills.map((s) => `${s.name}${s.here ? " (here already)" : ""}`)].join(", ")}: on for {preview.bot.name} alone where it's new.
            </p>
          )}
          {preview.plugins.length > 0 && (
            <ul className="grid gap-2">
              {preview.plugins.map((p) => (
                <li key={p.name} className="grid gap-1">
                  <span>{p.name}</span>
                  {p.problem && (
                    <>
                      <span className="text-destructive">{p.problem}</span>
                      <label className="flex items-center gap-2 font-normal">
                        <Checkbox checked={leaveOut.includes(p.name)} onCheckedChange={(on) => setLeaveOut((now) => (on === true ? [...now, p.name] : now.filter((n) => n !== p.name)))} />
                        Import without its part
                      </label>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {preview.replaces && <p>{preview.bot.name} moved from here before: this takes its place, with what the file holds.</p>}
          {preview.notes.map((note) => (
            <p key={note} className="text-muted-foreground">
              {note}
            </p>
          ))}
          {preview.blocks.map((block) => (
            <p key={block} className={problem}>
              {block}
            </p>
          ))}
        </div>
      )}
      {error && <p className={problem}>{error}</p>}
      <div className="flex items-center justify-end gap-3">
        {step && <span className="mr-auto text-muted-foreground">{said(step)}</span>}
        <Button type="button" variant="outline" className="rounded-full" onClick={() => (file && void client.moves.remove(file).catch(() => {}), onCancel())} disabled={Boolean(step)}>
          Back
        </Button>
        <Button type="button" className="rounded-full" onClick={() => void bring()} disabled={busy || !preview || stopped.length > 0}>
          Import
        </Button>
      </div>
    </div>
  );
}
