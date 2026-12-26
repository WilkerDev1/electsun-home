"""Láminas de la colección desde lo ya entregado (salida/equipos), sobre claro y sobre oscuro. python3 lamina.py <carpeta>
Cada fila va a escala real: los equipos de una misma fila guardan su proporción."""
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

SAL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "salida", "equipos")
J = json.load(open(SAL + "/equipos.json"))["piezas"]
LETRA = subprocess.run(["fc-match", "-f", "%{file}", "sans:weight=80"], capture_output=True, text=True).stdout
CLARO, OSCURO = (244, 247, 251), (9, 14, 26)
# (pieza, estado, vista, luz)
FILAS = [
    ("Genéricos", [("inversor-hibrido", "normal"), ("inversor-red", "normal"), ("bateria-pared", "cerrada"), ("bateria-pared", "cerrada", "bien", True), ("bateria-pared", "abierta"), ("bateria-apilable", "4"), ("bateria-apilable", "abierta")]),
    ("Paneles", [("panel-bifacial", "frente"), ("panel-bifacial", "dorso"), ("panel-monofacial", "frente")]),
    ("Baterías apilables", [("bateria-apilable", e) for e in "1234"]),
    ("Electsun Link", [("electsun-link", "normal", e) for e in ("en-linea", "vinculando", "sin-internet", "sin-inversor")] + [("electsun-link", "despiece", "en-linea")]),
    ("Junto al inversor", [("electsun-link", "cerca", "en-linea"), ("electsun-link", "instalado", "en-linea")]),
    ("Protecciones, medida y generador", [("medidor", "normal"), ("tablero", "cerrado"), ("tablero", "abierto"), ("generador", "normal")]),
    ("Fuera", [("panel-grupo", "normal"), ("poste", "normal"), ("casa", "normal")]),
    ("Inversores por marca", [(m, "normal") for m in ("luxpower-lxp", "luxpower-sna", "deye-sg05lp1", "deye-sg05lp2-us", "weco-xt", "weco-xts", "huawei-l1", "solis-s6")]),
    ("Baterías por marca", [(m, "normal") for m in ("luxpower-bateria-pared", "luxpower-bateria-rack", "deye-bateria-se-f16", "deye-bateria-rw", "deye-bateria-rack")]),
    ("Baterías por marca", [(m, "normal") for m in ("hinaess-bateria-pie", "hinaess-bateria-pared", "hinaess-bateria-rack", "weco-bateria-16k")]),
]
LIBRES = {"Electsun Link", "Junto al inversor", "Fuera", "Protecciones, medida y generador"}      # tamaños demasiado distintos: cada uno a su alto


def compone(p, e, vista, luz="bien", enciende=True, nivel=.72, dentro=False):
    d = J[p]["estados"][e].get(vista)
    if not d:
        return None, None
    c = d["capas"]
    im = Image.open(f"{SAL}/{p}/{d['archivo']}").convert("RGBA")
    abre = lambda k: Image.open(f"{SAL}/{p}/{c[k]}").convert("RGBA")
    if enciende:
        for k in ("pantalla", "luz-" + luz):
            if k in c:
                im.alpha_composite(abre(k))
        if "interior" in c and dentro:                                 # la ventana al interior tapa la franja y sus luces
            im.alpha_composite(abre("interior"))
        if "carga" in c and (dentro or "interior" not in c):                                               # nivel: recorta la capa entre el suelo y el techo de su zona
            z = [q[1] * im.height for q in d["zonas"]["carga"]]
            q = abre("carga")
            if e == "abierta" and p == "bateria-apilable":
                im.alpha_composite(q)
            else:
                y = round(max(z) - (max(z) - min(z)) * nivel)
                im.alpha_composite(q.crop((0, y, im.width, im.height)), (0, y))
    return im, d["mm_por_px"]


def fila(tit, ls, W, H, fondo, vista, m=40):
    t = (30, 40, 60) if fondo == CLARO else (214, 224, 240)
    L = Image.new("RGB", (W, H + 84), fondo)
    ImageDraw.Draw(L).text((m, 26), tit, fill=t, font=ImageFont.truetype(LETRA, 34))
    X = [compone(l[0], l[1], vista, l[2] if len(l) > 2 else "bien", dentro=len(l) > 3) for l in ls if l[0] in J]
    X = [x for x in X if x[0]]
    if not X:
        return None
    if tit in LIBRES:
        X = [(i, 1000 / i.height) for i, _ in X]
    k = min(H / max(i.height * s for i, s in X), (W - 2 * m) / sum(i.width * s for i, s in X))
    hueco = (W - 2 * m - sum(i.width * s * k for i, s in X)) / (len(X) + 1)
    x = m + hueco
    for i, s in X:
        r = i.resize((max(1, round(i.width * s * k)), max(1, round(i.height * s * k))), Image.LANCZOS)
        L.paste(r, (round(x), 84 + H - r.height), r)
        x += r.width + hueco
    return L


def lamina(fondo, vista, W=2800, H=620):
    F = [f for f in (fila(t, ls, W, H, fondo, vista) for t, ls in FILAS) if f]
    L = Image.new("RGB", (W, sum(f.height for f in F) + 40), fondo)
    y = 0
    for f in F:
        L.paste(f, (0, y))
        y += f.height
    return L


if __name__ == "__main__":
    os.makedirs(sys.argv[1], exist_ok=True)
    for n, c in (("claro", CLARO), ("oscuro", OSCURO)):
        for v in ("tres-cuartos", "frontal"):
            lamina(c, v).save(f"{sys.argv[1]}/coleccion-{n}-{v}.jpg", quality=90)
