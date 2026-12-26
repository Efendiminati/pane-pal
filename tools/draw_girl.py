"""Draws her character frames for the terminal (ascii/girl.json), by hand.

    python tools/draw_girl.py

She is one drawing in each of two sizes. Eyes, mouths, hands and effects are little drawings of their
own, laid over it, and a move is a list of which to use when. Nothing is converted from the 3D avatar:
at this size a face only reads when each cell is placed on purpose, and stays put until it should move.
"""
import json
from pathlib import Path

# Glyphs | tones | per row. '#' is a solid block; the tone is a letter of TONES.
LARGE = r'''
            66%%%%886//%%??66%%%%88           |            WWWWWWWWWWWWWWWWWWWWWWW           |
           ?66%%%8/_6//%%??66%%%%886          |           WWWWWWW33WWWWWWWWWWWWWWWW          |
          ?66%%%%@@##//%%??66%%%8866_         |          WWWWWWWXTPI3WWWWWWWWWWWWWWW         |
          ?66%%%:#####%%%?66%%%%8866/         |          WWWWWW3bNNccVWWWWWWWWWWWWWW         |
          ?66%%:########%/_6%%%%8866/         |          WWWWW3GFIRbeeFT33WWWWWWWWWW         |
         ~?66%%#############@/%%886//         |         WWWWWWIeeeGeeeeeeIPV3WWWWWWW         |
         ~66%/###/_########@/@##%66//         |         WWWW3MMR33IecbbceA13XON0WWWW         |
         ~66%/###@@########@@####_6//_        |         WWWW3yCG55Fbbbbcbf55NiCe3WWWW        |
         ?66//##################@%6//c        |         WWW33GeqonccaaacccnqqncSSWWWW        |
         ?66%%:#################__//%%        |         WWWWW3FpqpecbjbbccpqqnNS3WWWW        |
         66%%%%/##############@866//%%        |         WWWWWW3MzyjgjspeceeeAUWWWWWWW        |
         66%%%%88_##########@%8866//%%        |         WWWWWWWW3RHzyjceejKZWWWWWWWWW        |
        ~66%%%%886//#######/%%8866//%?        |        WWWWWWWWWWW3POMKOOO3WWWWWWWWWW        |
        ?66%%%8866/@#&#@@@@@%%866//%%?_       |        WWWWWWWWWWWSRVRTSVSUWWWWWWWWWWW       |
        66%%:://_#############/__//%%??       |        WWWW33333KomuvvgvvvuuM3333WWWWW       |
       _66%%:://_@@@@@####@@@//__//%%??       |       WWWWW333331YXTXONPRTYY333333WWWW       |
      _/66%/::/__//;;//__//:://__//%??6__     |      33WWW333333333333333333333333WWWW33     |
     _/?66%:://__//;;/@#@//::/__//;%??6_/c    |     33WWWW333333333330I13333333333WWWW333    |
    ;//66%%:://__//;;//__/:://__//;%??6_//:   |    333WWWW333333333333333333333333WWWW3333   |
   ;;/?66%/:://__//;//__//:://__//;;??66/::/  |   333WWWW33333333333333333333333333WWWW3333  |
  @;;/?66%/::/__//;;//__//:://__//;/?66%/::// |  6333WWWW33333333333333333333333333WWWW33333 |
 @/;;??6%%:://__//;;//__//::/__//;;/?66%/:://@| 6333WWWWW33333333333333333333333333WWWW333336|
@//;/?66%/:://__//;;//_//:://__//;;//66%%::/__|63333WWWW3333333333333333333333333333WWWW33333|
//;;/?66%/:://__//;//__//:://__//;;//6%%%://__|33333WWWW3333333333333333333333333333WWWW33333|
//;;??66%/::/__//;;//__//:://__//;//_6%%%://__|3333WWWWW3333333333333333333333333333WWWW33333|
//;;??6%/:://__//;;//__//::/__//;;//_6%%%%//__|3333WWWW33333333333333333333333333333WWWWW3333|
'''

# Glyphs alone; shades() gives them their tones.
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
TONES = {'0': '5b5861', '1': '534f58', '3': '44497f', '5': 'db2133', '6': '2d1e69', 'A': 'faf0f8', 'C': 'f5e9f8', 'F': 'ece3ee', 'G': 'e8e0e5', 'H': 'e2d8e2', 'I': 'd7cfd7', 'K': 'c4bbc5', 'M': 'b5b0bd', 'N': 'b0abae', 'O': 'aaa3aa', 'P': 'a3979c', 'R': '928f9a', 'S': '8c8890', 'T': '847f86', 'U': '7e787f', 'V': '72717d', 'W': '7f6bb7', 'X': '6e6b74', 'Y': '6c656b', '$': 'b08a30', '%': '6f7fb0', 'a': 'fff9fe', 'b': 'fff8ff', 'c': 'fff8fe', 'e': 'fff7fe', 'f': 'fef8fe', 'g': 'fef7ff', 'i': 'fbf8ff', 'j': 'fef6ff', 'm': 'fff8fd', 'n': 'fff7fd', 'o': 'fff7fc', 'p': 'fff6fd', 'q': 'fff6fc', 's': 'fff5fc', 'u': 'fff6fb', 'v': 'fff5fa', 'y': 'fbf1fe', 'z': 'f9eefe', 'w': 'fdf5fa', 'Z': '625e66'}
TONES.update({'*': 'ffe9a8', ';': 'aab4d8', '~': '7fa8e8', '=': 'e9aebf', '.': 'b9b2c4', 'r': 'a11a2a', '$': 'b08a30', '%': '6f7fb0'})
LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/'
HAIR = '66%%%%886//%%??'


def read(art):
    rows = [line.split('|')[:2] for line in art.strip('\n').split('\n')]
    width = max(len(g) for g, _ in rows)
    return [[(g, t) if g != ' ' else None for g, t in zip(glyphs.ljust(width), tones.ljust(width))] for glyphs, tones in rows]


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


class Size:
    def __init__(self, cells, neck, eyes, lash, mouth, right):
        self.cells = cells
        self.rows, self.columns = len(self.cells), len(self.cells[0])
        self.neck = neck    # rows above it are the head
        self.eyes = eyes    # first column of each eye, two wide
        self.lash = lash    # the row of the lashes; the iris is below
        self.mouth = mouth  # row, first column; four wide
        self.right = right  # first free column beside her hair


BIG = Size(read(LARGE), 14, (17, 27), 6, (10, 21), 35)
LITTLE = Size(shades(SMALL, 11, 30), 11, (11, 17), 5, (8, 13), 24)

# Each eye: what lies on the rows from one above the lashes to one below the iris. Two cells a row,
# glyph and tone; '.' keeps the skin. The right eye is mirrored.
SKIN = ('#', 'c')
EYES = {
    'open':   ['..', '/_ 33', '@@ 55', '..'],
    'half':   ['..', '## KK', '== 55', '..'],
    'shut':   ['..', '## ee', '__ XX', '..'],
    'smile':  ['..', '/\\ XX', '## bb', '..'],
    'calm':   ['..', '## ee', '\\_ XX', '..'],
    'wide':   ['__ 33', '@@ 55', '@@ 55', '..'],
    'up':     ['/_ 33', '@@ 55', '## cc', '..'],
    'down':   ['..', '## II', '/_ 33', '@@ 55'],
    'sad':    ['..', '#/ I3', '@@ 55', '..'],
    'angry':  ['\\. 3.', '#\\ I3', '@@ 55', '..'],
    'tired':  ['..', '## KK', '== 55', '## KK'],
}
MIRROR = str.maketrans('/\\', '\\/')
MOUTHS = {
    '': [],
    'small': [' oo ', ' 55 '],
    'wide': ['====', '5555'],
    'smile': ['\\__/', '5555'],
    'grin': ['====', '5555', ' -- ', ' 55 '],
    'o': [' @@ ', ' rr '],
    'yawn': [' @@ ', ' 55 ', ' @@ ', ' rr '],
    'frown': ['/--\\', '5555'],
    'line': [' -- ', ' 55 '],
}

# Hands and arms, drawn for the large size and for the small one.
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
#######|KcRcRcK|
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
        rows.append([None if g == ' ' else ('#', t if t != ' ' else 'K') for g, t in zip(glyphs, tones.ljust(len(glyphs)))])
    return rows


def flip(rows):
    width = max(map(len, rows))
    return [(row + [None] * (width - len(row)))[::-1] for row in rows]


class Picture:
    """One frame. Later layers cover earlier ones."""

    def __init__(self, size, **look):
        self.s = size
        self.big = size is BIG
        self.grid = [[None] * size.columns for _ in range(size.rows)]
        self.draw(**look)

    def put(self, x, y, cell):
        if 0 <= x < self.s.columns and 0 <= y < self.s.rows:
            self.grid[y][x] = cell

    def stamp(self, rows, x, y):
        for j, row in enumerate(rows):
            for i, cell in enumerate(row):
                if cell:
                    self.put(x + i, y + j, cell)

    def draw(self, eyes='open', mouth='', look=0, turn=0, lift=0, head=(0, 0), lean=0, breath=0, blush=False, arms=None, fx=()):
        s = self.s
        # Her body and the ends of her hair stay where they are; breathing moves only the outline.
        for y in range(s.neck, s.rows):
            row = s.cells[y]
            for x, cell in enumerate(row):
                self.put(x, y, cell)
            if breath and s.neck + 2 <= y <= s.neck + 7:
                there = [x for x, cell in enumerate(row) if cell]
                self.put(there[0] - 1, y, ('_', '3'))
                self.put(there[-1] + 1, y, ('_', '3'))
        self.head(eyes, mouth, look, turn, lift, head, lean, blush)
        for draw_arm in arms or ():
            draw_arm(self)
        for effect in fx:
            effect(self)

    def head(self, eyes, mouth, look, turn, lift, head, lean, blush):
        s = self.s
        dx, dy = head
        face = [row[:] for row in s.cells[:s.neck]]
        self.features(face, eyes, mouth, look, blush)
        spans = []
        for y in range(s.neck):
            row = s.cells[y]
            hair = [x for x, cell in enumerate(row) if cell]
            skin = [x for x, cell in enumerate(row) if cell and cell[1] != 'W']
            spans.append((hair[0], hair[-1], skin))
        slant = lambda y: dx + round(lean * (s.neck - 1 - y) / (s.neck - 1))
        # The crown, for when her head comes down.
        for up in range(1, dy + 1):
            left, right, _ = spans[0]
            for x in range(left + up * up, right - up * up + 1):
                self.put(x + slant(0), dy - up, (HAIR[(x + up * 4) % len(HAIR)], 'W'))
        for y, (left, right, skin) in enumerate(spans):
            if y + dy >= s.neck and y >= s.neck - 2:
                continue  # her neck is behind her chin now
            for x in range(left, right + 1):
                cell = s.cells[y][x]
                if x in skin:
                    cell = (HAIR[(x + y * 4) % len(HAIR)], 'W')
                self.put(x + slant(y), y + dy, cell)
        for y, (_, _, skin) in enumerate(spans):
            neck = y >= s.neck - 2
            to = y + dy + (0 if neck else lift)
            if not skin or to < 0 or (neck and dy > 0):
                continue
            if not neck and to >= s.neck - 1 and dy == 0:
                continue
            for x in skin:
                self.put(x + slant(y) + (0 if neck else turn), to, face[y][x])

    def features(self, face, eyes, mouth, look, blush):
        s = self.s
        left_eye, right_eye = eyes if isinstance(eyes, tuple) else (eyes, eyes)
        for name, x0, mirrored in ((left_eye, s.eyes[0], False), (right_eye, s.eyes[1], True)):
            for x in (x0, x0 + 1):  # clean skin first
                face[s.lash][x] = face[s.lash + 1][x] = SKIN
            for j, line in enumerate(EYES[name]):
                y = s.lash - 1 + j
                if line == '..':
                    continue
                glyphs, tones = line.split(' ')
                cells = list(zip(glyphs, tones))
                if mirrored:
                    cells = [(g.translate(MIRROR), t) for g, t in cells[::-1]]
                for i, (g, t) in enumerate(cells):
                    if g == '.':
                        continue
                    face[y][x0 + i + (look if t == '5' else 0)] = (g, t)
        lines = MOUTHS[mouth]
        row, column = s.mouth
        for j in range(0, len(lines), 2):
            for i, (g, t) in enumerate(zip(lines[j], lines[j + 1])):
                if g != ' ':
                    face[row + j // 2][column + i] = (g, t)
        if blush:
            for x in (s.eyes[0] - 1, s.eyes[0], s.eyes[1] + 1, s.eyes[1] + 2):
                face[s.lash + 2][x] = ('#', '=')


# Arms -------------------------------------------------------------------------------------------

def limb(p, points, wide, sleeve=False):
    """An arm along the points: light with a shaded lower edge, or a sleeve in the shirt's pattern."""
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        steps = max(1, abs(y1 - y0))
        for n in range(steps + 1):
            y = y0 + (y1 - y0) * n // steps
            x = round(x0 + (x1 - x0) * n / steps)
            for i in range(wide):
                if sleeve:
                    p.put(x + i, y, ('//__/;:'[(x + i + 2 * y) % 7], '3'))
                else:
                    p.put(x + i, y, ('#', 'I' if i == 0 else 'K' if i == wide - 1 else 'c'))


def raised(side, sway=0, height=0):
    """A hand up beside her head; sway tips it, height lowers it."""
    def draw(p):
        if p.big:
            x, y, art = 37 + sway, 3 + height, PALM
            path = [(39 + sway, y + 6), (37, y + 11), (34, 18)]
            wide = 4
        else:
            x, y, art = 24 + (sway > 0), 2 + height * 2 // 3, PALM_S
            path = [(25 + (sway > 0), y + 4), (24, y + 7), (22, 13)]
            wide = 3
        rows = sprite(art)
        if side < 0:
            rows, x = flip(rows), p.s.columns - x - max(map(len, rows))
            path = [(p.s.columns - a - wide, b) for a, b in path]
        path = [(a, min(b, p.s.rows - 1)) for a, b in path]
        if path[1][1] < path[2][1]:
            limb(p, path[1:], wide + 1, sleeve=True)
        limb(p, path[:2], wide)
        p.stamp(rows, x, y)
    return draw


def chin(drop=0):
    """Her fist under her chin."""
    def draw(p):
        if p.big:
            limb(p, [(17, 13 + drop), (7, 25)], 5)
            p.stamp(sprite(FIST), 17, 11 + drop)
        else:
            limb(p, [(10, 11 + drop), (5, 16)], 3)
            p.stamp(sprite(FIST_S), 11, 9 + drop)
    return draw


def typing(left=0, right=0, drop=0):
    """Both hands over the keys along the bottom; a pressed one is a row lower."""
    def draw(p):
        rows = sprite(KEYS if p.big else KEYS_S)
        width = max(map(len, rows))
        x, y = (8, 20) if p.big else (4, 13)
        p.stamp(rows, x, y + left + drop)
        p.stamp(flip(rows), p.s.columns - x - width, y + right + drop)
    return draw


def nails(turned=0, drop=0):
    def draw(p):
        rows = sprite(PALM if p.big else PALM_S)
        x, y = (26, 14 + drop) if p.big else (17, 10 + drop)
        limb(p, [(x + 2, y + 5), (x + 6, p.s.rows - 1)] if p.big else [(x + 1, y + 3), (x + 3, p.s.rows - 1)], 5 if p.big else 3)
        p.stamp(flip(rows) if turned else rows, x, y)
    return draw


def cover(p):
    """A hand before her mouth."""
    if p.big:
        limb(p, [(25, 14), (31, 25)], 5)
        p.stamp(sprite(FIST), 21, 11)
    else:
        limb(p, [(15, 11), (19, 16)], 3)
        p.stamp(sprite(FIST_S), 13, 9)


# Effects ----------------------------------------------------------------------------------------

def marks(*groups):
    """Each: columns right of her hair (left of her when negative), row, the drawing row by row, tone."""
    def draw(p):
        for x, y, rows, tone in groups:
            if not p.big:
                x, y = x * 5 // 10 if x > 0 else round(x * 0.67), y * 2 // 3
            for j, row in enumerate(rows):
                for i, g in enumerate(row):
                    if g != ' ':
                        p.put(p.s.right + x + i, y + j, (g, tone))
    return draw


def dots(n):
    return marks((1, 3, [' '.join('#' * n)], '.'))


STAR = [' # ', '# #', ' # ']
HEART = ['# #', '###', ' # ']
BIG_Z = ['####', '  # ', ' #  ', '####']
SPARKLE = [
    marks((3, 2, ['#'], '*'), (8, 9, ['+'], '$'), (-34, 5, ['+'], '$')),
    marks((2, 1, STAR, '*'), (8, 9, ['#'], '*'), (-34, 5, ['#'], '*')),
    marks((3, 2, ['+'], '$'), (7, 8, STAR, '*'), (-34, 5, ['+'], '$')),
]
HEARTS = [marks((3 + n, 6 - 2 * n, HEART, '=')) for n in range(3)]
ZZZ = [
    marks((2, 7, ['z'], '%')),
    marks((2, 7, ['z'], '%'), (4, 5, ['Z'], '%')),
    marks((2, 7, ['z'], '%'), (4, 5, ['Z'], '%'), (6, 0, BIG_Z, ';')),
]
DROP = [marks((1, 4 + n, ['#', '#'], '~')) for n in range(4)]
ALARM = marks((3, 1, ['##', '##', '##', '  ', '##'], '*'))
VEIN = [marks((2, 2, ['@ @', '   ', '@ @'], '5')), marks((2, 2, ['\\ /', '   ', '/ \\'], '5'))]


# Moves: (how many steps of an eighth of a second, what she looks like) ----------------------------

def hold(*beats):
    out = []
    for steps, look in beats:
        out += [look] * steps
    return out


def L(**look):
    return look


def moves():
    m = {}
    blink = [(1, L(eyes='half')), (1, L(eyes='shut')), (1, L(eyes='half'))]
    m['idle'] = hold((10, L()), (10, L(breath=1)), *blink, (9, L()))
    m['thinking'] = hold(
        (6, L(eyes='up', look=1, arms=[chin()], fx=[dots(1)])), (6, L(eyes='up', look=1, arms=[chin()], fx=[dots(2)])),
        (8, L(eyes='up', look=1, arms=[chin()], fx=[dots(3)])), (1, L(eyes='shut', arms=[chin()], fx=[dots(3)])),
        (6, L(eyes='up', look=-1, turn=-1, arms=[chin()], fx=[dots(1)])), (6, L(eyes='up', look=-1, turn=-1, arms=[chin()], fx=[dots(2)])),
        (8, L(eyes='up', look=-1, turn=-1, arms=[chin()], fx=[dots(3)])))
    keys = [(0, 1), (0, 1), (1, 0), (0, 0), (1, 0), (0, 1), (0, 0), (1, 0), (1, 0), (0, 1), (1, 1), (0, 0)]
    m['working'] = [L(eyes='down' if n not in (17, 18) else 'shut', look=(0, 0, 0, 1, 1, 0, -1, -1)[n // 5 % 8], lift=0, arms=[typing(*keys[n // 2 % 12])]) for n in range(40)]
    talk = ['small', 'wide', 'small', '', 'wide', 'small', 'o', '', 'small', 'wide', '', '']
    m['speaking'] = [L(mouth=talk[n // 2 % 12], eyes='shut' if n in (20, 41) else 'open', turn=(0, 0, 1, 0)[n // 12], arms=[raised(1, 0, 6 + (n // 6 % 2))] if 24 <= n < 36 else None) for n in range(48)]
    m['happy'] = [L(eyes='smile', mouth='grin' if n // 5 % 2 else 'smile', blush=True, lift=0, fx=[SPARKLE[n // 3 % 3]]) for n in range(20)]
    m['sad'] = [L(eyes='shut' if n == 12 else 'sad', mouth='frown', head=(0, 1), fx=[DROP[min(3, n // 4)]]) for n in range(20)]
    m['surprised'] = [L(eyes='wide', mouth='o', fx=[ALARM] if n // 3 % 2 == 0 else []) for n in range(16)]
    m['angry'] = [L(eyes='angry', mouth='line', turn=(0, 0, 1, 0)[n // 2 % 4] if n > 8 else 0, fx=[VEIN[n // 4 % 2]]) for n in range(16)]
    m['relaxed'] = [L(eyes='calm', mouth='smile', breath=n // 10) for n in range(20)]
    m['tired'] = hold((9, L(eyes='tired', head=(0, 1))), (3, L(eyes='shut', head=(0, 1))), (7, L(eyes='tired', head=(0, 1), breath=1)))
    m['sleep'] = [L(eyes='shut', head=(1, 1), lean=2, breath=n // 11 % 2, fx=[ZZZ[min(2, n // 11)]] if n < 33 else []) for n in range(44)]

    # Left alone
    for name, side in (('glance', -1), ('glance2', 1)):
        m[name] = hold((1, L(eyes='shut')), (8, L(look=side)), (8, L(look=side, turn=side)), (1, L(eyes='shut')), (2, L()))
        m['look_around' if side < 0 else 'look_around2'] = hold(
            (2, L(look=side)), (8, L(look=side, turn=side)), (1, L(eyes='shut')), (2, L(look=-side)), (8, L(look=-side, turn=-side)), (1, L(eyes='shut')), (3, L()))
        m['tilt' if side < 0 else 'tilt2'] = hold((2, L(lean=side)), (14, L(lean=2 * side)), (1, L(lean=2 * side, eyes='shut')), (2, L(lean=side)))
        m['shift' if side < 0 else 'shift2'] = hold((2, L(turn=side)), (12, L(head=(side, 0))), (1, L(head=(side, 0), eyes='shut')), (2, L(turn=side)))
    both = lambda sway, height: [raised(1, sway, height), raised(-1, sway, height)]
    m['stretch'] = hold((2, L(eyes='shut', arms=both(0, 8))), (2, L(eyes='shut', arms=both(0, 4))), (5, L(eyes='shut', mouth='o', arms=both(0, 0))),
                        (5, L(eyes='shut', mouth='o', arms=both(1, -1))), (3, L(eyes='shut', arms=both(0, 4))), (2, L(eyes='half', arms=both(0, 8))), (2, L()))
    m['hands'] = hold((2, L(eyes='down', arms=[nails(0, 4)])), (8, L(eyes='down', look=1, arms=[nails(0)])), (8, L(eyes='down', look=1, arms=[nails(1)])), (2, L(eyes='down', arms=[nails(1, 4)])))

    # Asked for
    m['wave'] = hold((1, L(arms=[raised(1, 0, 8)])), (1, L(arms=[raised(1, 0, 4)])), *[(2, L(eyes='smile', mouth='smile', arms=[raised(1, n % 2 * 2 - 1, 0)])) for n in range(7)], (1, L(arms=[raised(1, 0, 4)])), (1, L(arms=[raised(1, 0, 8)])))
    m['nod'] = hold(*[(2, L(eyes=e, head=(0, d), mouth='smile')) for e, d in (('open', 1), ('shut', 2), ('open', 0), ('open', 1), ('shut', 2), ('open', 0))])
    m['shake'] = hold(*[(2, L(turn=t, look=t, eyes='open' if t else 'shut')) for t in (-1, 0, 1, 0, -1, 0, 1)])
    m['bow'] = hold(*[(n, L(eyes=e, head=(0, d))) for n, e, d in ((1, 'open', 1), (1, 'shut', 2), (1, 'shut', 4), (8, 'shut', 5), (1, 'shut', 4), (2, 'shut', 2), (2, 'open', 1), (2, 'open', 0))])
    m['cheer'] = hold((1, L(arms=both(0, 7))), (1, L(eyes='smile', arms=both(0, 3))), *[(2, L(eyes='smile', mouth='grin', blush=True, arms=both(n % 2, n % 2 * 2 - 1), fx=[])) for n in range(7)], (1, L(eyes='smile', arms=both(0, 3))), (1, L(arms=both(0, 7))))
    m['headpat'] = [L(eyes='smile' if 2 <= n < 28 else 'shut', mouth='smile', blush=True, head=(0, 1 if n // 3 % 2 else 0), fx=[HEARTS[n // 4 % 3]] if 3 <= n < 27 else []) for n in range(31)]
    low = dict(head=(0, 1))
    m['yawn'] = hold((4, L(eyes='half', **low)), (3, L(eyes='shut', mouth='o', **low)), (12, L(eyes='shut', mouth='yawn')), (5, L(eyes='shut', arms=[cover])), (3, L(eyes='shut', **low)), (5, L(eyes='tired', **low)))
    m['doze'] = hold((5, L(eyes='tired', **low)), (5, L(eyes='shut', **low)), (5, L(eyes='shut', head=(0, 2))), (12, L(eyes='shut', head=(0, 3))), (3, L(eyes='wide', head=(0, 0))), (4, L(eyes='half')), (5, L(eyes='tired', **low)))

    # From one pose to the next: a blink with the hands on their way
    way = {'thinking': lambda d: [chin(d)], 'working': lambda d: [typing(0, 0, d // 2)]}
    into = {
        'thinking': [L(arms=[chin(8)]), L(eyes='shut', arms=[chin(4)]), L(eyes='up', arms=[chin(1)])],
        'working': [L(eyes='half', arms=[typing(0, 0, 4)]), L(eyes='shut', arms=[typing(0, 0, 2)]), L(eyes='down', arms=[typing()])],
        'speaking': [L(eyes='half'), L(mouth='small')],
        'happy': [L(eyes='shut'), L(eyes='smile', mouth='smile')],
        'sad': [L(eyes='half'), L(eyes='shut', head=(0, 1))],
        'surprised': [L(eyes='shut'), L(eyes='wide')],
        'angry': [L(eyes='shut'), L(eyes='angry')],
        'relaxed': [L(eyes='half'), L(eyes='calm')],
        'sleep': hold((4, L(eyes='half')), (4, L(eyes='shut')), (4, L(eyes='half', head=(0, 1))), (4, L(eyes='shut', head=(0, 1), lean=1)), (4, L(eyes='shut', head=(1, 1), lean=2))),
    }
    for pose, steps in into.items():
        m[f'idle>{pose}'] = steps
        m[f'{pose}>idle'] = (steps[::-1] if pose != 'sleep' else hold((2, L(eyes='shut', head=(0, 1), lean=1)), (3, L(eyes='wide')), (2, L(eyes='shut'))))
    for a in ('thinking', 'working', 'speaking'):
        for b in ('thinking', 'working', 'speaking'):
            if a != b:
                m[f'{a}>{b}'] = into[a][::-1][1:] + into[b][:-1]
    return m


def main():
    out = Path(__file__).resolve().parent.parent / 'ascii' / 'girl.json'
    tones = list(TONES)
    if len(tones) > len(LETTERS):
        raise SystemExit(f'{len(tones)} tones, room for {len(LETTERS)}')
    letter = {tone: LETTERS[i] for i, tone in enumerate(tones)}
    solid = {tone: sum(int(color[i:i + 2], 16) for i in (0, 2, 4)) > 420 for tone, color in TONES.items()}
    sizes = {}
    for name, size in (('large', BIG), ('small', LITTLE)):
        lines, clips = {}, {}
        for move, looks in moves().items():
            clips[move] = []
            for look in looks:
                frame = []
                for row in Picture(size, **look).grid:
                    # A light tone is always drawn as a block by the players, a dark one never.
                    glyphs = ''.join(' ' if not c else c[0] if c[0] != '#' else '@' for c in row).rstrip()
                    colors = ''.join(' ' if not c else letter[c[1]] for c in row)[:len(glyphs)]
                    for cell in row:
                        assert not cell or (cell[0] == '#') <= solid[cell[1]], (move, cell)
                    frame.append(lines.setdefault(f'{glyphs}\t{colors}', len(lines)))
                clips[move].append(frame)
        sizes[name] = {'columns': size.columns, 'rows': size.rows, 'lines': list(lines), 'clips': clips}
    out.write_text(json.dumps({'fps': 8, 'palette': [TONES[t] for t in tones], 'sizes': sizes}, separators=(',', ':'), ensure_ascii=False), encoding='utf-8', newline='\n')
    print(out.stat().st_size // 1024, 'KB,', len(sizes['large']['clips']), 'clips')


main()
