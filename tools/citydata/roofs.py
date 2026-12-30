"""Heights and roof shapes of buildings from the LiDAR surface inside each footprint.

Each candidate roof (flat, gabled, hipped, pyramid, lean-to) is a simple function between 0 at the eaves and 1 at
the ridge. A least-squares fit gives its eaves height and rise. The simplest shape that explains the surface wins.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage
from shapely.geometry import Polygon

from common import raster
from footprints import Building, Surface, square_outline

SHAPES = ("flat", "gabled", "hipped", "pyramid", "lean")


def main_axis(shape: Polygon) -> float:
    """Direction of the walls as an angle from north, clockwise, along the longer side of the building."""
    ring = np.array(shape.exterior.coords)
    edge = np.diff(ring, axis=0)
    length = np.hypot(*edge.T)
    angle = np.arctan2(edge[:, 0], -edge[:, 1])
    # Walls that are parallel or square to each other vote for one direction.
    turn = np.angle((length**1.5 * np.exp(4j * angle)).sum()) / 4
    along = ring @ np.array([np.sin(turn), -np.cos(turn)])
    across = ring @ np.array([np.cos(turn), np.sin(turn)])
    return (turn + (np.pi / 2 if np.ptp(across) > np.ptp(along) else 0)) % np.pi


class Extent:
    """Coordinates of points along and across a ridge direction, scaled to the footprint like the game does it."""

    def __init__(self, shape: Polygon, ridge: float) -> None:
        self.u, self.w = np.array([np.sin(ridge), -np.cos(ridge)]), np.array([np.cos(ridge), np.sin(ridge)])
        ring = np.array(shape.exterior.coords)
        self.pu, self.pw = ring @ self.u, ring @ self.w
        self.half_u, self.half_w = max(np.ptp(self.pu) / 2, 0.5), max(np.ptp(self.pw) / 2, 0.5)
        self.mid_u, self.mid_w = (self.pu.min() + self.pu.max()) / 2, (self.pw.min() + self.pw.max()) / 2

    def profile(self, kind: str, xz: np.ndarray) -> np.ndarray:
        du, dw = np.abs(xz @ self.u - self.mid_u), xz @ self.w - self.mid_w
        gable = 1 - np.abs(dw) / self.half_w
        if kind == "gabled":
            return gable
        if kind == "hipped":
            return np.minimum(gable, (self.half_u - du) / self.half_w)
        if kind == "pyramid":
            return np.minimum(gable, 1 - du / self.half_u)
        return (dw / self.half_w + 1) / 2


def robust_line(f: np.ndarray, h: np.ndarray) -> tuple[float, float, float]:
    """h = eaves + rise * f, without chimneys, aerials and leaves. Returns eaves, rise and the typical error."""
    keep = np.ones(len(h), bool)
    a = b = 0.0
    for _ in range(3):
        x, y = f[keep], h[keep]
        dx = x - x.mean()
        var = float(dx @ dx)
        b = float(dx @ (y - y.mean())) / var if var > 1e-6 else 0.0
        a = float(y.mean()) - b * float(x.mean())
        r = np.abs(h - a - b * f)
        limit = max(0.35, 2.5 * float(np.median(r)))
        new = r < limit
        if new.sum() < 6 or (new == keep).all():
            break
        keep = new
    r = np.minimum(np.abs(h - a - b * f), 2.0)
    return a, b, float(np.sqrt((r**2).mean()))


class Roofs:
    def __init__(self, surface: Surface) -> None:
        self.s = surface
        self.shift: dict[tuple[int, int], tuple[int, int]] = {}

    # ------------------------------------------------------------ alignment

    def align(self, buildings: list[Building], cell: float = 200.0) -> None:
        """OpenStreetMap was traced from pictures with a local error of up to 2 m. Find the offset per map square."""
        reach = 2
        votes: dict[tuple[int, int], np.ndarray] = {}
        for b in buildings:
            if b.source != "osm" or b.shape.area < 45:
                continue
            rs, cs, x0, z0 = self.s.window(b.shape.bounds, 5)
            h = np.minimum(self.s.height[rs, cs], 6)
            n, m = h.shape
            if n < 12 or m < 12:
                continue
            inside = raster([b.shape], x0, z0, m, n) > 0
            ring = ndimage.binary_dilation(inside, iterations=2) & ~inside
            if not inside.any():
                continue
            table = np.zeros((2 * reach + 1, 2 * reach + 1))
            for i in range(-reach, reach + 1):
                for j in range(-reach, reach + 1):
                    moved = h[reach + i : n - reach + i, reach + j : m - reach + j]
                    table[i + reach, j + reach] = moved[inside[reach:-reach, reach:-reach]].mean() - 0.6 * moved[ring[reach:-reach, reach:-reach]].mean()
            table -= table.max()
            c = b.shape.centroid
            key = (int(c.x // cell), int(c.y // cell))
            votes[key] = votes.get(key, 0) + table * min(b.shape.area, 300) ** 0.5
        for key in votes:
            total = sum(votes[k] * w for dx in (-1, 0, 1) for dz in (-1, 0, 1)
                        if (k := (key[0] + dx, key[1] + dz)) in votes for w in [1.0 if dx == dz == 0 else 0.3])
            i, j = np.unravel_index(int(np.argmax(total)), total.shape)
            self.shift[key] = (int(i) - reach, int(j) - reach)
        self.cell = cell

    def offset(self, b: Building) -> tuple[int, int]:
        if b.source != "osm":
            return 0, 0
        c = b.shape.centroid
        return self.shift.get((int(c.x // self.cell), int(c.y // self.cell)), (0, 0))

    # ------------------------------------------------------------ samples

    def samples(self, b: Building, shape: Polygon | None = None):
        """Pixels well inside the footprint: positions, heights above ground, and the survey ground level."""
        shape = shape or b.shape
        i, j = self.offset(b)
        moved_bounds = (shape.bounds[0] + j, shape.bounds[1] + i, shape.bounds[2] + j, shape.bounds[3] + i)
        rs, cs, x0, z0 = self.s.window(moved_bounds, 0)
        n, m = rs.stop - rs.start, cs.stop - cs.start
        if n < 1 or m < 1:
            return np.zeros((0, 2)), np.zeros(0), None, None
        x0, z0 = x0 - j, z0 - i
        height, tree, known = self.s.height[rs, cs], self.s.tree[rs, cs], self.s.known[rs, cs]
        for inset in (0.9, 0.5, 0.0):
            small = shape.buffer(-inset) if inset else shape
            if small.is_empty:
                continue
            mask = (raster([small], x0, z0, m, n) > 0) & known
            clear = mask & ~tree
            if clear.sum() >= max(8, 0.35 * mask.sum()):
                r, c = np.nonzero(clear)
                return np.stack([x0 + c + 0.5, z0 + r + 0.5], 1), height[r, c], height, (x0, z0, clear)
        return np.zeros((0, 2)), np.zeros(0), None, None

    def ground_level(self, b: Building) -> float | None:
        i, j = self.offset(b)
        x, z = b.shape.centroid.x + j, b.shape.centroid.y + i
        rs, cs, _, _ = self.s.window((x - 2, z - 2, x + 2, z + 2))
        g = self.s.ground[rs, cs]
        return float(np.nanmedian(g)) if np.isfinite(g).any() else None

    def top(self, b: Building) -> dict:
        """The highest real part of a landmark, for example the tower of a cathedral."""
        h = self.samples(b)[1]
        high = float(np.percentile(h, 99.6)) if len(h) else 8.0
        return dict(roof="flat", eaves=max(high, 2.5), rise=0.0, ridge=main_axis(b.shape), back=False)

    # ------------------------------------------------------------ fit

    def fit(self, b: Building, prefer_ridge: float | None = None) -> dict | None:
        xz, h, height, frame = self.samples(b)
        clear = frame[2] if frame else None
        if len(h) < 4 or np.percentile(h, 70) < 1.5:
            return None  # nothing stands here in the survey: a new building, or an open structure
        if len(h) >= 12:
            low = np.percentile(h, 70) * 0.45
            solid = h > low
            xz, h = xz[solid], h[solid]
        share = self._sloped_share(height, clear)
        flat = float(np.percentile(h, 60))
        error_flat = float(np.sqrt((np.minimum(np.abs(h - np.median(h)), 2.0) ** 2).mean()))
        best = dict(roof="flat", eaves=flat, rise=0.0, ridge=main_axis(b.shape), error=error_flat, back=False)
        if len(h) < 9:
            return best | dict(weak=True)
        axis = main_axis(b.shape) if prefer_ridge is None else prefer_ridge
        choices = []
        for turn in (0.0, np.pi / 2):
            ridge = (axis + turn) % np.pi
            extent = Extent(b.shape, ridge)
            for kind in ("gabled", "hipped", "pyramid", "lean"):
                if kind in ("pyramid",) and turn:
                    continue
                if kind == "hipped" and extent.half_u < extent.half_w * 1.05:
                    continue
                f = extent.profile(kind, xz)
                eaves, rise, error = robust_line(f, h)
                back = False
                if kind == "lean" and rise < 0:
                    eaves, rise, back = eaves + rise, -rise, True
                run = extent.half_w * (2 if kind == "lean" else 1)
                if rise < 0.5 or eaves < 1.2 or rise / run > 1.9 or rise > 12:
                    continue
                cost = error + {"gabled": 0.0, "hipped": 0.03, "pyramid": 0.05, "lean": 0.05}[kind] + (0.02 if turn else 0)
                choices.append((cost, dict(roof=kind, eaves=eaves, rise=rise, ridge=ridge, error=error, back=back)))
        if choices:
            cost, choice = min(choices, key=lambda c: c[0])
            if cost < 0.80 * error_flat and choice["rise"] / max(Extent(b.shape, choice["ridge"]).half_w, 1) > 0.1:
                return choice
        if share > 0.5 and best["eaves"] > 2.4:
            # The roof slopes, but it has more than one ridge. A hipped or gabled roof with the measured lowest and
            # highest levels is closer to the truth than a flat one.
            extent = Extent(b.shape, axis)
            low, high = np.percentile(h, [12, 92])
            rise = float(np.clip(high - low, 0.8, 0.95 * extent.half_w))
            if extent.half_w < 11:
                return best | dict(roof="hipped" if b.shape.area > 90 else "gabled", eaves=float(high) - rise, rise=rise, ridge=axis)
        return best

    @staticmethod
    def _sloped_share(height: np.ndarray, clear: np.ndarray) -> float:
        """Part of the roof that slopes between 11 and 58 degrees."""
        inner = ndimage.binary_erosion(clear) if clear.sum() > 40 else clear
        if inner.sum() < 9 or min(height.shape) < 3:
            return 0.0
        gz, gx = np.gradient(height)
        slope = np.hypot(gx, gz)[inner]
        return float(((slope > 0.2) & (slope < 1.6)).mean())

    # ------------------------------------------------------------ tall parts of large buildings

    def levels(self, b: Building, depth: int = 0) -> list[Building]:
        """Split a large building where the roof steps by more than a storey (towers on a base, halls, stages)."""
        xz, h, height, frame = self.samples(b)
        if len(h) < 220 or b.source == "row":
            return []
        x0, z0, mask = frame
        smooth = ndimage.median_filter(height, 5)
        values = smooth[mask]
        lo, hi = np.percentile(values, [3, 98])
        if hi - lo < 4:
            return []
        cuts = np.linspace(lo + 1.5, hi - 1.5, 24)
        best, cut = 0.0, None
        for c in cuts:
            up = values > c
            if min(up.sum(), (~up).sum()) < 60:
                continue
            gap = values[up].mean() - values[~up].mean()
            score = up.mean() * (1 - up.mean()) * gap**2
            if score > best:
                best, cut = score, c
        if cut is None:
            return []
        up = values > cut
        high, low = float(np.median(values[up])), float(np.median(values[~up]))
        if high - low < 3.4 or high - low < 0.22 * high:
            return []
        tall = ndimage.binary_opening(mask & (smooth > cut), np.ones((3, 3)), iterations=1)
        label, count = ndimage.label(tall)
        out = []
        for k in range(1, count + 1):
            part = label == k
            if part.sum() < 55:
                continue
            shape = square_outline(ndimage.binary_dilation(part), x0, z0)
            if shape is None:
                continue
            shape = shape.intersection(b.shape)
            if shape.geom_type != "Polygon" or shape.area < 50 or shape.area > 0.93 * b.shape.area:
                continue
            block = Building(shape, b.tags, f"{b.ident}+{depth}{k}", b.source)
            block.fit["part"] = True
            out.append(block)
            if depth < 2:
                out += self.levels(block, depth + 1)
        if out:
            # The base keeps the height of its lower part.
            b.fit["low"] = float(np.percentile(values[~up], 60))
        return out
