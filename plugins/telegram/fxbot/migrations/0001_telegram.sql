-- Each bot's Telegram contact: a bot of the owner's that the main bot made, once they confirmed it in Telegram. Until
-- then, telegram_id is null, and asked_at says when the main chat asked for it. photo is the newest JPG of the bot's
-- face that gateways gave. Each contact's token is kept sealed with fx.secrets, by its Telegram id.
create table contacts (
  bot text primary key,
  telegram_id text unique,
  username text,
  name text not null,
  photo bytea,
  asked_at timestamptz
);
