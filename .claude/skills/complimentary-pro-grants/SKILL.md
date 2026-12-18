---
name: complimentary-pro-grants
description: Give people complimentary (free) Pro in the 7 Laws App by building rows for the Supabase pro_grants table. Turns a Kickstarter backer report into an import file with the right end date for each reward tier, and handles investors, testers and one-off grants, team packs, launch-date changes, extending or ending someone's Pro, and checking who has it. Use whenever the owner shares a backer list, survey export, investor or tester list, or asks to give, comp, extend, end or check free Pro for anyone, even if they don't mention Supabase or pro_grants.
---

# Complimentary Pro grants

## How grants work

The live app (7laws.app) reads `public.pro_grants` in Supabase: `email`, `ends_on` (date)
and `note`. A person signed in with that email has Pro (all 7 laws and reflections)
through the end of `ends_on`; an empty `ends_on` means no end. A paid subscription takes
priority. The code is `src/access.js` and the table is `supabase/pro_grants.sql`, which
the owner has already run. "Confirm email" has been on since 2026-12-18, so a grant
only reaches the person who controls that inbox.

Only the owner can add rows (Table Editor or SQL Editor). From this session you can't
read the table: the public key sees an empty list by design. So your job is to produce
files and queries the owner runs, and to explain the result.

The owner is not technical. Give click-by-click steps in plain words, send files rather
than asking them to edit anything, and say what they should see when it works.

## Kickstarter reward tiers

From the campaign page (Rewards). Pro in the finished app runs from launch (estimated
June 2027), and a grant also switches on Pro in the prototype straight away. End dates
are the last day of the month, counted from the launch month.

| Reward | Pledge | Pro | Ends on (launch June 2027) |
|---|---|---|---|
| Thank you | $5 | none | no grant |
| Early bird founding year | $39 | 12 months | 2028-06-30 |
| Founding year | $59 | 12 months | 2028-06-30 |
| Two founding years | $99 | 24 months | 2029-06-30 |
| Founding Circle | $249 | lifetime | no end |
| Team founding pack | $990 | 10 seats × 12 months | 2028-06-30 each |

If the rewards change, update `TIERS` in `scripts/make_grants.py` and this table together.

## Making grants from a list

1. **Get the list.** Usually Kickstarter's backer report exported as CSV (it has columns
   such as Backer Number, Backer Name, Email, Reward Title, Reward Minimum and Pledged
   Status). Any spreadsheet or pasted list works for investors and testers.
   Emails are personal data: keep the file and outputs in the scratchpad, never commit
   them to the repo, and don't send them to any service except back to the owner.

2. **Run the script** (standard library only):

   ```bash
   S=.claude/skills/complimentary-pro-grants/scripts/make_grants.py
   # Kickstarter backers; pass the real launch month once it is known
   python3 $S kickstarter backers.csv --out <scratchpad>/grants --launch 2027-06 \
     [--team-column "<survey question that collected team emails>"]
   # Everyone on the list gets the same grant
   python3 $S list investors.csv --out <scratchpad>/grants --ends-on none --note "Investor"
   python3 $S list testers.txt --out <scratchpad>/grants --ends-on 2027-03-31 --note "Tester"
   ```

   It writes `pro_grants_import.sql`, `pro_grants_import.csv` and `report.md`, and prints
   the report.

3. **Read the report before sending anything.** It lists who was skipped and why:
   - pledges that were not collected (dropped or errored), which get no Pro;
   - "Thank you" backers, whose reward has no Pro;
   - missing or invalid emails;
   - unknown rewards (ask the owner which tier they mean; don't guess);
   - duplicates (the longer grant is kept).

   For team packs, look in the backer report for a survey column of team emails and pass
   it with `--team-column`. Without one, only the backer's own email gets a seat. Tell
   the owner how many seats are still unnamed. When the names come in, run `list` mode
   with the same end date and a note such as `Kickstarter: Team founding pack seat (backer 412)`.

4. **Send the SQL file** (SendUserFile) and give these steps:
   1. Open Supabase, then **SQL Editor** in the left menu, then **New query**.
   2. Paste everything in the file and click **Run**.
   3. "Success. No rows returned." means it worked. Running it twice is safe.

   The CSV is the alternative for someone who prefers clicking: **Table Editor →
   pro_grants → Insert → Import data from CSV**. If the import complains about an empty
   date, use the SQL file instead.

5. **Afterwards**, send the counts query and the older-accounts check from
   `references/sql.md`, and explain the results. Anyone with an account created before
   2026-12-18 should confirm the account is theirs before relying on the grant.

Summarize for the owner: how many people got Pro, until when, who was skipped and what
(if anything) they need to chase, such as missing team emails or failed pledges.

## Other requests

- **One or a few people:** a single `insert` from `references/sql.md` is simpler than a file.
- **Launch month changed:** use the "move every Kickstarter end date" query in
  `references/sql.md`. It shifts every `Kickstarter:` grant by the same number of months.
- **Extend, shorten, end or list grants:** queries are in `references/sql.md`.
- **"Is it working?"** The person signs in at 7laws.app. The "7 Laws Pro" card under
  their email at the top of the page should say "Complimentary Pro until <date>" (or
  just "Complimentary Pro" with no end), with no subscribe buttons. Don't sign in as them
  yourself. A table check from here (`/rest/v1/pro_grants` with the public key) only proves
  the table exists: it answers `[]` with status 200.
