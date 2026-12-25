"""Gacha pool banners for the Prosperity Card Binder: fanned cards whose finish rises with rarity."""
import math, random, colorsys
import cairocffi as cairo

W, H = 800, 340
OUT = "/home/claude/banners/out"

TIERS = {
    "common":    {"col": (0.60, 0.62, 0.65), "finish": 0},
    "uncommon":  {"col": (0.30, 0.69, 0.31), "finish": 0},
    "rare":      {"col": (0.13, 0.59, 0.95), "finish": 1},
    "epic":      {"col": (0.61, 0.15, 0.69), "finish": 2},
    "heroic":    {"col": (1.00, 0.60, 0.00), "finish": 3},
    "mythic":    {"col": (0.91, 0.12, 0.39), "finish": 4},
    "relic":     {"col": (0.00, 0.74, 0.83), "finish": 5},
    "legendary": {"col": (1.00, 0.76, 0.03), "finish": 6},
    "celestial": {"col": (0.94, 0.38, 0.57), "finish": 7},
}


def mix(a, b, t):
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(3))


def rounded(ctx, x, y, w, h, r):
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def rainbow(ctx, x0, y0, x1, y1, alpha, shift=0.0, stops=12):
    g = cairo.LinearGradient(x0, y0, x1, y1)
    for i in range(stops + 1):
        r, gg, b = colorsys.hsv_to_rgb((i / stops + shift) % 1, 0.55, 1.0)
        g.add_color_stop_rgba(i / stops, r, gg, b, alpha)
    return g


def background(ctx, col, finish, rng):
    g = cairo.RadialGradient(W / 2, H * 0.55, 20, W / 2, H * 0.55, W * 0.75)
    g.add_color_stop_rgb(0, *mix(col, (0.05, 0.05, 0.07), 0.55))
    g.add_color_stop_rgb(1, 0.03, 0.03, 0.05)
    ctx.set_source(g)
    ctx.paint()
    if finish >= 6:  # rays
        ctx.save()
        ctx.translate(W / 2, H * 0.55)
        for i in range(24):
            ctx.rotate(math.tau / 24)
            ctx.move_to(0, 0)
            ctx.line_to(W, -18)
            ctx.line_to(W, 18)
            ctx.close_path()
            ctx.set_source_rgba(*col, 0.05 if i % 2 else 0.09)
            ctx.fill()
        ctx.restore()
    if finish >= 7:  # starfield
        for _ in range(140):
            x, y, r = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(0.4, 1.8)
            ctx.arc(x, y, r, 0, math.tau)
            ctx.set_source_rgba(1, 1, 1, rng.uniform(0.3, 0.9))
            ctx.fill()


def card(ctx, cx, cy, angle, col, finish, rng, scale=1.0, front=False):
    w, h = 150 * scale, 210 * scale
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)
    x, y = -w / 2, -h / 2
    # shadow
    rounded(ctx, x + 6, y + 10, w, h, 12)
    ctx.set_source_rgba(0, 0, 0, 0.55)
    ctx.fill()
    # metal frame
    rounded(ctx, x, y, w, h, 12)
    g = cairo.LinearGradient(x, y, x + w, y + h)
    g.add_color_stop_rgb(0, *mix(col, (1, 1, 1), 0.45))
    g.add_color_stop_rgb(0.5, *mix(col, (0, 0, 0), 0.25))
    g.add_color_stop_rgb(1, *mix(col, (1, 1, 1), 0.3))
    ctx.set_source(g)
    ctx.fill_preserve()
    if finish >= 2:  # holo frame
        ctx.set_source(rainbow(ctx, x, y, x + w, y + h, 0.45 if finish < 4 else 0.6, shift=rng.random()))
        ctx.fill_preserve()
    ctx.new_path()
    # art panel
    m = 9 * scale
    rounded(ctx, x + m, y + m, w - 2 * m, h - 2 * m, 7)
    g = cairo.LinearGradient(0, y, 0, y + h)
    g.add_color_stop_rgb(0, *mix(col, (0.02, 0.02, 0.04), 0.65))
    g.add_color_stop_rgb(1, 0.02, 0.02, 0.04)
    ctx.set_source(g)
    ctx.fill_preserve()
    ctx.save()
    ctx.clip()
    # emblem: a glowing star-burst motif
    ex, ey = 0, -h * 0.08
    glow = cairo.RadialGradient(ex, ey, 2, ex, ey, 55 * scale)
    glow.add_color_stop_rgba(0, *mix(col, (1, 1, 1), 0.6), 0.9)
    glow.add_color_stop_rgba(1, *col, 0)
    ctx.set_source(glow)
    ctx.paint()
    ctx.move_to(ex, ey - 30 * scale)
    for i in range(1, 8):
        a = -math.pi / 2 + i * math.tau / 8
        r = 30 * scale if i % 2 == 0 else 11 * scale
        ctx.line_to(ex + r * math.cos(a), ey + r * math.sin(a))
    ctx.close_path()
    ctx.set_source_rgba(*mix(col, (1, 1, 1), 0.7), 0.95)
    ctx.fill()
    # glass text strips
    for sy, sh in ((y + m + 4, 16 * scale), (y + h - m - 44 * scale, 36 * scale)):
        rounded(ctx, x + m + 4, sy, w - 2 * m - 8, sh, 4)
        ctx.set_source_rgba(0, 0, 0, 0.55)
        ctx.fill()
    for i in range(2):  # suggested text lines
        ctx.rectangle(x + m + 14, y + h - m - 36 * scale + i * 12 * scale, (w - 2 * m - 28) * (0.9 - i * 0.3), 4 * scale)
        ctx.set_source_rgba(1, 1, 1, 0.55)
        ctx.fill()
    ctx.rectangle(x + m + 14, y + m + 10, (w - 2 * m - 28) * 0.6, 4 * scale)
    ctx.set_source_rgba(1, 1, 1, 0.8)
    ctx.fill()
    # finishes on the face
    if finish >= 1:  # gloss sweep
        g = cairo.LinearGradient(x, y, x + w, y + h)
        g.add_color_stop_rgba(0.25, 1, 1, 1, 0)
        g.add_color_stop_rgba(0.42, 1, 1, 1, 0.28 if finish < 3 else 0.2)
        g.add_color_stop_rgba(0.55, 1, 1, 1, 0)
        ctx.set_source(g)
        ctx.paint()
    if finish >= 3:  # holo shimmer over the art
        ctx.set_source(rainbow(ctx, x, y + h, x + w, y, 0.18 + 0.05 * (finish - 3), shift=rng.random()))
        ctx.paint()
    if finish >= 5:  # cracked-ice texture
        for _ in range(26):
            px, py = rng.uniform(x, x + w), rng.uniform(y, y + h)
            ctx.move_to(px, py)
            for _ in range(3):
                px += rng.uniform(-22, 22)
                py += rng.uniform(-22, 22)
                ctx.line_to(px, py)
            ctx.set_source_rgba(1, 1, 1, 0.18)
            ctx.set_line_width(0.8)
            ctx.stroke()
    ctx.restore()
    # rarity gem
    gx, gy = x + w - 18 * scale, y + h - 18 * scale
    ctx.move_to(gx, gy - 8 * scale)
    ctx.line_to(gx + 7 * scale, gy)
    ctx.line_to(gx, gy + 8 * scale)
    ctx.line_to(gx - 7 * scale, gy)
    ctx.close_path()
    ctx.set_source_rgb(*mix(col, (1, 1, 1), 0.35))
    ctx.fill_preserve()
    ctx.set_source_rgba(1, 1, 1, 0.8)
    ctx.set_line_width(1)
    ctx.stroke()
    ctx.restore()


def sparkles(ctx, rng, n, col):
    for _ in range(n):
        x, y, s = rng.uniform(40, W - 40), rng.uniform(20, H - 20), rng.uniform(3, 9)
        ctx.move_to(x, y - s)
        ctx.line_to(x + s * 0.25, y - s * 0.25)
        ctx.line_to(x + s, y)
        ctx.line_to(x + s * 0.25, y + s * 0.25)
        ctx.line_to(x, y + s)
        ctx.line_to(x - s * 0.25, y + s * 0.25)
        ctx.line_to(x - s, y)
        ctx.line_to(x - s * 0.25, y - s * 0.25)
        ctx.close_path()
        ctx.set_source_rgba(*mix(col, (1, 1, 1), 0.7), rng.uniform(0.5, 0.95))
        ctx.fill()


def tier_banner(name, spec):
    rng = random.Random(name)
    surf = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
    ctx = cairo.Context(surf)
    col, finish = spec["col"], spec["finish"]
    background(ctx, col, finish, rng)
    card(ctx, W / 2 - 140, H * 0.58, -0.32, col, finish, rng, 0.92)
    card(ctx, W / 2 + 140, H * 0.58, 0.32, col, finish, rng, 0.92)
    card(ctx, W / 2, H * 0.5, 0.0, col, finish, rng, 1.08, front=True)
    if finish >= 4:
        sparkles(ctx, rng, 10 + 4 * (finish - 4), col)
    surf.write_to_png(f"{OUT}/{name}.png")


def arcana_banner():
    rng = random.Random("arcana")
    surf = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
    ctx = cairo.Context(surf)
    gold = (0.83, 0.69, 0.22)
    background(ctx, gold, 6, rng)
    cx, cy = W / 2, H * 0.6
    # open book
    for side in (-1, 1):
        ctx.move_to(cx, cy - 70)
        ctx.curve_to(cx + side * 60, cy - 95, cx + side * 150, cy - 90, cx + side * 190, cy - 70)
        ctx.line_to(cx + side * 190, cy + 70)
        ctx.curve_to(cx + side * 150, cy + 50, cx + side * 60, cy + 55, cx, cy + 80)
        ctx.close_path()
        g = cairo.LinearGradient(cx, cy, cx + side * 190, cy)
        g.add_color_stop_rgb(0, 0.93, 0.87, 0.72)
        g.add_color_stop_rgb(1, 0.78, 0.68, 0.48)
        ctx.set_source(g)
        ctx.fill_preserve()
        ctx.set_source_rgb(0.45, 0.33, 0.12)
        ctx.set_line_width(3)
        ctx.stroke()
        for i in range(5):  # text lines on the page
            yy = cy - 50 + i * 22
            ctx.move_to(cx + side * 30, yy)
            ctx.line_to(cx + side * (150 - i * 8), yy - 6)
            ctx.set_source_rgba(0.35, 0.25, 0.1, 0.35)
            ctx.set_line_width(2)
            ctx.stroke()
    # a page rising out of the book with a glowing slot outline
    ctx.save()
    ctx.translate(cx + 20, cy - 95)
    ctx.rotate(0.12)
    rounded(ctx, -55, -95, 110, 150, 8)
    ctx.set_source(rainbow(ctx, -55, -95, 55, 55, 0.85, 0.1))
    ctx.fill_preserve()
    ctx.set_source_rgba(1, 1, 1, 0.9)
    ctx.set_line_width(2.5)
    ctx.stroke()
    rounded(ctx, -38, -70, 76, 100, 6)
    ctx.set_dash([7, 5])
    ctx.set_source_rgba(1, 1, 1, 0.95)
    ctx.set_line_width(2)
    ctx.stroke()
    ctx.set_dash([])
    ctx.restore()
    sparkles(ctx, rng, 18, gold)
    surf.write_to_png(f"{OUT}/arcana-pages.png")


if __name__ == "__main__":
    import os
    os.makedirs(OUT, exist_ok=True)
    for name, spec in TIERS.items():
        tier_banner(name, spec)
    arcana_banner()
    print("done")
