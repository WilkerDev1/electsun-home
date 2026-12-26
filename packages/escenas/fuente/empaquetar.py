"""Convierte los EXR de una escena en el paquete que usa la aplicación. python3 empaquetar.py <escena> [--exr carpeta] [--calidad 80]

Cada capa se guarda premultiplicada, dividida por su escala y en raíz cuadrada: lineal = (pixel/255)^2 * escala."""
import argparse
import glob
import json
import os

import numpy as np
from PIL import Image

import revelado as R

AQUI = os.path.dirname(os.path.abspath(__file__))
a = argparse.ArgumentParser()
a.add_argument("escena"), a.add_argument("--exr", default=os.path.expanduser("~/Proyectos/electsun-home-material/3d/edificios/exr"))
a.add_argument("--calidad", type=int, default=88), a.add_argument("--salida", default=os.path.join(AQUI, "..", "salida"))
o = a.parse_args()
NOMBRES = dict(casa="Casa", villa="Villa", edificio="Edificio", comercio="Comercio", fabrica="Fábrica", finca="Finca")
CAPAS = R.SOLES + ["cielo", "crepusculo", "noche", "interior", "exterior"]
S = os.path.join(o.salida, o.escena)
os.makedirs(S, exist_ok=True)
for f in glob.glob(S + "/*"):
    os.remove(f)


def carga(v):
    d = os.path.join(o.exr, o.escena, v)
    return {os.path.basename(f)[:-4]: R.lee(f) for f in glob.glob(d + "/*.exr") if ".tmp" not in f}, d


def guarda(im, n, q=None):
    Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(S, n), "WEBP", quality=q or o.calidad, method=6, use_sharp_yuv=True)


def cod(c, e):
    return np.sqrt(np.clip(c / e, 0, 1))


def dec(n, e):
    return (np.asarray(Image.open(os.path.join(S, n)).convert("RGB"), np.float32) / 255) ** 2 * e


base, d = carga("hibrido")
prof = base.pop("prof")
sumas = {k: base.pop(k) for k in list(base) if k.startswith("suma")}
base, alfa = R.funde(base)
h, w = alfa.shape
datos = json.load(open(d + "/datos.json"))
J = dict(id=o.escena, nombre=NOMBRES[o.escena], ancho=w, alto=h, codificacion="lineal = (pixel/255)^2 * escala, premultiplicado por alfa", alfa="alfa.webp", capas={})
esc = {}
for n in CAPAS:
    m = base[n].max(-1)
    esc[n] = float(max(np.percentile(m[alfa > .05], 99.93), .02)) * 1.05
    guarda(cod(base[n], esc[n]), n + ".webp")
    J["capas"][n] = dict(archivo=n + ".webp", escala=round(esc[n], 5))
guarda(alfa, "alfa.webp", 88)
p = np.where(prof[..., 3] > .02, prof[..., 0] / np.maximum(prof[..., 3], 1e-3), 0)
q = Image.fromarray((np.clip(p, 0, 1) * 255).astype(np.uint8)).resize((375, round(375 * h / w)), Image.BOX)
q.save(os.path.join(S, "profundidad.webp"), "WEBP", quality=85, method=6)
J["profundidad"] = dict(archivo="profundidad.webp", metros=28, nota="1 cerca, 0 lejos; 0,5 es el centro de la escena")
J["variantes"] = dict(hibrido=dict(oculta=[]))
for v, oc in (("inyeccion", ["bateria"]), ("aislado", ["red", "medidor"])):
    c, dv = carga(v)
    if not c:
        continue
    c.pop("prof", None)
    c, al = R.funde(c, False)
    hh, ww = al.shape
    x0, y0, *_ = json.load(open(dv + "/recorte.json"))
    x, y = round(x0 * w), round(y0 * h)
    H = np.minimum.outer(np.minimum(np.arange(hh), np.arange(hh)[::-1]), np.full(ww, 1e9))
    V = np.minimum.outer(np.full(hh, 1e9), np.minimum(np.arange(ww), np.arange(ww)[::-1]))
    f = np.clip(np.minimum(H, V) / 10, 0, 1)[..., None]                # el borde del recorte se funde con la imagen base
    arch = {}
    for n in CAPAS:
        b = base[n][y:y + hh, x:x + ww]
        guarda(cod(b + (c[n] - b) * f, esc[n]), f"{v}-{n}.webp")
        arch[n] = f"{v}-{n}.webp"
    J["variantes"][v] = dict(oculta=oc, recorte=[x, y, ww, hh], capas=arch)
    print(v, "recorte", x, y, ww, hh, "diferencia en el borde", round(float(np.abs(c["cielo"] - base["cielo"][y:y + hh, x:x + ww])[[0, -1]].mean()), 5))
J["anclajes"], J["flujos"] = datos["anclajes"], datos["flujos"]
J["soles"], J["curva"], J["columnas"] = dict(zip(R.SOLES, R.T_SOL)), [list(x) for x in R.CURVA], ["d", "sol", "cielo", "crepusculo", "noche", "interior", "exterior", "exposicion"]
# Dirección del sol respecto a la cámara (acimut en grados, + a la derecha de la imagen; elevación), por si la aplicación lo pinta.
CAM = 198 - 35 + 180
al_, L = [], np.radians(18.48)
for t in np.linspace(0, 1, 13):
    k = (t - .5) * np.pi
    el, az = np.degrees(np.arcsin(np.cos(L) * np.cos(k))), np.degrees(np.arctan2(-np.sin(k), -np.sin(L) * np.cos(k))) % 360
    al_.append([round(float(t), 3), round(float((az - CAM + 180) % 360 - 180), 1), round(float(el), 1)])
J["sol"] = dict(columnas=["d", "acimut", "elevacion"], valores=al_)
# Respaldo sin WebGL: fondo transparente.
dec_ = {n: dec(n + ".webp", esc[n]) for n in CAPAS}
for n, hora in (("respaldo-dia", 9.3), ("respaldo-noche", 21)):
    p_, e = R.pesos(R.dia_de(hora))
    im = R.compone(dec_, alfa, p_, e)
    Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).resize((900, round(900 * h / w)), Image.LANCZOS).save(os.path.join(S, n + ".webp"), "WEBP", quality=82, method=6)
J["imagenes"] = dict(dia="respaldo-dia.webp", noche="respaldo-noche.webp")
json.dump(J, open(os.path.join(S, "escena.json"), "w"), ensure_ascii=False, separators=(",", ":"))
# Prueba de la suma: capas por separado contra el render con todas esas luces a la vez.
for n, s in sumas.items():
    k = ["sol5", "cielo", "interior", "exterior"] if "tarde" in n else ["noche", "interior", "exterior"]
    k_ = np.clip(alfa / np.maximum(np.clip(s[..., 3], 0, 1), 1e-4), 0, 1)[..., None]
    A = R.compone({"x": s[..., :3] * k_}, alfa, {"x": 1}, 1, (.5, .5, .5))
    for t, src in (("EXR", base), ("paquete", dec_)):
        B = R.compone(src, alfa, {q: 1 for q in k}, 1, (.5, .5, .5))
        e = np.abs(A - B) * 255
        print(n, t, "error medio", round(float(e.mean()), 2), "p99", round(float(np.percentile(e, 99)), 1), "de 255; PSNR", round(float(20 * np.log10(255 / np.sqrt((e ** 2).mean()))), 1), "dB")
tam = {f: os.path.getsize(os.path.join(S, f)) for f in sorted(os.listdir(S))}
g = lambda q: sum(v for k, v in tam.items() if q(k)) / 1e6
print("total %.2f MB · base %.2f · variantes %.2f · respaldo %.2f" % (g(lambda k: 1), g(lambda k: "-" not in k and not k.startswith("respaldo")), g(lambda k: "-" in k and not k.startswith("respaldo")), g(lambda k: k.startswith("respaldo"))))
