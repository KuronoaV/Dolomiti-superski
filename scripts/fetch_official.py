"""Download the official Dolomiti Superski lift and slope records from the South Tyrol Open Data Hub (CC0, no key).

usage: fetch_official.py OUT.json
"""
import json, sys, urllib.request

items, page = [], 1
while True:
    url = f"https://tourism.opendatahub.com/v1/ODHActivityPoi?source=dss&pagesize=500&pagenumber={page}"
    d = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "ski-map-build"}), timeout=90).read())
    items += d["Items"]
    if page >= d["TotalPages"]:
        break
    page += 1
json.dump(items, open(sys.argv[1], "w"), ensure_ascii=False)
print(len(items), "records, newest change", max(i.get("LastChange") or "" for i in items))
