import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { pluginReaches, type Profile } from "@fxbot/sdk/client";
import { client } from "./client.ts";

// A bot's Private section, on its edit screen (docs/_completed/phases/private-channels.md): its switch, and the bots it
// reads while it's private, each a switch. Each saves as it's changed.
export function BotPrivate({ profile, onChange }: { profile: Profile; onChange: (profile: Profile) => void }) {
  const [bots, setBots] = useState<Profile[]>([]);
  const [herdr, setHerdr] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void client.profiles.list().then(setBots, () => {});
    void client.plugins.list().then((all) => setHerdr(all.some((p) => p.name === "herdr" && p.enabled && pluginReaches(p, profile.id))), () => {});
  }, [profile.id]);
  const save = (fields: { private?: boolean; reads?: string[] }) => {
    setError("");
    client.profiles.update(profile.id, fields).then(onChange, (e: Error) => setError(e.message));
  };
  // Any other bot can be read: one that moved away only while it's still read.
  const readable = bots.filter((b) => b.id !== profile.id && (!b.movedAt || profile.reads.includes(b.id)));
  const read = (id: string, on: boolean) => save({ reads: on ? [...profile.reads, id] : profile.reads.filter((r) => r !== id) });
  return (
    <section aria-labelledby="private" className="mx-auto mt-10 grid max-w-xl gap-3">
      <h2 id="private" className="font-medium">
        Private
      </h2>
      <div className="grid gap-1">
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Private
          <Switch checked={profile.private} onCheckedChange={(on) => save({ private: on })} />
        </label>
        <p className="text-sm text-muted-foreground">
          What {profile.name} hears stays with it. In a chat app's servers, it answers only in the channels picked for it, and no other bot answers there. It saves no team memories, and
          other bots can't message it or share a room with it.
        </p>
      </div>
      {profile.private && readable.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium">Reads</legend>
          <p className="text-sm text-muted-foreground">
            {profile.name} can read the memories of the bots switched on here, and their conversations in chat apps' channels, never the other way.
          </p>
          <ul className="divide-y overflow-hidden rounded-xl border">
            {readable.map((b) => (
              <li key={b.id}>
                <label className="flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted has-focus-visible:bg-muted">
                  <span className="min-w-0 flex-1">
                    {b.name}
                    {b.private && (
                      <span className="block text-xs text-muted-foreground">
                        Private: what's said in {b.name}'s channels reaches {profile.name}'s. Read it only if everyone in {profile.name}'s channels sees {b.name}'s too.
                      </span>
                    )}
                  </span>
                  <Switch checked={profile.reads.includes(b.id)} onCheckedChange={(on) => read(b.id, on)} />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {profile.private && herdr && <p className="text-sm text-muted-foreground">herdr is on for {profile.name}: its agents are shared with your other bots there.</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
