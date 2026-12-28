"""Winter satellite picture of the map area from free Copernicus Sentinel-2 L2A scenes, as WebP map tiles.

usage: build_satellite.py SKI.json WORKDIR OUTDIR [step ...]
steps: search download mosaic composite tone tiles (default: all, finished files in WORKDIR are kept)
needs: numpy scipy pillow pyproj rasterio shapely (and near.py, region.py of this project)

Attribution that must be shown with the tiles: "Contains modified Copernicus Sentinel data 2026".

How it works
1. search     The public catalogue Earth Search lists the scenes of the two chosen days.
2. download   Only the needed window of bands B04 B03 B02 B08 (10 m) and SCL (classes, 20 m) is read from the open COGs.
3. mosaic     The four scenes of one day (all in UTM zone 32, same 10 m grid) are matched in their overlaps and joined.
4. composite  26 February is the picture. 28 March (sun 12 degrees higher) fills its cast shadows, contrails and clouds.
5. tone       Reflectance becomes a picture: bright snow with relief, green forest, light neutral shadows.
6. tiles      Web Mercator, 512 px, zoom 7 to 12 everywhere, zoom 13 near pistes and lifts, white outside the area.
"""
import json, math, os, shutil, sys, time, urllib.request
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator

SKI, WORK, OUT = (os.path.abspath(p) for p in sys.argv[1:4])
sys.path += [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(SKI), "..", "..", "scripts")]
from region import BBOX  # west, south, east, north

BASE, FILL = "2026-02-26", "2026-03-28"  # chosen by eye: no clouds, full snow / no clouds, high sun
SCENES = ("32TQS", "32TPS", "32TPT", "32TQT")  # the first one is the reference for brightness
BANDS = ("B04", "B03", "B02", "B08")
ASSET = {"B04": "red", "B03": "green", "B02": "blue", "B08": "nir", "SCL": "scl"}
AGENT = "ski-map-build/1.0"
JOBS = 2  # processes; downloads use up to 3, each with one request at a time
FADE = 1600  # metres outside the area over which the picture fades to white (zoom 12 tiles end 1.7 km outside)
NEAR = 2500  # metres: zoom 13 only this close to a piste or lift, as for the terrain and the base map
QUALITY = {7: 80, 8: 80, 9: 76, 10: 70, 11: 62, 12: 50, 13: 50}

# Contrails of aircraft on 26 February, seen as rainbow lines because the bands look in slightly different directions:
# UTM 32 points along the line and half width in metres. They are filled from March.
CONTRAILS = [
    ([(711600, 5203000), (724600, 5199050)], 170),
    ([(724300, 5198900), (729300, 5197300)], 230),
    ([(757450, 5199650), (760200, 5202300)], 130),
    ([(683000, 5126000), (685360, 5124650), (685600, 5124350), (688280, 5122630), (690880, 5120990)], 170),
    ([(747280, 5133200), (747280, 5124500)], 80),
]


# ---------------------------------------------------------------- the common 10 m grid (UTM zone 32)
def frame():
    from rasterio.warp import transform_bounds
    m = (FADE + 600) / 111195
    w, s, e, n = BBOX[0] - m / math.cos(math.radians(BBOX[1])), BBOX[1] - m, BBOX[2] + m / math.cos(math.radians(BBOX[1])), BBOX[3] + m
    l, b, r, t = transform_bounds(4326, 32632, w, s, e, n, densify_pts=50)
    x0, y1 = math.floor(l / 10) * 10, math.ceil(t / 10) * 10
    return x0, y1, math.ceil((r - x0) / 10), math.ceil((y1 - b) / 10)


X0, Y1, NX, NY = frame()  # left and top edge in metres, size in pixels


def rows(n=1100):
    return [(r, min(r + n, NY)) for r in range(0, NY, n)]


def store(name, dtype=None, shape=None):
    """A big array on disk, shared by the processes."""
    path = f"{WORK}/{name}.npy"
    return np.lib.format.open_memmap(path, "w+", dtype, shape) if shape else np.load(path, mmap_mode="r+")


# ---------------------------------------------------------------- 1. search
def search():
    body = {"collections": ["sentinel-2-l2a"], "bbox": list(BBOX), "limit": 250, "datetime": f"{BASE}T00:00:00Z/{FILL}T23:59:59Z"}
    req = urllib.request.Request("https://earth-search.aws.element84.com/v1/search", json.dumps(body).encode(),
                                 {"Content-Type": "application/json", "User-Agent": AGENT})
    found = json.load(urllib.request.urlopen(req, timeout=60))["features"]
    items = {}
    for f in sorted(found, key=lambda f: f["id"]):
        p, tile = f["properties"], f["id"].split("_")[1]
        day = p["datetime"][:10]
        if day not in (BASE, FILL) or tile not in SCENES:
            continue
        # The files are already corrected for the -1000 offset of processing baseline 04.00 and later (dark water is near 0),
        # although "raster:bands" still lists it: reflectance = value / 10000.
        if not p["earthsearch:boa_offset_applied"]:
            raise SystemExit(f"{f['id']}: offset not applied, subtract 1000 first")
        items[f"{day}/{tile}"] = {"id": f["id"], "time": p["datetime"], "cloud": p["eo:cloud_cover"], "sun": p["view:sun_elevation"],
                                  "href": {b: f["assets"][a]["href"] for b, a in ASSET.items()}}
    missing = [f"{d}/{t}" for d in (BASE, FILL) for t in SCENES if f"{d}/{t}" not in items]
    if missing:
        raise SystemExit(f"not in the catalogue: {missing}")
    json.dump(items, open(f"{WORK}/scenes.json", "w"), indent=1)
    for k, i in items.items():
        print(f"  {i['id']}  {i['time'][:16]}  cloud {i['cloud']:.2f} %  sun {i['sun']:.1f} deg")


# ---------------------------------------------------------------- 2. download
def fetch(job):
    """Read one window from a cloud optimized GeoTIFF with range requests, one at a time."""
    import rasterio
    from rasterio.windows import Window
    href, path = job
    if os.path.exists(path):
        return 0
    env = dict(GDAL_HTTP_USERAGENT=AGENT, GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MULTIRANGE="SERIAL",
               GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MAX_RETRY="6",
               GDAL_HTTP_RETRY_DELAY="3", GDAL_HTTP_TIMEOUT="90", GDAL_CACHEMAX=512 * 2 ** 20)
    for attempt in range(4):
        try:
            with rasterio.Env(**env), rasterio.open("/vsicurl/" + href) as d:
                t = d.transform
                c0, c1 = max(0, math.floor((X0 - t.c) / t.a)), min(d.width, math.ceil((X0 + 10 * NX - t.c) / t.a))
                r0, r1 = max(0, math.floor((t.f - Y1) / t.a)), min(d.height, math.ceil((t.f - Y1 + 10 * NY) / t.a))
                win = Window(c0, r0, c1 - c0, r1 - r0)
                a = d.read(1, window=win)
                prof = dict(driver="GTiff", width=a.shape[1], height=a.shape[0], count=1, dtype=a.dtype, crs=d.crs, nodata=0,
                            transform=d.window_transform(win), tiled=True, compress="deflate", zlevel=1, predictor=1 if a.dtype == np.uint8 else 2)
            with rasterio.open(path + ".part", "w", **prof) as o:
                o.write(a, 1)
            os.rename(path + ".part", path)
            return os.path.getsize(path)
        except rasterio.errors.RasterioError as e:
            print("  again:", e, flush=True)
            time.sleep(10 * (attempt + 1))
    raise SystemExit(f"no answer for {href}")


def download():
    items = json.load(open(f"{WORK}/scenes.json"))
    os.makedirs(f"{WORK}/src", exist_ok=True)
    jobs = [(i["href"][b], f"{WORK}/src/{i['id']}_{b}.tif") for i in items.values() for b in (*BANDS, "SCL")]
    with ProcessPoolExecutor(3) as ex:
        print(f"  {len(jobs)} windows, {sum(ex.map(fetch, jobs)) / 1e6:.0f} MB read")


# ---------------------------------------------------------------- 3. mosaic
def placed(path):
    """One scene on the common grid, and how deep each pixel lies inside the scene (0 at its edge, 1 from 3 km on)."""
    import rasterio
    with rasterio.open(path) as d:
        a, t = d.read(1), d.transform
    k = round(t.a / 10)
    if k > 1:
        a = a.repeat(k, 0).repeat(k, 1)
    r0, c0 = round((Y1 - t.f) / 10), round((t.c - X0) / 10)
    out = np.zeros((NY, NX), a.dtype)
    r, c = slice(max(r0, 0), min(r0 + a.shape[0], NY)), slice(max(c0, 0), min(c0 + a.shape[1], NX))
    out[r, c] = a[r.start - r0:r.stop - r0, c.start - c0:c.stop - c0]
    # Sentinel-2 scenes are 109.8 km squares on a 100 km raster, so the window tells which edges are scene edges
    tile = os.path.basename(path).split("_")[1]
    left, top = {"P": 600000, "Q": 699960}[tile[3]], {"S": 5200020, "T": 5300040}[tile[4]]
    x, y = X0 + 10 * np.arange(NX) + 5, Y1 - 10 * np.arange(NY) - 5
    depth = lambda v, lo: np.clip(np.minimum(v - lo, lo + 109800 - v) / 3000, 0, 1)
    return out, (depth(y, top - 109800)[:, None] * depth(x, left)[None]).astype(np.float32)


def join(job):
    day, band = job
    items = json.load(open(f"{WORK}/scenes.json"))
    paths = [f"{WORK}/src/{items[f'{day}/{t}']['id']}_{band}.tif" for t in SCENES]
    name = f"{day}_{band}"
    if os.path.exists(f"{WORK}/{name}.npy"):
        return f"  {name} kept"
    if band == "SCL":
        out = np.zeros((NY, NX), np.uint8)
        for p in paths:
            a, _ = placed(p)
            out = np.where(out == 0, a, out)
        np.save(f"{WORK}/{name}.npy", out)
        return f"  {name}: outside the scenes {(out == 0).mean() * 100:.3f} %"
    total = weight = None
    note = []
    for p in paths:
        a, w = placed(p)
        a = a.astype(np.float32); w = w * (a > 0)
        if total is None:
            total, weight = a * w, w
            continue
        both = (weight > 0) & (w > 0)
        u, v = a[both][::5], (total[both] / weight[both])[::5]
        hi, lo = (u > 4000) & (v > 4000), (u < 1200) & (v < 1200)
        gain = np.median(v[hi] / u[hi]); offset = np.median(v[lo] - gain * u[lo])
        note.append(f"{gain:.3f}{offset:+.0f}")
        total += (a * gain + offset) * w; weight += w
    out = np.where(weight > 0, np.clip(total / np.maximum(weight, 1e-6), 1, 30000), 0).round().astype(np.uint16)
    np.save(f"{WORK}/{name}.npy", out)
    return f"  {name}: neighbours matched {' '.join(note)}"


def mosaic():
    with ProcessPoolExecutor(JOBS) as ex:
        for line in ex.map(join, [(d, b) for d in (BASE, FILL) for b in (*BANDS, "SCL")]):
            print(line, flush=True)


# ---------------------------------------------------------------- 4. composite
def light(a):
    return .25 * a[..., 0] + .6 * a[..., 1] + .15 * a[..., 2]


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def disc(r):
    y, x = np.mgrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r + .5


def scene(day, r0, r1, every=1):
    return np.stack([np.load(f"{WORK}/{day}_{b}.npy", mmap_mode="r")[r0:r1:every, ::every] for b in BANDS], -1).astype(np.float32) / 1e4


def corridor(r0, r1):
    """1 inside the contrails, soft over 60 m at the border."""
    y, x = np.mgrid[r0:r1, 0:NX]
    x, y = X0 + 10. * x + 5, Y1 - 10. * y - 5
    out = np.zeros(x.shape, np.float32)
    for pts, half in CONTRAILS:
        if max(p[1] for p in pts) + 500 < y.min() or min(p[1] for p in pts) - 500 > y.max():
            continue
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            dx, dy = bx - ax, by - ay
            t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
            out = np.maximum(out, 1 - step(half, half + 60, np.hypot(x - ax - t * dx, y - ay - t * dy)))
    return out


def blend(job):
    r0, r1, gain, offset = job
    m = 70
    a0, a1 = max(r0 - m, 0), min(r1 + m, NY)
    base, other = scene(BASE, a0, a1), scene(FILL, a0, a1)
    cls = [np.load(f"{WORK}/{d}_SCL.npy", mmap_mode="r")[a0:a1] for d in (BASE, FILL)]
    other = np.maximum(other * gain + offset * np.exp(-other / .15), 0)  # same snow and same forest brightness as the base
    # Where is March clearly brighter? There the base lies in the shadow of a mountain (or has no snow yet).
    e = .02
    d = ndi.gaussian_filter(np.log(light(other) + e) - np.log(light(base) + e), 1.5)
    w = ndi.grey_opening(step(.25, .6, d), footprint=disc(1))  # without single pixels
    w = ndi.grey_dilation(w, footprint=disc(5))  # over the edge of the shadow into the sun, where both days look alike
    w *= 1 - ndi.gaussian_filter(step(.12, .35, -d), 1)  # but never lose snow of the base
    w = ndi.gaussian_filter(w, 2.5)
    # Clouds and cirrus of March (small patches are only bright rock) are not used
    cloud = ndi.binary_opening(np.isin(cls[1], (3, 8, 9, 10)), disc(2))
    w *= 1 - np.clip(ndi.gaussian_filter(ndi.binary_dilation(cloud, disc(12)).astype(np.float32), 4), 0, 1)
    # Contrails of the base: March, with the local brightness and colour of the surroundings of February
    c = corridor(a0, a1)
    if c.any():
        out = (1 - c) ** 4 + 1e-4
        ratio = np.clip(np.log(base + e) - np.log(other + e), -2, 2)
        near = ndi.gaussian_filter(out, 14)[..., None]
        local = np.stack([ndi.gaussian_filter(ratio[..., i] * out, 14) for i in range(4)], -1) / near
        patch = np.maximum(np.exp(local) * (other + e) - e, 0)
        base = base * (1 - c[..., None]) + patch * c[..., None]
    w = w[..., None]
    res = base * (1 - w) + other * w
    s = slice(r0 - a0, r0 - a0 + r1 - r0)
    store("composite")[r0:r1] = np.clip(res[s] * 1e4, 1, 30000).round().astype(np.uint16)
    store("weight")[r0:r1] = (w[s, :, 0] * 255).round().astype(np.uint8)
    return float(w[s].mean()), r1 - r0


def composite():
    # One gain (sunny snow) and one offset (sunny forest) per band make March look like February
    a, b = scene(BASE, 0, NY, 7), scene(FILL, 0, NY, 7)
    ya, yb = light(a), light(b)
    snow = (ya > .7) & (yb > .7) & (ya < 1.2) & (yb < 1.2)
    wood = (ya > .02) & (ya < .05) & (yb > .01) & (yb < .08)
    gain = np.array([np.median(a[..., i][snow] / b[..., i][snow]) for i in range(4)], np.float32)
    offset = np.array([np.median(a[..., i][wood] - gain[i] * b[..., i][wood]) for i in range(4)], np.float32)
    print("  gain", gain.round(3), "offset", offset.round(4))
    store("composite", np.uint16, (NY, NX, 4)); store("weight", np.uint8, (NY, NX))
    with ProcessPoolExecutor(JOBS) as ex:
        share = list(ex.map(blend, [(r0, r1, gain, offset) for r0, r1 in rows()]))
    print(f"  {sum(s * n for s, n in share) / NY * 100:.1f} % of the picture comes from {FILL}")


# ---------------------------------------------------------------- 5. tone
E = .012
# brightness of the picture (0..255) for a reflectance: snow keeps its relief up to 1.7, forest stays above black
CURVE = [(0, 24), (.01, 36), (.02, 48), (.04, 65), (.08, 89), (.15, 119), (.25, 149), (.4, 178), (.6, 206), (.8, 225), (1, 239), (1.25, 249), (1.7, 255)]
CURVE = PchipInterpolator([math.log(a + E) for a, _ in CURVE], [b / 255 for _, b in CURVE])
FOREST = np.array([-.16, .08, -.19], np.float32)  # log colour of a dark green


def guided(x, r, eps, guide=None):
    """Smoothing that keeps edges: small undulations go, the step from snow to forest stays."""
    box = lambda v: ndi.uniform_filter(v, 2 * r + 1, mode="nearest")
    g = x if guide is None else guide
    mg, mx = box(g), box(x)
    a = (box(g * x) - mg * mx) / (box(g * g) - mg * mg + eps)
    return box(a) * g + box(mx - a * mg)


def tone(a):
    """Reflectance (red, green, blue, infrared) to picture values 0..1"""
    rgb = np.maximum(a[..., :3], 0) + np.array([.004, .005, .006], np.float32)
    veg = step(.35, .62, (a[..., 3] - a[..., 0]) / (a[..., 3] + a[..., 0] + .02))
    y = light(rgb)
    rgb = rgb * (np.hypot(y, .035 * (1 - veg)) / y)[..., None]  # rock walls that the data has set to zero become dark grey
    y = light(rgb)
    ly = np.log(y + E)
    # Relief: strengthen what is smaller than about 250 m, most where the contrast is weak (snow, shadows, haze)
    smooth = guided(ly, 12, .03)
    fine = ly - smooth
    spread = np.sqrt(ndi.uniform_filter(fine * fine, 25, mode="nearest"))
    gain = np.clip((.17 / (spread + .035)) ** .75, 1, 2.1)
    v = CURVE(np.clip(smooth + gain * fine, math.log(E), math.log(1.7 + E))).astype(np.float32)
    # Colour: calmed down, blue (light of the sky in the shadows) most, snow nearly neutral, forest towards green
    hue = np.log(rgb / y[..., None])
    hue = np.stack([guided(hue[..., i], 3, .02, ly) for i in range(3)], -1)
    keep = .56 - .34 * step(-.05, .20, hue[..., 2] - hue[..., 0])
    keep += (np.minimum(keep, .24) - keep) * step(.35, .7, y)
    green = .65 * veg * (1 - step(.06, .16, y))
    hue = (1 - green)[..., None] * keep[..., None] * hue + green[..., None] * FOREST
    return np.clip(v[..., None] * np.exp(hue), 0, 1)


def toned(job):
    r0, r1 = job
    a0, a1 = max(r0 - 64, 0), min(r1 + 64, NY)
    p = tone(store("composite")[a0:a1].astype(np.float32) / 1e4)
    store("picture")[r0:r1] = (p[r0 - a0:r0 - a0 + r1 - r0] * 65535).round().astype(np.uint16)


def picture():
    store("picture", np.uint16, (NY, NX, 3))
    with ProcessPoolExecutor(JOBS) as ex:
        list(ex.map(toned, rows()))


# ---------------------------------------------------------------- 6. tiles
def tile_range(z):
    n = 2 ** z
    x = lambda lon: int((lon + 180) / 360 * n)
    y = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x(BBOX[0]), y(BBOX[3]), x(BBOX[2]), y(BBOX[1])


def finest(job):
    """A block of the zoom 13 picture: resampled from UTM, lightly sharpened, faded to white outside the area."""
    from affine import Affine
    from rasterio.warp import Resampling, reproject
    c0, r0, w, h = job  # pixels of the zoom 13 world
    m = 8
    res = 2 * math.pi * 6378137 / (512 * 2 ** 13)
    left, top = -math.pi * 6378137 + (c0 - m) * res, math.pi * 6378137 - (r0 - m) * res
    # the part of the UTM picture that is needed
    from pyproj import Transformer
    t = np.linspace(0, 1, 9)
    ex = np.concatenate([left + t * (w + 2 * m) * res, np.full(9, left), np.full(9, left + (w + 2 * m) * res), left + t * (w + 2 * m) * res])
    ny = np.concatenate([np.full(9, top), top - t * (h + 2 * m) * res, top - t * (h + 2 * m) * res, np.full(9, top - (h + 2 * m) * res)])
    ux, uy = Transformer.from_crs(3857, 32632, always_xy=True).transform(ex, ny)
    a0, a1 = max(0, int((ux.min() - X0) / 10) - 12), min(NX, int((ux.max() - X0) / 10) + 12)
    b0, b1 = max(0, int((Y1 - uy.max()) / 10) - 12), min(NY, int((Y1 - uy.min()) / 10) + 12)
    out = np.ones((h + 2 * m, w + 2 * m, 3), np.float32)
    if a1 > a0 and b1 > b0:
        src = store("picture")[b0:b1, a0:a1].astype(np.float32) / 65535
        for i in range(3):
            reproject(src[..., i], out[..., i], src_transform=Affine(10, 0, X0 + 10 * a0, 0, -10, Y1 - 10 * b0), src_crs="EPSG:32632", src_nodata=None,
                      dst_transform=Affine(res, 0, left, 0, -res, top), dst_crs="EPSG:3857", dst_nodata=None, init_dest_nodata=False, resampling=Resampling.cubic)
    # Sharpening of the brightness only; the result may leave the range of its neighbours by a little, so that no halos appear
    y = light(out)
    s = y + .7 * (y - ndi.gaussian_filter(y, 1.1))
    s = np.clip(s, ndi.minimum_filter(y, 3) - .02, ndi.maximum_filter(y, 3) + .02)
    out = np.clip(out + (s - y)[..., None], 0, 1)[m:-m, m:-m]
    # distance outside the area
    n = 512 * 2 ** 13
    lon = (c0 + np.arange(w) + .5) / n * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (r0 + np.arange(h) + .5) / n))))
    dx = np.maximum(np.maximum(BBOX[0] - lon, lon - BBOX[2]), 0) * 111320 * math.cos(math.radians(46.5))
    dy = np.maximum(np.maximum(BBOX[1] - lat, lat - BBOX[3]), 0) * 111195
    white = step(0, FADE, np.hypot(dx[None], dy[:, None]))[..., None]
    x0, y0, _, _ = tile_range(13)
    store("z13")[r0 - y0 * 512:r0 - y0 * 512 + h, c0 - x0 * 512:c0 - x0 * 512 + w] = ((out * (1 - white) + white) * 255).round().astype(np.uint8)


def halve(a):
    """Half size, averaged as light and not as paint, so that thin white pistes in the forest stay visible; then a touch of sharpening."""
    lin = (a.astype(np.float32) / 255) ** 2
    lin = (lin[::2, ::2] + lin[1::2, ::2] + lin[::2, 1::2] + lin[1::2, 1::2]) / 4
    v = np.sqrt(lin)
    y = light(v)
    s = np.clip(y + .35 * (y - ndi.gaussian_filter(y, .8)), ndi.minimum_filter(y, 3), ndi.maximum_filter(y, 3))
    return (np.clip(v + (s - y)[..., None], 0, 1) * 255).round().astype(np.uint8)


def write(job):
    from PIL import Image
    z, x, y = job
    x0, y0, _, _ = tile_range(z)
    im = np.array(store(f"z{z}")[(y - y0) * 512:(y - y0 + 1) * 512, (x - x0) * 512:(x - x0 + 1) * 512])
    path = f"{OUT}/{z}/{x}/{y}.webp"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(im).save(path, "WEBP", quality=QUALITY[z], method=6)
    return z, os.path.getsize(path)


def tiles():
    from near import Near
    x0, y0, x1, y1 = tile_range(13)
    store("z13", np.uint8, ((y1 - y0 + 1) * 512, (x1 - x0 + 1) * 512, 3))[:] = 255
    with ProcessPoolExecutor(JOBS) as ex:
        list(ex.map(finest, [(x * 512, y * 512, 1024, min(1024, (y1 + 1 - y) * 512)) for y in range(y0, y1 + 1, 2) for x in range(x0, x1 + 1, 2)]))
    for z in range(12, 6, -1):
        X0_, Y0_, X1_, Y1_ = tile_range(z)
        u = store(f"z{z + 1}")
        a = np.full(((Y1_ - Y0_ + 1) * 1024, (X1_ - X0_ + 1) * 1024, 3), 255, np.uint8)
        ox, oy = x0 * 512 - X0_ * 1024, y0 * 512 - Y0_ * 1024
        a[oy:oy + u.shape[0], ox:ox + u.shape[1]] = u
        small = halve(a)
        store(f"z{z}", np.uint8, small.shape)[:] = small
        x0, y0 = X0_, Y0_
    near = Near(SKI, NEAR)
    jobs = []
    for z in range(7, 14):
        x0, y0, x1, y1 = tile_range(z)
        jobs += [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1) if z < 13 or near(z, x, y)]
    shutil.rmtree(OUT, ignore_errors=True)
    total = {}
    with ProcessPoolExecutor(JOBS) as ex:
        for z, size in ex.map(write, jobs, chunksize=8):
            n, b = total.get(z, (0, 0))
            total[z] = (n + 1, b + size)
    for z, (n, b) in sorted(total.items()):
        print(f"  z{z}: {n} tiles, {b / 1e6:.2f} MB")
    print(f"  total {sum(n for n, _ in total.values())} tiles, {sum(b for _, b in total.values()) / 1e6:.2f} MB")


STEPS = {"search": search, "download": download, "mosaic": mosaic, "composite": composite, "tone": picture, "tiles": tiles}
if __name__ == "__main__":
    os.makedirs(WORK, exist_ok=True)
    for name in sys.argv[4:] or STEPS:
        t = time.time()
        print(name, flush=True)
        STEPS[name]()
        print(f"  {time.time() - t:.0f} s", flush=True)
