-- 7 Laws App: History and the daily reflection limit.
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again; it only creates what is missing and replaces the function and policies.

-- 1. Saved assessments and reflections, one row each.
create table if not exists public.history_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  law text not null check (law in ('correspondence', 'proportionality', 'cultivation', 'compensation', 'reciprocity', 'rhythm', 'polarity')),
  kind text not null check (kind in ('assessment', 'reflection')),
  title text check (char_length(title) <= 300),
  input jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists history_entries_user_created on public.history_entries (user_id, created_at desc);

-- Each person can see, add and delete only their own rows. Nobody can edit a saved row.
alter table public.history_entries enable row level security;
drop policy if exists "history: read own" on public.history_entries;
drop policy if exists "history: add own" on public.history_entries;
drop policy if exists "history: delete own" on public.history_entries;
create policy "history: read own" on public.history_entries for select to authenticated using (user_id = auth.uid());
create policy "history: add own" on public.history_entries for insert to authenticated with check (user_id = auth.uid());
create policy "history: delete own" on public.history_entries for delete to authenticated using (user_id = auth.uid());
revoke all on public.history_entries from anon;
grant select, insert, delete on public.history_entries to authenticated;

-- 2. How many reflections each person has used each day (UTC).
-- People can read their own count but not change it; only claim_reflection below changes it,
-- so deleting history does not give reflections back.
create table if not exists public.reflection_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);
alter table public.reflection_usage enable row level security;
drop policy if exists "usage: read own" on public.reflection_usage;
create policy "usage: read own" on public.reflection_usage for select to authenticated using (user_id = auth.uid());
revoke all on public.reflection_usage from anon, authenticated;
grant select on public.reflection_usage to authenticated;

-- Counts one reflection for the signed-in person if they are under the limit.
-- Returns true when the reflection may go ahead, false when today's limit is reached.
create or replace function public.claim_reflection(p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  n integer;
begin
  if uid is null or p_limit is null or p_limit < 1 then
    return false;
  end if;
  insert into public.reflection_usage as u (user_id, day, count)
  values (uid, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set count = u.count + 1
    where u.count < least(p_limit, 100)
  returning u.count into n;
  return n is not null;
end;
$$;
revoke all on function public.claim_reflection(integer) from public, anon;
grant execute on function public.claim_reflection(integer) to authenticated;
