"""Estudio común de los edificios: cámara, luces por capas, materiales, vegetación, equipos y exportador.

Ejes: metros, Z arriba, la fachada mira a -Y y la cámara está delante y a la derecha. La fachada mira al sur-suroeste (198°), así
que la mañana ilumina el costado derecho y la tarde barre el frente. Cada edificio es un archivo con ESCENA (encuadre) y construir().

Las luces no se mezclan aquí: cada capa se renderiza sola y la aplicación las suma en lineal.
"""
import json
import math
import os
import random
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)
import bmesh
import bpy
import kit
import numpy as np
from mathutils import Matrix, Quaternion, Vector, noise

REC = os.environ.get("ESCENAS_RECURSOS", os.path.expanduser("~/Proyectos/electsun-home-material/3d/edificios/recursos"))
ANCHO, ALTO = 1500, 1250
CAM_AZ, CAM_EL, LENTE = math.radians(35), math.radians(19.0), 100.0     # misma cámara en las seis escenas
RUMBO = 198.0                                                             # hacia dónde mira la fachada
PROF = 14.0 / 20.2                                                         # metros a cada lado del centro que cubre el mapa de profundidad, por metro de ancho
LAT = math.radians(18.48)                                                 # Santo Domingo
CALIDA, CALIDA2 = (1.0, 0.54, 0.22), (1.0, 0.64, 0.33)


# ================================================================== nodos ====
class N:
    """Atajos para escribir materiales por nodos."""

    def __init__(s, nt):
        s.nt = nt

    def n(s, tipo, **k):
        x = s.nt.nodes.new("ShaderNode" + tipo)
        for a, v in k.items():
            e = x.inputs.get(a.replace("_", " "))
            if e is None:
                setattr(x, a, v)
            else:
                s.pon(e, v)
        return x

    def pon(s, e, v):
        if isinstance(v, bpy.types.NodeSocket):
            s.nt.links.new(v, e)
        elif isinstance(v, tuple) and len(v) == 3 and e.type == "RGBA":
            e.default_value = (*v, 1)
        else:
            e.default_value = v

    def op(s, t, *a):
        x = s.nt.nodes.new("ShaderNodeMath")
        x.operation = t
        for i, v in enumerate(a):
            s.pon(x.inputs[i], v)
        return x.outputs[0]

    def pos(s):
        return s.n("NewGeometry").outputs["Position"]

    def xyz(s, v):
        return s.n("SeparateXYZ", Vector=v).outputs

    def ruido(s, v, esc, det=4.0, rug=0.5, estira=(1, 1, 1)):
        if estira != (1, 1, 1):
            v = s.n("Mapping", Vector=v, Scale=estira).outputs[0]
        return s.n("TexNoise", Vector=v, Scale=esc, Detail=det, Roughness=rug).outputs[0]

    def rango(s, v, a, b, c=0.0, d=1.0, suave=True):
        x = s.n("MapRange", Value=v)
        x.interpolation_type = "SMOOTHSTEP" if suave else "LINEAR"
        for k, q in (("From Min", a), ("From Max", b), ("To Min", c), ("To Max", d)):
            x.inputs[k].default_value = q
        return x.outputs[0]

    def mez(s, f, a, b, modo="MIX"):
        x = s.nt.nodes.new("ShaderNodeMix")
        x.data_type, x.blend_type = "RGBA", modo
        s.pon(x.inputs[0], f), s.pon(x.inputs[6], a), s.pon(x.inputs[7], b)
        return x.outputs[2]

    def por(s, col, k):
        """Color por escalar."""
        g = s.n("CombineColor", Red=k, Green=k, Blue=k).outputs[0]
        return s.mez(1.0, col, g, "MULTIPLY")

    def tex(s, ruta, vec, datos=False, caja=True, ext="REPEAT"):
        x = s.n("TexImage", image=imagen(ruta, datos), extension=ext)
        if caja:
            x.projection, x.projection_blend = "BOX", 0.12
        s.pon(x.inputs[0], vec)
        return x

    def gris(s, c):
        return s.n("RGBToBW", Color=c).outputs[0]


def imagen(ruta, datos=False):
    n = os.path.basename(ruta)
    im = bpy.data.images.get(n)
    if im is None:
        im = bpy.data.images.load(os.path.join(REC, ruta))
        im.name = n
        if datos:
            im.colorspace_settings.name = "Non-Color"
    return im


def mat(nombre):
    """(material, N, principled) nuevo, o (material, None, None) si ya existe."""
    m = bpy.data.materials.get(nombre)
    if m:
        return m, None, None
    m, nt, p = kit._mat(nombre)
    return m, N(nt), p


def sal(m):
    return next(n for n in m.node_tree.nodes if n.type == "OUTPUT_MATERIAL")


# ============================================================= materiales ====
def liso(nombre, color, rug=0.5, metal=0.0, var=0.05, esc=5.0, barniz=0.0):
    return kit.material("S_" + nombre, color, metal=metal, rugosidad=rug, variacion=var, escala=esc, barniz=barniz)


def estuco(nombre="estuco", color=(0.66, 0.605, 0.52), suelo=0.0, sucio=1.0):
    """Empañete fino pintado a la cal: nube muy suave, grano de llana y salpicadura al pie."""
    m, g, p = mat("S_" + nombre)
    if g is None:
        return m
    P = g.pos()
    t = g.gris(g.tex("beige_wall_001/beige_wall_001_col.jpg", g.n("Mapping", Vector=P, Scale=(.55, .55, .55)).outputs[0]).outputs[0])
    k = g.rango(t, 0.30, 0.62, 0.92, 1.06, False)
    k = g.op("MULTIPLY", k, g.rango(g.ruido(P, 0.55, 5, 0.6), 0.3, 0.7, 0.93, 1.05))
    k = g.op("MULTIPLY", k, g.rango(g.ruido(P, 2.2, 5, 0.65, (1, 1, 0.12)), 0.35, 0.75, 1.03, 0.95))
    z = g.op("ADD", g.xyz(P)["Z"], g.op("MULTIPLY", g.ruido(P, 3.0, 4), -0.35))
    pie = g.rango(z, suelo - 0.15, suelo + 0.30, 0.20 * sucio, 0.0)
    c = g.mez(pie, g.por(color, k), (color[0] * .52, color[1] * .47, color[2] * .40))
    g.pon(p.inputs["Base Color"], c)
    p.inputs["Roughness"].default_value = 0.82
    p.inputs["Specular IOR Level"].default_value = 0.35
    h = g.op("ADD", g.op("MULTIPLY", g.ruido(P, 26, 4, 0.6), 0.6), g.op("MULTIPLY", g.ruido(P, 5, 3), 0.6))
    g.pon(p.inputs["Normal"], g.n("Bump", Strength=0.35, Distance=0.004, Height=h).outputs[0])
    return m


def coralina(nombre="coralina", base=(0.62, 0.535, 0.415), pw=0.90, ph=0.45, eje="X", z0=0.0, junta=0.006, u0=0.0):
    """Piedra coralina aserrada en placas a junta corrida: tono propio por placa, poros y vetas horizontales de fósil."""
    m, g, p = mat("S_" + nombre)
    if g is None:
        return m
    P = g.pos()
    s = g.xyz(P)
    if eje == "XY":
        u, v = g.op("ADD", s["X"], 50 * pw + u0), g.op("ADD", s["Y"], 50 * ph)
    else:
        u, v = g.op("ADD", s[eje], 50 * pw + u0), g.op("SUBTRACT", s["Z"], z0 - 10 * ph)
    fila = g.op("FLOOR", g.op("DIVIDE", v, ph))
    u = g.op("ADD", u, g.op("MULTIPLY", g.op("MODULO", fila, 2.0), pw / 2))
    col = g.op("FLOOR", g.op("DIVIDE", u, pw))
    al = g.n("TexWhiteNoise", noise_dimensions="3D", Vector=g.n("CombineXYZ", X=col, Y=fila).outputs[0])

    def borde(q, l):
        f = g.op("FRACT", g.op("DIVIDE", q, l))
        return g.op("MULTIPLY", g.op("MINIMUM", f, g.op("SUBTRACT", 1.0, f)), l)
    d = g.op("MINIMUM", borde(u, pw), borde(v, ph))
    jun = g.rango(d, junta * 0.45, junta, 1.0, 0.0)
    desp = g.n("VectorMath", operation="MULTIPLY_ADD")
    g.pon(desp.inputs[0], al.outputs["Color"])
    desp.inputs[1].default_value = (7, 7, 7)
    g.pon(desp.inputs[2], P)
    Q = desp.outputs[0]
    t = g.gris(g.tex("Travertine009/Travertine009_2K-JPG_Color.jpg", g.n("Mapping", Vector=Q, Scale=(.8, .8, .8)).outputs[0]).outputs[0])
    k = g.op("MULTIPLY", g.rango(t, 0.45, 0.85, 0.80, 1.06, False), g.rango(al.outputs["Value"], 0, 1, 0.86, 1.08, False))
    k = g.op("MULTIPLY", k, g.rango(g.ruido(Q, 9, 6, 0.7), 0.3, 0.7, 0.88, 1.08))
    por1 = g.n("TexVoronoi", Vector=g.n("Mapping", Vector=Q, Scale=(1, 1, 1.7)).outputs[0], Scale=38.0).outputs["Distance"]
    por2 = g.ruido(Q, 5, 3)
    poro = g.op("MULTIPLY", g.rango(por1, 0.10, 0.24, 1.0, 0.0), g.rango(por2, 0.48, 0.62))
    c = g.mez(g.op("MULTIPLY", poro, 0.55), g.por(base, k), (base[0] * .38, base[1] * .34, base[2] * .28))
    c = g.mez(g.op("MULTIPLY", jun, 0.75), c, (base[0] * .30, base[1] * .27, base[2] * .23))
    g.pon(p.inputs["Base Color"], c)
    g.pon(p.inputs["Roughness"], g.rango(t, 0.4, 0.9, 0.72, 0.55))
    h = g.op("SUBTRACT", g.op("MULTIPLY", g.ruido(Q, 30, 5, 0.65), 0.25), g.op("ADD", poro, g.op("MULTIPLY", jun, 1.6)))
    g.pon(p.inputs["Normal"], g.n("Bump", Strength=0.55, Distance=0.006, Height=h).outputs[0])
    return m


def losas(nombre, base, pu, pv, junta=0.008, rug=(0.35, 0.6), rot=0.0, claro=0.10):
    """Pavimento de losas grandes (planta XY) de piedra apomazada."""
    m, g, p = mat("S_" + nombre)
    if g is None:
        return m
    P = g.n("Mapping", Vector=g.pos(), Rotation=(0, 0, rot)).outputs[0]
    s = g.xyz(P)
    u, v = g.op("ADD", s["X"], 40 * pu), g.op("ADD", s["Y"], 40 * pv)
    cu, cv = g.op("FLOOR", g.op("DIVIDE", u, pu)), g.op("FLOOR", g.op("DIVIDE", v, pv))
    al = g.n("TexWhiteNoise", noise_dimensions="3D", Vector=g.n("CombineXYZ", X=cu, Y=cv).outputs[0])
    borde = lambda q, l: g.op("MULTIPLY", g.op("SUBTRACT", 0.5, g.op("ABSOLUTE", g.op("SUBTRACT", g.op("FRACT", g.op("DIVIDE", q, l)), 0.5))), l)
    jun = g.rango(g.op("MINIMUM", borde(u, pu), borde(v, pv)), junta * .4, junta, 1.0, 0.0)
    t = g.gris(g.tex("Travertine009/Travertine009_2K-JPG_Color.jpg", g.n("Mapping", Vector=P, Scale=(.6, .6, .6)).outputs[0]).outputs[0])
    k = g.op("MULTIPLY", g.rango(t, 0.45, 0.85, 0.86, 1.05, False), g.rango(al.outputs["Value"], 0, 1, 1 - claro, 1 + claro * .6, False))
    k = g.op("MULTIPLY", k, g.rango(g.ruido(P, 1.1, 5, 0.6), 0.3, 0.7, 0.92, 1.05))
    g.pon(p.inputs["Base Color"], g.mez(g.op("MULTIPLY", jun, .7), g.por(base, k), tuple(c * .28 for c in base)))
    g.pon(p.inputs["Roughness"], g.rango(g.ruido(P, 2.5, 5), 0.3, 0.7, *rug))
    h = g.op("SUBTRACT", g.op("MULTIPLY", g.ruido(P, 40, 4), 0.12), jun)
    g.pon(p.inputs["Normal"], g.n("Bump", Strength=0.4, Distance=0.004, Height=h).outputs[0])
    return m


def hormigon(nombre="hormigon", color=(0.40, 0.385, 0.36), media=0.245, contraste=0.8, rug=0.75):
    m, g, p = mat("S_" + nombre)
    if g is None:
        return m
    P = g.pos()
    t = g.gris(g.tex("concrete_wall_008/concrete_wall_008_col.jpg", g.n("Mapping", Vector=P, Scale=(.24, .24, .24)).outputs[0]).outputs[0])
    k = g.op("POWER", g.op("DIVIDE", t, media), contraste)
    k = g.op("MULTIPLY", k, g.rango(g.ruido(P, 1.3, 5), 0.3, 0.7, 0.92, 1.06))
    g.pon(p.inputs["Base Color"], g.por(color, k))
    p.inputs["Roughness"].default_value = rug
    g.pon(p.inputs["Normal"], g.n("Bump", Strength=0.3, Distance=0.004, Height=g.op("ADD", t, g.op("MULTIPLY", g.ruido(P, 40, 4), .15))).outputs[0])
    return m


def madera(nombre="teca", eje="Z", tono=(0.36, 0.195, 0.095), rug=0.5, tabla=0.0):
    """Teca aceitada con la veta a lo largo de `eje`. Cada pieza suelta tiene su tono por el atributo de isla."""
    m, g, p = mat(f"S_{nombre}_{eje}")
    if g is None:
        return m
    P = g.pos()
    geo = g.n("NewGeometry")
    az = geo.outputs["Random Per Island"]
    giro = dict(Z=(0, 1.5708, 0), X=(0, 0, 0), Y=(0, 0, 1.5708))[eje]
    off = g.n("VectorMath", operation="ADD")
    g.pon(off.inputs[0], P), g.pon(off.inputs[1], g.n("CombineXYZ", X=g.op("MULTIPLY", az, 9.0), Y=g.op("MULTIPLY", az, 5.0), Z=g.op("MULTIPLY", az, 3.0)).outputs[0])
    V = g.n("Mapping", Vector=off.outputs[0], Rotation=giro, Scale=(.9, .9, .9)).outputs[0]
    t = g.gris(g.tex("teak_veneer/teak_veneer_col.jpg", V).outputs[0])
    est = dict(Z=(1, 1, .04), X=(.04, 1, 1), Y=(1, .04, 1))[eje]
    k = g.op("MULTIPLY", g.rango(t, 0.18, 0.55, 0.72, 1.18, False), g.rango(g.ruido(off.outputs[0], 34, 4, 0.6, est), 0.3, 0.7, 0.86, 1.10))
    k = g.op("MULTIPLY", k, g.rango(az, 0, 1, 0.80, 1.16, False))
    g.pon(p.inputs["Base Color"], g.por(tono, k))
    p.inputs["Roughness"].default_value = rug
    g.pon(p.inputs["Normal"], g.n("Bump", Strength=0.25, Distance=0.002, Height=g.ruido(off.outputs[0], 60, 4, 0.6, est)).outputs[0])
    return m


def vidrio(nombre="vidrio", tinte=(0.80, 0.85, 0.84), refl=1.0):
    """Vidrio de una hoja: deja ver el interior de verdad y refleja el cielo según el ángulo."""
    m = bpy.data.materials.get("S_" + nombre)
    if m:
        return m
    m, nt, p = kit._mat("S_" + nombre)
    g = N(nt)
    nt.nodes.remove(p)
    P = g.pos()
    bu = g.n("Bump", Strength=0.02, Distance=0.02, Height=g.ruido(P, 0.9, 2)).outputs[0]       # las hojas nunca son planas del todo
    fr = g.op("MULTIPLY", g.op("MINIMUM", g.op("MULTIPLY", g.n("Fresnel", IOR=1.5, Normal=bu).outputs[0], 1.7), 1.0), refl)
    mx = g.n("MixShader")
    g.pon(mx.inputs[0], fr)
    g.pon(mx.inputs[1], g.n("BsdfTransparent", Color=(*tinte, 1)).outputs[0])
    g.pon(mx.inputs[2], g.n("BsdfAnisotropic", Roughness=0.01, Normal=bu).outputs[0])
    nt.links.new(mx.outputs[0], sal(m).inputs[0])
    return m


def agua(nombre="agua", fondo=(0.030, 0.085, 0.085), onda=0.10, focos=(), brillo=.55):
    """Lámina de agua sobre fondo oscuro de gresite: reflejo limpio con una onda mínima."""
    m, g, p = mat("S_" + nombre)
    if g is None:
        return m
    P = g.pos()
    t = 0.05
    s = g.xyz(P)
    f = lambda q: g.op("ABSOLUTE", g.op("SUBTRACT", g.op("FRACT", g.op("DIVIDE", g.op("ADD", q, 50.0), t)), .5))
    jun = g.op("GREATER_THAN", g.op("MAXIMUM", f(s["X"]), f(s["Y"])), 0.46)
    k = g.op("MULTIPLY", g.rango(g.ruido(P, 1.0, 3), .3, .7, .8, 1.2), g.op("SUBTRACT", 1.0, g.op("MULTIPLY", jun, .35)))
    g.pon(p.inputs["Base Color"], g.por(fondo, k))
    p.inputs["Roughness"].default_value = 0.012
    p.inputs["IOR"].default_value = 1.5
    h = g.op("ADD", g.ruido(P, 1.6, 2), g.op("MULTIPLY", g.ruido(P, 6.0, 2), 0.25))
    g.pon(p.inputs["Normal"], g.n("Bump", Strength=onda, Distance=0.05, Height=h).outputs[0])
    if focos:                                                          # luz sumergida: halos turquesa que decaen, con la red de cáusticas
        q = None
        for x, y in focos:
            r = g.op("SQRT", g.op("ADD", g.op("POWER", g.op("ABSOLUTE", g.op("SUBTRACT", s["X"], x)), 2.0), g.op("POWER", g.op("ABSOLUTE", g.op("SUBTRACT", s["Y"], y)), 2.0)))
            v = g.op("POWER", g.op("DIVIDE", 1.0, g.op("ADD", 1.0, g.op("MULTIPLY", r, .55))), 2.0)
            q = v if q is None else g.op("ADD", q, v)
        vo = g.n("TexVoronoi", Vector=g.mez(.12, P, g.n("TexNoise", Vector=P, Scale=1.3).outputs[1]), Scale=2.6, feature="SMOOTH_F1").outputs[0]
        q = g.op("MULTIPLY", q, g.rango(vo, .15, .6, .92, 1.10))
        g.pon(p.inputs["Emission Color"], g.por((.045, .42, .44), g.op("MULTIPLY", q, g.op("SUBTRACT", 1.0, g.op("MULTIPLY", jun, .25)))))
        if m.name not in [x[0] for x in EMISIVOS["exterior"]]:
            EMISIVOS["exterior"].append((m.name, brillo))
    return m


def chapa(nombre="chapa", color=(0.30, 0.282, 0.255), metal=0.30, rug=0.42):
    """Chapa prelacada: polvo leve arrastrado en el sentido de la pendiente (eje Y)."""
    m, g, p = mat("S_" + nombre)
    if g is None:
        return m
    P = g.pos()
    k = g.op("MULTIPLY", g.rango(g.ruido(P, 5.0, 5, 0.6, (1, .06, 1)), .3, .7, .90, 1.07), g.rango(g.ruido(P, .7, 4), .3, .7, .94, 1.04))
    g.pon(p.inputs["Base Color"], g.por(color, k))
    p.inputs["Metallic"].default_value = metal
    g.pon(p.inputs["Roughness"], g.rango(g.ruido(P, 3, 4), .3, .7, rug - .07, rug + .10))
    return m


def grava(nombre="grava", tono=(1.55, 1.42, 1.22)):
    m, g, p = mat("S_" + nombre)
    if g is None:
        return m
    V = g.n("Mapping", Vector=g.pos(), Scale=(.9, .9, .9)).outputs[0]
    c = g.tex("clean_pebbles/clean_pebbles_col.jpg", V, caja=False).outputs[0]
    g.pon(p.inputs["Base Color"], g.mez(1.0, c, tono, "MULTIPLY"))
    p.inputs["Roughness"].default_value = .8
    g.pon(p.inputs["Normal"], g.n("Bump", Strength=1.0, Distance=.03, Height=g.gris(c)).outputs[0])
    return m


def tierra():
    return liso("tierra", (0.045, 0.030, 0.020), 0.95, var=0.03)


def cesped_suelo():
    m, g, p = mat("S_cesped_suelo")
    if g is None:
        return m
    P = g.pos()
    c = g.tex("grass_ground/grass_ground_col.jpg", g.n("Mapping", Vector=P, Scale=(.5, .5, .5)).outputs[0], caja=False).outputs[0]
    k = g.op("MULTIPLY", g.rango(g.gris(c), 0.02, .25, .7, 1.25), g.rango(g.ruido(P, .5, 4), .3, .7, .85, 1.12))
    g.pon(p.inputs["Base Color"], g.por((0.100, 0.140, 0.040), k))
    p.inputs["Roughness"].default_value = .9
    return m


def hoja(nombre, verdes, trasluz=0.35, rug=0.42, brillo=0.45, por_isla=True):
    """Hoja sin textura: tono entre `verdes` por hoja y por planta, con paso de luz."""
    m, g, p = mat("S_" + nombre)
    if g is None:
        return m
    az = g.n("NewGeometry").outputs["Random Per Island"] if por_isla else 0.5
    ob = g.n("ObjectInfo").outputs["Random"]
    q = g.op("FRACT", g.op("ADD", g.op("MULTIPLY", az, .8), g.op("MULTIPLY", ob, .2)))
    r = g.n("ValToRGB", Fac=q)
    e = r.color_ramp.elements
    e[0].color, e[1].color = (*verdes[0], 1), (*verdes[-1], 1)
    for i, v in enumerate(verdes[1:-1], 1):
        x = e.new(i / (len(verdes) - 1))
        x.color = (*v, 1)
    c = g.por(r.outputs[0], g.rango(g.ruido(g.pos(), 9, 3), .3, .7, .82, 1.15))
    g.pon(p.inputs["Base Color"], c)
    p.inputs["Roughness"].default_value, p.inputs["Specular IOR Level"].default_value = rug, brillo
    mx = g.n("MixShader")
    mx.inputs[0].default_value = trasluz
    g.pon(mx.inputs[1], p.outputs[0])
    g.pon(mx.inputs[2], g.n("BsdfTranslucent", Color=g.mez(1.0, c, (1.35, 1.25, .60), "MULTIPLY")).outputs[0])
    g.nt.links.new(mx.outputs[0], sal(m).inputs[0])
    return m


EMISIVOS = {"interior": [], "exterior": []}


def luz_mat(nombre, color, fuerza, capa):
    """Emisión que pertenece a una capa de luz: se apaga en las demás."""
    m = kit.material("S_" + nombre, (.6, .6, .6), emision=color, fuerza=fuerza)
    if m.name not in [x[0] for x in EMISIVOS[capa]]:
        EMISIVOS[capa].append((m.name, fuerza))
    return m


# ============================================================== geometría ====
def bloque(nombre, a, b, m, col, bisel=0.012, seg=2):
    """Caja entre dos esquinas."""
    d = [b[i] - a[i] for i in range(3)]
    return kit.caja(nombre, d, [(a[i] + b[i]) / 2 for i in range(3)], m, col, bisel=bisel, seg=seg)


def prisma(nombre, poli, eje, a, b, m, col, bisel=0.012, seg=2):
    """Extruye un contorno entre a y b a lo largo de `eje`. poli: 'X' -> (y, z); 'Y' -> (x, z); 'Z' -> (x, y)."""
    bm = bmesh.new()
    f = {"X": lambda p, t: (t, p[0], p[1]), "Y": lambda p, t: (p[0], t, p[1]), "Z": lambda p, t: (p[0], p[1], t)}[eje]
    A, B = ([bm.verts.new(f(p, t)) for p in poli] for t in (a, b))
    bm.faces.new(A), bm.faces.new(B[::-1])
    for j in range(len(poli)):
        k = (j + 1) % len(poli)
        bm.faces.new((A[j], B[j], B[k], A[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = kit.objeto(nombre, bm, m, col, suave=bisel > 0)
    return kit.biselar(o, bisel, seg) if bisel else o


def muro(nombre, eje, u0, u1, grueso, z0, techo, m, col, huecos=(), cara=0.0, bisel=0.010):
    """Muro con huecos rectangulares. eje 'X': corre en X, cara exterior en y=cara y grueso hacia +Y; eje 'Y': corre en Y,
    cara exterior en x=cara y grueso hacia -X. techo: número o función de u. huecos: (u0, u1, z0, z1)."""
    zt = techo if callable(techo) else (lambda u: techo)
    us = sorted({u0, u1, *[h[0] for h in huecos], *[h[1] for h in huecos]})
    bm = bmesh.new()
    P = (lambda u, z, d: (u, cara + d, z)) if eje == "X" else (lambda u, z, d: (cara - d, u, z))
    grid = {}

    def v(u, z, d):
        k = (round(u, 5), round(z, 5), d)
        if k not in grid:
            grid[k] = bm.verts.new(P(u, z, d))
        return grid[k]
    zs = sorted({z0, *[h[2] for h in huecos], *[h[3] for h in huecos]})
    lleno = {}
    for i, (a, b) in enumerate(zip(us, us[1:])):
        for j in range(len(zs)):
            za = zs[j]
            zb = zs[j + 1] if j + 1 < len(zs) else None
            c = ((a + b) / 2, (za + zb) / 2 if zb else za + 1e-3)
            lleno[i, j] = not any(h[0] < c[0] < h[1] and h[2] < c[1] < h[3] for h in huecos)
    nj = len(zs)
    alt = lambda u, j: zs[j] if j < nj else zt(u)
    for (i, j), ok in lleno.items():
        if not ok:
            continue
        a, b = us[i], us[i + 1]
        for d in (0.0, grueso):
            bm.faces.new((v(a, alt(a, j), d), v(b, alt(b, j), d), v(b, alt(b, j + 1), d), v(a, alt(a, j + 1), d)))
        for (di, dj, p, q) in ((-1, 0, (a, j), (a, j + 1)), (1, 0, (b, j), (b, j + 1)), (0, -1, (a, j), (b, j)), (0, 1, (a, j + 1), (b, j + 1))):
            if not lleno.get((i + di, j + dj), False):
                p, q = (p[0], alt(p[0], p[1])), (q[0], alt(q[0], q[1]))
                bm.faces.new((v(*p, 0.0), v(*q, 0.0), v(*q, grueso), v(*p, grueso)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.001, verts=bm.verts, edges=bm.edges)
    o = kit.objeto(nombre, bm, m, col, suave=bisel > 0)
    return kit.biselar(o, bisel, 2) if bisel else o


def ventana(nombre, eje, u0, u1, z0, z1, cara, col, hojas=2, marco=0.05, prof=0.07, m=None, corredera=True, v=None):
    """Carpintería con perfiles, solapes y vidrio. `cara`: plano exterior del marco."""
    m = m or liso("bronce", (0.045, 0.036, 0.028), 0.38, 0.6, 0.05)
    s = 1 if eje == "X" else -1
    P = (lambda u, z, d: (u, cara + d, z)) if eje == "X" else (lambda u, z, d: (cara - d, u, z))
    D = (lambda du, dz, d: (du, d, dz)) if eje == "X" else (lambda du, dz, d: (d, du, dz))
    L = [(P((u0 + u1) / 2, z, prof / 2), D(u1 - u0, marco, prof)) for z in (z0 + marco / 2, z1 - marco / 2)]
    L += [(P(u, (z0 + z1) / 2, prof / 2), D(marco, z1 - z0 - 2 * marco, prof)) for u in (u0 + marco / 2, u1 - marco / 2)]
    w = (u1 - u0 - 2 * marco) / hojas
    f = marco * .8
    vid = []
    for i in range(hojas):
        a, b = u0 + marco + w * i, u0 + marco + w * (i + 1)
        d = prof * (.32 if (i % 2 == 0 or not corredera) else .70)
        L += [(P(u, (z0 + z1) / 2, d), D(f, z1 - z0 - 2 * marco, prof * .34)) for u in (a + f / 2, b - f / 2)]
        L += [(P((a + b) / 2, z, d), D(b - a - 2 * f, f, prof * .34)) for z in (z0 + marco + f / 2, z1 - marco - f / 2)]
        vid.append((P((a + b) / 2, (z0 + z1) / 2, d), D(b - a - 1.6 * f, z1 - z0 - 2 * marco - 1.6 * f, .006)))
    kit.cajas(nombre + "_marco", L, m, col, bisel=.003, seg=1)
    # una sola cara por hoja: el vidrio no refracta
    bm = bmesh.new()
    for c, d in vid:
        c = Vector(c)
        if eje == "X":
            q = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
            bm.faces.new([bm.verts.new(c + Vector((x * d[0] / 2, 0, z * d[2] / 2))) for x, z in q])
        else:
            q = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
            bm.faces.new([bm.verts.new(c + Vector((0, y * d[1] / 2, z * d[2] / 2))) for y, z in q])
    return kit.objeto(nombre + "_vidrio", bm, v or vidrio(), col, suave=False)


def calado(nombre, eje, u0, u1, z0, z1, cara, m, col, paso=0.30, prof=0.12, e=0.030):
    """Muro de bloques calados: marco cuadrado con un aro, el dibujo más común en las galerías dominicanas."""
    nu, nz = max(1, round((u1 - u0) / paso)), max(1, round((z1 - z0) / paso))
    pu, pz = (u1 - u0) / nu, (z1 - z0) / nz
    me = bmesh.new()
    n = 32
    ang = [2 * math.pi * (i + .5) / n for i in range(n)]
    cuad = lambda h: [(h * math.cos(t) / max(abs(math.cos(t)), abs(math.sin(t))), h * math.sin(t) / max(abs(math.cos(t)), abs(math.sin(t)))) for t in ang]
    circ = lambda r: [(r * math.cos(t), r * math.sin(t)) for t in ang]
    P = (lambda u, z, d: (u, cara + d, z)) if eje == "X" else (lambda u, z, d: (cara - d, u, z))
    r = paso / 2
    for i in range(nu):
        for j in range(nz):
            cu, cz = u0 + pu * (i + .5), z0 + pz * (j + .5)
            for ext, inn in ((cuad(r * .985), circ(r * .80)), (circ(r * .46), circ(r * .46 - e))):
                V = [[me.verts.new(P(cu + x * pu / paso, cz + y * pz / paso, d)) for x, y in an] for an, d in ((ext, 0), (inn, 0), (inn, prof), (ext, prof))]
                for A, B in zip(V, V[1:] + V[:1]):
                    for k in range(n):
                        me.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
            for t in (45, 135, 225, 315):
                c, s = math.cos(math.radians(t)), math.sin(math.radians(t))
                a, b = r * .44, r * .82
                q = [(a * c - e / 2 * s, a * s + e / 2 * c), (a * c + e / 2 * s, a * s - e / 2 * c), (b * c + e / 2 * s, b * s - e / 2 * c), (b * c - e / 2 * s, b * s + e / 2 * c)]
                A, B = ([me.verts.new(P(cu + x * pu / paso, cz + y * pz / paso, d)) for x, y in q] for d in (.01, prof - .01))
                me.faces.new(A), me.faces.new(B[::-1])
                for k in range(4):
                    me.faces.new((A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k]))
    bmesh.ops.recalc_face_normals(me, faces=me.faces)
    o = kit.objeto(nombre, me, m, col, suave=True)
    o.data.set_sharp_from_angle(angle=math.radians(35))
    return o


# ============================================================= vegetación ====
class Mallas:
    """Acumulador rápido de caras (numpy) para plantas."""

    def __init__(s):
        s.v, s.f, s.n = [], [], 0

    def pon(s, V, F):
        V = np.asarray(V, np.float32).reshape(-1, 3)
        s.v.append(V), s.f.append([[i + s.n for i in c] for c in F])
        s.n += len(V)

    def objeto(s, nombre, m, col, suave=True):
        me = bpy.data.meshes.new(nombre)
        me.from_pydata(np.concatenate(s.v).tolist(), [], [c for f in s.f for c in f])
        if suave:
            me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.materials.append(m)
        o = bpy.data.objects.new(nombre, me)
        col.objects.link(o)
        return o


def _cinta(M, pts, anchos, normal, pliegue=0.0, torcer=0.0):
    """Hoja estrecha: tira de dos paños con nervio central. pts y anchos por sección."""
    V, F = [], []
    n = len(pts)
    for i, (p, w) in enumerate(zip(pts, anchos)):
        d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        l = d.cross(normal).normalized()
        if torcer:
            l = Quaternion(d, torcer * i / n) @ l
        up = l.cross(d)
        V += [p - l * w + up * pliegue * w, p, p + l * w + up * pliegue * w]
    for i in range(n - 1):
        a = 3 * i
        F += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
    M.pon([v[:] for v in V], F)


VERDE_PALMA = [(0.050, 0.092, 0.018), (0.080, 0.132, 0.026), (0.130, 0.175, 0.040)]
VERDE_VIVO = [(0.045, 0.100, 0.018), (0.075, 0.150, 0.026), (0.120, 0.190, 0.040)]
VERDE_SECO = [(0.055, 0.075, 0.028), (0.090, 0.110, 0.040), (0.130, 0.135, 0.055)]


def palma_real(nombre="palma_real", alto=8.0, semilla=1, hojas=15, largo=3.0, coco=False, inclina=0.0):
    """Palma real (o cocotero): estípite liso y claro, capitel verde y frondas plumosas que caen por su peso."""
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = kit.biblioteca(nombre)
    rnd = random.Random(semilla)
    ta, g, p = mat("S_estipite")
    if g:
        P = g.n("TexCoord").outputs["Object"]
        an = g.ruido(P, 9, 3, .5, (.15, .15, 1.0))
        k = g.op("MULTIPLY", g.rango(an, .35, .65, .72, 1.08), g.rango(g.ruido(P, 3, 5), .3, .7, .80, 1.1))
        g.pon(p.inputs["Base Color"], g.por((.40, .36, .30), k))
        p.inputs["Roughness"].default_value = .85
        g.pon(p.inputs["Normal"], g.n("Bump", Strength=.5, Distance=.01, Height=an).outputs[0])
    cur = lambda z: Vector((inclina * (z / alto) ** 1.7, 0, z))
    if coco:
        perfil = [(.21, 0), (.17, .25), (.135, .8), (.125, alto * .5), (.105, alto - .1), (.12, alto)]
    else:
        perfil = [(.25, 0), (.215, .25), (.17, 1.0), (.175, alto * .35), (.185, alto * .55), (.15, alto * .78), (.115, alto - 1.35)]
    M = Mallas()

    def torno(M, perfil, lados=20, sub=8):
        zs, rs = [z for _, z in perfil], [r for r, _ in perfil]
        Z = np.linspace(zs[0], zs[-1], 8 * sub)
        R = np.interp(Z, zs, rs)
        V, F = [], []
        for i, (z, r) in enumerate(zip(Z, R)):
            q = cur(z)
            V += [(q.x + r * math.cos(a * math.tau / lados), q.y + r * math.sin(a * math.tau / lados), z) for a in range(lados)]
        for i in range(len(Z) - 1):
            for a in range(lados):
                b = (a + 1) % lados
                F.append((i * lados + a, i * lados + b, (i + 1) * lados + b, (i + 1) * lados + a))
        M.pon(V, F)
    torno(M, perfil)
    M.objeto(nombre + "_tronco", ta, c)
    if not coco:
        K = Mallas()
        torno(K, [(.118, alto - 1.36), (.165, alto - 1.25), (.150, alto - .7), (.10, alto - .15), (.05, alto + .1)], sub=4)
        K.objeto(nombre + "_capitel", liso("capitel", (.115, .185, .050), .32, var=.05), c)
    H, T = Mallas(), Mallas()
    top = cur(alto)
    for h in range(hojas):
        az = h * 2.399 + rnd.uniform(-.2, .2)
        u = h / (hojas - 1)
        el0 = math.radians(84 - 72 * u ** .8 + rnd.uniform(-6, 6) - (18 if coco and u > .7 else 0))
        cae = math.radians(rnd.uniform(62, 95) * (.72 + .5 * u))
        l = largo * rnd.uniform(.88, 1.08) * (.8 if h < 2 else 1)
        n = 46
        q, rac = top + Vector((0, 0, -.05)), []
        curva = rnd.uniform(-.25, .25)
        for i in range(n + 1):
            e = el0 - cae * (i / n) ** 1.45
            a = az + curva * (i / n) ** 2
            d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
            rac.append((q.copy(), d))
            q = q + d * l / n
        _cinta(T, [p for p, _ in rac[::3]], [.030 * (1 - i / (n / 3)) + .004 for i in range(len(rac[::3]))], Vector((0, 0, 1)), -.6)
        for i, (p0, d) in enumerate(rac):
            if i < 5:
                continue
            u_ = i / n
            lado = d.cross(Vector((0, 0, 1)))
            lado = lado.normalized() if lado.length > 1e-3 else Vector((1, 0, 0))
            arr = lado.cross(d)
            lf = (.70 if not coco else .78) * math.sin(math.pi * min(1, .20 + .80 * u_)) ** .6 + .05
            for s in (-1, 1):
                for sub in (0, .5):
                    b0 = p0 + d * (l / n * sub)
                    planos = rnd.choice((-.15, .25, .60)) if not coco else rnd.uniform(-.05, .25)      # la palma real es plumosa: folíolos en varios planos
                    dl = (lado * s + d * rnd.uniform(.40, .70) + arr * planos).normalized()
                    g_ = rnd.uniform(.35, .95) * (1.0 if not coco else 1.25)
                    pts, dd, q_ = [b0], dl, b0
                    for k in range(3):
                        dd = (dd + Vector((0, 0, -g_ * (.18 + .30 * k)))).normalized()
                        q_ = q_ + dd * lf / 3
                        pts.append(q_)
                    _cinta(H, pts, [.010, .019, .015, .001], arr, .25)
    v = hoja("palma", VERDE_PALMA, .40, .38, .5)
    H.objeto(nombre + "_hojas", v, c)
    T.objeto(nombre + "_raquis", liso("raquis", (.16, .19, .06), .5), c)
    return c


def platanera(nombre="platanera", alto=2.6, semilla=1, hojas=8):
    """Mata de plátano: hojas grandes arqueadas, algunas rasgadas por el viento."""
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = kit.biblioteca(nombre)
    rnd = random.Random(semilla)
    H, T = Mallas(), Mallas()
    h0 = alto * .45
    V, F, L = [], [], 12
    for i, (r, z) in enumerate(((.10, 0), (.085, h0 * .5), (.06, h0), (.03, h0 * 1.25))):
        V += [(r * math.cos(a * math.tau / L), r * math.sin(a * math.tau / L), z) for a in range(L)]
        if i:
            F += [((i - 1) * L + a, (i - 1) * L + (a + 1) % L, i * L + (a + 1) % L, i * L + a) for a in range(L)]
    T.pon(V, F)
    for k in range(hojas):
        az, u = k * 2.4 + rnd.uniform(-.3, .3), k / (hojas - 1)
        el0, cae = math.radians(86 - 38 * u), math.radians(rnd.uniform(55, 95) * (.45 + .75 * u))
        l = alto * rnd.uniform(.62, .78)
        q, pts = Vector((0, 0, h0)), []
        n = 26
        for i in range(n + 1):
            e = el0 - cae * (i / n) ** 1.6
            d = Vector((math.cos(az) * math.cos(e), math.sin(az) * math.cos(e), math.sin(e)))
            pts.append((q.copy(), d))
            q = q + d * l / n
        rasga = rnd.random() < .6
        for s in (-1, 1):
            tira, i0 = [], 5
            i = i0
            while i < n:
                j = min(n, i + (rnd.choice((2, 3, 5, 8)) if rasga else 40))
                V, F = [], []
                cae_t = rnd.uniform(0, .5) if rasga else .12
                for t in range(i, j + 1):
                    p0, d = pts[t]
                    w = .25 * alto / 2.6 * math.sin(math.pi * min(1, .10 + .90 * (t - i0) / (n - i0 + .6))) ** .55
                    lado = d.cross(Vector((0, 0, 1))).normalized() * s
                    arr = lado.cross(d) * s
                    enc = 1 - .10 * (t in (i, j) and rasga)
                    V += [p0, p0 + (lado * .85 + arr * .35) * w * .5 * enc, p0 + (lado * .95 + arr * (.35 - cae_t)) * w * enc]
                for t in range(j - i):
                    a = 3 * t
                    F += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
                H.pon([x[:] for x in V], F)
                i = j
        _cinta(T, [p for p, _ in pts[::2]], [.018 * (1 - i / 14) + .003 for i in range(len(pts[::2]))], Vector((0, 0, 1)), -.5)
    H.objeto(nombre + "_h", hoja("platano", [(.060, .125, .020), (.095, .175, .030), (.135, .205, .045)], .42, .35, .5), c)
    T.objeto(nombre + "_t", liso("tallo", (.17, .20, .07), .5), c)
    return c


def espada(nombre="espada", alto=.8, semilla=1, hojas=22, ancho=.028, verdes=None, abre=.55):
    """Mata de hojas en espada (lengua de suegra, lirio, hierba de fuente según alto, ancho y apertura)."""
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = kit.biblioteca(nombre)
    rnd = random.Random(semilla)
    H = Mallas()
    for k in range(hojas):
        az, r = rnd.uniform(0, math.tau), rnd.uniform(0, .10) * alto
        inc = rnd.uniform(.05, abre)
        l = alto * rnd.uniform(.6, 1.05)
        q, d = Vector((r * math.cos(az), r * math.sin(az), 0)), Vector((math.cos(az) * inc, math.sin(az) * inc, 1)).normalized()
        pts = [q]
        for i in range(6):
            d = (d + Vector((math.cos(az), math.sin(az), -.3)) * inc * .16).normalized()
            q = q + d * l / 6
            pts.append(q)
        _cinta(H, pts, [ancho * w for w in (.6, .9, 1, .95, .75, .45, .02)], Vector((-math.sin(az), math.cos(az), 0)).cross(d), .35, rnd.uniform(-.6, .6))
    H.objeto(nombre + "_h", hoja(nombre, verdes or VERDE_VIVO, .22, .40, .45), c)
    return c


def trinitaria(nombre="trinitaria", radio=.8, alto=1.1, semilla=1, flores=.5, color=((.42, .020, .12), (.60, .040, .20), (.70, .10, .28))):
    """Trinitaria en mata: ramas arqueadas con hoja pequeña y brácteas en las puntas."""
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = kit.biblioteca(nombre)
    rnd = random.Random(semilla)
    H, B, T = Mallas(), Mallas(), Mallas()

    def hojita(M, p, d, t):
        l = d.cross(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))).normalized()
        u = l.cross(d)
        M.pon([v[:] for v in (p, p + d * t * .5 + l * t * .34 + u * t * .1, p + d * t, p + d * t * .5 - l * t * .34 + u * t * .1)], [(0, 1, 2, 3)])
    for r in range(110):
        az, el = rnd.uniform(0, math.tau), math.radians(rnd.uniform(20, 88))
        d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
        q = Vector((rnd.uniform(-.1, .1), rnd.uniform(-.1, .1), 0))
        l = alto * rnd.uniform(.75, 1.25) * (1 if el > .8 else radio / alto * 1.1)
        pts = [q]
        for i in range(12):
            d = (d + Vector((rnd.uniform(-.12, .12), rnd.uniform(-.12, .12), -.10 * i / 6))).normalized()
            q = q + d * l / 12
            pts.append(q)
        _cinta(T, pts[::2], [.006, .005, .004, .004, .003, .003, .002], Vector((1, 0, 0)))
        flor = rnd.random() < flores
        for i in range(3, 13):
            for _ in range(5):
                dd = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-.3, 1))).normalized()
                p = pts[i] + dd * rnd.uniform(0, .05)
                if flor and i > 7 and rnd.random() < .75:
                    for _ in range(3):
                        hojita(B, p, (dd + Vector((rnd.uniform(-.8, .8), rnd.uniform(-.8, .8), rnd.uniform(-.8, .8)))).normalized(), rnd.uniform(.030, .046))
                else:
                    hojita(H, p, dd, rnd.uniform(.035, .065))
    H.objeto(nombre + "_h", hoja("trinitaria_h", VERDE_VIVO, .35), c)
    if B.v:
        B.objeto(nombre + "_b", hoja("trinitaria_b", list(color), .45, .6, .2), c)
    T.objeto(nombre + "_t", liso("rama", (.13, .10, .07), .8), c)
    return c


def mata_cesped(nombre, semilla, hojas=150, alto=.055, lado=.27):
    ob = bpy.data.objects.get(nombre)
    if ob:
        return ob
    rnd = random.Random(semilla)
    H = Mallas()
    for _ in range(hojas):
        x, y, az = rnd.uniform(-lado / 2, lado / 2) * 1.15, rnd.uniform(-lado / 2, lado / 2) * 1.15, rnd.uniform(0, math.tau)
        h, inc, w = alto * rnd.uniform(.55, 1.25), rnd.uniform(.1, .9), rnd.uniform(.0028, .0048)
        c, s = math.cos(az), math.sin(az)
        H.pon([(x - s * w, y + c * w, 0), (x + s * w, y - c * w, 0), (x + c * inc * h * .45 + s * w * .8, y + s * inc * h * .45 - c * w * .8, h * .62),
               (x + c * inc * h * .45 - s * w * .8, y + s * inc * h * .45 + c * w * .8, h * .62), (x + c * inc * h, y + s * inc * h, h * .95)],
              [(0, 1, 2, 3), (3, 2, 4)])
    m, g, p = mat("S_cesped")
    if g:
        P = g.pos()
        az = g.n("NewGeometry").outputs["Random Per Island"]
        z = g.op("SUBTRACT", g.xyz(P)["Z"], g.xyz(g.n("ObjectInfo").outputs["Location"])["Z"])
        q = g.op("ADD", g.op("MULTIPLY", az, .5), g.op("MULTIPLY", g.ruido(P, .55, 4), .5))
        c = g.mez(q, (.095, .155, .028), (.215, .255, .070))
        c = g.por(c, g.rango(z, 0, alto, .55, 1.15))
        g.pon(p.inputs["Base Color"], c)
        p.inputs["Roughness"].default_value, p.inputs["Specular IOR Level"].default_value = .55, .3
        mx = g.n("MixShader")
        mx.inputs[0].default_value = .35
        g.pon(mx.inputs[1], p.outputs[0]), g.pon(mx.inputs[2], g.n("BsdfTranslucent", Color=g.mez(1.0, c, (1.3, 1.2, .6), "MULTIPLY")).outputs[0])
        g.nt.links.new(mx.outputs[0], sal(m).inputs[0])
    return H.objeto(nombre, m, kit.biblioteca("bib_cesped"), suave=False)


def radio_suelo(esc, x, y):
    """Distancia normalizada al centro de la isla de suelo: 1 donde ya es transparente."""
    (cx, cy), (rx, ry), _ = esc["suelo"]
    c, s = math.cos(CAM_AZ), math.sin(CAM_AZ)
    u, v = (x - cx) * c + (y - cy) * s, (y - cy) * c - (x - cx) * s
    return (abs(u / rx) ** 2.4 + abs(v / ry) ** 2.4) ** .5


def cesped(col, dentro, esc, caja=None, z=0.0, semilla=3, paso=.24, alto=.055):
    """Reparte matas de césped donde `dentro(x, y)` sea cierto. Llega hasta donde el suelo ya es transparente."""
    (cx, cy), (rx, ry), r0 = esc["suelo"]
    m_ = max(rx, ry) * 1.1
    caja = caja or (cx - m_, cy - m_, cx + m_, cy + m_)
    rnd = random.Random(semilla)
    ms = [mata_cesped(f"cesped_{i}", i + 1, alto=alto).data for i in range(4)]
    x0, y0, x1, y1 = caja
    n = 0
    for i in range(int((x1 - x0) / paso)):
        for j in range(int((y1 - y0) / paso)):
            x, y = x0 + (i + .5) * paso + rnd.uniform(-.05, .05), y0 + (j + .5) * paso + rnd.uniform(-.05, .05)
            if radio_suelo(esc, x, y) > 1.12 or not dentro(x, y):
                continue
            o = bpy.data.objects.new("cesped", ms[rnd.randrange(4)])
            o.location, o.rotation_euler = (x, y, z), (0, 0, rnd.uniform(0, 6.28))
            o.scale = (1, 1, rnd.uniform(.8, 1.2))
            col.objects.link(o)
            n += 1
    return n


def trae(idt, partes=None, sat=1.0, val=1.0, tono=.5, unir=False):
    """Mallas de un .blend de Poly Haven, una colección por variante (o todas juntas con `unir`), con el pie en el origen."""
    pre = f"P_{idt}_"
    ya = sorted((c for c in bpy.data.collections if c.name.startswith(pre)), key=lambda c: c.name)
    if ya:
        return ya
    with bpy.data.libraries.load(os.path.join(REC, idt, idt + ".blend")) as (a, b):
        b.objects = [n for n in a.objects if partes is None or any(q in n for q in partes)]
    obs = [o for o in b.objects if o and o.type == "MESH"]
    bpy.context.view_layer.update()
    out = []
    grupos = [obs] if unir else [[o] for o in sorted(obs, key=lambda o: o.name)]
    for i, gr in enumerate(grupos):
        c = kit.biblioteca(f"{pre}{i:02d}")
        for o in gr:
            c.objects.link(o)
            for md in list(o.modifiers):
                if md.type == "SUBSURF":
                    md.levels = md.render_levels = 1
                elif md.type not in ("MIRROR", "ARRAY", "SOLIDIFY", "BEVEL"):
                    o.modifiers.remove(md)
            if not unir:
                o.location = (0, 0, 0)
        out.append(c)
    for o in obs:
        for m in o.data.materials:
            if not m or m.get("visto"):
                continue
            m["visto"] = 1
            nt = m.node_tree
            for p in [n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"]:
                en = p.inputs["Base Color"]
                if en.is_linked and (sat, val, tono) != (1.0, 1.0, .5):
                    hs = nt.nodes.new("ShaderNodeHueSaturation")
                    hs.inputs["Hue"].default_value, hs.inputs["Saturation"].default_value, hs.inputs["Value"].default_value = tono, sat, val
                    ori = en.links[0].from_socket
                    nt.links.new(ori, hs.inputs["Color"]), nt.links.new(hs.outputs[0], en)
    return out


def pon(c, x, y, z=0.0, e=1.0, r=0.0, col=None, nombre=None):
    return kit.instancia(c, (x, y, z), r, e, col, nombre)


# ================================================================ paneles ====
MW, MH, GAP, HM = 1.134, 1.722, 0.020, 0.11


def modulo():
    antes = kit.MOD_H
    kit.MOD_H = MH
    c = kit.modulo("modulo_fv", filas=18)
    kit.MOD_H = antes
    m = kit.mat_celda()
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Coat Roughness"].default_value, p.inputs["Coat IOR"].default_value = 0.03, 1.33      # vidrio solar con antirreflejo
    if not m.get("visto"):                      # azul muy oscuro: a esta distancia el negro puro se come la forma
        m["visto"] = 1
        for n in m.node_tree.nodes:
            if n.type == "MIX" and not n.inputs["B"].is_linked and tuple(n.inputs["B"].default_value)[2] < .05:
                n.inputs["A"].default_value, n.inputs["B"].default_value = (.0050, .0085, .0210, 1), (.0085, .0145, .0340, 1)
    r = next(n for n in kit.mat_reverso().node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    r.inputs["Base Color"].default_value = (.16, .165, .175, 1)
    return c


def paneles(col, M, cols, filas, s0=0.0, x0=None, alza=HM, tumbados=False):
    """Campo de módulos sobre el plano M (X a lo ancho, Y pendiente arriba, Z normal), con raíles, garras y grapas.
    Devuelve las esquinas y el centro en mundo."""
    lib = modulo()
    w, h = (MH, MW) if tumbados else (MW, MH)
    W, H = cols * w + (cols - 1) * GAP, filas * h + (filas - 1) * GAP
    x0 = -W / 2 if x0 is None else x0
    R = Matrix.Rotation(math.pi / 2, 4, "Z") if tumbados else Matrix.Identity(4)
    for i in range(cols):
        for j in range(filas):
            e = kit.instancia(lib, destino=col, nombre=f"panel_{i}_{j}")
            e.matrix_world = M @ Matrix.Translation((x0 + w / 2 + i * (w + GAP), s0 + h / 2 + j * (h + GAP), alza)) @ R
    an = liso("anodizado", (.50, .505, .52), .34, 1.0, .03)
    ry, gr = [], []
    for j in range(filas):
        for k in (.22, .78):
            s = s0 + j * (h + GAP) + h * k
            ry.append(((x0 + W / 2, s, alza - .022), (W + .16, .040, .042)))
            for i in range(int(W // 1.2) + 2):
                gr.append(((x0 + W * i / (int(W // 1.2) + 1), s, (alza - .043) / 2), (.05, .06, max(alza - .043, .01))))
            for i in range(cols + 1):
                gr.append(((x0 - GAP / 2 + i * (w + GAP), s, alza + .037), (.042, .042, .005)))
    for n, l in (("railes", ry), ("grapas", gr)):
        o = kit.cajas(n, l, an, col, bisel=.0015, seg=1)
        o.matrix_world = M
    P = lambda x, s: M @ Vector((x, s, alza + .04))
    return dict(M=M, x=(x0, x0 + W), s=(s0, s0 + H), alza=alza, centro=P(x0 + W / 2, s0 + H / 2), esquinas=[P(x0, s0), P(x0 + W, s0), P(x0 + W, s0 + H), P(x0, s0 + H)], ancho=W, alto=H)


# ================================================================ equipos ====
def equipos_mod():
    import equipos as eq
    if not getattr(eq, "_fijo", False):
        eq._fijo = True
        orig = kit.mat_luz

        def fija(nombre, color=kit.AMBAR, fuerza=6.0, con_energia=False, pulso=0.0):
            m = orig(nombre, color, fuerza, con_energia=False)
            if nombre not in [x[0] for x in EMISIVOS["exterior"]]:
                EMISIVOS["exterior"].append((nombre, fuerza))
            return m
        eq.mat_luz = fija
        m0 = eq.mats

        def claros():
            ya = "C_blanco" in bpy.data.materials
            m = m0()
            if not ya:
                for k, v in (("C_blanco", .72), ("C_blanco_mate", .66), ("C_caja_gris", .46)):
                    p = next(n for n in bpy.data.materials[k].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
                    p.inputs["Base Color"].default_value = (v, v * .995, v * .98, 1)
                p = next(n for n in bpy.data.materials["C_lcd"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
                p.inputs["Emission Strength"].default_value = .55
                EMISIVOS["exterior"].append(("C_lcd", .55))
            return m
        eq.mats = claros
    return eq


def pared_equipos(cols, O, k=1.0, giro=0.0, baterias=2, mods=2, z_inv=1.98, ancho=1.0, dc=None, tierra_z=0.0, tab=1.42, med=2.12, zcasa=None):
    """Inversor, torres de batería, tablero y medidor sobre una pared, con su canaleta y sus tubos.

    cols: dict de colecciones {"fijo", "bateria", "red"}: las variantes solo muestran u ocultan. O: punto del suelo, en la cara de la
    pared, bajo el inversor. giro: 0 si la pared mira a -Y, 90° si mira a +X. dc: x local de la bajada de los paneles y su cota.
    Devuelve los anclajes en mundo."""
    eq = equipos_mod()
    from equipos import P, YC, Taller, abrazadera, bez, racor
    F, B, R = cols["fijo"], cols["bateria"], cols["red"]
    X = Matrix.Translation(O) @ Matrix.Rotation(giro, 4, "Z") @ Matrix.Scale(k, 4)
    W = lambda v: X @ Vector(v)
    tub, gom = eq.mats()["zinc"], eq.mats()["goma"]
    z_can = z_inv - .62

    def inst(c, v, dst):
        e = kit.instancia(c, destino=dst)
        e.matrix_world = X @ Matrix.Translation(v)
        return e

    def tubo(n, pts, r, m, dst, codo=.12):
        o = kit.tubo(n, pts, r, m, dst, codo=codo, lados=20, paso=.06)
        o.matrix_world = X
        return o
    inv, ta, me = Vector((0, 0, z_inv)), Vector((tab, 0, z_inv - .14)), Vector((med, 0, z_inv - .10))
    inst(eq.inversor(), inv, F)
    inst(eq.tablero(), ta, F)
    inst(eq.medidor(), me, R)
    tmp = kit.coleccion("eq_tmp")
    xdc, zdc = dc or (-1.05, 2.6)                                     # zdc bajo el seccionador: el tubo viene del suelo
    zcasa = zdc if zcasa is None else zcasa
    eq.canaleta("canaleta", xdc - .10, tab - .30, z_can, [], F)
    for o in [o for o in F.objects if o.name.startswith("canaleta")]:
        o.matrix_world = X
    t = Taller("tuberia", F)
    r = .019
    sec = Vector((xdc, 0, z_can + .52))
    inst(eq.seccionador(), sec, F)
    tubo("bajante_fv", [(xdc, YC, zdc), (xdc, YC, sec.z + .085)], r, tub, F, None)
    tubo("bajante_fv2", [(xdc, YC, sec.z - .085), (xdc, YC, z_can + .05)], r, tub, F, None)
    for z, d in ((sec.z + .088, 1), (sec.z - .088, -1), (z_can + .05, 1)):
        racor(t, (xdc, YC, z), (0, 0, d), r)
    if zdc - sec.z > .6:
        abrazadera(t, (xdc, YC, (zdc + sec.z) / 2 + .1), (0, 0, 1), r)
    pi = {q: inv + v for q, v in P["c_inversor"].items()}
    for q, x in dict(fv0=-.160, fv1=-.127, fv2=-.086, fv3=-.053, com=.104, ca=.164).items():
        a, g = pi[q], Vector((x, YC, z_can + .05))
        tubo("cab_" + q, bez(a, a + Vector((0, -.012, -.06)), g + Vector((0, -.016, .10)), g, 12), .0095 if q == "ca" else .0050, gom, F, None)
    pts = [(tab - .31, YC, z_can), (tab, YC, z_can), (tab, YC, ta.z - .235)]
    tubo("tubo_ca", pts, r, tub, F)
    tubo("tubo_casa", [(tab, YC, ta.z + .235), (tab, YC, zcasa)], r, tub, F, None)
    racor(t, (tab, YC, ta.z - .24), (0, 0, -1), r), racor(t, (tab, YC, ta.z + .24), (0, 0, 1), r)
    for o_ in t.b.values():
        pass
    t.M = Matrix.Identity(4)
    t.fin()
    for o in F.objects:
        if o.name.startswith("tuberia"):
            o.matrix_world = X
    # Red: del tablero al medidor y de ahí al suelo.
    t = Taller("red", R)
    tubo("tubo_med", [(tab + .18, YC, me.z), (med - .10, YC, me.z)], r, tub, R, None)
    tubo("tubo_red", [(med, YC, me.z - .15), (med, YC, tierra_z - .05)], r * 1.35, tub, R, None)
    racor(t, (med, YC, me.z - .15), (0, 0, -1), r * 1.35)
    for z in (me.z - .75, me.z - 1.35):
        if z > tierra_z + .2:
            abrazadera(t, (med, YC, z), (0, 0, 1), r * 1.35)
    t.fin()
    for o in R.objects:
        if o.name.startswith("red_"):
            o.matrix_world = X
    # Baterías.
    zz = .10
    peana = kit.caja("peana", (.36 + 1.10 * (baterias - 1) + .52, .26, zz), (0, -.13, zz / 2), hormigon(), B, bisel=.006)
    peana.matrix_world = X @ Matrix.Translation((0, -.13, zz / 2))
    xs = [0.0] if baterias == 1 else [-.55, .55]
    anc_b = []
    for i, x in enumerate(xs):
        lado = 1 if x <= 0 else -1
        lib = eq.bateria(f"c_bateria_{'i' if lado > 0 else 'd'}{mods}", mods, lado)
        o = Vector((x, -.012, zz))
        inst(lib, o, B)
        pb = {q: o + v for q, v in P[lib.name].items() if q != "alto"}
        for q, dx in (("bat0", .05), ("bat1", .085)):
            g = Vector((-lado * dx * (1 if baterias > 1 else 5.5), YC, z_can - .05))
            b = pb[q]
            l = g.z - b.z
            tubo(f"cab_b{i}{q}", bez(g, g + Vector((0, -.006, -.6 * l)), (g.x * .5 + b.x * .5, b.y - .010, b.z - .035), b, 16), .0058, gom, B, None)
        anc_b.append(o + Vector((0, -.17, .72)))
    for c in list(tmp.objects):
        bpy.data.objects.remove(c)
    y = -.09
    return dict(inversor=W((0, -.15, z_inv)), bateria=W(sum(anc_b, Vector()) / len(anc_b)), medidor=W(me + Vector((0, -.12, 0))), tablero=W(ta + Vector((0, -.10, 0))),
                rutas=dict(bajante=[W((xdc, y, zdc)), W((xdc, y, z_can)), W((-.10, y, z_can)), W((-.10, y, z_inv - .26))],
                           bateria=[W(anc_b[-1] + Vector((0, 0, .15))), W((xs[-1], -.17, z_can - .16)), W((.02, y, z_can - .08)), W((.02, y, z_inv - .26))],
                           red=[W((med, y, tierra_z)), W((med, y, me.z)), W((tab, y, me.z)), W((tab, y, z_can)), W((.16, y, z_can)), W((.16, y, z_inv - .26))],
                           casa=[W((.16, y, z_inv - .26)), W((.16, y, z_can)), W((tab, y, z_can)), W((tab, y, ta.z)), W((tab, y, zcasa))]))


def ruta_paneles(pv, xb, canto=.20, desde=None, alero=0.0):
    """Recorrido limpio: por el borde de abajo del campo, desde la esquina más lejana a la bajada, y por el canto del alero."""
    (a, b), (s0, _), M = pv["x"], pv["s"], pv["M"]
    x = desde if desde is not None else (a if abs(xb - a) > abs(b - xb) else b)
    z = pv["alza"] + .045
    return [M @ Vector(p) for p in ((x, s0 - .05, z), (xb, s0 - .05, z), (xb, alero - .06, .07), (xb, alero - .06, -canto - .03))]


# ======================================================== cámara y disolvencia ====
def camara(esc):
    """Misma dirección y misma óptica siempre; la distancia crece con `ancho` (metros que caben a lo ancho en el centro)."""
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = ANCHO, ALTO
    cd = bpy.data.cameras.new("Camara")
    cd.lens, cd.sensor_width, cd.clip_start, cd.clip_end = LENTE, 36, 1, 900
    ob = bpy.data.objects.new("Camara", cd)
    s.collection.objects.link(ob)
    d = esc["ancho"] / (36 / LENTE)
    az, el = CAM_AZ, CAM_EL
    ob.location = Vector(esc["centro"]) + d * Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    ob.rotation_euler = (Vector(esc["centro"]) - ob.location).to_track_quat("-Z", "Y").to_euler()
    cd.shift_y = esc.get("sube", 0.0)
    s.camera = ob
    return ob


def disolver(esc):
    """El suelo y lo que crece en él se funden a transparente en una elipse deformada con ruido, larga y suave.

    No se hace con materiales transparentes: dejarían ruido en el alfa. Las capas se renderizan con el suelo entero y aparte sale una
    imagen («mascara») con la opacidad de lo que ve cada píxel; empaquetar.py las multiplica. mascara() cambia de un modo a otro."""
    (cx, cy), (rx, ry), r0 = esc["suelo"]
    ng = bpy.data.node_groups.new("Disuelve", "ShaderNodeTree")
    ng.interface.new_socket("Shader", in_out="INPUT", socket_type="NodeSocketShader")
    ng.interface.new_socket("Duro", in_out="INPUT", socket_type="NodeSocketFloat")      # lo construido y las plantas aguantan más que el suelo
    ng.interface.new_socket("Claro", in_out="INPUT", socket_type="NodeSocketFloat")    # 1: vidrio que en los datos deja ver lo de detrás
    ng.interface.new_socket("Shader", in_out="OUTPUT", socket_type="NodeSocketShader")
    g = N(ng)
    ent, sa = ng.nodes.new("NodeGroupInput"), ng.nodes.new("NodeGroupOutput")
    P = g.pos()
    s = g.xyz(P)
    # la elipse va alineada con la cámara, no con la casa
    c, q = math.cos(CAM_AZ), math.sin(CAM_AZ)
    X, Y = g.op("SUBTRACT", s["X"], cx), g.op("SUBTRACT", s["Y"], cy)
    u = g.op("ADD", g.op("MULTIPLY", X, c), g.op("MULTIPLY", Y, q))
    v = g.op("SUBTRACT", g.op("MULTIPLY", Y, c), g.op("MULTIPLY", X, q))
    r = g.op("SQRT", g.op("ADD", g.op("POWER", g.op("ABSOLUTE", g.op("DIVIDE", u, rx)), 2.4), g.op("POWER", g.op("ABSOLUTE", g.op("DIVIDE", v, ry)), 2.4)))
    r = g.op("ADD", r, g.op("MULTIPLY", g.op("SUBTRACT", g.ruido(P, .22, 3), .5), .16))
    r = g.op("ADD", r, g.op("MULTIPLY", g.op("SUBTRACT", g.ruido(P, 1.6, 4), .5), .05))
    r = g.op("SUBTRACT", r, ent.outputs[1])
    a = g.rango(r, r0, 1.0, 1.0, 0.0)
    alto = g.rango(s["Z"], .9, 2.2, 0.0, 1.0)                     # muros y copas no se disuelven
    a = g.op("MAXIMUM", a, alto)
    mx, modo = g.n("MixShader"), g.n("Value")
    modo.name = "Modo"
    modo.outputs[0].default_value = 0.0
    g.pon(mx.inputs[0], modo.outputs[0])
    prof = g.n("Value")                                            # segunda imagen de datos: distancia a la cámara, 1 cerca y 0 lejos
    prof.name = "Prof"
    prof.outputs[0].default_value = 0.0
    dc = esc["ancho"] / (36 / LENTE)
    z = g.rango(g.n("CameraData").outputs["View Z Depth"], dc - PROF * esc["ancho"], dc + PROF * esc["ancho"], 1.0, 0.0, False)
    q = g.op("ADD", g.op("MULTIPLY", a, g.op("SUBTRACT", 1.0, prof.outputs[0])), g.op("MULTIPLY", z, prof.outputs[0]))
    cl = g.n("MixShader")
    g.pon(cl.inputs[0], ent.outputs[2])
    g.pon(cl.inputs[1], g.n("Emission", Color=g.n("CombineColor", Red=q, Green=q, Blue=q).outputs[0]).outputs[0]), g.pon(cl.inputs[2], g.n("BsdfTransparent").outputs[0])
    g.pon(mx.inputs[2], cl.outputs[0])
    ng.links.new(ent.outputs[0], mx.inputs[1]), ng.links.new(mx.outputs[0], sa.inputs[0])
    for m in bpy.data.materials:
        if not m.node_tree:
            continue
        o = next((n for n in m.node_tree.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
        if not o or not o.inputs[0].is_linked:
            continue
        de = o.inputs[0].links[0].from_socket
        gr = m.node_tree.nodes.new("ShaderNodeGroup")
        gr.node_tree = ng
        gr.inputs[1].default_value = 0.0 if any(q in m.name for q in ("cesped", "asfalto", "patio", "S_acera")) else 1.2 if any(q in m.name for q in ("pint_", "luna", "goma", "llanta", "faro", "piloto", "plastico_n", "furgon")) else .24
        gr.inputs[2].default_value = float("vidrio_claro" in m.name)
        m.node_tree.links.new(de, gr.inputs[0]), m.node_tree.links.new(gr.outputs[0], o.inputs[0])


def dato(cual=None):
    """None: render normal. «mascara» o «prof»: cada superficie emite ese dato en vez de su material."""
    n = bpy.data.node_groups["Disuelve"].nodes
    n["Modo"].outputs[0].default_value = 1.0 if cual else 0.0
    n["Prof"].outputs[0].default_value = 1.0 if cual == "prof" else 0.0


def recorte_equipos(margen=.022):
    """Caja (0-1, origen arriba) que contiene lo que cambia entre variantes, con margen para sombras y rebotes."""
    from bpy_extras.object_utils import world_to_camera_view as w2c
    s = bpy.context.scene
    P = []
    for q in ("bateria", "red"):
        for o in bpy.data.collections["eq_" + q].all_objects:
            obs = [(o, o.matrix_world)] if o.type == "MESH" else [(x, o.matrix_world @ x.matrix_world) for x in o.instance_collection.objects] if o.instance_collection else []
            P += [w2c(s, s.camera, M @ Vector(c)) for x, M in obs for c in x.bound_box]
    x, y = [p.x for p in P], [1 - p.y for p in P]
    r = (min(x) - margen, min(y) - margen, max(x) + margen, max(y) + margen)
    par = lambda v, n, f: 8 * f(v * n / 8) / n                        # múltiplos de 8 píxeles
    return par(r[0], ANCHO, math.floor), max(0, par(r[1], ALTO, math.floor)), par(r[2], ANCHO, math.ceil), min(1, par(r[3], ALTO, math.ceil))


def _tris(cols):
    """Triángulos (n, 3, 3) en mundo de todo lo que hay en esas colecciones, instancias incluidas."""
    dg = bpy.context.evaluated_depsgraph_get()
    quiero = {o.name for c in cols for o in c.all_objects}
    out = []
    for i in dg.object_instances:
        o = i.object
        if o.type != "MESH" or (i.parent or o).original.name not in quiero:
            continue
        me = o.data
        me.calc_loop_triangles()
        v = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", v)
        k = np.empty(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get("vertices", k)
        M = np.array(i.matrix_world)
        v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        out.append(v[k].reshape(-1, 3, 3))
    return np.concatenate(out)


def medidas(raiz, fuera=("jardin", "interior", "luminarias")):
    """Lo que la aplicación necesita para encuadrar, en fracción de la imagen: `caja` del edificio sin jardín [x0, y0, x1, y1], `alero`
    (lo más alto de su silueta), `techo` (la silueta, de izquierda a derecha) y `equipos` (caja de la pared de equipos)."""
    s = bpy.context.scene
    cam = s.camera
    V = np.array(cam.matrix_world.inverted())
    P = np.array(cam.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(), x=ANCHO, y=ALTO))
    Q = P @ V

    def plano(T):
        h = np.concatenate([T.reshape(-1, 3), np.ones((T.shape[0] * 3, 1))], 1) @ Q.T
        q = h[:, :2] / h[:, 3:]
        return np.stack([q[:, 0] * .5 + .5, .5 - q[:, 1] * .5], 1).reshape(-1, 3, 2)
    eq = [c for c in raiz.children if c.name.startswith("eq_")]
    ed = [c for c in raiz.children if c.name.split(".")[0] not in fuera]
    T = _tris(ed)
    T = T[T[:, :, 2].max(1) > .12]                                    # nada a ras de suelo
    t = plano(T)
    n = 300                                                            # silueta por columnas
    y = np.full(n + 1, np.inf)
    for a, b in ((0, 1), (1, 2), (2, 0)):
        p, q = t[:, a], t[:, b]
        c = p[:, 0] > q[:, 0]
        p, q = np.where(c[:, None], q, p), np.where(c[:, None], p, q)
        i0, i1 = np.ceil(p[:, 0] * n).astype(int), np.floor(q[:, 0] * n).astype(int)
        for k in range(int(max((i1 - i0).max(), 0)) + 1):
            j = i0 + k
            ok = (j <= i1) & (j >= 0) & (j <= n)
            f = (j[ok] / n - p[ok, 0]) / np.maximum(q[ok, 0] - p[ok, 0], 1e-9)
            np.minimum.at(y, j[ok], p[ok, 1] + (q[ok, 1] - p[ok, 1]) * f)
    m = np.isfinite(y)
    sil = [[round(j / n, 4), round(float(y[j]), 4)] for j in range(n + 1) if m[j]]
    linea = [sil[0]]                                                   # solo donde dobla
    for i in range(1, len(sil) - 1):
        a, b, c = linea[-1], sil[i], sil[i + 1]
        if abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 2.5e-5:
            linea.append(b)
    r4 = lambda *v: [round(float(x), 4) for x in v]
    e = plano(_tris(eq)).reshape(-1, 2)
    p = t.reshape(-1, 2)
    return dict(caja=r4(p[:, 0].min(), p[:, 1].min(), p[:, 0].max(), p[:, 1].max()), alero=r4(p[:, 1].min())[0], techo=linea + [sil[-1]],
                equipos=r4(e[:, 0].min(), e[:, 1].min(), e[:, 0].max(), e[:, 1].max()))


def zona_detalle(eq, margen=.045):
    """Caja del recorte de equipos a mayor resolución: la de los equipos con aire alrededor, a múltiplos de 8 píxeles."""
    x0, y0, x1, y1 = eq
    f = lambda v, n, g: g(v * n / 8) * 8 / n
    return max(0, f(x0 - margen, ANCHO, math.floor)), max(0, f(y0 - margen, ALTO, math.floor)), min(1, f(x1 + margen, ANCHO, math.ceil)), min(1, f(y1 + margen, ALTO, math.ceil))


# ================================================================== luces ====
HORAS = [("sol0", .035), ("sol1", .16), ("sol2", .33), ("sol3", .50), ("sol4", .67), ("sol5", .84), ("sol6", .965)]     # fracción del día


def sol_en(t):
    """(acimut, elevación) en grados en el equinoccio, t de 0 (salida) a 1 (puesta)."""
    h = (t - .5) * math.pi
    el = math.asin(math.cos(LAT) * math.cos(h))
    az = math.degrees(math.atan2(-math.sin(h), -math.sin(LAT) * math.cos(h))) % 360
    return az, math.degrees(el)


def color_sol(el):
    """Color e intensidad del sol por masa de aire (Kasten-Young), con Rayleigh, ozono y aerosol marino."""
    z = 90 - el
    m = 1 / (math.cos(math.radians(z)) + .50572 * (96.07995 - z) ** -1.6364)
    T = [math.exp(-m * (.008735 * l ** -4.08 + .10 * l ** -1.1 + o3)) for l, o3 in ((.610, .030), (.550, .026), (.465, .003))]
    return T


def haz(az, el=None):
    a = math.radians(az - RUMBO + 180)
    d = Vector((math.sin(a), math.cos(a), 0)) * math.cos(math.radians(el)) + Vector((0, 0, math.sin(math.radians(el))))
    return d                                                          # hacia el sol


def _sun(nombre, d, color, fuerza, ang):
    l = bpy.data.lights.new(nombre, "SUN")
    l.energy, l.color, l.angle = fuerza, color, math.radians(ang)
    o = bpy.data.objects.new(nombre, l)
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def area(nombre, loc, hacia, tam, w, color=CALIDA2, capa="interior", apertura=None):
    o = kit.panel_luz(f"{capa}:{nombre}", loc, hacia, tam, w, color, apertura=apertura)
    o["capa"] = capa
    return o


def foco(nombre, loc, hacia, w, ang=50, color=CALIDA2, capa="exterior", radio=.03, mezcla=.6):
    l = bpy.data.lights.new(nombre, "SPOT")
    l.energy, l.color, l.spot_size, l.spot_blend, l.shadow_soft_size = w, color, math.radians(ang), mezcla, radio
    o = bpy.data.objects.new(f"{capa}:{nombre}", l)
    o.location, o["capa"] = loc, capa
    o.rotation_euler = (Vector(hacia) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def punto(nombre, loc, w, color=CALIDA2, capa="interior", radio=.08):
    l = bpy.data.lights.new(nombre, "POINT")
    l.energy, l.color, l.shadow_soft_size = w, color, radio
    o = bpy.data.objects.new(f"{capa}:{nombre}", l)
    o.location, o["capa"] = loc, capa
    bpy.context.scene.collection.objects.link(o)
    return o


def mundos():
    """Cielo de día (atmósfera de Blender sin disco), crepúsculo y noche."""
    out = {}
    w = bpy.data.worlds.new("cielo")
    g = N(w.node_tree)
    sk = g.n("TexSky")
    sk.sky_type, sk.sun_disc = "MULTIPLE_SCATTERING", False
    sk.sun_elevation, sk.sun_rotation = math.radians(58), math.radians(180 - RUMBO + 180)
    for a, v in (("air_density", 1.0), ("aerosol_density", 1.6), ("ozone_density", 1.0)):
        if hasattr(sk, a):
            setattr(sk, a, v)
    hs = g.n("HueSaturation", Saturation=.48, Color=sk.outputs[0])
    out["cielo"] = (w, g, hs.outputs[0], .105)

    def grad(nombre, paradas, f, brillo=None):
        w = bpy.data.worlds.new(nombre)
        g = N(w.node_tree)
        D = g.n("TexCoord").outputs["Generated"]
        s = g.xyz(D)
        r = g.n("ValToRGB", Fac=g.rango(s["Z"], -.1, 1.0, 0, 1, False))
        e = r.color_ramp.elements
        for i, (p, c) in enumerate(paradas):
            x = e[i] if i < 2 else e.new(p)
            x.position, x.color = p, (*c, 1)
        c = r.outputs[0]
        if brillo:
            d, col, k, exp = brillo
            dot = g.n("VectorMath", operation="DOT_PRODUCT")
            g.pon(dot.inputs[0], D)
            dot.inputs[1].default_value = d
            q = g.op("MULTIPLY", g.op("POWER", g.op("MAXIMUM", dot.outputs["Value"], 0.0), exp), k)
            c = g.mez(1.0, c, g.por(col, q), "ADD")
        out[nombre] = (w, g, c, f)
    oeste = haz(268, 2)
    grad("crepusculo", [(0.0, (.10, .085, .10)), (.09, (.50, .30, .24)), (.20, (.34, .30, .36)), (.42, (.15, .20, .36)), (1.0, (.055, .095, .23))], 1.0,
         (tuple(oeste), (1.0, .42, .16), 2.6, 7.0))
    grad("noche", [(0.0, (.020, .030, .050)), (.10, (.060, .085, .14)), (.35, (.030, .050, .105)), (1.0, (.012, .024, .062))], 1.0)
    for w, g, c, f in out.values():
        bg = next((n for n in w.node_tree.nodes if n.type == "BACKGROUND"), None) or g.n("Background")
        o = next((n for n in w.node_tree.nodes if n.type == "OUTPUT_WORLD"), None) or g.n("OutputWorld")
        g.pon(bg.inputs["Color"], c)
        bg.inputs["Strength"].default_value = f
        w.node_tree.links.new(bg.outputs[0], o.inputs[0])
    out["negro"] = (bpy.data.worlds.new("negro"),)
    n = out["negro"][0].node_tree
    for x in n.nodes:
        if x.type == "BACKGROUND":
            x.inputs["Color"].default_value, x.inputs["Strength"].default_value = (0, 0, 0, 1), 0
    return out


CAPAS = [h for h, _ in HORAS] + ["cielo", "crepusculo", "noche", "interior", "exterior"]
_L = {}


def montar_luces():
    """Crea el sol de cada hora, los tres cielos y la luna. Las luces de la casa las puso ya el edificio."""
    _L.clear()
    _L["mundos"] = mundos()
    _L["sol"] = {}
    ref = max(color_sol(sol_en(.5)[1]))
    for n, t in HORAS:
        az, el = sol_en(t)
        T = color_sol(max(el, 2.5))
        k = max(T)
        fuerza = 6.6 * (k / ref) ** .35                                # al amanecer se conserva más de lo real: es lo que haría la exposición de una cámara
        _L["sol"][n] = _sun(n, haz(az, max(el, 5.0)), tuple(x / k for x in T), fuerza, 1.6 if 10 < el else 2.6)
    _L["luna"] = _sun("luna", haz(318, 47), (.52, .68, 1.0), .75, 1.2)


def capa(cuales):
    """Deja encendidas solo las capas pedidas (una o varias). Los cielos no se pueden sumar entre sí en un mismo render."""
    cuales = {cuales} if isinstance(cuales, str) else set(cuales)
    s = bpy.context.scene
    for n, o in _L["sol"].items():
        o.hide_render = n not in cuales
    _L["luna"].hide_render = "noche" not in cuales
    for o in s.objects:
        if o.get("capa"):
            o.hide_render = o["capa"] not in cuales
    for q, l in EMISIVOS.items():
        for n, f in l:
            m = bpy.data.materials.get(n)
            if m:
                p = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
                p.inputs["Emission Strength"].default_value = f if q in cuales else 0.0
    cielo = [c for c in ("cielo", "crepusculo", "noche") if c in cuales]
    s.world = _L["mundos"][cielo[0] if cielo else "negro"][0]


# ================================================================= escena ====
def ajustes(muestras=128, escala=100, umbral=.01, cpu=False):
    s = bpy.context.scene
    r, c = s.render, s.cycles
    r.engine = "CYCLES"
    c.device = "CPU" if cpu or not kit.gpu() else "GPU"
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold = muestras, True, umbral
    c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
    try:
        c.denoising_use_gpu = c.device == "GPU"
        c.denoising_prefilter = "ACCURATE"
    except Exception:
        pass
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 8, 4, 4, 4, 24
    c.sample_clamp_direct, c.sample_clamp_indirect = 0.0, 8.0
    c.blur_glossy, c.caustics_reflective, c.caustics_refractive, c.seed = .5, False, False, 7
    r.film_transparent, r.use_persistent_data = True, True
    r.resolution_percentage = escala
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "OPEN_EXR", "RGBA", "16"
    r.image_settings.exr_codec = "ZIP"
    r.use_compositing = False
    s.view_settings.view_transform = "Standard"


def arcilla():
    """Maqueta: todo en yeso claro, con el vidrio, el agua y los paneles en grises más oscuros para que se lean."""
    for m in bpy.data.materials:
        if not m.node_tree or not any(n.type == "OUTPUT_MATERIAL" for n in m.node_tree.nodes):
            continue
        n = m.name
        if n in ("E_celda", "E_reverso"):
            continue
        c, r = (.50, .49, .47), .85
        if "vidrio" in n or "luna" in n:
            c, r = (.10, .11, .12), .12
        elif "agua" in n:
            c, r = (.16, .18, .20), .06
        elif "cesped" in n or "asfalto" in n or "patio" in n:
            c = (.40, .395, .38)
        elif n in ("E_grafito",) or n.startswith("C_") or "equipo" in n:
            c, r = (.74, .73, .71), .5
        elif "bronce" in n or "hueco" in n or "goma" in n:
            c = (.16, .155, .15)
        elif any(q in n for q in ("palma", "platano", "copa", "lengua", "fuente", "maiz")):
            c = (.44, .45, .41)
        g = N(m.node_tree)
        p = g.n("BsdfPrincipled", Base_Color=(*c, 1), Roughness=r)
        m.node_tree.links.new(p.outputs[0], sal(m).inputs[0])


def abrir(modulo, maqueta=False):
    """Construye el edificio con sus luces y su cámara. maqueta: arcilla gris, sin césped."""
    import importlib
    m = importlib.import_module(modulo)
    kit.nueva_escena()
    for v in EMISIVOS.values():
        v.clear()
    raiz = kit.coleccion(modulo)
    datos = m.construir(raiz)
    camara(m.ESCENA)
    if maqueta:
        arcilla()
    else:
        disolver(m.ESCENA)
    montar_luces()
    bpy.context.view_layer.update()                                   # sin esto, recorte_equipos() lee matrices viejas
    datos["raiz"] = raiz
    return m, datos


VARIANTES = {"inyeccion": {"red"}, "hibrido": {"red", "bateria"}, "aislado": {"bateria"}}


def variante(v):
    for q in ("red", "bateria"):
        for c in bpy.data.collections:
            if c.name.startswith("eq_" + q):
                c.hide_render = q not in VARIANTES[v]


def columnas(raiz):
    return {k: kit.coleccion("eq_" + k, raiz) for k in ("fijo", "bateria", "red")}


# ================================================================ anclajes ====
def anclar(datos, id_, esc):
    """Proyecta anclajes y recorridos a la imagen (0-1, origen arriba a la izquierda) y marca con rayos los tramos ocultos."""
    from bpy_extras.object_utils import world_to_camera_view as w2c
    s = bpy.context.scene
    cam = s.camera
    dg = bpy.context.evaluated_depsgraph_get()
    dc = esc["ancho"] / (36 / LENTE)

    def p2(p):
        q = w2c(s, cam, Vector(p))
        return [round(q.x, 4), round(1 - q.y, 4)], q.z

    def oculto(p):
        o = cam.matrix_world.translation
        d = Vector(p) - o
        for _ in range(12):
            ok, loc, _n, _i, ob, _m = s.ray_cast(dg, o, d.normalized(), distance=max(d.length - .13, 0))
            if not ok:
                return False
            ms = ob.data.materials if ob and ob.type == "MESH" else []
            if ms and ms[0] and "vidrio" in ms[0].name:
                o = loc + d.normalized() * .02
                d = Vector(p) - o
                continue
            return True
        return True
    anc = {}
    for k, p in datos["anclajes"].items():
        xy, z = p2(p)
        anc[k] = dict(x=xy[0], y=xy[1], prof=round(z - dc, 2))
    flu = {}
    for k, pts in datos["flujos"].items():
        P = []
        pts = [Vector(p) for p in pts]
        dentro = datos.get("tapado", {}).get(k, len(pts))             # desde ese punto el cable va por dentro del edificio
        corte = None
        for i_, (a, b) in enumerate(zip(pts, pts[1:])):
            if i_ == dentro:
                corte = len(P)
            n = max(1, int((b - a).length / .15))
            P += [a.lerp(b, i / n) for i in range(n)]
        P.append(pts[-1])
        ac, tr = [], []
        for i_, p in enumerate(P):
            xy, z = p2(p)
            o = oculto(p) or (corte is not None and i_ > corte)
            if tr and tr[-1]["oculto"] != o:
                tr[-1]["puntos"].append([*xy, round(z - dc, 2)])
            if not tr or tr[-1]["oculto"] != o:
                tr.append(dict(oculto=o, puntos=[]))
            tr[-1]["puntos"].append([*xy, round(z - dc, 2)])
        for t in tr:                                                  # menos puntos: solo donde dobla
            q = t["puntos"]
            keep = [q[0]]
            for i in range(1, len(q) - 1):
                a, b, c = keep[-1], q[i], q[i + 1]
                if abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 2e-6:
                    keep.append(b)
            t["puntos"] = keep + q[-1:]
        flu[k] = dict(prof=round(sum(p2(p)[1] for p in P) / len(P) - dc, 2), tramos=tr)
    return anc, flu
