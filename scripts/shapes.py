"""Soft outlines around groups of lifts and pistes, for the far view of the map and for "where is my ski pass valid"."""
import math
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import unary_union
from geo import lonlat, xy


def line(flat):
    x = y = 0
    pts = []
    for i in range(0, len(flat), 2):
        x += flat[i]; y += flat[i + 1]
        pts.append(xy(x / 1e5, y / 1e5))
    return LineString(pts if len(pts) > 1 else pts * 2)


def around(lines, reach=420):
    """A calm outline: everything within reach of the lines, small gaps closed, corners rounded."""
    g = unary_union([l.buffer(reach, 8) for l in lines])
    g = g.buffer(700, 12).buffer(-700, 12).simplify(25)
    parts = [Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 2.5e6]) for p in getattr(g, "geoms", [g])]
    return MultiPolygon(parts)


def encode(g):
    """[[ring, hole, ...], ...], each ring as deltas of lon/lat * 1e5"""
    out = []
    for p in getattr(g, "geoms", [g]):
        rings = []
        for r in [p.exterior, *p.interiors]:
            flat, lx, ly = [], 0, 0
            for c in r.coords:
                lon, lat = lonlat(*c)
                x, y = round(lon * 1e5), round(lat * 1e5)
                flat += [x - lx, y - ly]
                lx, ly = x, y
            rings.append(flat)
        out.append(rings)
    return out
