"""Download OpenStreetMap ski, service and place data for the map area (ODbL) through public Overpass servers.

usage: fetch_osm.py OUTDIR [ski food service place hut stay address]
"""
import json, os, sys, time, urllib.parse, urllib.request
from region import BBOX

OUT = sys.argv[1]
SPLIT = (3, 2)  # the area is asked for in pieces, public servers time out on large requests
SERVERS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
HUT = "rifugio|h.tte|baita|utia|.tia|malga|alm|schwaige|baito|refuge|capanna|berggasthof|casera|tabi"
QUERIES = {
    "ski": """(way["piste:type"];relation["piste:type"];way["aerialway"];node["aerialway"];
      relation["route"~"piste|ski"];way["railway"="funicular"];);out body;>;out skel qt;""",
    "food": 'nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|food_court)$"];out tags center qt;',
    "service": """(nwr["amenity"~"^(toilets|doctors|clinic|hospital|pharmacy|first_aid)$"];nwr["emergency"~"^(first_aid|ski_patrol|defibrillator|mountain_rescue|ambulance_station|air_rescue_service)$"];
      nwr["tourism"~"^(alpine_hut|wilderness_hut)$"];);out tags center qt;""",
    "place": """(node["place"~"^(city|town|village|hamlet|suburb|locality)$"];node["natural"~"^(peak|saddle)$"];
      node["mountain_pass"="yes"];);out tags center qt;""",
    "hut": f'nwr["tourism"~"^(hotel|guest_house|chalet)$"]["name"~"{HUT}",i];out tags center qt;',
    "stay": 'nwr["tourism"~"^(hotel|guest_house|apartment|chalet|hostel|motel|alpine_hut|camp_site)$"]["name"];out tags center qt;',
    "address": 'nwr["addr:housenumber"]["addr:street"];out tags center qt;',
}


def ask(q, label):
    for attempt in range(9):
        url = SERVERS[attempt % len(SERVERS)]
        try:
            req = urllib.request.Request(url, urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": "ski-map-build"})
            d = json.loads(urllib.request.urlopen(req, timeout=150).read())
            if d.get("remark"):
                raise ValueError(d["remark"])
            return d
        except Exception as e:  # noqa: BLE001 - any failure means: try the other server
            print(label, "retry:", str(e)[:120], file=sys.stderr)
            time.sleep(4 * (attempt + 1))
    sys.exit(f"{label}: all servers failed")


w, s, e, n = BBOX
nx, ny = SPLIT
os.makedirs(OUT, exist_ok=True)
for name in sys.argv[2:] or QUERIES:
    merged, head = {}, None
    for i in range(nx):
        for j in range(ny):
            bb = ",".join(f"{v:.4f}" for v in (s + (n - s) * j / ny, w + (e - w) * i / nx, s + (n - s) * (j + 1) / ny, w + (e - w) * (i + 1) / nx))
            d = ask(f"[out:json][timeout:140][bbox:{bb}];{QUERIES[name]}", f"{name} {i}{j}")
            head = min(head or d["osm3s"]["timestamp_osm_base"], d["osm3s"]["timestamp_osm_base"])
            for x in d["elements"]:
                k = (x["type"], x["id"])
                if k not in merged or "tags" in x:  # the copy with tags wins
                    merged[k] = x
    json.dump(dict(osm3s=dict(timestamp_osm_base=head), elements=list(merged.values())), open(f"{OUT}/{name}.json", "w"))
    print(name, len(merged), head)
