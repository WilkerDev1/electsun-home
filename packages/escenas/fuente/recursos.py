"""Baja los recursos CC0 (Poly Haven y ambientCG) a la carpeta de recursos, fuera de git. Uso: python3 recursos.py
Comprueba el MD5 que publica Poly Haven y no repite lo que ya está. Procedencia y licencias, en ../FUENTES.md."""
import concurrent.futures as cf
import hashlib
import io
import json
import os
import shutil
import urllib.request
import zipfile

DEST = os.environ.get("ESCENAS_RECURSOS", os.path.expanduser("~/Proyectos/electsun-home-material/3d/edificios/recursos"))
TEASER = os.path.expanduser("~/render/teaser/assets")
MODELOS = """modern_arm_chair_01 mid_century_lounge_chair modern_coffee_table_01 modern_wooden_cabinet potted_plant_01 potted_plant_02
pachira_aquatica_01 periwinkle_plant shrub_sorrel_01 outdoor_table_chair_set_01 exterior_aircon_unit
anthurium_botany_01 fern_02 shrub_04 calathea_orbifolia_01""".split()
TEXTURAS = "beige_wall_001 beige_wall_002 teak_veneer walnut_veneer clean_pebbles rectangular_paving concrete_wall_008 grass_ground".split()
AMBIENT = ["Travertine009"]
COPIAS = ["modulo/vegetacion"]                  # árboles de Poly Haven ya aligerados para los teasers; solo si están en esta máquina


def abre(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "escenas-render/1.0"}), timeout=60).read()


def baja(url, ruta, md5=None):
    if os.path.exists(ruta):
        return
    d = abre(url)
    if md5 and hashlib.md5(d).hexdigest() != md5:
        raise RuntimeError("MD5 distinto: " + url)
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "wb") as f:
        f.write(d)


def trabajos(n):
    f = json.loads(abre("https://api.polyhaven.com/files/" + n))
    if n in TEXTURAS:
        return [(f[k]["2k"]["jpg"]["url"], f"{DEST}/{n}/{n}_{s}.jpg", f[k]["2k"]["jpg"]["md5"])
                for k, s in (("Diffuse", "col"), ("nor_gl", "nor"), ("Rough", "rug")) if k in f]
    b = f["blend"]["1k"]["blend"]
    return [(b["url"], f"{DEST}/{n}/{n}.blend", b["md5"])] + [(v["url"], f"{DEST}/{n}/{r}", v["md5"]) for r, v in b["include"].items()]


if __name__ == "__main__":
    os.makedirs(DEST, exist_ok=True)
    with cf.ThreadPoolExecutor(12) as ex:
        todo = [t for l in ex.map(trabajos, MODELOS + TEXTURAS) for t in l]
        list(ex.map(lambda t: baja(*t), todo))
    for n in AMBIENT:
        if not os.path.isdir(f"{DEST}/{n}"):
            zipfile.ZipFile(io.BytesIO(abre(f"https://ambientcg.com/get?file={n}_2K-JPG.zip"))).extractall(f"{DEST}/{n}")
    for c in COPIAS:
        o, d = f"{TEASER}/{c}", f"{DEST}/{os.path.basename(c)}"
        if not os.path.exists(d) and os.path.exists(o):
            (shutil.copytree if os.path.isdir(o) else shutil.copy)(o, d)
    print("listo", DEST)
