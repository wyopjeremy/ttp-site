#!/usr/bin/env python3
"""Speed-to-lead block for setter rep pages.

Usage: python3 tools/speed_to_lead.py CALLS.json CONTACTS.json [--asof YYYY-MM-DD] [--days 30]

CALLS.json    list of PowerTutor call messages (export-messages-by-location, channel=Call):
              needs id, contactId, dateAdded (ISO), direction, userId
CONTACTS.json list of PowerTutor contacts (search-contacts-advanced): needs id, dateAdded, source, tags

A lead = a funnel opt-in ("landing page lead" tag or a funnel source) that came in during a setter's
shift (weekdays, Eastern): Christie 9-1, Laura 1-5, Jessica 5-9. Holidays in HOLIDAYS are off.
Credit goes only to the setter whose shift it landed in; their first outbound call after opt-in counts.
Rewrites the block between <!--STL--> and <!--/STL--> on each setter page (inserts it after the
"Numbers vs target" section the first time).
"""
import json, sys, re, argparse
from datetime import datetime, date, timedelta
from zoneinfo import ZoneInfo
from pathlib import Path

ET = ZoneInfo("America/Indiana/Indianapolis")
SETTERS = {  # name: (user id, shift start, shift end, page dir)
    "Christie": ("2C6GqOdkXrUAqD49duwO", 9, 13, "r/kI4zydd8pvYr-christie"),
    "Laura":    ("HrtJdxhOSkZv5XSKE3T3", 13, 17, "r/KUIhyXnc5hQE-laura"),
    "Jessica":  ("aQfuGZQpTn2gFfe2PxtF", 17, 21, "r/JnI2VZ7E8Yt9-jessica"),
}
TARGETS = [("Same day", "sd", 90), ("Within the hour", "h1", 75), ("Within 15 min", "m15", 50)]
HOLIDAYS = {date(2026, 11, 26), date(2026, 12, 25), date(2027, 1, 1)}
FUNNEL = {"6 Figures in 6 Months - Direct Offer VSL Oct 2026 - Opt Booked Call", "VSL Apr 2026 Replace Teacher Salary",
          "Tutoring Income Calculator - Earnings", "WYOP Webinar Registration", "6 Figs in 6 Months Funnel",
          "Replace Your Teacher Salary in 90 Days", "Accelerator Application",
          "Tutoring Income Calculator - Earnings - Resources", "Home - Claim 5 Step Guide"}

def p(s): return datetime.fromisoformat(s.replace("Z", "+00:00"))

def owner(t):
    l = t.astimezone(ET)
    if l.weekday() >= 5 or l.date() in HOLIDAYS: return None
    for n, (_, a, b, _) in SETTERS.items():
        if a <= l.hour < b: return n
    return None

def compute(calls, contacts, start, end):
    first = {}
    for c in calls:
        if c.get("direction") != "outbound" or not c.get("userId"): continue
        first.setdefault((c["contactId"], c["userId"]), []).append(p(c["dateAdded"]))
    res = {n: {"n": 0, "sd": 0, "h1": 0, "m15": 0} for n in SETTERS}
    for c in contacts:
        if not ("landing page lead" in (c.get("tags") or []) or c.get("source") in FUNNEL): continue
        t = p(c["dateAdded"]); d = t.astimezone(ET).date()
        if not (start <= d <= end): continue
        n = owner(t)
        if not n: continue
        r = res[n]; r["n"] += 1
        ts = [x for x in first.get((c["id"], SETTERS[n][0]), []) if x >= t]
        if not ts: continue
        f = min(ts); m = (f - t).total_seconds() / 60
        if f.astimezone(ET).date() == d: r["sd"] += 1
        if m <= 60: r["h1"] += 1
        if m <= 15: r["m15"] += 1
    return res

def pct(a, b): return round(100 * a / b) if b else 0
def cls(v, g): return "ok" if v >= g else "warn" if v >= g * 0.67 else "bad"

def block(r, wk, start, end, asof):
    rings = ""
    for label, k, goal in TARGETS:
        v = pct(r[k], r["n"]); c = cls(v, goal)
        wv = f"{pct(wk[k], wk['n'])}%" if wk["n"] else "–"
        rings += (f'<div class="stl-r {c}"><div class="rg"><div class="ring" style="--p:{v};--t:{goal}"><span>{v}%</span><em></em></div>'
                  f'<div class="rl">{label}</div><div class="rt">Goal {goal}% · {r[k]} of {r["n"]}</div>'
                  f'<div class="stl-w">Last 7 days {wv}</div></div></div>')
    return (f'<!--STL--><section class="card stl"><div class="chip">Speed to lead</div><h2>Every lead on your shift, called fast</h2>'
            f'<p class="h2s">{r["n"]} leads came in during your shift in the last 30 days ({start:%b %-d} – {end:%b %-d}). '
            f'Counts only your own first call after they opted in. Updated {asof:%a %b %-d}.</p>'
            f'<style>.stl .stl-g{{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:18px;margin-top:6px}}'
            f'.stl-r{{border:1px solid var(--line);border-radius:16px;padding:20px 10px 16px;display:flex;justify-content:center}}'
            f'.stl-r.ok .ring{{background:conic-gradient(var(--ok) calc(var(--p)*1%),var(--line) 0)}}'
            f'.stl-r.warn .ring{{background:conic-gradient(var(--warn) calc(var(--p)*1%),var(--line) 0)}}'
            f'.stl-r.bad .ring{{background:conic-gradient(var(--bad) calc(var(--p)*1%),var(--line) 0)}}'
            f'.stl-r.ok .ring span{{color:var(--ok)}}.stl-r.warn .ring span{{color:var(--warn)}}.stl-r.bad .ring span{{color:var(--bad)}}'
            f'.stl-r .rl{{margin-top:6px}}.stl .ring em{{background:conic-gradient(transparent calc(var(--t)*1% - 1.2%),var(--fg) calc(var(--t)*1% - 1.2%) calc(var(--t)*1% + 1.2%),transparent 0)}}.stl-w{{font-size:12px;color:var(--mut);border-top:1px dashed var(--line);padding-top:6px;margin-top:4px}}</style>'
            f'<div class="stl-g">{rings}</div>'
            f'<div class="legend"><span><i></i>The tick on each ring is the goal.</span><span style="color:var(--ok)">● at goal</span>'
            f'<span style="color:var(--warn)">● close</span><span style="color:var(--bad)">● behind</span></div></section><!--/STL-->')

def inject(html, blk):
    if "<!--STL-->" in html:
        return re.sub(r"<!--STL-->.*?<!--/STL-->", lambda m: blk, html, count=1, flags=re.S)
    m = re.search(r'<section class="card"><div class="chip">Numbers vs target</div>.*?</section>', html, flags=re.S)
    if not m: raise SystemExit("Numbers vs target section not found")
    return html[:m.end()] + blk + html[m.end():]

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("calls"); ap.add_argument("contacts")
    ap.add_argument("--asof"); ap.add_argument("--days", type=int, default=30); ap.add_argument("--site", default=".")
    a = ap.parse_args()
    asof = date.fromisoformat(a.asof) if a.asof else datetime.now(ET).date()
    end = asof - timedelta(days=1)  # through yesterday, so today's open leads don't count against them
    start = end - timedelta(days=a.days - 1)
    wk_start = end - timedelta(days=6)
    calls = json.load(open(a.calls)); contacts = json.load(open(a.contacts))
    res = compute(calls, contacts, start, end); wk = compute(calls, contacts, wk_start, end)
    for n, (_, _, _, d) in SETTERS.items():
        f = Path(a.site) / d / "index.html"
        f.write_text(inject(f.read_text(), block(res[n], wk[n], start, end, asof)))
        r = res[n]
        print(n, r["n"], "leads |", " | ".join(f"{l} {pct(r[k], r['n'])}%" for l, k, _ in TARGETS))
