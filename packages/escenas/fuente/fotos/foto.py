"""Estudio de fotos de producto. blender -b -noaudio -P fotos/foto.py -- <pieza[,pieza...]> [--vistas tres-cuartos,frontal]
[--lado 1400] [--muestras 256] [--umbral .01] [--salida carpeta] [--blend carpeta] [--giro 30] [--pasadas base,sombra,...]

Toda la colección comparte cámara (34° a la derecha y 13° arriba; de frente, 4° arriba y con teleobjetivo) y las mismas luces, que se
escalan con el tamaño de la pieza. Cada vista deja en EXR lineal: `base` (apagada), `sombra` (solo la sombra de contacto) y una pasada por
grupo de luz (`luz`, `pantalla`, `carga`), para poder encender cada cosa por separado. Los puntos de anclaje van en datos.json."""
import argparse
import json
import math
import os
import sys
import time

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [AQUI, os.path.dirname(AQUI)]
import bpy
from mathutils import Matrix, Vector

import kit
import taller as TA
import colector

VISTAS = {"tres-cuartos": dict(az=34, el=13, dist=6.2), "frontal": dict(az=0, el=4, dist=16.0)}
GRUPOS = ("luz", "pantalla", "carga")


def abrir():
    s = kit.nueva_escena(1, 1)
    s.view_settings.view_transform, s.view_settings.look = "Standard", "None"
    s.render.film_transparent = True
    return s


def mallas():
    s = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    for i in dg.object_instances:
        o = i.object
        if o.type in ("MESH", "CURVE") and not o.name.startswith("estudio_") and i.show_self:
            yield o, i.matrix_world.copy()


def puntos():
    """Vértices de todo lo visible, en el mundo (los de cada malla, o su caja si son muchísimos)."""
    P = []
    for o, m in mallas():
        me = o.data
        vs = [v.co for v in me.vertices] if len(me.vertices) < 60000 else [Vector(c) for c in o.bound_box]
        P += [m @ v for v in vs]
    return P


def camara(P, v, margen):
    """Encuadre exacto: misma dirección y misma perspectiva relativa para todas; el lado mayor llena la imagen. Devuelve lo que mide."""
    s = bpy.context.scene
    lo, hi = (Vector(f(p[i] for p in P) for i in range(3)) for f in (min, max))
    c, R = (lo + hi) / 2, (hi - lo).length / 2
    a, e = math.radians(v["az"]), math.radians(v["el"])
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    ob = bpy.data.objects.get("estudio_camara") or bpy.data.objects.new("estudio_camara", bpy.data.cameras.new("estudio_camara"))
    if ob.name not in s.collection.objects:
        s.collection.objects.link(ob)
    s.camera = ob
    D = v["dist"] * R
    ob.location, ob.rotation_euler = c + d * D, (-d).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    inv = ob.matrix_world.inverted()
    q = [inv @ p for p in P]
    x, y = [p.x / -p.z for p in q], [p.y / -p.z for p in q]
    izq, der, aba, arr = margen
    t = max(max(x) - min(x), max(y) - min(y))
    x0, x1, y0, y1 = min(x) - izq * t, max(x) + der * t, min(y) - aba * t, max(y) + arr * t
    w, h = x1 - x0, y1 - y0
    g = max(w, h)
    cd = ob.data
    cd.sensor_fit, cd.sensor_width, cd.sensor_height, cd.clip_start, cd.clip_end = "AUTO", 36, 36, D * .02, D * 20
    cd.lens, cd.shift_x, cd.shift_y = 36 / g, (x0 + x1) / 2 / g, (y0 + y1) / 2 / g
    return dict(c=c, R=R, D=D, az=a, w=w / g, h=h / g, metros=g * D)


def proyecta(p, m):
    """Punto del mundo -> fracción de la imagen, origen arriba a la izquierda."""
    from bpy_extras.object_utils import world_to_camera_view
    s = bpy.context.scene
    r = world_to_camera_view(s, s.camera, Vector(p))
    return [round(r.x, 4), round(1 - r.y, 4)]


def luces(m, mesa={}):
    """Mesa de luz, en el giro de la cámara: ventana grande arriba a la izquierda, tira de relleno a la derecha, dos contraluces y cenital."""
    for o in [o for o in bpy.data.objects if o.name.startswith("estudio_l")]:
        bpy.data.objects.remove(o)
    k, c = m["R"], m["c"]
    giro = Matrix.Rotation(m["az"], 4, "Z") @ Matrix.Rotation(-math.radians(m.get("luz_el", 0)), 4, "X")      # por debajo, la mesa de luz baja con la cámara
    L = {   # nombre: posición, mira, tamaño, vatios por R², apertura
        "ventana": ((-2.3, -2.1, 2.3), (0, 0, .15), (1.8, 1.8), 60, None),
        "relleno": ((3.4, -1.5, .5), (0, 0, 0), (.8, 3.4), 17, None),
        "contra_i": ((-2.4, 2.2, .7), (0, 0, 0), (.7, 4.2), 56, None),
        "contra_d": ((2.5, 2.0, .6), (0, 0, 0), (.7, 4.2), 64, None),
        "cenital": ((0, .4, 3.4), (0, 0, 0), (2.6, 1.5), 17, None),
        "rebote": ((.2, -1.9, -2.7), (0, 0, 0), (3.6, 1.6), 9, None),
        "sombra": ((-.25, -.1, 3.4), (0, 0, -.4), (3.0, 3.0), 60, None),
        "sombra_pared": ((-1.2, -3.4, 2.8), (0, 0, 0), (2.6, 2.6), 60, None),
    }
    for n, (p, a, t, w, ap) in L.items():
        q, f = mesa.get(n, (None, 1))                                  # una pieza puede mover o graduar sus luces
        p, w = q or p, w * f
        kit.panel_luz("estudio_l_" + n, c + (giro @ Vector(p)) * k, c + (giro @ Vector(a)) * k, (t[0] * k, t[1] * k), w * k * k * 3.0, (1, .995, .985) if n == "ventana" else (.95, .975, 1) if n.startswith("contra") else (1, 1, 1), apertura=ap)


def brillo(m, v, fuerza, normal=(0, -1, 0)):
    """Reflejo diagonal en los vidrios que miran al frente: una tira de luz puesta justo donde la ve el espejo. No alumbra nada más."""
    for o in [o for o in bpy.data.objects if o.name.startswith("estudio_l_brillo")]:
        bpy.data.objects.remove(o)
    a, e, k = math.radians(v["az"]), math.radians(v["el"]), m["R"]
    d, n = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))), Vector(normal).normalized()
    r = n * (2 * d.dot(n)) - d                                         # hacia dónde ve el espejo; por defecto, una cara que mira a -Y
    der = Vector((0, 0, 1)).cross(r).normalized()
    arr = r.cross(der)
    for i, (dx, w, p) in enumerate(((-.95, 1.05, 1.0), (.55, .22, .55), (1.0, .10, .4))):
        c = m["c"] + r * 4 * k + der * dx * k
        o = kit.panel_luz(f"estudio_l_brillo{i}", c, m["c"], (w * k, 9 * k), fuerza * p * w * 9 * k * k * 3.0, (.93, .97, 1))
        eje = Matrix((der, arr, r)).transposed() @ Matrix.Rotation(math.radians(-24), 3, "Z")
        o.rotation_euler = eje.to_euler()
        o.visible_diffuse = o.visible_transmission = False


def mundo(f):
    """Ambiente gris con un cielo raso claro: da un degradado que reflejar en los vidrios."""
    w = bpy.context.scene.world
    w.use_nodes = True
    nt = w.node_tree
    if not nt.nodes.get("rampa"):
        nt.nodes.clear()
        N, K = nt.nodes.new, nt.links.new
        co, se, ra, bg, o = N("ShaderNodeTexCoord"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeValToRGB"), N("ShaderNodeBackground"), N("ShaderNodeOutputWorld")
        ra.name, bg.name = "rampa", "fondo"
        el = ra.color_ramp.elements
        el[0].position, el[0].color, el[1].position, el[1].color = 0.36, (.16, .165, .175, 1), 0.86, (1, 1, 1, 1)
        e = el.new(.52)
        e.color = (.24, .25, .27, 1)
        mr = N("ShaderNodeMapRange")
        mr.inputs[1].default_value, mr.inputs[2].default_value = -1, 1
        K(co.outputs["Generated"], se.inputs[0]), K(se.outputs[2], mr.inputs[0]), K(mr.outputs[0], ra.inputs[0]), K(ra.outputs[0], bg.inputs[0]), K(bg.outputs[0], o.inputs[0])
    nt.nodes["fondo"].inputs[1].default_value = f


def pasada(n, datos, m):
    """Prepara la escena para una pasada."""
    s = bpy.context.scene
    encendidas = {"base": ("ventana", "relleno", "contra_i", "contra_d", "cenital", "rebote", "brillo0", "brillo1", "brillo2"), "sombra": ("sombra",) if not m["muro"] else ("sombra_pared",)}.get(n, ())
    for o in bpy.data.objects:
        if o.name.startswith("estudio_l_"):
            o.hide_render = o.name[10:] not in encendidas
    mundo({"base": m.get("ambiente", .34), "sombra": 1.0}.get(n, 0))
    est = datos.get("estados_luz", {}).get(n[4:]) if n.startswith("luz-") else None      # un dibujo de luces por estado
    for mt in bpy.data.materials:
        if mt.get("grupo"):
            p = next(x for x in mt.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
            p.inputs["Emission Strength"].default_value = mt["fuerza"] if mt["grupo"] == n.split("-")[0] else 0
            if est and mt.get("estados"):
                next(x for x in mt.node_tree.nodes if x.type == "TEX_IMAGE" and x.name == "estado").image = TA.imagen(est)
    for o in list(bpy.data.objects):
        if o.name == "estudio_apoyo":
            bpy.data.objects.remove(o)
        elif o.type in ("MESH", "EMPTY", "CURVE"):
            o.is_holdout = n == "sombra"
            if o.get("solo"):
                o.hide_render = n not in o["solo"].split(",")
            if o.get("menos"):
                o.hide_render = n in o["menos"].split(",")
    if n == "sombra":
        pl = kit.suelo(60 * m["R"], TA.liso("estudio_suelo", (.8, .8, .8), .9))
        pl.name = "estudio_apoyo"
        if m["muro"]:
            pl.rotation_euler, pl.location = (math.pi / 2, 0, 0), (0, datos.get("muro", 0.0005), 0)
        else:
            pl.location = (0, 0, m["base"])
        pl.is_shadow_catcher = True


def motor(muestras, umbral):
    s = bpy.context.scene
    kit.ajustes("CYCLES", muestras, 1400, 1400, 100, 0, umbral)
    s.render.image_settings.file_format, s.render.image_settings.color_mode, s.render.image_settings.color_depth = "OPEN_EXR", "RGBA", "16"
    s.render.image_settings.exr_codec = "ZIP"
    cy = s.cycles
    cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transmission_bounces, cy.transparent_max_bounces = 10, 4, 6, 8, 16
    cy.sample_clamp_indirect, cy.sample_clamp_direct = 4.0, 0
    s.render.use_persistent_data = True


def main():
    a = argparse.ArgumentParser()
    a.add_argument("piezas"), a.add_argument("--vistas", default=""), a.add_argument("--lado", type=int, default=1400)
    a.add_argument("--muestras", type=int, default=256), a.add_argument("--umbral", type=float, default=.01)
    a.add_argument("--salida", default=os.path.expanduser("~/Proyectos/electsun-home-material/3d/equipos/exr"))
    a.add_argument("--blend", default=""), a.add_argument("--giro", type=int, default=0), a.add_argument("--pasadas", default="")
    a.add_argument("--rehacer", action="store_true"), a.add_argument("--contar", action="store_true")
    o = a.parse_args(sys.argv[sys.argv.index("--") + 1:])
    lista = colector.todas() if o.piezas == "todas" else o.piezas.split(",")
    for pieza in lista:
        t = time.time()
        s = abrir()
        datos = colector.construye(pieza)
        motor(o.muestras, o.umbral)
        bpy.context.view_layer.update()
        P = [Vector(q) for q in datos["marco"]] if datos.get("marco") else puntos()      # `marco`: encuadre fijo para estados que se superponen
        print("CONSTRUIDA", pieza, round(time.time() - t, 1), "s", len(P), "vértices", s.cycles.device, flush=True)
        if o.contar:
            continue
        zmin = min(p.z for p in P)
        grupos = [g for g in GRUPOS if any(mt.get("grupo") == g and mt.users for mt in bpy.data.materials)]
        if datos.get("estados_luz"):
            grupos = [g for g in grupos if g != "luz"] + ["luz-" + e for e in datos["estados_luz"]]
        vistas = {k: dict(v) for k, v in {**VISTAS, **datos.get("extra", {})}.items() if (not o.vistas or k in o.vistas.split(",")) and k in {**datos.get("vistas", VISTAS), **datos.get("extra", {})}}
        if o.giro:
            vistas = {f"giro/{i:02d}": dict(VISTAS["tres-cuartos"], az=360 * i / o.giro) for i in range(o.giro)}
        res = {}
        for vn, v in vistas.items():
            v = dict(v, **datos.get("camara", {}).get(vn, {}))
            fr = vn in ("frontal", "detalle", "inferior")
            colgada = datos["apoyo"] == "pared"
            Q = [Vector(q) for q in datos["marco_frontal"]] if fr and datos.get("marco_frontal") else [Vector(q) for q in datos["marcos"][vn]] if vn in datos.get("marcos", {}) else P
            if o.giro:                                                 # el giro no cambia de encuadre: se ajusta al cilindro que barre la pieza
                cx, cy = datos.get("eje", (0, sum(p.y for p in P) / len(P)))
                r = max(math.hypot(p.x - cx, p.y - cy) for p in P)
                Q = [Vector((cx + r * math.cos(k * math.pi / 12), cy + r * math.sin(k * math.pi / 12), z)) for k in range(24) for z in (zmin, max(p.z for p in P))]
            m = camara(Q, v, datos.get("margen", {}).get(vn) or ((.06, .08, .09, .04) if colgada and fr else (.08, .09, .09, .03)))
            m["frontal"], m["luz_el"] = fr, v["el"] - 13 if v.get("luz_sigue") else 0
            m["muro"], m["base"] = colgada and (fr or datos.get("muro_siempre", False)), zmin - (.03 * m["R"] if colgada and not datos.get("posada") else 0)
            mesa = {**datos.get("mesa", {}), **datos.get("mesas", {}).get(vn, {}), **v.get("mesa", {})}
            m["ambiente"] = mesa.get("ambiente", .34)
            luces(m, mesa)
            for ob in bpy.data.objects:                                # piezas que se quitan en alguna vista
                if ob.get("no_en"):
                    ob.hide_render = vn in ob["no_en"].split(",")
            brillo(m, v, datos.get("brillo", .06), datos.get("espejo", (0, -1, 0)))
            r = s.render
            r.resolution_x, r.resolution_y = max(8, round(o.lado * m["w"])), max(8, round(o.lado * m["h"]))
            bpy.context.view_layer.update()
            res[vn] = dict(ancho=r.resolution_x, alto=r.resolution_y, mm_por_px=round(m["metros"] / o.lado * 1000, 4),
                           anclas={k: proyecta(p, m) for k, p in datos["anclas"].items() if not (isinstance(p, tuple) and p[0] == "no")},
                           zonas={k: [proyecta(p, m) for p in ps] for k, ps in datos.get("zonas", {}).items()}, fundido=datos.get("fundido_vista", {}).get(vn, datos.get("fundido", [])))
            d = os.path.join(o.salida, pieza, vn)
            os.makedirs(d, exist_ok=True)
            json.dump(res[vn], open(os.path.join(d, "datos.json"), "w"), indent=1)
            for n in (o.pasadas.split(",") if o.pasadas else ["base", "sombra"] + ([] if v.get("sin_luz") else grupos)):
                f = os.path.join(d, n + ".exr")
                if os.path.exists(f) and not o.rehacer:
                    continue
                t = time.time()
                pasada(n, datos, m)
                s.cycles.samples = o.muestras if n == "base" else max(64, o.muestras // 2)
                r.filepath = f[:-4] + ".tmp.exr"
                bpy.ops.render.render(write_still=True)
                os.replace(f[:-4] + ".tmp.exr", f)
                print("PASADA", pieza, vn, n, round(time.time() - t, 1), "s", flush=True)
            json.dump({k: v for k, v in datos.items() if k in ("medidas", "catalogo", "nombre", "variante", "tintes", "luces")}, open(os.path.join(o.salida, pieza, "pieza.json"), "w"), indent=1, ensure_ascii=False)
        if o.blend:
            pasada("base", datos, m)
            os.makedirs(o.blend, exist_ok=True)
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(o.blend, pieza + ".blend"), compress=True)
    print("FIN", flush=True)


main()
