"""Paquete de escena PROVISIONAL a partir de los dos renders de prueba, mientras packages/escenas no entregue los suyos.
python3 herramientas/paquete-prueba.py [carpeta de los PNG]   ->  public/escenas/prueba y assets/escenas"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../packages/escenas/fuente"))
import revelado as R

src = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Proyectos/electsun-home-material/3d/pruebas")
raiz = os.path.join(os.path.dirname(__file__), "..")
sal, fijas = os.path.join(raiz, "public/escenas/prueba"), os.path.join(raiz, "assets/escenas")
os.makedirs(sal, exist_ok=True); os.makedirs(fijas, exist_ok=True)
W, H = 1536, 1152
lee = lambda n: np.asarray(Image.open(f"{src}/cycles-cpu-iso-{n}-2048.png").convert("RGB").resize((W, H), Image.LANCZOS), np.float64) / 255

# Los PNG ya están revelados: se deshace AgX (los de Blender y los nuestros no son idénticos, pero basta para probar).
x = np.linspace(0, 1, 4096); x2 = x * x; x4 = x2 * x2
curva = np.maximum.accumulate(15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + .4298*x2 + .1191*x - .00232)
def lineal(p):
    v = np.interp(np.clip(p @ R.A.T, 0, 1), curva, x)
    return np.maximum(2 ** (v * (4.026069 + 12.47393) - 12.47393) @ R.AI.T, 0)
dia, noche = lineal(lee("dia")), lineal(lee("noche"))
gris = dia.mean(-1, keepdims=True)
cielo = (dia * .55 + gris * .45) * .30 * [.84, .98, 1.18]
capas = {
    "sol": np.maximum(dia * [1.10, 1.0, .88] - cielo * .5, 0) * 1.25,
    "cielo": cielo * 1.15,
    "crepusculo": (dia * .5 + gris * .5) * .11 * [.86, .86, 1.16],
    "noche": gris ** .62 * .062 * [.50, .78, 1.45],
    "exterior": np.maximum(noche - gris * .004, 0) * [1.10, .95, .74] * 1.15,
}

# Alfa: la casa recortada contra el cielo y el suelo que se disuelve.
k = W / 960
def poli(pts, ss=3):
    m = Image.new("L", (W * ss, H * ss)); ImageDraw.Draw(m).polygon([(a * k * ss, b * k * ss) for a, b in pts], fill=255)
    return np.asarray(m.resize((W, H), Image.LANCZOS), np.float64) / 255
casa = poli([(62, 101), (563, 34), (755, 266), (702, 284), (702, 478), (560, 520), (400, 565), (226, 600), (40, 640), (40, 398), (220, 366)])
cielo_libre = poli([(-9, -9), (563, -9), (563, 34), (62, 101), (221, 365), (-9, 403)])
suelo = poli([(-9, 403), (221, 365), (702, 300), (760, 262), (969, 330), (969, 729), (-9, 729)])
difuso = lambda m, r: np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r * k)), np.float64) / 255
s = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
yy, xx = np.mgrid[0:H, 0:W] / k
alfa = np.maximum(casa, s(.02, .5, difuso(casa, 62)) * suelo * .96)
alfa *= (1 - cielo_libre) * np.maximum(casa, s(255, 330, yy))
alfa *= s(0, 150, xx) * (1 - s(800, 950, xx)) * (1 - s(600, 712, yy))
prof = difuso(np.clip(.25 + .75 * (yy / 720), 0, 1) * .6 + casa * .25, 9)

pesos = {}
for n, c in capas.items():
    esc = float(np.percentile(c, 99.95)); pesos[n] = esc
    Image.fromarray((np.sqrt(np.clip(c * alfa[..., None] / esc, 0, 1)) * 255 + .5).astype(np.uint8)).save(f"{sal}/{n}.webp", quality=84, method=6)
gris8 = lambda m, n: Image.fromarray((np.clip(m, 0, 1) * 255 + .5).astype(np.uint8)).save(f"{sal}/{n}.webp", quality=90, method=6)
gris8(alfa, "alfa"); gris8(prof, "profundidad")

r = lambda pts: {"tramos": [{"oculto": False, "puntos": [[round(a / 2048, 4), round(b / 1536, 4), 0] for a, b in pts]}]}
flujos = {
    "paneles_inversor": r([(512, 690), (512, 1000), (1012, 886), (1028, 862), (1028, 828)]),
    "bateria_inversor": r([(1000, 985), (1012, 940), (1040, 892), (1040, 830)]),
    "inversor_casa": r([(1050, 878), (1228, 846), (1270, 834), (1290, 815), (1292, 795)]),
    "red_inversor": r([(1426, 1036), (1426, 742), (1410, 712), (1330, 732)]),
}
tinte = {"sol0": [1.25, .62, .30], "sol1": [1.12, .86, .62], "sol2": [1.03, .97, .88], "sol3": [1, 1, 1], "sol4": [1.03, .97, .88], "sol5": [1.14, .84, .58], "sol6": [1.28, .58, .26]}
# El sol sale del render ya con su fuerza: la curva se escala para que el mediodía quede como el original.
curva = [[f[0], round(f[1] / 1.2, 3), round(min(1, f[2] * 2.05), 3), *f[3:7], round(f[7] * .84, 3)] for f in map(list, R.CURVA)]
paquete = {
    "id": "prueba", "ancho": W, "alto": H, "alfa": "alfa.webp", "profundidad": {"archivo": "profundidad.webp"}, "variantes": {"hibrido": {}},
    "capas": {**{n: {"archivo": "sol.webp", "escala": pesos["sol"], "tinte": t} for n, t in tinte.items()}, **{n: {"archivo": f"{n}.webp", "escala": e} for n, e in pesos.items() if n != "sol"}},
    "anclajes": {k: {"x": x, "y": y} for k, (x, y) in {"paneles": (.40, .24), "inversor": (.502, .50), "bateria": (.50, .67), "casa": (.632, .48), "red": (.70, .67)}.items()},
    "flujos": flujos, "curva": curva,
}
os.path.exists(f"{sal}/aux.webp") and os.remove(f"{sal}/aux.webp")
json.dump(paquete, open(f"{sal}/escena.json", "w"), ensure_ascii=False, indent=1)

# Respaldo sin WebGL: dos imágenes ya reveladas.
for n, w, e in (("dia", {"sol": 1, "cielo": .95}, .80), ("noche", {"noche": 1, "exterior": 1}, 1.0)):
    c = R.agx(sum(capas[q] * p for q, p in w.items()) * e)
    im = Image.fromarray((np.clip(np.dstack([c, alfa]), 0, 1) * 255 + .5).astype(np.uint8))
    im.resize((1024, 768), Image.LANCZOS).save(f"{fijas}/prueba-{n}.webp", quality=82, method=6)
