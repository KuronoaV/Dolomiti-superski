"""Build docs/data/stays.gz: hotels, guest houses and house numbers near the lifts (OpenStreetMap, ODbL), so that a place can be found by its address without asking anybody.

usage: build_stays.py OSMDIR SKI.json POIS.json OUTDIR     (OSMDIR: stay.json and address.json from fetch_osm.py, more.json from more_places.py)

{ towns: [name], stays: [[name, town, lon, lat, address]], streets: [[name, town, lon, lat, "12 14a 16", [dx, dy, dx, dy, ...]]] }; places in hundred-thousandths of a degree, those of the numbers from the one before.
"""
import collections, gzip, json, math, re, sys, unicodedata

DIR, SKI, POIS, OUT = sys.argv[1:5]
STAY, ADDRESS = 8000, 4500  # metres from the closest lift
ski = json.load(open(SKI)); pois = json.load(open(POIS))
metres = lambda a, b: math.hypot((a[0] - b[0]) * 76500, (a[1] - b[1]) * 111195)
ends = [(n[0] / 1e5, n[1] / 1e5) for n in ski["nodes"]]
grid = collections.defaultdict(list)
for q in ends: grid[int(q[0] * 13), int(q[1] * 18)].append(q)
def near(p, most):
    x, y = int(p[0] * 13), int(p[1] * 18)  # cells of about six kilometres
    return any(metres(p, q) < most for i in range(-2, 3) for j in range(-2, 3) for q in grid[x + i, y + j])
places = [(o["p"], o["n"]) for o in pois if o["k"] in ("town", "hamlet")]
def village(p):
    d, n = min((metres(p, q), n) for q, n in places)
    return n if d < 5000 else ""
at = lambda x: (x["lon"], x["lat"]) if "lon" in x else (x["center"]["lon"], x["center"]["lat"])
tidy = lambda s: re.sub(r"\s+", " ", s or "").strip()
towns, no = [], {}
def town(p, tags):
    n = tidy(tags.get("addr:city")); v = village(p); n = v if n.lower() in v.lower() else f"{v}|{n}"  # the place on the map, and what the address calls it
    if n not in no: no[n] = len(towns); towns.append(n)
    return no[n]
r5 = lambda p: (round(p[0] * 1e5), round(p[1] * 1e5))
els = lambda f: [x for x in json.load(open(f"{DIR}/{f}.json"))["elements"] if "tags" in x and ("lon" in x or "center" in x)]

stays, seen = [], set()
for x in els("stay"):
    t, p = x["tags"], at(x); n = tidy(t["name"])
    key = (n.lower(), round(p[0], 3), round(p[1], 3))
    if key in seen or not near(p, STAY): continue
    seen.add(key); stays.append([n, town(p, t), *r5(p), tidy(f"{t.get('addr:street', '')} {t.get('addr:housenumber', '')}")])
for x in json.load(open(f"{DIR}/more.json")):  # what OpenStreetMap does not have, from more_places.py
    if near(x["p"], STAY) and not re.search(r"@|https?:|\+39", x["n"] + x["a"]): stays.append([x["n"], town(x["p"], {"addr:city": x["c"].split("/")[0].split(" - ")[0]}), *r5(x["p"]), tidy(x["a"])])
NOT = re.compile(r"\bs\.?r\.?l\b|cabinovia|funivia|seggiovia|seilbahn|\blift\b|\bunion hotels\b", re.I)  # companies and lifts
stays = sorted(s for s in stays if re.search(r"[^\W\d_]{2}", s[0]) and not NOT.search(s[0]) and not re.search(r"@|https?:|\+39", s[0] + s[4]))
plain = lambda s: re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFD", s.lower().replace("ß", "ss")).encode("ascii", "ignore").decode()).strip()
kept = collections.defaultdict(list)
for s in sorted(stays, key=lambda s: not re.search(r"\d", s[4])):  # one house, two entries: the one with an address stays
    q = (s[2] / 1e5, s[3] / 1e5)
    if all(metres(q, (o[2] / 1e5, o[3] / 1e5)) > 1200 for o in kept[plain(s[0])]): kept[plain(s[0])].append(s)
stays = sorted(s for l in kept.values() for s in l)
streets = collections.defaultdict(dict)
for x in els("address"):
    t, p = x["tags"], at(x)
    if not near(p, ADDRESS): continue
    for n in re.split(r"[;,]", t["addr:housenumber"]):
        n = re.sub(r"[^0-9a-z]", "", n.lower())
        if n and len(n) < 7: streets[tidy(t["addr:street"]), town(p, t)].setdefault(n, r5(p))
rows, total = [], 0
for (s, w), nums in sorted(streets.items()):
    x0 = y0 = None; d = []; names = sorted(nums, key=lambda n: (int(re.match(r"\d*", n)[0] or 0), n))
    for n in names:
        x, y = nums[n]
        if x0 is None: first = (x, y)
        else: d += [x - x0, y - y0]
        x0, y0 = x, y
    rows.append([s, w, *first, " ".join(names), d]); total += len(names)
raw = json.dumps({"towns": towns, "stays": stays, "streets": rows}, ensure_ascii=False, separators=(",", ":")).encode()
open(f"{OUT}/stays.gz", "wb").write(gzip.compress(raw, 9, mtime=0))
print(len(stays), "places to stay,", len(rows), "streets,", total, "numbers,", len(towns), "towns,", len(raw), "bytes,", len(gzip.compress(raw, 9)), "packed")
