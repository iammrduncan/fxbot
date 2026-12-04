-- Each bot's channel in the owner's server, and the webhook it speaks through there, with its own name and face. The
-- webhook's token is kept sealed with fx.secrets, by the webhook's id.
create table webhooks (
  bot text primary key,
  channel text not null,
  id text not null
);

-- The newest message handed on from each place, so after a new session the messages missed since are read once.
create table seen (
  channel text primary key,
  message_id text not null
);
