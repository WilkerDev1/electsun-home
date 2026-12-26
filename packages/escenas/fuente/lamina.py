"""Láminas de revisión desde los EXR. python3 lamina.py <carpeta> <salida.png> <hora,hora,...> [columnas] [ancho de cada una] [marco]"""
import os
import sys

import numpy as np
from PIL import Image

import revelado as R

d, out, horas = sys.argv[1], sys.argv[2], [float(x) for x in sys.argv[3].split(",")]
cols = int(sys.argv[4]) if len(sys.argv) > 4 else min(3, len(horas))
an = int(sys.argv[5]) if len(sys.argv) > 5 else 0
capas, _ = R.carga(d)
if os.path.basename(d.rstrip("/")) == "hibrido":
    R.pega(capas, d)
capas.pop("prof", None)
capas, alfa = R.funde(capas, "marco" not in sys.argv)
h, w = alfa.shape
W = []
for x in horas:
    q = R.dia_de(x)
    p, e = R.pesos(q)
    im = Image.fromarray((np.clip(R.compone(capas, alfa, p, e, R.cielo_fondo(q, w, h)), 0, 1) * 255 + .5).astype(np.uint8))
    W.append(im.resize((an, round(an * h / w)), Image.LANCZOS) if an else im)
w, h = W[0].size
L = Image.new("RGB", (cols * w, -(-len(W) // cols) * h))
for i, im in enumerate(W):
    L.paste(im, ((i % cols) * w, (i // cols) * h))
L.save(out)
if "marco" in sys.argv:                                               # recorridos de energía sobre el recorte, para revisarlos
    import json

    from PIL import ImageDraw
    J, rec = json.load(open(d + "/datos.json")), d + "/recorte.json"
    x0, y0, x1, y1 = json.load(open(rec)) if os.path.exists(rec) else (0, 0, 1, 1)
    g, P = ImageDraw.Draw(L), lambda q: ((q[0] - x0) / (x1 - x0) * w, (q[1] - y0) / (y1 - y0) * h)
    for k in ("caja", "equipos"):
        g.rectangle([*P(J[k][:2]), *P(J[k][2:])], outline="#ffffff", width=1)
    g.line([P(q) for q in J["techo"]], fill="#ff2020", width=2)
    for (k, f), c in zip(J["flujos"].items(), ("#F7A230", "#31B6EF", "#ff5cc8", "#7CFC00")):
        for t in f["tramos"]:
            p = [P(q) for q in t["puntos"]]
            g.line(p, fill=c, width=2 if t["oculto"] else 5)
    L.save(out)
