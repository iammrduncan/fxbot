import { useEffect, useState } from "react";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { pluginReaches, type Profile } from "@fxbot/sdk/client";
import { client } from "./client.ts";

// A bot's Private section, on its edit screen (docs/_completed/phases/private-channels.md): its switch, and the bot it
// reads while it's private. Each saves as it's changed.
export function BotPrivate({ profile, onChange }: { profile: Profile; onChange: (profile: Profile) => void }) {
  const [bots, setBots] = useState<Profile[]>([]);
  const [herdr, setHerdr] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void client.profiles.list().then(setBots, () => {});
    void client.plugins.list().then((all) => setHerdr(all.some((p) => p.name === "herdr" && p.enabled && pluginReaches(p, profile.id))), () => {});
  }, [profile.id]);
  const save = (fields: { private?: boolean; reads?: string | null }) => {
    setError("");
    client.profiles.update(profile.id, fields).then(onChange, (e: Error) => setError(e.message));
  };
  // Only a bot that isn't private can be read.
  const readable = bots.filter((b) => b.id !== profile.id && !b.private);
  const read = bots.find((b) => b.id === profile.reads);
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
      {profile.private && (
        <label className="grid gap-1.5 text-sm font-medium">
          Reads
          <NativeSelect className="w-full" value={profile.reads ?? ""} onChange={(e) => save({ reads: e.target.value || null })}>
            <NativeSelectOption value="">None</NativeSelectOption>
            {readable.map((b) => (
              <NativeSelectOption key={b.id} value={b.id}>
                {b.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <span className="font-normal text-muted-foreground">
            {read
              ? `${profile.name} can read ${read.name}'s memories and ${read.name}'s conversations in channels everyone sees, never the other way.`
              : `A bot ${profile.name} can read, never the other way: its memories, and its conversations in channels everyone sees.`}
          </span>
        </label>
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
