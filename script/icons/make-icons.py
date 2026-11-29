#!/usr/bin/env python3
"""Draws the DM Board icon (a d20) and writes every format the packages use.

    python3 script/icons/make-icons.py          # needs Pillow and a Chromium for rasterising

The die is a real icosahedron seen straight on to one face, lit from the upper left,
so the facets and their shading are computed rather than drawn by hand. The digits
are stroked paths, so no font is involved. Outputs:

    script/icons/d20.svg             the die alone (Windows, Linux, favicon)
    script/macos/icon.svg            the die on the macOS rounded square
    script/macos/AppIcon.icns  script/windows/app.ico  script/linux/icon-*.png
    client/public/favicon.png
"""
import io, math, os, shutil, subprocess, sys, tempfile
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PHI = (1 + 5 ** 0.5) / 2


def norm(v):
    n = math.sqrt(sum(c * c for c in v))
    return tuple(c / n for c in v)


def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def icosahedron():
    v = []
    for a in (-1, 1):
        for b in (-PHI, PHI):
            v += [(0, a, b), (a, b, 0), (b, 0, a)]
    edge = 2.0
    faces = []
    for i in range(12):
        for j in range(i + 1, 12):
            for k in range(j + 1, 12):
                if all(abs(math.dist(v[p], v[q]) - edge) < 1e-6 for p, q in ((i, j), (j, k), (i, k))):
                    faces.append((i, j, k))
    return v, faces


def facing():
    """Vertices rotated so one face looks at the viewer (+z) with a corner pointing up."""
    v, faces = icosahedron()
    f = faces[0]
    c = norm(tuple(sum(v[i][d] for i in f) / 3 for d in range(3)))          # new z axis
    up = norm(sub(v[f[0]], tuple(dot(v[f[0]], c) * x for x in c)))          # new y axis
    right = cross(up, c)
    r = [(dot(p, right), dot(p, up), dot(p, c)) for p in v]
    out = []
    for f in faces:
        a, b, d = (r[i] for i in f)
        n = norm(cross(sub(b, a), sub(d, a)))
        mid = tuple(sum(p[i] for p in (a, b, d)) / 3 for i in range(3))
        if dot(n, mid) < 0: n = tuple(-x for x in n)
        if n[2] > 1e-6: out.append(((a, b, d), n))
    out.sort(key=lambda t: t[1][2])                                         # front face last
    return out


LIGHT = norm((-0.50, 0.62, 0.60))
RAMP = [(0.00, (0x5c, 0x1f, 0x06)), (0.35, (0xa8, 0x45, 0x0c)), (0.62, (0xe8, 0x76, 0x1c)),
        (0.84, (0xf9, 0xa2, 0x3b)), (1.00, (0xff, 0xcf, 0x7d))]


def shade(t):
    t = max(0.0, min(1.0, t))
    for (t0, c0), (t1, c1) in zip(RAMP, RAMP[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            return "#%02x%02x%02x" % tuple(round(a + (b - a) * k) for a, b in zip(c0, c1))
    return "#%02x%02x%02x" % RAMP[-1][1]


def die(cx, cy, radius):
    """SVG for the die, centred on (cx, cy); radius is centre to an outer corner."""
    faces = facing()
    reach = max(math.hypot(p[0], p[1]) for tri, _ in faces for p in tri)
    s = radius / reach
    pt = lambda p: (cx + p[0] * s, cy - p[1] * s)
    out = []
    hull = sorted({(round(p[0], 6), round(p[1], 6)) for tri, _ in faces for p in tri if abs(math.hypot(p[0], p[1]) - reach) < 1e-6},
                  key=lambda p: math.atan2(p[1], p[0]))
    outline = " ".join("%.1f,%.1f" % pt(p) for p in hull)
    out.append(f'<polygon points="{outline}" fill="#3a1203" stroke="#3a1203" stroke-width="{radius * 0.05:.1f}" stroke-linejoin="round"/>')
    for tri, n in faces:
        lit = 0.16 + 0.84 * max(0.0, dot(n, LIGHT)) ** 0.9
        pts = " ".join("%.1f,%.1f" % pt(p) for p in tri)
        out.append(f'<polygon points="{pts}" fill="{shade(lit)}" stroke="#ffe3b5" stroke-opacity=".5" stroke-width="{radius * 0.011:.1f}" stroke-linejoin="round"/>')
    # "20" on the face that looks at the viewer
    front = faces[-1][0]
    fx = sum(pt(p)[0] for p in front) / 3
    fy = sum(pt(p)[1] for p in front) / 3
    side = math.dist(pt(front[0]), pt(front[1]))
    h = side * 0.36                       # digit height
    w = h * 0.62                          # digit width
    gap = h * 0.17
    sw = h * 0.19
    x2 = fx - gap / 2 - w                 # left edge of the 2
    x0 = fx + gap / 2                     # left edge of the 0
    top = fy - h * 0.40
    two = (f"M{x2 + 0.05 * w:.1f},{top + 0.27 * h:.1f} "
           f"C{x2 + 0.05 * w:.1f},{top - 0.06 * h:.1f} {x2 + 0.95 * w:.1f},{top - 0.06 * h:.1f} {x2 + 0.95 * w:.1f},{top + 0.28 * h:.1f} "
           f"C{x2 + 0.95 * w:.1f},{top + 0.52 * h:.1f} {x2 + 0.10 * w:.1f},{top + 0.74 * h:.1f} {x2 + 0.04 * w:.1f},{top + h:.1f} "
           f"L{x2 + 0.98 * w:.1f},{top + h:.1f}")
    zero = f'<ellipse cx="{x0 + w / 2:.1f}" cy="{top + h / 2:.1f}" rx="{w / 2 - sw * 0.05:.1f}" ry="{h / 2:.1f}"/>'
    for colour, width, dy in (("#5c1f06", sw * 1.55, sw * 0.10), ("#fff6e6", sw, 0)):
        opacity = ' stroke-opacity=".55"' if dy else ""
        out.append(f'<g fill="none" stroke="{colour}"{opacity} stroke-width="{width:.1f}" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 {dy:.1f})">'
                   f'<path d="{two}"/>{zero}</g>')
    return "\n  ".join(out)


SHADOW = ('<filter id="s" x="-20%" y="-20%" width="140%" height="150%">'
          '<feDropShadow dx="0" dy="{dy}" stdDeviation="{blur}" flood-color="#000" flood-opacity="{op}"/></filter>')


def svg_plain():
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <!-- DM Board icon: a d20. Generated by script/icons/make-icons.py -->
  <defs>{SHADOW.format(dy=14, blur=14, op=".38")}</defs>
  <g filter="url(#s)">
  {die(512, 500, 470)}
  </g>
</svg>
'''


def svg_macos():
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <!-- DM Board icon for macOS: a d20 on the system's rounded square. Generated by script/icons/make-icons.py -->
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#33281f"/><stop offset="1" stop-color="#120e0b"/></linearGradient>
    <radialGradient id="glow" cx="50%" cy="46%" r="50%"><stop offset="0" stop-color="#f28a2e" stop-opacity=".30"/><stop offset="1" stop-color="#f28a2e" stop-opacity="0"/></radialGradient>
    <filter id="tile" x="-10%" y="-10%" width="120%" height="124%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity=".35"/></filter>
    {SHADOW.format(dy=16, blur=16, op=".5")}
  </defs>
  <!-- macOS icon grid: 824px rounded square centred on a 1024px canvas -->
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)" filter="url(#tile)"/>
  <rect x="101.5" y="101.5" width="821" height="821" rx="183.5" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="3"/>
  <circle cx="512" cy="500" r="400" fill="url(#glow)"/>
  <g filter="url(#s)">
  {die(512, 506, 318)}
  </g>
</svg>
'''


def chromium():
    for c in (os.environ.get("CHROMIUM"), *sorted(__import__("glob").glob(os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome"))),
              shutil.which("chromium"), shutil.which("chromium-browser"), shutil.which("google-chrome"),
              "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"):
        if c and os.path.exists(c): return c
    sys.exit("No Chromium or Google Chrome found to rasterise the SVG (set CHROMIUM=/path/to/chrome).")


def render(svg_path, size=1024):
    with tempfile.TemporaryDirectory() as t:
        png = os.path.join(t, "o.png")
        page = os.path.join(t, "p.html")
        with open(page, "w") as f:
            f.write(f'<html><body style="margin:0;background:transparent"><img src="file://{svg_path}" width="{size}" height="{size}" style="display:block"></body></html>')
        subprocess.run([chromium(), "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
                        f"--window-size={size},{size}", f"--screenshot={png}", "file://" + page], check=True, capture_output=True)
        return Image.open(io.BytesIO(open(png, "rb").read())).convert("RGBA")


def main():
    plain_svg = os.path.join(HERE, "d20.svg")
    mac_svg = os.path.join(ROOT, "script/macos/icon.svg")
    open(plain_svg, "w").write(svg_plain())
    open(mac_svg, "w").write(svg_macos())
    plain, mac = render(plain_svg), render(mac_svg)
    small = lambda im, n: im.resize((n, n), Image.LANCZOS)
    mac.save(os.path.join(ROOT, "script/macos/AppIcon.icns"), format="ICNS",
             append_images=[small(mac, n) for n in (512, 256, 128, 64, 32, 16)])
    plain.save(os.path.join(ROOT, "script/windows/app.ico"), format="ICO",
               sizes=[(n, n) for n in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
    for n in (64, 128, 256, 512):
        small(plain, n).save(os.path.join(ROOT, f"script/linux/icon-{n}.png"), optimize=True)
    small(plain, 64).save(os.path.join(ROOT, "client/public/favicon.png"), optimize=True)
    print("icons written")


if __name__ == "__main__":
    main()
