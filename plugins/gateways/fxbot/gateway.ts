// The contract between gateways and each chat app's plugin. A chat app's plugin names gateways under `needs` with
// { "gateway": 1 }, offers a Gateway with fx.provide, and gets Gateways back with fx.need("gateways"), read at each use.

/** What a chat app's plugin offers gateways. Everything about the conversation is gateways'; this is only the app. */
export type Gateway = {
  /** Its name in fxbot, such as "Telegram". */
  label: string;
  /** Its own settings still to fill in, by name. Empty when it's ready. */
  missing(): string[];
  /** Whether it's connected, as whom ("@fxbot_ada_bot"), and what's wrong, in words for the owner, with **bold** and
   * [links](https://…) as in the steps. A problem while connected, such as a setting the app wants changed, shows under
   * the connection. `stopped`: it stopped itself, as Discord does when a bot moves to another fxbot with its app, and
   * connects again only when the owner presses Connect again, which calls `resume`. */
  status(): { connected: boolean; as?: string; problem?: string; stopped?: boolean };
  /** Connects again after it stopped itself. */
  resume?(): Promise<void>;
  /** How the owner sends a pairing code here: a link that carries it, if the app has one, and the steps, in lines with
   * **bold** and [links](https://…). */
  pairing(code: string): { link?: string; steps: string };
  /** The owner's account here once paired, and null after Unpair. Gateways calls it at start and on each change. The
   * main chat is with them, and an app that must check an account itself, such as Telegram's for a new contact, checks
   * against it. */
  owner(account: string | null): void;
  /** The most Markdown one message takes here, with room for what formatting adds. */
  textMax: number;
  /** The largest file it sends, in bytes. */
  fileMax: number;
  /** Whether the app's plugin is on for the bot, as its fx.bots.on says. A bot it's off for gets no place in the app,
   * and the main chat doesn't answer as it. Without this, every bot gateways is on for. */
  on?(bot: string): boolean;
  /** Where the app has other people, such as "in its servers", if it hands gateways their messages there (`shared` in
   * heard). The Gateways tab offers the owner a switch to answer them, named with these words. */
  others?: string;
  /** Whether a bot's place is still the app's own, such as a channel it writes in. One it isn't, such as a moved bot's
   * channel from another Discord app, is made again at the next minute's sync. Without this, every place is. Since
   * fxbot 0.15.0. */
  holds?(place: string): boolean;
  /** Whether the app writes each bot as itself in the places others are in, with its name and face, such as Discord
   * through each channel's webhook, given the bot in put's and file's `as`. Then gateways never heads a bot's messages
   * there with its name. Since fxbot 0.15.0. */
  voices?: boolean;
  /** The places other people are in where it hands gateways their messages, such as a server's channels, for the owner
   * to pick one for a bot to answer every message in: each one's place and where, as heard's `place` and `shared.where`
   * give them, and `private`, as heard's `shared.private` gives it. */
  sharedPlaces?(): { place: string; where: string; private?: boolean }[];
  /** One of those places' messages from before `before`, the newest `limit`, and only those after `after` when it's
   * given, oldest first: people's, not a bot's, each as `heard` gets it, with the sender's handle. A bot reads them
   * before a message that calls on it, so they come from the app, and outlast a restart. Throw when it can't, and
   * gateways uses those it kept. */
  recent?(place: string, range: { before: string; after?: string; limit: number }): Promise<Earlier[]>;
  /** The bot's place: made, renamed, or found, and its id. "" is the main chat, and a bot there is asked again each
   * minute, so it can get a place of its own later. A place that waits on the owner, such as a Telegram contact they
   * confirm, answers its id at once, and the app shows its messages in its main chat until it's made. `avatar` is the
   * bot's face: a PNG for Discord's webhooks, and a JPG for Telegram's photos. */
  place(bot: { id: string; name: string; color: string; avatar?: { png: Buffer; jpg: Buffer } }): Promise<string>;
  /** Shows a message, given whole each time: new under a new key, edited under one it has seen. The app keeps to its
   * own pace, and the newest version of a message wins. `id` is the app's id for a message an earlier run showed. It
   * answers the app's id once that version or a newer one shows, and throws an error with `gone: true` when the place
   * is gone, such as a deleted channel. `as` is the bot that writes it, in a place others are in, for an app with
   * `voices`; a message without it is gateways' own, such as a note or a command's answer. */
  put(key: string, message: { place: string; text: string; buttons?: Button[]; id?: string; as?: { id: string; name: string } }): Promise<string>;
  /** Sends a file to the place, with a line to go with it. */
  file(place: string, file: { name: string; type: string; bytes: Buffer }, caption?: string, as?: { id: string; name: string }): Promise<void>;
  /** Shows that the bot is working, for a few seconds. Gateways asks every 4 seconds while a turn runs, but not while
   * one of its cards waits for the owner, and again a second after each new message the turn puts there, since a new
   * message from the bot takes typing down in most apps. An app can show it less often. */
  typing(place: string): void;
};
/** `id` is gateways', up to 32 letters, digits, and colons, so it fits each app's button data. */
export type Button = { id: string; label: string; tone?: "yes" | "no" };
/** A file the owner sent, fetched only when gateways takes it. */
export type Got = { name: string; type: string; size: number; bytes(): Promise<Buffer> };
/** A message from before, which `recent` gives. */
export type Earlier = { from: string; name: string; handle: string; id: string; text: string; files: Got[]; at: number; replyTo?: { name: string; text: string } };

/** What gateways offers each chat app's plugin. */
export type Gateways = {
  /** A message in a private chat, from anyone: gateways decides whether it pairs, runs, or is ignored. `id` is unique in
   * the app, such as "<chat>.<message>", in letters, digits, ".", "_", and "-": a message handed over again with the
   * same id runs nothing new. `at` is when it was sent, in milliseconds.
   * `shared` marks a message in a place other people are in, such as a channel of a Discord server, which `place` names
   * for put: `where` names it for the bot, such as "#general in My server", `handle` is the sender's own name there,
   * such as "@sam", and `mentioned` is whether it calls on the bot, with an @mention of it or a reply to it. Gateways
   * answers the owner there, and others when the owner lets it; it doesn't count anyone's as ignored.
   * `replyTo`, since 0.15.0, is the message it replies to, when it's a reply: who wrote it, by the name people there see,
   * and its words, which the bot gets with it.
   * `shared.private` is whether some people there can't see the place, such as a server's channel hidden from
   * @everyone. Left out, gateways counts the place as private: only a bot picked for it answers there.
   * `shared.called`, since fxbot 0.15.0, is the bot a message calls by the app's own way of naming it, such as an
   * @mention of the bot's role in Discord, or a reply to a message it wrote: the bot's id. */
  heard(
    gateway: string,
    message: { from: string; name: string; place: string; id: string; text: string; files: Got[]; at: number; shared?: { where: string; handle: string; mentioned: boolean; private?: boolean; called?: string }; replyTo?: { name: string; text: string } },
  ): Promise<void>;
  /** A button pressed: what to say back, briefly, such as "Allowed". With the place it was pressed in and the presser's
   * name, a Stop in a place others are in takes anyone's press there. */
  pressed(gateway: string, press: { from: string; button: string; place?: string; name?: string }): Promise<string>;
  /** For other plugins, such as subagents: the room a session is, a bot's conversation in a place others are in, or
   * null. */
  roomOf(session: string): Promise<{ gateway: string; place: string; bot: string; where: string } | null>;
  /** A plugin's message into a room, such as a subagent's report, which the bot answers in the room's place. It waits
   * for a turn running there. */
  wake(session: string, message: { text: string; label?: string; messageId?: string }): Promise<void>;
};
