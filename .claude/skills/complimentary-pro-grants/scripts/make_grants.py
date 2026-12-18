#!/usr/bin/env python3
"""Build complimentary Pro grants for the 7 Laws App (Supabase table public.pro_grants).

Two modes:

  kickstarter  A Kickstarter backer report (CSV). Each backer's reward tier decides how long
               their Pro lasts, counted from the launch month of the finished app.
      python3 make_grants.py kickstarter backers.csv --out DIR [--launch 2027-06]
              [--team-column "Header of the survey question with team emails"]

  list         Any list of people who all get the same grant (investors, testers, friends):
               a CSV with an email column (optional ends_on and note columns) or plain text
               with email addresses anywhere in it ("-" reads standard input).
      python3 make_grants.py list people.csv --out DIR --ends-on 2027-03-31|none --note "Tester"

Writes three files to DIR:
  pro_grants_import.sql  paste into Supabase > SQL Editor > Run (safe to run twice)
  pro_grants_import.csv  the same rows for Table Editor > pro_grants > Import data from CSV
  report.md              what was included, what was skipped and why, and what to ask the owner

Only the Python standard library is used.
"""
import argparse
import calendar
import csv
import datetime as dt
import io
import os
import re
import sys

# Reward tiers on the Kickstarter campaign page. months: None = no end (lifetime), 0 = no Pro.
# seats: how many Pro memberships the reward includes. Order matters for matching by title:
# longer, more specific titles first, so "Early bird founding year" never matches "Founding year".
TIERS = [
    {"title": "Early bird founding year", "price": 39, "months": 12, "seats": 1},
    {"title": "Two founding years", "price": 99, "months": 24, "seats": 1},
    {"title": "Team founding pack", "price": 990, "months": 12, "seats": 10},
    {"title": "Founding Circle", "price": 249, "months": None, "seats": 1},
    {"title": "Founding year", "price": 59, "months": 12, "seats": 1},
    {"title": "Thank you", "price": 5, "months": 0, "seats": 0},
]

EMAIL_RE = re.compile(r"[A-Za-z0-9.!#$%&*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
GOOD_STATUS = {"collected"}


def norm(s):
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def find_col(headers, exact, contains=(), exclude=()):
    low = {norm(h): h for h in headers}
    for e in exact:
        if e in low and low[e] not in exclude:
            return low[e]
    for h in headers:
        if h in exclude:
            continue
        if any(c in norm(h) for c in contains):
            return h
    return None


def one_email(text):
    """The single email in a cell, or None if there is none or more than one."""
    found = EMAIL_RE.findall(text or "")
    found = list(dict.fromkeys(e.lower() for e in found))
    return found[0] if len(found) == 1 else None


def all_emails(text):
    return list(dict.fromkeys(e.lower() for e in EMAIL_RE.findall(text or "")))


def month_end(launch, months):
    y, m = launch
    m2 = m + months
    y2 = y + (m2 - 1) // 12
    m2 = (m2 - 1) % 12 + 1
    return dt.date(y2, m2, calendar.monthrange(y2, m2)[1])


def parse_launch(s):
    m = re.fullmatch(r"(\d{4})-(\d{1,2})(?:-\d{1,2})?", s.strip())
    if not m or not 1 <= int(m.group(2)) <= 12:
        sys.exit(f"--launch must look like 2027-06, got {s!r}")
    return int(m.group(1)), int(m.group(2))


def parse_date(s):
    s = (s or "").strip()
    if s.lower() in ("", "none", "null", "never", "lifetime"):
        return None
    try:
        return dt.date.fromisoformat(s)
    except ValueError:
        sys.exit(f"Dates must look like 2028-06-30 (or 'none' for no end), got {s!r}")


def match_tier(title, minimum):
    t = norm(title)
    if t:
        for tier in TIERS:
            if t == norm(tier["title"]):
                return tier, "title"
        for tier in TIERS:
            if norm(tier["title"]) in t:
                return tier, "title"
    if minimum:
        try:
            value = float(re.sub(r"[^0-9.]", "", minimum))
        except ValueError:
            value = None
        for tier in TIERS:
            if value is not None and abs(value - tier["price"]) < 0.01:
                return tier, "reward minimum"
    return None, None


def read_csv(path):
    raw = sys.stdin.read() if path == "-" else open(path, encoding="utf-8-sig", newline="").read()
    rows = list(csv.DictReader(io.StringIO(raw)))
    return rows, (list(rows[0].keys()) if rows else []), raw


def later(a, b):
    """The longer of two end dates; None (no end) beats any date."""
    if a is None or b is None:
        return None
    return max(a, b)


class Grants:
    def __init__(self):
        self.by_email = {}
        self.duplicates = []

    def add(self, email, ends_on, note, where):
        if email in self.by_email:
            old = self.by_email[email]
            keep = later(old["ends_on"], ends_on)
            self.duplicates.append(f"{email}: {old['where']} and {where}; kept the longer grant "
                                   f"({fmt(keep)})")
            if keep != old["ends_on"]:
                old.update(ends_on=ends_on, note=note, where=where)
            return
        self.by_email[email] = {"email": email, "ends_on": ends_on, "note": note, "where": where}

    def rows(self):
        return list(self.by_email.values())


def fmt(d):
    return d.isoformat() if d else "no end"


def sql_str(s):
    return "null" if s is None else "'" + str(s).replace("'", "''") + "'"


def write_outputs(out, rows, header_lines):
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "pro_grants_import.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["email", "ends_on", "note"])
        for r in rows:
            w.writerow([r["email"], r["ends_on"].isoformat() if r["ends_on"] else "", r["note"]])
    values = ",\n".join(
        f"  ({sql_str(r['email'])}, {sql_str(r['ends_on'].isoformat() if r['ends_on'] else None)}, "
        f"{sql_str(r['note'])})" for r in rows)
    sql = "\n".join(header_lines) + f"""
-- Paste all of this into Supabase > SQL Editor > New query, then click Run.
-- Expected result: "Success. No rows returned." Safe to run twice: a person who already
-- has a grant with the same end date is skipped.
insert into public.pro_grants (email, ends_on, note)
select v.email, v.ends_on::date, v.note
from (values
{values}
) as v(email, ends_on, note)
where not exists (
  select 1 from public.pro_grants g
  where lower(g.email) = lower(v.email)
    and g.ends_on is not distinct from v.ends_on::date
);
"""
    with open(os.path.join(out, "pro_grants_import.sql"), "w", encoding="utf-8") as f:
        f.write(sql)


def kickstarter(args):
    rows, headers, _ = read_csv(args.input)
    if not rows:
        sys.exit("The file has no rows.")
    launch = parse_launch(args.launch)
    team_col = None
    if args.team_column:
        team_col = next((h for h in headers if norm(h) == norm(args.team_column)), None)
        if not team_col:
            sys.exit(f"No column named {args.team_column!r}. Columns: {headers}")
    email_col = find_col(headers, ["email", "backer email", "email address", "e-mail"], ["email"],
                         exclude=[team_col] if team_col else [])
    name_col = find_col(headers, ["backer name", "name"], ["name"])
    title_col = find_col(headers, ["reward title", "reward", "reward name", "tier"], ["reward title"])
    min_col = find_col(headers, ["reward minimum", "reward minimum amount"], ["reward minimum"])
    status_col = find_col(headers, ["pledged status", "pledge status", "status"], ["status"])
    num_col = find_col(headers, ["backer number", "backer #", "backer id", "backer uid"], ["backer number"])
    if not email_col:
        sys.exit(f"Could not find an email column. Columns: {headers}")
    if not title_col and not min_col:
        sys.exit(f"Could not find a reward column (Reward Title or Reward Minimum). Columns: {headers}")

    grants = Grants()
    skipped, notes, team = [], [], []
    tier_counts = {}
    if not status_col:
        notes.append("No pledge status column, so every row was treated as paid. Check that the "
                     "export only holds collected pledges.")
    for i, r in enumerate(rows, start=2):
        who = (r.get(name_col) or "").strip() if name_col else ""
        num = (r.get(num_col) or "").strip() if num_col else ""
        label = f"row {i}" + (f" (backer {num})" if num else "") + (f" {who}" if who else "")
        status = norm(r.get(status_col)) if status_col else "collected"
        if status not in GOOD_STATUS:
            skipped.append(f"{label}: pledge status is '{status or 'blank'}', not collected")
            continue
        tier, how = match_tier(r.get(title_col) if title_col else "", r.get(min_col) if min_col else "")
        if not tier:
            skipped.append(f"{label}: unknown reward '{(r.get(title_col) or '').strip() or r.get(min_col)}'; "
                           "ask the owner which tier it is")
            continue
        if how != "title":
            notes.append(f"{label}: tier '{tier['title']}' worked out from the reward minimum")
        tier_counts[tier["title"]] = tier_counts.get(tier["title"], 0) + 1
        if tier["months"] == 0:
            skipped.append(f"{label}: '{tier['title']}' reward has no Pro")
            continue
        email = one_email(r.get(email_col))
        if not email:
            skipped.append(f"{label}: no valid email ('{(r.get(email_col) or '').strip()}')")
            continue
        ends_on = None if tier["months"] is None else month_end(launch, tier["months"])
        ref = f"backer {num}" if num else (who or email)
        if tier["seats"] > 1:
            named = all_emails(r.get(team_col)) if team_col else []
            seats = named[: tier["seats"]] if named else [email]
            extra = len(named) - tier["seats"] if len(named) > tier["seats"] else 0
            for e in seats:
                grants.add(e, ends_on, f"Kickstarter: {tier['title']} seat ({ref})", label)
            team.append(f"{label}: {len(seats)} of {tier['seats']} seats named"
                        + (" (only the backer's own email so far)" if not named else "")
                        + (f"; {extra} extra email(s) left out" if extra else ""))
        else:
            grants.add(email, ends_on, f"Kickstarter: {tier['title']} ({ref})", label)

    out_rows = grants.rows()
    header = [f"-- 7 Laws App: complimentary Pro for Kickstarter backers ({len(out_rows)} people).",
              f"-- Pro runs to the end of the month, counted from a launch in {launch[0]}-{launch[1]:02d}."]
    write_outputs(args.out, out_rows, header)

    lines = ["# Complimentary Pro: Kickstarter backers", "",
             f"Source: {os.path.basename(args.input)} ({len(rows)} rows). Launch month used: "
             f"{launch[0]}-{launch[1]:02d}.", "",
             f"**{len(out_rows)} people get Pro.**", "", "| Tier | Paid backers | Pro until |", "|---|---|---|"]
    for tier in sorted(TIERS, key=lambda t: t["price"]):
        if tier["title"] in tier_counts:
            until = ("no Pro" if tier["months"] == 0 else "no end" if tier["months"] is None
                     else month_end(launch, tier["months"]).isoformat())
            lines.append(f"| {tier['title']} | {tier_counts[tier['title']]} | {until} |")
    report(lines, skipped, grants.duplicates, team, notes, args.out)


def plain_list(args):
    default_end = parse_date(args.ends_on)
    if not args.note:
        sys.exit("--note is required in list mode, for example --note \"Investor\"")
    raw = sys.stdin.read() if args.input == "-" else open(args.input, encoding="utf-8-sig").read()
    grants = Grants()
    skipped = []
    first = raw.splitlines()[0] if raw.strip() else ""
    is_csv = bool(re.search(r"(?i)\bemail\b", first)) and ("," in first or "\t" in first)
    if is_csv:
        rows = list(csv.DictReader(io.StringIO(raw), dialect="excel-tab" if "\t" in first else "excel"))
        headers = list(rows[0].keys()) if rows else []
        email_col = find_col(headers, ["email", "email address", "e-mail"], ["email"])
        end_col = find_col(headers, ["ends_on", "ends on", "end date", "until"], ["ends"])
        note_col = find_col(headers, ["note", "notes"], [])
        name_col = find_col(headers, ["name", "full name"], ["name"])
        for i, r in enumerate(rows, start=2):
            email = one_email(r.get(email_col))
            label = f"row {i}" + (f" {r.get(name_col).strip()}" if name_col and r.get(name_col) else "")
            if not email:
                skipped.append(f"{label}: no valid email ('{(r.get(email_col) or '').strip()}')")
                continue
            end = parse_date(r.get(end_col)) if end_col and (r.get(end_col) or "").strip() else default_end
            note = (r.get(note_col) or "").strip() if note_col else ""
            grants.add(email, end, note or args.note, label)
    else:
        for n, line in enumerate(raw.splitlines(), start=1):
            for email in EMAIL_RE.findall(line):  # not de-duplicated, so repeats are reported
                grants.add(email.lower(), default_end, args.note, f"line {n}")
            if line.strip() and not all_emails(line) and "@" in line:
                skipped.append(f"line {n}: no valid email in '{line.strip()}'")
    out_rows = grants.rows()
    write_outputs(args.out, out_rows, [f"-- 7 Laws App: complimentary Pro, {args.note} ({len(out_rows)} people)."])
    until = f"until {default_end.isoformat()}" if default_end else "with no end date"
    lines = ["# Complimentary Pro: " + args.note, "", f"**{len(out_rows)} people get Pro**, {until}"
             + (" (or the date given for them in the list)." if is_csv else "."), ""]
    report(lines, skipped, grants.duplicates, [], [], args.out)


def report(lines, skipped, duplicates, team, notes, out):
    def section(title, items):
        if items:
            lines.extend(["", f"## {title} ({len(items)})", ""] + [f"- {x}" for x in items])
    section("Skipped", skipped)
    section("Team packs", team)
    section("Duplicates merged", duplicates)
    section("Notes", notes)
    lines.extend(["", "Files: pro_grants_import.sql (SQL Editor) and pro_grants_import.csv (Table Editor import)."])
    text = "\n".join(lines) + "\n"
    with open(os.path.join(out, "report.md"), "w", encoding="utf-8") as f:
        f.write(text)
    print(text)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="mode", required=True)
    k = sub.add_parser("kickstarter", help="a Kickstarter backer report CSV")
    k.add_argument("input")
    k.add_argument("--out", required=True)
    k.add_argument("--launch", default="2027-06", help="launch month of the finished app (default 2027-06)")
    k.add_argument("--team-column", help="survey column holding team pack member emails")
    k.set_defaults(func=kickstarter)
    l = sub.add_parser("list", help="any list of people who get the same grant")
    l.add_argument("input")
    l.add_argument("--out", required=True)
    l.add_argument("--ends-on", required=True, help="last day of Pro, YYYY-MM-DD, or 'none' for no end")
    l.add_argument("--note", required=True)
    l.set_defaults(func=plain_list)
    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
