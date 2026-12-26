"""Renderiza las capas de una escena. blender -b -noaudio -P render.py -- <escena> [--capas sol3,cielo | todas] [--escala 100]
[--muestras 256] [--umbral .01] [--salida carpeta] [--variante hibrido] [--recorte x0,y0,x1,y1] [--maqueta] [--blend ruta] [--datos] [--suma nombre=capa+capa]"""
import argparse
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import estudio as E

a = argparse.ArgumentParser()
a.add_argument("escena"), a.add_argument("--capas", default="todas"), a.add_argument("--escala", type=int, default=100)
a.add_argument("--muestras", type=int, default=256), a.add_argument("--umbral", type=float, default=.01)
a.add_argument("--salida", default=os.path.expanduser("~/Proyectos/electsun-home-material/3d/edificios/exr"))
a.add_argument("--variante", default="hibrido"), a.add_argument("--recorte", default=""), a.add_argument("--maqueta", action="store_true")
a.add_argument("--blend", default=""), a.add_argument("--carpeta", default=""), a.add_argument("--datos", action="store_true"), a.add_argument("--suma", action="append", default=[])
a.add_argument("--cpu", action="store_true")
o = a.parse_args(sys.argv[sys.argv.index("--") + 1:])
t = time.time()
m, datos = E.abrir(o.escena, o.maqueta)
E.ajustes(o.muestras, o.escala, o.umbral, o.cpu)
E.variante(o.variante)
if o.maqueta:
    E.disolver(m.ESCENA)
s = bpy.context.scene
print("CONSTRUIDA", round(time.time() - t, 1), "s", len(s.objects), "objetos", s.cycles.device, flush=True)
d = os.path.join(o.salida, o.escena, o.carpeta or o.variante)
os.makedirs(d, exist_ok=True)
if o.datos:
    an, fl = E.anclar(datos, o.escena, m.ESCENA)
    med = E.medidas(datos["raiz"])
    json.dump(dict(anclajes=an, flujos=fl, metros=round(2 * E.PROF * m.ESCENA["ancho"], 1), **med), open(os.path.join(d, "datos.json"), "w"), indent=1)
if o.blend:
    os.makedirs(os.path.dirname(o.blend), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=o.blend, compress=True)
if o.recorte:
    x0, y0, x1, y1 = E.recorte_equipos() if o.recorte == "auto" else E.zona_detalle(E.medidas(datos["raiz"])["equipos"]) if o.recorte == "equipos" else map(float, o.recorte.split(","))
    json.dump([x0, y0, x1, y1], open(os.path.join(d, "recorte.json"), "w"))
    r = s.render
    r.use_border, r.use_crop_to_border = True, True
    e = 1e-5                                                          # Blender trunca: sin esto, a veces falta una fila
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 + e, min(1, x1 + e), 1 - y1 + e, min(1, 1 - y0 + e)
tareas = [("mascara", []), ("prof", [])] + [(c, [c]) for c in (E.CAPAS if o.capas == "todas" else [c for c in o.capas.split(",") if c])]
tareas += [(x.split("=")[0], x.split("=")[1].split("+")) for x in o.suma]
vl = s.view_layers[0]
for i, (n, cs) in enumerate(tareas):
    f = os.path.join(d, n + ".exr")
    if os.path.exists(f):
        continue
    t = time.time()
    E.capa(cs)
    dat = n in ("mascara", "prof")
    E.dato(n if dat else None)
    s.cycles.samples, s.cycles.use_denoising = (96, False) if dat else (o.muestras, True)
    s.render.filepath = f[:-4] + ".tmp.exr"
    bpy.ops.render.render(write_still=True)
    os.replace(f[:-4] + ".tmp.exr", f)
    print("CAPA", n, round(time.time() - t, 1), "s", flush=True)
print("FIN", flush=True)
