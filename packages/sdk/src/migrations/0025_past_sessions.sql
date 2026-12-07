-- Past sessions (docs/_completed/phases/past-sessions.md). Each of a bot's own chats that ended keeps the provider it ran
-- on, since a session runs only on that provider's agent, and the handoff it began from, so the owner can open it and
-- carry it on. Each session, own or a plugin's, gets a title its bot writes, with how many messages were said in it
-- then, and its newest message then.
create table own_chats (id text primary key, profile_id text not null references profiles on delete cascade,
  provider text not null default '', handoff text, ended_at timestamptz not null default now());
create table session_titles (id text primary key, profile_id text not null references profiles on delete cascade,
  title text not null, said int not null, through bigint not null, written_at timestamptz not null default now());
-- The list counts each session's messages.
create index if not exists messages_profile_session on messages (profile_id, session_id, id);
-- The chats that ended before this, from their messages, as ended at their last one. Their handoffs are gone.
insert into own_chats (id, profile_id, ended_at)
  select m.session_id, m.profile_id, max(m.created_at) from messages m join profiles p on p.id = m.profile_id
  where m.session_id is not null and m.session_id is distinct from p.session_id and m.session_id not in (select id from plugin_sessions)
  group by m.session_id, m.profile_id
  on conflict (id) do nothing;
-- Each one's provider, from the agent its first input names, `p-<provider id>`, in the first step the World stored for it.
-- One from before fxbot 0.4.0 names the agent "fxbot", which no longer runs, and keeps no provider: it opens to read.
do $$ begin
  if to_regclass('workflow.workflow_events') is not null then
    execute $q$update own_chats o set provider = coalesce((select substring(encode(e.payload_cbor, 'escape') from '"agent":"p-([A-Za-z0-9._-]{1,63})"')
      from workflow.workflow_events e where e.run_id = o.id and e.type = 'step_created' order by e.created_at, e.id limit 1), '')$q$;
  end if;
end $$;
