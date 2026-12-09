-- Each server channel walled for a private bot (docs/_completed/phases/private-channels.md), and the webhook it writes
-- through there, with its name and face: the name and look the webhook was last given. The token is sealed with
-- fx.secrets, as wall-<the webhook's id>.
create table walls (
  channel text primary key,
  bot text not null,
  id text not null,
  name text not null,
  look text
);
