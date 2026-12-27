"""The area the map covers: all twelve Dolomiti Superski areas, with a small margin."""
BBOX = (11.36, 46.18, 12.54, 46.90)  # west, south, east, north


def inside(p, margin=0.0):
    return BBOX[0] + margin < p[0] < BBOX[2] - margin and BBOX[1] + margin < p[1] < BBOX[3] - margin
