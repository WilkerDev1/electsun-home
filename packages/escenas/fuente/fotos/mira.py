"""Lámina rápida de una carpeta de EXR sobre claro y sobre oscuro. python3 mira.py <carpeta> <salida.jpg> [alto]"""
import glob
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import revela as R

d, out = sys.argv[1:3]
filas = []
for f in sorted(glob.glob(d + "/**/base.exr", recursive=True)):
    c = os.path.dirname(f)
    b = R.lee(f)
    lin, a = R.color(b)
    off = np.dstack([R.revela(lin, R.EXPO), a])
    s = R.lee(c + "/sombra.exr")[..., 3] if os.path.exists(c + "/sombra.exr") else a * 0
    ap = R.con_sombra(off, s, R.SOMBRA)
    im = [ap]
    for g in sorted(os.path.basename(x)[:-4] for x in glob.glob(c + "/*.exr")):
        if g in ("base", "sombra") or (g.startswith("luz-") and g != "luz-en-linea"):
            continue
        if os.path.exists(f"{c}/{g}.exr"):
            l = R.lee(f"{c}/{g}.exr")
            im.append(R.capa_luz(lin, a, l[..., :3] / np.maximum(a, 1e-4)[..., None], R.TINTES["bien"] if g.startswith("luz") else R.TINTES["carga"] if g == "carga" else (1, 1, 1), R.EXPO, off))
    import json
    fu = json.load(open(c + '/datos.json')).get('fundido', [])
    im = [R.funde(x, fu) for x in im] if fu else im
    enc = im[0]
    for x in im[1:]:
        enc = R.encima(x, enc)
    for x, fondo in ((im[0], (.955, .965, .98)), (enc, (.035, .05, .09))):
        filas.append(Image.fromarray(((x[..., :3] * x[..., 3:] + np.array(fondo) * (1 - x[..., 3:])).clip(0, 1) * 255).astype(np.uint8)))
h = int(sys.argv[3]) if len(sys.argv) > 3 else max(i.height for i in filas)
filas = [i.resize((round(i.width * h / i.height), h), Image.LANCZOS) for i in filas]
n = 4
F = [filas[i:i + n] for i in range(0, len(filas), n)]
L = Image.new("RGB", (max(sum(i.width for i in f) for f in F), h * len(F)), (90, 90, 90))
for y, f in enumerate(F):
    x = 0
    for i in f:
        L.paste(i, (x, y * h)); x += i.width
L.save(out, quality=92)
