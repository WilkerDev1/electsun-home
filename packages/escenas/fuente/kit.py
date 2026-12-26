"""Kit común de los teasers 3D de Electsun (Blender 5.2, bpy).

Todo es procedural y reproducible: cada escena es un script que llama a este kit, sin archivos .blend como fuente.
Unidades en metros, Z arriba. El frente de los equipos mira a -Y.

Convenciones de animación:
- SEQ fotogramas (1..SEQ) van ligados al scroll; LOOP fotogramas (SEQ+1..SEQ+LOOP) son el bucle final con la cámara quieta.
- La fase de energía avanza 1 vuelta entera cada LOOP fotogramas, así que el bucle cierra sin salto.
"""
import json
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
FPS = 24
SEQ, LOOP = 240, 144
AMBAR = (1.0, 0.342, 0.011)       # #ff9e1b en lineal
VELLUM = (0.871, 0.863, 0.815)    # #f0efe9 en lineal
ONIX = (0.0048, 0.0044, 0.0060)   # #0f0e12 en lineal


# ---------------------------------------------------------------- escena ----
def nueva_escena(seq=SEQ, loop=LOOP):
    """Escena vacía con unidades, color y rango de fotogramas."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.fps = FPS
    s.frame_start, s.frame_end = 1, seq + loop
    s["seq"], s["loop"] = seq, loop
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.render.dither_intensity = 1.0
    w = bpy.data.worlds.new("Mundo")
    s.world = w
    fondo(ONIX, 0.0)
    return s


def fondo(color, fuerza=1.0):
    """Color liso del mundo."""
    w = bpy.context.scene.world
    try:
        w.use_nodes = True
    except Exception:
        pass
    n = w.node_tree.nodes.get("Background") or w.node_tree.nodes.new("ShaderNodeBackground")
    n.inputs["Color"].default_value = (*color, 1)
    n.inputs["Strength"].default_value = fuerza
    return w


def coleccion(nombre, padre=None):
    c = bpy.data.collections.get(nombre)
    if c is None:
        c = bpy.data.collections.new(nombre)
        (padre or bpy.context.scene.collection).children.link(c)
    return c


def _enlazar(ob, col=None):
    (col or bpy.context.scene.collection).objects.link(ob)
    return ob


def instancia(col, loc=(0, 0, 0), rot_z=0.0, escala=1.0, destino=None, nombre=None):
    """Instancia una colección (barata: comparte la malla). Para repetir equipos cientos de veces."""
    e = bpy.data.objects.new(nombre or f"i_{col.name}", None)
    e.instance_type, e.instance_collection = "COLLECTION", col
    e.location, e.rotation_euler, e.scale = loc, (0, 0, rot_z), (escala,) * 3
    return _enlazar(e, destino)


def biblioteca(nombre):
    """Colección fuera de la escena (no se renderiza), para usar con instancia()."""
    return bpy.data.collections.get(nombre) or bpy.data.collections.new(nombre)


# -------------------------------------------------------------- materiales ----
def _mat(nombre):
    m = bpy.data.materials.get(nombre)
    if m:
        return m, None, None
    m = bpy.data.materials.new(nombre)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    if p is None:
        p = nt.nodes.new("ShaderNodeBsdfPrincipled")
        o = nt.nodes.get("Material Output") or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(p.outputs[0], o.inputs[0])
    return m, nt, p


def material(nombre, color=(0.4, 0.4, 0.4), metal=0.0, rugosidad=0.4, variacion=0.0, escala=6.0, relieve=0.0,
             barniz=0.0, cepillado=None, emision=None, fuerza=0.0):
    """Material físico simple. `variacion` ensucia la rugosidad con ruido (0-0.2), `relieve` añade microrrelieve
    (0-0.2) y `cepillado` ('X','Y','Z') estira el ruido en ese eje, como un metal cepillado."""
    m, nt, p = _mat(nombre)
    if nt is None:
        return m
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rugosidad
    p.inputs["Coat Weight"].default_value = barniz
    p.inputs["Coat Roughness"].default_value = 0.08
    if emision:
        p.inputs["Emission Color"].default_value = (*emision, 1)
        p.inputs["Emission Strength"].default_value = fuerza
    if variacion or relieve:
        N = nt.nodes.new
        co, mp, no = N("ShaderNodeTexCoord"), N("ShaderNodeMapping"), N("ShaderNodeTexNoise")
        esc = [escala] * 3
        if cepillado:
            esc = [escala * 60] * 3
            esc["XYZ".index(cepillado)] = escala * 0.6
        mp.inputs["Scale"].default_value = esc
        no.inputs["Scale"].default_value = 1.0
        no.inputs["Detail"].default_value = 5.0
        nt.links.new(co.outputs["Object"], mp.inputs[0])
        nt.links.new(mp.outputs[0], no.inputs["Vector"])
        if variacion:
            r = N("ShaderNodeMapRange")
            r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = 0.3, 0.7
            r.inputs["To Min"].default_value = max(0.02, rugosidad - variacion)
            r.inputs["To Max"].default_value = min(1.0, rugosidad + variacion)
            nt.links.new(no.outputs[0], r.inputs["Value"])
            nt.links.new(r.outputs[0], p.inputs["Roughness"])
        if relieve:
            b = N("ShaderNodeBump")
            b.inputs["Strength"].default_value = relieve
            b.inputs["Distance"].default_value = 0.001
            nt.links.new(no.outputs[0], b.inputs["Height"])
            nt.links.new(b.outputs[0], p.inputs["Normal"])
    return m


def M(nombre):
    """Paleta común. Monocroma y fría/neutra; el ámbar se reserva para la energía."""
    t = {
        "aluminio": dict(color=(0.50, 0.505, 0.52), metal=1, rugosidad=0.40, variacion=0.012, escala=3, relieve=0.03),
        "acero": dict(color=(0.36, 0.365, 0.38), metal=1, rugosidad=0.36, variacion=0.02, escala=2.5, relieve=0.04),
        "cepillado": dict(color=(0.44, 0.445, 0.46), metal=1, rugosidad=0.32, variacion=0.08, escala=2, relieve=0.05, cepillado="X"),
        "grafito": dict(color=(0.055, 0.056, 0.062), metal=0.9, rugosidad=0.42, variacion=0.02, escala=4, relieve=0.04),
        "negro": dict(color=(0.010, 0.010, 0.012), metal=0.0, rugosidad=0.5, variacion=0.05, escala=8),
        "negro_brillo": dict(color=(0.006, 0.006, 0.008), metal=0.0, rugosidad=0.12, barniz=1.0),
        "blanco": dict(color=(0.78, 0.78, 0.76), metal=0.0, rugosidad=0.38, variacion=0.04, escala=5, relieve=0.02),
        "goma": dict(color=(0.012, 0.012, 0.013), rugosidad=0.75),
        "concreto": dict(color=(0.16, 0.16, 0.165), rugosidad=0.78, variacion=0.12, escala=1.6, relieve=0.12),
        "suelo": dict(color=(0.050, 0.050, 0.056), metal=0.0, rugosidad=0.42, variacion=0.05, escala=0.35),
        "cobre": dict(color=(0.72, 0.30, 0.13), metal=1, rugosidad=0.28, variacion=0.05, escala=5),
    }[nombre]
    return material(f"E_{nombre}", **t)


# ---------------------------------------------------------------- energía ----
def grupo_energia():
    """Grupo de nodos con la fase animada (una vuelta por bucle) y el brillo general (0-1), compartido por todo."""
    g = bpy.data.node_groups.get("Energia")
    if g:
        return g
    s = bpy.context.scene
    seq, loop = s["seq"], s["loop"]
    g = bpy.data.node_groups.new("Energia", "ShaderNodeTree")
    for n in ("Fase", "Nivel"):
        g.interface.new_socket(n, in_out="OUTPUT", socket_type="NodeSocketFloat")
    out = g.nodes.new("NodeGroupOutput")
    for i, n in enumerate(("Fase", "Nivel")):
        v = g.nodes.new("ShaderNodeValue")
        v.name = n
        v.outputs[0].default_value = 1.0
        g.links.new(v.outputs[0], out.inputs[i])
    fase = g.nodes["Fase"].outputs[0]
    for f in (1, seq + 1, seq + loop + 1):
        fase.default_value = (f - (seq + 1)) / loop
        fase.keyframe_insert("default_value", frame=f)
    lineal(g)
    return g


def nivel_energia(claves):
    """Enciende o apaga toda la energía: [(fotograma, 0..1), ...]. Debe quedar constante durante el bucle."""
    g = grupo_energia()
    v = g.nodes["Nivel"].outputs[0]
    for f, x in claves:
        v.default_value = x
        v.keyframe_insert("default_value", frame=f)


def curvas(id_data):
    """Todas las FCurves de un datablock (acciones con capas de Blender 5)."""
    ad = id_data.animation_data
    if not ad or not ad.action:
        return []
    a = ad.action
    if hasattr(a, "layers"):
        return [fc for ly in a.layers for st in ly.strips for cb in st.channelbags for fc in cb.fcurves]
    return list(a.fcurves)


def lineal(id_data):
    for fc in curvas(id_data):
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"


def mat_energia(nombre="E_energia", periodo=1.6, vueltas=1, desfase=0.0, fuerza=14.0, base=0.0, cola=5.0,
                color=AMBAR, fondo_color=(0.02, 0.02, 0.022), rugosidad=0.35):
    """Pulsos de luz que recorren el atributo `largo` (metros, lo pone tubo()). `periodo`: metros entre pulsos;
    `vueltas`: periodos que avanza por bucle (entero, para que cierre); `cola`: a mayor, pulso más corto."""
    m, nt, p = _mat(nombre)
    if nt is None:
        return m
    N, L = nt.nodes.new, nt.links.new
    p.inputs["Base Color"].default_value = (*fondo_color, 1)
    p.inputs["Roughness"].default_value = rugosidad
    at, ge = N("ShaderNodeAttribute"), N("ShaderNodeGroup")
    at.attribute_name = "largo"
    ge.node_tree = grupo_energia()

    def op(tipo, a, b=None):
        n = N("ShaderNodeMath")
        n.operation = tipo
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                L(x, n.inputs[i])
        return n.outputs[0]

    u = op("DIVIDE", at.outputs["Fac"], periodo)
    u = op("SUBTRACT", u, op("MULTIPLY", ge.outputs["Fase"], float(vueltas)))
    t = op("FRACT", op("ADD", u, 1000.0 + desfase))
    cabeza = op("SMOOTH_MIN", op("MULTIPLY", op("SUBTRACT", 1.0, t), 14.0), 1.0)  # frente suave
    cabeza.node.inputs[2].default_value = 0.3
    pulso = op("MULTIPLY", op("POWER", t, cola), cabeza)
    e = op("MULTIPLY", op("ADD", op("MULTIPLY", pulso, fuerza), base), ge.outputs["Nivel"])
    p.inputs["Emission Color"].default_value = (*color, 1)
    L(e, p.inputs["Emission Strength"])
    return m


def mat_luz(nombre, color=AMBAR, fuerza=6.0, con_energia=True, pulso=0.0):
    """Emisión fija (LED). Con `con_energia` sigue el nivel general; `pulso` (0-1) la hace respirar una vez por bucle."""
    m, nt, p = _mat(nombre)
    if nt is None:
        return m
    p.inputs["Base Color"].default_value = (0.01, 0.01, 0.01, 1)
    p.inputs["Emission Color"].default_value = (*color, 1)
    p.inputs["Emission Strength"].default_value = fuerza
    if con_energia:
        N, L = nt.nodes.new, nt.links.new
        ge = N("ShaderNodeGroup")
        ge.node_tree = grupo_energia()
        a, c, b, d = (N("ShaderNodeMath") for _ in range(4))
        a.operation, c.operation, b.operation, d.operation = "MULTIPLY", "COSINE", "MULTIPLY_ADD", "MULTIPLY"
        L(ge.outputs["Fase"], a.inputs[0])
        a.inputs[1].default_value = 2 * math.pi
        L(a.outputs[0], c.inputs[0])
        L(c.outputs[0], b.inputs[0])
        b.inputs[1].default_value = pulso * fuerza * 0.5
        b.inputs[2].default_value = fuerza * (1 - pulso * 0.5)
        L(b.outputs[0], d.inputs[0])
        L(ge.outputs["Nivel"], d.inputs[1])
        L(d.outputs[0], p.inputs["Emission Strength"])
    return m


# --------------------------------------------------------------- geometría ----
def objeto(nombre, bm, mat=None, col=None, loc=(0, 0, 0), suave=True):
    me = bpy.data.meshes.new(nombre)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    if suave:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if mat:
        me.materials.append(mat)
    ob = bpy.data.objects.new(nombre, me)
    ob.location = loc
    return _enlazar(ob, col)


def biselar(ob, ancho=0.004, seg=3, angulo=35):
    md = ob.modifiers.new("Bisel", "BEVEL")
    md.width, md.segments, md.limit_method = ancho, seg, "ANGLE"
    md.angle_limit = math.radians(angulo)
    md.harden_normals = True
    md.miter_outer = "MITER_ARC"
    return ob


def caja(nombre, dim, loc=(0, 0, 0), mat=None, col=None, bisel=0.004, seg=3, origen="centro"):
    """Caja biselada. `origen='base'`: loc es el centro de la base."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    dz = 0.5 if origen == "base" else 0.0
    for v in bm.verts:
        v.co = Vector((v.co.x * dim[0], v.co.y * dim[1], (v.co.z + dz) * dim[2]))
    ob = objeto(nombre, bm, mat, col, loc, suave=bisel > 0)
    return biselar(ob, min(bisel, min(dim) * 0.45), seg) if bisel > 0 else ob


def cajas(nombre, lista, mat=None, col=None, bisel=0.0, seg=2, loc=(0, 0, 0)):
    """Muchas cajas en una sola malla: lista de (centro, dim) o (centro, dim, Matrix 3x3)."""
    bm = bmesh.new()
    for it in lista:
        c, d = Vector(it[0]), it[1]
        r = it[2] if len(it) > 2 else Matrix.Identity(3)
        g = bmesh.ops.create_cube(bm, size=1)["verts"]
        for v in g:
            v.co = r @ Vector((v.co.x * d[0], v.co.y * d[1], v.co.z * d[2])) + c
    ob = objeto(nombre, bm, mat, col, loc, suave=bisel > 0)
    return biselar(ob, bisel, seg) if bisel > 0 else ob


def cilindro(nombre, r, h, loc=(0, 0, 0), mat=None, col=None, eje="Z", lados=48, bisel=0.002, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=lados, radius1=r, radius2=r if r2 is None else r2, depth=h)
    rot = {"X": Matrix.Rotation(math.pi / 2, 3, "Y"), "Y": Matrix.Rotation(math.pi / 2, 3, "X"), "Z": Matrix.Identity(3)}[eje]
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=rot)
    ob = objeto(nombre, bm, mat, col, loc)
    return biselar(ob, bisel, 2, 50) if bisel else ob


def poligono_redondeado(w, h, r, n=8):
    """Contorno 2D de un rectángulo redondeado, centrado."""
    pts = []
    for cx, cy, a0 in ((w/2-r, h/2-r, 0), (-w/2+r, h/2-r, 90), (-w/2+r, -h/2+r, 180), (w/2-r, -h/2+r, 270)):
        pts += [(cx + r*math.cos(math.radians(a0 + 90*i/n)), cy + r*math.sin(math.radians(a0 + 90*i/n))) for i in range(n+1)]
    return pts


def losa(nombre, w, h, prof, r=0.03, loc=(0, 0, 0), mat=None, col=None, bisel=0.004, plano="XZ", n=10, seg=3):
    """Placa de esquinas redondeadas. plano 'XZ' = frontal (mira a -Y), 'XY' = tumbada."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, 0, y) if plano == "XZ" else (x, y, 0)) for x, y in poligono_redondeado(w, h, r, n)]
    f = bm.faces.new(vs)
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    d = Vector((0, prof, 0)) if plano == "XZ" else Vector((0, 0, prof))
    for v in (e for e in ex["geom"] if isinstance(e, bmesh.types.BMVert)):
        v.co += d
    bmesh.ops.translate(bm, verts=bm.verts, vec=-d / 2)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = objeto(nombre, bm, mat, col, loc)
    return biselar(ob, bisel, seg, 50) if bisel else ob


def suavizar_ruta(puntos, radio=0.08, n=8):
    """Polilínea con codos redondeados de `radio` (como un tubo doblado)."""
    P = [Vector(p) for p in puntos]
    out = [P[0]]
    for a, b, c in zip(P, P[1:], P[2:]):
        u, v = (a - b), (c - b)
        ang = u.angle(v, math.pi)
        if ang > math.pi - 0.02:
            out.append(b)
            continue
        d = min(radio / math.tan(ang / 2), u.length * 0.49, v.length * 0.49)
        r = d * math.tan(ang / 2)
        u.normalize(), v.normalize()
        cen = b + (u + v).normalized() * (r / math.sin(ang / 2))
        p0, p1 = b + u * d - cen, b + v * d - cen
        eje, tot = p0.cross(p1).normalized(), p0.angle(p1)
        out += [cen + Quaternion(eje, tot * i / n) @ p0 for i in range(n + 1)]
    return out + [P[-1]]


def tubo(nombre, puntos, radio=0.012, mat=None, col=None, codo=None, lados=20, paso=0.04, inicio=0.0, perfil=None):
    """Tubo por una ruta con el atributo `largo` (metros desde el inicio), que usa mat_energia().
    `codo`: radio de los dobleces. `perfil`: lista de (x, y) para una pletina en vez de un círculo."""
    P = suavizar_ruta(puntos, codo) if codo else [Vector(p) for p in puntos]
    R = [P[0]]
    for a, b in zip(P, P[1:]):
        k = max(1, int((b - a).length / paso))
        R += [a.lerp(b, i / k) for i in range(1, k + 1)]
    T = [(R[min(i + 1, len(R) - 1)] - R[max(i - 1, 0)]).normalized() for i in range(len(R))]
    ref = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((0, 1, 0))
    nn = (ref - T[0] * ref.dot(T[0])).normalized()
    sec = perfil or [(radio * math.cos(2*math.pi*i/lados), radio * math.sin(2*math.pi*i/lados)) for i in range(lados)]
    bm = bmesh.new()
    capa = bm.verts.layers.float.new("largo")
    prev, largo, anillos = None, inicio, []
    for i, (p, t) in enumerate(zip(R, T)):
        if prev is not None:
            nn = T[i-1].rotation_difference(t) @ nn
            largo += (p - prev).length
        bb = t.cross(nn)
        an = []
        for x, y in sec:
            v = bm.verts.new(p + nn * x + bb * y)
            v[capa] = largo
            an.append(v)
        anillos.append(an)
        prev = p
    m = len(sec)
    for A, B in zip(anillos, anillos[1:]):
        for j in range(m):
            bm.faces.new((A[j], A[(j+1) % m], B[(j+1) % m], B[j]))
    bm.faces.new(anillos[0][::-1]), bm.faces.new(anillos[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = objeto(nombre, bm, mat, col)
    ob["largo_total"] = largo
    return ob


# ------------------------------------------------------------------ marca ----
def emblema(nombre, alto=0.4, prof=0.01, loc=(0, 0, 0), mat=None, col=None, bisel=0.0, plano="XZ", engorde=0.0):
    """Emblema de Electsun extruido desde el SVG oficial. Mira a -Y (plano XZ) o hacia arriba (XY)."""
    d = json.load(open(os.path.join(AQUI, "emblema.json")))
    cu = bpy.data.curves.new(nombre, "CURVE")
    cu.dimensions, cu.fill_mode, cu.resolution_u = "2D", "BOTH", 1
    trazos = [[(x, y) for x, y in t] for t in d["trazos"]]
    trazos += [[(cx + r*math.cos(2*math.pi*i/40), cy + r*math.sin(2*math.pi*i/40)) for i in range(40)] for cx, cy, r in d["circulos"]]
    for t in trazos:
        sp = cu.splines.new("POLY")
        sp.points.add(len(t) - 1)
        sp.points.foreach_set("co", [c for x, y in t for c in (x*alto, y*alto, 0, 1)])
        sp.use_cyclic_u = True
    cu.extrude, cu.bevel_depth, cu.bevel_resolution, cu.offset = max(prof/2 - bisel, 0), bisel, 2, engorde - bisel
    tmp = bpy.data.objects.new(nombre, cu)
    bpy.context.scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if plano == "XZ":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi/2, 3, "X"))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = objeto(nombre, bm, mat, col, loc, suave=False)
    return ob


def grabar(ob, cortador, solver="EXACT"):
    """Resta `cortador` a `ob` (relieve hundido) y oculta el cortador. Llamar antes de biselar()."""
    raiz = bpy.context.scene.collection.objects      # las bibliotecas no están en la escena: se enlaza para evaluar
    puesto = ob.name not in raiz
    if puesto:
        raiz.link(ob)
    md = ob.modifiers.new("Grabado", "BOOLEAN")
    md.operation, md.object, md.solver = "DIFFERENCE", cortador, solver
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if puesto:
        raiz.unlink(ob)
    bpy.data.objects.remove(cortador)
    return ob


# --------------------------------------------------------- módulo fotovoltaico ----
def _imagen(nombre, arr, datos=False):
    im = bpy.data.images.get(nombre)
    if im:
        return im
    h, w = arr.shape[:2]
    im = bpy.data.images.new(nombre, w, h, alpha=False, float_buffer=False)
    if datos:
        im.colorspace_settings.name = "Non-Color"
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = arr if arr.ndim == 3 else arr[..., None]
    im.pixels.foreach_set(px.ravel())
    im.pack()
    return im


def mat_celda():
    """Celda monocristalina de media oblea con dedos y busbars, bajo vidrio (barniz del Principled)."""
    m, nt, p = _mat("E_celda")
    if nt is None:
        return m
    H, W = 1024, 2048                       # 91 x 182 mm: 0.09 mm por píxel
    x = np.linspace(0, 1, W, endpoint=False)[None, :].repeat(H, 0)
    y = np.linspace(0, 1, H, endpoint=False)[:, None].repeat(W, 1)
    mask = np.zeros((H, W), np.float32)
    ded = np.abs(((x * 130) % 1) - 0.5)     # dedos: finos, cada 1.4 mm, a lo largo de Y
    mask = np.maximum(mask, np.clip((0.045 - ded) / 0.03, 0, 1) * 0.35)
    bb = np.abs(((y * 8) % 1) - 0.5) / 8    # 8 busbars por media celda, a lo largo de X
    mask = np.maximum(mask, np.clip((0.0030 - bb) / 0.0012, 0, 1))
    pad = (np.abs(((x * 7) % 1) - 0.5) / 7 < 0.006) & (bb < 0.0065)   # pads de soldadura
    mask = np.maximum(mask, pad.astype(np.float32))
    im = _imagen("celda_mascara", mask, datos=True)
    N, L = nt.nodes.new, nt.links.new
    uv, tx = N("ShaderNodeUVMap"), N("ShaderNodeTexImage")
    uv.uv_map = "UVMap"
    tx.image, tx.interpolation = im, "Cubic"
    L(uv.outputs[0], tx.inputs[0])
    tono = N("ShaderNodeAttribute")
    tono.attribute_name = "tono"
    ramp = N("ShaderNodeMix")
    ramp.data_type = "RGBA"
    ramp.inputs["A"].default_value, ramp.inputs["B"].default_value = (0.0032, 0.0040, 0.0080, 1), (0.0065, 0.0085, 0.0170, 1)
    L(tono.outputs["Fac"], ramp.inputs["Factor"])
    mx = N("ShaderNodeMix")
    mx.data_type = "RGBA"
    mx.inputs["B"].default_value = (0.50, 0.51, 0.53, 1)
    L(tx.outputs[0], mx.inputs["Factor"])
    L(ramp.outputs["Result"], mx.inputs["A"])
    L(mx.outputs["Result"], p.inputs["Base Color"])
    L(tx.outputs[0], p.inputs["Metallic"])
    p.inputs["Roughness"].default_value = 0.30
    _vidrio(p)
    return m


def _vidrio(p):
    p.inputs["Coat Weight"].default_value = 1.0
    p.inputs["Coat Roughness"].default_value = 0.045
    p.inputs["Coat IOR"].default_value = 1.45


def mat_reverso():
    m, nt, p = _mat("E_reverso")
    if nt is None:
        return m
    p.inputs["Base Color"].default_value = (0.0035, 0.0035, 0.0045, 1)
    p.inputs["Roughness"].default_value = 0.5
    _vidrio(p)
    return m


MOD_W, MOD_H, MOD_E = 1.134, 2.278, 0.035


def modulo(nombre="modulo", col=None, columnas=6, filas=24, semilla=1):
    """Módulo de 144 medias celdas, todo negro, tumbado: cara de vidrio hacia +Z, centrado en XY, base en z=0.
    Devuelve la colección (biblioteca) para instanciar."""
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = biblioteca(nombre)
    W, H, E = MOD_W, MOD_H, MOD_E
    lab, zc = 0.011, E - 0.0016
    fr = M("grafito")
    cajas("marco", [((0, s*(H/2 - lab/2), E/2), (W, lab, E)) for s in (-1, 1)] +
          [((s*(W/2 - lab/2), 0, E/2), (lab, H - 2*lab, E)) for s in (-1, 1)], fr, c, bisel=0.0012, seg=2)
    caja("reverso", (W - 2*lab, H - 2*lab, 0.004), (0, 0, zc - 0.002), mat_reverso(), c, bisel=0)
    cw, ch, gx, gy, centro = 0.182, 0.0915, 0.0025, 0.0018, 0.014
    rnd = random.Random(semilla)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    ton = bm.verts.layers.float.new("tono")
    x0 = -(columnas*cw + (columnas-1)*gx)/2
    alto = filas*ch + (filas-2)*gy + centro
    ch_ = 0.009                                  # chaflán de la oblea
    for i in range(columnas):
        for j in range(filas):
            x = x0 + i*(cw+gx)
            y = -alto/2 + j*(ch+gy) + ((centro-gy) if j >= filas//2 else 0)
            arriba = j % 2 == 1
            pts = ([(0, 0), (cw, 0), (cw, ch-ch_), (cw-ch_, ch), (ch_, ch), (0, ch-ch_)] if arriba else
                   [(ch_, 0), (cw-ch_, 0), (cw, ch_), (cw, ch), (0, ch), (0, ch_)])
            t = rnd.random()
            vs = []
            for a, b in pts:
                v = bm.verts.new((x+a, y+b, zc + 0.0002))
                v[ton] = t
                vs.append(v)
            f = bm.faces.new(vs)
            for lp, (a, b) in zip(f.loops, pts):
                lp[uvl].uv = (a/cw, b/ch)
    objeto("celdas", bm, mat_celda(), c, suave=False)
    return c


# ----------------------------------------------------------------- equipos ----
def tornillos(nombre, puntos, r=0.007, col=None, mat=None, eje="Y"):
    """Cabezas hexagonales en una sola malla; miran a -Y (eje 'Y') o a +Z ('Z')."""
    bm = bmesh.new()
    for p in puntos:
        g = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=r*0.92, depth=r*0.9)["verts"]
        a = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=r*1.5, radius2=r*1.5, depth=r*0.3)["verts"]
        rot = Matrix.Rotation(math.pi/2, 3, "X") if eje == "Y" else Matrix.Identity(3)
        fuera = Vector((0, -1, 0)) if eje == "Y" else Vector((0, 0, 1))
        for v in g:
            v.co = rot @ v.co + Vector(p) + fuera * r * 0.6
        for v in a:
            v.co = rot @ v.co + Vector(p) + fuera * r * 0.15
    return objeto(nombre, bm, mat or M("aluminio"), col, suave=False)


def persiana(nombre, w, h, loc, col=None, mat=None, n=14, prof=0.03, ang=38):
    """Rejilla de ventilación: hueco oscuro, marco y lamas inclinadas. loc = centro de la cara frontal."""
    x, y, z = loc
    m = mat or M("acero")
    caja(nombre+"_f", (w, 0.004, h), (x, y+prof, z), M("negro"), col, bisel=0)
    b = 0.018
    cajas(nombre+"_m", [((x, y+prof/2, z+s*(h/2-b/2)), (w, prof, b)) for s in (-1, 1)] +
          [((x+s*(w/2-b/2), y+prof/2, z), (b, prof, h-2*b)) for s in (-1, 1)], m, col, bisel=0.002)
    r = Matrix.Rotation(math.radians(ang), 3, "X")
    paso = (h - 2*b)/n
    return cajas(nombre+"_l", [((x, y+prof*0.55, z-h/2+b+paso*(i+.5)), (w-2*b, paso*1.12, 0.0022), r) for i in range(n)], m, col, bisel=0.0007, seg=2)


def contenedor(nombre="contenedor", col=None, puertas=5, con_emblema=True, mat=None, mat_puerta=None, led=True):
    """Contenedor de baterías de 20 pies (6.06 x 2.44 x 2.90 m), base en z=0, frente a -Y, con el emblema hundido en la
    segunda puerta. Devuelve la colección para instanciar."""
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = biblioteca(nombre)
    L, W, H = 6.06, 2.44, 2.90
    ma, mp = mat or M("acero"), mat_puerta or M("aluminio")
    p, yf = 0.15, -W/2
    # Bastidor: postes, largueros y cantoneras con su ojo.
    cajas(nombre+"_bastidor",
          [((sx*(L/2-p/2), sy*(W/2-p/2), H/2), (p, p, H-0.236)) for sx in (-1, 1) for sy in (-1, 1)] +
          [((0, sy*(W/2-p/2), z), (L-2*p, p*0.8, 0.14)) for sy in (-1, 1) for z in (0.07, H-0.07)] +
          [((sx*(L/2-p/2), 0, z), (p*0.8, W-2*p, 0.14)) for sx in (-1, 1) for z in (0.07, H-0.07)], ma, c, bisel=0.006)
    esq = [((sx*(L/2-0.089), sy*(W/2-0.081), z)) for sx in (-1, 1) for sy in (-1, 1) for z in (0.059, H-0.059)]
    cajas(nombre+"_cantoneras", [(e, (0.186, 0.170, 0.126)) for e in esq], ma, c, bisel=0.010, seg=3)
    bm = bmesh.new()
    for e in esq:
        g = bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=0.032, radius2=0.032, depth=0.004)["verts"]
        s = -1 if e[1] < 0 else 1
        for v in g:
            v.co = Matrix.Rotation(math.pi/2, 3, "X") @ Vector((v.co.x, v.co.y*1.35, v.co.z)) + Vector((e[0], e[1]+s*0.0855, e[2]))
    objeto(nombre+"_ojos", bm, M("negro"), c, suave=False)
    caja(nombre+"_fondo", (L-0.2, W-0.28, H-0.2), (0, 0.02, H/2), M("negro"), c, bisel=0)
    # Techo nervado.
    nr = 26
    cajas(nombre+"_techo", [((0, 0, H-0.035), (L-0.3, W-0.3, 0.03))] +
          [((-L/2+0.28+i*(L-0.56)/(nr-1), 0, H-0.014), (0.09, W-0.34, 0.024)) for i in range(nr)], ma, c, bisel=0.006)
    # Laterales nervados.
    ns = 9
    cajas(nombre+"_lados", [((sx*(L/2-0.05), 0, H/2), (0.03, W-0.3, H-0.28)) for sx in (-1, 1)] +
          [((sx*(L/2-0.032), -W/2+0.30+i*(W-0.6)/(ns-1), H/2), (0.026, 0.13, H-0.34)) for sx in (-1, 1) for i in range(ns)], ma, c, bisel=0.008)
    cajas(nombre+"_trasera", [((-L/2+0.30+i*(L-0.6)/22, W/2-0.045, H/2), (0.14, 0.03, H-0.34)) for i in range(23)] +
          [((0, W/2-0.06, H/2), (L-0.3, 0.02, H-0.28))], ma, c, bisel=0.008)
    # Frente: columna técnica con dos rejillas y las puertas.
    x0, z0, z1 = -L/2+p+0.012, 0.155, H-0.155
    tec = 0.62
    cajas(nombre+"_tec", [((x0+tec/2, yf+0.035, z), (tec, 0.03, 0.05)) for z in (z0+0.025, 1.46, z1-0.025)], mp, c, bisel=0.003)
    persiana(nombre+"_r1", tec-0.02, 1.16, (x0+tec/2, yf+0.02, 2.10), c, mp, n=22)
    persiana(nombre+"_r2", tec-0.02, 1.22, (x0+tec/2, yf+0.02, 0.82), c, mp, n=23)
    xa = x0+tec+0.014
    w = (L/2-p-0.012-xa)/puertas
    ep, g = 0.045, 0.012
    for i in range(puertas):
        cx, alto = xa+w*(i+.5), z1-z0-0.01
        d = caja(f"{nombre}_puerta{i}", (w-g, ep, alto), (cx, yf+0.012+ep/2, (z0+z1)/2), mp, c, bisel=0)
        if con_emblema and i == 0:
            k = emblema("k", 0.70, 0.052, (cx, yf+0.012, 2.10))
            grabar(d, k)
            caja(nombre+"_emb_fondo", (0.76, 0.004, 0.78), (cx, yf+0.012+0.030, 2.10),
                 mat_luz("E_emblema", AMBAR, 1.4, pulso=0.35) if led else M("negro"), c, bisel=0)
        biselar(d, 0.0035, 3, 40)
        # Tirador embutido, bisagras y tornillos.
        hx = cx+w/2-0.085
        losa(f"{nombre}_t{i}", 0.040, 0.30, 0.008, 0.019, (hx, yf+0.012, 1.42), M("negro"), c, bisel=0.002)
        losa(f"{nombre}_t{i}b", 0.018, 0.22, 0.020, 0.008, (hx, yf+0.006, 1.42), M("cepillado"), c, bisel=0.003)
        for z in (0.42, 1.45, 2.48):
            cilindro(f"{nombre}_b{i}{z}", 0.011, 0.13, (cx-w/2, yf+0.012, z), M("acero"), c, lados=20)
        tornillos(f"{nombre}_s{i}", [(cx+sx*(w/2-0.035), yf+0.012, z) for sx in (-1, 1) for z in (z0+0.05, z1-0.05)], 0.006, c)
    return c


def inversor(nombre="inversor", col=None, w=0.52, h=0.68, prof=0.19):
    """Inversor híbrido de pared. Origen: centro de la cara trasera; frente a -Y."""
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = biblioteca(nombre)
    losa(nombre+"_cuerpo", w, h, prof*0.72, 0.045, (0, -prof*0.36, 0), M("grafito"), c, bisel=0.006)
    f = losa(nombre+"_frente", w-0.014, h-0.014, 0.034, 0.040, (0, -prof*0.72-0.021, 0), M("aluminio"), c, bisel=0)
    grabar(f, emblema("k", 0.17, 0.02, (0, -prof*0.72-0.038, 0.10)))
    biselar(f, 0.0030, 3, 40)
    yy = -prof*0.72-0.038
    caja(nombre+"_embf", (0.19, 0.002, 0.19), (0, yy+0.012, 0.10), mat_luz("E_emblema", AMBAR, 1.4, pulso=0.35), c, bisel=0)
    losa(nombre+"_pantalla", 0.17, 0.052, 0.006, 0.010, (0, yy-0.0005, -0.135), M("negro_brillo"), c, bisel=0.0012)
    losa(nombre+"_led", w*0.44, 0.0045, 0.004, 0.002, (0, yy-0.0008, -0.215), mat_luz("E_led", AMBAR, 9.0), c, bisel=0, n=4)
    cajas(nombre+"_aletas", [((s*(w/2+0.004), -0.018-i*0.0125, 0), (0.022, 0.0032, h-0.11)) for s in (-1, 1) for i in range(9)], M("grafito"), c, bisel=0.0008)
    for i, x in enumerate((-0.16, -0.08, 0.0, 0.08, 0.16)):
        cilindro(f"{nombre}_pg{i}", 0.017, 0.045, (x, -prof*0.36, -h/2-0.018), M("negro"), c, lados=24)
        cilindro(f"{nombre}_pt{i}", 0.022, 0.014, (x, -prof*0.36, -h/2-0.012), M("negro"), c, lados=6)
    return c


def bateria(nombre="bateria", col=None, modulos=4, w=0.62, prof=0.24, h_mod=0.32, carga=0.8):
    """Torre de baterías apilable, base en z=0, frente a -Y, con una línea de carga. Devuelve la colección."""
    c = bpy.data.collections.get(nombre)
    if c:
        return c
    c = biblioteca(nombre)
    z = 0.05
    caja(nombre+"_zocalo", (w-0.06, prof-0.05, 0.05), (0, 0, 0.025), M("negro"), c, bisel=0.004)
    for i in range(modulos):
        losa(f"{nombre}_m{i}", w, h_mod-0.006, prof, 0.018, (0, 0, z+h_mod/2), M("aluminio"), c, bisel=0.005)
        z += h_mod
    d = losa(nombre+"_cabeza", w, 0.17, prof, 0.018, (0, 0, z+0.087), M("aluminio"), c, bisel=0)
    grabar(d, emblema("k", 0.075, 0.012, (-w/2+0.085, -prof/2, z+0.087)))
    biselar(d, 0.0045, 3, 40)
    H = z+0.17
    losa(nombre+"_canal", 0.013, H-0.20, 0.006, 0.006, (w/2-0.075, -prof/2-0.0005, 0.06+(H-0.20)/2+0.03), M("negro"), c, bisel=0, n=6)
    hh = (H-0.225)*carga
    losa(nombre+"_carga", 0.0055, hh, 0.006, 0.0026, (w/2-0.075, -prof/2-0.0022, 0.10+hh/2), mat_luz("E_carga", AMBAR, 7.0, pulso=0.25), c, bisel=0, n=4)
    c["alto"] = H
    return c


# --------------------------------------------------------------------- luz ----
def panel_luz(nombre, loc, hacia, tam=(4, 4), potencia=500, color=(1, 1, 1), forma="RECTANGLE", visible=False, apertura=None):
    """Luz de área (softbox). `apertura` en grados (180 = difusa; menos = más dirigida)."""
    l = bpy.data.lights.new(nombre, "AREA")
    l.shape, l.size, l.size_y, l.energy, l.color = forma, tam[0], tam[1], potencia, color
    if apertura:
        l.spread = math.radians(apertura)
    o = bpy.data.objects.new(nombre, l)
    o.location = loc
    o.rotation_euler = (Vector(hacia) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = visible
    return _enlazar(o)


def estudio(centro=(0, 0, 1.2), ancho=8.0, potencia=1.0, dist=1.0):
    """Luz de estudio oscuro para equipos metálicos que miran a -Y. Los metales solo se ven si reflejan algo: la caja
    frontal alta da el degradado de la cara, la cenital dibuja los cantos superiores y la trasera recorta la silueta.
    `ancho`: ancho aproximado del sujeto en metros. La potencia escala con el tamaño."""
    c = Vector(centro)
    k = ancho * dist
    P = potencia * k * k
    return [
        panel_luz("frontal", c + Vector((-0.15*k, -1.15*k, 0.80*k)), c + Vector((0, 0, 0.05*k)), (1.5*k, 0.42*k), 11*P),
        panel_luz("cenital", c + Vector((0, 0.05*k, 0.95*k)), c, (1.3*k, 0.35*k), 5.0*P),
        panel_luz("trasera", c + Vector((0.45*k, 1.1*k, 0.55*k)), c + Vector((0, 0, 0.1*k)), (1.2*k, 0.25*k), 5.0*P),
        panel_luz("lateral", c + Vector((-1.1*k, -0.35*k, 0.35*k)), c, (0.25*k, 0.7*k), 1.6*P),
    ]


def suelo(tam=200, mat=None, z=0.0):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=tam/2)
    return objeto("suelo", bm, mat or M("suelo"), None, (0, 0, z), suave=False)


# ------------------------------------------------------------------ cámara ----
def _spline(t, P, tq):
    """Spline cúbica C2 con velocidad nula en los extremos (arranque y llegada suaves)."""
    t, P = np.asarray(t, float), np.asarray(P, float)
    n, h = len(t), np.diff(t)
    A, B = np.zeros((n, n)), np.zeros((n, P.shape[1]))
    A[0, 0], A[-1, -1] = 1, 1
    for i in range(1, n-1):
        A[i, i-1], A[i, i], A[i, i+1] = h[i], 2*(h[i-1]+h[i]), h[i-1]
        B[i] = 3*(h[i]*(P[i]-P[i-1])/h[i-1] + h[i-1]*(P[i+1]-P[i])/h[i])
    V = np.linalg.solve(A, B)
    k = np.clip(np.searchsorted(t, tq, side="right")-1, 0, n-2)
    u = ((tq - t[k])/h[k])[:, None]
    hk = h[k][:, None]
    return ((2*u**3-3*u**2+1)*P[k] + (u**3-2*u**2+u)*hk*V[k] + (-2*u**3+3*u**2)*P[k+1] + (u**3-u**2)*hk*V[k+1])


def camara(claves, sensor=36.0, nombre="Camara"):
    """Recorrido de cámara. claves: [dict(f=1, pos=(x,y,z), mira=(x,y,z), lente=50, foco=None, fstop=None, giro=0)].
    `f` entre 1 y SEQ. Posición, objetivo, lente y foco van por la misma spline C2 y se hornean por fotograma; en el
    bucle la cámara queda quieta en la última clave. `foco` en metros (por defecto, la distancia al objetivo)."""
    s = bpy.context.scene
    seq, loop = s["seq"], s["loop"]
    cd = bpy.data.cameras.new(nombre)
    ob = _enlazar(bpy.data.objects.new(nombre, cd))
    cd.sensor_width, cd.clip_start, cd.clip_end = sensor, 0.005, 2000
    s.camera = ob
    ob.rotation_mode = "QUATERNION"
    filas = []
    for k in claves:
        d = (Vector(k["pos"]) - Vector(k["mira"])).length
        filas.append([*k["pos"], *k["mira"], math.log(k.get("lente", 50)), math.log(k.get("foco") or d), math.log(k.get("fstop") or 64), k.get("giro", 0)])
    fr = np.arange(1, seq+1)
    C = _spline([k["f"] for k in claves], filas, fr.astype(float))
    cd.dof.use_dof = any(k.get("fstop") for k in claves)
    qa = None
    for f, r in list(zip(fr, C)) + [(seq+loop+1, C[-1])]:
        pos, mira = Vector(r[0:3]), Vector(r[3:6])
        q = (mira - pos).to_track_quat("-Z", "Y") @ Quaternion((0, 0, 1), math.radians(r[9]))
        if qa is not None and q.dot(qa) < 0:
            q.negate()
        qa = q
        ob.location, ob.rotation_quaternion, cd.lens = pos, q, math.exp(r[6])
        cd.dof.focus_distance, cd.dof.aperture_fstop = math.exp(r[7]), math.exp(r[8])
        ob.keyframe_insert("location", frame=int(f)), ob.keyframe_insert("rotation_quaternion", frame=int(f))
        cd.keyframe_insert("lens", frame=int(f))
        cd.keyframe_insert("dof.focus_distance", frame=int(f)), cd.keyframe_insert("dof.aperture_fstop", frame=int(f))
    lineal(ob), lineal(cd)
    return ob


# ------------------------------------------------------------------ render ----
def gpu():
    """Activa la GPU de Cycles (OptiX, CUDA, HIP...). Devuelve el tipo o None (CPU)."""
    p = bpy.context.preferences.addons["cycles"].preferences
    for t in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
        try:
            p.compute_device_type = t
        except TypeError:
            continue
        p.get_devices()
        if any(d.type == t for d in p.devices):
            for d in p.devices:
                d.use = d.type == t
            return t
    return None


def ajustes(motor="CYCLES", muestras=64, ancho=1920, alto=1080, escala=100, resplandor=0.35, umbral=0.015):
    s = bpy.context.scene
    r = s.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = ancho, alto, escala
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGB", "8"
    r.image_settings.compression = 40
    r.use_persistent_data = True
    if motor == "CYCLES":
        r.engine = "CYCLES"
        cy = s.cycles
        cy.device = "GPU" if gpu() else "CPU"
        cy.samples, cy.use_adaptive_sampling, cy.adaptive_threshold = muestras, True, umbral
        cy.use_denoising, cy.denoiser = True, "OPENIMAGEDENOISE"
        try:
            cy.denoising_use_gpu = cy.device == "GPU"
        except Exception:
            pass
        cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces, cy.transmission_bounces = 6, 3, 4, 4
        cy.sample_clamp_indirect, cy.blur_glossy, cy.caustics_reflective, cy.caustics_refractive = 6.0, 0.5, False, False
        cy.seed = 7
    else:
        r.engine = "BLENDER_EEVEE"
        e = s.eevee
        e.taa_render_samples, e.use_raytracing = muestras, True
        e.use_shadows = True
        try:
            e.ray_tracing_options.resolution_scale = "1"
            e.shadow_resolution_scale, e.fast_gi_method = 1.0, "GLOBAL_ILLUMINATION"
        except Exception:
            pass
    if resplandor:
        brillo(resplandor)
    return s


def brillo(fuerza=0.35, umbral=1.0, tam=0.5):
    """Resplandor suave de las luces (nodo Glare en modo Bloom)."""
    s = bpy.context.scene
    nt = bpy.data.node_groups.get("Comp") or bpy.data.node_groups.new("Comp", "CompositorNodeTree")
    nt.nodes.clear()
    if not nt.interface.items_tree:
        nt.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    rl, gl, out = nt.nodes.new("CompositorNodeRLayers"), nt.nodes.new("CompositorNodeGlare"), nt.nodes.new("NodeGroupOutput")
    ent = {i.name: i for i in gl.inputs}
    if "Type" in ent:
        ent["Type"].default_value = "Bloom"
    for k, v in (("Threshold", umbral), ("Strength", fuerza), ("Size", tam), ("Smoothness", 0.4)):
        if k in ent:
            ent[k].default_value = v
    nt.links.new(rl.outputs["Image"], gl.inputs["Image"])
    nt.links.new(gl.outputs[0], out.inputs[0])
    s.compositing_node_group = nt
    s.render.use_compositing = True
    return nt


def render(ruta, fotogramas):
    """Renderiza fotogramas sueltos a <ruta>/0001.png. Salta los que ya existen. Los intermedios (12.5) van a 0012_5.png."""
    s = bpy.context.scene
    os.makedirs(ruta, exist_ok=True)
    for f in fotogramas:
        n, medio = int(f), f % 1
        sal = os.path.join(ruta, f"{n:04d}_5.png" if medio else f"{n:04d}.png")
        if os.path.exists(sal):
            continue
        s.frame_set(n, subframe=medio)
        s.render.filepath = sal[:-4] + ".tmp.png"
        bpy.ops.render.render(write_still=True)
        os.replace(sal[:-4] + ".tmp.png", sal)
        print("FOTOGRAMA", f, flush=True)
