-- Private bots (docs/_completed/phases/private-channels.md). A private bot keeps what it hears to itself: it saves no
-- team memories, and plugins keep it apart from the other bots. `reads` is another bot whose memories and shared
-- sessions it reads, never the other way. A plugin's session is `shared` when others were there to see it, such as a
-- conversation in a chat app's channel everyone sees.
alter table profiles add column private boolean not null default false;
alter table profiles add column reads text references profiles on delete set null check (reads <> id);
alter table plugin_sessions add column shared boolean not null default false;
