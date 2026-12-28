"""Builds window/model-v2.vrm: pixiv's sample girl, repainted at full size and given new jewelry.

    curl -LO https://raw.githubusercontent.com/vrm-c/vrm-specification/master/samples/VRM1_Constraint_Twist_Sample/vrm/VRM1_Constraint_Twist_Sample.vrm
    python tools/build_model.py VRM1_Constraint_Twist_Sample.vrm window/model-v2.vrm [thumbnail.png]

Needs numpy, scipy and Pillow. Paint is placed by where a texel sits on her body, not by hand on the texture.
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

TYPES = {5126: "f4", 5123: "u2", 5125: "u4", 5121: "u1"}
CODES = {"f4": 5126, "u2": 5123, "u4": 5125, "u1": 5121}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
NAMES = {v: k for k, v in WIDTH.items()}
CRIMSON = "#a3203c"


# --- reading -----------------------------------------------------------------------------------------

class Source:
    def __init__(self, path):
        data = open(path, "rb").read()
        size = struct.unpack("<I", data[12:16])[0]
        self.json = json.loads(data[20:20 + size])
        self.bin = data[28 + size:]

    def view(self, i, offset, kind, count, width):
        start = self.json["bufferViews"][i].get("byteOffset", 0) + offset
        return np.frombuffer(self.bin, kind, count * width, start).reshape(-1, width)

    def array(self, i):
        a = self.json["accessors"][i]
        kind, width = TYPES[a["componentType"]], WIDTH[a["type"]]
        out = np.zeros((a["count"], width), kind)
        if "bufferView" in a:
            out = self.view(a["bufferView"], a.get("byteOffset", 0), kind, a["count"], width).copy()
        if "sparse" in a:
            s = a["sparse"]
            at = self.view(s["indices"]["bufferView"], s["indices"].get("byteOffset", 0), TYPES[s["indices"]["componentType"]], s["count"], 1)
            out[at[:, 0]] = self.view(s["values"]["bufferView"], s["values"].get("byteOffset", 0), kind, s["count"], width)
        return out

    def image(self, name):
        it = next(i for i in self.json["images"] if i.get("name") == name)
        v = self.json["bufferViews"][it["bufferView"]]
        start = v.get("byteOffset", 0)
        return Image.open(io.BytesIO(self.bin[start:start + v["byteLength"]])).convert("RGB")


# --- color -------------------------------------------------------------------------------------------

def rgb(code):
    return np.array([int(code[i:i + 2], 16) for i in (1, 3, 5)]) / 255


def linear(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def pixels(image, size=None):
    return np.asarray(image.resize(size, Image.LANCZOS) if size else image, float) / 255


def light(px):
    return px @ [0.2126, 0.7152, 0.0722]


def ramp(value, stops):
    """Colors for values 0..1 from [(at, '#rrggbb'), ...]."""
    at = [s[0] for s in stops]
    colors = np.array([rgb(s[1]) for s in stops])
    return np.stack([np.interp(value, at, colors[:, k]) for k in range(3)], -1)


def lay(px, color, amount):
    """Paints `color` over the picture where `amount` (0..1) says so."""
    return px + (rgb(color) - px) * np.clip(amount, 0, 1)[..., None]


def between(x, a, b):
    """0 at a, 1 at b, smooth in between."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def band(d, a, b, soft):
    return between(d, a - soft, a + soft) * (1 - between(d, b - soft, b + soft))


def stretch(value, low, high):
    lo, hi = np.percentile(value, [low, high])
    return np.clip((value - lo) / (hi - lo), 0, 1)


# --- geometry ----------------------------------------------------------------------------------------

class Part:
    """One primitive: positions, normals, uv, joints, weights and triangles."""

    def __init__(self, src, prim):
        a = prim["attributes"]
        self.p, self.n, self.uv, self.j, self.w = (src.array(a[k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"))
        self.t = src.array(prim["indices"]).reshape(-1, 3).astype(int)
        self.targets = [src.array(t["POSITION"]) for t in prim.get("targets", [])]

    def drop_unused(self):
        used, back = np.unique(self.t, return_inverse=True)
        self.t = back.reshape(-1, 3)
        for k in ("p", "n", "uv", "j", "w"):
            setattr(self, k, getattr(self, k)[used])
        self.targets = [t[used] for t in self.targets]

    def close_seams(self):
        """Corners that meet at a texture seam get one normal, so smoothing leaves no gap and a seam is not an opening."""
        gap = cKDTree(self.p).query_pairs(4e-4, output_type="ndarray")
        self.weld = np.arange(len(self.p))
        for a, b in gap[np.lexsort((gap[:, 1], gap[:, 0]))]:
            self.weld[b] = min(self.weld[b], self.weld[a])
        for _ in range(4):
            self.weld = self.weld[self.weld]
        total = np.zeros_like(self.n)
        same = (self.n * self.n[self.weld]).sum(1) > 0.2  # the lining of a hem looks the other way
        np.add.at(total, self.weld[same], self.n[same])
        self.n[same] = total[self.weld[same]]
        self.n /= np.maximum(np.linalg.norm(self.n, axis=1, keepdims=True), 1e-9)
        self.p = self.p[self.weld]

    def smooth(self):
        """Cuts every triangle into four and rounds the new corners (Phong tessellation), so outlines lose their edges."""
        edges = np.sort(np.concatenate([self.t[:, [0, 1]], self.t[:, [1, 2]], self.t[:, [2, 0]]]), 1)
        pairs, which = np.unique(edges, axis=0, return_inverse=True)
        a, b = pairs.T
        mid = (self.p[a] + self.p[b]) / 2
        on = lambda i: mid - ((mid - self.p[i]) * self.n[i]).sum(1, keepdims=True) * self.n[i]
        mid += 0.75 * ((on(a) + on(b)) / 2 - mid)
        normal = self.n[a] + self.n[b]
        normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
        joints, weights = self.blend(a, b)
        start = len(self.p)
        self.p = np.concatenate([self.p, mid]).astype("f4")
        self.n = np.concatenate([self.n, normal]).astype("f4")
        self.uv = np.concatenate([self.uv, (self.uv[a] + self.uv[b]) / 2]).astype("f4")
        self.j = np.concatenate([self.j, joints])
        self.w = np.concatenate([self.w, weights]).astype("f4")
        ab, bc, ca = (which.reshape(3, -1) + start)
        i, j, k = self.t.T
        self.t = np.concatenate([np.stack(x, 1) for x in ((i, ab, ca), (ab, j, bc), (ca, bc, k), (ab, bc, ca))])

    def blend(self, a, b):
        joints = np.zeros((len(a), 4), self.j.dtype)
        weights = np.zeros((len(a), 4))
        for row, (x, y) in enumerate(zip(a, b)):
            mix = {}
            for v in (x, y):
                for bone, w in zip(self.j[v], self.w[v]):
                    if w > 0:
                        mix[bone] = mix.get(bone, 0) + w / 2
            best = sorted(mix.items(), key=lambda m: -m[1])[:4]
            total = sum(w for _, w in best)
            for k, (bone, w) in enumerate(best):
                joints[row, k], weights[row, k] = bone, w / total
        return joints, weights

    def on_texture(self, width, height):
        """Where every texel sits on her: (height, width, 3) positions and normals. Empty texels copy the nearest used one."""
        place = np.zeros((height, width, 6))
        seen = np.zeros((height, width), bool)
        size = np.array([width, height])
        both = np.concatenate([self.p, self.n], 1)
        for tri in self.t:
            q = self.uv[tri] * size - 0.5
            lo = np.maximum(np.floor(q.min(0)).astype(int), 0)
            hi = np.minimum(np.ceil(q.max(0)).astype(int) + 1, size)
            if (hi <= lo).any():
                continue
            x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
            (ax, ay), (bx, by), (cx, cy) = q
            area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
            if abs(area) < 1e-9:
                continue
            v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
            w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
            u = 1 - v - w
            inside = (u >= -0.01) & (v >= -0.01) & (w >= -0.01)
            at = np.stack([u, v, w], -1)[inside] @ both[tri]
            place[y[inside], x[inside]] = at
            seen[y[inside], x[inside]] = True
        near = distance_transform_edt(~seen, return_distances=False, return_indices=True)
        place = place[tuple(near)]
        return place[..., :3], place[..., 3:]

    def rims(self):
        """The open edges of a piece of clothing as clouds of points, one per opening."""
        _, weld = np.unique(self.p.round(5), axis=0, return_inverse=True)
        weld = weld.ravel()
        edges = np.sort(weld[np.concatenate([self.t[:, [0, 1]], self.t[:, [1, 2]], self.t[:, [2, 0]]])], 1)
        pairs, count = np.unique(edges, axis=0, return_counts=True)
        pairs = pairs[count == 1]
        at = np.zeros((weld.max() + 1, 3))
        at[weld] = self.p
        group = {}

        def root(v):
            while group.setdefault(v, v) != v:
                v = group[v]
            return v
        for a, b in pairs:
            group[root(a)] = root(b)
        loops = {}
        for a, b in pairs:
            loops.setdefault(root(a), []).append(at[a] + (at[b] - at[a]) * np.linspace(0, 1, 12)[:, None])
        return [np.concatenate(points) for points in loops.values()]


def lathe(rings):
    """A surface through rings of points (rings, around, 3), closed around, with normals away from the middle of the tube."""
    m, n = rings.shape[:2]
    i, j = np.meshgrid(np.arange(m - 1), np.arange(n), indexing="ij")
    a, b, c, d = i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j
    tris = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
    return with_normals(rings.reshape(-1, 3), tris)


def with_normals(p, t, flat=False):
    if flat:
        p, t = p[t].reshape(-1, 3), np.arange(t.size).reshape(-1, 3)
    face = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    n = np.zeros_like(p)
    for k in range(3):
        np.add.at(n, t[:, k], face)
    return p, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12), t


def torus(center, axis_a, axis_b, big, thin, around=28, tube=10):
    """A ring lying in the plane of axis_a and axis_b."""
    axis_a, axis_b = np.asarray(axis_a, float), np.asarray(axis_b, float)
    up = np.cross(axis_a, axis_b)
    s = np.linspace(0, 2 * np.pi, around, endpoint=False)[:, None, None]
    t = np.linspace(0, 2 * np.pi, tube, endpoint=False)[None, :, None]
    out = np.cos(s) * axis_a + np.sin(s) * axis_b
    p = center + out * (big + thin * np.cos(t)) + up * thin * np.sin(t)
    n = out * np.cos(t) + up * np.sin(t)
    i, j = np.meshgrid(np.arange(around), np.arange(tube), indexing="ij")
    at = lambda a, b: (a % around) * tube + b % tube
    a, b, c, d = at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)
    tris = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
    return p.reshape(-1, 3), n.reshape(-1, 3), tris


def spike(base, out, radius, length, sides=14):
    """A cone standing on `base`, pointing along `out`."""
    out = out / np.linalg.norm(out)
    a = np.cross(out, [0, 1, 0])
    a /= np.linalg.norm(a)
    b = np.cross(a, out)
    s = np.linspace(0, 2 * np.pi, sides, endpoint=False)[:, None]
    ring = np.cos(s) * a + np.sin(s) * b
    profile = [(radius, 0), (radius, 0.18), (radius * 0.72, 0.3), (radius * 0.3, 0.75), (radius * 0.02, 1)]
    p, n, t = lathe(np.stack([base + ring * r + out * length * h for r, h in profile]))
    return outward(p, n, t, base + out * length * 0.3)


def outward(p, n, t, middle):
    if ((p - middle) * n).sum() < 0:
        return p, -n, t[:, ::-1]
    return p, n, t


def plate(outline, middle, depth, bevel):
    """A flat shape cut from metal: a bevelled front, sides and a back. `outline` runs around `middle` in x and y."""
    k = len(outline)
    inner = middle[:2] + (outline - middle[:2]) * (1 - bevel)
    ring = lambda xy, z: np.concatenate([xy, np.full((k, 1), z)], 1)
    z = middle[2]
    p = np.concatenate([ring(inner, z + depth), ring(outline, z + depth * 0.4), ring(outline, z), [[*middle[:2], z + depth]]])
    i = np.arange(k)
    j = (i + 1) % k
    t = [np.stack([i, j, np.full(k, 3 * k)], 1)]
    for r in (0, 1):
        t += [np.stack([r * k + i, r * k + k + i, r * k + k + j], 1), np.stack([r * k + i, r * k + k + j, r * k + j], 1)]
    p, n, t = with_normals(p, np.concatenate(t), flat=True)
    return p, n, t


def join(*shapes):
    p, n, t, start = [], [], [], 0
    for a, b, c in shapes:
        p.append(a)
        n.append(b)
        t.append(c + start)
        start += len(a)
    return np.concatenate(p), np.concatenate(n), np.concatenate(t)


def slice_at(part, y, reach=0.06):
    """Points where a part crosses the height y, near the middle of her."""
    out = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        p, q = part.p[part.t[:, a]], part.p[part.t[:, b]]
        cross = (p[:, 1] - y) * (q[:, 1] - y) < 0
        k = ((y - p[cross, 1]) / (q[cross, 1] - p[cross, 1]))[:, None]
        out.append(p[cross] + (q[cross] - p[cross]) * k)
    out = np.concatenate(out)
    return out[abs(out[:, 0]) < reach]


# --- her jewelry -------------------------------------------------------------------------------------

def choker(body, around=72):
    middle = np.array([0, 0, -0.026])
    angle = np.linspace(0, 2 * np.pi, around, endpoint=False)  # 0 = front

    def neck(y):
        at = slice_at(body, y) - middle
        a, r = np.arctan2(at[:, 0], at[:, 2]), np.hypot(at[:, 0], at[:, 2])
        keep = r < 0.05
        order = np.argsort(a[keep])
        r = np.interp(angle, a[keep][order], r[keep][order], period=2 * np.pi)
        return gaussian_filter(r, 2.5, mode="wrap")
    way = np.stack([np.sin(angle), np.zeros(around), np.cos(angle)], 1)
    ring = lambda y, off: middle + way * (neck(y) + off)[:, None] + [0, y, 0]
    low, high = 1.3355, 1.3525
    band_mesh = lathe(np.stack([ring(low, 0), ring(low, 0.0014), ring(low + 0.0012, 0.0022), ring(high - 0.0012, 0.0022), ring(high, 0.0014), ring(high, 0)]))
    band_mesh = outward(*band_mesh, middle + [0, (low + high) / 2, 0])
    y = (low + high) / 2
    outer = ring(y, 0.0018)
    spikes = []
    for deg in (30, 54, 78, 102, 126, 150, 180):
        for side in ({1, -1} if deg < 180 else {1}):
            k = round(side * deg / 360 * around) % around
            spikes.append(spike(outer[k], way[k], 0.0032, 0.0075))
    front = outer[0]
    hoop_at = front + [0, -0.007, 0.0022]
    hoop = torus(hoop_at, [1, 0, 0], [0, 0.98, 0.2], 0.0078, 0.0011)
    holder = torus(front + [0, 0.0012, 0.0006], [0, 1, 0], [0, 0, 1], 0.0024, 0.0009, 18, 8)
    return band_mesh, join(*spikes, hoop, holder), hoop_at - [0, 0.0078, 0.0016]


def pendant(top, body, tops):
    """A chain from the hoop over her collar, and a cross at its end."""
    heights = np.arange(top[1], 1.20, -0.001)

    def front(y):
        """How far out her body or clothes reach at this height, on the middle line."""
        far = -1.0
        for part in (body, tops):
            corners = part.p[part.t]
            near = corners[(corners[..., 1].min(1) < y) & (corners[..., 1].max(1) > y) & (corners[..., 0].min(1) < 0.0025) & (corners[..., 0].max(1) > -0.0025)]
            for tri in near:
                for x in (-0.0025, 0, 0.0025):
                    try:
                        k = np.linalg.solve(np.stack([tri[:, 0], tri[:, 1], np.ones(3)]), [x, y, 1])
                    except np.linalg.LinAlgError:
                        continue
                    if (k >= -1e-6).all():
                        far = max(far, k @ tri[:, 2])
        return far
    z = np.maximum.accumulate(np.array([front(y) for y in heights]) + 0.0028)
    z = np.maximum(z, top[2])
    # The chain is tight: between the points it rests on it runs straight, like a string over a bump.
    rest = [0]
    while rest[-1] < len(z) - 1:
        i = rest[-1]
        slope = (z[i + 1:] - z[i]) / np.arange(1, len(z) - i)
        rest.append(i + 1 + int(np.argmax(slope)))
    path = np.stack([heights, np.interp(np.arange(len(z)), rest, z[rest])], 1)
    end = 1.262
    links, y, turn = [], top[1] - 0.0012, 0
    while y > end + 0.001:
        k = np.interp(-y, -path[:, 0], path[:, 1])
        k2 = np.interp(-(y - 0.002), -path[:, 0], path[:, 1])
        down = np.array([0, -0.002, k2 - k])
        down /= np.linalg.norm(down)
        side = np.array([1.0, 0, 0]) if turn % 2 else np.cross(down, [1.0, 0, 0])
        links.append(torus(np.array([0, y, k]), down * 1.25, side * 0.8, 0.0015, 0.00045, 14, 6))
        y += down[1] * 0.0029
        turn += 1
    end_at = np.array([0, y, np.interp(-y, -path[:, 0], path[:, 1])])
    cross_at = np.array([0, y - 0.0118, end_at[2] - 0.0012])
    arm = lambda reach, half, flare: [(-half, half), (-half * 0.8, reach * 0.7), (-flare, reach - half * 0.6), (0, reach), (flare, reach - half * 0.6), (half * 0.8, reach * 0.7)]
    turn_by = lambda pts, a: [(x * np.cos(a) - y * np.sin(a), x * np.sin(a) + y * np.cos(a)) for x, y in pts]
    outline = []
    for reach, a in ((0.0115, 0), (0.0098, -np.pi / 2), (0.0195, np.pi), (0.0098, np.pi / 2)):
        outline += turn_by(arm(reach, 0.0021, 0.0042), a)
    cross = plate(np.array(outline)[::-1] + cross_at[:2], cross_at, 0.0026, 0.16)
    bail = torus(cross_at + [0, 0.0122, 0.0012], [0, 1, 0], [0, 0, 1], 0.0017, 0.0006, 16, 8)
    ball = np.linspace(0, np.pi / 2, 6)
    s = np.linspace(0, 2 * np.pi, 16, endpoint=False)
    gem_at = cross_at + [0, 0, 0.0024]
    gem = lathe(np.stack([gem_at + 0.0023 * np.stack([np.cos(s) * np.cos(b), np.sin(s) * np.cos(b), np.full(16, np.sin(b) * 0.7)], 1) for b in ball]))
    gem = outward(*gem, gem_at)
    # Upright so far; now it leans back against her shirt, hanging from the last link
    y2 = y - 0.03
    a = np.arctan2(np.interp(-y2, -path[:, 0], path[:, 1]) - end_at[2], 0.03)
    tilt = np.array([[1, 0, 0], [0, np.cos(a), np.sin(a)], [0, -np.sin(a), np.cos(a)]])
    lean = lambda shape: ((shape[0] - end_at) @ tilt.T + end_at, shape[1] @ tilt.T, shape[2])
    return join(*links, lean(bail), lean(cross)), lean(gem), tilt @ (cross_at - [0, 0.0195, 0] - end_at) + end_at


# --- her Christmas outfit --------------------------------------------------------------------------------
# From the Christmas episode of the user's YouTube channel (MoneyPrinterTurbo, vrm_avatar/src/xmas.js), in finer shapes.

def fluff(p, middle, amount, seed=0.0):
    """Pushes points in and out, so a smooth shape looks like fur."""
    a, b, c = (p / amount * 0.42 + seed).T
    bump = np.sin(a * 1.9 + np.sin(b * 1.3)) * np.sin(b * 2.1 + np.sin(c * 1.7)) * np.sin(c * 1.8 + np.sin(a * 1.1))
    away = p - middle
    return p + away / np.maximum(np.linalg.norm(away, axis=1, keepdims=True), 1e-9) * (bump * amount * 0.55)[:, None]


def fur_ring(center, axis_a, axis_b, big, thin, around, tube):
    p, n, t = torus(center, axis_a, axis_b, big, thin, around, tube)
    axis_a, axis_b = np.asarray(axis_a, float), np.asarray(axis_b, float)
    flat = (p - center) @ np.stack([axis_a, axis_b], 1)
    core = center + (flat / np.linalg.norm(flat, axis=1, keepdims=True) * big) @ np.stack([axis_a, axis_b])
    return with_normals(fluff(p, core, thin * 0.42), t)


def ball(center, radius, squash=(1, 1, 1), rows=14, around=22):
    b = np.linspace(-np.pi / 2, np.pi / 2, rows)[:, None]
    s = np.linspace(0, 2 * np.pi, around, endpoint=False)[None]
    unit = np.stack([np.cos(b) * np.cos(s), np.sin(b) * np.ones_like(s), np.cos(b) * np.sin(s)], -1)
    return outward(*lathe(center + unit * radius * np.array(squash)), center)


def turned(x, z):
    cx, sx, cz, sz = np.cos(x), np.sin(x), np.cos(z), np.sin(z)
    return np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])


def santa_hat(head):
    """The cloth with how much each corner follows the hat's three bones, its fur, and where those bones are."""
    r = 0.122
    place = lambda p: np.asarray(p, float) * r @ turned(-0.12, -0.06).T + head + [0, 0.142, -0.014]
    # Up from the brim, then over to her left: x, y and how wide, in head sizes
    marks = np.array([(0, 0, 1.02), (0, 0.3, 0.93), (0.0, 0.6, 0.82), (0.05, 0.9, 0.69), (0.19, 1.18, 0.55), (0.42, 1.38, 0.41),
                      (0.70, 1.42, 0.29), (0.97, 1.32, 0.19), (1.20, 1.16, 0.10)])
    rows, around = 44, 34
    at = np.linspace(0, len(marks) - 1, rows)
    path = np.stack([gaussian_filter(np.interp(np.linspace(0, len(marks) - 1, 400), np.arange(len(marks)), marks[:, k]), 16, mode="nearest") for k in range(3)], 1)
    x, y, wide = (np.interp(at, np.linspace(0, len(marks) - 1, 400), path[:, k]) for k in range(3))
    way = np.stack([np.gradient(x), np.gradient(y)], 1)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    s = np.linspace(0, 2 * np.pi, around, endpoint=False)
    # Soft folds where it bends
    crease = 1 + 0.035 * np.sin(at * 5.2)[:, None] * between(at, 2, 4)[:, None] * (0.6 + 0.4 * np.cos(s))[None]
    across = np.stack([way[:, 1], -way[:, 0]], 1)
    w = wide[:, None] * crease
    rings = np.stack([x[:, None] + across[:, :1] * np.cos(s) * w, y[:, None] + across[:, 1:] * np.cos(s) * w, np.sin(s) * w], -1)
    p, n, t = lathe(place(rings))
    if ((p.reshape(rows, around, 3) - p.reshape(rows, around, 3).mean(1, keepdims=True)).reshape(-1, 3) * n).sum() < 0:
        n, t = -n, t[:, ::-1]
    along = np.repeat(at, around)
    tip = between(along, 4.2, 6.0)
    middle = between(along, 2.2, 3.8) * (1 - tip)
    follow = np.stack([1 - tip - middle, middle, tip, 0 * tip], 1)
    ax, _, az = np.eye(3) @ turned(-0.12, -0.06).T
    brim = fur_ring(place([0, 0.02, 0]), ax, az, r * 1.03, r * 0.2, 110, 14)
    pom_at = place([1.25, 1.10, 0])
    pom, _, faces = ball(pom_at, r * 0.29, rows=20, around=30)
    pom = with_normals(fluff(pom, pom_at, r * 0.09), faces)
    bones = [place([0, 0, 0]), place([0.05, 0.9, 0]), place([0.42, 1.38, 0]), pom_at]
    return (p, n, t), follow, brim, pom, bones


def bell_and_bow(top):
    at = top + [0, -0.0125, 0.004]
    metal = [ball(at, 0.0145), torus(at, [1, 0, 0], [0, 0, 1], 0.0146, 0.0014, 36, 8), torus(at + [0, 0.0155, 0], [1, 0, 0], [0, 1, 0], 0.003, 0.0009, 16, 8)]
    slit = [ball(at + [0, -0.0075, 0.0118], 0.0026, (0.55, 2.1, 0.6)), ball(at + [0, -0.0035, 0.0137], 0.0021)]
    knot = at + [0, 0.0135, 0.004]
    cloth = [ball(knot, 0.0042, (1, 1.1, 0.9))]
    s = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    for side in (-1, 1):
        # Narrow at the knot, widest near the end, bent back around her neck
        loop = []
        for u in np.linspace(0, 1, 18):
            close = np.sqrt(max(0, 1 - max(0, (u - 0.8) / 0.2) ** 2))
            high, deep = (0.0022 + 0.0078 * u ** 1.1) * close, (0.0018 + 0.0022 * np.sin(np.pi * u)) * close
            loop.append(np.stack([np.full(28, side * u * 0.027), high * np.cos(s) + 0.0015 * u, deep * np.sin(s) - 0.007 * u * u], 1))
        cloth.append(outward(*lathe(knot + np.stack(loop)), knot + [side * 0.014, 0, -0.002]))
    return join(*metal), join(*slit), join(*cloth)


def sleeves(body, joints, nodes, bones):
    """Long sleeves grown from her own arms."""
    follows = set()

    def walk(i, stop):
        if i in stop:
            return
        follows.add(joints.index(i) if i in joints else -1)
        for c in nodes[i].get("children", []):
            walk(c, stop)
    for side in ("left", "right"):
        walk(bones[f"{side}UpperArm"]["node"], {bones[f"{side}Hand"]["node"]})
    main = body.j[np.arange(len(body.p)), body.w.argmax(1)]
    part = Part.__new__(Part)
    part.p, part.n, part.uv, part.j, part.w, part.targets = body.p + body.n * 0.007, body.n, body.uv, body.j, body.w, []
    part.t = body.t[np.isin(main, list(follows))[body.t].all(1)]
    part.drop_unused()
    return part


# --- paint -------------------------------------------------------------------------------------------

def paint_skin(src, name, size):
    px = pixels(src.image(name), (size, size))
    return srgb(linear(px) * [0.93, 0.885, 0.945])  # paler and cooler than the sample


def paint_body(src, part, tips):
    """Her skin with black nails: bare-legged, in striped tights and in thigh-high socks."""
    px = paint_skin(src, "Body_00", 2048)
    at, normal = part.on_texture(2048, 2048)
    x, y = abs(at[..., 0]), at[..., 1]
    for tip, along, up in tips:
        up = up - (up @ along) * along
        up /= np.linalg.norm(up)
        reach, high, side = ((at - tip) @ way for way in (along, up, np.cross(along, up)))
        nail = (abs(reach + 0.0048) / 0.0056) ** 2.6 + (abs(side) / 0.0046) ** 2.6
        px = lay(px, "#1a1520", (1 - between(nail, 0.88, 1.08)) * (high > 0) * (high < 0.012))
    bare = px
    legs = (x < 0.2) & (y < 0.75)
    top = 0.632
    stripe = 0.5 + 0.5 * np.tanh(np.sin(y / 0.045 * np.pi) * 14)
    ribs = 0.93 + 0.07 * normal[..., 2:]
    tights = bare + ((rgb("#fff4ec") + (rgb("#d2192e") - rgb("#fff4ec")) * stripe[..., None]) * ribs - bare) * legs[..., None]
    # A thick cuff with two stripes, slightly sheer where the light hits the front
    knit = ramp(between(normal[..., 2], -0.2, 1) * 0.6, [(0, "#121016"), (1, "#2b2635")])
    sock = legs * (1 - between(y, top - 0.0012, top + 0.0012))
    px = px + (knit - px) * sock[..., None]
    for low, high, color in ((0.590, 0.598, "#cfc6dc"), (0.604, 0.612, "#cfc6dc"), (top - 0.004, top, "#332c41")):
        px = lay(px, color, legs * band(y, low, high, 0.0006))
    # The sock presses into her leg a little
    return bare, tights, lay(px, "#b98a9b", legs * band(y, top, top + 0.004, 0.0018) * 0.45)


def paint_face(src, part, iris):
    px = paint_skin(src, "Face_00", 1024)
    at, normal = part.on_texture(1024, 1024)
    x, y = abs(at[..., 0]), at[..., 1]
    front = between(normal[..., 2], 0.1, 0.4) * (at[..., 2] > 0.02)
    ex, ey = iris
    # Plum eye shadow, stronger to the outer corner
    shadow = np.exp(-(((x - ex - 0.006) / 0.021) ** 2 + ((y - ey - 0.011) / 0.0085) ** 2) ** 1.3)
    px = lay(px, "#8a5a78", front * shadow * 0.5)
    under = np.exp(-(((x - ex - 0.006) / 0.017) ** 2 + ((y - ey + 0.0165) / 0.0035) ** 2))
    px = lay(px, "#a8708a", front * under * 0.22)
    return px, at, front


def paint_lips(px, at, front, mouth):
    x, y = abs(at[..., 0]), at[..., 1] - mouth
    half = 0.0125
    wide = np.clip(1 - (x / half) ** 2, 0, 1)
    upper = wide ** 0.7 * 0.0026 * (1 - 0.35 * np.exp(-((x / 0.0022) ** 2)))
    lower = wide ** 0.6 * 0.0038
    edge = 0.0007
    lips = between(y, -lower - edge, -lower + edge) * (1 - between(y, upper - edge, upper + edge)) * between(half - x, 0, 0.002)
    px = lay(px, "#a34e66", front * lips * 0.58)
    shine = np.exp(-((x / 0.004) ** 2 + ((y + 0.0021) / 0.0007) ** 2))
    return lay(px, "#f3c9d4", front * shine * 0.4)


HAIR = [(0, "#110e17"), (0.35, "#262032"), (0.7, "#40364f"), (1, "#6a5a80")]


def paint_hair(src, name, size):
    value = light(pixels(src.image(name), size))
    fine = value - gaussian_filter(value, (0, size[0] / 40), mode="wrap")
    return ramp(np.clip(stretch(value, 1, 99) * 0.62 + 0.1 + fine / max(fine.std(), 1e-6) * 0.07, 0, 1), HAIR)


def paint_top(src, part, christmas=False):
    size = (1024, 2048)
    folds = stretch(light(pixels(src.image("Tops_01"), size)), 2, 98)
    px = ramp(0.25 + 0.75 * folds, [(0, "#0d0b11"), (0.6, "#1e1a27"), (1, "#2c2739")])
    if christmas:
        px = ramp(0.15 + 0.85 * folds, [(0, "#8d0f20"), (0.6, "#c4182d"), (1, "#df2b3e")])
    at, _ = part.on_texture(*size)
    for loop in part.rims():
        d = cKDTree(loop).query(at)[0]
        x, y = abs(loop[:, 0]).mean(), loop[:, 1].mean()
        if y > 1.25 and x < 0.1:
            lines = [(0.0, 0.007, "#100d15"), (0.0085, 0.0105, CRIMSON)] if not christmas else [(-1, 0.008, "#a81426")]
        elif christmas:
            lines = [(-1, 0.019, "#fff4ec"), (0.017, 0.019, "#d9c3c6")]
        else:
            lines = [(0.010, 0.0135, CRIMSON), (0.0165, 0.018, "#8f86a3")]
        for low, high, color in lines:
            px = lay(px, color, band(d, low, high, 0.0005))
    return px


def paint_bottoms(src):
    folds = stretch(light(pixels(src.image("Bottoms_01"), (1024, 1024))[:350]), 5, 99.5)
    px = np.tile(rgb("#0d0b11"), (1024, 1024, 1))
    px[:350] = ramp(folds, [(0, "#0d0b11"), (0.6, "#1b1722"), (1, "#3a3348")])
    return px


def paint_shoes(src):
    value = light(pixels(src.image("Shoes_01"), (512, 512)))
    return ramp(value, [(0, "#0b090e"), (0.2, "#1a1621"), (0.6, "#5d556d"), (1, "#cbc3d8")])


def paint_first_clothes(src):
    """What she wore in her first version: all black, no trim."""
    folds = lambda name, size, low, high: ramp(stretch(light(pixels(src.image(name), size)), 5, 99), [(0, low), (1, high)])
    return {"Tops_01_CLOTH": folds("Tops_01", (512, 1024), "#1a191e", "#2b2931"), "Bottoms_01_CLOTH": folds("Bottoms_01", (512, 512), "#060507", "#131116"),
            "Shoes_01_CLOTH": folds("Shoes_01", (512, 512), "#050406", "#1b181f")}


def paint_christmas_shoes(src):
    return ramp(light(pixels(src.image("Shoes_01"), (512, 512))), [(0, "#0d0507"), (0.2, "#260a10"), (0.6, "#8a2230"), (1, "#f0e4e2")])


def paint_iris(src):
    value = light(pixels(src.image("EyeIris_00")))
    return ramp(np.clip(value * 1.35, 0, 1), [(0, "#120206"), (0.12, "#3d0512"), (0.4, "#b0132f"), (0.7, "#f0455a"), (1, "#ffc2bd")])


def paint_lashes(src):
    value = light(pixels(src.image("FaceEyeline_00")))
    return ramp(value, [(0, "#0a060c"), (0.5, "#4a2438"), (1, "#7d5067")])


# --- writing -----------------------------------------------------------------------------------------

class Out:
    def __init__(self):
        self.data = bytearray()
        self.views, self.accessors, self.images = [], [], []

    def view(self, raw, target=None):
        self.data += b"\0" * (-len(self.data) % 4)
        self.views.append({"buffer": 0, "byteOffset": len(self.data), "byteLength": len(raw), **({"target": target} if target else {})})
        self.data += raw
        return len(self.views) - 1

    def add(self, array, kind, width=None, target=34962, limits=False, normalized=False):
        array = np.ascontiguousarray(array, "<" + kind)
        width = width or array.shape[1]
        a = {"bufferView": self.view(array.tobytes(), target), "componentType": CODES[kind], "count": array.size // width, "type": NAMES[width]}
        if limits:
            a |= {"min": array.min(0).tolist(), "max": array.max(0).tolist()}
        if normalized:
            a["normalized"] = True
        self.accessors.append(a)
        return len(self.accessors) - 1

    def add_moves(self, moved):
        """A face shape: only the vertices that move are stored."""
        at = np.nonzero(abs(moved).max(1) > 1e-7)[0]
        a = {"componentType": 5126, "count": len(moved), "type": "VEC3", "min": moved.min(0).tolist(), "max": moved.max(0).tolist()}
        if len(at):
            a["sparse"] = {"count": len(at), "indices": {"bufferView": self.view(at.astype("<u2").tobytes()), "componentType": 5123},
                           "values": {"bufferView": self.view(moved[at].astype("<f4").tobytes())}}
        self.accessors.append(a)
        return len(self.accessors) - 1

    def picture(self, name, px, quality=90):
        image = px if isinstance(px, Image.Image) else Image.fromarray((np.clip(px, 0, 1) * 255 + 0.5).astype("u1"))
        file = io.BytesIO()
        image.save(file, "JPEG", quality=quality, subsampling=0, optimize=True)
        self.images.append({"name": name, "mimeType": "image/jpeg", "bufferView": self.view(file.getvalue())})
        return len(self.images) - 1

    def geometry(self, p, n, t):
        return {"attributes": {"POSITION": self.add(p, "f4", limits=True), "NORMAL": self.add(n, "f4")},
                "indices": self.add(t.reshape(-1, 1), "u2", target=34963)}

    def part(self, part):
        out = self.geometry(part.p, part.n, part.t)
        whole = np.round(part.w / part.w.sum(1, keepdims=True) * 65535)
        whole[:, 0] += 65535 - whole.sum(1)
        flat = part.uv.min() >= 0 and part.uv.max() <= 1
        out["attributes"] |= {
            "TEXCOORD_0": self.add(np.round(part.uv * 65535), "u2", normalized=True) if flat else self.add(part.uv, "f4"),
            "JOINTS_0": self.add(part.j, "u1"),
            "WEIGHTS_0": self.add(whole, "u2", normalized=True)}
        if part.targets:
            out["targets"] = [{"POSITION": self.add_moves(t)} for t in part.targets]
        return out


def world(nodes):
    def at(i):
        parent = {c: k for k, n in enumerate(nodes) for c in n.get("children", [])}  # nodes are added along the way
        x, y, z, w = nodes[i].get("rotation", [0, 0, 0, 1])
        m = np.eye(4)
        m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                              [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                              [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * nodes[i].get("scale", [1, 1, 1])
        m[:3, 3] = nodes[i].get("translation", [0, 0, 0])
        return at(parent[i]) @ m if i in parent else m
    return at


def toon(name, color, shade, rim="#000000", texture=None, lift=0.0, outline=0.0008):
    return {
        "name": name, "alphaMode": "OPAQUE", "doubleSided": True,
        "pbrMetallicRoughness": {"baseColorFactor": [*linear(rgb(color)), 1], "metallicFactor": 0, "roughnessFactor": 1},
        "extensions": {"KHR_materials_unlit": {}, "VRMC_materials_mtoon": {
            "specVersion": "1.0", "shadeColorFactor": linear(rgb(shade)).tolist(), "shadingToonyFactor": 0.7, "shadingShiftFactor": 0.0,
            "giEqualizationFactor": 0.9, "parametricRimColorFactor": linear(rgb(rim)).tolist(), "parametricRimFresnelPowerFactor": 3,
            "parametricRimLiftFactor": lift, "rimLightingMixFactor": 1,
            "outlineWidthMode": "worldCoordinates" if outline else "none", "outlineWidthFactor": outline,
            "outlineColorFactor": linear(rgb("#0b070f")).tolist(), "outlineLightingMixFactor": 1}},
    }


def main(source, target, thumbnail=None):
    src = Source(source)
    j = src.json
    out = Out()
    parts = {}
    for mesh in j["meshes"]:
        for prim in mesh["primitives"]:
            part = Part(src, prim)
            part.drop_unused()
            parts[j["materials"][prim["material"]]["name"]] = part
    body, tops, face = parts["Body_00_SKIN"], parts["Tops_01_CLOTH"], parts["Face_00_SKIN"]
    band_mesh, metal, ring_low = choker(body)

    # Paint
    at = world(j["nodes"])
    bones = j["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
    where = lambda name: at(bones[name]["node"])[:3, 3]
    tips = []
    for side in ("left", "right"):
        for finger in ("Thumb", "Index", "Middle", "Ring", "Little"):
            before = where(f"{side}{finger}{'Proximal' if finger == 'Thumb' else 'Intermediate'}")
            last = where(f"{side}{finger}Distal")
            along = (last - before) / np.linalg.norm(last - before)
            reach = (body.p - last) @ along
            near = (np.linalg.norm(body.p - last - reach[:, None] * along, axis=1) < 0.01) & (reach > 0) & (reach < 0.04)
            up = np.array([0, 1.0, 0]) if finger != "Thumb" else np.array([0, 0.75, 0.66])
            tips.append((last + along * reach[near].max(), along, up))
    iris = parts["EyeIris_00_EYE"].p
    iris = abs(iris[:, 0]).mean(), iris[:, 1].mean()
    face_px, face_at, front = paint_face(src, face, iris)
    line = light(pixels(src.image("Face_00")))  # the mouth is a dark line drawn on the texture
    rows, cols = np.mgrid[0:1024, 0:1024]
    dark = (line < 0.72) & (abs(cols - 512) < 90) & (rows > 700) & (rows < 860)
    bare_px = face_px
    face_px = paint_lips(face_px, face_at, front, face_at[dark][:, 1].mean())
    for name, times in (("Tops_01_CLOTH", 2), ("Bottoms_01_CLOTH", 1)):
        parts[name].close_seams()
        for _ in range(times):
            parts[name].smooth()
    top_px = paint_top(src, tops)
    chain, gem, low_end = pendant(ring_low, body, tops)
    bare_legs, tights, body_px = paint_body(src, body, tips)
    pictures = {
        "Body_00": body_px, "Body_00_nml": src.image("Body_00_nml").resize((1024, 1024), Image.LANCZOS),
        "Bottoms_01": paint_bottoms(src), "Shoes_01": paint_shoes(src), "Tops_01": top_px,
        "HairBack_00": paint_hair(src, "HairBack_00", (1024, 1024)), "HairBack_00_nml": src.image("HairBack_00_nml"),
        "FaceMouth_00": srgb(linear(pixels(src.image("FaceMouth_00"))) * [0.75, 0.36, 0.45]), "EyeIris_00": paint_iris(src), "Face_00": face_px,
        "Face_00_outline": src.image("Face_00_outline"), "EyeWhite_00": src.image("EyeWhite_00"), "FaceEyeline_00": paint_lashes(src),
        "FaceBrow_00": np.tile(rgb("#1c1424"), (16, 64, 1)), "EyeHighlight_00": np.ones((16, 16, 3)),
        "Hair_00": paint_hair(src, "Hair_00", (512, 1024)), "Hair_00_nml": src.image("Hair_00_nml"), "Hair_00_spe": src.image("Hair_00_spe"),
    }
    for image in j["images"][:-1]:  # the last one is the thumbnail
        out.picture(image["name"], pictures[image["name"]], 88 if image["name"].endswith("nml") else 91)
    # Textures the window can swap in: which switch, which material
    spare = [("withoutLipstick", "Face_00_SKIN", bare_px), ("firstOutfit", "Body_00_SKIN", bare_legs)]
    spare += [("firstOutfit", name, px) for name, px in paint_first_clothes(src).items()]
    spare += [("christmas", "Body_00_SKIN", tights), ("christmas", "Tops_01_CLOTH", paint_top(src, tops, christmas=True)),
              ("christmas", "Shoes_01_CLOTH", paint_christmas_shoes(src))]
    swaps, extra = {}, []
    for switch, name, px in spare:
        extra.append(out.picture(f"{name}_{switch}", px))
        swaps.setdefault(name, {})[switch] = extra[-1]  # texture numbers are the same as picture numbers
    swaps["Bottoms_01_CLOTH"]["christmas"] = swaps["Bottoms_01_CLOTH"]["firstOutfit"]
    if thumbnail:
        out.picture("Thumbnail", Image.open(thumbnail).convert("RGB"))

    # Materials: the colors are in the textures now, so tints from the settings page work on all of them
    shade = {"Body": "#c9afd0", "Face": "#d3bcd8", "Hair": "#a094b4", "Tops": "#8d84a0", "Bott": "#8d84a0", "Shoe": "#8d84a0"}
    rim = {"Hair": ("#1c1826", 0.0), "Tops": ("#3a3052", 0.0), "Bott": ("#3a3052", 0.0), "Shoe": ("#3a3052", 0.0)}
    for m in j["materials"]:
        mtoon, kind = m["extensions"]["VRMC_materials_mtoon"], m["name"][:4]
        if m["name"].startswith(("Body", "Face_00", "Hair", "Tops", "Bott", "Shoe")):
            mtoon["shadeColorFactor"] = linear(rgb(shade[kind])).tolist()
        if m["name"] in swaps:
            m["extras"] = swaps[m["name"]]
        if kind in rim:
            mtoon |= {"parametricRimColorFactor": linear(rgb(rim[kind][0])).tolist(), "parametricRimFresnelPowerFactor": 4, "parametricRimLiftFactor": rim[kind][1]}
        if m["name"] == "Hair_00_HAIR":
            m["emissiveFactor"] = linear(rgb("#8d74c9")).tolist()  # the shine across her hair
    first = len(j["materials"])
    j["materials"] += [toon("Choker_00_ACC", "#17131d", "#08060b", "#5a4a80"), toon("Silver_00_ACC", "#dcd8e6", "#77708c", "#ffffff", outline=0.0004),
                       toon("Gem_00_ACC", "#c4183a", "#4d0618", "#ff9fb0", outline=0),
                       toon("Christmas_Red_CLOTH", "#cc1b2f", "#7c0f20", "#5a1626", outline=0.0008), toon("Christmas_Fur_CLOTH", "#fffaf4", "#cdbcc9", "#ffffff", outline=0.0005),
                       toon("Christmas_Gold_ACC", "#ffc531", "#a8620c", "#fff0b0", outline=0.0004), toon("Christmas_Green_ACC", "#1f8a4c", "#0e4a2b", "#1a4a30", outline=0.0005)]

    # Meshes and nodes
    for mesh in j["meshes"]:
        for prim in mesh["primitives"]:
            prim.pop("extras", None)
            made = out.part(parts[j["materials"][prim["material"]]["name"]])
            for k in ("attributes", "indices", "targets"):
                if k in made:
                    prim[k] = made[k]
    nodes = j["nodes"]

    def hang(name, parent, origin, *pieces, children=()):
        """A node at `origin` (her T-pose) that keeps the directions of the world, with the pieces drawn around it."""
        m = np.linalg.inv(at(parent))
        x = m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)
        w = np.sqrt(max(0, 1 + np.trace(x))) / 2
        turn = [(x[2, 1] - x[1, 2]) / (4 * w), (x[0, 2] - x[2, 0]) / (4 * w), (x[1, 0] - x[0, 1]) / (4 * w), w]
        node = {"name": name, "translation": (m[:3, :3] @ origin + m[:3, 3]).tolist(), "rotation": [float(v) for v in turn]}
        if pieces:
            prims = [{**out.geometry(p - origin, n, t), "material": first + k} for (p, n, t), k in pieces]
            j["meshes"].append({"name": name, "primitives": prims})
            node["mesh"] = len(j["meshes"]) - 1
        nodes.append(node)
        nodes[parent].setdefault("children", []).append(len(nodes) - 1)
        return len(nodes) - 1
    neck, chest = bones["neck"]["node"], bones["upperChest"]["node"]
    middle = np.array([0, 1.344, -0.026])
    hang("Choker_Band", neck, middle, (band_mesh, 0))
    hang("Choker_Studs", neck, middle, (metal, 1))
    swing = hang("Cross_Pendant", chest, ring_low, (chain, 1), (gem, 2))
    end = hang("Cross_Pendant_End", swing, low_end)
    feel = {"dragForce": 0.35, "gravityPower": 0, "hitRadius": 0, "stiffness": 1.6}
    j["extensions"]["VRMC_springBone"]["springs"].append({"name": "Pendant", "joints": [{"node": swing, **feel}, {"node": end, **feel}]})

    # The Christmas outfit. The window shows the parts whose names start with Xmas_ only when she wears it.
    head = bones["head"]["node"]
    cloth, follow, brim, pom, hat_bones = santa_hat(at(head)[:3, 3])
    hat = [hang("Xmas_Hat", head, hat_bones[0], (brim, 4))]
    hat.append(hang("Xmas_Hat_Middle", hat[0], hat_bones[1]))
    hat.append(hang("Xmas_Hat_Tip", hat[1], hat_bones[2], (pom, 4)))
    hat.append(hang("Xmas_Hat_End", hat[2], hat_bones[3]))
    floppy = {"dragForce": 0.45, "gravityPower": 0.06, "gravityDir": [0, -1, 0], "hitRadius": 0, "stiffness": 0.9}
    j["extensions"]["VRMC_springBone"]["springs"].append({"name": "Hat", "joints": [{"node": n, **floppy} for n in hat[1:]]})

    def wear(name, shape, weights, joints, skin, material):
        made = out.geometry(*shape)
        whole = np.round(weights / weights.sum(1, keepdims=True) * 65535)
        whole[np.arange(len(whole)), whole.argmax(1)] += 65535 - whole.sum(1)
        made["attributes"] |= {"JOINTS_0": out.add(joints, "u1"), "WEIGHTS_0": out.add(whole, "u2", normalized=True)}
        j["meshes"].append({"name": name, "primitives": [{**made, "material": material}]})
        nodes.append({"name": name, "mesh": len(j["meshes"]) - 1, "skin": skin})
        j["scenes"][0]["nodes"].append(len(nodes) - 1)
    body_skin = next(n["skin"] for n in nodes if n.get("mesh") == 0)
    arms = sleeves(body, j["skins"][body_skin]["joints"], nodes, bones)
    wear("Xmas_Sleeves", (arms.p, arms.n, arms.t), arms.w, arms.j, body_skin, first + 3)
    for side in ("left", "right"):
        wrist, elbow = where(f"{side}Hand"), where(f"{side}LowerArm")
        along = (wrist - elbow) / np.linalg.norm(wrist - elbow)
        a = np.cross(along, [0, 0, 1.0])
        a /= np.linalg.norm(a)
        cuff = fur_ring(wrist - along * 0.021, a, np.cross(along, a), 0.0305, 0.0125, 46, 12)
        hang(f"Xmas_Cuff_{side}", bones[f"{side}LowerArm"]["node"], wrist, (cuff, 4))
    bell, slit, bow = bell_and_bow(ring_low)
    hang("Xmas_Bell", neck, ring_low, (bell, 5), (slit, 0), (bow, 6))
    for skin in j["skins"]:
        matrices = src.array(skin["inverseBindMatrices"])
        skin["inverseBindMatrices"] = out.add(matrices, "f4", target=None)
    inverse = np.stack([np.linalg.inv(at(n)).T.ravel() for n in hat])
    j["skins"].append({"joints": hat, "inverseBindMatrices": out.add(inverse, "f4", width=16, target=None)})
    wear("Xmas_Hat_Cloth", cloth, follow, np.tile([0, 1, 2, 3], (len(follow), 1)), len(j["skins"]) - 1, first + 3)

    # Who she is
    vrm = j["extensions"]["VRMC_vrm"]
    soft = {"aa": 0.8, "ih": 0.8, "ou": 0.8, "ee": 0.8, "oh": 0.8, "angry": 0.5, "happy": 0.75, "sad": 0.55, "surprised": 0.45}
    for name, weight in soft.items():
        for bind in vrm["expressions"]["preset"][name]["morphTargetBinds"]:
            bind["weight"] = weight
    vrm["meta"] |= {"name": "Pane Pal v2", "version": "2.0", "authors": ["pixiv Inc.", "Zaplearner", "Efendiminati"]}
    vrm["meta"].pop("thumbnailImage", None)
    if thumbnail:
        vrm["meta"]["thumbnailImage"] = len(out.images) - 1
    j["textures"] = [{"sampler": 0, "source": t["source"]} for t in j["textures"][:len(j["images"]) - 1]]
    j["textures"] += [{"sampler": 0, "source": at} for at in extra]
    assert [t["source"] for t in j["textures"]] == list(range(len(j["textures"])))
    j["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    j["images"], j["accessors"], j["bufferViews"] = out.images, out.accessors, out.views
    j["buffers"] = [{"byteLength": len(out.data)}]
    text = json.dumps(j, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    out.data += b"\0" * (-len(out.data) % 4)
    with open(target, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out.data)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out.data), b"BIN\0") + out.data)
    print(f"{target}: {(28 + len(text) + len(out.data)) / 1048576:.2f} MiB, {sum(len(p.t) for p in parts.values())} triangles")


if __name__ == "__main__":
    main(*sys.argv[1:4])
