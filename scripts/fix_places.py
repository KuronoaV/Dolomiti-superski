"""Applies the corrections in place_fixes.json to docs/data/pois.json and docs/data/eat.json. Run after build_eat.py.

usage: fix_places.py DATADIR

Found by comparing the places with their own websites, the guides and the winter lists of the valleys (sources are in the
file): wrong positions, places listed twice, closed huts, missing huts, awards of another restaurant, clumsy descriptions.
A place is found by the name and position it has after build_eat.py. Running it twice changes nothing.
"""
import json, os, sys

DATA = sys.argv[1]
fix = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "place_fixes.json")))
pois, eat = json.load(open(f"{DATA}/pois.json")), json.load(open(f"{DATA}/eat.json"))
recs = {id(o): eat["places"][o["e"]] for o in pois if "e" in o}
key = lambda n, lon, lat: (n, round(lon, 5), round(lat, 5))
at, missing = {key(o["n"], *o["p"]): o for o in pois}, []


def find(where):
    o = at.get(key(*where))
    if o is None: missing.append(where[0])
    return o


for where, it, en in fix["text"]:
    o = find(where)
    if o is not None: recs[id(o)].update(it=it, en=en)
gone = {id(o) for o in (find(where) for where, _ in fix["remove"]) if o is not None}
for c in fix["change"]:
    o = find(c["at"])
    if o is None: continue
    o.update(c["set"]); r = recs.setdefault(id(o), {"t": "hut" if o["k"] == "hut" else "restaurant"}) if c["eat"] else None
    for k, v in c["eat"].items():
        if v is None: r.pop(k, None)
        else: r[k] = v
for keep, drop in fix["twice"]:  # one house, two entries: what the better one lacks comes from the other
    a, b = find(keep), find(drop)
    if a is None or b is None: continue
    if id(b) in recs:
        r = recs.setdefault(id(a), {"t": recs[id(b)]["t"]})
        for k, v in recs[id(b)].items():
            if k != "t" and not (k == "c" and "it" in r): r.setdefault(k, v)
    if "nm" in b and "nm" not in a: a["nm"] = b["nm"]
    gone.add(id(b))
for where, name in fix["spelling"]:
    o = find(where)
    if o is None: continue
    if o["k"] == "hamlet": o["nm"] = {"alt": o["nm"]["it"]}  # still found under the other name
    o["n"] = name
for o in pois:  # German names from long ago that nobody uses today (Kanzenei for Canazei): the place is still found by them
    if o["k"] == "town" and o["n"] in fix["historic"] and "de" in o.get("nm", {}):
        o["nm"]["alt"] = "; ".join(filter(None, [o["nm"].get("alt"), o["nm"].pop("de")]))
known = {o["n"] for o in pois}
for a in fix["add"]:
    if a["poi"]["n"] in known if a["poi"]["n"] else any(o["k"] == a["poi"]["k"] and o["p"] == a["poi"]["p"] for o in pois): continue  # toilets have no name
    o = dict(a["poi"], x=1); pois.append(o)
    if "eat" in a: recs[id(o)] = dict(a["eat"])
pois = [o for o in pois if id(o) not in gone]
url = fix["seasonSource"]
if url not in eat["urls"]: eat["urls"].append(url)
names = {}
for o in pois:
    if o["k"] in ("hut", "food", "bar"): names.setdefault(o["n"], []).append(o)
for name, *season in fix["season"]:
    if len(names.get(name, [])) != 1: missing.append(f"season {name}: {len(names.get(name, []))}"); continue
    r = recs[id(names[name][0])]; r["w"] = "open"; r["s"] = [eat["urls"].index(url), *season]
places = []
for o in pois:
    o.pop("e", None)
    if id(o) in recs: o["e"] = len(places); places.append(recs[id(o)])
german = eat.pop("de", {})
for r in places:  # the German text of the same Italian one, next to it
    if r.get("it") in german: r["de"] = german[r["it"]]
eat["places"] = places
json.dump(eat, open(f"{DATA}/eat.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(pois, open(f"{DATA}/pois.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(len(pois), "places,", len(places), "with a food record, German text missing for", sum("it" in r and "de" not in r for r in places), "; not found (already changed?):", missing)
