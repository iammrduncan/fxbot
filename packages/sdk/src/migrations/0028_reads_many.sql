-- A private bot reads any number of other bots, private ones too, never the other way (owner, 2026-12-09). Each bot it
-- read before stays the one it reads. 0027's reference and check on reads go, by whatever names Postgres gave them.
do $$
declare
  c text;
begin
  for c in select conname from pg_constraint where conrelid = 'profiles'::regclass and contype in ('c', 'f') and pg_get_constraintdef(oid) ~ '\mreads\M' loop
    execute format('alter table profiles drop constraint %I', c);
  end loop;
end $$;
alter table profiles alter column reads type text[] using case when reads is null then '{}'::text[] else array[reads] end;
alter table profiles alter column reads set default '{}';
alter table profiles alter column reads set not null;
