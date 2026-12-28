"""Dibujos de la batería WeCo 16K0-LV, hechos por nosotros: contornos de «16K0» y «BATTERY» y los rótulos de atrás. El logotipo es el de
xts_dibujos.py (la marca es de WeCo Srl). python3 w16_dibujos.py escribe los PNG en graficos/."""
import math
import os

# Cada letra: contorno de fuera y, si tiene, sus huecos. Punto = (x, y, radio de la esquina), leyendo de abajo arriba en el equipo;
# una unidad son ESC metros. El origen está a la izquierda y arriba, y a_frente() lo lleva al sitio.
ESC = .000916
_16K0 = [
    [[(4.7, 72, 0), (24.8, 72, 0), (24.8, 123, 0), (15, 123, 0), (15, 80.6, 0), (4.7, 80.6, 0)]],
    [[(110, 72, 0), (110, 80.6, 0), (50.2, 80.6, 4), (50.2, 92.8, 0), (113, 92.8, 14), (113, 123, 14), (40.3, 123, 14), (40.3, 72, 14)],
     [(50.2, 101.4, 0), (103, 101.4, 4), (103, 114.2, 4), (50.2, 114.2, 4)]],
    [[(128.3, 72, 0), (138.2, 72, 0), (138.2, 93.8, 0), (182, 93.8, 6), (191, 73.4, 0), (202, 73.4, 0), (189.3, 98, 1), (202, 123, 0), (191, 123, 0), (181.5, 102.4, 6),
      (138.2, 102.4, 0), (138.2, 123, 0), (128.3, 123, 0)]],
    [[(217.5, 72, 14), (290, 72, 14), (290, 123, 14), (217.5, 123, 14)], [(227.6, 80.6, 4), (280.2, 80.6, 4), (280.2, 114.2, 4), (227.6, 114.2, 4)]],
]


def _te(x):
    return [[(x, 7.6, 0), (x + 34.2, 7.6, 0), (x + 34.2, 11.4, 0), (x + 19.6, 11.4, 0), (x + 19.6, 31.5, 0), (x + 14.9, 31.5, 0), (x + 14.9, 11.4, 0), (x, 11.4, 0)]]


_BATTERY = [
    [[(4.7, 7.6, 0), (38.8, 7.6, 6), (38.8, 17.8, 2), (36.6, 19.7, 0), (38.8, 21.6, 2), (38.8, 31.5, 6), (4.7, 31.5, 0)],
     [(9.2, 11.4, 0), (34.3, 11.4, 3), (34.3, 17.7, 3), (9.2, 17.7, 0)], [(9.2, 21.4, 0), (34.3, 21.4, 3), (34.3, 27.7, 3), (9.2, 27.7, 0)]],
    [[(46.5, 31.5, 0), (71.5, 7.6, 3), (82.8, 7.6, 0), (82.8, 31.5, 0), (78, 31.5, 0), (78, 11.4, 0), (73, 11.4, 2), (52.5, 31.5, 0)]],
    _te(89.8), _te(131.6),
    [[(207.8, 7.6, 0), (207.8, 11.4, 0), (178, 11.4, 3), (178, 17.7, 0), (204.3, 17.7, 0), (204.3, 21.4, 0), (178, 21.4, 0), (178, 27.7, 3), (207.8, 27.7, 0), (207.8, 31.5, 0),
      (173.2, 31.5, 7), (173.2, 7.6, 7)]],
    [[(215.2, 7.6, 0), (249.6, 7.6, 6), (249.6, 21.4, 3), (245.4, 23.2, 0), (249.6, 31.5, 0), (244.2, 31.5, 0), (240.3, 23.6, 0), (219.8, 23.6, 0), (219.8, 31.5, 0), (215.2, 31.5, 0)],
     [(219.8, 11.4, 0), (245, 11.4, 3), (245, 20, 3), (219.8, 20, 0)]],
    [[(255, 7.6, 0), (260, 7.6, 0), (264.8, 18.8, 1.5), (285.2, 18.8, 0), (285.2, 7.6, 0), (289.7, 7.6, 0), (289.7, 31.5, 0), (285.2, 31.5, 0), (285.2, 23.2, 0), (262.6, 23.2, 4)]],
]


def contorno(p, n=6):
    """Polígono cerrado con cada esquina en arco de su radio."""
    o = []
    for i, (x, y, r) in enumerate(p):
        a, c = p[i - 1], p[(i + 1) % len(p)]
        u, v = (a[0] - x, a[1] - y), (c[0] - x, c[1] - y)
        lu, lv = math.hypot(*u), math.hypot(*v)
        if not r:
            o.append((x, y))
            continue
        u, v = (u[0] / lu, u[1] / lu), (v[0] / lv, v[1] / lv)
        m = math.acos(max(-1, min(1, u[0] * v[0] + u[1] * v[1]))) / 2                 # medio ángulo de la esquina
        t = min(r / math.tan(m), lu * .5, lv * .5)
        R = t * math.tan(m)
        b = (u[0] + v[0], u[1] + v[1])
        lb = math.hypot(*b)
        C = (x + b[0] / lb * R / math.sin(m), y + b[1] / lb * R / math.sin(m))
        a0, a1 = (math.atan2(y + w[1] * t - C[1], x + w[0] * t - C[0]) for w in (u, v))
        d = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        o += [(C[0] + R * math.cos(a0 + d * k / n), C[1] + R * math.sin(a0 + d * k / n)) for k in range(n + 1)]
    return o


def a_frente(letras):
    """Contornos en metros del frente: x a la derecha, z arriba desde el suelo."""
    return [[((y + 74.5) * ESC, .1591 + x * ESC) for x, y in contorno(c)] for l in letras for c in l]


LETRAS_16K0, LETRAS_BATTERY = a_frente(_16K0), a_frente(_BATTERY)


def main():
    import subprocess
    from PIL import Image, ImageDraw, ImageFont
    D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "graficos")
    F = subprocess.run(["fc-match", "-f", "%{file}", "Liberation Sans:bold"], capture_output=True, text=True).stdout
    f = ImageFont.truetype(F, 60)
    for n, t in (("mas", "B+"), ("menos", "B−"), ("link-a", "LINK-A"), ("link-b", "LINK-B"), ("can", "CAN"), ("operator", "OPERATOR"), ("start", "START")):
        i = Image.new("RGBA", (int(f.getlength(t)) + 8, 70), (222, 224, 226, 0))
        ImageDraw.Draw(i).text((4, 0), t, font=f, fill=(222, 224, 226, 255))
        i.save(f"{D}/w16-{n}.png", optimize=True)
    i = Image.new("RGBA", (160, 160), (222, 224, 226, 0))              # tierra
    q, c = ImageDraw.Draw(i), (222, 224, 226, 255)
    q.ellipse((6, 6, 154, 154), outline=c, width=7), q.line((80, 34, 80, 82), fill=c, width=8)
    for y, l in ((82, 42), (99, 28), (116, 13)):
        q.line((80 - l, y, 80 + l, y), fill=c, width=8)
    i.save(D + "/w16-tierra.png", optimize=True)


if __name__ == "__main__":
    main()
