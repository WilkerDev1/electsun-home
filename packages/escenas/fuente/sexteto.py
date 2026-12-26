"""Las seis escenas juntas, de día y de noche, desde los paquetes ya hechos. python3 sexteto.py <salida.png> [telefono]
Con `telefono`, cada una encuadrada como lo hace la aplicación: por la caja del edificio, en 390 de ancho."""
import json
import os
import sys

import numpy as np
from PIL import Image

import revelado as R

S = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salida")
E = ["casa", "villa", "edificio", "comercio", "fabrica", "finca"]
tel = "telefono" in sys.argv
W, H = (390, 420) if tel else (900, 750)
C = 6 if tel else 3
L = Image.new("RGB", (C * W, 12 // C * H))
for i, e in enumerate(E):
    J = json.load(open(f"{S}/{e}/escena.json"))
    f = lambda n, m="RGB": np.asarray(Image.open(f"{S}/{e}/{n}").convert(m), np.float32) / 255
    capas, a = {n: f(c["archivo"]) ** 2 * c["escala"] for n, c in J["capas"].items()}, f(J["alfa"], "L")
    for k, h in enumerate((9.5, 21)):
        p, x = R.pesos(R.dia_de(h))
        im = Image.fromarray((np.clip(R.compone(capas, a, p, x), 0, 1) * 255).astype(np.uint8), "RGBA")
        fondo = Image.fromarray((R.cielo_fondo(R.dia_de(h), W, H) * 255).astype(np.uint8)).convert("RGBA")
        x0, y0, x1, y1 = J["caja"]
        z = min(W * .92 / ((x1 - x0) * 1500), H * .66 / ((y1 - y0) * 1250)) if tel else W / 1500
        im = im.resize((round(1500 * z), round(1250 * z)), Image.LANCZOS)
        o = (round(W / 2 - (x0 + x1) / 2 * im.width), round(H * .93 - y1 * im.height)) if tel else (0, 0)
        fondo.alpha_composite(im.crop((max(0, -o[0]), max(0, -o[1]), im.width, im.height)), (max(0, o[0]), max(0, o[1])))
        L.paste(fondo.convert("RGB"), ((i % C) * W, (i // C + k * (6 // C)) * H))
L.save(sys.argv[1])
