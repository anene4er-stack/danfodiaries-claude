# SQL for managing complimentary Pro

The owner runs these in Supabase: **SQL Editor → New query → paste → Run**. Fill in the
values before sending; never send a query with a placeholder still in it. Explain what
the result means in plain words. All of them touch only `public.pro_grants`, except the
account check, which reads `auth.users` without changing anything.

## See who has complimentary Pro

```sql
select email, coalesce(ends_on::text, 'no end') as pro_until, note, created_at
from public.pro_grants
order by created_at desc;
```

Counts by group (useful straight after an import):

```sql
select split_part(note, ' (', 1) as grant_type, ends_on, count(*) as people
from public.pro_grants
group by 1, 2
order by 1, 2;
```

## Check accounts that existed before email confirmation was on

"Confirm email" was switched on on 2026-12-18. Anyone could sign up with any address
before that, so an account created earlier under a backer's email might not be theirs.

```sql
select g.email, u.created_at as account_created, u.last_sign_in_at
from public.pro_grants g
join auth.users u on lower(u.email) = lower(g.email)
where u.created_at < '2026-12-18'
order by u.created_at;
```

No rows means nothing to check. For each row, the owner should confirm with that person
that the account is theirs (for example, ask them to sign in and say what they see). If it
is not theirs, delete that account in **Authentication → Users**; the grant stays and goes
to whoever next signs up with the address and confirms it.

## Give one person Pro

```sql
insert into public.pro_grants (email, ends_on, note)
values ('person@example.com', '2027-12-31', 'Tester');
```

Use `null` (no quotes) for `ends_on` to give Pro with no end.

## Extend or shorten someone's Pro

```sql
update public.pro_grants
set ends_on = '2028-12-31'
where lower(email) = lower('person@example.com');
```

## End someone's Pro now

Deleting the row is clearest. Pro stops on their next page load.

```sql
delete from public.pro_grants
where lower(email) = lower('person@example.com');
```

## The launch month changed: move every Kickstarter end date

Backer grants were made with an estimated launch month. When the real launch month is
known, move each end date by the same number of months, staying on the last day of the
month. Example: the estimate was June 2027 and the launch is August 2027 (2 months later).

```sql
update public.pro_grants
set ends_on = (date_trunc('month', ends_on) + interval '2 months' + interval '1 month' - interval '1 day')::date
where note like 'Kickstarter:%'
  and ends_on is not null;
```

Change `'2 months'` to the real difference (use a negative number, such as `'-1 months'`,
if the launch is earlier). Lifetime grants (no end date) are not touched. Run it only once
per change: running it twice moves the dates twice. Show the owner the counts query
before and after so they can see the dates moved.

## Remove a whole import by mistake

```sql
delete from public.pro_grants
where note like 'Kickstarter:%'
  and created_at > now() - interval '1 hour';
```

Narrow the `note` and time window to the import being undone, and run the counts query
first so the owner sees what will go.
