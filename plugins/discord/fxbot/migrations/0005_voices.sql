-- Each server channel's webhook, which every bot writes through there, each message with the bot's own name and face
-- (the owner's design, 2026-12-09). A private bot's webhook in a channel walled for it is that channel's now. A
-- webhook's token is sealed with fx.secrets, as voice-<its id>.
alter table walls rename to voices;
alter table voices drop column bot, drop column name, drop column look;
-- The hash of each bot's face on its own channel's webhook, which its messages elsewhere show from Discord's CDN.
alter table webhooks add column avatar text;
-- Each bot's role in each of the app's servers, which an @mention calls it by.
create table roles (
  guild text not null,
  bot text not null,
  id text not null,
  name text not null,
  primary key (guild, bot)
);
-- The Discord bot keeps the face the owner gave it, so the face it wore is no longer kept.
drop table faces;
