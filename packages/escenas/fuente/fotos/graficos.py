"""Dibuja las pantallas y etiquetas de los equipos en graficos/ (propias, sin marcas ni cifras que parezcan una lectura). python3 graficos.py"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "graficos")
os.makedirs(D, exist_ok=True)
CEL, SOL, VER, BLA, GRI = (49, 182, 239), (247, 162, 48), (72, 207, 142), (238, 244, 252), (96, 116, 150)


def lienzo(w, h, f=(0, 0, 0, 0), k=3):
    im = Image.new("RGBA", (w * k, h * k), f)
    return im, ImageDraw.Draw(im), k


def cierra(im, k, n):
    im.resize((im.width // k, im.height // k), Image.LANCZOS).save(os.path.join(D, n), optimize=True)


def sol(d, x, y, r, c, g):
    d.ellipse((x - r * .5, y - r * .5, x + r * .5, y + r * .5), outline=c, width=g)
    for i in range(8):
        a = i * math.pi / 4
        d.line((x + r * .74 * math.cos(a), y + r * .74 * math.sin(a), x + r * math.cos(a), y + r * math.sin(a)), fill=c, width=g)


def casa(d, x, y, r, c, g):
    d.line([(x - r, y - r * .02), (x, y - r * .85), (x + r, y - r * .02)], fill=c, width=g, joint="curve")
    d.line([(x - r * .72, y - r * .15), (x - r * .72, y + r * .8), (x + r * .72, y + r * .8), (x + r * .72, y - r * .15)], fill=c, width=g, joint="curve")


def bateria(d, x, y, r, c, g):
    d.rounded_rectangle((x - r * .55, y - r * .75, x + r * .55, y + r * .9), r * .18, outline=c, width=g)
    d.rectangle((x - r * .22, y - r * 1.0, x + r * .22, y - r * .75), fill=c)
    for i in range(3):
        d.rectangle((x - r * .33, y + r * (.52 - .42 * i), x + r * .33, y + r * (.70 - .42 * i)), fill=c)


def torre(d, x, y, r, c, g):
    d.line([(x - r * .55, y + r * .95), (x, y - r), (x + r * .55, y + r * .95)], fill=c, width=g, joint="curve")
    for h, a in ((-.42, .62), (0, .62)):
        d.line([(x - r * a, y + r * h), (x + r * a, y + r * h)], fill=c, width=g)
    d.line([(x - r * .36, y + r * .35), (x + r * .55, y + r * .95)], fill=c, width=g)
    d.line([(x + r * .36, y + r * .35), (x - r * .55, y + r * .95)], fill=c, width=g)


def anillo(d, x, y, r, f, c, g):
    d.arc((x - r, y - r, x + r, y + r), 0, 360, fill=(28, 44, 78), width=g)
    d.arc((x - r, y - r, x + r, y + r), -90, -90 + 360 * f, fill=c, width=g)


def pantalla_hibrido():
    im, d, k = lienzo(480, 340, (6, 13, 32, 255))
    q = lambda *a: [v * k for v in a]
    for x0, y0, x1, y1, c in ((120, 92, 205, 150, SOL), (120, 248, 205, 190, CEL), (360, 92, 275, 150, VER), (360, 248, 275, 190, GRI)):
        d.line(q(x0, y0, x1, y1), fill=c, width=3 * k)
        for i in range(1, 4):
            x, y = x0 + (x1 - x0) * i / 4, y0 + (y1 - y0) * i / 4
            d.ellipse(q(x - 4, y - 4, x + 4, y + 4), fill=c)
    d.rounded_rectangle(q(200, 130, 280, 210), 16 * k, fill=(18, 34, 70), outline=(70, 100, 160), width=2 * k)
    d.line([p * k for p in (246, 146, 228, 174, 242, 174, 234, 196, 254, 166, 240, 166, 246, 146)], fill=BLA, width=4 * k, joint="curve")
    for x, y, f, c, ic in ((84, 74, .78, SOL, sol), (84, 266, .66, CEL, bateria), (396, 74, .46, VER, casa), (396, 266, .18, (150, 168, 198), torre)):
        anillo(d, x * k, y * k, 52 * k, f, c, 8 * k)
        ic(d, x * k, y * k, 23 * k, BLA, 4 * k)
    for i in range(18):                                               # curva del día, abajo
        h = 4 + 34 * math.exp(-((i - 8.5) / 4.6) ** 2)
        d.rounded_rectangle(q(168 + i * 8.2, 300 - h, 168 + i * 8.2 + 5, 300), 2 * k, fill=SOL if i < 12 else (60, 74, 104))
    cierra(im, k, "pantalla-hibrido.png")


def pantalla_generador():
    im, d, k = lienzo(420, 220, (5, 14, 30, 255))
    q = lambda *a: [v * k for v in a]
    for i, (f, c) in enumerate(((.72, VER), (.55, CEL), (.86, SOL))):
        x = 78 + i * 132
        d.arc(q(x - 50, 40, x + 50, 140), 150, 390, fill=(30, 46, 80), width=10 * k)
        d.arc(q(x - 50, 40, x + 50, 140), 150, 150 + 240 * f, fill=c, width=10 * k)
        a = math.radians(150 + 240 * f)
        d.line(q(x, 90, x + 34 * math.cos(a), 90 + 34 * math.sin(a)), fill=BLA, width=4 * k)
        d.ellipse(q(x - 6, 84, x + 6, 96), fill=BLA)
    for i in range(16):
        d.rounded_rectangle(q(30 + i * 23, 176, 30 + i * 23 + 16, 194), 3 * k, fill=VER if i < 11 else (36, 50, 80))
    cierra(im, k, "pantalla-generador.png")


def lcd_medidor():
    """Prueba de segmentos: todos encendidos, como sale un medidor de la caja. No es una lectura."""
    im, d, k = lienzo(420, 170, (0, 0, 0, 0))
    S = [((8, 4), (46, 4)), ((50, 8), (46, 50)), ((45, 58), (41, 100)), ((36, 104), (0, 104)), ((-5, 100), (-1, 58)), ((0, 50), (4, 8)), ((4, 54), (41, 54))]
    for i in range(6):
        x = 34 + i * 62
        for a, b in S:
            d.line([(x + a[0]) * k, (a[1] + 20) * k, (x + b[0]) * k, (b[1] + 20) * k], fill=(12, 16, 16, 255), width=8 * k)
    for i in range(9):
        d.rounded_rectangle([(34 + i * 40) * k, 142 * k, (62 + i * 40) * k, 152 * k], 2 * k, fill=(12, 16, 16, 255 if i < 6 else 90))
    cierra(im, k, "lcd-medidor.png")


def aviso():
    """Triángulo de riesgo eléctrico sobre placa amarilla, con renglones de texto simulado."""
    im, d, k = lienzo(520, 260)
    d.rounded_rectangle([0, 0, 520 * k - 1, 260 * k - 1], 14 * k, fill=(250, 250, 248, 255), outline=(190, 192, 196, 255), width=3 * k)
    q = lambda *a: [v * k for v in a]
    d.polygon(q(130, 34, 230, 212, 30, 212), fill=(20, 20, 20, 255))
    d.polygon(q(130, 54, 212, 201, 48, 201), fill=(250, 190, 20, 255))
    d.polygon(q(139, 84, 108, 148, 128, 148, 116, 190, 156, 134, 134, 134, 150, 84), fill=(20, 20, 20, 255))
    for i, w in enumerate((230, 210, 240, 190, 226, 130)):
        d.rounded_rectangle(q(256, 52 + i * 27, 256 + w, 52 + i * 27 + (13 if i == 0 else 8)), 3 * k, fill=(40, 42, 46, 255) if i == 0 else (128, 132, 138, 255))
    cierra(im, k, "aviso.png")


def placa_datos():
    """Placa de características: renglones y cuadrícula sin texto legible, y un cuadro de puntos que no codifica nada."""
    im, d, k = lienzo(360, 520, (214, 217, 221, 255))
    q = lambda *a: [v * k for v in a]
    r = random.Random(4)
    d.rounded_rectangle(q(24, 24, 170, 46), 3 * k, fill=(40, 44, 52, 255))
    for i in range(17):
        y = 72 + i * 18
        d.rounded_rectangle(q(24, y, 24 + r.randint(80, 150), y + 7), 2 * k, fill=(110, 114, 122, 255))
        d.rounded_rectangle(q(214, y, 214 + r.randint(50, 118), y + 7), 2 * k, fill=(70, 74, 84, 255))
        d.line(q(24, y + 12, 336, y + 12), fill=(186, 190, 196, 255), width=k)
    for i in range(15):
        for j in range(15):
            if r.random() < .5:
                d.rectangle(q(24 + i * 7, 396 + j * 7, 30.4 + i * 7, 402.4 + j * 7), fill=(24, 26, 30, 255))
    for i in range(4):
        d.rounded_rectangle(q(160 + i * 46, 420, 196 + i * 46, 456), 5 * k, outline=(70, 74, 84, 255), width=3 * k)
    cierra(im, k, "placa-datos.png")


# ---------------------------------------------------------------- Electsun Link ----
def link():
    """Del SVG de la marca salen por separado las letras (blanco) y los puntos del sol, que son la luz de estado. Cada estado
    enciende un dibujo distinto, no solo un color: en línea, todos; vinculando, una cola que gira; sin internet, la mitad de arriba;
    sin inversor, la de abajo."""
    import re
    import subprocess
    raiz = os.path.abspath(os.path.join(D, "..", "..", "..", "..", ".."))
    s = open(os.path.join(raiz, "assets", "brand", "electsun-logo-color-nolema.svg")).read()
    c = [tuple(map(float, x)) for x in re.findall(r'<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/>', s)]
    cab = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 976 408">'

    def pinta(t, n):
        f = os.path.join(D, n)
        subprocess.run(["rsvg-convert", "-w", "1464", "-o", f, "/dev/stdin"], input=t.encode(), check=True)

    sin = re.sub(r"<circle[^>]*/>", "", s)
    sin = re.sub(r'fill="#[0-9a-fA-F]{6}"', 'fill="#ffffff"', sin)
    pinta(re.sub(r"<svg[^>]*>", cab, sin, count=1), "link-letras.png")
    pinta(cab + "".join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff"/>' for x, y, r in c) + "</svg>", "link-puntos.png")
    cx, cy = 176, 184
    ang = lambda x, y: (math.degrees(math.atan2(x - cx, cy - y)) + 270) % 360      # empieza en la abertura de la «e»
    orden = sorted(c, key=lambda q: ang(q[0], q[1]))
    E = {"en-linea": lambda i, q: 1, "vinculando": lambda i, q: max(.05, (i / (len(c) - 1)) ** 1.6), "sin-internet": lambda i, q: 1 if q[1] < cy else .06, "sin-inversor": lambda i, q: 1 if q[1] >= cy else .06}
    for n, f in E.items():
        im = Image.new("RGB", (1464, 612), (0, 0, 0))
        d = ImageDraw.Draw(im)
        for i, q in enumerate(orden):
            v = round(255 * f(i, q) ** (1 / 2.2))
            x, y, r = (q[0] + 20) * 1.5, (q[1] + 20) * 1.5, q[2] * 1.5 + 4
            d.ellipse((x - r, y - r, x + r, y + r), fill=(v, v, v))
        im.save(os.path.join(D, f"link-{n}.png"), optimize=True)
    subprocess.run(["qrencode", "-s", "16", "-m", "2", "-l", "M", "-o", os.path.join(D, "link-qr.png"), "ELECTSUN LINK DEMO"], check=True)      # no lleva a ningún aparato real


def rotulos():
    """Rótulos de los bornes y de los conectores del Link."""
    import subprocess
    from PIL import ImageFont
    f = subprocess.run(["fc-match", "-f", "%{file}", "Noto Sans:semibold"], capture_output=True, text=True).stdout
    for n, tx, w in (("link-bornes.png", ["+", "–", "A", "B", "GND"], 650), ("link-usb.png", ["USB-C"], 300), ("link-red.png", ["ETHERNET"], 420), ("link-lte.png", ["LTE"], 200)):
        im = Image.new("RGBA", (w, 130), (255, 255, 255, 0))
        d = ImageDraw.Draw(im)
        for i, x in enumerate(tx):
            q = ImageFont.truetype(f, 54 if x == "GND" else 72)
            d.text(((i + .5) * w / len(tx), 65), x, font=q, fill=(255, 255, 255, 255), anchor="mm")
        im.save(os.path.join(D, n), optimize=True)


def placa():
    """Serigrafía y pistas de la placa del Link (124 x 76 mm de caja, placa de 108 x 64)."""
    im, d, k = lienzo(1080, 640, (9, 30, 70, 255), 2)
    r = random.Random(11)
    P = lambda *a: [v * k for v in a]
    for _ in range(95):                                               # pistas a 45 grados
        x, y = r.randint(30, 1050), r.randint(30, 610)
        pts = [(x, y)]
        for _ in range(r.randint(2, 4)):
            dx, dy = r.choice(((1, 0), (0, 1), (1, 1), (1, -1), (-1, 0), (0, -1)))
            l = r.randint(20, 120)
            x, y = min(1056, max(24, x + dx * l)), min(616, max(24, y + dy * l))
            pts.append((x, y))
        d.line([(a * k, b * k) for a, b in pts], fill=(18, 52, 112, 255), width=4 * k, joint="curve")
        for a, b in (pts[0], pts[-1]):
            d.ellipse(P(a - 5, b - 5, a + 5, b + 5), fill=(196, 160, 84, 255))
            d.ellipse(P(a - 2, b - 2, a + 2, b + 2), fill=(6, 18, 40, 255))
    d.rectangle(P(196, 0, 214, 640), fill=(6, 20, 46, 255))           # barrera de aislamiento del RS485
    for i in range(16):
        d.rectangle(P(203, 6 + i * 40, 207, 26 + i * 40), fill=(230, 236, 246, 255))
    for x, y in ((34, 34), (1046, 34), (34, 606), (1046, 606)):
        d.ellipse(P(x - 24, y - 24, x + 24, y + 24), fill=(200, 164, 88, 255))
    cierra(im, k, "link-placa.png")


# ---------------------------------------------------------------- Variantes por marca ----
def lcd_claro():
    """Interfaz clara con cabecera verde: flujo a la izquierda y barras a la derecha."""
    im, d, k = lienzo(480, 300, (243, 247, 248, 255))
    q = lambda *a: [v * k for v in a]
    ver, gt = (46, 158, 98), (150, 164, 172)
    d.rectangle(q(0, 0, 480, 34), fill=ver), d.rectangle(q(0, 272, 480, 300), fill=ver)
    for i in range(3):
        d.rounded_rectangle(q(388 + i * 28, 11, 408 + i * 28, 23), 3 * k, fill=(214, 240, 226))
    d.rounded_rectangle(q(14, 11, 92, 23), 4 * k, fill=(214, 240, 226))
    cx, cy = 138, 153
    for x, y, c, ic in ((138, 74, SOL, sol), (50, 153, CEL, bateria), (226, 153, (92, 108, 128), torre), (138, 234, ver, casa)):
        d.line(q(cx, cy, x, y), fill=c, width=4 * k)
        d.ellipse(q(x - 27, y - 27, x + 27, y + 27), fill=(255, 255, 255), outline=c, width=4 * k)
        ic(d, x * k, y * k, 14 * k, c, 3 * k)
    d.rounded_rectangle(q(cx - 20, cy - 20, cx + 20, cy + 20), 7 * k, fill=ver)
    for i, (f, c) in enumerate(((.82, SOL), (.60, CEL), (.44, ver), (.26, gt))):
        y = 58 + i * 53
        d.rounded_rectangle(q(284, y, 462, y + 38), 8 * k, fill=(255, 255, 255), outline=(214, 222, 226), width=2 * k)
        d.rounded_rectangle(q(296, y + 14, 450, y + 24), 5 * k, fill=(228, 234, 237))
        d.rounded_rectangle(q(296, y + 14, 296 + 154 * f, y + 24), 5 * k, fill=c)
    cierra(im, k, "lcd-claro.png")


def lcd_relojes():
    """Interfaz clara de cuatro relojes con sus símbolos."""
    im, d, k = lienzo(360, 300, (236, 240, 242, 255))
    q = lambda *a: [v * k for v in a]
    for x, y, f, c, ic in ((92, 82, .74, SOL, sol), (268, 82, .58, (64, 166, 92), casa), (92, 218, .36, (60, 132, 214), torre), (268, 218, .66, (64, 166, 92), bateria)):
        d.rounded_rectangle(q(x - 80, y - 62, x + 80, y + 62), 10 * k, fill=(252, 253, 253), outline=(206, 214, 218), width=2 * k)
        d.arc(q(x - 46, y - 46, x + 46, y + 46), 140, 400, fill=(218, 224, 228), width=10 * k)
        d.arc(q(x - 46, y - 46, x + 46, y + 46), 140, 140 + 260 * f, fill=c, width=10 * k)
        ic(d, x * k, y * k, 19 * k, (70, 82, 96), 4 * k)
    cierra(im, k, "lcd-relojes.png")


def lcd_mono():
    """Pantalla monocroma retroiluminada: símbolos y flechas, sin cifras."""
    im, d, k = lienzo(360, 220, (196, 226, 236, 255))
    q = lambda *a: [v * k for v in a]
    t = (18, 34, 48)
    for x, y, ic in ((62, 62, sol), (62, 160, bateria), (298, 62, torre), (298, 160, casa)):
        ic(d, x * k, y * k, 28 * k, t, 5 * k)
    d.rounded_rectangle(q(150, 82, 210, 140), 8 * k, outline=t, width=5 * k)
    d.line([p * k for p in (184, 92, 170, 113, 181, 113, 174, 130, 192, 107, 180, 107, 184, 92)], fill=t, width=4 * k)
    for x0, y0, x1, y1 in ((104, 76, 140, 94), (104, 146, 140, 128), (220, 94, 256, 76), (220, 128, 256, 146)):
        for i in range(3):
            x, y = x0 + (x1 - x0) * i / 2, y0 + (y1 - y0) * i / 2
            d.ellipse(q(x - 5, y - 5, x + 5, y + 5), fill=t)
    for i in range(12):
        d.rounded_rectangle(q(66 + i * 19, 196, 80 + i * 19, 208), 2 * k, fill=t if i < 8 else (160, 194, 206))
    cierra(im, k, "lcd-mono.png")


def lcd_renglones():
    """Dos renglones de matriz de puntos con todas las casillas a medio encender, como en la prueba de arranque. No es una lectura."""
    im, d, k = lienzo(420, 110, (150, 196, 60, 255))
    for f in range(2):
        for c in range(16):
            for i in range(5):
                for j in range(7):
                    x, y = 16 + c * 24.4 + i * 4, 14 + f * 44 + j * 5
                    d.rectangle([x * k, y * k, (x + 3.1) * k, (y + 4) * k], fill=(38, 60, 14))
    cierra(im, k, "lcd-renglones.png")


def redonda():
    """Visor redondo de batería: anillo de nivel y símbolo."""
    im, d, k = lienzo(400, 400, (4, 6, 10, 255))
    q = lambda *a: [v * k for v in a]
    for i in range(40):
        a = math.radians(130 + 280 * i / 39)
        c = CEL if i < 27 else (34, 46, 66)
        d.line(q(200 + 128 * math.cos(a), 200 + 128 * math.sin(a), 200 + 152 * math.cos(a), 200 + 152 * math.sin(a)), fill=c, width=8 * k)
    bateria(d, 200 * k, 200 * k, 66 * k, BLA, 10 * k)
    cierra(im, k, "redonda.png")


if __name__ == "__main__":
    for f in (pantalla_hibrido, pantalla_generador, lcd_medidor, aviso, placa_datos, link, rotulos, placa, lcd_claro, lcd_relojes, lcd_mono, lcd_renglones, redonda):
        f()
