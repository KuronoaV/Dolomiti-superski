"""Opening hours of places to eat from OpenStreetMap (ODbL), for the days of this winter: adds `h` and `hy` to docs/data/eat.json.

usage: eat_hours.py OSM.json POIS.json EAT.json      (needs: pip install opening-hours-py)

OSM: Overpass answer with tags, centre and meta of places that have opening_hours. h: rows [first day, last day, weekdays, from, to];
hy: year of the last change or check of the place there. Hours nobody has touched for five years, that cannot be read, that say
nothing for the winter or that are plainly a typing mistake are left out: the app then says that they are not known.
"""
import collections, datetime as dt, json, os, re, sys, unicodedata
from opening_hours import OpeningHours
from geo import dist

OSM, POIS, EAT = sys.argv[1:4]
fold = lambda s: re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower()).strip()
FIRST, LAST = dt.date(2026, 12, 1), dt.date(2027, 5, 5)
days = [FIRST + dt.timedelta(i) for i in range((LAST - FIRST).days + 1)]
clock = lambda m: f"{m // 60:02d}:{m % 60:02d}"


def spans(oh, day):
    """Minutes after midnight of that day; past midnight counts on."""
    zero = dt.datetime.combine(day, dt.time()); out = []
    for a, b, state, _ in oh.intervals(zero, zero + dt.timedelta(days=1)):
        if "open" not in str(state).lower():
            continue
        start = max(0, round((a - zero).total_seconds() / 60)); end = 24 * 60 if b is None else round((b - zero).total_seconds() / 60)
        if start == 0 and end <= 6 * 60:
            continue  # the rest of the evening before
        if end >= 1440:  # how far into the night?
            more = [x for x in oh.intervals(zero + dt.timedelta(days=1), zero + dt.timedelta(days=1, hours=7)) if "open" in str(x[2]).lower() and x[0] <= zero + dt.timedelta(days=1)]
            end = 1440 + (round((more[0][1] - zero).total_seconds() / 60) - 1440 if more and more[0][1] and more[0][1] < zero + dt.timedelta(days=1, hours=6) else 0)
        out.append((start, end))
    return tuple(out)


def mistaken(by, gourmet):
    """Open past six in the morning after ("19:30-16:30"), or a day of less than two hours ("07:00-08:00"): only gourmet restaurants have that."""
    return any(any(a == 0 and 360 < b < 1440 for a, b in s) or s and not gourmet and sum(b - a for a, b in s) < 120 for s in by.values())


def rows(text, gourmet=False):
    oh = OpeningHours(text, country="IT")
    by = {d: spans(oh, d) for d in days}
    if not any(by.values()):
        return None
    if mistaken(by, gourmet):
        return "mistaken"
    # one pattern per weekday for as long as it holds
    out, open_, week = [], {}, [collections.defaultdict(list) for _ in range(7)]
    for d in days:
        week[d.weekday()][by[d]].append(d)
    stable = all(len(w) == 1 for w in week)
    if stable:
        parts = [(FIRST, LAST)]
    else:  # cut where the pattern of some weekday changes for good
        cuts = {FIRST}
        for k in range(7):
            same = [d for d in days if d.weekday() == k]
            for a, b in zip(same, same[1:]):
                if by[a] != by[b]:
                    cuts.add(b)
        cuts = sorted(cuts)
        if len(cuts) > 24:
            return None
        parts = [(a, (cuts[i + 1] if i + 1 < len(cuts) else LAST + dt.timedelta(1)) - dt.timedelta(1)) for i, a in enumerate(cuts)]
    for a, b in parts:
        group = collections.defaultdict(list)
        for i in range(min(7, (b - a).days + 1)):
            d = a + dt.timedelta(i)
            for s in by[d]:
                group[s].append(d.weekday() + 1)
        for (x, y), ds in sorted(group.items()):
            out.append([str(a), str(b), sorted(ds) if len(ds) < 7 else [], clock(x), clock(y)])
    # must say the same as the original on every single day
    for d in days:
        got = sorted((r[3], r[4]) for r in out if r[0] <= str(d) <= r[1] and (not r[2] or d.weekday() + 1 in r[2]))
        if got != sorted((clock(x), clock(y)) for x, y in by[d]):
            return None
    return out if len(out) <= 30 else None


pois, eat = json.load(open(POIS)), json.load(open(EAT)); why = collections.Counter(); taken = set()
for e in eat["places"]:
    e.pop("h", None); e.pop("hy", None)
food = [p for p in pois if "e" in p]
fixes = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "place_fixes.json")))  # OpenStreetMap still has the name from before
before = {(name, *where[1:]): where[0] for where, name in fixes["spelling"]}
for x in json.load(open(OSM))["elements"]:
    t = x["tags"]; p = (x.get("lon") or x["center"]["lon"], x.get("lat") or x["center"]["lat"]); text = t["opening_hours"]
    year = int((t.get("check_date:opening_hours") or t.get("check_date") or x["timestamp"])[:4])
    if year < 2022:
        why["not touched for years"] += 1; continue
    name = {fold(v) for k, v in t.items() if k == "name" or k.startswith("name:") or k == "alt_name"} - {""}
    near = [q for q in food if dist(p, q["p"]) < 80 and name & {fold(q["n"]), *map(fold, (q.get("nm") or {}).values()), fold(before.get((q["n"], *q["p"])))}]
    if not near:
        why["not in the list"] += 1; continue
    if '"' in text or re.search(r"\b(appointment|reservation|prenotazione|anfrage)\b|sunrise|sunset", text):
        why["with a remark"] += 1; continue
    q = min(near, key=lambda q: dist(p, q["p"])); e = eat["places"][q["e"]]
    try:
        r = rows(text, e["t"] == "gourmet")
    except Exception as err:
        why[f"cannot be read ({type(err).__name__})"] += 1; continue
    if not r:
        why["nothing for the winter"] += 1; continue
    if r == "mistaken":
        why["plainly a mistake"] += 1; print("left out:", q["n"], text); continue
    if q["e"] in taken and e["hy"] >= year:
        continue
    taken.add(q["e"]); e["h"] = r; e["hy"] = year; why["used"] += 1
json.dump(eat, open(EAT, "w"), ensure_ascii=False, separators=(",", ":"))
print(dict(why), len(taken), "places with hours,", sum(1 for q in food if "h" in eat["places"][q["e"]] and q.get("d", 9999) <= 250), "of them at the pistes")
