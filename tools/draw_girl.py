"""Draws her character frames for the terminal (ascii/girl.json).

    python tools/draw_girl.py

girl_poses.json holds her seven first poses, and they go in cell for cell. Everything else is drawn here in
their manner: her body keeps living underneath, her head glides by parts of a cell (the edges shade over),
the texture of her hair and shirt stays where it is on the screen while the outline moves, and nothing ever
stands quite still. Eyes, mouths, hands and effects are little drawings laid on top, always on whole cells.
"""
import json
from math import cos, floor, pi, sin
from pathlib import Path

HERE = Path(__file__).resolve().parent
LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/'
POSES = json.loads((HERE / 'girl_poses.json').read_text(encoding='utf-8'))
PALETTE = dict(zip(LETTERS, POSES['palette']))
PALETTE['r'] = 'e9aebf'  # one of many whites gives its place to her blush
RGB = {k: tuple(int(v[i:i + 2], 16) for i in (0, 2, 4)) for k, v in PALETTE.items()}
SOLID = {k for k, v in RGB.items() if sum(v) > 420}  # the players draw these as blocks, the others as their glyph
SKINS = [k for k in SOLID if k not in 'rBDEJQ']
GREYS = [k for k in 'TUVXYZ01']
NIGHT = (12, 12, 12)

# Her small drawing; shades() gives it its tones.
SMALL = r"""
        66%%886//%?66%
       ?6%%%86//%?66%8
       ?6%%%##/%?66%%86
      ~66%_####/_6%%86/
      ?6%########@/%866/
      ?6/############%6/
      ?6/############/6/
      ?6%############@//%
      66%/##########@6//%
      66%%8@######@6//%%
     ~66%%86/@##@/%866//%
     66%:/_########/_//%?
    /66%:/_@@@##@@@//_/%?6
   ;/6%:://_//;@#@/_//;%?6/
  ;//6%:://_//;;//_//:;/?6//
 @;/?6%:/_//;;//_//::/;/?6/:@
 //;?6/::/_//;//_//::/_;/6%:/_
"""

def shades(art, neck, columns):
    rows = [line.ljust(columns) for line in art.strip('\n').split('\n')]
    out = []
    for y, row in enumerate(rows):
        cells = []
        for x, g in enumerate(row):
            rim = g == '#' and x in (row.index('#'), row.rindex('#'))
            tone = ('R' if y in (10, 12, 13) else 'K' if rim else 'c') if g == '#' else 'W' if g in '6%?8~' or (y < neck and g in '/') else '0' if g == '@' else '3'
            cells.append(None if g == ' ' else (g, tone))
        out.append(cells)
    return out


def drawn(pose):
    """The frames of one of her first poses, as rows of (glyph, tone)."""
    width = POSES['columns']
    return [[[None if g == ' ' else (g, t if t != 'r' else 'h') for g, t in zip(glyphs[y * width:(y + 1) * width], tones[y * width:(y + 1) * width])]
             for y in range(POSES['rows'])] for glyphs, tones in POSES['poses'][pose]]


def nearest(rgb, among):
    return min(among, key=lambda k: sum((a - b) ** 2 for a, b in zip(RGB[k], rgb)))


def texture(x, y, columns, marks):
    """The same character stays in the same place, whatever moves over it."""
    return marks[(((y * columns + x) * 2654435761) % 2 ** 32 >> 16) % len(marks)]


class Size:
    def __init__(self, frames, chin, eyes, lash, mouth, right):
        self.frames = frames
        self.rows, self.columns = len(frames[0]), len(frames[0][0])
        self.chin = chin    # the last row of her face
        self.eyes = eyes    # first column of each eye, two wide
        self.lash = lash    # the row of the lashes; the iris is below
        self.mouth = mouth  # row, first column; four wide
        self.right = right  # first free column beside her hair


BIG = Size(drawn('idle'), 11, (17, 27), 6, (10, 21), 35)
LITTLE = Size([shades(SMALL, 11, 30)], 9, (11, 17), 5, (8, 13), 24)

# Each eye: what lies on the rows from one above the lashes to one below the iris. Two cells a row,
# glyph and tone; '.' keeps the skin. The right eye is mirrored.
EYES = {
    'open':  ['..', '/_ 33', '@@ 55', '..'],
    'half':  ['..', '## KK', '== 55', '..'],
    'shut':  ['..', '## ee', '__ XX', '..'],
    'smile': ['..', '/\\ XX', '## bb', '..'],
    'calm':  ['..', '## ee', '\\_ XX', '..'],
    'wide':  ['__ 33', '@@ 55', '@@ 55', '..'],
    'up':    ['/_ 33', '@@ 55', '## cc', '..'],
    'down':  ['..', '## II', '/_ 33', '@@ 55'],
    'sad':   ['..', '#/ I3', '@@ 55', '..'],
    'angry': ['\\. 3.', '#\\ I3', '@@ 55', '..'],
    'tired': ['..', '## KK', '== 55', '## KK'],
}
MIRROR = str.maketrans('/\\', '\\/')
MOUTHS = {
    '': [],
    'small': [' oo ', ' 55 '],
    'wide': ['====', '5555'],
    'smile': ['\\__/', '5555'],
    'grin': ['====', '5555', ' -- ', ' 55 '],
    'o': [' @@ ', ' 55 '],
    'yawn': [' @@ ', ' 55 ', ' @@ ', ' 55 '],
    'frown': ['/--\\', '5555'],
    'line': [' -- ', ' 55 '],
}

# Hands, drawn for the large size and for the small one.
PALM = """
 # # #  | b b b  |
 # # # #| c c c c|
 #######| ccbbccK|
########|Kcbbbbcc|
 ###### | IcbbcK |
  ####  |  IccK  |
"""
PALM_S = """
 # # | b b |
#####|cbbcK|
#####|KcbcK|
 ### | IcK |
"""
FIST = """
 ##### | RRRRR |
#######|KccccbK|
#######|KcKcKcK|
 ##### | IcccK |
"""
FIST_S = """
 ### | RRR |
#####|KcccK|
 ### | IcK |
"""
KEYS = """
  ######  |  KccccK  |
 #########| KccccccbK|
##########|KcbbbbbbcK|
 ## ## ## | cK cK cK |
"""
KEYS_S = """
 #### | KccK |
######|KcbbcK|
 # ## | c cK |
"""


def sprite(text):
    rows = []
    for line in text.strip('\n').split('\n'):
        glyphs, tones = line.split('|')[:2]
        rows.append([None if g == ' ' else ('#', t) for g, t in zip(glyphs, tones)])
    return rows


def flip(rows):
    return [row[::-1] for row in rows]


def near(x):
    return floor(x + 0.5)


class Picture:
    """One step of a move. Places and turns are in cells of the large size, and need not be whole."""

    def __init__(self, size, t, under=None, **look):
        self.s, self.t = size, t
        self.big = size is BIG
        self.scale = 1 if self.big else 0.65
        frames = under or size.frames
        lap = max(1, len(frames) * 2 - 2)
        at = t % lap
        self.base = frames[at if at < len(frames) else lap - at]
        self.grid = [row[:] for row in self.base]
        self.draw(**look)

    def put(self, x, y, cell):
        if 0 <= x < self.s.columns and 0 <= y < self.s.rows:
            self.grid[y][x] = cell

    def stamp(self, rows, x, y):
        for j, row in enumerate(rows):
            for i, cell in enumerate(row):
                if cell:
                    self.put(near(x) + i, near(y) + j, cell)

    def blend(self, x, y, rgb, cover):
        """Lays part of a cell over what is there."""
        if cover <= 0.08 or not (0 <= x < self.s.columns and 0 <= y < self.s.rows):
            return
        light = tuple(c * cover + n * (1 - cover) for c, n in zip(rgb, NIGHT))
        if sum(light) > 420:
            self.grid[y][x] = ('#', nearest(light, SKINS))
        elif cover > 0.2:
            self.grid[y][x] = ('@' if cover > 0.38 else '%', nearest(light, GREYS))

    def draw(self, eyes='open', mouth='', look=0, dx=0, dy=0, lean=0, blush=False, arms=(), fx=()):
        k = self.scale
        dx, dy, lean = dx * k, dy * k, lean * k
        if not self.big:
            self.breathe()
        still = eyes == 'open' and not (mouth or look or dx or dy or lean or blush)
        if not (still and self.big):
            self.head(eyes, mouth, near(look), dx, dy, lean, blush)
        for arm in arms:
            arm(self)
        for effect in fx:
            effect(self)

    def breathe(self):
        """The small drawing has one picture only: its outline swells and falls row by row."""
        s = self.s
        for y in range(s.chin + 2, s.rows):
            there = [x for x, cell in enumerate(self.grid[y]) if cell]
            wide = sin(self.t * 2 * pi / 32 + y * 0.9)
            if wide > 0.35:
                self.put(there[0] - 1, y, (texture(there[0] - 1, y, s.columns, '_/;_'), '3'))
            elif wide < -0.6:
                self.put(there[0], y, None)
            if wide < -0.2:
                self.put(there[-1] + 1, y, (texture(there[-1] + 1, y, s.columns, '_/:_'), '3'))

    def head(self, eyes, mouth, look, dx, dy, lean, blush):
        s, base = self.s, self.base
        chin = s.chin
        # Her face without eyes, as light: None where her hair is.
        face = [[RGB[cell[1]] if cell and cell[1] not in 'W3' + '26789+/4' and cell[1] != '5' else None for cell in base[y]] for y in range(chin + 1)]
        for y in range(chin + 1):
            skin = [x for x in range(s.columns) if face[y][x]]
            for x0 in s.eyes:
                for x in range(x0 - 1, x0 + 4):
                    if skin and s.lash <= y <= s.lash + 1 and skin[0] < x < skin[-1] - 1 and (face[y][x] is None or sum(face[y][x]) < 420):
                        face[y][x] = RGB['e']
        slant = lambda y: dx + lean * (chin + 2 - y) / (chin + 2)
        # Hair first: the outline moves, the texture does not.
        for y in range(chin + 1 + max(0, near(dy))):
            row = y - near(dy)
            if row > chin or y >= s.rows:
                continue
            edge = max(0, row)
            hair = [x for x, cell in enumerate(base[edge]) if cell]
            over = -row if row < 0 else 0
            left, right = near(hair[0] + slant(row)) + over * (over + 1), near(hair[-1] + slant(row)) - over * (over + 1)
            for x in range(s.columns):
                cell = self.grid[y][x]
                if left <= x <= right:
                    kept = base[y][x] if y <= chin and base[y][x] and base[y][x][1] == 'W' and base[y][x][0] in '%6?8/' else None
                    tip = base[edge][hair[0] if x == left else hair[-1]] if x in (left, right) and not over else None
                    self.put(x, y, tip if tip and tip[1] in 'W3' else kept or (texture(x, y, s.columns, '%6?%/68%'), 'W'))
                elif cell and y <= chin:
                    self.put(x, y, None)
        # Then her face, by parts of a cell.
        glow = lambda x, y: 0 if self.big else 7 * sin(x * 0.7 + y * 0.9 + self.t * 0.2)
        reach = range(0, min(s.rows, chin + 2 + max(0, floor(dy + 1))))
        for y in reach:
            sy = y - dy
            y0 = floor(sy)
            for x in range(s.columns):
                sx = x - slant(sy)
                x0 = floor(sx)
                total, light = 0, [0, 0, 0]
                for yy, wy in ((y0, 1 - (sy - y0)), (y0 + 1, sy - y0)):
                    for xx, wx in ((x0, 1 - (sx - x0)), (x0 + 1, sx - x0)):
                        if wx * wy > 0 and 0 <= yy <= chin and 0 <= xx < s.columns and face[yy][xx]:
                            total += wx * wy
                            light = [a + b * wx * wy for a, b in zip(light, face[yy][xx])]
                if total > 0:
                    self.blend(x, y, tuple(min(255, c / total + glow(x, y)) for c in light), total)
        if dy < -0.3:  # her neck shows a little more
            for x, cell in enumerate(base[chin + 1]):
                if cell and cell[1] not in 'W3':
                    self.put(x, chin, cell)
        self.features(eyes, mouth, look, slant, dy, blush)

    def features(self, eyes, mouth, look, slant, dy, blush):
        s = self.s
        down = near(dy)
        for x0, mirrored in ((s.eyes[0], False), (s.eyes[1], True)):
            x0 += near(slant(s.lash))
            for j, line in enumerate(EYES[eyes]):
                if line == '..':
                    continue
                glyphs, tones = line.split(' ')
                cells = list(zip(glyphs, tones))
                if mirrored:
                    cells = [(g.translate(MIRROR), t) for g, t in cells[::-1]]
                for i, (g, t) in enumerate(cells):
                    if g != '.':
                        self.put(x0 + i + (look if t == '5' else 0), s.lash - 1 + j + down, (g, t))
        row, column = s.mouth
        column += near(slant(row))
        for j in range(0, len(MOUTHS[mouth]), 2):
            for i, (g, t) in enumerate(zip(MOUTHS[mouth][j], MOUTHS[mouth][j + 1])):
                if g != ' ':
                    self.put(column + i, row + j // 2 + down, (g, t))
        if blush:
            for x in (s.eyes[0] - 1, s.eyes[0], s.eyes[1] + 1, s.eyes[1] + 2):
                self.put(x + near(slant(s.lash)), s.lash + 2 + down, ('#', 'r'))

    def limb(self, points, wide):
        """An arm through the points, top first: light, shaded along its edges, gliding by parts of a cell."""
        for y in range(self.s.rows):
            for (x0, y0), (x1, y1) in zip(points, points[1:]):
                if y0 <= y < y1 or (y == near(y1) == self.s.rows - 1):
                    left = x0 + (x1 - x0) * (y - y0) / max(0.01, y1 - y0)
                    for x in range(floor(left), floor(left + wide) + 1):
                        cover = min(x + 1, left + wide) - max(x, left)
                        tone = RGB['H' if x - left < 0.8 else 'K' if left + wide - x < 1.6 else 'b']
                        self.blend(x, y, tone, cover)
                    break


# Arms -------------------------------------------------------------------------------------------

def raised(side, sway=0.0, height=0.0):
    """A hand up beside her head; sway tips it, height lowers it."""
    def draw(p):
        if p.big:
            x, y, art, wide = 37 + sway, 3 + height, PALM, 4.4
            points = [(39 + sway, y + 5), (37.4 + sway / 3, y + 11), (34, max(y + 16, 22))]
        else:
            x, y, art, wide = 24.5 + sway * 0.6, 2 + height * 0.65, PALM_S, 2.8
            points = [(25.6 + sway * 0.6, y + 3), (24.4 + sway * 0.2, y + 7), (22, max(y + 11, 15))]
        rows = sprite(art)
        if side < 0:
            points = [(p.s.columns - a - wide, b) for a, b in points]
            rows, x = flip(rows), p.s.columns - x - len(rows[0])
        p.limb(points, wide)
        p.stamp(rows, x, y)
    return draw


def chin(drop=0.0):
    """Her fist under her chin."""
    def draw(p):
        if p.big:
            p.limb([(18 - drop * 0.8, 13 + drop), (3 - drop * 0.3, 26 + drop / 2)], 5.4)
            p.stamp(sprite(FIST), 17 - drop * 0.8, 11 + drop)
        else:
            p.limb([(11 - drop * 0.5, 11 + drop * 0.65), (3 - drop * 0.3, 17 + drop / 2)], 3.3)
            p.stamp(sprite(FIST_S), 11 - drop * 0.5, 9 + drop * 0.65)
    return draw


def typing(left=0.0, right=0.0, drop=0.0):
    """Both hands over the keys along the bottom; a pressed one is lower."""
    def draw(p):
        rows = sprite(KEYS if p.big else KEYS_S)
        x, y, k = (8, 20, 1) if p.big else (4, 13, 0.65)
        p.stamp(rows, x, y + left + drop * k)
        p.stamp(flip(rows), p.s.columns - x - len(rows[0]), y + right + drop * k)
    return draw


def nails(turned=0, drop=0.0, sway=0.0):
    def draw(p):
        rows = sprite(PALM if p.big else PALM_S)
        x, y = (26 + sway, 14 + drop) if p.big else (17 + sway * 0.6, 10 + drop * 0.65)
        p.limb([(x + 2, y + 4), (x + 8, 27 + drop)] if p.big else [(x + 1, y + 3), (x + 5, 18 + drop)], 5 if p.big else 3)
        p.stamp(flip(rows) if turned else rows, x, y)
    return draw


def cover(drop=0.0):
    """A hand before her mouth."""
    def draw(p):
        if p.big:
            p.limb([(21, 14 + drop), (30, 26 + drop)], 5.4)
            p.stamp(sprite(FIST), 19, 10 + drop)
        else:
            p.limb([(14, 11 + drop * 0.65), (19, 17 + drop)], 3.3)
            p.stamp(sprite(FIST_S), 12, 8 + drop * 0.65)
    return draw


# Effects ----------------------------------------------------------------------------------------

def marks(*groups):
    """Each: columns right of her hair (left of her when negative), row, the drawing row by row, tone."""
    def draw(p):
        for x, y, rows, tone in groups:
            if not p.big:
                x, y = x * 0.5 if x > 0 else x * 0.67, y * 0.65
            for j, row in enumerate(rows):
                for i, g in enumerate(row):
                    if g != ' ':
                        p.put(p.s.right + near(x) + i, near(y) + j, (g, tone))
    return draw


STAR = [' # ', '# #', ' # ']
HEART = ['# #', '###', ' # ']


def dots(n):
    return marks((1, 3, [' '.join('#' * n)], 'I')) if n else marks()


def sparkles(t):
    grow = [['+'], ['#'], STAR, STAR, ['#'], ['+']]
    out = []
    for x, y, late in ((3, 2, 0), (7, 8, 3), (-34, 5, 5)):
        n = (t + late) % 8
        if n < 6:
            drawing = grow[n] if x > 0 else grow[n][:1] if n not in (2, 3) else ['#']
            out.append((x - (drawing is STAR), y - n / 4 - (drawing is STAR), drawing, 'B' if drawing != ['+'] else 'P'))
    return marks(*out)


def hearts(t):
    return marks(*[(3 + 3 * i + sin(t / 2 + i), 9 - (t / 2 + i * 5) % 10, HEART, 'r') for i in range(2)])


def snores(t):
    out = []
    for i in range(2):
        n = (t / 5 + i * 4.5) % 9
        small = n < 4
        out.append((2.5 + n * 0.65, 8 - n, ['z'] if n < 2 else ['Z'] if small else ['####', '  # ', ' #  ', '####'], 'V' if small else 'J'))
    return marks(*out)


def tear(t):
    return marks((1, 4 + t % 10 / 2, ['#', '#'], 'J'))


def alarm(t):
    return marks((3, 1 - 0.6 * (t < 3), ['##', '##', '##', '  ', '##'], 'B'))


def vein(t):
    return marks((2, 2, ['@ @', '   ', '@ @'] if t // 3 % 2 else ['\\ /', '   ', '/ \\'], '5'))


# Moves ------------------------------------------------------------------------------------------

def ease(t, start, steps):
    """0 before start, 1 after start + steps, gliding between."""
    u = min(1, max(0, (t - start) / steps))
    return u * u * (3 - 2 * u)


def there(t, count, steps):
    """Out and back again over a move of count steps."""
    return ease(t, 0, steps) * (1 - ease(t, count - 1 - steps, steps))


def L(**look):
    return look


def lids(t, *blinks, otherwise='open'):
    """Eyes that close at the given steps."""
    for at in blinks:
        if t == at:
            return 'shut'
        if t in (at - 1, at + 1):
            return 'half'
    return otherwise


def moves():
    """Name: her look at each step, an eighth of a second each."""
    m = {}

    def move(name, count, look):
        m[name] = [look(t) for t in range(count)]

    wave = lambda t, period, size=1.0, late=0.0: size * sin(2 * pi * t / period + late)

    # The first seven go in as drawn for the large size; the small one follows them.
    move('idle', 32, lambda t: L(dx=wave(t, 62, 0.8, -1), lean=wave(t, 40, 0.6), eyes=lids(t, 31)))
    move('thinking', 24, lambda t: L(eyes='up' if t < 22 else 'half', look=1, dx=0.8 + wave(t, 46, 0.5), dy=wave(t, 30, 0.4), lean=1, arms=[chin(wave(t, 30, 0.4))], fx=[dots(t // 6 % 4)]))
    move('working', 24, lambda t: L(eyes=lids(t, 18, otherwise='down'), dx=wave(t, 40, 1.4), dy=0.8 + wave(t, 24, 0.5), arms=[typing(max(0, wave(t, 5, 1.2)), max(0, wave(t, 7, 1.2, 2)))]))
    talk = ['small', 'wide', 'small', '', 'wide', 'small', 'o', '']
    move('speaking', 24, lambda t: L(mouth=talk[t // 2 % 8], eyes=lids(t, 22), dx=wave(t, 40, 0.8), dy=wave(t, 9, 0.35), lean=wave(t, 48)))
    move('happy', 16, lambda t: L(eyes='smile', mouth='grin' if t // 4 % 2 else 'smile', blush=True, dx=wave(t, 10, 1.3), dy=wave(t, 5, 0.4), lean=wave(t, 10), fx=[sparkles(t)]))
    move('sad', 16, lambda t: L(eyes=lids(t, 15, otherwise='sad'), mouth='frown', dx=-0.6 + t / 20, dy=1 + wave(t, 30, 0.5), fx=[tear(t)]))
    move('sleep', 24, lambda t: L(eyes='shut', dx=-1 - wave(t, 46, 0.5), dy=1.6 + wave(t, 46, 0.6), lean=-1.5, fx=[snores(t)]))

    # Feelings she did not have before
    move('surprised', 16, lambda t: L(eyes='wide', mouth='o', dy=-1.2 * (1 - ease(t, 0, 5)) + wave(t, 12, 0.3), dx=wave(t, 6, 0.4), fx=[alarm(t)]))
    move('angry', 16, lambda t: L(eyes='angry', mouth='line', dx=wave(t, 8, 0.9), dy=0.6 + wave(t, 5, 0.3), lean=wave(t, 16, 0.8), fx=[vein(t)]))
    move('relaxed', 20, lambda t: L(eyes='calm', mouth='smile', dx=wave(t, 38, 1.2), lean=wave(t, 38, 1.6), dy=wave(t, 19, 0.4)))
    move('tired', 24, lambda t: L(eyes=lids(t, 11, 12, otherwise='tired'), dy=1 + wave(t, 46, 0.7), dx=wave(t, 46, 0.7, 1), lean=wave(t, 46, 1)))

    # Left alone
    for side, two in ((-1, ''), (1, '2')):
        move('glance' + two, 24, lambda t: L(look=side * (3 <= t < 19), dx=side * 1.6 * ease(t, 3, 6) * (1 - ease(t, 16, 6)), eyes=lids(t, 2, 19)))
        move('look_around' + two, 34, lambda t: L(look=side * ((2 <= t < 13) - (15 <= t < 28)), dx=side * (1.8 * ease(t, 2, 5) - 3.6 * ease(t, 12, 7) + 1.8 * ease(t, 26, 6)), eyes=lids(t, 14, 28)))
        move('tilt' + two, 26, lambda t: L(lean=side * 3.2 * there(t, 26, 7), dx=side * 0.6 * there(t, 26, 7), dy=0.5 * there(t, 26, 7), eyes=lids(t, 15)))
        move('shift' + two, 26, lambda t: L(dx=side * 1.6 * there(t, 26, 8), lean=-side * 1.2 * there(t, 26, 8), dy=0.6 * sin(pi * t / 25), eyes=lids(t, 13)))

    def both(sway, height):
        return [raised(1, sway, height), raised(-1, sway, height)]

    move('stretch', 30, lambda t: L(eyes='shut' if 2 <= t < 26 else 'half', mouth='o' if 8 <= t < 20 else '', dy=-0.9 * there(t, 30, 9), lean=1.2 * wave(t - 9, 12) * (9 <= t < 21),
                                    arms=both(0.8 * wave(t - 9, 12) * (9 <= t < 21), 22 - 22.6 * there(t, 30, 9))))
    move('hands', 30, lambda t: L(eyes=lids(t, 1, 14, 28, otherwise='down' if 1 < t < 28 else 'open'), dx=there(t, 30, 7), dy=0.8 * there(t, 30, 7),
                                  arms=[nails(t >= 15, 13 * (1 - there(t, 30, 7)), wave(t, 15, 0.7))]))

    # Asked for
    move('wave', 24, lambda t: L(eyes='smile' if 4 <= t < 20 else 'open', mouth='smile' if 4 <= t < 20 else '', lean=1.4 * there(t, 24, 5), dx=0.5 * there(t, 24, 5),
                                 arms=[raised(1, 1.4 * wave(t, 6) * (4 <= t < 20), 22 * (1 - there(t, 24, 5)))]))
    move('nod', 14, lambda t: L(dy=1.7 * abs(sin(pi * t / 7)), eyes='shut' if t % 7 in (3, 4) else 'open', mouth='smile'))
    move('shake', 17, lambda t: L(dx=2 * sin(pi * t / 4) * (1 - t / 24), look=round(sin(pi * t / 4)), eyes='open'))
    move('bow', 26, lambda t: L(dy=6 * there(t, 26, 8), eyes='shut' if 3 <= t < 22 else 'half' if t in (2, 22) else 'open'))
    move('cheer', 26, lambda t: L(eyes='smile', mouth='grin', blush=True, dy=wave(t, 6, 0.8) * there(t, 26, 5), lean=wave(t, 12, 1.2),
                                  arms=both(wave(t, 12, 0.7), 22 * (1 - there(t, 26, 5)) + wave(t, 6)), fx=[sparkles(t)]))
    move('headpat', 32, lambda t: L(eyes='smile' if 1 < t < 30 else 'half', mouth='smile', blush=True, dy=(0.7 + wave(t, 8, 0.7)) * there(t, 32, 4), dx=wave(t, 16) * there(t, 32, 4), lean=wave(t, 16, 1.4), fx=[hearts(t)] if 3 < t < 29 else []))
    move('yawn', 34, lambda t: L(eyes='tired' if t < 3 or t > 30 else 'shut', mouth='o' if t in (4, 5, 6, 20, 21) else 'yawn' if 6 < t < 20 else '', dy=1 - 2 * ease(t, 3, 6) * (1 - ease(t, 20, 8)), lean=1.5 * there(t, 34, 8),
                                 arms=[cover(13 * (1 - ease(t, 9, 5) * (1 - ease(t, 23, 6))))] if 9 <= t < 29 else []))
    move('doze', 40, lambda t: L(eyes='tired' if t < 5 else 'shut' if t < 28 else 'wide' if t < 31 else lids(t, 33, otherwise='tired'),
                                 dy=1 + 3.4 * ease(t, 4, 20) - 4.4 * ease(t, 27, 2) + ease(t, 31, 6), lean=-2 * ease(t, 8, 16) * (1 - ease(t, 27, 2)), fx=[snores(t)] if 14 < t < 27 else []))

    # From one pose to the next
    up = lambda t: L(eyes='up' if t > 2 else 'half', look=1, dx=0.8 * ease(t, 0, 5), lean=ease(t, 0, 5), arms=[chin(14 * (1 - ease(t, -1, 6)))])
    keys = lambda t: L(eyes='down' if t > 2 else 'half', dy=0.8 * ease(t, 0, 5), arms=[typing(0, 0, 6 * (1 - ease(t, -1, 6)))])
    move('idle>thinking', 5, up)
    move('idle>working', 5, keys)
    move('idle>speaking', 3, lambda t: L(eyes=('half', 'shut', 'open')[t], dx=0.2 * t))
    move('idle>happy', 4, lambda t: L(eyes='shut' if t < 2 else 'smile', mouth='smile' if t else '', dy=0.3 * t, blush=t > 1))
    move('idle>sad', 5, lambda t: L(eyes=('open', 'half', 'shut', 'half', 'sad')[t], dy=ease(t, 0, 5), dx=-0.6 * ease(t, 0, 5)))
    move('idle>surprised', 2, lambda t: L(eyes=('half', 'wide')[t], dy=-0.6 * (t + 1)))
    move('idle>angry', 4, lambda t: L(eyes=('half', 'shut', 'shut', 'angry')[t], dy=0.2 * t))
    move('idle>relaxed', 4, lambda t: L(eyes=('half', 'half', 'calm', 'calm')[t], mouth='smile' if t > 2 else ''))
    move('idle>sleep', 24, lambda t: L(eyes='half' if t < 5 or 8 <= t < 11 else 'shut', dy=1.6 * ease(t, 2, 20), dx=-1 * ease(t, 6, 16), lean=-1.5 * ease(t, 6, 16)))
    for name in [name for name in m if name.startswith('idle>')]:
        m[name[5:] + '>idle'] = m[name][::-1]
    m['sleep>idle'] = [L(eyes='shut' if t < 3 else 'wide' if t < 5 else 'half', dy=1.6 - 2.2 * ease(t, 1, 3) + 0.6 * ease(t, 4, 4), dx=-1 + ease(t, 1, 4), lean=-1.5 + 1.5 * ease(t, 1, 4)) for t in range(8)]
    busy = ('thinking', 'working', 'speaking')
    for a in busy:
        for b in busy:
            if a != b:
                m[f'{a}>{b}'] = (m[f'{a}>idle'] if a != 'speaking' else []) + (m[f'idle>{b}'] if b != 'speaking' else [])
    return m


def main():
    out = HERE.parent / 'ascii' / 'girl.json'
    sizes = {}
    for name, size in (('large', BIG), ('small', LITTLE)):
        lines, clips = {}, {}
        for move, looks in moves().items():
            grids = drawn(move) if name == 'large' and move in POSES['poses'] else [Picture(size, t, **look).grid for t, look in enumerate(looks)]
            clips[move] = []
            for grid in grids:
                frame = []
                for row in grid:
                    glyphs = ''.join(' ' if not c else '@' if c[0] == '#' else c[0] for c in row).rstrip()
                    tones = ''.join(' ' if not c else c[1] for c in row)[:len(glyphs)]
                    assert all(not c or c[0] != '#' or c[1] in SOLID for c in row), (name, move)
                    frame.append(lines.setdefault(f'{glyphs}\t{tones}', len(lines)))
                clips[move].append(frame)
        sizes[name] = {'columns': size.columns, 'rows': size.rows, 'lines': list(lines), 'clips': clips}
    out.write_text(json.dumps({'fps': 8, 'palette': list(PALETTE.values()), 'sizes': sizes}, separators=(',', ':'), ensure_ascii=False), encoding='utf-8', newline='\n')
    print(out.stat().st_size // 1024, 'KB,', len(sizes['large']['clips']), 'clips')


main()
