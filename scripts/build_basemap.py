"""Trim a vector base map extract (OpenStreetMap, ODbL) to what a ski map needs.

usage: build_basemap.py EXTRACT.pmtiles SKI.json OUTDIR [SURROUNDINGS.pmtiles]
The optional second extract (zoom 7 to 9, area WIDE in region.py) fills the far view up to the edges of the screen.
Output: far-z-x-y.gz, one file per tile of zoom 7 to 9; mid-x-y.gz, one per zoom 10 tile with zoom 10 and 11; x-y.gz, the same squares with
zoom 12 to 14. The first map appears after two or three small files.
Each file is gzip over: uint32 length of a JSON index, the index {"z/x/y": [offset, size]}, then vector tiles.
Zoom 13 and 14 exist only near pistes and lifts, elsewhere the app keeps showing zoom 12.
"""
import collections, gzip, json, os, shutil, struct, sys
from concurrent.futures import ProcessPoolExecutor
import mapbox_vector_tile as mvt
from pmtiles.reader import MmapSource, Reader, all_tiles
from shapely.geometry import mapping, shape
from near import Near

SRC, SKI, OUT = sys.argv[1:4]
AROUND = sys.argv[4] if len(sys.argv) > 4 else None
NEAR = 2500
LANDUSE = {"forest": "forest", "wood": "forest", "residential": "residential", "industrial": "residential", "commercial": "residential",
           "glacier": "glacier", "bare_rock": "rock", "scree": "rock"}
UNITS = 4096
# grid of the stored coordinates, simplification in grid units, smallest polygon kept (grid units squared)
DETAIL = {7: (1024, 1.6, 24), 8: (1024, 1.6, 24), 9: (1024, 1.6, 22), 10: (1024, 1.5, 20), 11: (1024, 1.4, 16), 12: (2048, 1.6, 24), 13: (2048, 1.4, 20), 14: (2048, 1.2, 14)}


def wanted(layer, p, z):
    k = p.get("kind")
    if layer == "landuse":
        return LANDUSE.get(k)
    if layer == "water":
        if k in ("swimming_pool", "fountain", "ditch", "drain") or (k == "stream" and z < 14):
            return None
        return "river" if k in ("river", "canal") else "stream" if k == "stream" else "water"
    if layer == "roads":
        if k in ("highway", "major_road") or (k == "minor_road" and z >= 12) or (k == "rail" and z >= 10):
            return k
        return None
    if layer == "buildings":
        return "building" if z >= 14 else None
    return "cliff" if k == "cliff" and z >= 13 else None


def trim(job):
    (z, x, y), data = job
    t = mvt.decode(gzip.decompress(data), default_options={"y_coord_down": True})
    grid, tol, small = DETAIL[z]
    layers = []
    for name in ("landuse", "water", "roads", "buildings", "earth"):
        src = t.get(name)
        if not src:
            continue
        f = grid / src["extent"]
        out = []
        for ft in src["features"]:
            k = wanted(name, ft["properties"], z)
            if not k:
                continue
            g = shape(ft["geometry"])
            if g.is_empty or g.geom_type in ("Point", "MultiPoint"):
                continue
            line = "Line" in g.geom_type
            s = g.simplify(tol / f * (0.6 if name == "buildings" else 1), preserve_topology=not line)
            parts = [q for q in getattr(s, "geoms", [s]) if line or q.area * f * f >= (4 if name == "buildings" else small)]
            for q in parts:
                p = {"k": k}
                if ft["properties"].get("is_tunnel"):
                    p["t"] = 1
                c = mapping(q)
                sc = lambda ring: [(round(a * f), round(b * f)) for a, b in ring]
                if line:
                    pts = sc(c["coordinates"])
                    if len(set(pts)) < 2:
                        continue
                    out.append({"geometry": {"type": "LineString", "coordinates": pts}, "properties": p})
                else:
                    rings = [sc(r) for r in c["coordinates"]]
                    rings = [r for i, r in enumerate(rings) if len(set(r)) > 2]
                    if rings:
                        out.append({"geometry": {"type": "Polygon", "coordinates": rings}, "properties": p})
        if out:
            layers.append(mvt.encode([{"name": name, "features": out}], default_options={"y_coord_down": True, "extents": grid}))
    return (z, x, y), b"".join(layers)


def write(path, tiles):
    index, off = {}, 0
    for k, b in tiles.items():
        index[k] = [off, len(b)]; off += len(b)
    head = json.dumps(index, separators=(",", ":")).encode()
    with open(path, "wb") as f:
        f.write(gzip.compress(struct.pack("<I", len(head)) + head + b"".join(tiles.values()), 9, mtime=0))
    return os.path.getsize(path)


if __name__ == "__main__":
    near = Near(SKI, NEAR)
    src = MmapSource(open(SRC, "rb"))
    jobs = {t: d for t, d in all_tiles(src) if t[0] >= 7 and (t[0] <= 12 or near(*t))}
    if AROUND:
        jobs.update({t: d for t, d in all_tiles(MmapSource(open(AROUND, "rb"))) if 7 <= t[0] <= 9})
    jobs = sorted(jobs.items())
    packs, stats = collections.defaultdict(dict), collections.Counter()
    with ProcessPoolExecutor(4) as ex:
        for (z, x, y), b in ex.map(trim, jobs, chunksize=40):
            stats[z] += len(b)
            packs[f"far-{z}-{x}-{y}" if z <= 9 else f"{'mid-' if z <= 11 else ''}{x >> (z - 10)}-{y >> (z - 10)}"][f"{z}/{x}/{y}"] = b
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    sizes = {k: write(f"{OUT}/{k}.gz", v) for k, v in sorted(packs.items())}
    print(len(jobs), "tiles, raw MB", {k: round(v / 1e6, 2) for k, v in sorted(stats.items())})
    print("packed MB", {k: round(v / 1e6, 2) for k, v in sizes.items()}, "total", round(sum(sizes.values()) / 1e6, 2))
