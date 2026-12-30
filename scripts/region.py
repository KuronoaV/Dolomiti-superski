"""The area the map covers: all twelve Dolomiti Superski areas, with a small margin."""
BBOX = (11.36, 46.18, 12.54, 46.90)  # west, south, east, north
FAR = 8000  # metres from the closest piste or lift: a place to eat beyond that belongs to no ski area ("other")
WIDE = (10.6, 45.65, 13.3, 47.45)  # surroundings, only for the far view (zoom 7 to 9)


def inside(p, margin=0.0):
    return BBOX[0] + margin < p[0] < BBOX[2] - margin and BBOX[1] + margin < p[1] < BBOX[3] - margin
