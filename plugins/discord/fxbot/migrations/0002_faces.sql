-- The face the Discord bot wears, by the bot's user id, as the look gateways named it: it's sent once for each new
-- look, and again for another bot's token.
create table faces (
  account text primary key,
  look text not null
);
