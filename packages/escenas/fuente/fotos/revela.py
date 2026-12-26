"""Revelado de las fotos: EXR lineal -> capas que se apilan con mezcla normal, sin modos especiales (sirve igual en web y en nativo).

`apaga` = pieza con su sombra. Cada luz se calcula como la diferencia exacta entre la pieza encendida y la apagada, repartida en color y
opacidad: al ponerla encima sale lo mismo que si se hubiera fotografiado encendida."""
import numpy as np
from PIL import Image


EXPO, SOMBRA = .94, .62
TINTES = {"bien": (.02, .85, .27), "aviso": (1.0, .42, .03), "falla": (1.0, .05, .035), "carga": (.02, .50, 1.0), "carga-baja": (1.0, .30, .02),
          "en-linea": (.02, .85, .27), "vinculando": (.03, .47, 1.0), "sin-internet": (1.0, .42, .03), "sin-inversor": (1.0, .05, .035)}


def lee(f):
    import OpenEXR
    ch = OpenEXR.File(f, separate_channels=False).channels()
    k = next(x for x in ch if "RGBA" in x)
    return np.nan_to_num(np.asarray(ch[k].pixels, np.float32))


def neutro(c):
    """Khronos PBR Neutral: hecho para fotos de producto, respeta el color de la pieza y solo comprime las luces altas."""
    ini, des = .8 - .04, .15
    x = c.min(-1, keepdims=True)
    c = c - np.where(x < .08, x - 6.25 * x * x, .04)
    p = np.maximum(c.max(-1, keepdims=True), 1e-6)
    d = 1 - ini
    n = 1 - d * d / np.maximum(p + d - ini, d * .5)
    g = 1 - 1 / (des * (p - n) + 1)
    k = c * n / p
    return np.clip(np.where(p < ini, c, k * (1 - g) + n * g), 0, 1)


def pantalla(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - .055)


def revela(rgb, expo=1.0, contraste=1.06):
    v = pantalla(neutro(np.maximum(rgb, 0) * expo))
    return np.clip(np.where(v < .5, .5 * np.power(2 * v, contraste), 1 - .5 * np.power(np.maximum(2 - 2 * v, 0), contraste)), 0, 1)


def color(im):
    """Color sin premultiplicar y opacidad."""
    a = np.clip(im[..., 3], 0, 1)
    return im[..., :3] / np.maximum(a, 1e-4)[..., None], a


def funde(im, lados, largo=.16):
    """Apaga la imagen hacia los lados por los que la pieza sigue fuera del encuadre."""
    h, w = im.shape[:2]
    m = np.ones((h, w), np.float32)
    X, Y = np.linspace(0, 1, w)[None], np.linspace(0, 1, h)[:, None]
    for l in lados:
        v = np.clip({"izq": X, "der": 1 - X, "arr": Y, "aba": 1 - Y}[l] / largo, 0, 1)
        m = m * (v * v * (3 - 2 * v))
    o = im.copy()
    o[..., 3] *= m
    return o


def sangra(rgb, a, n=14):
    """Extiende el color del borde hacia lo transparente para que ni el reescalado ni la compresión metan un filo sucio."""
    c, m = rgb * (a > .02)[..., None], (a > .02).astype(np.float32)
    for _ in range(n):
        s, w = np.zeros_like(c), np.zeros_like(m)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            s += np.roll(c, (dy, dx), (0, 1)); w += np.roll(m, (dy, dx), (0, 1))
        v = (m == 0) & (w > 0)
        c[v] = s[v] / w[v][:, None]
        m[v] = 1
    return np.where((m > 0)[..., None], c, c[m > 0].mean(0) if (m > 0).any() else 0)


def encima(arriba, abajo):
    """Mezcla normal de dos RGBA sin premultiplicar."""
    a, b = arriba[..., 3:], abajo[..., 3:]
    o = a + b * (1 - a)
    return np.dstack([(arriba[..., :3] * a + abajo[..., :3] * b * (1 - a)) / np.maximum(o, 1e-5), o])


def con_sombra(pieza, sombra, fuerza):
    """Sombra (solo opacidad, negro azulado) por debajo de la pieza; se apaga antes de llegar al borde de la imagen."""
    h, w = sombra.shape
    f = [np.clip(np.minimum(np.arange(n) + .5, n - .5 - np.arange(n)) / (.09 * max(h, w)), 0, 1) for n in (h, w)]
    f = [x * x * (3 - 2 * x) for x in f]
    s = np.clip((sombra - .05) / .95, 0, 1) ** 1.25 * fuerza * f[0][:, None] * f[1][None]
    return encima(pieza, np.dstack([np.broadcast_to(np.array([.022, .030, .055], np.float32), (h, w, 3)), s]))


def capa_luz(base_lin, a, luz_lin, tinte, expo, off):
    """RGBA que, puesto encima de `off` (la foto apagada ya revelada), da la foto encendida."""
    on = revela(base_lin + luz_lin * np.asarray(tinte, np.float32), expo)
    d = on - off[..., :3]
    al = np.where(d >= 0, d / np.maximum(1 - off[..., :3], 1e-3), -d / np.maximum(off[..., :3], 1e-3)).max(-1)
    al = np.clip(al, 0, 1)
    al = np.where(al < .006, 0, al)
    c = np.clip(off[..., :3] + d / np.maximum(al, 1e-3)[..., None], 0, 1)
    return np.dstack([c, al * a])


def guarda(rgba, f, calidad, lado=None):
    a = rgba[..., 3]
    rgb = sangra(rgba[..., :3], a)
    im = Image.fromarray((np.dstack([rgb, a]).clip(0, 1) * 255 + .5).astype(np.uint8), "RGBA")
    if lado and max(im.size) != lado:                                  # reescala premultiplicado
        k = lado / max(im.size)
        p = np.dstack([rgb * a[..., None], a]).astype(np.float32)
        t = (max(1, round(im.width * k)), max(1, round(im.height * k)))
        q = np.dstack([np.asarray(Image.fromarray(p[..., i], "F").resize(t, Image.LANCZOS)) for i in range(4)])
        qa = q[..., 3].clip(0, 1)
        im = Image.fromarray((np.dstack([sangra((q[..., :3] / np.maximum(qa, 1e-3)[..., None]).clip(0, 1), qa), qa]).clip(0, 1) * 255 + .5).astype(np.uint8), "RGBA")
    im.save(f, "WEBP", quality=calidad, method=6, alpha_quality=92, exact=True)
    return im
