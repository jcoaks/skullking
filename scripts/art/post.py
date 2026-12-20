"""Turns the raw Gemini images into web assets under apps/web/public/art.

Usage: python3 scripts/art/post.py [FILE ...]   (no args: every raw image that exists)
Needs Pillow (pip install pillow), e.g. in a virtualenv outside the repo.
Magenta (#FF00FF) backgrounds are keyed out with a soft edge and the pink fringe is removed.
"""

import os
import sys

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(REPO, 'assets-src/art/raw')
OUT = os.path.join(REPO, 'apps/web/public/art')

# Final pixel size per category (about 2× the largest place it is drawn).
SIZES = {
    'cartas': (540, 765),
    'cartas-pintadas': (540, 765),
    'propuestas/b-fondo': (1376, 768),
    'propuestas/b-portada': (1376, 768),  # the card's own 6:8.5 ratio, sharp on 2× screens
    'reverso': (320, 480),
    'palos': (192, 192),
    'avatares': (128, 128),
    'mesa/tapete': (512, 512),
    'mesa/pergamino': (512, 512),
    'mesa/rosa': (840, 840),
    'inicio/portada': (1100, 1100),
    'inicio/logo': (128, 128),
    'estados/trofeo': (320, 320),
}
# One arm of `efectos/tentaculo`.
ARM_CELL = (148, 800)
KEYED = ('palos/', 'mesa/rosa', 'inicio/logo', 'estados/')


def size_for(file: str):
    for prefix, size in SIZES.items():
        if file.startswith(prefix):
            return size
    raise KeyError(file)


def key_magenta(img: Image.Image) -> Image.Image:
    img = img.convert('RGBA')
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            # How magenta the pixel is: red and blue high, green low.
            m = min(r, b) - g
            if m > 110:
                px[x, y] = (0, 0, 0, 0)
            elif m > 40:
                a = int(255 * (110 - m) / 70)
                # Despill: pull red/blue down towards green so edges are not pink.
                r2 = min(r, g + 60)
                b2 = min(b, g + 30)
                px[x, y] = (r2, g, b2, a)
    return img


def cut_to_outline(img: Image.Image) -> Image.Image:
    """Cuts everything outside the dark outline (background and white sticker border) to transparent."""
    img = img.convert('RGB')
    # Dark ink stops the fill, so light shapes inside the outline stay.
    mask = img.convert('L').point(lambda v: 0 if v < 70 else 255)
    ImageDraw.floodfill(mask, (0, 0), 128)
    alpha = mask.point(lambda v: 0 if v == 128 else 255).filter(ImageFilter.MinFilter(5))
    img.putalpha(alpha)
    return img


def key_green(img: Image.Image) -> Image.Image:
    """Like `key_magenta`, for art with purple in it, painted on green (#00FF00)."""
    img = img.convert('RGBA')
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            m = g - max(r, b)
            if m > 110:
                px[x, y] = (0, 0, 0, 0)
            elif m > 12:
                # Despill: no greener than its other colours.
                a = 255 if m <= 40 else int(255 * (110 - m) / 70)
                px[x, y] = (r, max(r, b), b, a)
    return img


def arm_strips(img: Image.Image) -> Image.Image:
    """The Kraken's arm as a straight strip, tip up (components/Sink.tsx bends it).

    The sheet has three nearly equal ones; the game uses the first for all its arms.
    """
    img = key_green(img)
    w, h = img.size
    solid = img.getchannel('A').point(lambda v: 255 if v > 128 else 0)
    # Runs of columns with paint: one per arm.
    used = [solid.crop((x, 0, x + 1, h)).getbbox() is not None for x in range(w)]
    runs, start = [], None
    for x, on in enumerate(used + [False]):
        if on and start is None:
            start = x
        elif not on and start is not None:
            if x - start > 30:
                runs.append((start, x))
            start = None
    runs = runs[:1]
    cell_w, cell_h = ARM_CELL
    out = Image.new('RGBA', (cell_w * len(runs), cell_h), (0, 0, 0, 0))
    for n, (x0, x1) in enumerate(runs):
        arm, mask = img.crop((x0, 0, x1, h)), solid.crop((x0, 0, x1, h))
        _, top, _, bottom = mask.getbbox()
        rows = [mask.crop((0, y, x1 - x0, y + 1)).getbbox() for y in range(top, bottom)]
        mids, last = [], (x1 - x0) / 2
        for box in rows:
            last = (box[0] + box[2]) / 2 if box else last
            mids.append(last)
        # Every row slides so that the smoothed middle line becomes straight.
        straight = Image.new('RGBA', (x1 - x0 + 200, bottom - top), (0, 0, 0, 0))
        for i in range(len(mids)):
            near = mids[max(0, i - 25) : i + 26]
            shift = round(straight.width / 2 - sum(near) / len(near))
            straight.paste(arm.crop((0, top + i, x1 - x0, top + i + 1)), (shift, i))
        k = cell_h / straight.height
        straight = straight.resize((round(straight.width * k), cell_h), Image.LANCZOS)
        cut = (straight.width - cell_w) // 2
        out.paste(straight.crop((cut, 0, cut + cell_w, cell_h)), (n * cell_w, 0))
    # A touch more purple: it lies on blue-green water.
    r, g, b, a = out.split()
    r, g, b = (c.point(lambda v, k=k: min(255, round(v * k))) for c, k in ((r, 1.12), (g, 0.9), (b, 1.1)))
    return Image.merge('RGBA', (r, g, b, a))


def paper_to_alpha(img: Image.Image) -> Image.Image:
    """The paper becomes transparent and the ink stays, so the art sits on any parchment (a baked multiply)."""
    img = img.convert('RGB')
    px = img.load()
    w, h = img.size
    # Paper tone: the brightest corner area of the art.
    paper = max(sum(px[x, y]) / 3 for x, y in ((5, 5), (w - 6, 5), (5, h - 6), (w - 6, h - 6)))
    out = Image.new('RGBA', img.size)
    po = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            lum = (r + g + b) / 3
            a = max(0.0, min(1.0, (paper - lum) / (paper * 0.55)))
            if a <= 0:
                po[x, y] = (0, 0, 0, 0)
                continue
            # Un-premultiply against the paper so colours keep their strength.
            def ch(c):
                return int(max(0, min(255, (c - paper * (1 - a)) / a)))
            po[x, y] = (ch(r), ch(g), ch(b), int(a * 255))
    return out


def fit(img: Image.Image, size) -> Image.Image:
    """Centre-crop to the target ratio, then resize."""
    tw, th = size
    w, h = img.size
    target = tw / th
    if w / h > target:
        nw = int(h * target)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    elif w / h < target:
        nh = int(w / target)
        img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    return img.resize(size, Image.LANCZOS)


def process(file: str) -> None:
    base = os.path.splitext(file)[0]
    src = next((os.path.join(RAW, base + e) for e in ('.png', '.jpg', '.webp') if os.path.exists(os.path.join(RAW, base + e))), None)
    if not src:
        print('missing raw', file)
        return
    img = Image.open(src)
    if file.startswith('efectos/tentaculo'):
        out = os.path.join(OUT, file)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        arm_strips(img).save(out, 'WEBP', quality=86, method=6)
        print(f'{file}: {os.path.getsize(out) // 1024} KB')
        return
    keyed = file.startswith(KEYED)
    if keyed:
        img = cut_to_outline(img) if file.startswith('inicio/logo') else key_magenta(img)
        bbox = img.getbbox()
        if bbox:
            # Trim empty space, keep it square with a small margin.
            x0, y0, x1, y1 = bbox
            side = int(max(x1 - x0, y1 - y0) * 1.06)
            cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
            canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
            canvas.paste(img.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)), (0, 0))
            img = canvas
    if file.startswith('avatares/'):
        # The portrait sits in a round medallion with ornaments in the corners: keep the medallion.
        w, h = img.size
        k = 0.76
        img = img.crop((int(w * (1 - k) / 2), int(h * (1 - k) / 2), int(w * (1 + k) / 2), int(h * (1 + k) / 2)))
    if file.startswith('inicio/portada'):
        # The art has wide empty paper around the ship: make the paper transparent, then crop to the
        # inked area (ignoring loose specks) so the ship fills the space it is given on the page.
        img = paper_to_alpha(img)
        keyed = True
        ink = img.getchannel('A').point(lambda a: 255 if a > 60 else 0).filter(ImageFilter.MinFilter(9))
        bbox = ink.getbbox()
        if bbox:
            x0, y0, x1, y1 = bbox
            m = int(max(x1 - x0, y1 - y0) * 0.03)
            img = img.crop((max(0, x0 - m), max(0, y0 - m), min(img.width, x1 + m), min(img.height, y1 + m)))
        img.thumbnail(size_for(file), Image.LANCZOS)
    else:
        if file.startswith('cartas-pintadas/'):
            # Painted art is full bleed: trim a hair off the edges, where the model sometimes fades
            # to paper, and keep the subject; no frame line to remove.
            w, h = img.size
            img = img.crop((int(w * 0.02), int(h * 0.015), int(w * 0.98), int(h * 0.97)))
        if file.startswith('cartas/'):
            # Gemini draws each card with a paper margin and a printed frame line (about 10% on the
            # sides, 7% top, 6% bottom). Cut just past it so no stray edge shows inside the card.
            w, h = img.size
            img = img.crop((int(w * 0.12), int(h * 0.085), int(w * 0.88), int(h * 0.925)))
        img = fit(img, size_for(file))
        if file.startswith('cartas/'):
            # Fine engraving turns to mush when the browser shrinks it to a card: a touch more
            # contrast and some sharpening keep the lines crisp.
            img = ImageEnhance.Contrast(img.convert('RGB')).enhance(1.08)
            img = img.filter(ImageFilter.UnsharpMask(radius=1.4, percent=70, threshold=2))
    # Painted cards replace the engraved ones under cartas/; the chart art goes to mesa/ and inicio/.
    out = os.path.join(OUT, file.replace('cartas-pintadas/', 'cartas/')
                       .replace('propuestas/b-fondo', 'mesa/carta-fondo')
                       .replace('propuestas/b-portada', 'inicio/portada-carta'))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if out.endswith('.png'):
        if file.startswith(('mesa/rosa', 'estados/')):
            # Big flat-colour art: a 128-colour palette keeps it sharp at a fraction of the size.
            img = img.quantize(colors=128, method=Image.Quantize.FASTOCTREE)
        img.save(out, optimize=True)
    else:
        quality = 92 if file.startswith(('cartas/', 'cartas-pintadas/')) else 84
        img.convert('RGBA' if keyed else 'RGB').save(out, 'WEBP', quality=quality, method=6)
    print(f'{file}: {os.path.getsize(out) // 1024} KB')


def main() -> None:
    files = sys.argv[1:]
    if not files:
        for root, _, names in os.walk(RAW):
            for n in names:
                if n.startswith('.'):
                    continue
                rel = os.path.relpath(os.path.join(root, n), RAW)
                stem = os.path.splitext(rel)[0]
                ext = '.png' if stem.startswith(KEYED) else '.webp'
                files.append(stem + ext)
    for f in sorted(files):
        process(f)


if __name__ == '__main__':
    main()
