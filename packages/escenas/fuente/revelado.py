"""Suma de capas en lineal, pesos según la hora y revelado (AgX). Es la misma cuenta que hace el shader de ../prueba/escena.js:
si cambia una, cambia la otra."""
import glob
import json
import os

import numpy as np

SOLES = ["sol0", "sol1", "sol2", "sol3", "sol4", "sol5", "sol6"]
T_SOL = [.035, .16, .33, .50, .67, .84, .965]

# Pesos por momento. `d` es la fracción del día: 0 al salir el sol, 1 al ponerse; fuera de ahí es de noche y cada 0,1 es algo más de una hora.
CURVA = [
    # d,     sol,  cielo, crep, noche, inter, exter, exposición
    (-.500, 0.00, 0.00, 0.00, 0.85, 1.00, 1.00, 1.05),
    (-.130, 0.00, 0.00, 0.03, 0.85, 1.00, 1.00, 1.05),
    (-.060, 0.00, 0.01, 0.42, 0.55, 0.85, 0.85, 1.00),
    (-.015, 0.00, 0.04, 0.80, 0.10, 0.45, 0.35, 1.00),
    (0.035, 1.85, 0.10, 0.36, 0.00, 0.25, 0.08, 1.05),
    (0.100, 1.45, 0.22, 0.08, 0.00, 0.16, 0.02, 1.02),
    (0.200, 1.30, 0.36, 0.00, 0.00, 0.14, 0.02, 1.00),
    (0.500, 1.20, 0.46, 0.00, 0.00, 0.14, 0.02, 0.95),
    (0.800, 1.35, 0.36, 0.00, 0.00, 0.14, 0.02, 1.00),
    (0.900, 1.80, 0.22, 0.10, 0.00, 0.20, 0.04, 1.02),
    (0.965, 2.10, 0.10, 0.42, 0.00, 0.38, 0.16, 1.05),
    (1.015, 0.00, 0.04, 0.85, 0.08, 0.60, 0.50, 1.00),
    (1.060, 0.00, 0.01, 0.45, 0.55, 0.90, 0.90, 1.00),
    (1.130, 0.00, 0.00, 0.03, 0.85, 1.00, 1.00, 1.05),
    (1.500, 0.00, 0.00, 0.00, 0.85, 1.00, 1.00, 1.05),
]


def pesos(d):
    """dict capa -> peso, más la exposición."""
    c = np.array(CURVA)
    v = [float(np.interp(d, c[:, 0], c[:, i])) for i in range(1, 8)]
    w = dict(cielo=v[1], crepusculo=v[2], noche=v[3], interior=v[4], exterior=v[5])
    if v[0] > 0:
        i = int(np.clip(np.searchsorted(T_SOL, d) - 1, 0, len(T_SOL) - 2))
        f = float(np.clip((d - T_SOL[i]) / (T_SOL[i + 1] - T_SOL[i]), 0, 1))
        w[SOLES[i]], w[SOLES[i + 1]] = v[0] * (1 - f), v[0] * f
    return {k: x for k, x in w.items() if x > 0}, v[6]


def dia_de(hora, sale=6.4, pone=18.4):
    """Hora de reloj -> fracción del día (con la noche estirada a los lados)."""
    d = (hora - sale) / (pone - sale)
    return d if d <= 1.5 else d - 2.0


A = np.array([[.8424790622530940, .0423282422610123, .0423756549057051], [.0784335999999992, .8784686364697720, .0784336], [.0792237451477643, .0791661274605434, .8791429737931040]]).T
AI = np.linalg.inv(A)
SAL = 1.12                                                            # algo más de color que AgX pelado
CONTRASTE = 1.20


def agx(c):
    v = np.maximum(c @ A.T, 1e-10)
    v = np.clip((np.log2(v) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x2 = v * v
    x4 = x2 * x2
    v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + .4298 * x2 + .1191 * v - .00232
    l = (v @ np.array([.2126, .7152, .0722]))[..., None]
    v = np.maximum(l + (v - l) * SAL, 0)
    v = np.where(v < .5, .5 * (2 * v) ** CONTRASTE, 1 - .5 * np.maximum(2 - 2 * v, 0) ** CONTRASTE) if CONTRASTE != 1 else v
    return np.clip(v @ AI.T, 0, 1)                                    # ya en codificación de pantalla


def compone(capas, alfa, w, expo=1.0, fondo=None):
    """capas: dict de imágenes lineales premultiplicadas. Devuelve RGB(A) 0-1 listo para guardar."""
    s = sum(capas[k][..., :3] * x for k, x in w.items() if k in capas) * expo
    a = alfa[..., None]
    c = agx(s / np.maximum(a, 1e-4))
    if fondo is None:
        return np.dstack([c, alfa])
    f = np.asarray(fondo, float)
    f = f[None, None, :] if f.ndim == 1 else f
    return c * a + f * (1 - a)


def lee(f):
    import OpenEXR
    ch = OpenEXR.File(f, separate_channels=False).channels()
    k = next(x for x in ch if "RGBA" in x or x.endswith("RGBA"))
    return np.asarray(ch[k].pixels, np.float32)


def carga(d):
    """Las capas EXR de una carpeta, y la carpeta."""
    c = {os.path.basename(f)[:-4]: lee(f) for f in glob.glob(d + "/*.exr") if ".tmp" not in f}
    if c:                                                             # capas repetidas con el recorte ya exacto: la fila que faltaba era la de arriba
        h = min(im.shape[0] for im in c.values())
        c = {n: im[-h:] for n, im in c.items()}
    return c, d


def encaja(ref, im, x, y):
    """Ajusta (x, y) un píxel arriba o abajo: Blender trunca los bordes del recorte."""
    h, w = im.shape[:2]
    m = {}
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            a, b = y + dy, x + dx
            if a >= 0 and b >= 0 and a + h <= ref.shape[0] and b + w <= ref.shape[1]:
                e = np.abs(np.sqrt(np.maximum(ref[a:a + h, b:b + w], 0)) - np.sqrt(np.maximum(im, 0)))
                m[b, a] = float(np.median(e.mean(-1)) + e[:6].mean() + e[-6:].mean())
    return min(m, key=m.get)


def pega(base, d):
    """Recorte `costado`: una parte de la escena que se volvió a renderizar sin repetir el resto. Se funde con la base por el borde."""
    c, dc = carga(os.path.join(os.path.dirname(d.rstrip("/")), "costado"))
    if not c:
        return d
    h, w = base["mascara"].shape[:2]
    x0, y0, *_ = json.load(open(dc + "/recorte.json"))
    hh, ww = c["mascara"].shape[:2]
    x, y = encaja(base["cielo"][..., :3], c["cielo"][..., :3], round(x0 * w), round(y0 * h))
    X, Y = np.arange(ww), np.arange(hh)
    inf = np.full(1, 1e9)
    fx = np.minimum(X if x else inf, X[::-1] if x + ww < w else inf) * np.ones(ww)
    fy = np.minimum(Y if y else inf, Y[::-1] if y + hh < h else inf) * np.ones(hh)
    f = np.clip(np.minimum.outer(fy, fx) / 14, 0, 1)[..., None]
    for n, im in c.items():
        b = base[n][y:y + hh, x:x + ww]
        if n == "cielo":
            print("costado", x, y, ww, hh, "diferencia en el borde", round(float(np.abs(im - b)[:, 0].mean()), 5))
        base[n][y:y + hh, x:x + ww] = b + (im - b) * f
    for k in [k for k in base if k.startswith("suma")]:               # la prueba de suma ya no describe esta base
        base.pop(k)
    return dc


def funde(capas, marco=True):
    """Aplica la máscara de disolvencia: devuelve las capas premultiplicadas por el alfa definitivo, y ese alfa."""
    m = capas.pop("mascara")
    k = np.clip(m[..., 0] / np.maximum(m[..., 3], 1e-4), 0, 1)
    h, w = k.shape                                                    # nada llega al borde de la imagen: 60 píxeles de margen de seguridad
    v = [np.clip(np.minimum(np.arange(n) + .5, n - .5 - np.arange(n)) / (.04 * w), 0, 1) for n in (h, w)]
    v = [x * x * (3 - 2 * x) for x in v]
    k = k * (v[0][:, None] * v[1][None] if marco else 1)
    alfa = np.clip(next(iter(capas.values()))[..., 3], 0, 1) * k
    return {n: c[..., :3] * k[..., None] for n, c in capas.items()}, alfa


def cielo_fondo(d, w, h):
    """Fondo provisional para láminas: el degradado que pintaría la aplicación."""
    P = [(-.5, (13, 20, 36), (27, 38, 62)), (-.09, (15, 24, 44), (38, 52, 84)), (-.03, (58, 76, 120), (222, 160, 128)), (.05, (150, 182, 214), (252, 222, 190)),
         (.2, (168, 205, 235), (236, 243, 247)), (.5, (150, 197, 236), (238, 245, 250)), (.8, (170, 203, 230), (243, 241, 235)), (.95, (150, 170, 205), (253, 212, 168)),
         (1.03, (64, 74, 122), (226, 142, 112)), (1.09, (17, 26, 50), (48, 58, 94)), (1.5, (13, 20, 36), (27, 38, 62))]
    x = [p[0] for p in P]
    a, b = (np.array([np.interp(d, x, [p[k][i] for p in P]) for i in range(3)]) / 255 for k in (1, 2))
    y = np.clip(np.linspace(0, 1, h) / .72, 0, 1)[:, None, None] ** 1.2
    return np.broadcast_to(a + (b - a) * y, (h, w, 3))
