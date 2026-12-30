"""Build the ski network (docs/data/ski.json) from OpenStreetMap, terrain and official lift data.

Rules that matter for safety:
* Pistes run only in their mapped direction, which is checked against the terrain model.
* Two-way travel exists only on near-level pieces explicitly tagged oneway=no or mapped as connections.
* Lifts run bottom to top. Riding down needs an explicit oneway=no in OpenStreetMap.
* Freeride, ungroomed, closed and abandoned ways are never used for directions.
* Small mapping gaps are bridged by short links that are kept as separate, visible steps.
"""
import collections, json, math, os, re, sys, unicodedata
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
import shapes
from geo import Dem, dist, xy, lonlat
from region import inside
import corrections as fix
import names as naming

OSM, DEMDIR, DSS, OUT, REPORT, HOURS_DATE = sys.argv[1:7]
LIFT_TYPES = {"chair_lift", "gondola", "cable_car", "mixed_lift", "platter", "t-bar", "drag_lift", "j-bar", "rope_tow", "magic_carpet"}
DIFF = {"novice": 1, "easy": 1, "intermediate": 2, "advanced": 3, "expert": 3}  # 1 blue, 2 red, 3 black, 0 unknown
FALLBACK_SPEED = {"gondola": 4.5, "cable_car": 7.0, "funicular": 7.0, "chair_lift": 2.0, "mixed_lift": 4.5,
                  "platter": 2.0, "t-bar": 2.0, "drag_lift": 2.0, "j-bar": 2.0, "rope_tow": 1.2, "magic_carpet": 0.7}
SEASON = ("2026-12-01", "2027-05-05")
report = collections.defaultdict(list)
dem = Dem(DEMDIR)

# ---------------------------------------------------------------- load
raw = json.load(open(OSM))
NODE, NT, WAY, REL = {}, {}, {}, {}
for e in raw["elements"]:
    if e["type"] == "node":
        NODE[e["id"]] = (e["lon"], e["lat"])
        if "tags" in e:
            NT[e["id"]] = e["tags"]
    elif e["type"] == "way":
        if e["id"] not in WAY or "tags" in e:
            WAY[e["id"]] = e
    elif e["id"] not in REL or "tags" in e:
        REL[e["id"]] = e
# corrections found by reading the whole map against the operators' maps, official records and aerial photos: see corrections.py
def vertex(way, p, reach=3):
    """Position of the point of a way that lies at p."""
    k = min(range(len(WAY[way]["nodes"])), key=lambda k: dist(NODE[WAY[way]["nodes"][k]], p))
    assert dist(NODE[WAY[way]["nodes"][k]], p) < reach, f"way {way} has changed near {p}, check the correction again"
    return k


for i in fix.REMOVED:
    WAY.pop(i, None)
low, high, at, t1, t2 = fix.LIFT_CUT
k = vertex(low, at)
NT.pop(WAY[high]["nodes"][0], None)  # the old middle station
WAY[high]["nodes"] = WAY[low]["nodes"][k:] + WAY[high]["nodes"][1:]; WAY[low]["nodes"] = WAY[low]["nodes"][:k + 1]
WAY[low]["tags"]["aerialway:duration"], WAY[high]["tags"]["aerialway:duration"] = t1, t2
for i, tags in fix.LIFT_TAGS.items():
    WAY[i]["tags"].update(tags)
for i, points in fix.CUT.items():
    ks = [0] + [vertex(i, p) for p in points] + [len(WAY[i]["nodes"]) - 1]
    assert ks == sorted(set(ks)), f"way {i} cannot be cut like this any more"
    for j, (a, b) in reversed(list(enumerate(zip(ks, ks[1:])))):  # the first piece keeps the id, so it comes last
        WAY[fix.part(i, j)] = {**WAY[i], "id": fix.part(i, j), "nodes": WAY[i]["nodes"][a:b + 1], "tags": dict(WAY[i]["tags"])}
for i in fix.CUT_OFF:
    del WAY[i]
for i in fix.TURNED:
    WAY[i]["nodes"] = WAY[i]["nodes"][::-1]
_own, _spot = [92_000_000_000_000], collections.defaultdict(list)
for w in WAY.values():
    if "piste:type" in w.get("tags", {}) or "aerialway" in w.get("tags", {}):
        for n in w["nodes"]:
            _spot[(round(NODE[n][0] * 1e3), round(NODE[n][1] * 1e3))].append(n)


def spot(p, reach=2.5):
    """The point of a run or lift that is already at p, or a new one there. Points at the same place are the same point: that is what joins two runs."""
    x, y = round(p[0] * 1e3), round(p[1] * 1e3)
    near = min((n for i in (-1, 0, 1) for j in (-1, 0, 1) for n in _spot[(x + i, y + j)]), key=lambda n: dist(NODE[n], p), default=None)
    if near is not None and dist(NODE[near], p) < reach:
        return near
    n = _own[0]; _own[0] += 1
    NODE[n] = tuple(p); _spot[(x, y)].append(n)
    return n


def insert(way, p):
    """Give a way a point at p, on the piece of the line that passes there."""
    n, ns = spot(p), WAY[way]["nodes"]
    if n in ns:
        return
    q = Point(xy(*NODE[n]))
    d, k = min((LineString([xy(*NODE[a]), xy(*NODE[b])]).distance(q), k) for k, (a, b) in enumerate(zip(ns, ns[1:])))
    assert d < 12, f"way {way} does not pass at {p} ({d:.0f} m)"
    WAY[way]["nodes"] = ns[:k + 1] + [n] + ns[k + 1:]


for i, (a, b, path) in fix.MOVED.items():
    ns = WAY[i]["nodes"]
    before, after = ns[:vertex(i, a) + 1] if a else [], ns[vertex(i, b):] if b else []
    WAY[i]["nodes"] = before + [spot(p) for p in path] + after
for (i, end), p in fix.LONGER.items():
    WAY[i]["nodes"] = [spot(p)] + WAY[i]["nodes"] if end == 0 else WAY[i]["nodes"] + [spot(p)]
for i, (last, p) in fix.SHORTER.items():
    WAY[i]["nodes"] = WAY[i]["nodes"][:vertex(i, last)] + [spot(p)]
for p, ways in fix.MEET:
    for i in ways:
        insert(i, p)
PRINTED = {}  # way -> the colour read on the operator's printed map of this winter
OWN, SURE, RECORD = {}, set(), {}  # way -> what the corrections say; colours that are sure; way -> official record
for ways, what in fix.RUNS:
    for i in ways:
        t = WAY[i]["tags"]
        OWN[i] = what
        if "ref" in what:
            t["ref"] = t["piste:ref"] = what["ref"]
        if "name" in what:
            for x in [x for x in t if x.startswith("name:") or x in ("alt_name", "loc_name", "official_name", "short_name", "old_name")]:
                del t[x]
            t["name"] = t["piste:name"] = what["name"]
        if "d" in what:
            t["piste:difficulty"] = {1: "easy", 2: "intermediate", 3: "advanced"}[what["d"]]
        if "oneway" in what:
            t["oneway"] = what["oneway"]
        if "groomed" in what:
            t["piste:grooming"] = "classic"
        if "rec" in what:
            RECORD[i] = what["rec"]
        if "d" in what:
            PRINTED[i] = what["d"]
        if what.get("sure"):
            SURE.add(i)
# Official runs that OpenStreetMap does not have, traced by us from the open run register of the Province of Bolzano or from official aerial photos.
# Each was checked against the operator's record (length, heights, colour) and the printed map; see the note of each entry.
TRACED = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "extra_runs.json")))
for k, r in enumerate(TRACED):
    r["way"] = 9_000_000_000_000 + k
    WAY[r["way"]] = dict(type="way", id=r["way"], nodes=[spot(p) for p in r["path"]],
                         tags={"piste:type": "downhill", "piste:difficulty": {1: "easy", 2: "intermediate", 3: "advanced"}[r["d"]], **({"name": r["name"]} if r["name"] else {}), **({"piste:ref": r["ref"]} if r["ref"] else {})})
    for w, p in zip(r.get("joins", ()), (r["path"][0], r["path"][-1])):  # a strip between two runs: both get a point where it leaves and where it arrives
        insert(w, p)
TRACED_WAYS = {r["way"]: r for r in TRACED}
fix.ONLY_OPEN |= {r["way"] for r in TRACED if r.get("only_open")}
fix.DRAWN |= {r["way"] for r in TRACED if r.get("view")}  # shown, never used for directions
# Lifts rebuilt in 2025: stations as in the lift register of the Province of Bolzano (the other 214 lifts of the register agree with the map, compared on 2026-12-28)
STATIONS = {(231657362, -1): (12.170044, 46.700802),  # Kameriot, 749 m
            (1580244395, 0): (11.981056, 46.747637)}  # Dolomiti (305), 1343 m
for k, ((w, end), p) in enumerate(STATIONS.items()):
    NODE[91_000_000_000_000 + k] = p
    if w in WAY: WAY[w]["nodes"][end] = 91_000_000_000_000 + k
for k, path in enumerate(fix.WALKS):
    WAY[9_100_000_000_000 + k] = dict(type="way", id=9_100_000_000_000 + k, nodes=[spot(p) for p in path], tags={"piste:type": "connection", "highway": "footway"})
WAY = {i: w for i, w in WAY.items() if len(w["nodes"]) > 1 and all(inside(NODE[n]) for n in w["nodes"])}
ELE = {}


def ele(n):
    if n not in ELE:
        ELE[n] = dem(*NODE[n])
    return ELE[n]


# relation-level piste tags (some pistes carry name/ref/difficulty only on the relation)
reltags = collections.defaultdict(dict)
for r in REL.values():
    t = r.get("tags", {})
    # a relation that also contains lifts is a ski tour, its name says nothing about the single piste
    tour = any(m["type"] == "way" and "aerialway" in WAY.get(m["ref"], {}).get("tags", {}) for m in r["members"])
    if t.get("route") == "piste" and t.get("piste:type") == "downhill" and not tour:
        for m in r["members"]:
            if m["type"] == "way":
                reltags[m["ref"]].update({k: v for k, v in t.items() if k in ("name", "ref", "piste:difficulty")})


def dead(t):
    return any(t.get(k) == "yes" for k in ("abandoned", "disused", "proposed", "construction", "razed", "piste:abandoned")) \
        or (t.get("access") in ("no", "private") and not (t.get("highway") and t.get("piste:type"))) or t.get("piste:access") == "no" or t.get("seasonal") == "summer" or t.get("seasonal:winter") == "no"


SPELLING = {"Pfannspitz_1": "Pfannspitz 1", "Plran de": "Plan de", "Panoranica": "Panoramica", "Hanhspieleck": "Hahnspieleck", "Piz Secteur": "Piz Seteur",
            "Giradelli": "Girardelli", "Faloriai": "Faloria"}  # typing mistakes in the map; the official records spell them right


def truthy_name(t):
    n = t.get("piste:name") or (t.get("name") if not t.get("highway") or t.get("piste:name") is None else None)
    n = " ".join((n or "").split())
    for wrong, right in SPELLING.items():
        n = n.replace(wrong, right)
    return n


def names(t):
    out = {}
    for k in ("name:it", "name:de", "name:lld", "name:en", "alt_name", "loc_name", "piste:name", "official_name", "short_name", "old_name"):
        if t.get(k):
            out[k.replace("name:", "")] = t[k]
    return out


# ---------------------------------------------------------------- official lift records (CC0)
dss = json.load(open(DSS))
PLACEHOLDER = (11.674, 46.574)  # stands in for a missing station position in some records


def station(i, k):
    p = (i.get("GpsPoints") or {}).get(k)
    q = p and (p["Longitude"], p["Latitude"])
    return q if q and inside(q) and dist(q, PLACEHOLDER) > 120 else None


off = []
for i in dss:
    if ":lift:" not in i["Id"] or "skibus" in i["TagIds"] or not i["Shortname"].strip():
        continue
    v, m = station(i, "valleystationpoint"), station(i, "mountainstationpoint")
    sched = []
    for o in i.get("OperationSchedule") or []:
        early = str(int(o["Start"][:4]) - 1) + o["Start"][4:]
        if o["Start"] > o["Stop"] and early < o["Stop"] and early[5:7] in ("11", "12"):  # "4 December 2027 to 29 March 2027": the year of the start is one too high
            report["start of the season one year too late, corrected"].append((i["Shortname"], o["Start"][:10], o["Stop"][:10])); o = {**o, "Start": early}
        for h in o.get("OperationScheduleTime") or []:
            # some records carry last season's dates or empty hours: those count as "hours unknown"
            if o["Start"] < o["Stop"] and o["Stop"][:10] >= SEASON[0] and o["Start"][:10] <= SEASON[1] and h["Start"] < h["End"]:
                sched.append((o["Start"][:10], o["Stop"][:10], h["Start"][:5], h["End"][:5]))
            elif o["Stop"][:10] >= "2026-02" and o["Start"][5:7] in ("11", "12"):
                report["official hours unusable"].append((i["Shortname"], o["Start"][:10], o["Stop"][:10], h["Start"], h["End"]))
    M = i["Mapping"]["dss"]
    off.append(dict(id=i["Id"].split(":")[-1], num=(i.get("Number") or "").strip(), name=re.sub(r"\s+", " ", i["Shortname"]).strip(), v=v, m=m,
                    region=M.get("skiarea_rid"), sched=sched, len=i.get("DistanceLength"), active=i.get("Active") is not False))
# the twelve official areas; some are recorded in two parts
AREA = {"1": "cortina", "2": "kronplatz", "3": "badia", "4a": "gardena", "4b": "gardena", "5a": "fassa", "5b": "fassa", "6a": "arabba", "7": "dreizinnen",
        "8a": "fiemme", "8b": "fiemme", "9": "sanmartino", "10": "pusteria", "11": "sanpellegrino", "12": "civetta"}

# ---------------------------------------------------------------- lifts
fun = collections.defaultdict(list)
liftways = []
for w in WAY.values():
    t = w.get("tags", {})
    if dead(t):
        continue
    if t.get("aerialway") in LIFT_TYPES:
        if w["nodes"][0] != w["nodes"][-1]:
            liftways.append((w["id"], t["aerialway"], w["nodes"], t))
    elif t.get("railway") == "funicular" and t.get("name"):
        fun[t["name"]].append(w)
for nm, ws in fun.items():  # chain the pieces of a funicular track; passing loops make parallel branches, so walk the shortest path
    adj = collections.defaultdict(list)
    for w in ws:
        for a, b in zip(w["nodes"], w["nodes"][1:]):
            d = dist(NODE[a], NODE[b])
            adj[a].append((b, d)); adj[b].append((a, d))
    ends = [n for n in adj if len(adj[n]) == 1]
    lo, hi = min(ends or adj, key=ele), max(ends or adj, key=ele)
    import heapq
    best, prev, q = {lo: 0}, {}, [(0, lo)]
    while q:
        d, n = heapq.heappop(q)
        if n == hi:
            break
        for m, c in adj[n]:
            if d + c < best.get(m, 1e18):
                best[m] = d + c; prev[m] = n
                heapq.heappush(q, (d + c, m))
    path = [hi]
    while path[-1] != lo and path[-1] in prev:
        path.append(prev[path[-1]])
    if path[-1] == lo:
        liftways.append((ws[0]["id"], "funicular", path[::-1], ws[0]["tags"]))
    else:
        report["funicular not chained"].append(nm)


def minutes(s):
    if not s:
        return None
    m = re.fullmatch(r"(\d+):(\d\d)(?::(\d\d))?", s.strip())
    if m:
        a, b, c = m.groups()
        return int(a) * 60 + int(b) + int(c) / 60 if c else int(a) + int(b) / 60  # "4:20" is min:s, "00:06:10" is h:min:s
    try:
        return float(s.replace(",", "."))
    except ValueError:
        return None


# Lifts that the operator lists with a separate return ride ("Ritorno"), so skiers may ride down:
# https://www.fassa.com/en/ski-lifts-slopes/ski-areas/belvedere-col-rodella and .../catinaccio (read 2026-12-27)
RETURN_RIDE = {"Canazei - Pecol", "Pecol - Col dei Rossi", "Alba - Col dei Rossi (Dolèda)", "Campitello - Col Rodella", "Sass Pordoi", "Vigo - Catinaccio"}

LIFTS = []
for wid, typ, nodes, t in liftways:
    if ele(nodes[0]) > ele(nodes[-1]) + 3:
        report["lift drawn downhill, reversed"].append((t.get("name"), typ))
        nodes = nodes[::-1]
    L = sum(dist(NODE[a], NODE[b]) for a, b in zip(nodes, nodes[1:]))
    dz = ele(nodes[-1]) - ele(nodes[0])
    L3 = math.hypot(L, dz)
    mins = minutes(t.get("aerialway:duration") or t.get("duration"))
    src = "osm"
    if mins and not (0.4 < L3 / (mins * 60) < (12.5 if typ in ("cable_car", "funicular") else 7.5)):
        report["implausible lift duration ignored"].append((t.get("name"), mins, round(L3)))
        mins = None
    if not mins:
        v = FALLBACK_SPEED[typ]
        if typ == "chair_lift" and (t.get("aerialway:detachable") == "yes" or t.get("aerialway:bubble") == "yes" or int(re.sub(r"\D", "", t.get("aerialway:occupancy", "0")) or 0) >= 6):
            v = 4.5
        mins, src = L3 / v / 60, "est"
    LIFTS.append(dict(way=wid, type=typ, nodes=nodes, t=t, len=L, dz=dz, min=mins, src=src, two=t.get("oneway") == "no" or t.get("aerialway:access") == "both" or t.get("name") in RETURN_RIDE or (typ == "funicular" and t.get("oneway") != "yes"),
                      mid=[n for n in nodes[1:-1] if NT.get(n, {}).get("aerialway") == "station"]))

# match official records to mapped lifts by station positions, published number and name
words = lambda s: set(re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()).split())
WEAK = {"i", "ii", "iii", "1", "2", "3", "4", "a", "b", "e", "di", "del", "della", "la", "le", "il", "lift", "bahn", "seggiovia", "funivia", "cabinovia", "sciovia", "skilift", "gondola", "tappeto", "campo", "scuola", "sessellift", "sesselbahn"}
num = lambda s: (s or "").strip().lstrip("0").lower()
cand = []
for li, l in enumerate(LIFTS):
    a, b = NODE[l["nodes"][0]], NODE[l["nodes"][-1]]
    ref, tk = num(l["t"].get("ref")), words(" ".join([l["t"].get("name", "")] + list(names(l["t"]).values())))
    for oi, o in enumerate(off):
        same, common = bool(ref) and ref == num(o["num"]), (words(o["name"]) & tk) - WEAK
        exact = bool(tk) and words(o["name"]) == words(l["t"].get("name"))
        hint = (300 if same else 0) + (200 if common else 0) + (100 if exact else 0)
        if o["v"] and o["m"]:
            d = min(dist(a, o["v"]) + dist(b, o["m"]), dist(a, o["m"]) + dist(b, o["v"]))
            if d < (700 if same or exact else 400 if common else 260):
                cand.append((d - hint, li, oi, d))
        elif o["v"] or o["m"]:
            p = o["v"] or o["m"]
            d = min(dist(a, p), dist(b, p))
            if d < (400 if (same or common) else 60):
                cand.append((2 * d + 150 - hint, li, oi, d))
usedl, usedo = set(), set()


def match(li, oi):
    usedl.add(li); usedo.add(oi)
    LIFTS[li]["off"] = off[oi]


# Records with the positions of another lift (read 2026-12-27): the Rotwand gondola and the drag lift above it have each other's
# coordinates, length and height tell them apart; the active record of the Ra Valles cable car carries the stations of the chairlift.
FIRST = {"Rotwand - Croda Rossa": "7_551", "Croda Rossa": "7_552", "Col Drusciè - Ra Valles": "1_1796635792"}
for li, l in enumerate(LIFTS):
    if l["t"].get("name") in FIRST:
        match(li, next(i for i, o in enumerate(off) if o["id"] == FIRST[l["t"]["name"]]))
        report["paired by hand first"].append((l["t"]["name"], l["type"], round(l["len"]), LIFTS[li]["off"]["name"], LIFTS[li]["off"]["len"]))
assert len(report["paired by hand first"]) == len(FIRST), "a hand-made pair no longer fits"
for s, li, oi, d in sorted(cand):
    if li in usedl or oi in usedo:
        continue
    match(li, oi)
    if d > 250:
        report["loose official match"].append((LIFTS[li]["t"].get("name"), LIFTS[li]["t"].get("ref"), "=", off[oi]["name"], off[oi]["num"], round(d)))
regionpts = collections.defaultdict(list)
for o in off:
    regionpts[o["region"]] += [p for p in (o["v"], o["m"]) if p]
for li, l in enumerate(LIFTS):  # wrong or missing coordinates: number and name together must agree, in the right area
    ref, tk = num(l["t"].get("ref")), words(" ".join([l["t"].get("name", "")] + list(names(l["t"]).values()))) - WEAK
    if li in usedl or not (ref or tk):
        continue
    for oi, o in enumerate(off):
        q = NODE[l["nodes"][0]]
        # one record may cover several mapped sections of the same numbered lift
        again = oi in usedo and ref and min(dist(NODE[n], p) for n in (l["nodes"][0], l["nodes"][-1]) for p in (o["v"] or q, o["m"] or q)) < 1500
        if (oi in usedo and not again) or min(dist(q, p) for p in regionpts[o["region"]]) > 3000:
            continue
        if words(o["name"]) & tk - WEAK and (ref == num(o["num"]) if ref and o["num"] else words(o["name"]) - WEAK == tk):
            match(li, oi)
            report["matched by number and name, coordinates differ"].append((l["t"].get("name"), o["name"], o["num"], o["region"]))
            break
# records whose coordinates or names do not fit the map, paired by hand: number, length and height agree (read 2026-12-27)
BY_HAND = {"Plosebahn I": "10_715", "Plosebahn II": "10_7110", "Pfannspitz - Monte Fana": "10_721", "Corno Bianco": "8_597", "Bus Tofana": "1_230", "Ski Express II": "10_730",
           "Cortina Skyline (Cianzopè - Bai de Dones)": "1_793997110", "12 - Hahnspiel - Gallo Cedrone": "7_535"}
for li, l in enumerate(LIFTS):
    rec = BY_HAND.get(l["t"].get("name"))
    if rec and li not in usedl:
        match(li, next(i for i, o in enumerate(off) if o["id"] == rec))
        report["matched by hand"].append((l["t"]["name"], rec))
assert len(report["matched by hand"]) == len(BY_HAND), "a hand-made match is no longer needed or no longer fits"
for li, l in enumerate(LIFTS):
    if l["way"] in fix.LIFT_RECORDS:
        usedl.add(li); match(li, next(i for i, o in enumerate(off) if o["id"] == fix.LIFT_RECORDS[l["way"]]))
# lifts that are nowhere near an official one belong to other resorts and are not part of this map
allpts = [(p, o["region"]) for o in off for p in (o["v"], o["m"]) if p]
keep = []
for l in LIFTS:
    if "off" not in l:
        d, l["rid"] = min((dist(NODE[l["nodes"][0]], p), r) for p, r in allpts if r)
        if d > 2500:
            report["lift of another resort, left out"].append((l["t"].get("name"), l["type"], round(d)))
            continue
        report["lift without official record"].append((l["t"].get("name"), l["t"].get("ref"), l["type"], round(l["len"]), l["rid"], [round(c, 4) for c in NODE[l["nodes"][0]]]))
    else:
        # two valley lifts carry no area in the record
        l["rid"] = l["off"]["region"] or min((dist(NODE[l["nodes"][0]], p), r) for p, r in allpts if r)[1]
    l["area"] = AREA.get(l["rid"], "other")
    keep.append(l)
LIFTS = keep
for l in LIFTS:
    o = l.get("off")
    if o and o["len"] and l["len"] > 250 and not 0.5 < o["len"] / l["len"] < 2:
        report["matched lift, length differs"].append((l["t"].get("name"), l["type"], round(l["len"]), "official", o["name"], o["len"], o["id"]))
    if o and not o["active"]:
        report["matched lift, record withdrawn"].append((l["t"].get("name"), o["name"], o["id"]))
for i, o in enumerate(off):
    if i not in usedo:
        report["official lift not found in OSM"].append((o["region"], o["num"], o["name"], o["v"] and [round(c, 4) for c in o["v"]], o["m"] and [round(c, 4) for c in o["m"]], o["active"]))

# Hours that the open data lacks, from the operators' own pages for winter 2026/27, each read on 2026-12-28. Where a page gives no first or last day, those of the
# neighbouring lift of the same operator are used. A record with hours always comes first. Left unknown: lifts whose pages give no hours or no dates for this winter.
HOURS = {
    "5_466": [("2026-12-04", "2027-01-30", "08:45", "16:30"), ("2027-01-31", "2027-04-04", "08:45", "17:00")],  # Pradel - Rodella, valdifassalift.it
    "1_793997110": [("2026-12-18", "2027-04-04", "08:30", "16:30")],  # Cortina Skyline, both parts, cortinadelicious.it and serviziampezzo.it
    "1_224": [("2026-12-04", "2027-04-05", "08:00", "16:30")],  # Tofana Express, impianticortina.it
    "1_247": [("2026-12-22", "2027-04-04", "08:30", "15:50")],  # Rio Gere - Son Forca, last ride, faloriacristallo.it; last day as Padeon above it
    "1_218": [("2026-12-05", "2027-04-04", "09:00", "16:30")],  # Averau (Potor - Nuvolao), 5torri.it; days as 5 Torri
    "11_663": [("2026-12-04", "2027-04-04", "08:30", "16:00")],  # Campigol, fassa.com
    "6_517": [("2026-12-04", "2027-04-04", "08:45", "16:10")],  # Cherz, both lifts, valgardena.it
    "2_286": [("2026-12-19", "2027-03-07", "09:00", "16:20")],  # Riepen, kronplatzevents.com
    "2_1458323": [("2026-12-05", "2027-03-14", "09:30", "16:00")],  # Pichl Gsies, kronplatzevents.com and kronplatz.com
}
byhand = set()
for l in LIFTS:
    o = l.get("off")
    if o and o["id"] in HOURS and (not o["sched"] or o["id"] in byhand):
        o["sched"] = HOURS[o["id"]]; byhand.add(o["id"])
for i in HOURS.keys() - byhand:
    report["hours by hand no longer needed"].append(i)
report["hours from the operators' pages"] = sorted(byhand)

# ---------------------------------------------------------------- pistes
relroute = {1819421: "cw", 1819422: "ccw", 15536053: "cwalt"}
inroute = {m["ref"] for r in relroute for m in REL[r]["members"] if m["type"] == "way"}
PW, AREAS = [], []
for w in WAY.values():
    t = dict(w.get("tags", {}))
    if "aerialway" in t:  # never ski along a lift line, whatever else is tagged
        continue
    pt = t.get("piste:type")
    if pt and "downhill" in pt.split(";"):  # "downhill;sled": a run that is also a toboggan track
        pt = "downhill"
    if w["id"] in reltags and pt in (None, "downhill"):
        for k, v in reltags[w["id"]].items():
            t.setdefault(k, v)
        pt = pt or "downhill"
    if pt is None and w["id"] in inroute:
        pt = "connection"
    if pt not in ("downhill", "connection") or dead(t) or t.get("railway") in ("funicular", "rail", "narrow_gauge", "light_rail"):
        continue
    d = t.get("piste:difficulty")
    if w["nodes"][0] == w["nodes"][-1] and t.get("area") == "yes":
        AREAS.append(dict(way=w["id"], nodes=w["nodes"], d=DIFF.get(d, 0), name=truthy_name(t), free=d in ("freeride", "extreme")))
        continue
    free = d in ("freeride", "extreme") or t.get("piste:grooming") == "backcountry"
    foot = pt == "connection" and t.get("highway") in ("footway", "pedestrian", "steps", "residential", "service", "unclassified", "corridor", "elevator")
    PW.append(dict(way=w["id"], nodes=list(w["nodes"]), t=t, kind=pt, foot=foot, d=DIFF.get(d, 0), free=free,
                   name=truthy_name(t) if not (t.get("highway") and not t.get("piste:difficulty")) else t.get("piste:name", ""),
                   ref=(t.get("piste:ref") or (t.get("ref") if not t.get("highway") else "") or "").strip(),
                   ow=t.get("piste:oneway") or t.get("oneway")))

# ---------------------------------------------------------------- snapping of small gaps
free_id = [-1]


def newnode(p):
    n = free_id[0]; free_id[0] -= 1
    NODE[n] = p
    return n


# keep only pistes that belong to a kept lift: within reach of its line
_lift = STRtree([LineString([xy(*NODE[n]) for n in l["nodes"]]) for l in LIFTS])
_n = len(PW)
for p in PW:
    g = LineString([xy(*NODE[n]) for n in p["nodes"]])
    p["far"] = _lift.geometries[_lift.nearest(g)].distance(g)
chain = {n for p in PW if p["far"] < 900 for n in p["nodes"]}
while True:  # a long descent may leave its lift: follow it along shared nodes
    more = [p for p in PW if p["far"] >= 900 and set(p["nodes"]) & chain]
    if not more:
        break
    for p in more:
        p["far"] = 0; chain |= set(p["nodes"])
report["pistes of other resorts, left out"] = [(p["name"], p["way"], round(p["far"])) for p in PW if p["far"] >= 900]
PW = [p for p in PW if p["far"] < 900]
AREAS = [a for a in AREAS if set(a["nodes"]) & chain or min(dist(NODE[a["nodes"][0]], NODE[n]) for l in LIFTS for n in (l["nodes"][0], l["nodes"][-1])) < 1500]
NAV = [p for p in PW if not p["free"] and p["way"] not in fix.DRAWN]
out, inn = collections.Counter(), collections.Counter()
for p in NAV:
    for a, b in zip(p["nodes"], p["nodes"][1:]):
        out[a] += 1; inn[b] += 1
        if p["ow"] == "no" or p["kind"] == "connection":
            out[b] += 1; inn[a] += 1
geoms = [LineString([xy(*NODE[n]) for n in p["nodes"]]) for p in NAV]
tree = STRtree(geoms)
lift_nodes = {}
for l in LIFTS:
    for n in (l["nodes"][0], l["nodes"][-1], *l["mid"]):
        lift_nodes[n] = l
splits = collections.defaultdict(list)  # piste index -> [(position, node)]


def attach(i, pt):
    """Node on piste i closest to point pt, creating one if no vertex is near."""
    g = geoms[i]
    s = g.project(pt)
    q = g.interpolate(s)
    best = min(NAV[i]["nodes"], key=lambda n: Point(xy(*NODE[n])).distance(q))
    if Point(xy(*NODE[best])).distance(q) < 8:
        return best
    for s2, n in splits[i]:
        if abs(s2 - s) < 8:
            return n
    n = newnode(lonlat(q.x, q.y))
    splits[i].append((s, n))
    return n


LINKS = {}


def link(a, b, why):
    if a == b:
        return True
    d = dist(NODE[a], NODE[b])
    dz = ele(b) - ele(a)
    if dz > max(4, d * 0.12) or dz < -max(6, d * 0.45):  # neither a climb nor a cliff
        report["link rejected by height"].append((why, round(d), round(dz), [round(c, 5) for c in NODE[a]]))
        return False
    if (a, b) not in LINKS:
        LINKS[(a, b)] = (d, why)
    return True


R_WALK, WALK_UP = 80, 15  # metres: short walk, only where a lift would otherwise lead nowhere
R_LIFT, R_SHARED, R_END, R_LL = 50, 25, 30, 60  # metres; wider gaps add almost no reach and are not worth the risk
pistenodes = {n for p in NAV for n in p["nodes"]}
for l in LIFTS:
    bottom, top = l["nodes"][0], l["nodes"][-1]
    for n, board, leave in [(bottom, True, l["two"]), (top, l["two"], True)] + [(m, True, True) for m in l["mid"]]:
        pt = Point(xy(*NODE[n]))
        R = R_SHARED if n in pistenodes else R_LIFT
        for i in tree.query(pt.buffer(R)):
            if n in NAV[i]["nodes"] or geoms[i].distance(pt) > R:
                continue
            q = attach(i, pt)
            if board:
                link(q, n, "piste to lift")
            if leave:
                link(n, q, "lift to piste")
        for m, l2 in lift_nodes.items():
            if m != n and l2 is not l and dist(NODE[n], NODE[m]) < R_LL:
                if leave and (m == l2["nodes"][0] or l2["two"] or m in l2["mid"]):
                    if not link(n, m, "lift to lift") and abs(ele(m) - ele(n)) <= 10:  # stations next to each other, a few steps apart
                        LINKS[(n, m)] = (dist(NODE[n], NODE[m]), "walk")
# Connections that the map data misses
MANUAL_LIMIT = {}
known = pistenodes | set(lift_nodes)
for p1, p2, limit, both in fix.JOINTS:
    a, b = (min(known, key=lambda n: dist(NODE[n], p)) for p in (p1, p2))
    assert dist(NODE[a], p1) < 15 and dist(NODE[b], p2) < 15, "manual connection moved, check it again"
    for x, y in [(a, b)] + ([(b, a)] if both else []):
        LINKS[(x, y)] = (dist(NODE[x], NODE[y]), "slope area" if limit else "walk"); MANUAL_LIMIT[(x, y)] = limit

goes, comes = {a for a, _ in LINKS}, {b for _, b in LINKS}
for p in NAV:
    two = p["ow"] == "no" or p["kind"] == "connection"
    goes |= set(p["nodes"] if two else p["nodes"][:-1]); comes |= set(p["nodes"] if two else p["nodes"][1:])
for l in LIFTS:
    for n, leave in ((l["nodes"][-1], True), (l["nodes"][0], False)):
        if n in (goes if leave else comes) or l["type"] in ("magic_carpet", "rope_tow") or leave and l["way"] == fix.LIFT_CUT[0]:  # or the middle station at Kronplatz: a run ends there and the next lift goes on
            continue
        pt = Point(xy(*NODE[n]))
        done = 0
        for d, i in sorted((geoms[i].distance(pt), i) for i in tree.query(pt.buffer(R_WALK))):
            s = geoms[i].project(pt)
            if d > R_WALK or done == 2 or (s > geoms[i].length - 15 and not out[NAV[i]["nodes"][-1]] if leave else s < 15 and not inn[NAV[i]["nodes"][0]]):
                continue
            q = attach(i, pt)
            a, b = (n, q) if leave else (q, n)
            d, dz = dist(NODE[a], NODE[b]), ele(b) - ele(a)
            if a != b and -max(8, d * 0.45) < dz <= WALK_UP and (a, b) not in LINKS:
                LINKS[(a, b)] = (d, "walk"); done += 1
                report["short walk added at a dead end"].append((l["t"].get("name"), l["t"].get("ref"), "to" if leave else "from", NAV[i]["name"], round(d), round(dz)))
for p in NAV:  # a piste that just stops close to a lift
    n = p["nodes"][-1]
    if n in goes or n in lift_nodes or p["foot"]:
        continue
    for d, m, l in sorted(((dist(NODE[n], NODE[l["nodes"][0]]), l["nodes"][0], l) for l in LIFTS if l["type"] not in ("magic_carpet", "rope_tow")), key=lambda x: x[0])[:2]:
        if d <= 110 and abs(ele(m) - ele(n)) <= 8 and (n, m) not in LINKS:
            LINKS[(n, m)] = (d, "walk")
            report["short walk added at a dead end"].append((p["name"], p["way"], "to", l["t"].get("name"), round(d), round(ele(m) - ele(n))))
for p in NAV:
    for n, need_out in ((p["nodes"][-1], True), (p["nodes"][0], False)):
        if n in lift_nodes or (out[n] if need_out else inn[n]):
            continue
        pt = Point(xy(*NODE[n]))
        near = sorted((geoms[i].distance(pt), i) for i in tree.query(pt.buffer(R_END)) if NAV[i] is not p and n not in NAV[i]["nodes"])
        for d, i in near[:2]:
            if d <= R_END:
                q = attach(i, pt)
                link(*((n, q) if need_out else (q, n)), "piste end" if need_out else "piste start")

for (a, b), (d, why) in list(LINKS.items()):  # a few level steps can be walked back as well
    if why == "walk" and d <= 60 and abs(ele(a) - ele(b)) <= 3 and (b, a) not in LINKS:
        LINKS[(b, a)] = (d, "walk")

# pistes that cross without a shared node (not on bridges or in tunnels) can be joined at the crossing
for i, g in enumerate(geoms):
    for j in tree.query(g):
        if j <= i or not g.crosses(geoms[j]):
            continue
        A, B = NAV[i], NAV[int(j)]
        if any(x["t"].get(k) not in (None, "no", "0") for x in (A, B) for k in ("bridge", "tunnel", "layer")) or set(A["nodes"]) & set(B["nodes"]):
            continue
        X = g.intersection(geoms[j])
        for q in [X] if X.geom_type == "Point" else getattr(X, "geoms", []):
            if q.geom_type == "Point":
                a, b = attach(i, q), attach(int(j), q)
                link(a, b, "crossing"); link(b, a, "crossing")
                report["crossing without shared node joined"].append((A["name"] or A["ref"], B["name"] or B["ref"]))

for i, lst in splits.items():
    g, p = geoms[i], NAV[i]
    pos = [(g.project(Point(xy(*NODE[n]))), k, n) for k, n in enumerate(p["nodes"])]
    acc, seq = 0, []
    for k, n in enumerate(p["nodes"]):  # cumulative position is safer than project() on loops
        if k:
            acc += dist(NODE[p["nodes"][k - 1]], NODE[n])
        seq.append((acc, 0, n))
    p["nodes"] = [n for _, _, n in sorted(seq + [(s, 1, n) for s, n in lst], key=lambda x: (x[0], x[1]))]

# mapped slope areas: a skier may cross them downhill between the pistes and lifts that touch them. Only short hops, and
# they carry the difficulty of the area, so that a link can never lead onto a harder slope unnoticed.
AREA_GAP = 60
LIMIT = {k: v for k, v in MANUAL_LIMIT.items() if v}
for a in AREAS:
    if a["free"]:
        continue
    poly = Polygon([xy(*NODE[n]) for n in a["nodes"]])
    if not poly.is_valid:
        poly = poly.buffer(0)
    pts = {n for p in NAV for n in (p["nodes"][0], p["nodes"][-1])} | set(lift_nodes)
    inside_pts = [n for n in pts if poly.distance(Point(xy(*NODE[n]))) < 25]
    for x in inside_pts:
        for y in inside_pts:
            far = dist(NODE[x], NODE[y]) if x != y else 1e9
            if ele(x) >= ele(y) - 2 and far <= (AREA_GAP if y in comes else 2 * AREA_GAP) and (x, y) not in LINKS:
                seg = LineString([xy(*NODE[x]), xy(*NODE[y])])
                if poly.buffer(12 if far <= AREA_GAP else 25).covers(seg):
                    # only bridge real gaps: pistes already sharing a node need nothing
                    LINKS[(x, y)] = (dist(NODE[x], NODE[y]), "slope area")
                    LIMIT[(x, y)] = a["d"] or 3

# A groomed area can also join places a little further apart, but only where nothing else leads from one to the other:
# always downhill, inside the mapped area, from a lift or piste to a lift or the start of a piste.
AREA_FAR = 160
down = collections.defaultdict(set)
for p in NAV:
    two = p["ow"] == "no" or p["kind"] == "connection"
    for x, y in zip(p["nodes"], p["nodes"][1:]):
        down[x].add(y)
        if two:
            down[y].add(x)
for x, y in LINKS:
    down[x].add(y)


def leads(x, y, reach=900):
    """True when pistes and links alone lead from x to y without a big detour."""
    seen, todo = {x}, [x]
    while todo:
        for m in down[todo.pop()]:
            if m == y:
                return True
            if m not in seen and dist(NODE[m], NODE[x]) < reach:
                seen.add(m); todo.append(m)
    return False


boards = {n for l in LIFTS if l["type"] not in ("magic_carpet", "rope_tow") for n in ([l["nodes"][0], l["nodes"][-1]] if l["two"] else [l["nodes"][0]])}
begins = {p["nodes"][0] for p in NAV if not p["foot"]}
_all = sorted({n for p in NAV for n in p["nodes"]} | set(lift_nodes))
_pts = [Point(xy(*NODE[n])) for n in _all]
_near = STRtree(_pts)
for a in AREAS:
    if a["free"]:
        continue
    poly = Polygon([xy(*NODE[n]) for n in a["nodes"]])
    if not poly.is_valid:
        poly = poly.buffer(0)
    pts = [_all[i] for i in sorted(_near.query(poly.buffer(12))) if poly.distance(_pts[i]) < 12]
    for y in (n for n in pts if n in boards or n in begins):
        X, Y = NODE[y]
        for far, x in sorted((dist(NODE[x], NODE[y]), x) for x in pts if x != y and abs(NODE[x][0] - X) < 0.0022 and abs(NODE[x][1] - Y) < 0.0015):
            if far > AREA_FAR:
                break
            dz = ele(x) - ele(y)
            if far <= AREA_GAP or not 2 < dz < far * 0.45 or not poly.buffer(8).covers(LineString([xy(*NODE[x]), xy(*NODE[y])])) or leads(x, y):
                continue
            LINKS[(x, y)] = (far, "slope area"); LIMIT[(x, y)] = a["d"] or 3; down[x].add(y)
            nm = lambda n: next((l["t"].get("name") for l in LIFTS if n in l["nodes"]), None) or next((p["name"] or p["ref"] or "-" for p in NAV if n in p["nodes"]), None)
            report["groomed area joins"].append((nm(x), nm(y), round(far), round(dz), a["d"], [round(c, 5) for c in NODE[y]]))
            break  # the closest one is enough

# ---------------------------------------------------------------- split into edges
use = collections.Counter()
for p in PW:
    for n in set(p["nodes"]):
        use[n] += 1
stop = {n for n, c in use.items() if c > 1} | set(lift_nodes) | {n for k in LINKS for n in k}
EDGES = []


def profile(nodes):
    L = up = down = 0.0
    zs = [ele(n) for n in nodes]
    for a, b in zip(nodes, nodes[1:]):
        L += dist(NODE[a], NODE[b])
    # climb measured on a smoothed profile, single-metre terrain noise is not a climb
    ref = zs[0]
    for z in zs[1:]:
        if z > ref + 1.5:
            up += z - ref; ref = z
        elif z < ref - 1.5:
            down += ref - z; ref = z
    return L, up, down


def steepest(nodes, window=60):
    """Steepest average gradient over any ~60 m stretch, in percent."""
    pos, z = [0], [ele(nodes[0])]
    for a, b in zip(nodes, nodes[1:]):
        pos.append(pos[-1] + dist(NODE[a], NODE[b])); z.append(ele(b))
    if pos[-1] < window:
        return abs(z[-1] - z[0]) / max(pos[-1], 25) * 100
    worst, j = 0, 0
    for i in range(len(pos)):
        while j < len(pos) - 1 and pos[j] - pos[i] < window:
            j += 1
        if pos[j] - pos[i] >= window:
            worst = max(worst, abs(z[j] - z[i]) / (pos[j] - pos[i]) * 100)
    return worst


# merge pieces of the same piste into one searchable feature
# pairs of official record and run, checked one by one against number, name, length, height and position (official id -> OpenStreetMap ways)
HAND = {w: o for o, ws in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "slope_links.json"))).items() for w in ws}
HAND.update({r["way"]: r["off"] for r in TRACED if r["off"]})
HAND.update({fix.part(i, j): HAND[i] for i, points in fix.CUT.items() if i in HAND for j in range(1, len(points) + 1)})
HAND.update(RECORD)
key = lambda p: (p["name"].lower(), p["ref"], p["d"], p["kind"], p["free"], p["foot"], p["way"] in SURE, p["way"] in fix.DRAWN, p["way"] in fix.ONLY_OPEN, p["way"] in fix.UNCONTROLLED, HAND.get(p["way"]) == "", p["way"] in TRACED_WAYS)
parent = list(range(len(PW)))


def find(i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]; i = parent[i]
    return i


known_as = [HAND.get(p["way"]) for p in PW]
byname = collections.defaultdict(list)
for i, p in enumerate(PW):
    if p["name"] or p["ref"]:
        byname[key(p)].append(i)
for ids in byname.values():
    for x in range(len(ids)):
        for y in range(x):
            a, b = PW[ids[x]], PW[ids[y]]
            ra, rb = known_as[find(ids[x])], known_as[find(ids[y])]
            if ra and rb and ra != rb:  # two official runs with the same number and name
                continue
            if set(a["nodes"]) & set(b["nodes"]) or min(dist(NODE[m], NODE[n]) for m in (a["nodes"][0], a["nodes"][-1]) for n in (b["nodes"][0], b["nodes"][-1])) < 400:
                parent[find(ids[x])] = find(ids[y]); known_as[find(ids[y])] = ra or rb
at = collections.defaultdict(list)  # unnamed pieces: join end to end when nothing else branches there
for i, p in enumerate(PW):
    if not (p["name"] or p["ref"]):
        at[p["nodes"][0]].append(i); at[p["nodes"][-1]].append(i)
for n, ids in at.items():
    if len(ids) == 2 and use[n] == 2 and key(PW[ids[0]]) == key(PW[ids[1]]):
        parent[find(ids[0])] = find(ids[1])

lift_pts = [(l, NODE[l["nodes"][0]], NODE[l["nodes"][-1]]) for l in LIFTS if l["type"] not in ("magic_carpet", "rope_tow")]
groups, gid = [], {}
for i, p in enumerate(PW):
    r = find(i)
    if r not in gid:
        gid[r] = len(groups)
        groups.append(dict(foot=p["foot"], name=p["name"], ref=p["ref"], d=p["d"], kind=p["kind"], free=p["free"], nm={}, len=0, ways=[], own="ref" in OWN.get(p["way"], {})))
    g = groups[gid[r]]
    g["ways"].append(p["way"]); g["nm"].update(names(p["t"]))
    p["g"] = gid[r]
wayedges = collections.defaultdict(list)
for p in PW:
    cur = [p["nodes"][0]]
    for n in p["nodes"][1:]:
        cur.append(n)
        if n in stop or n == p["nodes"][-1]:
            if len(cur) > 1 and not (len(cur) == 2 and cur[0] == cur[1]):
                L, up, down = profile(cur)
                if TRACED_WAYS.get(p["way"], {}).get("bridge"):  # the height model shows the stream below
                    up, down = 0, max(0, down - up)
                both = False
                if p["kind"] == "connection":
                    back_ok = down <= max(6, L * 0.04)
                    fwd_ok = up <= max(6, L * 0.04)
                    if p["foot"]:  # on foot both ways, whatever the slope
                        both = p["ow"] != "yes"
                    elif p["ow"] == "yes" or not back_ok:
                        both = False
                    else:
                        both = True
                    if not fwd_ok and p["ow"] != "yes" and back_ok and not p["foot"]:
                        cur = cur[::-1]; up, down = down, up; both = False
                elif p["ow"] == "no":  # mapped as two-way: believed as long as the way back is a short push, not a climb
                    both = down <= max(8, L * 0.04)
                    report["two-way piste, kept" if both else "two-way piste, too steep to go back"].append((p["name"] or p["ref"], p["way"], round(L), round(up), round(down)))
                # a short two-way link that climbs: nobody skis up there, it is shown as a stretch on foot
                foot = p["foot"] or both and up > max(12, L * 0.12)
                if foot and not p["foot"]:
                    assert L < 150, "a long climb must not become a walk"
                    report["short climb, shown as on foot"].append((p["name"] or p["ref"], p["way"], round(L), round(up)))
                # drawn uphill: its real direction is not certain, so it is shown without arrows and never used for directions
                unsure = p["way"] in fix.DRAWN or not both and not p["free"] and not p["foot"] and up > max(12, L * 0.12)
                if unsure or up > max(8, L * 0.08) and not p["free"] and not p["foot"]:
                    report["piece climbs"].append((p["name"] or p["ref"], p["way"], round(L), round(up), p["ow"], "not used" if unsure else "used"))
                EDGES.append(dict(g=p["g"], nodes=cur, L=L, up=up, down=down, both=both, free=p["free"], kind=p["kind"], d=p["d"], way=p["way"], foot=foot, unsure=unsure))
                wayedges[p["way"]].append(len(EDGES) - 1)
                groups[p["g"]]["len"] += L
            cur = [n]

# Cabin lifts without a mapped direction: when no ordinary piste leaves the top or none arrives at the valley station, people can
# only come back with the lift. These are marked, the app asks skiers to check at the station.
fwd, back = collections.defaultdict(list), collections.defaultdict(list)
for e in EDGES:
    if not e["free"] and not e["unsure"]:
        a, b = e["nodes"][0], e["nodes"][-1]
        ski = e["kind"] == "downhill" and e["L"] > 60
        for x, y in [(a, b)] + ([(b, a)] if e["both"] else []):
            fwd[x].append((y, ski)); back[y].append((x, ski))
for x, y in LINKS:
    fwd[x].append((y, False)); back[y].append((x, False))


def skis(g, n):
    """True when a real piste leaves (or reaches) this point, possibly after a short walk."""
    seen, todo = {n}, [n]
    while todo:
        for m, ski in g[todo.pop()]:
            if ski:
                return True
            if m not in seen:
                seen.add(m); todo.append(m)
    return False


for l in LIFTS:
    if not l["two"] and l["type"] in ("gondola", "cable_car", "funicular") and l["t"].get("oneway") != "yes":
        out_ok, in_ok = skis(fwd, l["nodes"][-1]), skis(back, l["nodes"][0])
        if not (out_ok and in_ok):
            l["two"], l["guess"] = True, True
            report["cabin lift assumed to carry people down"].append((l["t"].get("name"), l["t"].get("ref"), l["area"], "no piste at the top" if not out_ok else "no piste to the valley station"))

# area of a piste: the official ski area of the closest lift
for gi, g in enumerate(groups):
    pts = [NODE[n] for e in EDGES if e["g"] == gi for n in (e["nodes"][0], e["nodes"][-1])]
    if not pts:
        g["area"], g["rid"] = "other", ""; continue
    votes = collections.Counter()
    for q in pts:
        l = min(lift_pts, key=lambda l: min(dist(q, l[1]), dist(q, l[2])))
        votes[l[0]["rid"]] += 1
    g["rid"] = votes.most_common(1)[0][0]
    g["area"] = AREA.get(g["rid"], "other")

# ---------------------------------------------------------------- the official slope list: number, difficulty, link to the reported status
norm = lambda s: re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()).strip()
OD = {"2": 1, "4": 2, "6": 3}
clean = lambda n: re.sub(r"(?<=\d) (?=[a-zA-Z]$)", "", (n or "").strip())  # "40 A" is written 40A on the signs
slopes = {}
waiting = {i["Id"].split(":")[-1] for i in dss if ":slope:" in i["Id"] and i.get("Active") is False}
for i in dss:
    if ":slope:" in i["Id"] and i.get("Active") is not False:
        q = (i.get("GpsPoints") or {}).get("position")
        o = i["Id"].split(":")[-1]
        slopes[o] = dict(id=o, name=re.sub(r"\s+", " ", i["Shortname"]).strip(), num=clean(i.get("Number")), d=OD.get(i.get("Difficulty"), 0), len=i.get("DistanceLength") or 0,
                         area=AREA.get(i["Mapping"]["dss"].get("skiarea_rid")), p=q and (q["Longitude"], q["Latitude"]))
gline = collections.defaultdict(list)
for e in EDGES:
    gline[e["g"]].append(LineString([xy(*NODE[n]) for n in e["nodes"]]))
STOPW = {"pista", "skiweg", "piste", "slope", "di", "la", "il", "del", "della", "the", "variante", "raccordo", "nera", "rossa", "blu"}
numb = lambda s: (s or "").lstrip("0").lower()
bag = lambda s: set(norm(s).split()) - STOPW
# many names carry the number of the run ("54 Pra di Tori", "13 - Helm Vierschach - 13 - Elmo Versciaco"); 5 Torri, 3-Tre and the like are real names
LEAD = re.compile(r"^(\d{1,3}[a-zA-Z]?)(?:\s+-\s+|-\s+|:\s+|\s+)(?=[^\W\d_])(?!Torri|Zinnen|Cime)")
def number_apart(g):
    if g["own"]:
        return
    m = LEAD.match(g["name"])
    if m and (not g["ref"] or numb(g["ref"]) == numb(m[1])):
        g["ref"] = g["ref"] or m[1].lstrip("0") or m[1]
        g["name"] = re.sub(r"\s+-\s+", " - ", re.sub(r"(?<!\w)" + m[1] + r"(?:\s+-\s+|-\s+|:\s+|\s+)", "", g["name"])).strip()
    elif not g["ref"] and re.fullmatch(r"\d{1,3}[a-zA-Z]?", g["name"]):
        g["ref"], g["name"] = g["name"], ""


for g in groups:
    number_apart(g)
for gi, g in enumerate(groups):
    if g["free"] or g["foot"] or not gline[gi]:
        continue
    by = collections.Counter(HAND[w] for w in g["ways"] if w in HAND)
    if "" in by:  # it has no record of its own, and the one that looks similar belongs to another run
        g["norec"] = True; continue
    if by:
        o = by.most_common(1)[0][0]
        if isinstance(o, tuple):
            o, g["off2"] = o
        if o in slopes:
            g["off"] = o
        elif o in waiting:
            g["later"] = o  # the app asks for it by its id and ignores it until it is active
        else:
            report["hand-made slope link, record gone"].append((g["name"], g["ref"], o))
        continue
    if not g["name"] or g["kind"] != "downhill":
        continue
    own, hits = [bag(x) for x in [g["name"], *g["nm"].values()]], []
    for s in slopes.values():
        if s["p"] and inside(s["p"]) and bag(s["name"]) and bag(s["name"]) in own:
            d = min(x.distance(Point(xy(*s["p"]))) for x in gline[gi])
            if d < 400:
                hits.append((numb(s["num"]) != numb(g["ref"]), s["d"] != g["d"], d, s["id"]))
    if hits:
        g["off"] = min(hits)[3]
# further sections of the same run: same area, number and name; where a number has records of two grades, the one of the same grade, else the harder one
family = collections.defaultdict(list)
for gi, g in enumerate(groups):
    if not g["free"] and not g["foot"] and gline[gi] and g["name"] and "norec" not in g:
        family[(g["area"], numb(g["ref"]), " ".join(sorted(bag(g["name"]))))].append(gi)
for (area, no, nm), ids in family.items():
    recs = {groups[i]["off"] for i in ids if "off" in groups[i]}
    if not recs or not nm:
        continue
    recs |= {s["id"] for s in slopes.values() if s["area"] == area and no and numb(s["num"]) == no and " ".join(sorted(bag(s["name"]))) == nm}
    linked = [j for j in ids if "off" in groups[j]]
    for i in ids:
        if "off" not in groups[i] and min(a.distance(b) for j in linked for a in gline[i] for b in gline[j]) < 1500:
            g = groups[i]
            g["off"] = min(recs, key=lambda o: (slopes[o]["d"] != g["d"], slopes[o]["d"] < g["d"], abs(slopes[o]["d"] - g["d"]), o))
            report["section of a linked run"].append((g["name"], g["ref"], g["area"], "osm", g["d"], round(g["len"]), "official", slopes[g["off"]]["d"], g["off"]))
digits = lambda x: re.sub(r"\D", "", x).lstrip("0")
for g in groups:
    s = slopes.get(g.get("off"), {})
    hard = s.get("d", 0)
    # Dolomiti Superski's own record wins: colour, number and name are the ones of its map and app. Only a piece that the operator's printed map shows harder keeps that: the record has one colour for the whole run.
    if hard and hard < g["d"] and all(PRINTED.get(w) == g["d"] for w in g["ways"]):
        report["harder on the operator's printed map"].append((g["name"], g["ref"], g["area"], g["d"], "official", hard, round(g["len"]), g.get("off")))
    elif hard and hard != g["d"]:
        report["difficulty differs from official list"].append((g["name"], g["ref"], g["area"], "osm", g["d"], "official", hard, round(g["len"]), g.get("off")))
        g["do"] = hard
    if not s:
        continue
    if not g["name"]:
        g["name"] = re.sub(r"(?<=\w)- ", " - ", re.sub(r"^Filler - Villn.*", "Filler", s["name"])); report["name from the official list"].append((s["name"], s["num"], round(g["len"]), g["off"]))
    elif g["off"] in fix.OFFICIAL_NAMES and g["name"] != fix.OFFICIAL_NAMES[g["off"]]:
        report["name differs, official one shown"].append((g["name"], fix.OFFICIAL_NAMES[g["off"]], g["area"], g["off"])); g["nm"] = dict(g.get("nm") or {}, **{"x": g["name"]}); g["name"] = fix.OFFICIAL_NAMES[g["off"]]
    num = re.sub(r"\s*1/2$", "½", s["num"]).replace(" ", "")
    if re.fullmatch(r"(?:\d{1,3}(?:[a-zA-Z]|bis|½)?|[IVX]{1,4})", num) and num.lower().lstrip("0") != g["ref"].lower().lstrip("0"):
        if g["ref"] and g["ref"].replace(" ", "").lower() != num.lower():
            report["number differs, official one shown"].append((g["name"], g["area"], "osm", g["ref"], "official", num, g["off"])); g["refosm"] = g["ref"]
        elif not g["ref"]:
            report["number from the official list"].append((g["name"], num, g["off"]))
        g["ref"] = num; own, g["own"] = g["own"], False; number_apart(g); g["own"] = own
        g["name"] = re.sub(r"^" + num + r" - ", "", g["name"])
used = {g.get("off") for g in groups} | {g.get("off2") for g in groups}
for o, s in slopes.items():
    if o not in used:
        report["official slope not linked"].append((o, s["num"], s["name"], s["area"], s["len"], s["d"]))
report["_counts"] = dict(lifts=len(LIFTS), lifts_official=len(usedl), piste_ways=len(PW), groups=len(groups), groups_official=sum("off" in g for g in groups),
                         edges=len(EDGES), links=collections.Counter(w for _, w in LINKS.values()), areas=len(AREAS))

# ---------------------------------------------------------------- Sellaronda chains
LIFTBY = {l["way"]: i for i, l in enumerate(LIFTS)}
SR = {}
for rid, k in relroute.items():
    ed, lf, miss = [], [], []
    for m in REL[rid]["members"]:
        if m["type"] != "way":
            continue
        if m["ref"] in LIFTBY:
            lf.append([LIFTBY[m["ref"]], 1 if m["role"] != "backward" else -1])
        elif m["ref"] in wayedges:
            ed += [x for x in wayedges[m["ref"]] if x not in ed]
        else:
            miss.append(m["ref"])
    fixed = fix.TOUR.get(k, {})
    ed = [x for x in ed if x not in {y for w in fixed.get("drop", []) for y in wayedges[w]}] + [y for w in fixed.get("add", []) for y in wayedges[w] if y not in ed]
    SR[k] = dict(edges=ed, lifts=lf)
    if miss:
        report["sellaronda member missing"].append((k, miss))

# ---------------------------------------------------------------- write
idx, nodes_out = {}, []


def nid(n):
    if n not in idx:
        idx[n] = len(nodes_out)
        nodes_out.append([round(NODE[n][0] * 1e5), round(NODE[n][1] * 1e5), round(ele(n))])
    return idx[n]


def shape(nodes):
    """Delta-coded 1e-5 degree coordinates (about 1 m)."""
    r, px, py = [], 0, 0
    for n in nodes:
        x, y = round(NODE[n][0] * 1e5), round(NODE[n][1] * 1e5)
        r += [x - px, y - py]; px, py = x, y
    return r


edges_out = []
for e in EDGES:
    a, b = nid(e["nodes"][0]), nid(e["nodes"][-1])
    gentle = e["d"] == 0 and steepest(e["nodes"]) <= 20
    flags = (1 if e["both"] else 0) | (2 if e["free"] else 0) | (4 if e["kind"] == "connection" else 0) | (8 if gentle else 0) | (16 if e["foot"] else 0) | (32 if e["unsure"] else 0)
    if e["d"] == 0 and not gentle and not e["free"] and not e["foot"]:
        report["steep, difficulty unknown (treated as black)"].append((groups[e["g"]]["name"] or groups[e["g"]]["ref"], e["way"], round(steepest(e["nodes"])), round(e["L"])))
    edges_out.append([e["g"], a, b, round(e["L"]), round(e["up"]), round(e["down"]), flags, shape(e["nodes"])])
links_out = [[nid(a), nid(b), round(d), why, LIMIT.get((a, b), 0)] for (a, b), (d, why) in LINKS.items()]
lifts_out = []
for l in LIFTS:
    t, o = l["t"], l.get("off")
    winter = (o or {}).get("sched", [])
    x = dict(n=(t.get("name") or (o or {}).get("name") or "").strip(), ref=(t.get("ref") or (o or {}).get("num") or "").strip(), t=l["type"], a=nid(l["nodes"][0]), b=nid(l["nodes"][-1]),
             len=round(l["len"]), dz=round(l["dz"]), min=round(l["min"], 1), est=1 if l["src"] == "est" else 0, two=(2 if l.get("guess") else 1) if l["two"] else 0, area=l["area"], rid=l["rid"], g=shape(l["nodes"]))
    nm = names(t)
    if o and o["id"] in fix.LIFT_NAMES:
        x.update(fix.LIFT_NAMES[o["id"]]); nm = {}
    if t.get("ref") == "":
        x["ref"] = ""
    if o and o["num"].strip() and o["num"].strip().lower() != x["ref"].lower() and o["id"] not in fix.LIFT_NUMBERS_CROSSED and "ref" not in fix.LIFT_NAMES.get(o["id"], {}):  # as with the runs: the official number, the other one stays on the page and in the search
        report["lift number differs, official one shown"].append((x["n"], x["area"], x["ref"], o["num"], o["id"]))
        if x["ref"] and digits(x["ref"]) != digits(o["num"]): x["r2"] = x["ref"]  # 05 is 5
        x["ref"] = o["num"].strip()
    if nm: x["nm"] = nm
    if l["mid"]: x["mid"] = [nid(n) for n in l["mid"]]
    if o: x["off"] = o["id"]
    if winter: x["h"] = [list(s) for s in winter]
    lifts_out.append(x)
groups_out = []
for g in groups:
    x = dict(n=g["name"], ref=g["ref"], d=g["d"], area=g["area"], rid=g["rid"], len=round(g["len"]))
    if g["nm"]: x["nm"] = g["nm"]
    if g["kind"] == "connection": x["c"] = 1
    if g["free"]: x["f"] = 1
    if g["foot"]: x["w"] = 1
    if "off" in g or "later" in g: x["off"] = g.get("off") or g["later"]
    if "off2" in g: x["off2"] = g["off2"]  # status only when both records agree
    if "do" in g: x["do"] = g["do"]
    if g["ways"][0] in fix.ONLY_OPEN: x["oo"] = 1
    if g["ways"][0] in fix.UNCONTROLLED: x["un"] = 1
    if "refosm" in g: x["r2"] = g["refosm"]
    if any(w in TRACED_WAYS for w in g["ways"]): x["x"] = 1
    groups_out.append(x)
title = {k: {i["Id"].split(":")[-1]: [((i.get("Detail") or {}).get(la) or {}).get("Title") or "" for la in ("it", "de", "en")] + [i["Shortname"]] for i in dss if f":{k}:" in i["Id"]} for k in ("lift", "slope")}
naming.finish(lifts_out, title["lift"], True, report); naming.finish(groups_out, title["slope"], False, report)
assert fix.used == fix.NAMES.keys() | fix.ITALIAN.keys(), f"names that are not on the map any more: {(fix.NAMES.keys() | fix.ITALIAN.keys()) - fix.used}"
areas_out = [dict(d=a["d"], n=a["name"], f=1 if a["free"] else 0, g=shape(a["nodes"])) for a in AREAS]
# one soft outline and one label point per ski area, for the far view
regions_out = {}
for a in sorted({l["area"] for l in LIFTS}):
    ls = [shapes.line(l["g"]) for l in lifts_out if l["area"] == a]
    ps = [shapes.line(e[7]) for e in edges_out if groups_out[e[0]]["area"] == a and not e[6] & 2]
    main = max(shapes.around(ls, 900).geoms, key=lambda g: g.area)
    mid = unary_union([l for l in ls if l.intersects(main)]).centroid
    regions_out[a] = dict(c=[round(v * 1e5) for v in lonlat(mid.x, mid.y)], g=shapes.encode(shapes.around(ls + ps)))
json.dump(dict(osm=raw["osm3s"]["timestamp_osm_base"][:10], hours=HOURS_DATE, nodes=nodes_out, edges=edges_out, links=links_out, lifts=lifts_out, pistes=groups_out, areas=areas_out, regions=regions_out, sella=SR),
          open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(dict(report, _ways=[g["ways"] for g in groups]), open(REPORT, "w"), ensure_ascii=False, indent=1, default=str)
print(json.dumps(report["_counts"], default=str))
for k, v in report.items():
    if k != "_counts":
        print(f"\n== {k}: {len(v)}")
        for x in v[:60]:
            print("  ", x)
