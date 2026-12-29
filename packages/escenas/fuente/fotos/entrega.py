"""De los EXR a salida/equipos: WebP de 1400 y 480 px por capa, y equipos.json. python3 entrega.py [pieza...]  (sin nombres: todas las que haya)"""
import glob
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import revela as R

EXR = os.environ.get("EXR") or os.path.expanduser("~/Proyectos/electsun-home-material/3d/equipos/exr")
SAL = os.path.join(AQUI, "..", "..", "salida", "equipos")
# paquete -> estado -> carpeta de EXR. El primer estado es el normal y no lleva prefijo.
PAQ = {
    "inversor-hibrido": {"normal": "inversor-hibrido"},
    "inversor-red": {"normal": "inversor-red"},
    "bateria-pared": {"cerrada": "bateria-pared", "abierta": "bateria-pared-abierta"},
    "bateria-apilable": {"4": "bateria-apilable-4", "1": "bateria-apilable-1", "2": "bateria-apilable-2", "3": "bateria-apilable-3", "abierta": "bateria-apilable-abierta"},
    "panel-bifacial": {"frente": "panel-bifacial", "dorso": "panel-bifacial-dorso"},
    "panel-monofacial": {"frente": "panel-monofacial"},
    "panel-grupo": {"normal": "panel-grupo"},
    "medidor": {"normal": "medidor"},
    "tablero": {"cerrado": "tablero", "abierto": "tablero-abierto"},
    "generador": {"normal": "generador"},
    "electsun-link": {"normal": "electsun-link", "despiece": "electsun-link-despiece", "instalado": "electsun-link-instalado", "cerca": "electsun-link-cerca"},
    "poste": {"normal": "poste"},
    "casa": {"normal": "casa"},
}
MARCAS = ("luxpower-lxp", "luxpower-sna", "deye-sg05lp1", "deye-sg05lp2-us", "weco-xt", "weco-xts", "huawei-l1", "solis-s6",
          "luxpower-bateria-pared", "luxpower-bateria-rack", "deye-bateria-se-f16", "deye-bateria-rw", "deye-bateria-rack",
          "hinaess-bateria-pie", "hinaess-bateria-pared", "hinaess-bateria-rack", "weco-bateria-16k")
PAQ.update({m: {"normal": m} for m in MARCAS})
PAQ["weco-bateria-16k"]["abierta"] = "weco-bateria-16k-abierta"
VENTANA = {"bateria-pared": "cerrada", "weco-bateria-16k": "normal"}      # por dentro se ven a través del frente; el estado que lo lleva
if os.path.exists(f"{EXR}/weco-xts-abierta/tres-cuartos/sombra.exr"):   # `weco-xts-bornes` no se entrega: su interior está sin confirmar
    PAQ["weco-xts"]["abierta"] = "weco-xts-abierta"
CAL = 90


def mascara(pol, w, h, suave=1.2):
    im = Image.new("L", (w * 3, h * 3))
    ImageDraw.Draw(im).polygon([(x * w * 3, y * h * 3) for x, y in pol], fill=255)
    return np.asarray(im.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(suave)), np.float32) / 255


def caja(a):
    y, x = np.where(a > .5)
    h, w = a.shape
    return [round(v, 4) for v in (x.min() / w, y.min() / h, (x.max() + 1) / w, (y.max() + 1) / h)]


def rotulo_encendido(lin, a, l, t, off):
    """Letrero que alumbra una tapa blanca: letras casi blancas y halo del color del estado. Sobre blanco, sumar luz no tiñe; aquí el halo cubre."""
    f = l.max(-1)
    m = np.clip((f - .9) / 5, 0, 1)
    c = R.capa_luz(lin, a, np.minimum(l, 22), t, R.EXPO, off)
    c[..., 3] *= m
    vivo = R.pantalla(np.array([.055 + .75 * x for x in t], np.float32))
    h = np.clip(f / .75, 0, 1) ** .8 * .62 * (a > .5)
    return R.encima(c, np.dstack([np.broadcast_to(vivo, off[..., :3].shape), h]).astype(np.float32))


def vista(d, tintes=None):
    b = R.lee(d + "/base.exr")
    lin, a = R.color(b)
    off = np.dstack([R.revela(lin, R.EXPO), a]).astype(np.float32)
    capas = {}
    for f in sorted(glob.glob(d + "/luz*.exr") + glob.glob(d + "/pantalla.exr") + glob.glob(d + "/carga.exr")):
        g = os.path.basename(f)[:-4]
        if ".tmp" in f:
            continue
        l = R.lee(f)[..., :3] / np.maximum(a, 1e-4)[..., None]
        if g.startswith("luz-"):                                      # un dibujo y un color por estado
            capas[g] = R.capa_luz(lin, a, l, R.TINTES[g[4:]], R.EXPO, off)
            continue
        for n, t in {"luz": tintes or {k: R.TINTES[k] for k in ("bien", "aviso", "falla")}, "pantalla": {"": (1, 1, 1)}, "carga": {"": R.TINTES["carga"], "baja": R.TINTES["carga-baja"]}}[g].items():
            capas[g + ("-" + n if n else "")] = rotulo_encendido(lin, a, l, t, off) if g == "luz" and tintes else R.capa_luz(lin, a, l, t, R.EXPO, off)
    s, dt = R.lee(d + "/sombra.exr")[..., 3], json.load(open(d + "/datos.json"))
    im, fu = R.con_sombra(off, s, R.SOMBRA), dt.get("fundido")
    if fu:
        im, capas = R.funde(im, fu), {k: R.funde(c, fu) for k, c in capas.items()}
    return im, off, capas, dt


def nombre(estado, primero, vn, capa=""):
    return ("" if primero else estado + "-") + vn + ("-" + capa if capa else "") + ".webp"


def velo(borde, w, h):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    q = (x + y * .42) / w
    reflejo = sum(f * np.clip(1 - np.abs(q - c) / a, 0, 1) ** .5 for c, a, f in ((.62, .11, .10), (.80, .03, .07)))
    return np.clip(.16 + .55 * (1 - np.clip((borde - .5) / .5, 0, 1)) + reflejo, 0, .8).astype(np.float32)


def paquete(p, estados):
    d = os.path.join(SAL, p)
    J, peso = {"estados": {}}, 0
    ficha = json.load(open(f"{EXR}/{next(iter(estados.values()))}/pieza.json"))
    T = {e: {v: vista(f"{EXR}/{c}/{v}", ficha.get("tintes")) for v in ("tres-cuartos", "frontal", "inferior") if os.path.exists(f"{EXR}/{c}/{v}/sombra.exr")} for e, c in estados.items()}
    shutil.rmtree(d, ignore_errors=True)
    os.makedirs(d + "/480")
    J.update(nombre=ficha["nombre"], medidas_mm=ficha["medidas"], catalogo=ficha.get("catalogo", {}), **{k: ficha[k] for k in ("variante", "luces") if ficha.get(k)})
    for i, (e, vs) in enumerate(T.items()):
        J["estados"][e] = {}
        for vn, (im, off, capas, dt) in vs.items():
            if p == "weco-bateria-16k" and e == "abierta":            # solo sirve para el velo de la cerrada
                continue
            if VENTANA.get(p) == e:                # ventana al interior: se apoya en la vista abierta, que tiene el mismo encuadre
                ab, aoff, acapas, adt = T["abierta"][vn]
                assert ab.shape == im.shape and adt["mm_por_px"] == dt["mm_por_px"], "la abierta no encaja con la cerrada"
                h, w = off.shape[:2]
                dt["zonas"] = adt["zonas"]
                m = mascara(dt["zonas"]["ventana"], w, h)
                borde = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(w * .016)), np.float32) / 255
                luzb = np.clip((borde - .45) / .5, 0, 1)[..., None] * .62 + .38
                if p == "bateria-pared":
                    capas["interior"], v = np.dstack([aoff[..., :3] * luzb, m]), 0
                else:                                                  # chapa translúcida: un velo de la chapa blanca, más denso hacia el borde y con un reflejo en diagonal
                    v = velo(borde, w, h)
                    capas["interior"] = np.dstack([aoff[..., :3] * (1 - v[..., None]) + off[..., :3] * v[..., None], m])
                for k in ("carga", "carga-baja"):
                    c = acapas[k].copy()
                    c[..., 3] *= m * (1 - v) * (1 if p == "bateria-pared" else mascara(dt["zonas"]["carga"], w, h))      # la app recorta por esa zona: fuera solo hay ruido
                    capas[k] = c
            v = dict(archivo=nombre(e, i == 0, vn), ancho=dt["ancho"], alto=dt["alto"], mm_por_px=dt["mm_por_px"], caja=caja(off[..., 3]), capas={}, anclas=dt["anclas"])
            z = {k: q for k, q in dt["zonas"].items() if k != "ventana"}
            if z:
                v["zonas"] = z
            for k, c in [("", im)] + list(capas.items()):
                f = nombre(e, i == 0, vn, k)
                R.guarda(c, f"{d}/{f}", CAL if not k else 86)
                R.guarda(c, f"{d}/480/{f}", 88, 480)
                if k:
                    v["capas"][k] = f
            J["estados"][e][vn] = v
        if not J["estados"][e]:
            del J["estados"][e]
    g = giro(p, next(iter(estados.values())), d)
    if g:
        J["giro"] = g
    pesos = [sum(os.path.getsize(f) for f in glob.glob(d + q)) for q in ("/*.webp", "/480/*.webp", "/giro/*.webp")]
    print(p, "·", len(glob.glob(d + "/*.webp")), "capas ·", *(f"{x / 1e6:.2f} MB" for x in pesos), flush=True)
    return p, J


def giro(p, carpeta, d, lado=480):
    """Vuelta completa, ya encendida, en fotogramas sueltos del mismo tamaño."""
    F = sorted(glob.glob(f"{EXR}/{carpeta}/giro/*/"))
    if not F or not all(os.path.exists(f + n) for f in F for n in ("base.exr", "sombra.exr", "luz.exr")):
        return None
    os.makedirs(d + "/giro")
    for i, f in enumerate(F):
        im, off, capas, dt = vista(f.rstrip("/"))
        for k in ("pantalla", "luz-bien"):
            if k in capas:
                im = R.encima(capas[k], im)
        w = R.guarda(im, f"{d}/giro/{i:02d}.webp", 84, lado)
    return dict(archivo="giro/{nn}.webp", fotogramas=len(F), grados=round(360 / len(F), 2), ancho=w.width, alto=w.height)


def por_catalogo(P):
    """Cada equipo del catálogo -> la imagen que le toca. `exacta`: la serie es la de la imagen; si no, se le parece o es la genérica."""
    cat = json.load(open(os.path.join(AQUI, "..", "..", "..", "catalog", "data", "equipment.json")))
    ex = {i: p for p, d in P.items() for i in d.get("variante", {}).get("catalogoIds", [])}
    ap = {i: p for p, d in P.items() for i in d.get("variante", {}).get("catalogoIdsAproximados", [])}
    r = {}
    for e in cat:
        i, t, c = e["id"], e["type"], e.get("category", "")
        g = {"inverter": "inversor-red" if "conexión a red" in c else "inversor-hibrido", "battery": "bateria-apilable" if e.get("family") == "Hi" else "bateria-pared", "panel": "panel-bifacial" if "ifacial" in c else "panel-monofacial"}.get(t)
        if g:
            r[i] = dict(pieza=ex.get(i) or ap.get(i) or g, exacta=i in ex, generica=g)
    falta = (set(ex) | set(ap)) - {e["id"] for e in cat}
    assert not falta, f"no están en el catálogo: {falta}"
    return r


def uno(p):
    return paquete(p, PAQ[p])


if __name__ == "__main__":
    quiero = sys.argv[1:] or [p for p, e in PAQ.items() if all(os.path.exists(f"{EXR}/{c}/tres-cuartos/sombra.exr") for c in e.values())]
    f = os.path.join(SAL, "equipos.json")
    os.makedirs(SAL, exist_ok=True)
    J = json.load(open(f)) if os.path.exists(f) else {}
    P = J.get("piezas", {})
    from multiprocessing import Pool
    with Pool(2) as q:
        P.update(dict(q.imap(uno, quiero)))
    J = {"version": 1, "camara": "Misma cámara y misma luz en todas. `mm_por_px` da la escala real a 1400 px para ponerlas juntas en proporción.",
         "orden_capas": ["archivo", "pantalla", "luz-*", "interior", "carga"], "mezcla": "normal", "reducidas": "480/<mismo nombre>", "piezas": {k: P[k] for k in PAQ if k in P}, "porCatalogo": por_catalogo(P)}
    json.dump(J, open(f, "w"), indent=1, ensure_ascii=False)
