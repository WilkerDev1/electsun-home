"""Láminas de revisión desde los EXR. python3 lamina.py <carpeta> <salida.png> <hora,hora,...> [columnas] [ancho de cada una]"""
import glob
import os
import sys

import numpy as np
from PIL import Image

import revelado as R

d, out, horas = sys.argv[1], sys.argv[2], [float(x) for x in sys.argv[3].split(",")]
cols = int(sys.argv[4]) if len(sys.argv) > 4 else min(3, len(horas))
an = int(sys.argv[5]) if len(sys.argv) > 5 else 0
capas = {os.path.basename(f)[:-4]: R.lee(f) for f in glob.glob(d + "/*.exr") if ".tmp" not in f and "prof" not in f}
capas, alfa = R.funde(capas)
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
