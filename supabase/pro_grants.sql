-- Run in Supabase SQL Editor.
-- Complimentary Pro for Kickstarter backers, investors and testers, granted by email address.
-- A person whose account uses one of these emails gets Pro until the end of ends_on
-- (no ends_on: no end), whether they create the account before or after the row is added.
-- Rows are added by the owner in the Supabase dashboard; signed-in users can only read the
-- rows for their own email, and nobody can add or change rows from the app.
--
-- Keep "Confirm email" on (Authentication > Sign In / Providers > Email). Otherwise anyone
-- could create an account with a backer's email address and receive their Pro.
create table if not exists public.pro_grants (
  id bigint generated always as identity primary key,
  email text not null,
  ends_on date,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists pro_grants_email_idx on public.pro_grants (lower(email));

alter table public.pro_grants enable row level security;

drop policy if exists "Users can read grants for their own email" on public.pro_grants;
create policy "Users can read grants for their own email"
  on public.pro_grants for select
  to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

revoke insert, update, delete on public.pro_grants from anon, authenticated;

-- Examples (run separately, with real addresses):
--   insert into public.pro_grants (email, ends_on, note) values
--     ('backer@example.com', '2028-06-30', 'Kickstarter: Early bird founding year'),
--     ('investor@example.com', null, 'Investor');
-- Or use Table Editor > pro_grants > Insert, or import a CSV with the columns email, ends_on, note.
