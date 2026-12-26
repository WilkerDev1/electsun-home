"""Dibujos del WeCo XTS, hechos por nosotros: contornos del logotipo (la marca es de WeCo Srl), letras de la tapa y rótulos.
python3 xts_dibujos.py escribe los PNG en graficos/."""
import math
import os

# Contornos en un lienzo de 1341 x 186, origen arriba a la izquierda. En el equipo el logo va más alto que en el papel: 122 x 24,5 mm.
_L = [
    [(55, 57), (124, 82), (124, 180), (131, 197), (145, 205), (322, 205), (322, 82), (392, 57), (392, 243), (100, 243), (74, 231), (58, 209), (55, 196)],
    [(184, 112), (264, 112), (264, 187), (184, 187)],
    [(727, 57), (697, 97), (522, 97), (503, 103), (494, 122), (494, 205), (697, 205), (727, 243), (432, 243), (432, 112), (440, 86), (458, 66), (484, 57)],
    [(520, 132), (652, 132), (652, 172), (520, 172)],
    [(1063, 57), (1033, 97), (859, 97), (840, 103), (831, 122), (831, 205), (1033, 205), (1063, 243), (769, 243), (769, 112), (777, 86), (795, 66), (821, 57)],
    [(1094, 160), (1094, 108), (1102, 82), (1118, 65), (1144, 57), (1396, 57), (1396, 160), (1340, 160), (1340, 97), (1184, 97), (1163, 103), (1154, 122), (1154, 160)],
    [(1094, 160), (1154, 160), (1154, 205), (1340, 205), (1340, 160), (1396, 160), (1396, 243), (1094, 243)],
]
LOGO = [[((x - 725.5) / 1341, (150 - y) / 186) for x, y in p] for p in _L]            # en fracción de su ancho y su alto, centrado


def redondea(p, r, n=5):
    """Ruta con los codos en arco."""
    o = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = [(q[0] - b[0], q[1] - b[1]) for q in (a, c)]
        lu, lv = math.hypot(*u) or 1, math.hypot(*v) or 1
        k = min(r, lu * .5, lv * .5)
        A, C = (b[0] + u[0] / lu * k, b[1] + u[1] / lu * k), (b[0] + v[0] / lv * k, b[1] + v[1] / lv * k)
        o += [((1-t)**2 * A[0] + 2*t*(1-t) * b[0] + t*t * C[0], (1-t)**2 * A[1] + 2*t*(1-t) * b[1] + t*t * C[1]) for t in [i / n for i in range(n + 1)]]
    o += [p[-1]]
    return [q for i, q in enumerate(o) if i == 0 or math.dist(q, o[i - 1]) > 1e-6]


def grueso(p, g):
    """Trazo de ancho g alrededor de una ruta abierta: tiras de cuatro lados."""
    N = []
    for i in range(len(p)):
        a, c = p[max(0, i - 1)], p[min(len(p) - 1, i + 1)]
        b = p[i]
        d1, d2 = (b[0] - a[0], b[1] - a[1]), (c[0] - b[0], c[1] - b[1])
        if i == 0: d1 = d2
        if i == len(p) - 1: d2 = d1
        l1, l2 = math.hypot(*d1) or 1, math.hypot(*d2) or 1
        n1, n2 = (-d1[1] / l1, d1[0] / l1), (-d2[1] / l2, d2[0] / l2)
        m = (n1[0] + n2[0], n1[1] + n2[1])
        q = max(.35, (m[0] * n1[0] + m[1] * n1[1]))
        N.append((m[0] / q * g / 2, m[1] / q * g / 2))
    return [(x + dx, y + dy) for (x, y), (dx, dy) in zip(p, N)] + [(x - dx, y - dy) for (x, y), (dx, dy) in list(zip(p, N))[::-1]]


def letra(c, w, h, g):
    """Trazos de una letra, con su esquina inferior izquierda en el origen."""
    a, b, i, d, m, r = h - g/2, g/2, g/2, w - g/2, h/2, h * .30
    R = {
        "X": [redondea([(0, a), (w*.26, a), (w*.74, b), (w, b)], g*.9), redondea([(0, b), (w*.26, b), (w*.74, a), (w, a)], g*.9)],
        "T": [[(0, a), (w, a)], [(w/2, a - g/2), (w/2, 0)]],
        "S": [redondea([(w*.95, a), (i, a), (i, m), (d, m), (d, b), (w*.05, b)], r)],
        "E": [redondea([(w, a), (i, a), (i, b), (w, b)], h*.22), [(g, m), (w*.92, m)]],
        "R": [[(i, 0), (i, h)], redondea([(g, a), (d, a), (d, h*.42), (g, h*.42)], r), [(w*.66, h*.42 - g/2), (w*.90, 0)]],
        "I": [[(w/2, 0), (w/2, h)]],
    }
    return [grueso(t, g) for t in R[c]]


def palabra(s, ancho, alto, g, hueco, estrecha=None):
    """Polígonos de una palabra centrada en el origen, ajustada a `ancho`."""
    f = {**{c: 1.0 for c in s}, "I": .0}
    libres = sum(f[c] for c in s)
    w = (ancho - hueco * (len(s) - 1) - g * s.count("I")) / libres
    x, o = -ancho / 2, []
    for c in s:
        lw = g if c == "I" else w
        o += [[(x + px, py - alto / 2) for px, py in p] for p in letra(c, lw, alto, g)]
        x += lw + hueco
    return o


def main():
    import subprocess
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "graficos")
    F = subprocess.run(["fc-match", "-f", "%{file}", "Liberation Sans"], capture_output=True, text=True).stdout
    # Halo: el logo muy desenfocado, sobre un recuadro tres veces mayor.
    W, H = 1200, 480                                                       # 240 x 96 mm
    im = Image.new("L", (W, H))
    d = ImageDraw.Draw(im)
    for p in LOGO:
        d.polygon([(W/2 + x * 122.4 * 5, H/2 - y * 24.5 * 5) for x, y in p], fill=255)
    a, b, c = (im.filter(ImageFilter.GaussianBlur(r)) for r in (16, 34, 70))
    im = Image.merge("RGB", [Image.eval(Image.blend(Image.blend(a, b, .55), c, .45), lambda v: min(255, int(v * 1.0)))] * 3)
    im.save(D + "/xts-halo.png", optimize=True)

    def rotulo(n, lineas, alto=60, color=(214, 217, 220, 255), marco=None):
        """Texto claro sobre transparente; las líneas van centradas."""
        fs = [ImageFont.truetype(F, round(alto * k)) for _, k in lineas]
        ws = [f.getlength(t) for f, (t, _) in zip(fs, lineas)]
        w, h = int(max(ws)) + 8, int(sum(alto * k * 1.12 for _, k in lineas)) + 6
        i = Image.new("RGBA", (w, h), color[:3] + (0,))
        q, y = ImageDraw.Draw(i), 0
        for f, tw, (t, k) in zip(fs, ws, lineas):
            q.text(((w - tw) / 2, y), t, font=f, fill=color)
            y += alto * k * 1.12
        i.save(f"{D}/xts-{n}.png", optimize=True)
    for n in ("BAT", "PV", "COM1", "COM2", "GEN", "GRID", "BACKUP", "BATTERY", "RS485", "PARAL", "RSD", "AFCI"):
        rotulo(n.lower(), [(n, 1)])
    rotulo("pv-switch", [("PV", 1), ("Switch", 1)])
    rotulo("on-off", [("ON/OFF", 1), ("(Press 5s)", .8)])
    rotulo("off", [("OFF", 1)]), rotulo("on", [("ON", 1)])
    # Tira de los bornes de alterna: cada fase bajo su tornillo y el circuito debajo.
    i = Image.new("RGBA", (1400, 150), (222, 224, 226, 0)); q = ImageDraw.Draw(i); c = (222, 224, 226, 255)
    f, g = ImageFont.truetype(F, 58), ImageFont.truetype(F, 78)
    for k, t in enumerate(("L2", "L1", "L2", "N", "L1", "L2", "L1")):
        q.text((100 + 200 * k - f.getlength(t) / 2, 0), t, font=f, fill=c)
    for x, t in ((200, "GEN"), (700, "GRID"), (1200, "BACKUP")):
        q.text((x - g.getlength(t) / 2, 62), t, font=g, fill=c)
    for x in (400, 1000):
        q.line((x, 8, x, 142), fill=c, width=5)
    i.save(D + "/xts-circuitos.png", optimize=True)
    # Recuadro de la contratapa.
    i = Image.new("RGBA", (900, 150), (228, 230, 232, 0)); q = ImageDraw.Draw(i); f = ImageFont.truetype(F, 66)
    q.rectangle((3, 3, 896, 146), outline=(228, 230, 232, 255), width=5)
    for k, t in enumerate(("GEN", "GRID", "BACKUP")):
        q.text((150 + 300 * k - f.getlength(t) / 2, 38), t, font=f, fill=(228, 230, 232, 255))
        if k: q.line((300 * k, 3, 300 * k, 146), fill=(228, 230, 232, 255), width=5)
    i.save(D + "/xts-recuadro.png", optimize=True)
    # Polos de la batería.
    i = Image.new("RGBA", (520, 130), (222, 224, 226, 0)); q = ImageDraw.Draw(i); c = (222, 224, 226, 255)
    q.rectangle((3, 3, 516, 126), outline=c, width=5), q.line((260, 3, 260, 126), fill=c, width=5)
    q.line((100, 65, 160, 65), fill=c, width=8), q.line((130, 35, 130, 95), fill=c, width=8), q.line((360, 65, 420, 65), fill=c, width=8)
    i.save(D + "/xts-polos.png", optimize=True)
    # Pegatina de la tapa.
    i = Image.new("RGBA", (1300, 360), (247, 248, 249, 255)); q = ImageDraw.Draw(i)
    q.polygon([(190, 40), (345, 312), (35, 312)], fill=(24, 24, 24, 255)), q.polygon([(190, 72), (318, 297), (62, 297)], fill=(250, 214, 20, 255))
    q.polygon([(178, 130), (202, 130), (197, 230), (183, 230)], fill=(20, 20, 20, 255)), q.ellipse((177, 244, 203, 270), fill=(20, 20, 20, 255))
    q.text((362, 160), "Do not disconnect under load!", font=ImageFont.truetype(F, 66), fill=(40, 42, 46, 255))
    i.save(D + "/xts-pegatina.png", optimize=True)
    # Visor del módulo Wi-Fi: lo impreso y, aparte, lo que se enciende.
    w, h = 340, 810
    i, l = Image.new("RGBA", (w, h), (226, 229, 232, 0)), Image.new("RGB", (w, h))
    q, e = ImageDraw.Draw(i), ImageDraw.Draw(l)
    for p in LOGO:
        q.polygon([(w/2 + x * 250, 235 - y * 46) for x, y in p], fill=(226, 229, 232, 255))
    f = ImageFont.truetype(F, 46)
    for t, y in (("Network", 408), ("COM", 556)):
        q.text((w/2 - f.getlength(t) / 2, y), t, font=f, fill=(226, 229, 232, 255))
    az = (40, 150, 255)
    e.line((w/2, 500, w/2, 530), fill=az, width=7), e.ellipse((w/2 - 7, 488, w/2 + 7, 502), fill=az)
    for r in (17, 30):
        e.arc((w/2 - r, 495 - r, w/2 + r, 495 + r), -50, 50, fill=az, width=6), e.arc((w/2 - r, 495 - r, w/2 + r, 495 + r), 130, 230, fill=az, width=6)
    e.ellipse((w/2 - 23, 624, w/2 + 23, 670), fill=(40, 240, 110))
    i.save(D + "/xts-visor.png", optimize=True), l.save(D + "/xts-visor-luz.png", optimize=True)


if __name__ == "__main__":
    main()
